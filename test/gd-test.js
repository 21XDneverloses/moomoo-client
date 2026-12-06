// Dev-only logic test (needs: npm i --no-save jsdom for ks-test). Run: node test/gd-test.js
const calls = { draw: 0, clear: 0, text: 0, labels: 0 };
const mkctx = () => new Proxy({}, { get: (t, k) => k === 'measureText' ? (s) => ({ width: String(s).length * 8 }) : k === 'drawImage' ? () => { calls.draw++; } : k === 'clearRect' ? () => { calls.clear++; } : (typeof t[k] === 'undefined' ? () => {} : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
// HP labels are page elements now (gamedata.js label()); count them as they are added.
const mkcanvas = () => ({ style: {}, getContext: () => mkctx(), remove() {}, isConnected: true, width: 0, height: 0, textContent: '',
  appendChild() { calls.labels++; } });
const cls = new Set(['hud']);
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkcanvas, body: { appendChild() {}, classList: { contains: (c) => cls.has(c) } }, getElementById: () => null, addEventListener() {}, fonts: null, readyState: 'complete' };
global.localStorage = { getItem: () => null };
const origAdd = global.addEventListener; global.addEventListener = () => {};
window.setInterval = () => 0;
const cfg = { hpMode: 'percent', reloadDots: false, damageNumbers: false };
require(require('path').join(__dirname, '../src/gamedata.js'))(cfg);
const hooks = window[Symbol.for('mmc.frameHooks')];
const run = (fn, args) => fn.apply(undefined, args);
run(function (a) { try { a.setKinds(1); } catch (e) {} }, [{ animals: [] }]);
run(function (a, b) { try { const x = {}; x.setData(a); x.spawn(b); } catch (e) {} }, [[1, 5, 'me', 100, 100, 0, 100, 100, 35, 0], true]);
run(function (a, b) { try { const e = {}; e.weaponIndex = 1; e.x2 = 2; } catch (e) {} }, [[5, 100, 100, 0], [5, 0, 0, 0, 0, 0, 0, 0, 0, 0], []]);
const frame = () => { for (const h of hooks) h(0); };
const t0 = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  frame(); await sleep(15); frame();
  const d1 = calls.draw; console.log('after first frames: drawImage', d1, 'clear', calls.clear, 'labels', calls.labels);
  const before = calls.clear;
  for (let i = 0; i < 5; i++) { await sleep(6); frame(); }
  console.log('static scene, 5 more frames -> extra clears:', calls.clear - before, '(0 expected after it settles)');
  cfg.hpMode = 'none'; await sleep(6); frame(); await sleep(6); frame();
  console.log('hp off: clear once then idle; draws:', calls.draw);
  process.exit(d1 > 0 || calls.labels > 0 ? 0 : 1);
})();
