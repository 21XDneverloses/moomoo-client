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
{
  // 4-Hat Pages: one page per wheel event, with only the 35 ms trackpad gap
  // (it used to drop every event within 160 ms of the last page turn).
  const p = run(Object.assign({}, base, { shopPages: true }), true);
  const PAGE = 4 * ROW;
  p.wheel(100, undefined, 150, 100);
  ok(p.top === PAGE, 'pages: one notch = one page (got ' + p.top / ROW + ' rows)');
  p.wheel(100, undefined, 150, 40);
  p.wheel(100, undefined, 150, 40);
  ok(p.top === 3 * PAGE, 'pages: fast notches 40 ms apart each turn a page (got ' + p.top / PAGE + ' pages)');
  let all = true;
  for (let i = 0; i < 8; i++) all = p.wheel(-3, undefined, 150, 5).prevented && all;   // 40 ms of trackpad events
  ok(all && p.top === 2 * PAGE, 'pages: trackpad burst = one page per 35 ms (got ' + p.top / PAGE + ' pages)');
}
// Hide Cut-Off Hats (default on): the hat cut by the list's bottom edge is
// hidden at every Scroll Speed; off, or with 4-Hat Pages paging, nothing is.
// The list here is 250 px with 60 px rows, so a row is always cut.
{
  const p = run(Object.assign({}, base, { shopNoCut: true }), true);
  ok(/\.mm-cut\{opacity:0!important;pointer-events:none!important\}/.test(p.css), 'cut hats: hidden and take no clicks');
  ok(p.cut().join() === '4', 'cut hats: at the top, row 5 (cut by the bottom edge) is hidden (got ' + p.cut() + ')');
  p.wheel(100);
  ok(p.cut().join() === '6', 'cut hats: after a 2-row step, row 7 is the cut one (got ' + p.cut() + ')');
  for (let i = 0; i < 20; i++) p.wheel(100);
  ok(p.cut().join() === '15', 'cut hats: at the very bottom the top row is cut and hidden (got ' + p.cut() + ')');
  for (const lines of [1, 3, 7]) {
    const q = run(Object.assign({}, base, { shopNoCut: true, shopScrollLines: lines }), true);
    let fine = true;
    for (let i = 0; i < 8; i++) { q.wheel(100); fine = fine && q.cut().length <= 1; }
    ok(fine, 'cut hats: works at Scroll Speed ' + lines);
  }
  const off = run(Object.assign({}, base, { shopNoCut: false }), true);
  ok(off.cut().length === 0, 'cut hats off: nothing hidden');
  const pages = run(Object.assign({}, base, { shopNoCut: true, shopPages: true }), true);
  ok(pages.cut().length === 0, 'cut hats: left to 4-Hat Pages while it pages');
  const card = run(Object.assign({}, base, { shopNoCut: true, shopMods: false }), true);
  ok(card.cut().length === 0, 'cut hats: Shop card off = stock game');
}
// Scroll bar: hidden with Transparent Shop and whenever the list can't take
// the mouse (Click-Through / Right-Click Through); shown otherwise.
{
  const bar = (extra) => /scrollbar-width:none/.test(run(Object.assign({}, base, extra)).css);
  ok(bar({ shopClear: true, shopRightThrough: false }), 'scroll bar: hidden with Transparent Shop');
  ok(bar({ shopRightThrough: true }), 'scroll bar: hidden with Right-Click Through (it could not be dragged)');
  ok(bar({ shopClickThrough: true }), 'scroll bar: hidden with Click-Through');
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
