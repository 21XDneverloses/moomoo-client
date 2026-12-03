'use strict';
// Dev-only stress test (MMC_INPUT_TEST=1 npx electron .): opens the game in a
// HIDDEN window, then measures for 10 s idle and 10 s while the left button is
// held and the mouse spins in circles at 1000 events/s (synthetic input, on
// the main menu, so nothing is played). Read-only measurements:
//   - frames drawn, engine ticks, main-thread delay (MessageChannel), long tasks
//   - input events delivered to the page
//   - websocket frames the page SENDS (CDP Network events; nothing is changed)
//   - cost of the game-data reader's Function.prototype.apply wrapper
// Results go to MMC_INPUT_TEST_OUT (JSON) and the console.
const fs = require('fs');

module.exports = function inputTest(getWin, app) {
  const out = process.env.MMC_INPUT_TEST_OUT || '/tmp/mmc-input-test.json';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    await wait(9000);
    const win = getWin();
    const wc = win.webContents;
    let sent = 0;
    const dbg = wc.debugger;
    try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch (e) { /* already */ }
    await dbg.sendCommand('Network.enable').catch(() => {});
    dbg.on('message', (_e, method) => { if (method === 'Network.webSocketFrameSent') sent++; });

    const probe = `(() => {
      const P = window.__mmcProbe = { gameFps: 0, ticks: 0, lagMax: 0, lagSum: 0, lagN: 0, long: 0, longMax: 0, inputs: 0 };
      const tick = () => { P.ticks++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      const mc = new MessageChannel(); let at = 0;
      mc.port1.onmessage = () => { const l = performance.now() - at; P.lagMax = Math.max(P.lagMax, l); P.lagSum += l; P.lagN++; };
      setInterval(() => { at = performance.now(); mc.port2.postMessage(0); }, 10);
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { P.long++; P.longMax = Math.max(P.longMax, e.duration); } }).observe({ type: 'longtask', buffered: false }); } catch (e) {}
      addEventListener('message', (e) => { if (e.data && e.data.__mmc === 'fps') P.gameFps = Math.round(e.data.fps); });
      for (const t of ['pointermove', 'mousemove']) addEventListener(t, () => { P.inputs++; }, { capture: true, passive: true });
      return 1; })()`;
    await wc.executeJavaScript(probe);
    const reset = () => wc.executeJavaScript('Object.assign(window.__mmcProbe, { ticks: 0, lagMax: 0, lagSum: 0, lagN: 0, long: 0, longMax: 0, inputs: 0 }); 1');
    const read = () => wc.executeJavaScript('JSON.stringify(window.__mmcProbe)').then(JSON.parse);
    const fpsOf = () => wc.executeJavaScript('0');

    const measure = async (label, during) => {
      await reset(); sent = 0;
      const t0 = Date.now();
      await during();
      const dt = (Date.now() - t0) / 1000;
      const p = await read();
      return { label, seconds: dt, gameFps: p.gameFps, engineTicksPerSec: Math.round(p.ticks / dt), inputsPerSec: Math.round(p.inputs / dt),
        mainThreadLagAvgMs: +(p.lagSum / Math.max(1, p.lagN)).toFixed(2), mainThreadLagMaxMs: +p.lagMax.toFixed(1),
        longTasks: p.long, longestTaskMs: +p.longMax.toFixed(1), wsFramesSentPerSec: +(sent / dt).toFixed(2) };
    };
    const results = [];
    results.push(await measure('idle (menu)', () => wait(10000)));
    results.push(await measure('left button held + spinning mouse at 1000/s', async () => {
      const [w, h] = win.getContentSize();
      wc.sendInputEvent({ type: 'mouseDown', x: w / 2 + 100, y: h / 2, button: 'left', clickCount: 1 });
      const end = Date.now() + 10000;
      let a = 0;
      while (Date.now() < end) {
        for (let k = 0; k < 10; k++) {
          a += 0.35;
          wc.sendInputEvent({ type: 'mouseMove', x: Math.round(w / 2 + Math.cos(a) * 260), y: Math.round(h / 2 + Math.sin(a) * 200), button: 'left', modifiers: ['leftButtonDown'] });
        }
        await wait(10);
      }
      wc.sendInputEvent({ type: 'mouseUp', x: w / 2, y: h / 2, button: 'left', clickCount: 1 });
    }));
    for (const cap of [120, 144, 240, 500]) {
      wc.send('mmc:cap', cap);
      await wait(1500);
      const r = await measure('cap ' + cap + ', held + spinning', async () => {
        const [w, h] = win.getContentSize();
        wc.sendInputEvent({ type: 'mouseDown', x: w / 2, y: h / 2, button: 'left', clickCount: 1 });
        const end = Date.now() + 4000; let a = 0;
        while (Date.now() < end) { for (let k = 0; k < 10; k++) { a += 0.35; wc.sendInputEvent({ type: 'mouseMove', x: Math.round(w / 2 + Math.cos(a) * 260), y: Math.round(h / 2 + Math.sin(a) * 200), button: 'left', modifiers: ['leftButtonDown'] }); } await wait(10); }
        wc.sendInputEvent({ type: 'mouseUp', x: w / 2, y: h / 2, button: 'left', clickCount: 1 });
        await wait(1100);
      });
      results.push(r);
    }
    wc.send('mmc:cap', 120); await wait(1500);
    for (const held of [false, true]) {
      results.push(await measure('cap 120, back-and-forth drag, button ' + (held ? 'HELD' : 'not held'), async () => {
        const [w, h] = win.getContentSize();
        if (held) wc.sendInputEvent({ type: 'mouseDown', x: w / 2, y: h / 2, button: 'left', clickCount: 1 });
        const end = Date.now() + 5000; let x = 0, dir = 1;
        while (Date.now() < end) { for (let k = 0; k < 10; k++) { x += dir * 6; if (Math.abs(x) > 300) dir = -dir; wc.sendInputEvent(Object.assign({ type: 'mouseMove', x: Math.round(w / 2 + x), y: Math.round(h / 2 + x / 3) }, held ? { button: 'left', modifiers: ['leftButtonDown'] } : {})); } await wait(10); }
        if (held) wc.sendInputEvent({ type: 'mouseUp', x: w / 2, y: h / 2, button: 'left', clickCount: 1 });
        await wait(1100);
      }));
    }
    // Cost of the apply wrapper (installed by the game-data reader at page start).
    const applyCost = await wc.executeJavaScript(`(() => {
      const f = function (a, b) { return a + b; }; const args = [1, 2]; let s = 0;
      const N = 300000; let t = performance.now();
      for (let i = 0; i < N; i++) s += f.apply(null, args);
      const wrapped = (performance.now() - t) / N * 1e6;
      t = performance.now();
      for (let i = 0; i < N; i++) s += Reflect.apply(f, null, args);
      const direct = (performance.now() - t) / N * 1e6;
      return { wrapperInstalled: Function.prototype.apply.toString().indexOf('native code') < 0, nsPerApplyCall: +wrapped.toFixed(0), nsPerDirectCall: +direct.toFixed(0) };
    })()`);
    const res = { results, applyCost };
    fs.writeFileSync(out, JSON.stringify(res, null, 2));
    console.log(JSON.stringify(res, null, 2));
    app.quit();
  })().catch((e) => { console.error(e); app.quit(); });
};
