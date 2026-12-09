// Tree Outline in VS Code's built-in Markdown preview (markdown-it): a ```tree block shows its tree, task
// list items (- [ ] and - [x]) show checkboxes, and an outline file's ## sections become cards side by side.
import { tasklist } from '@mdit/plugin-tasklist';

// Whether a fence's info string names a tree block, e.g. 'tree' or 'tree runtime.py'.
export const isTreeFence = (info) => info.trim().split(/\s+/)[0] === 'tree';

// Whether the preview lays out document's ## sections as cards. board is the treeOutline.board setting:
// 'auto' for Markdown files with a ```tree block, 'always' or 'never'.
export function usesBoard(tokens, board) {
  if (board === 'always') return true;
  if (board === 'never') return false;
  return tokens.some((token) => token.type === 'fence' && isTreeFence(token.info));
}

// Wraps each top-level ## section in a card, and the cards in one board. Text before the first ##
// (a # title, an introduction) stays above the board at full width.
function wrapSections(state, board) {
  const { tokens } = state;
  if (!usesBoard(tokens, board())) return;
  const html = (content) => Object.assign(new state.Token('html_block', '', 0), { content });
  const wrapped = [];
  let cards = 0;
  for (const token of tokens) {
    if (token.type === 'heading_open' && token.tag === 'h2' && token.level === 0) {
      wrapped.push(html(cards ? '</section>\n<section class="tree-outline-card">\n' : '<div class="tree-outline-board">\n<section class="tree-outline-card">\n'));
      cards += 1;
    }
    wrapped.push(token);
  }
  if (cards) wrapped.push(html('</section>\n</div>\n'));
  state.tokens = wrapped;
}

// The markdown-it plugin. render turns an outline into its tree with the current settings, and board
// returns the treeOutline.board setting; both are read on each render, so a settings change shows on refresh.
export function treeOutlinePlugin(md, { render, board }) {
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index];
    if (!isTreeFence(token.info)) return fence(tokens, index, options, env, self);
    // renderAttrs keeps the preview's code-line class and data-line, which scroll sync uses.
    token.attrJoin('class', 'tree-outline-diagram');
    return `<pre${self.renderAttrs(token)}><code>${md.utils.escapeHtml(render(token.content))}</code></pre>\n`;
  };
  md.core.ruler.push('tree_outline_board', (state) => wrapSections(state, board));
  md.use(tasklist);
}
