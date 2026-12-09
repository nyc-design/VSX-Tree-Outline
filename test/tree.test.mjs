// tree-online's own tests (src/lib/*.test.ts), run against the port in src/tree.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTree, parseInput, splitInput } from '../src/tree.js';

// not using a template string in order
// to have more control over whitespace
const mockInput = [
  'my-app',
  '  src',
  '    index.html',
  '    main.ts',
  '   main.scss',
  '  - build',
  '    - index.html',
  '    main.js',
  '    main.css',
  '',
  '  ',
  '  .prettierrc.json',
  '  .gitlab-ci.yml',
  '  README.md',
  'empty dir',
].join('\n');


test('returns an UTF-8 representation of the provided FileStructure object', () => {
    const actual = generateTree(parseInput(mockInput));

    const expected = `
.
├── my-app
│   ├── src
│   │   ├── index.html
│   │   ├── main.ts
│   │   └── main.scss
│   ├── build
│   │   ├── index.html
│   │   ├── main.js
│   │   └── main.css
│   ├── .prettierrc.json
│   ├── .gitlab-ci.yml
│   └── README.md
└── empty dir

    `.trim();

    assert.deepStrictEqual(actual, expected);
  });

test('returns an ASCII representation of the provided FileStructure object', () => {
    const actual = generateTree(parseInput(mockInput), { charset: 'ascii' });

    const expected = `
.
|-- my-app
|   |-- src
|   |   |-- index.html
|   |   |-- main.ts
|   |   \`-- main.scss
|   |-- build
|   |   |-- index.html
|   |   |-- main.js
|   |   \`-- main.css
|   |-- .prettierrc.json
|   |-- .gitlab-ci.yml
|   \`-- README.md
\`-- empty dir

    `.trim();

    assert.deepStrictEqual(actual, expected);
  });

test('does not render lines for parent directories that have already printed all of their children', () => {
    const input = `

grandparent
  parent
    child
  parent
    child
      grandchild

    `;

    const actual = generateTree(parseInput(input));

    const expected = `
.
└── grandparent
    ├── parent
    │   └── child
    └── parent
        └── child
            └── grandchild

        `.trim();

    assert.deepStrictEqual(actual, expected);
  });

test('appends a trailing slash to directories if trailingDirSlash === true', () => {
    const input = `

grandparent
  parent/
    child
  parent//
    child
      grandchild

    `;

    const actual = generateTree(parseInput(input), { trailingDirSlash: true });

    const expected = `
.
└── grandparent/
    ├── parent/
    │   └── child
    └── parent//
        └── child/
            └── grandchild

        `.trim();

    assert.deepStrictEqual(actual, expected);
  });

test("prints each items' full path if fullPath === true", () => {
    const input = `

grandparent
  parent/
    child
  parent//
    child
      grandchild

    `;

    const actual = generateTree(parseInput(input), { fullPath: true });

    const expected = `
.
└── ./grandparent
    ├── ./grandparent/parent/
    │   └── ./grandparent/parent/child
    └── ./grandparent/parent//
        └── ./grandparent/parent//child
            └── ./grandparent/parent//child/grandchild

        `.trim();

    assert.deepStrictEqual(actual, expected);
  });

test('does not render the root dot if rootDot === false', () => {
    const input = `

grandparent
  parent
    child
  parent
    child
      grandchild

    `;

    const actual = generateTree(parseInput(input), { rootDot: false });

    const expected = `
grandparent
├── parent
│   └── child
└── parent
    └── child
        └── grandchild

        `.trim();

    assert.deepStrictEqual(actual, expected);
  });


test('parses plain text input into a FileStructure object', () => {
    const actual = parseInput(mockInput);

    const root = {
      name: '.',
      children: [],
      indentCount: -1,
      parent: null,
    };

    const myApp = {
      name: 'my-app',
      children: [],
      indentCount: 0,
      parent: root,
    };
    root.children.push(myApp);

    const src = {
      name: 'src',
      children: [],
      indentCount: 2,
      parent: myApp,
    };
    myApp.children.push(src);

    const srcIndexHtml = {
      name: 'index.html',
      children: [],
      indentCount: 4,
      parent: src,
    };
    src.children.push(srcIndexHtml);

    const mainTs = {
      name: 'main.ts',
      children: [],
      indentCount: 4,
      parent: src,
    };
    src.children.push(mainTs);

    const mainScss = {
      name: 'main.scss',
      children: [],
      indentCount: 3,
      parent: src,
    };
    src.children.push(mainScss);

    const build = {
      name: 'build',
      children: [],
      indentCount: 2,
      parent: myApp,
    };
    myApp.children.push(build);

    const buildIndexHtml = {
      name: 'index.html',
      children: [],
      indentCount: 4,
      parent: build,
    };
    build.children.push(buildIndexHtml);

    const mainJs = {
      name: 'main.js',
      children: [],
      indentCount: 4,
      parent: build,
    };
    build.children.push(mainJs);

    const mainCss = {
      name: 'main.css',
      children: [],
      indentCount: 4,
      parent: build,
    };
    build.children.push(mainCss);

    const prettierRcJson = {
      name: '.prettierrc.json',
      children: [],
      indentCount: 2,
      parent: myApp,
    };
    myApp.children.push(prettierRcJson);

    const gitlabCiYml = {
      name: '.gitlab-ci.yml',
      children: [],
      indentCount: 2,
      parent: myApp,
    };
    myApp.children.push(gitlabCiYml);

    const readmeMd = {
      name: 'README.md',
      children: [],
      indentCount: 2,
      parent: myApp,
    };
    myApp.children.push(readmeMd);

    const emptyDir = {
      name: 'empty dir',
      children: [],
      indentCount: 0,
      parent: root,
    };
    root.children.push(emptyDir);

    assert.deepStrictEqual(actual, root);
  });

test('splits plain text into an array of File Structure objects', () => {
    const actual = splitInput(mockInput);

    const expected = [
      { name: 'my-app', children: [], indentCount: 0, parent: null },
      { name: 'src', children: [], indentCount: 2, parent: null },
      { name: 'index.html', children: [], indentCount: 4, parent: null },
      { name: 'main.ts', children: [], indentCount: 4, parent: null },
      { name: 'main.scss', children: [], indentCount: 3, parent: null },
      { name: 'build', children: [], indentCount: 2, parent: null },
      { name: 'index.html', children: [], indentCount: 4, parent: null },
      { name: 'main.js', children: [], indentCount: 4, parent: null },
      { name: 'main.css', children: [], indentCount: 4, parent: null },
      { name: '.prettierrc.json', children: [], indentCount: 2, parent: null },
      { name: '.gitlab-ci.yml', children: [], indentCount: 2, parent: null },
      { name: 'README.md', children: [], indentCount: 2, parent: null },
      { name: 'empty dir', children: [], indentCount: 0, parent: null },
    ];

    assert.deepStrictEqual(actual, expected);
  });
