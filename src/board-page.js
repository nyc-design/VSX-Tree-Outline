// The board preview's page (src/board.js renders the Markdown and sends it here as HTML).
const vscode = acquireVsCodeApi();
const content = document.getElementById('content');
const slider = document.getElementById('card-width');
// Overrides the card width the HTML carries (the treeOutline.cardWidth setting) while the slider moves.
const widthStyle = document.head.appendChild(document.createElement('style'));
const setWidth = (width) => {
  slider.value = String(width);
  widthStyle.textContent = `.tree-outline-board { --tree-outline-card-width: ${width}px !important; }`;
};

const toolbar = document.querySelector('.tree-outline-toolbar');
// Scroll sync, as in the built-in preview: the rendered elements carry their source line in data-line.
// Lined elements, in document order (which is also line order), with their position in the page.
function linedElements() {
  const elements = [];
  for (const element of content.querySelectorAll('[data-line]')) {
    const rect = element.getBoundingClientRect();
    if (!rect.height) continue;
    elements.push({ element, line: Number(element.dataset.line), top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY });
  }
  return elements;
}

// The page's top, below the sticky toolbar, in page coordinates.
const visibleTop = () => window.scrollY + toolbar.offsetHeight;
// Scrolls set here, not by the user, don't scroll the editor back.
let ignoreScrollUntil = 0;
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

// The copy button the built-in preview puts on each code block, with its class (styled by its
// media/markdown.css) and icon, as the board leaves out the built-in preview's script.
const COPY_ICON = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 4H2V14H11V12H4V4Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M5 2H14V11H5V2ZM6 3H13V10H6V3Z" fill="currentColor"/></svg>';
const COPIED_ICON = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M6.27 10.87L3.63 8.23L2.56 9.3L6.27 13.01L14.07 5.21L13 4.14L6.27 10.87Z" fill="currentColor"/></svg>';
function addCopyButtons() {
  for (const code of content.querySelectorAll('pre > code')) {
    const button = document.createElement('button');
    button.className = 'code-block-copy-button';
    button.setAttribute('aria-label', 'Copy code block');
    button.innerHTML = COPY_ICON;
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const text = code.textContent ?? '';
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // Where the clipboard API is blocked, copies a selection instead, as the built-in preview does.
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(code);
        selection.removeAllRanges();
        selection.addRange(range);
        document.execCommand('copy');
        selection.removeAllRanges();
      }
      button.innerHTML = COPIED_ICON;
      button.classList.add('copied');
      setTimeout(() => {
        button.innerHTML = COPY_ICON;
        button.classList.remove('copied');
      }, 2000);
    });
    code.parentElement.appendChild(button);
  }
}

let widthSaveTimer = null;
let releaseHeightTimer = null;
window.addEventListener('message', ({ data: message }) => {
  if (message.type === 'render') {
    // Holds the page's height while the HTML is swapped, so the scroll position isn't cut short, e.g.
    // to the top when a ticked checkbox renders the page again.
    const scrollTop = window.scrollY;
    content.style.minHeight = `${content.offsetHeight}px`;
    content.innerHTML = message.html;
    addCopyButtons();
    // The built-in renders checkboxes disabled; here a tick edits the file.
    for (const box of content.querySelectorAll('input.task-list-item-checkbox')) box.removeAttribute('disabled');
    if (!widthSaveTimer) setWidth(message.cardWidth);
    // The built-in preview's styles size the text with these (markdown.preview.fontSize etc.).
    for (const [name, value] of Object.entries(message.fonts)) {
      if (value === undefined) document.documentElement.style.removeProperty(name);
      else document.documentElement.style.setProperty(name, value);
    }
    // Preview scripts such as built-in Mermaid draw their parts again on this event, as in the built-in preview.
    window.dispatchEvent(new CustomEvent('vscode.markdown.updateContent'));
    if (message.scrollLine !== undefined) scrollToLine(message.scrollLine);
    else if (window.scrollY !== scrollTop) scrollPageTo(scrollTop + toolbar.offsetHeight);
    // Mermaid redraws its diagrams a moment later, so the hold lasts until it has.
    clearTimeout(releaseHeightTimer);
    releaseHeightTimer = setTimeout(() => { content.style.minHeight = ''; }, 1000);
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

content.addEventListener('change', (event) => {
  const box = event.target;
  if (!box.matches?.('input.task-list-item-checkbox')) return;
  const line = lineOf(box);
  if (line !== null) vscode.postMessage({ type: 'toggle', line });
});

content.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href]');
  if (!link) return;
  event.preventDefault();
  const href = link.getAttribute('href');
  if (href.startsWith('#')) document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView();
  else vscode.postMessage({ type: 'openLink', href });
});

content.addEventListener('dblclick', (event) => {
  const line = lineOf(event.target);
  if (line !== null) vscode.postMessage({ type: 'showLine', line });
});

vscode.postMessage({ type: 'ready' });
