import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdits, followsFile, outlineAt, toggleTask, treeOutputEdits } from '../src/outline.js';
import { generateTree, parseInput } from '../src/tree.js';

const tree = (outline) => generateTree(parseInput(outline), { trailingDirSlash: true });

test('Neil\'s services outline gives the same tree as tree.nathanfriend.com', () => {
  const outline = [
    'services', '  backend', '    gamer_shared', '    client_api', '    library_api', '    games_api', '    storage_api',
    '    credentials_api', '    saves_api', '    runtime_api', '    RomM_api', '  runtime', '    ', '  frontend', '',
  ].join('\n');
  assert.equal(tree(outline), [
    '.',
    '└── services/',
    '    ├── backend/',
    '    │   ├── gamer_shared',
    '    │   ├── client_api',
    '    │   ├── library_api',
    '    │   ├── games_api',
    '    │   ├── storage_api',
    '    │   ├── credentials_api',
    '    │   ├── saves_api',
    '    │   ├── runtime_api',
    '    │   └── RomM_api',
    '    ├── runtime',
    '    └── frontend',
  ].join('\n'));
});

const DOCUMENT = [
  '# Plan', // 0
  '```tree', // 1
  'app', // 2
  '  src', // 3
  '```', // 4
  'Notes', // 5
  '```tree', // 6
  'docs', // 7
  '```', // 8
].join('\n');

test('the outline is the ```tree block the cursor is in or below, or the whole file without blocks', () => {
  assert.equal(outlineAt(DOCUMENT, 0), 'app\n  src');
  assert.equal(outlineAt(DOCUMENT, 3), 'app\n  src');
  assert.equal(outlineAt(DOCUMENT, 5), 'app\n  src');
  assert.equal(outlineAt(DOCUMENT, 7), 'docs');
  assert.equal(outlineAt('a\n  b', 0), 'a\n  b');
  // A block still being typed runs to the end of the file.
  assert.equal(outlineAt('```tree\na\n  b', 2), 'a\n  b');
});

test('saving puts each tree after its block, and saving again changes nothing', () => {
  const saved = applyEdits(DOCUMENT, treeOutputEdits(DOCUMENT, tree));
  assert.equal(saved, [
    '# Plan', '```tree', 'app', '  src', '```',
    '```tree-output', '.', '└── app/', '    └── src', '```',
    'Notes', '```tree', 'docs', '```',
    '```tree-output', '.', '└── docs', '```',
  ].join('\n'));
  assert.deepEqual(treeOutputEdits(saved, tree), []);
  // The output block is replaced when the outline changes.
  const changed = saved.replace('  src', '  lib');
  assert.equal(applyEdits(changed, treeOutputEdits(changed, tree)), saved.replaceAll('src', 'lib'));
  assert.equal(outlineAt(saved, 8), 'app\n  src');
});

test('the preview follows text files and Markdown files with a ```tree block, not other Markdown', () => {
  assert.ok(followsFile('plaintext', 'app\n  src'));
  assert.ok(followsFile('markdown', DOCUMENT));
  assert.ok(!followsFile('markdown', '# README\n\nSome notes.'));
  assert.ok(!followsFile('javascript', 'const a = 1;'));
});

test('a task line flips between [ ] and [x], and other lines are left alone', () => {
  assert.equal(toggleTask('- [ ] saves route'), '- [x] saves route');
  assert.equal(toggleTask('  * [X] nested [ ] text'), '  * [ ] nested [ ] text');
  assert.equal(toggleTask('3. [x] numbered'), '3. [ ] numbered');
  assert.equal(toggleTask('> - [ ] quoted'), '> - [x] quoted');
  assert.equal(toggleTask('- plain item'), null);
  assert.equal(toggleTask('[ ] not a list'), null);
});
