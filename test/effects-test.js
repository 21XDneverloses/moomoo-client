// Kill / swing / break / place effects (src/effects.js) without a browser:
//   node test/effects-test.js
// The real gamedata.js reads game-shaped messages; the drawing goes to a
// stand-in for the game's renderer that has line() and no canvas paths.
'use strict';
const fs = require('fs'), path = require('path');
let bad = 0, checks = 0;
const ok = (v, t) => { checks++; if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + t); };

let clock = 1000;
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
const els = [], listeners = {};
const c2d = () => { const f = () => {}; return new Proxy({ globalAlpha: 1 }, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 9 }) : f), set: (t, k, v) => { t[k] = v; return true; } }); };
const mk = (tag) => { const e = { tag, style: {}, width: 0, height: 0, isConnected: false, children: [], getContext() { return this.c || (this.c = c2d()); }, appendChild(k) { k.isConnected = true; els.push(k); return k; }, append() {}, addEventListener() {}, setAttribute() {},
  remove() { this.isConnected = false; const i = els.indexOf(this); if (i >= 0) els.splice(i, 1); }, classList: { contains: () => true, toggle() {}, add() {}, remove() {} } }; return e; };
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mk, body: mk('body'), documentElement: mk('html'), head: mk('head'), getElementById: () => null, addEventListener() {}, fonts: null, readyState: 'complete' };
global.localStorage = { getItem: () => null };
global.addEventListener = (t, f) => { (listeners[t] || (listeners[t] = [])).push(f); };
let timers = 0; const realSet = global.setInterval; void realSet; global.setInterval = () => ++timers; global.clearInterval = () => { timers--; };
global.postMessage = () => {};
const msg = (data) => { for (const f of listeners.message) f({ source: window, data }); };
const set = (key, value) => msg({ __mmc: 'cfg', key, value });

const TAP = Symbol.for('mmc.fxTap');
require('../src/gamedata.js')({ hpMode: 'none' });
require('../src/effects.js')({});
const FX = window[Symbol.for('mmc.effects')], G = window[Symbol.for('mmc.gameData')], hooks = window[Symbol.for('mmc.frameHooks')];
ok(window[TAP] === null, 'all off: gamedata.js has nothing to tell');

const H = {};
/* eslint-disable */
eval(`
H.config = function (e){try{yt.setKinds(e.animals)}catch(x){}};
H.spawn = function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)};
H.move = function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])};
H.attack = function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)};
H.value = function G2(e,t,n){y&&(y[e]=t,n&&Vu())};
H.objects = function C2(e){for(let t=0;t<e.length;)We.add(e[t],e[t+1],e[t+2],e[t+3],e[t+4],e[t+5],N.list[e[t+6]],!0,e[t+7]>=0?{sid:e[t+7]}:null),t+=8};
H.killObject = function l2(e){We.disableBySid(e)};
H.killObjects = function r2(e){y&&We.removeAllItems(e)};
H.animals = function Q2(e,t){for(var o=0;o<e.length;o+=8)p=Ml(e[o]),p&&(p.x2=e[o+2],p.health=e[o+5],p.isBoss)};
H.alliance = function Pg(e){pn=e,ft.style.display=="block"&&wi()};
H.text = function T2(e,t,n,o){Bf.showText(e,t,50,.18,500,Math.abs(n),n>=0?"#fff":"#8ecc51")};
`);
/* eslint-enable */
const run = (k, ...a) => { try { H[k].apply(undefined, a); } catch (e) { /* the game isn't here */ } };
const look = (sid, weapon = 4, tier = 0, hat = 0, team = null) => [sid, -1, weapon, tier, team, 0, hat, 0, 0, 0];
const ME = 5, FOE = 7, MATE = 9;
let kills = 0;
function join() {
  run('config', { animals: [{ id: 0, name: 'Cow', scale: 72, health: 100 }] }); kills = 0;
  run('spawn', ['a', ME, 'me', 5000, 5000, 0, 100, 100, 35, 0], true); run('spawn', ['b', FOE, 'foe', 5100, 5000, 0, 100, 100, 35, 0], false); run('spawn', ['c', MATE, 'mate', 4900, 5000, 0, 100, 100, 35, 0], false);
  run('move', [ME, 5000, 5000, 0, FOE, 5100, 5000, 0, MATE, 4900, 5000, 0], [...look(ME), ...look(FOE), ...look(MATE)], []); clock += 1500;
}
// the game's renderer: no paths; its save stack must come back even
const R = { globalAlpha: 0.9, strokeStyle: '#abc', lineWidth: 3, deep: 0, n: 0, badNum: 0, colors: new Set(), save() { this.deep++; }, restore() { this.deep--; }, line(...a) { this.n++; this.colors.add(this.strokeStyle); if (!a.every(Number.isFinite) || !(this.lineWidth > 0) || !(this.globalAlpha >= 0 && this.globalAlpha <= 1)) this.badNum++; } };
const people = () => [ME, FOE, MATE].map((sid) => { const p = G.players.get(sid); return p && { sid, x: p.toX ?? p.x, y: p.toY ?? p.y, dir: 1, scale: 35, visible: true, isPlayer: true }; }).filter(Boolean);
const draw = (ps = people()) => { R.n = 0; window.__mmcEffects(R, 4040, 4460, ps); return R.n; };
const live = () => FX.count(), total = () => live().reduce((a, b) => a + b, 0);
const later = (ms) => { for (let t = 0; t < ms; t += 16) { clock += 16; draw(); } };
const clear = () => { later(1600); };
const hit = (x, y, v = 45) => run('text', x, y, v, 1), kill = () => run('value', 'kills', ++kills, 1);

join();
{ const before = total(); hit(5100, 5000); kill(); run('objects', [1, 5050, 5050, 0, 50, 0, 3, ME]); run('killObject', 1); run('attack', ME, 1, 4); ok(before === 0 && total() === 0 && draw() === 0, 'all off: nothing is made or drawn'); }

// ---- kills ----
set('fxKill', true); join();
hit(5100, 5000); ok(total() === 0, 'a hit alone is no kill');
kill(); ok(total() > 10 && FX.world.parts.find((p) => p.owner === 'kill').x === 5100, 'a kill: effect where the victim stood');
ok(draw() > 20 && !R.badNum && R.deep === 0 && R.globalAlpha === 0.9, 'drawn with the game\'s renderer, its state is put back');
clear(); ok(total() === 0 && draw() === 0, 'gone after its time, every entry is free again');
kill(); ok(total() === 0, 'kill count first, hit not here yet: waits'); clock += 40; hit(5100, 5000); ok(total() > 10, '... and shows once the hit arrives'); clear();
kill(); clock += 400; draw(); hit(5100, 5000); ok(total() === 0, 'a hit much later doesn\'t get an old kill'); clear();
hit(5100, 5000); hit(5100, 5000, 20); kill(); { const n = total(); draw(); ok(n === total(), 'two hits, one kill: one effect'); } clear();
hit(5100, 5000); hit(4900, 5000); kills++; run('value', 'kills', ++kills, 1); ok(new Set(FX.world.rings.filter((r) => r.owner).map((r) => r.x)).size === 2, 'two kills at once: an effect at each'); clear();
run('text', 5000, 5000, -20, 1); kill(); draw(); ok(total() === 0, 'healing is not a kill'); clear();
hit(5100, 5000); clock += 2000; run('value', 'kills', kills, 1); ok(total() === 0, 'the same count again is no kill');
run('value', 'kills', 0, 1); ok(total() === 0, 'count back to 0 is no kill'); kills = 0;
for (const s of ['burst', 'shockwave', 'lightning', 'confetti', 'stars']) { set('fxKillStyle', s); hit(5100, 5000); kill(); clock += 60; ok(draw() > 10 && !R.badNum, 'style ' + s + ' draws'); clear(); ok(total() === 0, 'style ' + s + ' ends'); }
set('fxKillStyle', 'burst');
run('animals', [40, 0, 5080, 5080, 0, 30, null, 0], []); hit(5080, 5080, 40); draw(); ok(total() === 0, 'animals: not unless asked'); clear();
set('fxKillAnimals', true); run('animals', [41, 0, 5080, 5080, 0, 30, null, 0], []); hit(5080, 5080, 40); draw(); ok(total() > 10, 'Animals Too: a killed cow'); clear();
run('animals', [42, 0, 5080, 5080, 0, 90, null, 0], []); hit(5080, 5080, 40); draw(); ok(total() === 0, '... not one that lives'); clear();
set('fxKill', false);

// ---- swings ----
set('fxSwing', true); set('fxSwingWho', 'self'); join();
run('attack', FOE, 1, 4); ok(live()[3] === 0, 'Only Me: not the others');
run('attack', ME, 1, 4); clock += 30; ok(live()[3] === 1 && draw() > 4 && !R.badNum, 'my swing draws a trail');
run('attack', ME, 0, 4); ok(live()[3] === 1, 'swinging again uses the same trail'); clear(); ok(total() === 0, 'trail ends');
run('attack', ME, 0, 15); run('attack', ME, 0, 9); ok(live()[3] === 0, 'musket and bow have no trail');
set('fxSwingWho', 'all'); run('attack', FOE, 1, 5); ok(live()[3] === 1, 'Everyone: others too'); clear();
run('move', [], look(FOE, 4, 0, 10), []); run('attack', FOE, 1, 4); ok(live()[3] === 0, 'an enemy hiding as a bush is not given away');
run('move', [], look(FOE, 4, 3), []); set('fxSwingMode', 'tier'); run('attack', FOE, 1, 4); ok(FX.world.swings.find((s) => s.owner).color === '#ff4d5e', 'Weapon Material: ruby is red');
clock += 20; ok(draw([]) === 0, 'someone who left the screen: no trail, no error');
ok(draw(people().map((p) => ({ ...p, invisible: true }))) === 0, 'invisible players: no trail'); clear();
for (let i = 0; i < 40; i++) { run('spawn', ['x' + i, 100 + i, 'x', 5000, 5000, 0, 100, 100, 35, 0], false); run('attack', 100 + i, 1, 4); } ok(live()[3] === 16, '40 at once: at most 16 trails'); clear();
set('fxSwing', false);

// ---- broken buildings ----
set('fxBreak', true); join();
run('objects', [10, 5060, 5060, 0, 50, 0, 3, FOE, 11, 5000, 5100, 0, 50, 2, -1, -1, 12, 9000, 9000, 0, 50, 0, 3, FOE]);
run('killObject', 12); ok(total() === 0, 'far away: nothing'); run('killObject', 11); ok(total() === 0, 'a stone is not a building'); run('killObject', 999); ok(total() === 0, 'one never seen: nothing');
run('killObject', 10); ok(live()[0] === 9 && FX.world.parts.find((p) => p.owner).color === '#8a5f33', 'a wooden wall breaks in 9 wooden pieces'); ok(!G.objects.has(10), 'gamedata.js still removes it'); clear();
{ const l = []; for (let i = 0; i < 100; i++) l.push(200 + i, 4600 + i * 8, 5000, 0, 50, 0, 6, FOE); run('objects', l); run('killObjects', FOE); ok(live()[0] === 108, 'someone\'s 100 buildings go: 12 of them show pieces'); clear(); }
for (let i = 0; i < 60; i++) { run('objects', [400, 5060, 5060, 0, 50, 0, 6, FOE]); run('killObject', 400); } ok(live()[0] === 260 && FX.world.parts.length === 260, '60 breaks at once: never more than 260 pieces'); clear();
set('fxBreakAuto', false); set('fxBreakColor', '#123456'); run('objects', [401, 5060, 5060, 0, 50, 0, 6, FOE]); run('killObject', 401); ok(FX.world.parts.find((p) => p.owner).color === '#123456', 'own colour'); clear();
set('fxBreak', false);

// ---- placed buildings ----
set('fxPlace', true); join(); let id = 1000;
const place = (x, y, owner, item = 3) => { run('objects', [++id, x, y, 0, 50, 0, item, owner]); const n = total(); clear(); return n; };
ok(place(5080, 5000, ME) === 1, 'my wall: a ring'); ok(place(5100, 5100, FOE) === 1, 'someone else\'s too');
{ run('objects', [id, 5100, 5100, 0, 50, 0, 3, FOE]); ok(total() === 0, 'a building already known, sent again: nothing'); }
ok(place(5100, 5100, FOE, 15) === 0, 'an enemy trap is not pointed out'); run('alliance', [ME, 'me', MATE, 'mate']); ok(place(5100, 5100, MATE, 15) === 1, 'a tribe mate\'s trap is fine');
ok(place(5000 + 1248 + 40, 5000, FOE) === 0 && place(5000, 5000 - 702 - 40, FOE) === 0, 'one you walk up to (edge of what the server shows): nothing');
ok(place(5050, 5050, -1, -1) === 0, 'a tree: nothing'); set('fxPlaceWho', 'self'); ok(place(5100, 5100, FOE) === 0 && place(5100, 5100, ME) === 1, 'Only Me'); set('fxPlaceWho', 'all');
run('move', [ME, 9000, 9000, 0], [], []); ok(place(9100, 9000, FOE) === 0, 'right after a teleport: what is there already is not new'); clock += 800; ok(place(9100, 9000, FOE) === 1, '... later it is');
run('spawn', ['a', ME, 'me', 5000, 5000, 0, 100, 100, 35, 0], true); ok(place(5080, 5000, ME) === 0, 'right after a spawn: nothing'); clock += 1200;
for (const s of ['ring', 'dust', 'sparks']) { set('fxPlaceStyle', s); run('objects', [++id, 5080, 5000, 0, 50, 0, 3, ME]); clock += 50; ok(draw() > 8 && !R.badNum, 'style ' + s); clear(); ok(total() === 0, 'style ' + s + ' ends'); }

// ---- live switches, server change, errors ----
run('objects', [++id, 5080, 5000, 0, 50, 0, 3, ME]); set('fxPlace', false); ok(total() === 0 && window[TAP] === null, 'switched off: gone at once');
for (const k of ['fxKill', 'fxSwing', 'fxBreak', 'fxPlace']) set(k, true);
for (let i = 0; i < 400; i++) { set(['fxKill', 'fxSwing', 'fxBreak', 'fxPlace'][i % 4], i % 3 > 0); run('attack', ME, 1, 4); run('objects', [5000 + i % 5, 5080, 5000, 0, 50, 0, 3, ME]); run('killObject', 5000 + i % 5); hit(5100, 5000); kill(); draw(); clock += 7; } ok(!R.badNum && R.deep === 0, '400 quick switches while things happen: no bad drawing');
for (const k of ['fxKill', 'fxSwing', 'fxBreak', 'fxPlace']) set(k, true); run('attack', ME, 1, 4); run('config', { animals: [] }); ok(total() === 0, 'another server: everything cleared'); join();
{ const n = FX.world.parts.length + FX.world.rings.length + FX.world.swings.length; const first = FX.world.parts[0]; for (let i = 0; i < 3000; i++) { hit(5100, 5000); kill(); clock += 5; draw(); } ok(FX.world.parts.length + FX.world.rings.length + FX.world.swings.length === n && FX.world.parts[0] === first, '3,000 kills: the lists don\'t grow'); clear(); }
R.colors.clear(); for (let i = 0; i < 50; i++) { hit(5100, 5000); kill(); later(100); } ok(R.colors.size < 6, 'few colour names, so nothing piles up in the renderer: ' + R.colors.size); clear();
set('fxKillColor', 'red;x'); set('fxKillSize', 'big'); hit(5100, 5000); kill(); clock += 30; ok(draw() > 10 && !R.badNum, 'nonsense in the settings: the normal look'); clear();
window[Symbol.for('mmc.visualsShown')] = false; hit(5100, 5000); kill(); ok(draw() === 0, 'F1 hides them'); window[Symbol.for('mmc.visualsShown')] = true; clear();
// the game never calls (its code changed): the overlay
const over = () => els.find((e) => e.id === 'mmcEffects'); const frame = () => { for (const h of hooks) h(0); };
clock += 1000; hit(5100, 5000); kill(); clock += 20; frame(); ok(!!over(), 'no hook in the game: an overlay shows them'); clock += 3000; frame(); ok(!over(), 'and is removed when done');
hit(5100, 5000); kill(); clock += 20; frame(); draw(); clock += 20; frame(); ok(!over(), 'the game calls again: overlay gone'); clear();
{ const w = console.warn; console.warn = () => {}; const t = R.line; R.line = () => { throw new Error('x'); }; hit(5100, 5000); kill(); clock += 20; let threw = false; try { draw(); } catch (e) { threw = true; } R.line = t; console.warn = w; ok(!threw && R.deep === 0, 'an error never reaches the game'); clock += 20; frame(); ok(!!over(), '... the overlay takes over'); clock += 3000; frame(); }
const t0 = timers; for (const w of ['kill', 'swing', 'break', 'place', 'kill']) msg({ __mmc: 'fx-test', what: w }); ok(timers === t0 + 1 && els.filter((e) => e.id === 'mmcEffectsPreview').length === 1, 'Preview pressed five times: only one runs'); msg({ __mmc: 'fx-test', what: 'nope' }); ok(timers === t0 && !els.some((e) => e.id === 'mmcEffectsPreview'), 'an unknown preview: nothing left');

// ---- the game's script ----
const { patchBundle } = require('../src/bundle-patch');
const frameText = '/*healthBarWidth*/function f(){me&&me.alive&&(cx=me.x,cy=me.y);const l=cx-w/2,t=cy-h/2;A.globalAlpha=1,A.fillStyle="rgba(0, 0, 70, 0.35)",A.fillRect(0,0,w,h);let r=null,m=null;for(var i=0;i<ps.length+as.length;++i)if(p=ps[i]||as[i-ps.length],p.visible&&p.isBoss)r=p;fl.update(dt,A,l,t);for(var i=0;i<ps.length;++i)if(p=ps[i],p.visible&&p.chatCountdown>0)r=p}';
const x = patchBundle(frameText, { clean: true, effects: true });
ok(x.applied.effects && x.text.includes('window.__mmcEffects&&window.__mmcEffects(A,l,t,ps);window.__mmcClean&&window.__mmcClean(A);for('), 'the game calls them before the clean copy for clips');
try { new Function(x.text); ok(true, 'the edited script is valid'); } catch (e) { ok(false, 'the edited script is valid: ' + e.message); }
{ const z = patchBundle(frameText, { clean: true, light: true, effects: true }), at = (n) => z.text.indexOf('window.__mmc' + n + '&&window.__mmc' + n + '('); ok(!z.applied.light || (at('Effects') < at('Light') && at('Light') < at('Clean')), 'with lighting: effects, then lighting, then the clean copy'); console.log('     lighting found in this script: ' + z.applied.light); }
const y = patchBundle(frameText.replace('const l=cx-w/2,t=cy-h/2;', ''), { clean: true, effects: true }); ok(!y.applied.effects && y.applied.clean, 'camera not found: left alone');

// ---- older settings ----
const main = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
ok(['fxKill', 'fxSwing', 'fxBreak', 'fxPlace', 'fxKillAnimals'].every((k) => new RegExp('\\b' + k + ': false').test(main)), 'all off in the defaults');
console.log(bad ? bad + ' FAILED' : checks + ' checks, all passed'); process.exit(bad ? 1 : 0);
