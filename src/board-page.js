// The board preview's own part of its page (src/board.js). The built-in preview's script (media/index.js)
// shows and updates the content, in a .markdown-body it adds after this script runs; this adds live
// checkboxes, the card width slider, and scroll sync that understands cards side by side.
import { lineAtPosition, lineSpans, positionOfLine } from './line-map.js';
import { createUserScroll } from './user-scroll.js';

const vscode = acquireVsCodeApi();
// index.js acquires the API too, and a page may acquire it only once, so index.js gets this one.
window.acquireVsCodeApi = () => vscode;

const content = () => document.querySelector('.markdown-body');
const settings = JSON.parse(document.getElementById('vscode-markdown-preview-data').dataset.settings);
const boardState = JSON.parse(document.getElementById('vscode-markdown-preview-data').dataset.boardState);
const slider = document.getElementById('card-width');
// Overrides the card width the HTML carries (the treeOutline.cardWidth setting) while the slider moves.
const widthStyle = document.head.appendChild(document.createElement('style'));
const setWidth = (width) => {
  slider.value = String(width);
  widthStyle.textContent = `.tree-outline-board { --tree-outline-card-width: ${width}px !important; }`;
};

const toolbar = document.querySelector('.tree-outline-toolbar');
// Lined elements (the rendered elements carry their source line in data-line), in document order, with
// their position in the page. The last is the marker for the line after the last, which has no height.
function linedElements() {
  const elements = [];
  for (const element of content()?.querySelectorAll('[data-line]') ?? []) {
    // Not laid out, e.g. inside a closed <details>.
    if (!element.getClientRects().length) continue;
    const rect = element.getBoundingClientRect();
    elements.push({ line: Number(element.dataset.line), top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY });
  }
  return elements;
}

// The page's top, below the sticky toolbar, in page coordinates.
const visibleTop = () => window.scrollY + toolbar.offsetHeight;
// Only the user's own scrolling of the board scrolls the editor. A scroll set here, or caused by the
// content changing (e.g. Mermaid redrawing), follows no input in the board, however late it comes.
const userScroll = createUserScroll();
const listen = (type, handler) => window.addEventListener(type, handler, { capture: true, passive: true });
for (const type of ['wheel', 'keydown', 'touchmove']) listen(type, () => userScroll.input(performance.now()));
listen('pointerdown', () => userScroll.press());
for (const type of ['pointerup', 'pointercancel', 'blur']) listen(type, () => userScroll.release(performance.now()));
// A pointer released outside the board may send no pointerup here; its next move shows no button down.
listen('pointermove', (event) => { if (!event.buttons) userScroll.release(performance.now()); });
function scrollPageTo(top) {
  window.scrollTo(window.scrollX, Math.max(0, top - toolbar.offsetHeight));
}

// Puts source line at the top (src/line-map.js).
function scrollToLine(line) {
  scrollPageTo(line <= 0 ? 0 : positionOfLine(lineSpans(linedElements()), line) ?? 0);
}

// The source line at the page's top, fractional, or undefined for a page with no lined elements.
const lineAtTop = () => lineAtPosition(lineSpans(linedElements()), visibleTop());

let scrollTimer = null;
window.addEventListener('scroll', () => {
  if (!userScroll.scrolled(performance.now()) || scrollTimer) return;
  scrollTimer = setTimeout(() => {
    scrollTimer = null;
    const line = lineAtTop();
    if (line !== undefined) vscode.postMessage({ type: 'scrollEditor', line });
  }, 50);
});

const lineOf = (element) => {
  const lined = element.closest('[data-line]');
  return lined ? Number(lined.dataset.line) : null;
};

// The built-in renders checkboxes disabled, and index.js puts that back on each update; here a tick edits the file.
const enableCheckboxes = () => {
  for (const box of document.querySelectorAll('.markdown-body input.task-list-item-checkbox[disabled]')) box.removeAttribute('disabled');
};

// index.js adds the first content after this script runs. Once it's in, the page scrolls to the editor's
// top line and asks for a render, in case the file changed while the page loaded.
let started = false;
new MutationObserver(() => {
  enableCheckboxes();
  if (started || !content()) return;
  started = true;
  if (boardState.line !== undefined) requestAnimationFrame(() => scrollToLine(boardState.line));
  vscode.postMessage({ type: 'ready' });
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });

let widthSaveTimer = null;

// Holds the content's height through an update, so the scroll position isn't cut short while a diagram is
// redrawn, e.g. to the top when a ticked checkbox renders the page again. Mermaid redraws well after the
// update, later still in a busy page, so the hold lasts until the page has stopped changing.
const SETTLE_MS = 500;
const HOLD_MAX_MS = 10000;
let releaseHeightTimer = null;
let holdEndsAt = 0;
const settling = new MutationObserver(() => waitToSettle());
function releaseHeight() {
  settling.disconnect();
  const root = content();
  if (root) root.style.minHeight = '';
}
function waitToSettle() {
  clearTimeout(releaseHeightTimer);
  releaseHeightTimer = setTimeout(releaseHeight, Math.max(0, Math.min(SETTLE_MS, holdEndsAt - performance.now())));
}
function holdHeight() {
  const root = content();
  if (!root) return;
  root.style.minHeight = `${root.offsetHeight}px`;
  holdEndsAt = performance.now() + HOLD_MAX_MS;
  settling.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  waitToSettle();
}

// Runs before index.js's handler for the same message (this script runs first).
window.addEventListener('message', ({ data: message }) => {
  if (message.type === 'updateContent') {
    holdHeight();
    if (!widthSaveTimer) setWidth(message.cardWidth);
    // The built-in preview's styles size the text with these (markdown.preview.fontSize etc.).
    for (const [name, value] of Object.entries(message.fonts)) {
      if (value === undefined) document.documentElement.style.removeProperty(name);
      else document.documentElement.style.setProperty(name, value);
    }
  }
  // While the user scrolls the board, the board leads: the editor's answer to that scroll doesn't pull it back.
  if (message.type === 'scrollToLine' && !userScroll.active(performance.now())) scrollToLine(message.line);
});

slider.addEventListener('input', () => {
  setWidth(Number(slider.value));
  clearTimeout(widthSaveTimer);
  widthSaveTimer = setTimeout(() => {
    widthSaveTimer = null;
    vscode.postMessage({ type: 'cardWidth', value: Number(slider.value) });
  }, 300);
});

document.addEventListener('change', (event) => {
  const box = event.target;
  if (!box.matches?.('.markdown-body input.task-list-item-checkbox')) return;
  const line = lineOf(box);
  if (line !== null) vscode.postMessage({ type: 'toggle', line });
});

// Double-clicking puts the editor's cursor on that line, as in the built-in preview (markdown.preview.
// doubleClickToSwitchToEditor), but by the clicked element's line, which works with cards side by side.
document.addEventListener('dblclick', (event) => {
  if (!settings.doubleClickToSwitchToEditor || event.target.closest('a, .tree-outline-toolbar')) return;
  const line = lineOf(event.target);
  if (line !== null) vscode.postMessage({ type: 'showLine', line });
}, true);
