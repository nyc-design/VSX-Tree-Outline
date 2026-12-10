import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineAtPosition, lineSpans, positionOfLine } from '../src/line-map.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
// A place the editor scrolled the board to must give that line back, or the two keep moving each other.
const roundTrips = (spans, lines) => { for (const line of lines) close(lineAtPosition(spans, positionOfLine(spans, line)), line); };

test('lines inside a Mermaid diagram map to places inside it, and back', () => {
  // A heading, a diagram on lines 1 to 24 (no lined elements of its own), a paragraph, then the end marker.
  const spans = lineSpans([
    { line: 0, top: 56, bottom: 90 },
    { line: 26, top: 446, bottom: 468 },
    { line: 28, top: 492, bottom: 492 },
  ]);
  close(positionOfLine(spans, 13), 56 + (13 / 26) * (446 - 56));
  roundTrips(spans, [0, 1, 13, 25.5, 26, 27]);
  // Halfway down the diagram is halfway through its lines, not the paragraph after it.
  close(lineAtPosition(spans, 251), 13);
});

test('a file that ends with a diagram maps through it to the end marker, not back to the top', () => {
  const spans = lineSpans([
    { line: 0, top: 56, bottom: 90 },
    { line: 26, top: 1000, bottom: 1000 },
  ]);
  close(positionOfLine(spans, 20), 56 + (20 / 26) * (1000 - 56));
  roundTrips(spans, [1, 12, 20, 25]);
  assert.equal(lineAtPosition(spans, 1000), 26);
  assert.equal(lineAtPosition(spans, 1500), 26);
});

test('the innermost element that starts on a line gives its place', () => {
  // A list on line 5 whose first item is on line 5 too.
  const spans = lineSpans([
    { line: 5, top: 100, bottom: 300 },
    { line: 5, top: 110, bottom: 130 },
    { line: 6, top: 140, bottom: 160 },
  ]);
  assert.equal(positionOfLine(spans, 5), 110);
  close(positionOfLine(spans, 5.5), 125);
});

test('with cards side by side the leftmost card\'s line wins, and a card\'s last element ends at its own bottom', () => {
  const spans = lineSpans([
    // The left card: a heading and a long paragraph.
    { line: 0, top: 100, bottom: 130 },
    { line: 2, top: 140, bottom: 540 },
    // The right card starts beside the left one.
    { line: 20, top: 100, bottom: 130 },
    { line: 22, top: 140, bottom: 200 },
    // The end marker, under both.
    { line: 30, top: 560, bottom: 560 },
  ]);
  close(lineAtPosition(spans, 120), 1);
  // Halfway down the left card's paragraph, which the right card's lines follow in the file.
  close(lineAtPosition(spans, 340), 11);
  close(positionOfLine(spans, 11), 340);
  // Under the left card, the right card's last line runs on to the end marker.
  close(lineAtPosition(spans, 550), 22 + ((550 - 140) / (560 - 140)) * (30 - 22));
});

test('a page with no lined elements has no line and no place', () => {
  assert.equal(positionOfLine(lineSpans([]), 3), undefined);
  assert.equal(lineAtPosition(lineSpans([]), 100), undefined);
});
