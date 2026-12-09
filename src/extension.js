// Tree Outline: type an indented outline and see its tree diagram beside it as you type, like
// tree.nathanfriend.com. The preview follows the editor in use when it holds an outline (followsFile in
// src/outline.js) and shows the ```tree block the cursor is in. Opening the preview or copying from a
// Markdown file without ```tree blocks treats the whole file as one outline. The built-in Markdown preview
// also draws ```tree blocks, checklists and a board of ## sections (src/markdown-preview.js), and the
// board preview shows that rendering with live checkboxes and a card width slider (src/board.js).
import * as vscode from 'vscode';
import { generateTree, parseInput } from './tree.js';
import { followsFile, outlineAt, treeOutputEdits } from './outline.js';
import { treeOutlinePlugin } from './markdown-preview.js';
import { clampCardWidth, createBoard } from './board.js';

const VIEW_TYPE = 'treeOutline.preview';
const OUTLINE_LANGUAGES = ['markdown', 'plaintext'];
// The preview's switches and the settings that keep them, e.g. 'fancy' → treeOutline.fancy.
const OPTION_KEYS = ['fancy', 'fullPath', 'trailingSlash', 'rootDot'];

const settings = () => vscode.workspace.getConfiguration('treeOutline');
const options = () => Object.fromEntries(OPTION_KEYS.map((key) => [key, settings().get(key)]));
const isOutline = (document) => OUTLINE_LANGUAGES.includes(document?.languageId);
const follows = (document) => Boolean(document) && followsFile(document.languageId, document.getText());

export function render(outline, { fancy, fullPath, trailingSlash, rootDot } = options()) {
  return generateTree(parseInput(outline), { charset: fancy ? 'utf-8' : 'ascii', fullPath, trailingDirSlash: trailingSlash, rootDot });
}

// The tree for document at its editor's cursor, or at the top when no editor shows it.
function treeOf(document) {
  const editor = vscode.window.visibleTextEditors.find((visible) => visible.document === document);
  return render(outlineAt(document.getText(), editor?.selection.active.line ?? 0));
}

function copyTree(tree) {
  return vscode.env.clipboard.writeText(tree).then(() => vscode.window.setStatusBarMessage('Tree copied', 2000));
}

// The one preview panel. source is the document it shows, kept while focus is in the preview itself.
function createPreview(context) {
  let panel = null;
  let source = follows(vscode.window.activeTextEditor?.document) ? vscode.window.activeTextEditor.document : null;
  let posted = '';

  function update() {
    if (!panel) return;
    const message = {
      type: 'tree',
      tree: source ? treeOf(source) : '',
      name: source ? source.uri.path.split('/').pop() : '',
      uri: source?.uri.toString() ?? '',
      options: options(),
    };
    const text = JSON.stringify(message);
    if (text === posted) return;
    posted = text;
    panel.title = message.name ? `Tree: ${message.name}` : 'Tree';
    panel.webview.postMessage(message);
  }

  // Sets up a new or restored panel. Its page is media/preview.html with dist/preview.js.
  function adopt(webviewPanel) {
    panel = webviewPanel;
    posted = '';
    const dist = vscode.Uri.joinPath(context.extensionUri, 'dist');
    const media = vscode.Uri.joinPath(context.extensionUri, 'media');
    const { webview } = panel;
    webview.options = { enableScripts: true, localResourceRoots: [dist, media] };
    const asset = (folder, name) => webview.asWebviewUri(vscode.Uri.joinPath(folder, name)).toString();
    return vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, 'preview.html')).then((bytes) => {
      webview.html = new TextDecoder().decode(bytes)
        .replaceAll('{{cspSource}}', webview.cspSource)
        .replace('{{style}}', asset(media, 'preview.css'))
        .replace('{{script}}', asset(dist, 'preview.js'));
    });
  }

  function listen(webviewPanel) {
    webviewPanel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === 'ready') {
        posted = '';
        update();
      }
      if (message.type === 'copy' && source) await copyTree(treeOf(source));
      if (message.type === 'option' && OPTION_KEYS.includes(message.key)) {
        await settings().update(message.key, Boolean(message.value), vscode.ConfigurationTarget.Global);
      }
    });
    webviewPanel.onDidDispose(() => {
      if (panel === webviewPanel) panel = null;
    });
  }

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!follows(editor?.document)) return;
      source = editor.document;
      update();
    }),
    vscode.workspace.onDidChangeTextDocument(({ document }) => { if (document === source) update(); }),
    vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => { if (textEditor.document === source) update(); }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      if (document !== source) return;
      source = null;
      update();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => { if (event.affectsConfiguration('treeOutline')) update(); }),
    // A preview open before a reload comes back, showing the file it showed (the page keeps its uri).
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
      async deserializeWebviewPanel(webviewPanel, state) {
        if (state?.uri) source = vscode.workspace.textDocuments.find((document) => document.uri.toString() === state.uri) ?? (await vscode.workspace.openTextDocument(vscode.Uri.parse(state.uri)).then((document) => document, () => null));
        listen(webviewPanel);
        await adopt(webviewPanel);
      },
    }),
  );

  return {
    // Shows the preview beside document's editor, keeping the cursor in the editor.
    async open(document) {
      if (document) source = document;
      if (panel) {
        panel.reveal(vscode.ViewColumn.Beside, true);
        update();
        return;
      }
      const created = vscode.window.createWebviewPanel(VIEW_TYPE, 'Tree', { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
      listen(created);
      await adopt(created);
    },
  };
}

export function activate(context) {
  const preview = createPreview(context);
  const cardWidth = () => clampCardWidth(settings().get('cardWidth'));
  const board = createBoard(context, {
    follows: (document) => document.languageId === 'markdown' && follows(document),
    cardWidth,
    setCardWidth: (width) => settings().update('cardWidth', width, vscode.ConfigurationTarget.Global),
  });
  const activeOutline = () => {
    const document = vscode.window.activeTextEditor?.document;
    return isOutline(document) ? document : undefined;
  };
  const register = (id, handler) => context.subscriptions.push(vscode.commands.registerCommand(id, handler));

  register('treeOutline.openPreview', () => preview.open(activeOutline()));
  register('treeOutline.openBoard', () => {
    const document = vscode.window.activeTextEditor?.document;
    if (document?.languageId !== 'markdown') return vscode.window.showInformationMessage('Open a Markdown file to show it as a board.');
    return board.open(document);
  });
  register('treeOutline.board.copyImage', (image) => board.copyImage(image));
  register('treeOutline.board.openImage', (image) => board.openImage(image));
  register('treeOutline.copyTree', () => {
    const document = activeOutline();
    if (!document) return vscode.window.showInformationMessage('Open a Markdown or text file with an outline to copy its tree.');
    return copyTree(treeOf(document));
  });
  // A new Markdown file with an empty ```tree block, the cursor inside it, and the preview beside it.
  register('treeOutline.newOutline', async () => {
    const document = await vscode.workspace.openTextDocument({ language: 'markdown', content: '```tree\n\n```\n' });
    const editor = await vscode.window.showTextDocument(document);
    editor.selection = new vscode.Selection(1, 0, 1, 0);
    await preview.open(document);
  });

  // treeOutline.writeOnSave puts each ```tree block's tree in a ```tree-output block after it.
  context.subscriptions.push(vscode.workspace.onWillSaveTextDocument((event) => {
    const { document } = event;
    if (document.languageId !== 'markdown' || !settings().get('writeOnSave')) return;
    const edits = treeOutputEdits(document.getText(), (outline) => render(outline));
    if (!edits.length) return;
    const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    event.waitUntil(Promise.resolve(edits.map(({ from, to, lines }) => {
      // A block closing on the last line has no line after it, so the output starts on a new line.
      if (from >= document.lineCount) return vscode.TextEdit.insert(document.lineAt(document.lineCount - 1).range.end, eol + lines.join(eol));
      return vscode.TextEdit.replace(new vscode.Range(from, 0, to, 0), lines.join(eol) + eol);
    })));
  }));

  // The Markdown preview reads the settings on each render, so a change only needs a refresh.
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration('treeOutline')) vscode.commands.executeCommand('markdown.preview.refresh');
  }));
  // The built-in Markdown preview calls extendMarkdownIt (package.json: markdown.markdownItPlugins).
  // Its markdown.api.render, which the board uses, runs the same plugins.
  return {
    extendMarkdownIt: (md) => md.use(treeOutlinePlugin, {
      render: (outline) => render(outline),
      board: () => settings().get('board'),
      cardWidth,
    }),
  };
}

export function deactivate() {}
