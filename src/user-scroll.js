// Tells the user's own scrolling of the board from scrolls the page causes itself, e.g. Mermaid redrawing a
// diagram or a scroll the editor asked for. Only the user's own scrolling moves the editor (src/board-page.js).
// Times are in milliseconds, e.g. performance.now().

// A scroll counts as the user's this long after their last wheel turn, key press, touch move or pointer release.
export const USER_INPUT_MS = 500;
// Each scroll of the user's keeps the next one theirs this long, e.g. the page gliding on after a touch ends.
export const USER_GLIDE_MS = 150;

export function createUserScroll() {
  let until = 0;
  // A pointer held down, e.g. dragging the scrollbar, scrolls for as long as it is held.
  let held = false;
  const extend = (time) => { until = Math.max(until, time); };
  return {
    input(now) { extend(now + USER_INPUT_MS); },
    press() { held = true; },
    release(now) {
      if (!held) return;
      held = false;
      extend(now + USER_INPUT_MS);
    },
    // Whether the user is scrolling the board at now.
    active: (now) => held || now < until,
    // Whether a scroll at now is the user's.
    scrolled(now) {
      if (!held && now >= until) return false;
      extend(now + USER_GLIDE_MS);
      return true;
    },
  };
}
