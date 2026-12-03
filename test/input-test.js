'use strict';
// Dev-only stress test. Run with scripts/input-test.sh (separate data folder,
// HIDDEN window). It opens the game's main menu, hides the menu with CSS so the
// client treats the page as "in a match" (match FPS cap), and then measures:
//   - idle, then the left button HELD while the mouse spins at ~2000 moves/s,
//     then moving without a button, then idle again (synthetic, trusted input
//     from the app; there is no player, so the game sends nothing for it)
//   - long tasks (count / max / total) and the longest animation frame's
//     script source (Long Animation Frames API)
//   - input events delivered to the page, engine frames, main-thread delay
//   - Chromium's own time split (script / style / layout) per phase (CDP)
//   - a CPU profile of the held phase: where the time goes, by function
//   - websocket frames the page SENDS (CDP; nothing is changed)
// Results go to MMC_INPUT_TEST_OUT (JSON) and the console.
const fs = require('fs');
const path = require('path');

module.exports = function inputTest(getWin, app) {
  const out = process.env.MMC_INPUT_TEST_OUT || path.join(app.getPath('userData'), 'input-test.json');
  const HZ = Number(process.env.MMC_INPUT_HZ) || 2000;
  let HZ_NOW = HZ;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    await wait(Number(process.env.MMC_INPUT_TEST_WAIT) || 9000);
    const win = getWin();
    const wc = win.webContents;
    let sent = 0, injected = 0;
    const dbg = wc.debugger;
    try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch (e) { /* already */ }
    await dbg.sendCommand('Network.enable').catch(() => {});
    await dbg.sendCommand('Performance.enable').catch(() => {});
    dbg.on('message', (_e, method) => { if (method === 'Network.webSocketFrameSent') sent++; });

    const probe = `(() => {
      const P = window.__mmcProbe = { ticks: 0, lagMax: 0, lagSum: 0, lagN: 0, long: 0, longMax: 0, longSum: 0, inputs: 0, loaf: null };
      const tick = () => { P.ticks++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      const mc = new MessageChannel(); let at = 0;
      mc.port1.onmessage = () => { const l = performance.now() - at; P.lagMax = Math.max(P.lagMax, l); P.lagSum += l; P.lagN++; };
      setInterval(() => { at = performance.now(); mc.port2.postMessage(0); }, 10);
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { P.long++; P.longSum += e.duration; P.longMax = Math.max(P.longMax, e.duration); } }).observe({ type: 'longtask', buffered: false }); } catch (e) {}
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) {
        if (P.loaf && P.loaf.duration >= e.duration) continue;
        const s = (e.scripts || []).slice().sort((a, b) => b.duration - a.duration)[0];
        P.loaf = { duration: Math.round(e.duration), blocking: Math.round(e.blockingDuration || 0),
          styleLayout: Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0),
          script: s ? { invoker: s.invoker, type: s.invokerType, fn: s.sourceFunctionName, url: String(s.sourceURL || '').split('/').pop(), pos: s.sourceCharPosition, ms: Math.round(s.duration) } : null };
      } }).observe({ type: 'long-animation-frame', buffered: false }); } catch (e) {}
      // Moves that reach the game (after any batching), and how long each
      // waits until the next game frame is drawn (input-to-frame latency).
      P.lat = []; P.hl = []; P.ft = []; let firstTs = 0, lastF = 0;
      addEventListener('mousemove', (e) => { P.inputs++; P.hl.push(performance.now() - e.timeStamp); if (!firstTs) firstTs = e.timeStamp; }, { capture: true, passive: true });
      const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
      hooks.add((t) => { const now = performance.now(); if (lastF) P.ft.push(now - lastF); lastF = now; P.frames = (P.frames || 0) + 1; if (firstTs) { P.lat.push(performance.now() - firstTs); firstTs = 0; } });
      return 1; })()`;
    await wc.executeJavaScript(probe);
    const reset = () => wc.executeJavaScript('Object.assign(window.__mmcProbe, { ticks: 0, frames: 0, lat: [], hl: [], ft: [], lagMax: 0, lagSum: 0, lagN: 0, long: 0, longMax: 0, longSum: 0, inputs: 0, loaf: null }); 1');
    const read = () => wc.executeJavaScript('JSON.stringify(window.__mmcProbe)').then(JSON.parse);
    const metrics = async () => {
      const r = await dbg.sendCommand('Performance.getMetrics').catch(() => ({ metrics: [] }));
      const m = {}; for (const x of r.metrics) m[x.name] = x.value; return m;
    };

    const measure = async (label, during, profile) => {
      await reset(); sent = 0; injected = 0;
      const m0 = await metrics();
      if (profile) { await dbg.sendCommand('Profiler.enable'); await dbg.sendCommand('Profiler.setSamplingInterval', { interval: 200 }); await dbg.sendCommand('Profiler.start'); }
      const t0 = Date.now();
      await during();
      const dt = (Date.now() - t0) / 1000;
      let top = null;
      if (profile) {
        const { profile: p } = await dbg.sendCommand('Profiler.stop');
        top = summarize(p);
      }
      const m1 = await metrics();
      const p = await read();
      const d = (k) => +(((m1[k] || 0) - (m0[k] || 0)) * 1000 / dt).toFixed(0);
      const lat = p.lat.sort((a, b) => a - b), q = (f) => (lat.length ? +lat[Math.min(lat.length - 1, Math.floor(lat.length * f))].toFixed(2) : null);
      const ft = p.ft.sort((a, b) => a - b), hl = p.hl.sort((a, b) => a - b);
      const pick = (arr, f) => (arr.length ? +arr[Math.min(arr.length - 1, Math.floor(arr.length * f))].toFixed(2) : null);
      const avgFt = ft.length ? ft.reduce((a, b) => a + b, 0) / ft.length : 0;
      // 1% low FPS = the average FPS of the slowest 1% of frames.
      const worst = ft.slice(Math.floor(ft.length * 0.99));
      const low1 = worst.length ? 1000 / (worst.reduce((a, b) => a + b, 0) / worst.length) : null;
      const frameStats = { avgFps: avgFt ? Math.round(1000 / avgFt) : 0, low1Fps: low1 ? Math.round(low1) : null,
        frameMsAvg: +avgFt.toFixed(2), frameMsP99: pick(ft, 0.99), frameMsMax: pick(ft, 1) };
      const handlerMs = { avg: hl.length ? +(hl.reduce((a, b) => a + b, 0) / hl.length).toFixed(2) : null, p99: pick(hl, 0.99), max: pick(hl, 1) };
      return { label, seconds: dt, ...frameStats, inputToHandlerMs: handlerMs, injectedPerSec: injected ? Math.round(injected / dt) : 0, gameFps: Math.round((p.frames || 0) / dt),
        engineFramesPerSec: Math.round(p.ticks / dt), movesToGamePerSec: Math.round(p.inputs / dt),
        inputToFrameMs: { avg: lat.length ? +(lat.reduce((a, b) => a + b, 0) / lat.length).toFixed(2) : null, p50: q(0.5), p99: q(0.99), max: q(1) },
        mainThreadLagAvgMs: +(p.lagSum / Math.max(1, p.lagN)).toFixed(2), mainThreadLagMaxMs: +p.lagMax.toFixed(1),
        longTasks: p.long, longestTaskMs: +p.longMax.toFixed(1), longTaskMsPerSec: +(p.longSum / dt).toFixed(1),
        longestFrame: p.loaf,
        msPerSec: { script: d('ScriptDuration'), style: d('RecalcStyleDuration'), layout: d('LayoutDuration'), task: d('TaskDuration') },
        wsFramesSentPerSec: +(sent / dt).toFixed(2), cpuProfileTop: top };
    };

    function summarize(p) {
      const self = new Map();
      const byId = new Map(p.nodes.map((n) => [n.id, n]));
      for (let i = 0; i < p.samples.length; i++) {
        const n = byId.get(p.samples[i]);
        const cf = n.callFrame;
        const k = `${cf.functionName || '(anon)'} ${String(cf.url).split('/').pop()}:${cf.lineNumber}:${cf.columnNumber}`;
        self.set(k, (self.get(k) || 0) + (p.timeDeltas[i] || 0));
      }
      const total = [...self.values()].reduce((a, b) => a + b, 0) || 1;
      return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)
        .map(([k, v]) => `${(v / 1000).toFixed(0)}ms ${(v * 100 / total).toFixed(1)}% ${k}`);
    }

    // Synthetic mouse: `perTick` moves every 5 ms -> HZ moves a second.
    const spin = async (ms, held) => {
      const [w, h] = win.getContentSize();
      const opt = held ? { button: 'left', modifiers: ['leftButtonDown'] } : {};
      if (held) wc.sendInputEvent({ type: 'mouseDown', x: w / 2 + 100, y: h / 2, button: 'left', clickCount: 1 });
      const perTick = Math.max(1, Math.round(HZ_NOW / 200));
      const end = Date.now() + ms; let a = 0;
      while (Date.now() < end) {
        for (let k = 0; k < perTick; k++) {
          a += 2 / perTick;
          wc.sendInputEvent(Object.assign({ type: 'mouseMove', x: Math.round(w / 2 + Math.cos(a) * 260), y: Math.round(h / 2 + Math.sin(a) * 200) }, opt));
          injected++;
        }
        await wait(5);
      }
      if (held) wc.sendInputEvent({ type: 'mouseUp', x: w / 2, y: h / 2, button: 'left', clickCount: 1 });
    };

    const results = [];
    // Hide the main menu (CSS only): the client switches to the match cap.
    await wc.executeJavaScript(`(() => { const s = document.createElement('style'); s.textContent = '#mainMenu{display:none!important}'; document.head.appendChild(s); return 1; })()`);
    await wait(3000);
    const caps = (process.env.MMC_TEST_CAPS || '0,144').split(',').map(Number);
    const heldRates = (process.env.MMC_INPUT_SWEEP || '1000,2000,8000').split(',').map(Number);
    const extra = (process.env.MMC_INPUT_EXTRA || '16000,50000,100000').split(',').filter(Boolean).map(Number);
    const rates = heldRates.concat(extra);
    for (const cap of caps) {
      wc.send('mmc:cap', cap); await wait(2500);
      const tag = cap ? `cap ${cap}` : 'No Limit';
      results.push(await measure(`${tag} | idle`, () => wait(4000)));
      HZ_NOW = 1000;
      results.push(await measure(`${tag} | moving, no button, 1000/s`, () => spin(4000, false)));
      await wait(600);
      for (const hz of cap ? heldRates : rates) {
        HZ_NOW = hz;
        results.push(await measure(`${tag} | HELD ${hz}/s`, () => spin(4000, true)));
        await wait(600);
      }
    }

    if (process.env.MMC_TEST_SHOT) fs.writeFileSync(process.env.MMC_TEST_SHOT, (await wc.capturePage()).toPNG());
    // What the client logged (auto cap state, inputs, long-task source).
    let diag = [];
    try { diag = fs.readFileSync(path.join(app.getPath('userData'), 'diagnostics.log'), 'utf8').trim().split('\n').slice(-(8 * rates.length + 20)); } catch (e) { /* none */ }
    const res = { hz: HZ, results, diagnosticsTail: diag };
    fs.writeFileSync(out, JSON.stringify(res, null, 2));
    console.log(JSON.stringify(res, null, 2));
    app.quit();
  })().catch((e) => { console.error(e); app.quit(); });
};
