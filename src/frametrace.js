'use strict';
// Beta only: finds out what makes frames slower the longer you play.
//
// The log lines show when the time per frame grows, but not which part of the
// browser it goes to: the page's own drawing and the client's overlays stay the
// same (1.0.64 log, 2026-12-23). So once a match is running, this records a
// quarter of a second of Chromium's own timing (the same data as the DevTools
// Performance panel) and writes a short summary to diagnostics.log: step name,
// milliseconds per frame, times per frame. It records again each time frames
// have become 1.5x slower, at most 6 times per page load. Comparing the
// summaries shows the step that grew.
//
// It also counts what the page is holding (elements, listeners, observers...).
// When frames have got slower it clears unused memory once, counts again, and
// logs the time per frame over the next seconds. If that drops back, leftover
// objects are the cause; if it doesn't, they aren't.
//
// Only step names, counts and times are kept: no page content, addresses or messages.
// Nothing is sent anywhere, and the page's own data isn't changed.
const LENGTH = 250, FIRST = 20, WINDOW = 10, GROWTH = 1.5, MAX = 6, TOP = 12, AFTER = 5;
const CATEGORIES = ['toplevel', 'blink', 'cc', 'gpu', 'v8', 'devtools.timeline', 'disabled-by-default-devtools.timeline'];

// Time spent in each step itself (without the steps inside it), per frame.
function summarize(events, pid) {
  const names = new Map();   // tid -> thread name
  for (const e of events) if (e.pid === pid && e.name === 'thread_name' && e.args) names.set(e.tid, e.args.name);
  const threads = {};
  for (const e of events) {
    if (e.pid !== pid || e.ph !== 'X') continue;
    const n = names.get(e.tid);
    const k = n === 'CrRendererMain' ? 'main' : n === 'Compositor' ? 'compositor' : '';
    if (k) (threads[k] || (threads[k] = [])).push(e);
  }
  const frames = Math.max(1, (threads.main || []).filter((e) => e.name === 'PageAnimator::serviceScriptedAnimations').length);
  const out = { frames };
  for (const k of Object.keys(threads)) {
    const list = threads[k].sort((a, b) => a.ts - b.ts || (b.dur || 0) - (a.dur || 0));
    const self = new Map(), stack = [];
    for (const e of list) {
      while (stack.length && stack[stack.length - 1].end <= e.ts) stack.pop();
      const ms = (e.dur || 0) / 1000;
      if (stack.length) stack[stack.length - 1].s.ms -= ms;
      const name = String(e.name).replace(/[^\w:.~]+/g, '_').slice(0, 60);
      let s = self.get(name);
      if (!s) self.set(name, s = { ms: 0, n: 0 });
      s.ms += ms; s.n++;
      stack.push({ s, end: e.ts + (e.dur || 0) });
    }
    out[k] = [...self].sort((a, b) => b[1].ms - a[1].ms).slice(0, TOP)
      .map(([name, s]) => `${name}=${(s.ms / frames).toFixed(3)}x${(s.n / frames).toFixed(1)}`).join(' ');
  }
  return out;
}

async function record(dbg, pid) {
  const events = [];
  let done;
  const ended = new Promise((r) => { done = r; });
  const on = (_e, method, p) => {
    if (method === 'Tracing.dataCollected') { for (const e of p.value || []) if (e.pid === pid) events.push(e); }
    else if (method === 'Tracing.tracingComplete') done();
  };
  dbg.on('message', on);
  let timer;
  try {
    await dbg.sendCommand('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordUntilFull', includedCategories: CATEGORIES } });
    await new Promise((r) => setTimeout(r, LENGTH));
    await dbg.sendCommand('Tracing.end');
    await Promise.race([ended, new Promise((_r, bad) => { timer = setTimeout(() => bad(new Error('no answer')), 10000); })]);
  } finally { clearTimeout(timer); dbg.removeListener('message', on); }
  return summarize(events, pid);
}

// Everything Chromium counts for this page (not its times), as "Nodes=1400 ...".
// '' if Chromium won't say; the timings are still worth having then.
async function counts(dbg) {
  try {
    await dbg.sendCommand('Performance.enable');
    const { metrics } = await dbg.sendCommand('Performance.getMetrics');
    return metrics.filter((m) => m.value > 0 && !/Duration$|Time$|^Timestamp$|^DomContentLoaded$|^NavigationStart$|^FirstMeaningfulPaint$/.test(m.name))
      .map((m) => `${m.name}=${Math.round(m.value)}`).join(' ');
  } catch { return ''; } finally { await dbg.sendCommand('Performance.disable').catch(() => {}); }
}
const median = (list) => list.slice().sort((a, b) => a - b)[list.length >> 1];

// wanted() = allowed right now; target() = { dbg, pid } or null; log(text)
module.exports = function createFrameTrace({ wanted, target, log }) {
  let recent = [], seconds = 0, last = 0, count = 0, busy = false, failed = false, page = 0, cleared = null;
  const reset = () => { recent = []; seconds = 0; last = 0; count = 0; failed = false; cleared = null; page++; };
  // One diagnostics line a second comes through here.
  async function line(text) {
    const m = / ticks=(\d+)/.exec(text);
    if (!m || busy || failed || (count >= MAX && !cleared)) return;
    if (!wanted() || !/ focus=1/.test(text) || / bg=1/.test(text)) { recent = []; cleared = null; return; }
    seconds++;
    if (cleared) {
      cleared.list.push(1000 / Math.max(1, Number(m[1])));
      // The first second still has the pause from clearing in it.
      if (cleared.list.length <= AFTER) return;
      log(`frame-trace ${cleared.n} memory cleared: msPerFrame ${cleared.before.toFixed(2)} -> ${median(cleared.list.slice(1)).toFixed(2)}`);
      cleared = null; recent = [];
      return;
    }
    recent.push(1000 / Math.max(1, Number(m[1])));
    if (recent.length > WINDOW) recent.shift();
    if (recent.length < WINDOW || seconds < FIRST) return;
    const ms = median(recent);
    if (last && ms < last * GROWTH) return;
    const t = target();
    if (!t) return;
    const mine = page, grown = last > 0;
    busy = true; recent = [];
    try {
      const s = await record(t.dbg, t.pid);
      if (mine !== page) return;   // the page was reloaded meanwhile
      last = ms; count++;
      const head = `frame-trace ${count} after=${seconds}s msPerFrame=${ms.toFixed(2)} frames=${s.frames}`;
      if (s.main) log(`${head} main ${s.main}`);
      if (s.compositor) log(`${head} compositor ${s.compositor}`);
      if (!s.main) { failed = true; log(`${head} no data`); return; }
      const held = await counts(t.dbg);
      if (mine !== page) return;
      log(`${head} holds ${held || '?'}`);
      if (!grown) return;
      await t.dbg.sendCommand('HeapProfiler.collectGarbage');
      const left = await counts(t.dbg);
      if (mine !== page) return;
      log(`${head} holds after clearing ${left || '?'}`);
      cleared = { n: count, before: ms, list: [] };
    } catch (e) { if (mine === page) { failed = true; log('frame-trace unavailable: ' + e.message); } } finally { busy = false; }
  }
  return { line, reset };
};
module.exports.summarize = summarize;
