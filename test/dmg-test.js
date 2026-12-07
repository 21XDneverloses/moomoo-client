// Dev-only logic test for the Damage Numbers card options. Run: node test/dmg-test.js
const mkctx = () => new Proxy({}, { get: (t, k) => k === 'measureText' ? (s) => ({ width: String(s).length * 8 }) : (typeof t[k] === 'undefined' ? () => {} : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
const mkcanvas = () => ({ style: {}, getContext: () => mkctx(), remove() {}, isConnected: true, width: 0, height: 0, appendChild() {} });
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkcanvas, body: { appendChild() {}, classList: { contains: () => true } }, getElementById: () => null, addEventListener() {}, fonts: null, readyState: 'complete' };
global.localStorage = { getItem: () => null };
const ls = []; global.addEventListener = (t, fn) => { if (t === 'message') ls.push(fn); }; window.setInterval = () => 0;
require(require('path').join(__dirname, '../src/gamedata.js'))({ hpMode: 'none', damageNumbers: true });
// settings reach the page as messages, like the client's panel sends them
const cfg = new Proxy({}, { set: (t, key, value) => { for (const fn of ls) fn({ source: window, data: { __mmc: 'cfg', key, value } }); return true; } });
const run = (fn, args) => fn.apply(undefined, args);
const text = (x, y, v) => run(function (a, b, c) { try { a.showText(b, c); } catch (e) {} }, [x, y, v]);
const health = (sid, hp) => run(function (a, b) { try { const e = {}; e.health = b; } catch (e) {} }, [sid, hp]);
run(function (a, b) { try { const x = {}; x.setData(a); x.spawn(b); } catch (e) {} }, [[1, 5, 'me', 100, 100, 0, 100, 100, 35, 0], true]);
const f = window.__mmcFloating, ds = window.__mmcDmgStyle, now = () => performance.now();
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

text(200, 200, 30); text(200, 200, -10);
ok(f.length === 2 && !f[0].heal && f[1].heal, 'damage and heal numbers recorded');
ok(ds(f[0], now()).color === '#ffffff' && ds(f[1], now()).color === '#8ecc51', 'default colours');
cfg.dmgHeals = false; ok(ds(f[1], now()) === null, 'Show Heals off hides heals'); cfg.dmgHeals = true;
cfg.dmgSize = 200; const big = ds(f[0], f[0].at + 200).size; cfg.dmgSize = 100; ok(big === 100, 'Size 200% doubles (got ' + big + ')');
cfg.dmgDuration = 2; ok(ds(f[0], f[0].at + 1500) !== null, 'Duration 2 s keeps it at 1.5 s');
ok(Math.abs(ds(f[0], f[0].at + 2000).rise - 90) < 0.01, 'same total rise at any duration'); cfg.dmgDuration = 0.5;
ok(ds(f[0], f[0].at + 600) === null, 'gone after 0.5 s by default');
cfg.dmgRise = 0; ok(ds(f[0], f[0].at + 300).rise === 0, 'Float Height 0 stays put'); cfg.dmgRise = 1;
cfg.dmgColorMode = 'size'; f[0].value = 45; ok(ds(f[0], now()).color === '#ff9a3c', 'By hit size: 45 is orange'); cfg.dmgColorMode = 'fixed'; f[0].value = 30;
cfg.dmgOutline = false; cfg.dmgBold = true; const st = ds(f[0], now()); ok(!st.outline && st.bold, 'outline / bold flags'); cfg.dmgOutline = true; cfg.dmgBold = false;
f.length = 0; cfg.dmgStack = true; text(300, 300, 20); text(310, 300, 25); text(900, 900, 10);
ok(f.length === 2 && f[0].value === 45 && f[1].value === 10, 'Stack Hits adds hits on the same target (' + f.map((t) => t.value) + ')');
cfg.dmgStack = false; text(900, 900, 10); ok(f.length === 3, 'Stack Hits off: separate numbers');
f.length = 0; health(5, 70); ok(f.length === 0, 'Damage I Take off: nothing');
cfg.dmgTaken = true; health(5, 40); ok(f.length === 1 && f[0].taken && f[0].value === 30 && ds(f[0], now()).color === '#ff5252', 'Damage I Take: 30 in red');
health(5, 60); ok(f.length === 1, 'healing does not add a taken number');
process.exit(fails ? 1 : 0);
