// Maps source lines to places in the board's page and back, for its scroll sync (src/board-page.js). Both
// ways use the same spans, so a place the editor scrolled the board to gives that line back.
// elements are the page's lined elements in document order: { line, top, bottom }, in page coordinates.

// One span per source line that starts an element, in line order: { line, top, end, endLine }. A span runs
// from its element's top to where the next line's element starts, e.g. through a Mermaid diagram, which has
// no lined elements of its own. It ends at its element's bottom when the next one starts no lower (the next
// card over) or is missing.
export function lineSpans(elements) {
  // The innermost element that starts on a line is the last one, e.g. a list item's paragraph, not the list.
  const starts = [...new Map(elements.map((element) => [element.line, element])).values()].sort((first, second) => first.line - second.line);
  return starts.map(({ line, top, bottom }, index) => {
    const next = starts[index + 1];
    return next && next.top > top ? { line, top, end: next.top, endLine: next.line } : { line, top, end: bottom, endLine: next?.line ?? line };
  });
}

// Where source line (fractional) is in the page, or undefined for a page with no lined elements.
export function positionOfLine(spans, line) {
  const span = spans.findLast((candidate) => candidate.line <= line) ?? spans[0];
  if (!span) return undefined;
  const fraction = span.endLine > span.line ? Math.max(0, Math.min(1, (line - span.line) / (span.endLine - span.line))) : 0;
  return span.top + fraction * (span.end - span.top);
}

// The source line (fractional) at position. With cards side by side, the leftmost card's line wins, as it
// comes first in the file.
export function lineAtPosition(spans, position) {
  const span = spans.find((candidate) => candidate.top <= position && position < candidate.end);
  if (span) return span.line + ((position - span.top) / (span.end - span.top)) * (span.endLine - span.line);
  // Between spans, e.g. the gap under a row of cards: the line the nearest span above ends at.
  const above = spans.filter((candidate) => candidate.end <= position);
  if (!above.length) return spans[0]?.line;
  return above.reduce((nearest, candidate) => (candidate.end >= nearest.end ? candidate : nearest)).endLine;
}
