// The preview's page: shows the tree the extension sends and passes the switches and Copy back to it.
import '@vscode-elements/elements/dist/vscode-button/index.js';
import '@vscode-elements/elements/dist/vscode-checkbox/index.js';

const vscode = acquireVsCodeApi();
const tree = document.getElementById('tree');
const empty = document.getElementById('empty');
const switches = [...document.querySelectorAll('[data-option]')];

document.getElementById('copy').addEventListener('click', () => vscode.postMessage({ type: 'copy' }));
for (const toggle of switches) {
  toggle.addEventListener('change', () => vscode.postMessage({ type: 'option', key: toggle.dataset.option, value: toggle.checked }));
}

window.addEventListener('message', ({ data }) => {
  if (data?.type !== 'tree') return;
  // An outline with no items is only the root '.', or nothing without it.
  const blank = !data.tree || data.tree === '.';
  tree.textContent = blank ? '' : data.tree;
  empty.hidden = !blank;
  for (const toggle of switches) toggle.checked = Boolean(data.options[toggle.dataset.option]);
  // Kept by VS Code, so the preview shows the same file after a reload.
  vscode.setState({ uri: data.uri });
});

vscode.postMessage({ type: 'ready' });
