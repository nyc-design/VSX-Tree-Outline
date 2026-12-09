// The board preview's own part of its page (src/board.js). The built-in preview's script (media/index.js)
// shows and updates the content, in a .markdown-body it adds after this script runs; this adds live
// checkboxes, the card width slider, and scroll sync that understands cards side by side.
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
// Lined elements (the rendered elements carry their source line in data-line), in document order, which
// is also line order, with their position in the page.
function linedElements() {
  const elements = [];
  for (const element of content()?.querySelectorAll('[data-line]') ?? []) {
    const rect = element.getBoundingClientRect();
    if (!rect.height) continue;
    elements.push({ element, line: Number(element.dataset.line), top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY });
  }
  return elements;
}

// The page's top, below the sticky toolbar, in page coordinates.
const visibleTop = () => window.scrollY + toolbar.offsetHeight;
// Scrolls set here, or caused by an update to the content, don't scroll the editor; the user's own do.
let ignoreScrollUntil = 0;
for (const type of ['wheel', 'pointerdown', 'keydown']) {
  window.addEventListener(type, () => { ignoreScrollUntil = 0; }, { capture: true, passive: true });
}
function scrollPageTo(top) {
  ignoreScrollUntil = performance.now() + 100;
  window.scrollTo(window.scrollX, Math.max(0, top - toolbar.offsetHeight));
}

// Puts source line at the top. Between previous (the last element at or above the line) and next, the
// position is interpolated: down to next when next is below in the same card, otherwise through previous,
// e.g. for the last paragraph of a card whose next line starts the card to its right.
function scrollToLine(line) {
  if (line <= 0) return scrollPageTo(0);
  const elements = linedElements();
  const previous = elements.findLast((entry) => entry.line <= line);
  if (!previous) return scrollPageTo(0);
  const next = elements.find((entry) => entry.line > line);
  const fraction = next ? (line - previous.line) / (next.line - previous.line) : 0;
  if (next && next.top > previous.top) return scrollPageTo(previous.top + fraction * (next.top - previous.top));
  return scrollPageTo(previous.top + fraction * (previous.bottom - previous.top));
}

// The source line at the page's top, fractional within an element. With cards side by side, the leftmost
// card's line wins, as it comes first in the file.
function lineAtTop() {
  const top = visibleTop();
  const elements = linedElements();
  const crossing = elements.filter((entry) => entry.top <= top && entry.bottom > top);
  // The innermost, e.g. a list item's paragraph rather than the whole list.
  const innermost = crossing.filter((entry) => !crossing.some((other) => other !== entry && entry.element.contains(other.element)));
  if (innermost.length) {
    const hit = innermost.reduce((first, entry) => (entry.line < first.line ? entry : first));
    const nextLine = elements.find((entry) => entry.line > hit.line && !hit.element.contains(entry.element))?.line ?? hit.line + 1;
    return hit.line + ((top - hit.top) / (hit.bottom - hit.top)) * (nextLine - hit.line);
  }
  // In a gap between elements: the first line below the top.
  const below = elements.filter((entry) => entry.top > top);
  return below.length ? Math.min(...below.map((entry) => entry.line)) : elements.at(-1)?.line;
}

let scrollTimer = null;
window.addEventListener('scroll', () => {
  if (performance.now() < ignoreScrollUntil || scrollTimer) return;
  scrollTimer = setTimeout(() => {
    scrollTimer = null;
    if (performance.now() < ignoreScrollUntil) return;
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
let releaseHeightTimer = null;
// Runs before index.js's handler for the same message (this script runs first).
window.addEventListener('message', ({ data: message }) => {
  if (message.type === 'updateContent') {
    // As in the built-in preview, the page settling after an update (e.g. Mermaid redrawing) isn't a scroll by the user.
    ignoreScrollUntil = performance.now() + 300;
    // Holds the page's height while index.js updates it, so the scroll position isn't cut short, e.g. to
    // the top when a ticked checkbox renders the page again. Mermaid redraws a moment later, so the hold lasts until it has.
    const root = content();
    if (root) {
      root.style.minHeight = `${root.offsetHeight}px`;
      clearTimeout(releaseHeightTimer);
      releaseHeightTimer = setTimeout(() => { root.style.minHeight = ''; }, 1000);
    }
    if (!widthSaveTimer) setWidth(message.cardWidth);
    // The built-in preview's styles size the text with these (markdown.preview.fontSize etc.).
    for (const [name, value] of Object.entries(message.fonts)) {
      if (value === undefined) document.documentElement.style.removeProperty(name);
      else document.documentElement.style.setProperty(name, value);
    }
  }
  if (message.type === 'scrollToLine') scrollToLine(message.line);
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
