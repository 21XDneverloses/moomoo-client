// 1.0.58 extra options: Reload Bars (styles, enemies, colours), Damage Number
// effects (motion, fade, spread, signs, big hits) in both drawing paths, and
// the Expanded Map's real building pictures / zoom. No Electron needed:
//   node test/extras-1058-test.js
'use strict';
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- a minimal page (same shape as hudmods-test.js) ----
const mkctx = () => new Proxy({ calls: [] }, {
  get: (t, k) => {
    if (k === 'calls') return t.calls;
    if (k === 'measureText') return (s) => ({ width: String(s).length * 8 });
    if (typeof t[k] === 'undefined') return (...a) => { t.calls.push([k, ...a]); };
    return t[k];
  },
  set: (t, k, v) => { t[k] = v; return true; },
});
const els = {};
function mkel(tag) {
  return {
    tagName: String(tag).toUpperCase(), style: {}, children: [], className: '', id: '', textContent: '', isConnected: false, width: 0, height: 0,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; } },
    _ctx: null, getContext() { return this._ctx || (this._ctx = mkctx()); }, append(...k) { this.children.push(...k); }, appendChild(k) { k.isConnected = true; if (k.id) els[k.id] = k; this.children.push(k); return k; },
    replaceChildren(...k) { this.children = k; }, remove() { this.isConnected = false; }, getBoundingClientRect: () => ({ left: 10, top: 700, width: 150, height: 150 }),
    getClientRects: () => [1], addEventListener() {}, closest: () => null,
  };
}
const body = mkel('body'); body.classList.add('hud');
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkel, body, documentElement: mkel('html'), head: mkel('head'), activeElement: null,
  getElementById: (id) => els[id] || null, addEventListener() {}, fonts: null, readyState: 'complete', querySelector: () => null };
global.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
global.Path2D = class { moveTo() {} arc() {} rect() {} };
global.localStorage = { getItem: () => null };
const listeners = { message: [] };
global.addEventListener = (t, fn) => { (listeners[t] || (listeners[t] = [])).push(fn); };
window.setInterval = () => 0;
const send = (key, value) => { for (const fn of listeners.message) fn({ source: window, data: { __mmc: 'cfg', key, value } }); };

// ---- Damage Numbers: dmgStyle ----
require(path.join(__dirname, '../src/gamedata.js'))({ hpMode: 'none', damageNumbers: true });
const ds = window.__mmcDmgStyle;
const t0 = { x: 100, y: 100, value: 30, heal: false, taken: false, at: 0, seed: 0.8, seed2: 0.3 };
const at = (p) => ds(t0, p * 500);
ok(at(0.5).text === '30' && at(0.5).dx === 0 && at(0.5).alpha === 1 && !at(0.5).rot, 'Float (default): plain text, no offset, no fade');
for (const fx of ['float', 'pop', 'bounce', 'fall', 'shake', 'slam', 'spin', 'zoom', 'wave', 'still']) {
  send('dmgEffect', fx);
  let good = true;
  for (let p = 0; p <= 1; p += 0.05) { const s = at(p); if (!s || ![s.size, s.rise, s.dx, s.alpha, s.rot].every(Number.isFinite) || s.size <= 0 || s.alpha < 0 || s.alpha > 1) good = false; }
  ok(good, 'effect ' + fx + ': finite size / position / alpha over its whole life');
}
send('dmgEffect', 'pop'); ok(at(0.12).size > at(0.5).size * 1.3, 'Pop: bigger at the start');
send('dmgEffect', 'bounce'); ok(at(0.9).dx > 20 && at(0.3).rise > 10, 'Bounce: moves to its side (seed 0.8 = right) and up');
send('dmgEffect', 'fall'); ok(at(0.95).rise < -50, 'Fall: ends below where it started');
send('dmgEffect', 'spin'); ok(Math.abs(at(0.1).rot) > 1 && Math.abs(at(0.6).rot) < 0.01, 'Spin: turns, then settles upright');
send('dmgEffect', 'still'); ok(at(0.9).rise === 0, 'Still: stays put');
send('dmgEffect', 'zoom'); ok(at(0.9).alpha < 0.3, 'Zoom: fades out');
send('dmgEffect', 'float');
send('dmgFade', true); ok(at(0.3).alpha === 1 && at(0.9).alpha < 0.3, 'Fade Out'); send('dmgFade', false);
send('dmgSpread', 40); ok(Math.abs(at(0.5).dx - (0.3 * 2 - 1) * 40) < 1e-9, 'Spread: the seed puts it ' + at(0.5).dx + ' px to the side'); send('dmgSpread', 0);
send('dmgPrefix', 'sign'); ok(at(0.5).text === '-30' && ds({ ...t0, heal: true }, 250).text === '+30', 'Signs: -30 / +30'); send('dmgPrefix', 'none');
const normal = at(0.5).size;
send('dmgCrit', 25); send('dmgCritSize', 200); send('dmgCritColor', '#00ff00'); send('dmgCritMark', true);
ok(Math.abs(at(0.5).size - normal * 2) < 1e-9 && at(0.5).color === '#00ff00' && at(0.5).text === '30!', 'Big Hits: 30 >= 25 is twice the size, its colour, with !');
ok(ds({ ...t0, value: 10 }, 250).color === '#ffffff' && ds({ ...t0, value: 10 }, 250).text === '10', 'Big Hits: a small hit is normal');
send('dmgCrit', 0); send('dmgCritMark', false);
const noSeed = { x: 0, y: 0, value: 5, at: 0 }; ds(noSeed, 100); ok(noSeed.seed >= 0 && noSeed.seed < 1, 'a number without a seed gets one');

// ---- the in-canvas draw (bundle-patch preamble) with a fake game renderer ----
const { preamble } = require(path.join(__dirname, '../src/bundle-patch.js'));
(0, eval)(preamble({ reloadDots: true, damageNumbers: true }, { fx: true }));
window.__mmcDmg = true;
const R = { globalAlpha: 1, log: [], text(...a) { this.log.push(['text', a[0], this.globalAlpha]); }, save() { this.log.push(['save']); }, restore() { this.log.push(['restore']); },
  translate(x, y) { this.log.push(['translate', x, y]); }, rotate(r) { this.log.push(['rotate', r]); } };
window.__mmcFloating = [{ x: 500, y: 500, value: 12, at: performance.now() - 100, seed: 0.9, seed2: 0.5 }];
send('dmgEffect', 'spin'); send('dmgFade', true); send('dmgPrefix', 'sign');
window.__mmcFloatDraw(R, 0, 0);
ok(R.log.some((e) => e[0] === 'rotate') && R.log.filter((e) => e[0] === 'save').length === R.log.filter((e) => e[0] === 'restore').length, 'in-canvas: Spin turns the number, save / restore balanced');
ok(R.log.some((e) => e[0] === 'text' && e[1] === '-12'), 'in-canvas: draws the text dmgStyle gives (-12)');
ok(R.globalAlpha === 1, 'in-canvas: the renderer\'s alpha is put back');
R.log.length = 0; window.__mmcFloating[0].at = performance.now() - 480; window.__mmcFloatDraw(R, 0, 0);
const tx = R.log.find((e) => e[0] === 'text'); ok(tx && tx[2] < 0.3 && R.globalAlpha === 1, 'in-canvas: Fade Out draws faded (' + (tx && tx[2].toFixed(2)) + ') then restores');
const R2 = { globalAlpha: 1, log: [], text(...a) { this.log.push(a); } };   // a renderer without rotate: no crash, still drawn
window.__mmcFloating[0].at = performance.now() - 50; window.__mmcFloatDraw(R2, 0, 0); ok(R2.log.length === 1, 'in-canvas: a renderer without rotate still draws');
// F1 (hide visuals) hides what is drawn inside the game's frame too
window[Symbol.for('mmc.visualsShown')] = false; R2.log.length = 0; window.__mmcFloatDraw(R2, 0, 0);
const hid = []; window.__mmcSelf = { sid: 1, alive: true, weapons: [0, 9], reloads: {}, reloadAt: 0, weaponIndex: 0, buildIndex: -1 }; window.__mmcRel = true;
send('reloadDots', true); send('reloadStyle', 'bars'); const HA = { globalAlpha: 1, fillRoundRect: () => hid.push(1) };
window.__mmcDotsDraw(HA, () => hid.push(1), { sid: 1, isPlayer: true }, 0, 0);
ok(!R2.log.length && !hid.length, 'F1: no damage numbers, no reload bars and no classic dots in their place');
window[Symbol.for('mmc.visualsShown')] = true; send('reloadStyle', 'dots'); window.__mmcRel = true;
window.__mmcDotsDraw(HA, () => hid.push(1), { sid: 1, isPlayer: true }, 0, 0); ok(hid.length === 2, 'F1 again: the dots are back');
send('dmgEffect', 'float'); send('dmgFade', false); send('dmgPrefix', 'none');

// ---- Reload Bars (hudmods.js __mmcReloadDraw) ----
const now = performance.now();
const me = { sid: 1, alive: true, weapons: [5, 9], weaponIndex: 5, buildIndex: -1, team: null };
const foe = { sid: 2, alive: true, weapons: [3], weaponIndex: 3, buildIndex: -1, team: 'x' };
const mate = { sid: 3, alive: true, weapons: [4], weaponIndex: 4, buildIndex: -1, team: 'mine' };
const fr = { 1: { 5: 0.5, 9: 1 }, 2: { 3: 0.25 }, 3: { 4: 1 } };
window[Symbol.for('mmc.gameData')] = {
  players: new Map([[1, me], [2, foe], [3, mate]]), animals: new Map(), objects: new Map(), itemCounts: {}, tribe: new Set([3]), bosses: new Map(),
  get self() { return me; }, selfTeam: 'mine', viewport: { width: 1920, height: 1080, scale: 1 }, camera: { x: 0, y: 0 }, sample() {},
  reloadLeft: (e, w) => (fr[e.sid][w] < 1 ? 100 : 0), reloadFrac: (e, w) => fr[e.sid][w],
};
require(path.join(__dirname, '../src/hudmods.js'))({ reloadDots: true, visualsOn: true });
const RD = window.__mmcReloadDraw;
const mkA = () => { const A = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, log: [] }; A.fillRoundRect = (...a) => A.log.push(['rr', A.fillStyle, ...a]); return A; };
const circles = []; const ue = (x, y, r, c, noStroke) => circles.push([x, y, r, !!noStroke]);
let A = mkA();
ok(RD(A, ue, { sid: 1, isPlayer: true }, 0, 0) === false, 'classic settings: the game-side dots draw (nothing taken over)');
send('reloadStyle', 'bars');
A = mkA(); ok(RD(A, ue, { sid: 1, isPlayer: true }, 0, 0) === true, 'Bars: drawn by the client');
const rr = A.log.filter((e) => e[0] === 'rr');
ok(rr.length === 4 && rr.some((e) => e[1] === '#3399ff') && rr.some((e) => e[1] === '#ff69b4'), 'Bars: two tracks, primary half full, secondary full: 2 tracks + 2 fills (' + rr.length + ' rects)');
const prim = rr.find((e) => e[1] === '#3399ff'), track = rr[0];
ok(prim && Math.abs(prim[4] - (track[4] - 2) * 0.5) < 1e-9, 'Bars: the primary fill is half its track');
ok(track[3] < 0, 'Bars: above the health bar by default');
send('reloadPos', 'below'); A = mkA(); RD(A, ue, { sid: 1, isPlayer: true }, 0, 0); ok(A.log[0][3] > 17, 'Below Bar: under the health bar'); send('reloadPos', 'above');
A = mkA(); ok(RD(A, ue, { sid: 2, isPlayer: true }, 0, 0) === false, 'Show For Me: enemies untouched');
send('reloadWho', 'enemies');
A = mkA(); ok(RD(A, ue, { sid: 2, isPlayer: true }, 0, 0) === true && A.log.length === 2, 'Me + Enemies: an enemy\'s known weapon gets a bar');
A = mkA(); ok(RD(A, ue, { sid: 3, isPlayer: true }, 0, 0) === true && A.log.length === 0, 'Me + Enemies: tribe members get none');
send('reloadWho', 'all'); A = mkA(); RD(A, ue, { sid: 3, isPlayer: true }, 0, 0); ok(A.log.length === 2, 'Everyone: tribe members too');
A = mkA(); ok(RD(A, ue, { sid: 2, isPlayer: false }, 0, 0) === false, 'animals (same sid as a player) are never given a reload');
send('reloadHideReady', true); A = mkA(); RD(A, ue, { sid: 1, isPlayer: true }, 0, 0); ok(A.log.filter((e) => e[1] === '#ff69b4').length === 0, 'Only While Reloading: the ready weapon is hidden');
send('reloadHideReady', false); send('reloadOnlyHeld', true); A = mkA(); RD(A, ue, { sid: 1, isPlayer: true }, 0, 0); ok(A.log.length === 2 && A.log[1][1] === '#3399ff', 'Only Held Weapon');
send('reloadOnlyHeld', false); send('reloadPrimary', '#123456'); A = mkA(); RD(A, ue, { sid: 1, isPlayer: true }, 0, 0); ok(A.log.some((e) => e[1] === '#123456'), 'Primary Colour');
send('reloadStyle', 'clock'); circles.length = 0; A = mkA(); RD(A, ue, { sid: 1, isPlayer: true }, 0, 0);
ok(circles.length === 3 && circles.some((c) => c[3]), 'Clocks: a dark dot + a filling inner dot for the reloading weapon, a full dot for the ready one (' + circles.length + ')');
send('reloadSize', 200); circles.length = 0; RD(mkA(), ue, { sid: 1, isPlayer: true }, 0, 0); ok(circles[0][2] === 10, 'Size 200%: dots twice as big');
send('reloadDots', false); ok(RD(mkA(), ue, { sid: 1, isPlayer: true }, 0, 0) === false, 'card off: nothing');

// ---- Health Bar Colours ----
const E = { healthBarWidth: 50, healthBarPad: 4.5, nameY: 34 };
const fillOf = (p) => { const A = mkA(); A.fillStyle = '#8ecc51'; window.__mmcBarRR(A, p, E, 1, 0, 0, 100, 8, 4); return A.log[0] && A.log[0][1]; };
ok(fillOf({ sid: 2, isPlayer: true, health: 100, maxHealth: 100 }) === '#8ecc51', 'Health Bar Colours off: the game\'s colour');
send('hbarOn', true); send('hbarColors', true);
send('hbarSelfColor', '#000001'); send('hbarTeamColor', '#000002'); send('hbarEnemyColor', '#000003'); send('hbarAnimalColor', '#000004');
ok(fillOf({ sid: 1, isPlayer: true, health: 100, maxHealth: 100 }) === '#000001', 'my bar');
ok(fillOf({ sid: 3, isPlayer: true, health: 100, maxHealth: 100 }) === '#000002', 'tribe bar');
ok(fillOf({ sid: 2, isPlayer: true, health: 100, maxHealth: 100 }) === '#000003', 'enemy bar');
ok(fillOf({ sid: 9, isAI: true, health: 100, maxHealth: 100 }) === '#000004', 'animal bar');
send('hbarLow', true); send('hbarLowPct', 30); send('hbarLowColor', '#000005');
ok(fillOf({ sid: 2, isPlayer: true, health: 20, maxHealth: 100 }) === '#000005', 'low health colour under 30%');
send('hbarOn', false);

// ---- Expanded Map pieces: the building picture comes from the game's sprite function ----
let asked = 0;
const sprite = { width: 120, height: 120 };
window.__mmcTexFns = () => ({ item: (it, icon) => { asked++; return icon ? null : sprite; }, list: [{ name: 'wood wall' }, { name: 'stone wall' }] });
ok(typeof window.__mmcWorldDraw === 'function', 'hudmods loaded');
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
