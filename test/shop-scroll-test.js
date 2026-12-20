// Hat shop Scroll Speed (no Electron): a tiny fake page runs src/shop.js and
// checks that each mouse-wheel step moves exactly shopScrollLines rows,
// instantly, the same with every other shop setting, and that the browser
// never scrolls the shop itself (no smooth scroll).
//   node test/shop-scroll-test.js
'use strict';
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };
const ROW = 60, ROWS = 20, VIEW = 250;
function run(cfg, syncTimers, k = 1) {   // k: screen px per list px (Shop Size)
  const listeners = {};
  let now = 0;
  const mk = (tag) => ({ tag, children: [], style: { setProperty() {}, removeProperty() {} }, classList: { toggle() {}, remove() {}, contains: () => false },
    appendChild(c) { this.children.push(c); c.isConnected = true; }, closest: () => null, querySelectorAll: () => [], getClientRects: () => [1] });
  const holder = mk('div');
  holder.id = 'storeHolder'; holder.clientHeight = VIEW; holder.scrollHeight = ROW * ROWS;
  let st = 0;
  Object.defineProperty(holder, 'scrollTop', { get: () => st, set: (v) => { st = Math.max(0, Math.min(holder.scrollHeight - holder.clientHeight, v)); } });
  holder.offsetHeight = VIEW;
  holder.getBoundingClientRect = () => ({ left: 0, right: 300 * k, top: 100, bottom: 100 + VIEW * k, height: VIEW * k });
  holder.contains = () => true; holder.clientTop = 0; holder.addEventListener = () => {}; holder.removeEventListener = () => {};
  const items = [];
  for (let i = 0; i < ROWS; i++) {
    const it = mk('div'); it.className = 'storeItem';
    const cls = new Set(['storeItem']);
    it.classList = { toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) };
    it.offsetTop = 5 + i * ROW; it.offsetHeight = ROW - 4;
    it.getBoundingClientRect = () => ({ left: 0, right: 300 * k, top: 100 + (5 + i * ROW - st) * k, bottom: 100 + (5 + i * ROW - st + ROW - 4) * k });
    items.push(it);
  }
  holder.querySelectorAll = (sel) => (/storeItem/.test(sel) ? items : []);
  const head = mk('head');
  global.document = { readyState: 'complete', head, documentElement: head, body: mk('body'), createElement: mk, getElementById: (id) => (id === 'storeHolder' ? holder : null), addEventListener() {} };
  global.window = { addEventListener: (t, f) => (listeners[t] = listeners[t] || []).push(f) };
  document.addEventListener = (t, f) => (listeners['doc' + t] = listeners['doc' + t] || []).push(f);
  global.MutationObserver = class { observe() {} disconnect() {} };
  global.performance = { now: () => now };
  global.setTimeout = syncTimers ? (f) => { f(); return 0; } : () => 0;
  delete require.cache[require.resolve('../src/shop.js')];
  require('../src/shop.js')(cfg);
  const css = head.children.map((c) => c.textContent).join('\n');
  const wheel = (dy, target = holder, at = 150, dt = 100) => {
    now += dt;
    const e = { deltaY: dy, deltaMode: 0, clientX: 50, clientY: at, target, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} };
    for (const f of listeners.wheel) f(e);
    return e;
  };
  const cut = () => items.map((it, i) => (it.classList.contains('mm-cut') ? i : -1)).filter((i) => i >= 0);
  return { holder, wheel, css, cut, get top() { return st; }, set top(v) { st = v; } };
}
const base = { shopMods: true, shopScrollAnywhere: true, shopScrollLines: 2 };
for (const extra of [{}, { shopClickThrough: true }, { shopRightThrough: true }, { shopRightThrough: false, shopClickThrough: false }, { shopHide: true, shopClear: true }]) {
  const name = JSON.stringify(extra);
  const p = run(Object.assign({}, base, extra));
  ok(/#storeHolder\{scroll-behavior:auto!important\}/.test(p.css), name + ': shop never smooth-scrolls');
  // a big and a tiny wheel event both move exactly 2 rows: the step does not depend on the OS / mouse delta
  let e = p.wheel(100);
  ok(e.prevented && p.top === 2 * ROW, name + ': one 100px step = 2 rows (got ' + p.top + ')');
  e = p.wheel(4);
  ok(p.top === 4 * ROW, name + ': one tiny step = 2 rows too (got ' + p.top + ')');
  p.wheel(-300);
  ok(p.top === 2 * ROW, name + ': up = 2 rows back (got ' + p.top + ')');
  // over the game (Scroll Shop Anywhere) it scrolls the same
  p.wheel(100, { closest: () => null }, 600);
  ok(p.top === 4 * ROW, name + ': Scroll Anywhere scrolls the same (got ' + p.top + ')');
}
{
  const p = run(Object.assign({}, base, { shopScrollLines: 1 }));
  p.wheel(100); ok(p.top === ROW, '1 row per step');
  p.top = 0;
  // a trackpad's burst of events (every 5 ms) is at most one step per 35 ms
  let all = true;
  for (let i = 0; i < 20; i++) all = p.wheel(3, undefined, 150, 5).prevented && all;   // 100 ms of 5 ms events
  ok(all && p.top === 2 * ROW, 'trackpad bursts: one step per 35 ms (100 ms, 35 ms after the last step) (got ' + p.top / ROW + ' rows)');
}
{
  const p = run(Object.assign({}, base, { shopScrollLines: 5 }));
  for (let i = 0; i < 10; i++) p.wheel(100);
  ok(p.top === ROW * ROWS - VIEW, 'stops at the bottom');
  p.wheel(-100);
  ok(p.top === 11 * ROW, 'leaving the bottom lands on a row, 5 rows up from the row below the top (got ' + p.top / ROW + ')');
}
{
  const p = run(Object.assign({}, base, { shopScrollLines: 'x' }));
  p.wheel(100); ok(p.top === 4 * ROW, 'a bad value falls back to 4 rows');
}
// 4-Hat Pages is gone (1.0.55); No Cut-Off Hats / Hats Shown need a real
// page: npx electron test/shop-fit-electron.js
// Scroll bar: hidden only with Transparent Shop (1.0.55: with Click-Through /
// Right-Click Through it works again, see shop-fit-electron.js).
{
  const bar = (extra) => /scrollbar-width:none/.test(run(Object.assign({}, base, extra)).css);
  ok(bar({ shopClear: true, shopRightThrough: false }), 'scroll bar: hidden with Transparent Shop');
  ok(!bar({ shopRightThrough: true }), 'scroll bar: shown with Right-Click Through');
  ok(!bar({ shopClickThrough: true }), 'scroll bar: shown with Click-Through');
  ok(bar({ shopClickThrough: true, shopClear: true }), 'scroll bar: hidden with Transparent + Click-Through');
  ok(!bar({ shopRightThrough: false }), 'scroll bar: shown when the list takes the mouse and the shop is not transparent');
  ok(!bar({ shopMods: false, shopClear: true, shopRightThrough: true }), 'scroll bar: Shop card off = stock game');
}
// Shop Size: CSS zoom on the shop only, and Scroll Speed still moves whole rows at any size
for (const k of [0.5, 1.5, 2]) {
  const p = run(Object.assign({}, base, { shopZoom: k * 100 }), false, k);
  ok(p.css.includes('#storeMenu{zoom:' + k + '!important}'), 'Shop Size ' + k * 100 + ' %: zooms the shop');
  p.wheel(100); ok(p.top === 2 * ROW, 'Shop Size ' + k * 100 + ' %: one step = 2 rows (got ' + p.top / ROW + ')');
  p.wheel(-100); ok(p.top === 0, 'Shop Size ' + k * 100 + ' %: back up to the top (got ' + p.top / ROW + ')');
}
ok(!/zoom/.test(run(base).css), 'Shop Size 100 % (default): no zoom CSS at all');
ok(!/zoom/.test(run(Object.assign({}, base, { shopZoom: 150, shopMods: false })).css), 'Shop card off: no zoom');
ok(run(Object.assign({}, base, { shopZoom: 999 })).css.includes('zoom:2!important'), 'Shop Size is capped at 200 %');
console.log(fails ? fails + ' FAILED' : 'shop scroll: all passed');
process.exit(fails ? 1 : 0);
