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

// The element for a source line: the last one starting at or above it, e.g. the card's paragraph or list item.
function elementForLine(line) {
  let found = null;
  for (const element of content.querySelectorAll('[data-line]')) {
    if (Number(element.dataset.line) <= line) found = element;
  }
  return found;
}
const lineOf = (element) => {
  const lined = element.closest('[data-line]');
  return lined ? Number(lined.dataset.line) : null;
};

let widthSaveTimer = null;
window.addEventListener('message', ({ data: message }) => {
  if (message.type === 'render') {
    content.innerHTML = message.html;
    // The built-in renders checkboxes disabled; here a tick edits the file.
    for (const box of content.querySelectorAll('input.task-list-item-checkbox')) box.removeAttribute('disabled');
    if (!widthSaveTimer) setWidth(message.cardWidth);
    // Preview scripts such as built-in Mermaid draw their parts again on this event, as in the built-in preview.
    window.dispatchEvent(new CustomEvent('vscode.markdown.updateContent'));
  }
  if (message.type === 'reveal') elementForLine(message.line)?.scrollIntoView({ block: 'nearest' });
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
