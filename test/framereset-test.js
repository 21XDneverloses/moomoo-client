'use strict';
// framereset.js: when it hides and shows the page, and that it backs off when that doesn't help.
const create = require('../src/framereset');
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
function rig() {
  const st = { wanted: true, blinks: 0, can: true, onBlink: () => {} }, log = [];
  const t = create({ wanted: () => st.wanted, blink: async () => { if (st.can) { st.blinks++; st.onBlink(); } return st.can; }, log: (l) => log.push(l) });
  let sec = 0;
  // ms(sec) = what an engine frame costs in that second
  const feed = async (n, ms, extra = '') => { for (let i = 0; i < n; i++, sec++) { const v = typeof ms === 'function' ? ms(sec) : ms; await t.line(`fps=1 cap=360 focus=1 heldMs=0 ticks=${Math.round(1000 / v)} napMs=0${extra}`); } };
  return { t, st, log, feed };
}
(async () => {
  let r = rig();
  await r.feed(1800, (s) => 0.3 + (s % 97 === 0 ? 3 : 0)); ok(r.st.blinks === 0, 'steady for 30 minutes, with a slow second now and then: never');

  // The player's PC: from minute 4 on, 0.4 ms more per frame each minute, back to 0.3 after a reset.
  r = rig(); let at = 240, worst = 0;
  r.st.onBlink = () => { at = now; };
  let now = 0;
  const cost = (s) => { now = s; const v = 0.3 + Math.max(0, s - at) / 60 * 0.4; worst = Math.max(worst, v); return v; };
  await r.feed(3600, cost);
  ok(worst < 1 && r.st.blinks > 10 && r.st.blinks < 60, `an hour of the slowdown from the player's log: never above ${worst.toFixed(2)} ms (was 8 ms after 15 minutes), ${r.st.blinks} resets`);
  ok(r.log.length === r.st.blinks && r.log.every((l) => /^frame-reset helped: msPerFrame/.test(l)), 'each one logged as helped');

  r = rig(); await r.feed(60, 0.3); await r.feed(3600, 2); ok(r.st.blinks === 1 && /did not help/.test(r.log[0]), 'slower for another reason: tried once, not again and again');
  r = rig(); await r.feed(60, 0.3); await r.feed(3600, (s) => 1 + s / 1000 * 2); ok(r.st.blinks <= 6, `slower and slower and it never helps: ${r.st.blinks} tries in an hour`);
  r = rig(); await r.feed(60, 0.3); r.st.wanted = false; await r.feed(200, 2); ok(r.st.blinks === 0, 'not in the menu');
  r = rig(); await r.feed(60, 0.3); await r.feed(200, 2, ' bg=1'); ok(r.st.blinks === 0, 'not in the background');
  r = rig(); await r.feed(60, 0.3); for (let i = 0; i < 100; i++) await r.t.line('fps=1 cap=360 focus=1 heldMs=400 ticks=500 napMs=0'); ok(r.st.blinks === 0, 'not while a mouse button is down');
  r = rig(); await r.feed(60, 0.3); for (let i = 0; i < 100; i++) await r.t.line('fps=60 cap=60 focus=1 heldMs=0 ticks=90 napMs=0'); ok(r.st.blinks === 0, 'another cap is not a slowdown');
  r = rig(); for (let i = 0; i < 100; i++) await r.t.line('fps=165 cap=165 focus=1 heldMs=0 ticks=' + (i < 50 ? 800 : 640) + ' napMs=' + (i < 50 ? 550 : 640)); ok(r.st.blinks === 0, 'CPU Saver resting more is not a slowdown');
  r = rig(); r.st.can = false; await r.feed(60, 0.3); await r.feed(200, 2); ok(r.log.length > 5 && r.log.length < 16 && r.log.every((l) => /not possible now/.test(l)), 'the page could not be reset: says so, tries again every 15 s');
  r = rig(); await r.feed(60, 0.3); r.t.reset(); await r.feed(200, 2); ok(r.st.blinks === 0, 'a new page starts over');
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
