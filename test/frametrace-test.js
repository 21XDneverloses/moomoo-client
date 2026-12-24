'use strict';
// frametrace.js: when it records, what the summary says, and that it gives up quietly.
const create = require('../src/frametrace');
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const PID = 7;
const X = (tid, name, ts, dur, pid = PID) => ({ pid, tid, name, ph: 'X', ts, dur });
const events = (ms) => [
  { pid: PID, tid: 1, name: 'thread_name', ph: 'M', args: { name: 'CrRendererMain' } }, { pid: PID, tid: 2, name: 'thread_name', ph: 'M', args: { name: 'Compositor' } },
  X(1, 'RunTask', 0, 10000), X(1, 'PageAnimator::serviceScriptedAnimations', 0, 1000), X(1, 'Slow Step', 1000, ms * 1000),
  X(1, 'RunTask', 20000, 10000), X(1, 'PageAnimator::serviceScriptedAnimations', 20000, 1000), X(1, 'Slow Step', 21000, ms * 1000),
  X(2, 'Draw', 0, 500), X(1, 'Other', 0, 9e6, 99)];
const s = create.summarize(events(4), PID);
ok(s.frames === 2 && /^RunTask=5\.000x1\.0 Slow_Step=4\.000x1\.0 PageAnimator::serviceScriptedAnimations=1\.000x1\.0$/.test(s.main), 'self time per frame, longest first: ' + s.main);
ok(s.compositor === 'Draw=0.250x0.5', 'the compositor thread on its own');
ok(!/Other/.test(s.main), 'other processes are left out');

function rig(over = {}) {
  const log = [], subs = new Set(); let starts = 0, clears = 0;
  const dbg = { on: (_n, f) => subs.add(f), removeListener: (_n, f) => subs.delete(f),
    sendCommand: async (c) => {
      if (over.fail) throw new Error('nope');
      if (c === 'Tracing.start') starts++;
      if (c === 'HeapProfiler.collectGarbage') clears++;
      if (c === 'Performance.getMetrics' && over.noCounts) throw new Error('no');
      if (c === 'Performance.getMetrics') return { metrics: [{ name: 'Timestamp', value: 9 }, { name: 'Nodes', value: 1400 - clears }, { name: 'TaskDuration', value: 3 }, { name: 'Frames', value: 0 }] };
      if (c === 'Tracing.end') setImmediate(() => { for (const f of [...subs]) f(null, 'Tracing.dataCollected', { value: events(4) }); for (const f of [...subs]) f(null, 'Tracing.tracingComplete', {}); });
    } };
  const st = { wanted: true };
  const t = create({ wanted: () => st.wanted, target: () => ({ dbg, pid: PID }), log: (l) => log.push(l) });
  return { t, st, log, subs, starts: () => starts, clears: () => clears, feed: async (n, ticks, extra = ' focus=1') => { for (let i = 0; i < n; i++) await t.line(`fps=1${extra} ticks=${ticks}`); } };
}
(async () => {
  let r = rig();
  await r.feed(19, 1000); ok(r.starts() === 0, 'nothing in the first 20 s');
  await r.feed(1, 1000); ok(r.starts() === 1 && r.log.length === 3 && /^frame-trace 1 after=20s msPerFrame=1\.00 frames=2 main /.test(r.log[0]), 'then one recording');
  ok(/ holds Nodes=1400$/.test(r.log[2]) && r.clears() === 0, 'it counts what the page holds, and clears nothing yet');
  await r.feed(60, 800); ok(r.starts() === 1, 'frames 1.25x slower: no new one');
  while (r.starts() < 2 && r.log.length < 9) await r.feed(1, 500);
  ok(r.starts() === 2, 'frames 2x slower: a second one');
  ok(r.clears() === 1 && r.log.some((l) => / holds after clearing Nodes=1399$/.test(l)), 'then memory is cleared once and counted again');
  await r.feed(6, 1000); ok(r.log.some((l) => l === 'frame-trace 2 memory cleared: msPerFrame 2.00 -> 1.00'), 'and the time per frame after it is logged');
  for (const k of [300, 180, 110, 70, 40, 25, 15]) await r.feed(18, k);
  ok(r.starts() === 6 && r.clears() === 5 && r.log.filter((l) => /memory cleared:/.test(l)).length === 5, 'at most 6 per page load, each with its result');
  r.t.reset(); await r.feed(20, 1000); ok(r.starts() === 7 && r.subs.size === 0, 'a reload starts over; no listener left behind');
  r = rig(); r.st.wanted = false; await r.feed(40, 1000); ok(r.starts() === 0, 'off: never records');
  r = rig(); await r.feed(40, 1000, ' focus=0'); await r.feed(40, 1000, ' focus=1 bg=1'); ok(r.starts() === 0, 'not in the background');
  r = rig({ noCounts: true }); await r.feed(20, 1000); await r.feed(18, 500);
  ok(r.starts() === 2 && r.clears() === 1 && r.log.some((l) => / holds \?$/.test(l)) && !r.log.some((l) => /unavailable/.test(l)), 'no counts: the rest still works');
  r = rig({ fail: true }); await r.feed(60, 1000); ok(r.log.length === 1 && /unavailable: nope/.test(r.log[0]) && r.subs.size === 0, 'refused: one line, then quiet');
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
