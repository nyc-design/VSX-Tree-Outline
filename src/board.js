// The board preview: VS Code's built-in Markdown preview, plus what that preview can't do. The page is built
// as the built-in preview builds its own (vscode/extensions/markdown-language-features, documentRenderer.ts):
// the same rendering (markdown.api.render, with every extension's markdown-it plugins), styles, scripts,
// settings and messages, so links, copy buttons, the active line marker, Mermaid and the rest work as they
// do there. On top of that, ticking a checkbox edits the file, a slider sets the card width, scroll sync
// understands cards side by side, and the panel follows outline files.
import * as vscode from 'vscode';
import { toggleTask } from './outline.js';

const VIEW_TYPE = 'treeOutline.board';
const BUILT_IN_MARKDOWN = 'vscode.markdown-language-features';
// Waits this long after a keystroke before rendering again, so typing stays smooth.
const RENDER_DELAY_MS = 120;
// The editor's visible lines changing this soon after the board scrolled it is that scroll arriving, not the
// user's. The editor also doesn't land on the exact line (it leaves room for its sticky scroll lines), so
// taking it for the user's scroll would pull the board back a few lines.
const SCROLL_ECHO_MS = 500;
export const CARD_WIDTH = { min: 120, max: 600, fallback: 180 };
export const clampCardWidth = (value) => Math.max(CARD_WIDTH.min, Math.min(CARD_WIDTH.max, Math.round(Number(value)) || CARD_WIDTH.fallback));

// The built-in preview's strings for its security warning (media/pre.js reads them).
const PREVIEW_STRINGS = {
  cspAlertMessageText: 'Some content has been disabled in this document',
  cspAlertMessageTitle: 'Potentially unsafe or insecure content has been disabled in the Markdown preview. Change the Markdown preview security setting to allow insecure content or enable scripts',
  cspAlertMessageLabel: 'Content Disabled Security Warning',
};

// Every extension's markdown.previewStyles and markdown.previewScripts, including the built-in preview's
// own script (media/index.js), as the built-in preview loads them.
function previewContributions() {
  const styles = [];
  const scripts = [];
  const roots = [];
  for (const extension of vscode.extensions.all) {
    const contributes = extension.packageJSON?.contributes ?? {};
    const extensionStyles = contributes['markdown.previewStyles'] ?? [];
    const extensionScripts = contributes['markdown.previewScripts'] ?? [];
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

// The settings the built-in preview reads (previewConfig.ts), for document.
function previewConfig(document) {
  const markdown = vscode.workspace.getConfiguration('markdown', document.uri);
  const editor = vscode.workspace.getConfiguration('editor', document.uri);
  const markdownEditor = vscode.workspace.getConfiguration('[markdown]', document.uri);
  const fontSize = Math.max(8, Number(markdown.get('preview.fontSize', NaN)));
  const lineHeight = Math.max(0.6, Number(markdown.get('preview.lineHeight', NaN)));
  return {
    scrollPreviewWithEditor: markdown.get('preview.scrollPreviewWithEditor', true),
    scrollEditorWithPreview: markdown.get('preview.scrollEditorWithPreview', true),
    doubleClickToSwitchToEditor: markdown.get('preview.doubleClickToSwitchToEditor', true),
    markEditorSelection: markdown.get('preview.markEditorSelection', true),
    openMarkdownLinks: markdown.get('preview.openMarkdownLinks', 'inPreview'),
    styles: markdown.get('styles', []),
    scrollBeyondLastLine: editor.get('scrollBeyondLastLine', false),
    wordWrap: (markdownEditor['editor.wordWrap'] ?? editor.get('wordWrap', 'off')) !== 'off',
    fonts: {
      '--markdown-font-family': markdown.get('preview.fontFamily') || undefined,
      '--markdown-font-size': Number.isNaN(fontSize) ? undefined : `${fontSize}px`,
      '--markdown-line-height': Number.isNaN(lineHeight) ? undefined : String(lineHeight),
    },
  };
}

// Where a link's text points, resolved as the built-in preview resolves it (openDocumentLink.ts): a path
// relative to document, or to its workspace folder when it starts with /, trying .md when it has no
// extension. Returns the file and its fragment (e.g. a heading or L12), or nothing when it doesn't exist.
async function resolveLink(href, document) {
  const hashIndex = href.indexOf('#');
  const path = decodeURIComponent(hashIndex === -1 ? href : href.slice(0, hashIndex));
  const fragment = hashIndex === -1 ? '' : decodeURIComponent(href.slice(hashIndex + 1));
  if (!path) return { uri: document.uri, fragment, type: vscode.FileType.File };
  const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri;
  const base = path.startsWith('/') && folder ? folder : vscode.Uri.joinPath(document.uri, '..');
  for (const candidate of /\.[^/]*$/.test(path) ? [path] : [path, `${path}.md`]) {
    const uri = vscode.Uri.joinPath(base, candidate);
    try {
      return { uri, fragment, type: (await vscode.workspace.fs.stat(uri)).type };
    } catch {
      // Not there: the next candidate, or nothing.
    }
  }
  return null;
}

// The line a fragment points to in document: L12 or L12,5 (1-based), or a heading's id, e.g. #next-steps.
function fragmentLine(fragment, document) {
  const lineMatch = /^L(\d+)(?:,\d+)?$/i.exec(fragment);
  if (lineMatch) return Math.max(0, Number(lineMatch[1]) - 1);
  const slug = (text) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
  for (let line = 0; line < document.lineCount; line++) {
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(document.lineAt(line).text);
    if (heading && slug(heading[1]) === fragment.toLowerCase()) return line;
  }
  return null;
}

// follows(document) says whether the panel moves to a document that becomes active (src/extension.js).
export function createBoard(context, { follows, cardWidth, setCardWidth }) {
  let panel = null;
  let source = null;
  let renderTimer = null;
  let rendering = Promise.resolve();
  let boardScrolledEditorAt = 0;
  // Each editor's top line when it last reported its visible lines.
  const editorTops = new WeakMap();
  // The file's version the page was built from: a page that's ready renders again only if the file changed
  // since, as a needless update would cancel the first drawing of a Mermaid diagram.
  let pageVersion = -1;

  const sourceEditor = () => vscode.window.visibleTextEditors.find((editor) => editor.document === source);
  const renderBody = async (document) => {
    const html = await vscode.commands.executeCommand('markdown.api.render', document);
    // The built-in preview's wrapper, ending with a marker for the line after the last.
    return `<div class="markdown-body">${html}<div class="code-line" data-line="${document.lineCount}"></div></div>`;
  };

  async function render() {
    if (!panel || !source) return;
    const document = source;
    const content = await renderBody(document);
    if (!panel || document !== source) return;
    panel.webview.postMessage({ type: 'updateContent', source: document.uri.toString(), content, cardWidth: cardWidth(), fonts: previewConfig(document).fonts });
  }
  const scheduleRender = (delay = RENDER_DELAY_MS) => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => { rendering = rendering.then(render, render); }, delay);
  };

  // The editor's top line, so the page scrolls to the card or paragraph that line is in.
  function scrollBoard(editor) {
    if (!panel || editor.document !== source) return;
    const top = editor.visibleRanges[0]?.start.line;
    // Typing changes the visible lines too, e.g. a new last line. With the top line where it was, the board
    // stays put, instead of going back to that line (the top of the page for a file that fits in the editor).
    if (top === undefined || top === editorTops.get(editor)) return;
    editorTops.set(editor, top);
    if (Date.now() - boardScrolledEditorAt < SCROLL_ECHO_MS || !previewConfig(source).scrollPreviewWithEditor) return;
    panel.webview.postMessage({ type: 'scrollToLine', line: top });
  }

  // Scrolls the editor so line (fractional, e.g. 12.5 is halfway through line 12) is at its top, as the built-in preview does.
  function scrollEditor(line) {
    const editor = sourceEditor();
    if (!editor || typeof line !== 'number' || !Number.isFinite(line) || !previewConfig(source).scrollEditorWithPreview) return;
    const sourceLine = Math.max(0, Math.min(Math.floor(line), source.lineCount - 1));
    const column = Math.floor((line - sourceLine) * source.lineAt(sourceLine).text.length);
    boardScrolledEditorAt = Date.now();
    editor.revealRange(new vscode.Range(sourceLine, column, sourceLine + 1, 0), vscode.TextEditorRevealType.AtTop);
  }

  // The built-in preview's page (documentRenderer.ts renderDocument), with the board's toolbar and script.
  async function page(webview, fragment) {
    const document = source;
    const config = previewConfig(document);
    pageVersion = document.version;
    const { styles, scripts } = previewContributions();
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const asset = (uri) => escapeAttribute(webview.asWebviewUri(uri));
    const own = (folder, name) => asset(vscode.Uri.joinPath(context.extensionUri, folder, name));
    const builtIn = vscode.extensions.getExtension(BUILT_IN_MARKDOWN).extensionUri;
    const rule = webview.cspSource.split(';')[0];
    // The built-in preview's default (strict) policy: scripts only with the nonce, so HTML in the Markdown can't run any.
    const csp = `default-src 'none'; img-src 'self' ${rule} https: data:; media-src 'self' ${rule} https: data:; script-src 'nonce-${nonce}'; style-src 'self' ${rule} 'unsafe-inline' https: data:; font-src 'self' ${rule} https: data:;`;
    const settings = {
      source: document.uri.toString(),
      fragment: fragment || undefined,
      selectedLine: sourceEditor()?.selection.active.line,
      scrollPreviewWithEditor: config.scrollPreviewWithEditor,
      scrollEditorWithPreview: config.scrollEditorWithPreview,
      doubleClickToSwitchToEditor: config.doubleClickToSwitchToEditor,
      // The board's policy doesn't follow the built-in preview's security setting, so its warning would mislead.
      disableSecurityWarnings: true,
      webviewResourceRoot: webview.asWebviewUri(document.uri).toString(),
    };
    // A new page starts at the editor's top line, unless a link to a heading opened it (index.js scrolls there).
    const state = { line: fragment ? undefined : sourceEditor()?.visibleRanges[0]?.start.line };
    const fonts = Object.entries(config.fonts).filter(([, value]) => value !== undefined).map(([name, value]) => `${name}: ${value};`).join(' ');
    // markdown.styles: as in the built-in preview, a path is relative to the workspace folder, or else the file.
    const userStyle = (href) => {
      if (/^(https?|file):/.test(href)) return href;
      if (href.startsWith('/')) return webview.asWebviewUri(vscode.Uri.file(href)).toString();
      const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri ?? vscode.Uri.joinPath(document.uri, '..');
      return webview.asWebviewUri(vscode.Uri.joinPath(folder, href)).toString();
    };
    const bodyClasses = ['vscode-body', config.scrollBeyondLastLine && 'scrollBeyondLastLine', config.wordWrap && 'wordWrap', config.markEditorSelection && 'showEditorSelection'].filter(Boolean).join(' ');
    return `<!DOCTYPE html>
<html style="${escapeAttribute(fonts)}">
<head>
<meta http-equiv="Content-type" content="text/html;charset=UTF-8">
<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(csp)}">
<meta id="vscode-markdown-preview-data"
  data-settings="${escapeAttribute(JSON.stringify(settings))}"
  data-strings="${escapeAttribute(JSON.stringify(PREVIEW_STRINGS))}"
  data-state="${escapeAttribute(JSON.stringify({ resource: document.uri.toString() }))}"
  data-board-state="${escapeAttribute(JSON.stringify(state))}"
  data-initial-md-content="${escapeAttribute(await renderBody(document))}">
<script src="${asset(vscode.Uri.joinPath(builtIn, 'media', 'pre.js'))}" nonce="${nonce}"></script>
${styles.map((uri) => `<link rel="stylesheet" type="text/css" href="${asset(uri)}">`).join('\n')}
${(Array.isArray(config.styles) ? config.styles : []).map((href) => `<link rel="stylesheet" class="code-user-style" data-source="${escapeAttribute(href)}" href="${escapeAttribute(userStyle(href))}" type="text/css" media="screen">`).join('\n')}
<link rel="stylesheet" href="${own('media', 'board.css')}">
<base href="${asset(document.uri)}">
</head>
<body class="${bodyClasses}">
<div class="tree-outline-toolbar">
  <label title="The narrowest a card gets before the board drops a column">Card width
    <input id="card-width" type="range" min="${CARD_WIDTH.min}" max="${CARD_WIDTH.max}" step="10" value="${cardWidth()}">
  </label>
</div>
<script nonce="${nonce}" src="${own('dist', 'board-page.js')}"></script>
${scripts.map(({ uri, type }) => `<script async${type ? ` type="${escapeAttribute(type)}"` : ''} src="${asset(uri)}" nonce="${nonce}" charset="UTF-8"></script>`).join('\n')}
</body>
</html>`;
  }

  // Loads the page for source, e.g. a new panel or another file. The page's resources include the file's folder.
  async function load(fragment) {
    const { roots } = previewContributions();
    const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);
    const document = source;
    panel.title = `Board: ${document.uri.path.split('/').pop()}`;
    panel.webview.options = {
      enableScripts: true,
      enableForms: false,
      localResourceRoots: [context.extensionUri, ...roots, ...folders, vscode.Uri.joinPath(document.uri, '..')],
    };
    const html = await page(panel.webview, fragment);
    if (panel && document === source) panel.webview.html = html;
  }

  // Messages from the built-in preview's script (index.js, pre.js) and the board's (src/board-page.js).
  async function onMessage(message) {
    switch (message.type) {
      case 'openLink': return openLink(message.href);
      case 'previewStyleLoadError': return vscode.window.showWarningMessage(`Could not load 'markdown.styles': ${message.unloadedStyles.join(', ')}`);
      // The page's content is in: render again if the file changed while the page loaded.
      case 'ready': return source && source.version !== pageVersion ? scheduleRender(0) : undefined;
      // The built-in's scroll sync and double click assume one column, so the board's replace them.
      case 'scrollEditor': return scrollEditor(message.line);
      case 'showLine': return showLine(message.line);
      case 'toggle': return toggleLine(message.line);
      case 'cardWidth': return setCardWidth(clampCardWidth(message.value));
      default: return undefined;
    }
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

  // A link to a file, as the built-in preview opens it (index.js sends web links to the browser itself): a
  // Markdown file shows in the board when markdown.preview.openMarkdownLinks is inPreview, a folder in the
  // Explorer, and any other file in an editor, at the line or heading its fragment names.
  async function openLink(href) {
    if (!source || typeof href !== 'string') return undefined;
    const target = await resolveLink(href, source);
    if (!target) return undefined;
    if (target.type & vscode.FileType.Directory) return vscode.commands.executeCommand('revealInExplorer', target.uri);
    const document = await vscode.workspace.openTextDocument(target.uri).catch(() => null);
    if (document?.languageId === 'markdown' && previewConfig(source).openMarkdownLinks === 'inPreview') {
      source = document;
      return load(target.fragment);
    }
    if (!document) return vscode.commands.executeCommand('vscode.open', target.uri);
    const line = target.fragment ? fragmentLine(target.fragment, document) : null;
    const open = vscode.window.tabGroups.all.find((group) => group.tabs.some((tab) => tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === target.uri.toString()));
    const position = line === null ? undefined : new vscode.Position(line, 0);
    return vscode.window.showTextDocument(document, {
      viewColumn: open?.viewColumn ?? sourceEditor()?.viewColumn ?? vscode.ViewColumn.Active,
      selection: position && new vscode.Range(position, position),
    });
  }

  // A double click in the page puts the editor's cursor on that line.
  async function showLine(line) {
    if (!source || !Number.isInteger(line)) return;
    const editor = await vscode.window.showTextDocument(source, { viewColumn: sourceEditor()?.viewColumn });
    const position = new vscode.Position(Math.min(line, source.lineCount - 1), 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(editor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!panel || !editor || editor.document === source || !follows(editor.document)) return;
      source = editor.document;
      load();
    }),
    vscode.workspace.onDidChangeTextDocument(({ document }) => { if (document === source) scheduleRender(); }),
    vscode.window.onDidChangeTextEditorVisibleRanges(({ textEditor }) => scrollBoard(textEditor)),
    // The built-in preview's active line marker.
    vscode.window.onDidChangeTextEditorSelection(({ textEditor, selections }) => {
      if (panel && textEditor.document === source) panel.webview.postMessage({ type: 'onDidChangeTextEditorSelection', line: selections[0].active.line, source: source.uri.toString() });
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!panel || !source) return;
      // As in the built-in preview, a change to the preview's settings loads the page again.
      const previewSettings = ['markdown', 'editor.scrollBeyondLastLine', 'editor.wordWrap'];
      if (previewSettings.some((name) => event.affectsConfiguration(name))) load();
      else if (event.affectsConfiguration('treeOutline')) scheduleRender(0);
    }),
    // A board open before a reload comes back, as the built-in preview does, showing the file it showed
    // (index.js keeps the file's uri in the page's state).
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
      async deserializeWebviewPanel(webviewPanel, state) {
        const document = state?.resource && await vscode.workspace.openTextDocument(vscode.Uri.parse(state.resource)).then((opened) => opened, () => null);
        if (!document) return webviewPanel.dispose();
        source = document;
        adopt(webviewPanel);
        return load();
      },
    }),
  );

  // Makes webviewPanel the board's panel, with the built-in preview's icon.
  function adopt(webviewPanel) {
    panel = webviewPanel;
    const media = vscode.Uri.joinPath(vscode.extensions.getExtension(BUILT_IN_MARKDOWN).extensionUri, 'media');
    panel.iconPath = { light: vscode.Uri.joinPath(media, 'preview-light.svg'), dark: vscode.Uri.joinPath(media, 'preview-dark.svg') };
    panel.webview.onDidReceiveMessage(onMessage);
    panel.onDidDispose(() => { if (panel === webviewPanel) panel = null; });
  }

  return {
    // Shows document beside its editor, keeping the cursor in the editor.
    open(document) {
      const sameFile = document === source;
      source = document;
      if (panel) {
        panel.reveal(vscode.ViewColumn.Beside, true);
        // The board may already show it, e.g. after following the editor to it.
        return sameFile ? undefined : load();
      }
      // enableFindWidget: the built-in preview's Find (Ctrl+F).
      adopt(vscode.window.createWebviewPanel(VIEW_TYPE, 'Board', { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableFindWidget: true }));
      return load();
    },
    // The built-in preview's image context menu. index.js puts { id, resource, imageSource } on each image
    // as its data-vscode-context, and copies the image with that id when asked.
    copyImage({ id, resource } = {}) {
      if (!panel || resource !== source?.uri.toString()) return;
      panel.reveal();
      panel.webview.postMessage({ type: 'copyImage', source: resource, id });
    },
    openImage({ resource, imageSource } = {}) {
      if (resource === source?.uri.toString()) return openLink(imageSource);
    },
  };
}
