// FPS must not drop over time (1.0.64): runs the real frame loop (pageTweaks in
// preload.js) on a fake clock, a few simulated minutes per case, with late
// frames now and then, or with a graphics card that finishes only `gpu` frames
// a second and freezes everything once 40 are waiting.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
const from = src.indexOf('function pageTweaks('), code = src.slice(from, src.indexOf('\n}\n', from) + 2);

function play({ cap, hz = 165, mins = 3, every = 0, hitch = 60, gpu = 0, calmFrom = Infinity }) {
  let now = 1000, seed = 7, raf = [], timers = [], msgs = [], id = 0, frames = 0, freezes = 0, queued = 0, queuedAt = now, line = '';
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const el = () => ({ style: {}, appendChild() {}, getContext: () => ({ clearRect() {}, fillRect() {} }) });
  const store = {}, on = {};
  const w = { performance: { now: () => now }, Date: class extends Date { static now() { return Math.floor(1.7e12 + now); } },
    MessageChannel: class { constructor() { const p = this.port1 = { onmessage: null }; this.port2 = { postMessage: () => msgs.push(() => p.onmessage && p.onmessage({})) }; } },
    PerformanceObserver: class { observe() {} }, innerWidth: 1920, innerHeight: 1080, navigator: {}, console,
    requestAnimationFrame: (f) => { raf.push(f); return ++id; }, clearTimeout() {},
    setTimeout: (f, ms) => { timers.push({ at: now + (ms || 0), f }); return ++id; }, setInterval: (f, ms) => { timers.push({ at: now + ms, f, ms }); return ++id; },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { hidden: false, hasFocus: () => true, body: el(), head: el(), documentElement: el(), createElement: el, getElementById: () => null, getElementsByTagName: () => [], addEventListener() {} },
    getComputedStyle: () => ({ display: 'none' }), addEventListener: (t, f) => (on[t] = on[t] || []).push(f), postMessage: (d) => { if (d.__mmc === 'diag') line = d.line; }, Window: class {} };
  w.window = w;
  vm.createContext(w);
  vm.runInContext('(' + code + ')', w)({ activeCap: cap, fpsCap: cap, refreshHz: hz, inMatch: true, cpuSaver: false, gpuBudget: 85, pacerTag: 'test' }, null);
  const game = () => {
    frames++;
    if (gpu) {
      queued = Math.max(0, queued - (now - queuedAt) * gpu / 1000) + 1; queuedAt = now;
      if (queued > 40) { now += queued / gpu * 1000; queued = 0; queuedAt = now; freezes++; }
    }
    now += 0.2;
    w.requestAnimFrame(game);
  };
  w.requestAnimFrame(game);
  const end = now + mins * 60000, tail = end - 30000;
  let next = every ? now + every * 1000 : Infinity, mark = 0;
  while (now < end) {
    now += 0.3;
    if (now >= next) { now += hitch; next = now < calmFrom * 1000 ? now + every * 1000 * (0.7 + 0.6 * rnd()) : Infinity; }
    for (const t of timers.slice()) if (t.at <= now) { if (t.ms) t.at = now + t.ms; else timers.splice(timers.indexOf(t), 1); t.f(); }
    const m = msgs; msgs = []; for (const f of m) f();
    const r = raf; raf = []; for (const f of r) f(now);
    if (!mark && now >= tail) mark = frames;
  }
  return { fps: Math.round((frames - mark) / 30), freezes, pace: Number((/pace=(\d+)/.exec(line) || [])[1]) };
}

let bad = 0;
const check = (name, r, good) => { if (!good) bad++; console.log((good ? 'ok   ' : 'FAIL ') + name + ': ' + JSON.stringify(r)); };
let r;
for (const every of [3, 6, 15]) { r = play({ cap: 500, every }); check(`cap 500 on 165 Hz, a late frame every ~${every} s`, r, r.fps > 440); }
r = play({ cap: 240, hz: 144, every: 6 }); check('cap 240 on 144 Hz, a late frame every ~6 s', r, r.fps > 205);
for (const every of [6, 15, 45]) { r = play({ cap: 0, every }); check(`No Limit on 165 Hz, a late frame every ~${every} s`, r, r.fps > 280); }
r = play({ cap: 500, every: 3, hitch: 250, calmFrom: 100, mins: 4 }); check('cap 500: back to full after a rough patch', r, r.fps > 490);
r = play({ cap: 500, gpu: 250 }); check('cap 500, a card that manages 250: held near it, few freezes', r, r.fps > 215 && r.freezes < 60);
r = play({ cap: 0, gpu: 250 }); check('No Limit, a card that manages 250: held under it, few freezes', r, r.fps > 200 && r.freezes < 15);
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
