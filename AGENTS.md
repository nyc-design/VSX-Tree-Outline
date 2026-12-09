# Agent notes

Usage, build and release: [README.md](README.md).

- `src/tree.js` is a port of tree-online (NOTICE); keep its output identical to tree.nathanfriend.com, and `test/tree.test.mjs` (tree-online's own tests) passing.
- `src/` is ES modules (`src/package.json`); esbuild bundles `dist/extension.js` as CommonJS for the editor.
- Test in an isolated code-server with its own `--user-data-dir` and `--extensions-dir`, never the user's live one. When driving the editor with Playwright, typed newlines keep the previous line's indent, as Enter does.
