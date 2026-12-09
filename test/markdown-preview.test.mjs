import { test } from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { treeOutlinePlugin } from '../src/markdown-preview.js';
import { generateTree, parseInput } from '../src/tree.js';

const preview = (board = 'auto') => new MarkdownIt().use(treeOutlinePlugin, {
  render: (outline) => generateTree(parseInput(outline)),
  board: () => board,
  cardWidth: () => 200,
});

const IDEAS = `# Gamer

Notes on the plan.

## Files

\`\`\`tree runtime.py
backend
  client_api
\`\`\`

## Flow

\`\`\`mermaid
flowchart TD
  Client --> Runtime
\`\`\`

## To do

- [ ] saves route
- [x] library route
`;

test('a ```tree block shows its tree, and other fences are left to the preview', () => {
  const html = preview().render(IDEAS);
  assert.match(html, /<pre class="tree-outline-diagram"><code>\.\n└── backend\n {4}└── client_api<\/code><\/pre>/);
  assert.match(html, /<pre><code class="language-mermaid">flowchart TD/);
});

test('an outline file\'s ## sections become cards, with the text above them outside the board', () => {
  const html = preview().render(IDEAS);
  assert.match(html, /<h1>Gamer<\/h1>\n<p>Notes on the plan.<\/p>\n<div class="tree-outline-board" style="--tree-outline-card-width: 200px">\n<section class="tree-outline-card"><div class="tree-outline-card-body">\n<h2>Files<\/h2>/);
  assert.equal(html.match(/<section class="tree-outline-card">/g).length, 3);
  assert.match(html, /<\/ul>\n<\/div><\/section>\n<\/div>\n$/);
});

test('board is auto for files with a ```tree block, and can be always or never', () => {
  const readme = '# README\n\n## Install\n\nRun it.\n';
  assert.doesNotMatch(preview().render(readme), /tree-outline-board/);
  assert.match(preview('always').render(readme), /tree-outline-board/);
  assert.doesNotMatch(preview('never').render(IDEAS), /tree-outline-board/);
});

test('task list items show checkboxes', () => {
  const html = preview().render(IDEAS);
  assert.match(html, /<input type="checkbox" class="task-list-item-checkbox" disabled="disabled">saves route/);
  assert.match(html, /<input type="checkbox" class="task-list-item-checkbox" checked="checked" disabled="disabled">library route/);
});
