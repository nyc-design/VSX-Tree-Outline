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

// A card's body holds its text, sized to the card's width (media/markdown-preview.css).
const CARD_OPEN = '<section class="tree-outline-card"><div class="tree-outline-card-body">\n';
const CARD_CLOSE = '</div></section>\n';

// Wraps each top-level ## section in a card, and the cards in one board. Text before the first ##
// (a # title, an introduction) stays above the board at full width. cardWidth is the narrowest a card
// gets before the board drops a column, in pixels.
function wrapSections(state, board, cardWidth) {
  const { tokens } = state;
  if (!usesBoard(tokens, board)) return;
  const html = (content) => Object.assign(new state.Token('html_block', '', 0), { content });
  const open = `<div class="tree-outline-board" style="--tree-outline-card-width: ${cardWidth}px">\n${CARD_OPEN}`;
  const wrapped = [];
  let cards = 0;
  for (const token of tokens) {
    if (token.type === 'heading_open' && token.tag === 'h2' && token.level === 0) {
      wrapped.push(html(cards ? `${CARD_CLOSE}${CARD_OPEN}` : open));
      cards += 1;
    }
    wrapped.push(token);
  }
  if (cards) wrapped.push(html(`${CARD_CLOSE}</div>\n`));
  state.tokens = wrapped;
}

// The markdown-it plugin, with the current settings read on each render (a change shows on refresh):
// render turns an outline into its tree, board() is treeOutline.board and cardWidth() treeOutline.cardWidth.
export function treeOutlinePlugin(md, { render, board, cardWidth }) {
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index];
    if (!isTreeFence(token.info)) return fence(tokens, index, options, env, self);
    // renderAttrs keeps the preview's code-line class and data-line, which scroll sync uses.
    token.attrJoin('class', 'tree-outline-diagram');
    return `<pre${self.renderAttrs(token)}><code>${md.utils.escapeHtml(render(token.content))}</code></pre>\n`;
  };
  md.core.ruler.push('tree_outline_board', (state) => wrapSections(state, board(), cardWidth()));
  // No label: a click on an item's text shouldn't tick it (the board makes the boxes live).
  md.use(tasklist, { label: false });
}
