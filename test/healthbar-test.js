// Health Bar Size (1.0.39) logic test: bundle-patch.js 'bars' + hudmods.js
// window.__mmcBarRR. No Electron or jsdom needed:
//   node test/healthbar-test.js
// A stand-in for the game's health bar code (same minified shape the patch
// looks for) is patched, then run against a recording ctx with the card off
// and on. If research/index-*.js (the game's own script) is there, the patch
// is checked against it too.
'use strict';
const path = require('path');
const fs = require('fs');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ---- a minimal page for hudmods.js ----
const mkctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
function mkel(tag) {
  return {
    tagName: String(tag).toUpperCase(), style: {}, children: [], className: '', id: '', textContent: '', isConnected: false,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle() {} },
    getContext: () => mkctx(), append(...k) { this.children.push(...k); }, appendChild(k) { this.children.push(k); return k; },
    replaceChildren() {}, remove() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }), getClientRects: () => [], addEventListener() {}, closest: () => null,
  };
}
const body = mkel('body'); body.classList.add('hud');
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkel, body, documentElement: mkel('html'), head: mkel('head'), activeElement: null, getElementById: () => null, addEventListener() {}, fonts: null, readyState: 'complete' };
global.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
global.localStorage = { getItem: () => null };
const listeners = { message: [] };
global.addEventListener = (t, fn) => { (listeners[t] || (listeners[t] = [])).push(fn); };
window.setInterval = () => 0;
const send = (key, value) => { for (const fn of listeners.message) fn({ source: window, data: { __mmc: 'cfg', key, value } }); };
window[Symbol.for('mmc.gameData')] = { self: { sid: 5 } };
require(path.join(__dirname, '../src/hudmods.js'))({ hbarOn: false, hbarLength: 100, hbarThick: 100, hbarVertical: false, hbarSide: 'right', hbarWho: 'all' });

// ---- the stand-in game code (players and mobs share one bar loop) ----
const { patchBundle, findBox } = require(path.join(__dirname, '../src/bundle-patch.js'));
const GAME = 'var E={healthBarWidth:50,healthBarPad:4.5,nameY:34};' +
  'function bars(A,R,l,c,units,me){for(var t=0;t<units.length;++t){var p=units[t];' +
  'p.visible&&p.health>0&&(A.fillStyle="#3d3f42",A.fillRoundRect(p.x-c-E.healthBarWidth-E.healthBarPad,p.y-l+p.scale+E.nameY,E.healthBarWidth*2+E.healthBarPad*2,17,8),' +
  'A.fillStyle=p==me?"#8ecc51":"#cc5151",A.fillRoundRect(p.x-c-E.healthBarWidth,p.y-l+p.scale+E.nameY+E.healthBarPad,E.healthBarWidth*2*(p.health/p.maxHealth),17-E.healthBarPad*2,7))}}' +
  'function chat(R,p){R.text(p.chatMessage,0,0,32)}';
const r = patchBundle(GAME, { hp: true, mode: 'percent', bars: true });
ok(r.applied.bars && r.applied.hp, 'bars patch found (box and fill)');
ok((r.text.match(/window\.__mmcBarRR\(A,p,E,0,/g) || []).length === 1 && (r.text.match(/window\.__mmcBarRR\(A,p,E,1,/g) || []).length === 1, 'both calls go through __mmcBarRR');
ok(!patchBundle(GAME, { hp: true }).applied.bars, 'not asked: not patched');
const noBox = GAME.replace('A.fillRoundRect(p.x-c-E.healthBarWidth-E.healthBarPad', 'A.fillRect(p.x-c-E.healthBarWidth-E.healthBarPad');
ok(!patchBundle(noBox, { hp: true, bars: true }).applied.bars, 'box not found: neither call is changed');
const tmp = path.join(require('os').tmpdir(), 'mmc-bars-' + process.pid + '.js');
fs.writeFileSync(tmp, r.text);
ok(require('child_process').spawnSync(process.execPath, ['--check', tmp]).status === 0, 'patched script still parses');
fs.unlinkSync(tmp);

// run the patched code: the preamble (it sets __mmcHpDraw etc. on window) then the bars
const draw = new Function('window', 'addEventListener', r.text + ';return bars;')(window, global.addEventListener);
const frame = (units, me) => {
  const rects = [], texts = [];
  const A = { fillRoundRect: (...a) => rects.push(a), fillStyle: '' };
  const R = { text: (...a) => texts.push(a) };
  draw(A, R, 0, 0, units, me);
  return { rects, texts };
};
const me = { sid: 5, isPlayer: true, weaponIndex: 0, visible: true, x: 500, y: 400, scale: 35, health: 50, maxHealth: 100 };
const cow = { sid: 9, visible: true, x: 800, y: 400, scale: 60, health: 25, maxHealth: 100 };

let f = frame([me], me);
ok(f.rects.length === 2, 'off: two rects');
ok(near(f.rects[0][0], 445.5) && near(f.rects[0][1], 469) && near(f.rects[0][2], 109) && f.rects[0][3] === 17 && f.rects[0][4] === 8, 'off: box exactly as the game draws it');
ok(near(f.rects[1][0], 450) && near(f.rects[1][1], 473.5) && near(f.rects[1][2], 50) && near(f.rects[1][3], 8), 'off: fill exactly as the game draws it');
ok(f.texts.length === 1 && f.texts[0][0] === '50%' && near(f.texts[0][1], 500) && near(f.texts[0][2], 480.5), 'off: HP label where the game puts it');
ok(window.__mmcBarDrop() === 0, 'off: nothing moves down');

send('hbarOn', true); send('hbarLength', 200); send('hbarThick', 200);
f = frame([me], me);
// fill 200 long, 16 thick; box padded 4.5 around it, top where the game had it
ok(near(f.rects[0][0], 500 - 100 - 4.5) && near(f.rects[0][1], 469) && near(f.rects[0][2], 209) && near(f.rects[0][3], 25), 'longer + thicker: box ' + f.rects[0].slice(0, 4).join(','));
ok(near(f.rects[1][0], 400) && near(f.rects[1][1], 473.5) && near(f.rects[1][2], 100) && near(f.rects[1][3], 16), 'longer + thicker: fill (half health = half of 200)');
ok(near(f.texts[0][1], 500) && near(f.texts[0][2], 469 + 4.5 + 8 + 3), 'longer + thicker: label stays in the middle of the bar');
ok(window.__mmcBarsHooked === true, 'the patched script tells the page its bars are hooked');
ok(near(window.__mmcBarDrop(), 8), 'thicker: your bar ends 8 lower, the Autohit label / Turret bar move down');

send('hbarVertical', true);
f = frame([me], me);
// unit centre (500,400); bar centre line at 500 + 35 + 10 + 4.5 + 8 = 557.5; 200 tall from 300 to 500
ok(near(f.rects[0][0], 557.5 - 8 - 4.5) && near(f.rects[0][1], 300 - 4.5) && near(f.rects[0][2], 25) && near(f.rects[0][3], 209), 'upright: box beside the player ' + f.rects[0].slice(0, 4).join(','));
ok(near(f.rects[1][0], 549.5) && near(f.rects[1][1], 400) && near(f.rects[1][2], 16) && near(f.rects[1][3], 100), 'upright: half health = bottom half filled (empties from the top)');
me.health = 100;
f = frame([me], me);
ok(near(f.rects[1][1], 300) && near(f.rects[1][3], 200), 'upright: full health = full bar');
me.health = 10;
f = frame([me], me);
ok(near(f.rects[1][1], 480) && near(f.rects[1][3], 20), 'upright: 10% = only the bottom 20');
ok(near(f.texts[0][1], 557.5) && near(f.texts[0][2], 500 + 4.5 + 14), 'upright: label under the bar');
ok(window.__mmcBarDrop() === 0, 'upright: nothing under you moves');
send('hbarSide', 'left');
f = frame([me], me);
ok(near(f.rects[1][0], 500 - 57.5 - 8), 'upright left: on the left');

// F1 (hide visuals): the game's own bar and nothing of the client's on it
send('hbarColors', true);
window[Symbol.for('mmc.visualsShown')] = false; f = frame([me], me);
ok(f.texts.length === 0 && near(f.rects[0][2], 109) && f.rects[0][3] === 17, 'F1: no HP label, the game\'s own bar');
const A1 = { fillRoundRect() {}, fillStyle: 'game' }; window.__mmcBarRR(A1, me, null, 1, 0, 0, 10, 8, 7); ok(A1.fillStyle === 'game', 'F1: the game\'s own bar colour');
window[Symbol.for('mmc.visualsShown')] = true; f = frame([me], me); ok(f.texts.length === 1, 'F1 again: the label is back');
send('hbarColors', false);

send('hbarVertical', false); send('hbarWho', 'self');
f = frame([me, cow], me);
ok(near(f.rects[0][2], 209) && near(f.rects[2][2], 109) && f.rects[2][3] === 17, 'Only Mine: yours changes, the cow keeps the game\'s bar');
send('hbarWho', 'players');
const bob = { sid: 7, isPlayer: true, weaponIndex: 3, visible: true, x: 600, y: 400, scale: 35, health: 100, maxHealth: 100 };
f = frame([me, bob, cow], me);
ok(near(f.rects[2][2], 209) && near(f.rects[4][2], 109), 'Players: other players change, mobs do not');
ok(f.texts[2][0] === '25%' && near(f.texts[2][1], 800) && near(f.texts[2][2], 400 + 60 + 34 + 11.5), 'a mob\'s label stays where the game puts it');
send('hbarWho', 'all');
f = frame([cow], me);
ok(near(f.rects[0][2], 209), 'Everyone: mobs change too');
window[Symbol.for('mmc.visualsShown')] = false;
f = frame([me], me);
ok(f.rects[0][2] === 109, 'Visuals hidden (F1): the game\'s own bar');
window[Symbol.for('mmc.visualsShown')] = true;
send('hbarOn', false);
f = frame([me], me);
ok(f.rects[0][2] === 109 && near(f.rects[1][3], 8), 'off again: the game\'s own bar');

// a bad config value never breaks the game's frame
send('hbarOn', true); send('hbarLength', 'x');
f = frame([me], me);
ok(f.rects.length === 2 && Number.isFinite(f.rects[0][2]), 'bad length: still draws');

// findBox: other calls in front are not taken for the box
ok(findBox('A.fillRoundRect(0,0,1,1,1);' + 'A.fillRoundRect(p.health,0,0,0,0)', 'A', 30) < 0, 'findBox: not the fill, not an unrelated call');

// ---- the game's own script, if it is here ----
const research = path.join(__dirname, '../research');
const script = fs.existsSync(research) && fs.readdirSync(research).filter((n) => /^index-.*\.js$/.test(n)).sort((a, b) => fs.statSync(path.join(research, b)).mtimeMs - fs.statSync(path.join(research, a)).mtimeMs)[0];
if (script) {
  const real = patchBundle(fs.readFileSync(path.join(research, script), 'utf8'), { hp: true, fx: true, world: true, bars: true, mode: 'percent' });
  ok(real.applied.bars, 'game script ' + script + ': bars patch found');
} else console.log('skip game script check (no research/index-*.js)');

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
