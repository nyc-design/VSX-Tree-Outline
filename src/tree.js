// Indented text to a tree diagram, ported from tree-online by Nathan Friend
// (https://gitlab.com/nfriend/tree-online, src/lib/parse-input.ts, generate-tree.ts and line-strings.ts;
// see NOTICE). The behavior is unchanged, so an outline gives the same tree as tree.nathanfriend.com.

// The whitespace in front of a name, and a Markdown bullet if there is one: "  - hello" gives
// "  - " and "  ".
const leadingWhitespaceAndBullet = /^((\s*)(?:-\s)?)/;
const onlyWhitespace = /^\s*$/;
const lines = /[^\r\n]+/g;

export const LINE_STRINGS = {
  ascii: { CHILD: '|-- ', LAST_CHILD: '`-- ', DIRECTORY: '|   ', EMPTY: '    ' },
  'utf-8': { CHILD: '├── ', LAST_CHILD: '└── ', DIRECTORY: '│   ', EMPTY: '    ' },
};

// One item per non-blank line, e.g. { name: 'src', children: [], indentCount: 2, parent: null }.
export function splitInput(input) {
  return (input.match(lines) ?? [])
    .filter((line) => !onlyWhitespace.test(line))
    .map((line) => {
      const [, prefix, indent] = leadingWhitespaceAndBullet.exec(line);
      return { name: line.replace(prefix, ''), children: [], indentCount: indent.length, parent: null };
    });
}

// The items nested under a root '.': an item belongs to the nearest item above it with less indent.
export function parseInput(input) {
  const root = { name: '.', children: [], indentCount: -1, parent: null };
  const path = [root];
  for (const item of splitInput(input)) {
    while (path.at(-1).indentCount >= item.indentCount) path.pop();
    const parent = path.at(-1);
    parent.children.push(item);
    item.parent = parent;
    path.push(item);
  }
  return root;
}

// charset 'utf-8' or 'ascii'; trailingDirSlash adds '/' to items with children; fullPath prints each
// item's path; rootDot prints the '.' line.
const DEFAULT_OPTIONS = { charset: 'utf-8', trailingDirSlash: false, fullPath: false, rootDot: true };

const isLastChild = (item) => Boolean(item.parent && item.parent.children.at(-1) === item);

function getName(item, options) {
  const chunks = [item.name];
  if (options.trailingDirSlash && item.children.length > 0 && !/\/\s*$/.test(item.name)) chunks.push('/');
  if (options.fullPath && item.parent) chunks.unshift(getName(item.parent, { ...options, trailingDirSlash: true }));
  return chunks.join('');
}

function getLine(item, options) {
  const strings = LINE_STRINGS[options.charset];
  if (!item.parent) return options.rootDot ? item.name : null;
  const chunks = [isLastChild(item) ? strings.LAST_CHILD : strings.CHILD, getName(item, options)];
  for (let current = item.parent; current?.parent; current = current.parent) {
    chunks.unshift(isLastChild(current) ? strings.EMPTY : strings.DIRECTORY);
  }
  // Without the root '.', each line drops the first column.
  return chunks.join('').substring(options.rootDot ? 0 : strings.CHILD.length);
}

export function generateTree(structure, options = {}) {
  const merged = { ...DEFAULT_OPTIONS, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) };
  const output = [];
  const visit = (item) => {
    output.push(getLine(item, merged));
    item.children.forEach(visit);
  };
  visit(structure);
  return output.filter((line) => line != null).join('\n');
}
