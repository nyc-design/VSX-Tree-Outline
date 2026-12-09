// The board preview: the built-in Markdown extension renders the file (markdown.api.render, with every
// extension's markdown-it plugins, including ours), and this panel shows that HTML in a page of its own,
// loaded with the same styles and scripts the built-in preview loads (e.g. built-in Mermaid). Owning the
// page adds what the built-in preview can't: ticking a checkbox edits the file, a slider sets the card
// width, and the panel follows outline files. Scrolling is synced both ways, as in the built-in preview.
import * as vscode from 'vscode';
import { toggleTask } from './outline.js';

const VIEW_TYPE = 'treeOutline.board';
const BUILT_IN_MARKDOWN = 'vscode.markdown-language-features';
// Waits this long after a keystroke before rendering again, so typing stays smooth.
const RENDER_DELAY_MS = 120;
// The editor ignores its own scroll events this long after the board scrolled it, so the two don't chase each other.
const SCROLL_ECHO_MS = 150;
export const CARD_WIDTH = { min: 120, max: 600, fallback: 180 };
export const clampCardWidth = (value) => Math.max(CARD_WIDTH.min, Math.min(CARD_WIDTH.max, Math.round(Number(value)) || CARD_WIDTH.fallback));

// Every extension's markdown.previewStyles and markdown.previewScripts, as files. The built-in preview's
// own script (media/index.js) is left out: it runs that preview's scroll sync and messaging, which this
// page does itself.
function previewContributions() {
  const styles = [];
  const scripts = [];
  const roots = [];
  for (const extension of vscode.extensions.all) {
    const contributes = extension.packageJSON?.contributes ?? {};
    const extensionStyles = contributes['markdown.previewStyles'] ?? [];
    const extensionScripts = extension.id === BUILT_IN_MARKDOWN ? [] : contributes['markdown.previewScripts'] ?? [];
    if (!extensionStyles.length && !extensionScripts.length) continue;
    roots.push(extension.extensionUri);
    for (const style of extensionStyles) styles.push(vscode.Uri.joinPath(extension.extensionUri, style));
    for (const script of extensionScripts) {
      const path = typeof script === 'string' ? script : script.path;
      scripts.push({ uri: vscode.Uri.joinPath(extension.extensionUri, path), type: typeof script === 'string' ? undefined : script.type });
    }
  }
  return { styles, scripts, roots };
}

const escapeAttribute = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// follows(document) says whether the panel moves to a document that becomes active (src/extension.js).
export function createBoard(context, { follows, cardWidth, setCardWidth }) {
  let panel = null;
  let source = null;
  let renderTimer = null;
  let rendering = Promise.resolve();
  // A freshly loaded page starts at the editor's scroll position.
  let firstRender = true;
  let boardScrolledEditorAt = 0;

  const sourceEditor = () => vscode.window.visibleTextEditors.find((editor) => editor.document === source);
  const previewSetting = (name) => vscode.workspace.getConfiguration('markdown.preview', source?.uri).get(name);
  // The built-in preview's markdown.preview.fontFamily, fontSize and lineHeight settings, as CSS variables.
  const fontVariables = () => ({
    '--markdown-font-family': previewSetting('fontFamily') || undefined,
    '--markdown-font-size': Number(previewSetting('fontSize')) > 0 ? `${Number(previewSetting('fontSize'))}px` : undefined,
    '--markdown-line-height': Number(previewSetting('lineHeight')) > 0 ? String(Number(previewSetting('lineHeight'))) : undefined,
  });

  async function render() {
    if (!panel || !source) return;
    const document = source;
    const html = await vscode.commands.executeCommand('markdown.api.render', document);
    if (!panel || document !== source) return;
    panel.title = `Board: ${document.uri.path.split('/').pop()}`;
    const scrollLine = firstRender ? sourceEditor()?.visibleRanges[0]?.start.line : undefined;
    firstRender = false;
    panel.webview.postMessage({ type: 'render', html, cardWidth: cardWidth(), fonts: fontVariables(), scrollLine });
  }
  const scheduleRender = (delay = RENDER_DELAY_MS) => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => { rendering = rendering.then(render, render); }, delay);
  };

  // The editor's top line, so the page scrolls to the card or paragraph that line is in.
  function scrollBoard(editor) {
    if (!panel || editor.document !== source || Date.now() - boardScrolledEditorAt < SCROLL_ECHO_MS) return;
    if (!previewSetting('scrollPreviewWithEditor')) return;
    const top = editor.visibleRanges[0]?.start.line;
    if (top !== undefined) panel.webview.postMessage({ type: 'scrollToLine', line: top });
  }

  // Scrolls the editor so line (fractional, e.g. 12.5 is halfway through line 12) is at its top, as the built-in preview does.
  function scrollEditor(line) {
    const editor = sourceEditor();
    if (!editor || typeof line !== 'number' || !Number.isFinite(line) || !previewSetting('scrollEditorWithPreview')) return;
    const sourceLine = Math.max(0, Math.min(Math.floor(line), source.lineCount - 1));
    const column = Math.floor((line - sourceLine) * source.lineAt(sourceLine).text.length);
    boardScrolledEditorAt = Date.now();
    editor.revealRange(new vscode.Range(sourceLine, column, sourceLine + 1, 0), vscode.TextEditorRevealType.AtTop);
  }

  function page(webview) {
    const { styles, scripts } = previewContributions();
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const asset = (uri) => escapeAttribute(webview.asWebviewUri(uri));
    const own = (folder, name) => asset(vscode.Uri.joinPath(context.extensionUri, folder, name));
    // As strict as the built-in preview's default: scripts only with the nonce, so HTML in the Markdown can't run any.
    const csp = `default-src 'none'; img-src ${webview.cspSource} https: data:; media-src ${webview.cspSource} https: data:; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource} data:; script-src 'nonce-${nonce}'; worker-src blob:`;
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
${styles.map((uri) => `<link rel="stylesheet" href="${asset(uri)}">`).join('\n')}
<link rel="stylesheet" href="${own('media', 'board.css')}">
<base href="${asset(vscode.Uri.joinPath(source.uri, '..'))}/">
</head>
<body class="vscode-body">
<div class="tree-outline-toolbar">
  <label title="The narrowest a card gets before the board drops a column">Card width
    <input id="card-width" type="range" min="${CARD_WIDTH.min}" max="${CARD_WIDTH.max}" step="10" value="${cardWidth()}">
  </label>
</div>
<div class="markdown-body" id="content"></div>
<script nonce="${nonce}" src="${own('dist', 'board-page.js')}"></script>
${scripts.map(({ uri, type }) => `<script async nonce="${nonce}"${type ? ` type="${escapeAttribute(type)}"` : ''} src="${asset(uri)}"></script>`).join('\n')}
</body>
</html>`;
  }

  // Sets up a new panel, or the same one for another file: the page's resources include the file's folder.
  function load() {
    const { roots } = previewContributions();
    const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [context.extensionUri, ...roots, ...folders, vscode.Uri.joinPath(source.uri, '..')],
    };
    firstRender = true;
    panel.webview.html = page(panel.webview);
  }

  async function onMessage(message) {
    if (message.type === 'ready') scheduleRender(0);
    if (message.type === 'toggle') await toggleLine(message.line);
    if (message.type === 'cardWidth') await setCardWidth(clampCardWidth(message.value));
    if (message.type === 'openLink') await openLink(message.href);
    if (message.type === 'showLine') await showLine(message.line);
    if (message.type === 'scrollEditor') scrollEditor(message.line);
  }

  // Ticks or unticks the task on line. A line that is no longer a task (the file changed) is left alone.
  async function toggleLine(line) {
    if (!source || !Number.isInteger(line) || line < 0 || line >= source.lineCount) return;
    const { text, range } = source.lineAt(line);
    const toggled = toggleTask(text);
    if (toggled === null) return;
    const edit = new vscode.WorkspaceEdit();
    edit.replace(source.uri, range, toggled);
    await vscode.workspace.applyEdit(edit);
  }

  // Web links open in the browser; a relative link opens that file beside the board's editor.
  async function openLink(href) {
    if (/^(https?|mailto):/i.test(href)) return vscode.env.openExternal(vscode.Uri.parse(href));
    if (/^[a-z][\w+.-]*:/i.test(href) || !source) return undefined;
    const [path, fragment] = href.split('#');
    const target = vscode.Uri.joinPath(source.uri, '..', decodeURIComponent(path));
    return vscode.commands.executeCommand('vscode.open', fragment ? target.with({ fragment }) : target);
  }

  // A double click in the page puts the editor's cursor on that line.
  async function showLine(line) {
    if (!source || !Number.isInteger(line)) return;
    const editor = await vscode.window.showTextDocument(source, { viewColumn: vscode.window.visibleTextEditors.find((visible) => visible.document === source)?.viewColumn });
    const position = new vscode.Position(Math.min(line, source.lineCount - 1), 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(editor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!panel || !editor || editor.document === source || !follows(editor.document)) return;
      const sameFolder = source && vscode.Uri.joinPath(source.uri, '..').toString() === vscode.Uri.joinPath(editor.document.uri, '..').toString();
      source = editor.document;
      // Another folder needs its own resource roots and base, so the page loads again.
      if (sameFolder) {
        firstRender = true;
        scheduleRender(0);
      } else load();
    }),
    vscode.workspace.onDidChangeTextDocument(({ document }) => { if (document === source) scheduleRender(); }),
    vscode.window.onDidChangeTextEditorVisibleRanges(({ textEditor }) => scrollBoard(textEditor)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('treeOutline') || event.affectsConfiguration('markdown')) scheduleRender(0);
    }),
  );

  return {
    // Shows document beside its editor, keeping the cursor in the editor.
    open(document) {
      source = document;
      if (panel) {
        panel.reveal(vscode.ViewColumn.Beside, true);
        load();
        return;
      }
      panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Board', { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
      panel.webview.onDidReceiveMessage(onMessage);
      panel.onDidDispose(() => { panel = null; });
      load();
    },
  };
}
