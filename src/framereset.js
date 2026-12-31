'use strict';
// Keeps frames from getting slower the longer you play, without a reload.
//
// Found 2026-12-30 from a player's log and Chromium's source (156): the
// compositor keeps statistics about recent frames. When more than 300 frames
// wait at once (thousands of engine frames a second make that easy), the oldest
// is thrown away and the list never empties again (cc/metrics/frame_sorter.cc).
// From then on every small tracker the page starts and stops is kept forever
// (frame_sequence_tracker_collection.cc) and gone through on every frame:
// about 0.4 ms more per frame each minute. Hiding the page clears it.
//
// So this watches what an engine frame costs, from the one diagnostics line a
// second, and when it has clearly grown hides and shows the page in the same
// instant (gamewindow.js). If that didn't help, something else was slow (a big
// fight), and it waits longer each time before trying again.
const WINDOW = 10, SETTLE = 2, GROWTH = 1.5, EXTRA = 0.4, HELPED = 0.8;
const WAIT = 60, WAIT_MAX = 1920, RETRY = 15;
const median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];

// wanted() = allowed right now; blink() = does it, resolves to true when done; log(text)
module.exports = function createFrameReset({ wanted, blink, log }) {
  let recent = [], base = 0, cap = '', since = WAIT, wait = WAIT, check = null, busy = false, page = 0, skip = 0;
  const reset = () => { recent = []; base = 0; cap = ''; since = WAIT; wait = WAIT; check = null; skip = 0; page++; };
  async function line(text) {
    const ticks = / ticks=(\d+)/.exec(text);
    if (!ticks || busy) return;
    since++;
    if (skip) { skip--; return; }   // the first seconds after a reset still settle
    const c = (/ cap=(\d+)/.exec(text) || [])[1] || '';
    if (!wanted() || !/ focus=1/.test(text) || / bg=1/.test(text)) { recent = []; return; }
    // Another cap is another way of waiting between frames: start over.
    if (c !== cap) { cap = c; recent = []; base = 0; check = null; }
    const nap = Number((/ napMs=(\d+)/.exec(text) || [])[1]) || 0;
    recent.push(Math.max(0, 1000 - nap) / Math.max(1, Number(ticks[1])));
    if (recent.length > WINDOW) recent.shift();
    if (recent.length < WINDOW) return;
    const ms = median(recent);
    if (check) {
      const helped = ms < check.before * HELPED;
      wait = helped ? WAIT : Math.min(WAIT_MAX, wait * 2);
      log(`frame-reset ${helped ? 'helped' : 'did not help'}: msPerFrame ${check.before.toFixed(2)} -> ${ms.toFixed(2)}`);
      check = null; base = ms;
      return;
    }
    if (!base || ms < base) base = ms;
    if (since < wait || ms < base * GROWTH || ms < base + EXTRA) return;
    if (/ heldMs=[1-9]/.test(text)) return;   // not while a mouse button is down
    const mine = page;
    busy = true;
    let done = false;
    try { done = await blink(); } catch { /* counts as not done */ } finally { busy = false; }
    if (mine !== page) return;
    // Not possible just now (alt-tabbed, page too busy to answer): again in a while.
    if (!done) { since = wait - RETRY; log(`frame-reset not possible now: msPerFrame ${ms.toFixed(2)}, usual ${base.toFixed(2)}`); return; }
    since = 0;
    check = { before: ms };
    recent = [];
    skip = SETTLE;
  }
  return { line, reset };
};
