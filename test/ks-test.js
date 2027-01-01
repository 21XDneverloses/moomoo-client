// Dev-only logic test (needs: npm i --no-save jsdom for ks-test). Run: node test/ks-test.js
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body class="hud"><canvas id="gameCanvas"></canvas></body>', { pretendToBeVisual: true, runScripts: 'outside-only', url: 'https://moomoo.io/' });
const w = dom.window;
w.eval('window.__keys = ' + 'null');
const INPUT = w[Symbol.for('mmc.input')] = { x: 10, y: 10, buttons: 0, moves: 0 };
const hooks = new Set(); w[Symbol.for('mmc.frameHooks')] = hooks;
const fn = require(require('path').join(__dirname, '../src/keystrokes.js'));
global.window = w; global.document = w.document; global.localStorage = w.localStorage; 
global.addEventListener = w.addEventListener.bind(w); global.innerWidth = 1920; global.innerHeight = 1080;
Object.defineProperty(w, 'innerWidth', { value: 1920 }); Object.defineProperty(w, 'innerHeight', { value: 1080 });
global.globalThis.__x = 1;
const cfg = { keystrokes: true, ksKeys: true, ksMods: true, ksMouse: true, ksStats: true, ksScroll: true, ksDial: true, ksHistory: true };
fn(cfg);
const tick = () => { for (const h of hooks) h(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (type, init) => { const e = new w.KeyboardEvent(type, Object.assign({ bubbles: true }, init)); w.dispatchEvent(e); };
const lit = () => [...w.document.querySelectorAll('.k.on')].map((k) => k.textContent);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  tick(); await sleep(20); tick();
  ok(!!w.document.getElementById('mmks'), 'overlay built when master on');
  ev('keydown', { code: 'KeyW', key: 'w' }); ev('keydown', { code: 'ShiftLeft', key: 'Shift', shiftKey: true });
  await sleep(20); tick();
  ok(lit().includes('W') && lit().includes('SHIFT'), 'W and Shift lit: ' + lit());
  // Shift release missed: next key event without shiftKey releases it
  ev('keydown', { code: 'KeyA', key: 'a', shiftKey: false }); await sleep(20); tick();
  ok(!lit().includes('SHIFT'), 'missed Shift keyup recovered: ' + lit());
  // Cmd held: Meta keyup releases letters
  ev('keyup', { code: 'MetaLeft', key: 'Meta' }); await sleep(20); tick();
  ok(lit().length === 0, 'Meta keyup releases stuck letters: ' + lit());
  // keyboard software that sends Right Shift without a code
  ev('keydown', { code: '', key: 'Shift', shiftKey: true, location: 2 }); await sleep(20); tick();
  ok(lit().includes('SHIFT'), 'Right Shift without a key code lights Shift: ' + lit());
  ev('keyup', { code: '', key: 'Shift', shiftKey: false, location: 2 }); await sleep(20); tick();
  ok(!lit().length, 'and goes out: ' + lit());
  // mouse button stuck, browser says not held
  w.dispatchEvent(new w.MouseEvent('mousedown', { button: 0, bubbles: true })); INPUT.buttons = 1; await sleep(20); tick();
  ok(lit().includes('LB'), 'LB lit');
  INPUT.buttons = 0; await sleep(20); tick();
  ok(!lit().includes('LB'), 'LB released when browser reports no button held');
  // master off hides everything
  w.dispatchEvent(new w.MessageEvent('message', { data: { __mmc: 'cfg', key: 'keystrokes', value: false }, source: w }));
  await sleep(30); tick(); await sleep(20); tick();
  ok(w.document.getElementById('mmks').classList.contains('off'), 'master off hides overlay');
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
