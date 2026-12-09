# Tree Outline

Type an indented outline and see its folder tree beside it as you type, like [tree.nathanfriend.com](https://tree.nathanfriend.com). It's for sketching a project's file layout as the first step of an outline, then copying the tree to an agent.

```tree
services
  backend
    client_api
  frontend
```

becomes

```
.
└── services/
    ├── backend/
    │   └── client_api
    └── frontend
```

## Use

- **Tree Outline: New Outline** opens a new Markdown file with an empty ` ```tree ` block and the preview beside it. Save it like any file.
- In any Markdown or text file, press the tree icon in the editor's title bar (**Tree Outline: Open Tree Preview to the Side**).
- One item per line. Indent an item under the one above it to put it inside. Blank lines are skipped, and a leading `- ` bullet is ignored.
- In Markdown, the preview shows the ` ```tree ` block the cursor is in.
- The preview follows you to another text file or Markdown file with a ` ```tree ` block. Other Markdown files, such as a README, and code files leave it on the outline it shows. Opening the preview from a Markdown file without ` ```tree ` blocks treats the whole file as one outline.
- **Copy** in the preview, or **Tree Outline: Copy Tree**, copies the tree.
- The preview's switches match the website's: **Fancy** (`├──` or ASCII `|--`), **Full path**, **Trailing /** and **Root .**. They are the `treeOutline.*` settings.
- With `treeOutline.writeOnSave` on, saving a Markdown file puts each ` ```tree ` block's tree in a ` ```tree-output ` block right after it, so the file holds both.

## In the Markdown preview

VS Code's own Markdown preview (**Markdown: Open Preview to the Side**) also shows a file's trees, so one file can hold a tree, a ` ```mermaid ` flow (built into VS Code 1.149 and later) and a checklist, all live as you type.

- A ` ```tree ` block shows its tree, drawn with the `treeOutline.*` settings.
- `- [ ]` and `- [x]` items show checkboxes.
- Each `##` section becomes a card, and the cards sit side by side as the pane allows (at least `treeOutline.cardWidth` pixels each, 180 by default). Text before the first `##` stays above them. Each card goes in the column with the most room, so cards of different heights pack without gaps. `treeOutline.board` picks the files: `auto` (Markdown files with a ` ```tree ` block), `always` or `never`.
- Text shrinks with its card: full size while the inside of the card is 240px wide or more, then smaller, down to 8px. A tree or code block still too wide shrinks further, down to 8px, and scrolls beyond that. `markdown.preview.fontSize` sets the full size.

## Board preview

**Tree Outline: Open Board Preview to the Side** (the layout icon in a Markdown file's title bar) shows the same rendering in a page of Tree Outline's own. The built-in Markdown extension still renders the file, with every extension's additions, and the page is built like its preview: it runs the built-in preview's own page script and follows its settings. So links, in-page anchors, copy buttons on code blocks, the active line marker, the image menu (**Copy Image**, **Open Image**), double-click to the editor, Find and restoring after a reload work as they do there. On top of that:

- Ticking a checkbox ticks it in the file, and the board and editor stay where they were.
- The **Card width** slider sets how narrow cards get, so more or fewer fit side by side.
- Scrolling is synced both ways, as in the built-in preview (`markdown.preview.scrollPreviewWithEditor` and `markdown.preview.scrollEditorWithPreview`). With cards side by side, the leftmost card at the top sets the editor's position.
- Like the tree preview, the board follows you to another Markdown file with a ` ```tree ` block and stays put for other files.

Differences from the built-in preview: the board always uses the strict content security policy and ignores **Markdown: Change Preview Security Settings**, and front matter has no settings menu.

## Development

```sh
npm ci
npm test
npm run build
npx @vscode/vsce package --no-dependencies
```

Pushing a tag `nyc-design.tree-outline-v<version>` releases the VSIX, after checking the version against `package.json`. Coder-Workspaces installs it by naming it in an image manifest's `github` key: `"nyc-design.tree-outline": "nyc-design/VSX-Tree-Outline"`.

The parser and the tree drawing are ported from [tree-online](https://gitlab.com/nfriend/tree-online) by Nathan Friend (see [NOTICE](NOTICE)); its tests run against the port.
