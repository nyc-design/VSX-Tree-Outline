import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserScroll, USER_GLIDE_MS, USER_INPUT_MS } from '../src/user-scroll.js';

test('a scroll with no input in the board is not the user\'s, however late it comes', () => {
  const userScroll = createUserScroll();
  // E.g. Mermaid redrawing a diagram seconds after an edit in the editor.
  assert.equal(userScroll.scrolled(0), false);
  assert.equal(userScroll.scrolled(5000), false);
  assert.equal(userScroll.active(5000), false);
});

test('a scroll soon after a wheel turn or key press is the user\'s', () => {
  const userScroll = createUserScroll();
  userScroll.input(1000);
  assert.equal(userScroll.active(1000), true);
  assert.equal(userScroll.scrolled(1000 + USER_INPUT_MS - 1), true);
  assert.equal(createUserScroll().scrolled(1000), false);
});

test('the page gliding on after the input ends stays the user\'s, and stops being so once it rests', () => {
  const userScroll = createUserScroll();
  userScroll.input(0);
  let time = USER_INPUT_MS - 1;
  // A scroll every 100 ms, as after a touch ends, for two seconds.
  for (; time < 2000; time += 100) assert.equal(userScroll.scrolled(time), true);
  // The last scroll was at time - 100, so the next one comes after the glide has ended.
  assert.equal(userScroll.scrolled(time - 100 + USER_GLIDE_MS), false);
});

test('a held pointer scrolls for as long as it is held, e.g. dragging the scrollbar', () => {
  const userScroll = createUserScroll();
  userScroll.press();
  assert.equal(userScroll.scrolled(60000), true);
  userScroll.release(60000);
  assert.equal(userScroll.scrolled(60000 + USER_INPUT_MS - 1), true);
  assert.equal(userScroll.scrolled(60000 + USER_INPUT_MS + USER_GLIDE_MS), false);
});

test('a pointer moving with no button down is not a release', () => {
  const userScroll = createUserScroll();
  userScroll.release(1000);
  assert.equal(userScroll.active(1000), false);
});
