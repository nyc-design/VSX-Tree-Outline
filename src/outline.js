// Where the outline is in a document. A Markdown file can hold outlines in ```tree blocks, and then the
// tree shown is the block the cursor is in (or the last one above it). A file without ```tree blocks is
// one outline. On save, each block can get its tree in a ```tree-output block right after it.

const OPEN_FENCE = /^ {0,3}(`{3,}|~{3,})\s*tree\s*$/;
const OUTPUT_FENCE = /^ {0,3}(`{3,}|~{3,})\s*tree-output\s*$/;

// The fenced block opening at lines[start], if fence matches it: { start, end, body }, where end is the
// closing fence's line (or the last line, if the block isn't closed) and body is the text between.
function blockAt(lines, start, fence) {
  const match = fence.exec(lines[start]);
  if (!match) return null;
  const marker = match[1];
  const closing = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`);
  let end = start + 1;
  while (end < lines.length && !closing.test(lines[end])) end += 1;
  return { start, end: Math.min(end, lines.length - 1), closed: end < lines.length, body: lines.slice(start + 1, end).join('\n') };
}

// The ```tree blocks in text, each with the ```tree-output block right after it, if any, as output.
export function treeBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  for (let line = 0; line < lines.length; line += 1) {
    const block = blockAt(lines, line, OPEN_FENCE);
    if (!block) continue;
    // The output block follows directly or after one blank line.
    const next = lines[block.end + 1]?.trim() === '' ? block.end + 2 : block.end + 1;
    block.output = block.closed && next < lines.length ? blockAt(lines, next, OUTPUT_FENCE) : null;
    blocks.push(block);
    line = block.output?.end ?? block.end;
  }
  return blocks;
}

// Whether the preview follows a file into the editor: a plain-text file, or a Markdown file with a
// ```tree block. Other Markdown files (a README, say) leave the preview on the outline it shows.
export function followsFile(languageId, text) {
  return languageId === 'plaintext' || (languageId === 'markdown' && treeBlocks(text).length > 0);
}

// The outline to show for the cursor on line: the block it is in or below, the first block when it is
// above them all, or the whole text when there are no blocks.
export function outlineAt(text, line) {
  const blocks = treeBlocks(text);
  if (!blocks.length) return text;
  return (blocks.findLast((block) => block.start <= line) ?? blocks[0]).body;
}

// The edits that put each ```tree block's tree, render(body), in a ```tree-output block right after
// it, replacing the block that is there. Each edit is { from, to, lines }: lines replace the text's lines
// from up to (not including) to. Saving again with no change gives no edits.
export function treeOutputEdits(text, render) {
  const lines = text.split(/\r?\n/);
  const edits = [];
  for (const block of treeBlocks(text)) {
    if (!block.closed) continue;
    const tree = render(block.body);
    // The fence must be longer than any run of backticks in the tree, as Markdown requires.
    const fence = '`'.repeat(Math.max(3, ...[...tree.matchAll(/`+/g)].map(([run]) => run.length + 1)));
    const output = [`${fence}tree-output`, ...tree.split('\n'), fence];
    const from = block.end + 1;
    const to = block.output ? block.output.end + 1 : from;
    if (to - from !== output.length || lines.slice(from, to).some((line, index) => line !== output[index])) edits.push({ from, to, lines: output });
  }
  return edits;
}

// text with edits (treeOutputEdits) applied.
export function applyEdits(text, edits) {
  const lines = text.split(/\r?\n/);
  for (const { from, to, lines: replacement } of [...edits].reverse()) lines.splice(from, to - from, ...replacement);
  return lines.join('\n');
}

// A task list line with its box flipped, e.g. '  - [ ] saves' → '  - [x] saves' and back, or null when
// line isn't a task. Blockquoted items ('> - [ ] a') are tasks too.
const TASK = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/;
export function toggleTask(line) {
  const match = TASK.exec(line);
  if (!match) return null;
  return `${match[1]}${match[2] === ' ' ? 'x' : ' '}${match[3]}${line.slice(match[0].length)}`;
}
