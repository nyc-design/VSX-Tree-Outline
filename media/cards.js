// Board cards (src/markdown-preview.js), in the built-in Markdown preview and the board preview, which
// both load markdown.previewScripts:
// - A tree or code block wider than its card shrinks its text to fit, down to MIN_FONT_PX, then scrolls.
// - Where display: grid-lanes (CSS masonry) isn't supported, e.g. Chrome in 2026, each card spans grid
//   rows as tall as itself, so a short card sits right under the card above it (media/markdown-preview.css).
(() => {
  const MIN_FONT_PX = 8;
  const BLOCKS = '.tree-outline-card pre:not(.mermaid)';
  const packs = !CSS.supports('display', 'grid-lanes');
  if (packs) document.documentElement.classList.add('tree-outline-packed');

  // Each block's width when it was last fitted: a resize that keeps the width (the block got shorter
  // because its text shrank) needs no new fit.
  const fittedWidths = new WeakMap();
  function fit(block) {
    const text = block.querySelector('code') ?? block;
    text.style.fontSize = '';
    fittedWidths.set(block, block.clientWidth);
    const style = getComputedStyle(block);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const available = block.clientWidth - padding;
    let size = parseFloat(getComputedStyle(text).fontSize);
    // Monospace text narrows in proportion to its size; the extra passes catch rounding.
    for (let pass = 0; pass < 3 && block.scrollWidth - padding > available + 0.5 && size > MIN_FONT_PX; pass++) {
      size = Math.max(MIN_FONT_PX, Math.floor(size * (available / (block.scrollWidth - padding)) * 10) / 10);
      text.style.fontSize = `${size}px`;
    }
  }

  // The grid's rows are 1px with no gap, so a card 300px tall spans 300 rows plus the board's gap.
  function pack(card) {
    const gap = parseFloat(getComputedStyle(card.parentElement).columnGap) || 0;
    const rows = `span ${Math.ceil(card.getBoundingClientRect().height + gap)}`;
    if (card.style.gridRowEnd !== rows) card.style.gridRowEnd = rows;
  }

  // A card's span doesn't change its height (cards align to the top of their area), so packing can't loop.
  const resized = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (!target.isConnected) continue;
      if (target.matches('pre')) {
        if (fittedWidths.get(target) !== target.clientWidth) fit(target);
      } else pack(target);
    }
  });

  // New content (the first render, or an edit): fit and watch every block, and pack every card.
  function update() {
    resized.disconnect();
    for (const block of document.querySelectorAll(BLOCKS)) {
      fit(block);
      resized.observe(block);
    }
    if (!packs) return;
    for (const card of document.querySelectorAll('.tree-outline-card')) {
      pack(card);
      resized.observe(card);
    }
  }
  // The previews add content after this script runs (the built-in one on load, the board on each render),
  // and update it in place (morphdom), which edits text and drops the styles set here without adding
  // elements. Packing right away, before the browser lays the page out, keeps cards from being 1px tall
  // for a frame, which would shrink the page and reset its scroll to the top. The changes update() makes
  // itself are taken off the queue, so they don't run it again.
  const changes = new MutationObserver(() => {
    update();
    changes.takeRecords();
  });
  changes.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style'] });
  update();
})();
