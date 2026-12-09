# Agent notes

Usage, build and release: [README.md](README.md).

- `src/tree.js` is a port of tree-online (NOTICE); keep its output identical to tree.nathanfriend.com, and `test/tree.test.mjs` (tree-online's own tests) passing.
- `src/` is ES modules (`src/package.json`); esbuild bundles `dist/extension.js` as CommonJS for the editor.
- `src/markdown-preview.js` is a markdown-it plugin for the built-in Markdown preview (`extendMarkdownIt`, `media/markdown-preview.css`). The preview calls it in the extension host, so it reads settings per render; `test/markdown-preview.test.mjs` runs it on plain markdown-it.
- The board preview (`src/board.js`, page `src/board-page.js`) gets its HTML from the built-in `markdown.api.render` and builds its page like the built-in preview (`markdownPreview` in vscode `extensions/markdown-language-features`), loading every extension's `markdown.previewStyles`/`previewScripts` plus the built-in `media/index.js` and `pre.js`; keep `previewConfig`, the page's `data-settings` and handled messages in step with upstream. `board-page.js` points `acquireVsCodeApi` at its own API object so `index.js` can acquire it too. The built-in `revealLine`/`didClick` assume one column, so the board syncs scrolling itself. In code-server the built-in preview can't send clicks to an extension (command links off, `code-oss:` links dropped in web), which is why ticking lives in the board.
- Test in an isolated code-server with its own `--user-data-dir` and `--extensions-dir`, never the user's live one. When driving the editor with Playwright, typed newlines keep the previous line's indent, as Enter does.
- `media/cards.js` is a `markdown.previewScripts` entry, so it runs in the built-in preview and the board. It watches DOM mutations, because the built-in preview adds its first content without firing `vscode.markdown.updateContent`.
