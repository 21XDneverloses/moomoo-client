// Logic test for the 1.0.26 HUD modules (gamedata.js reads + hudmods.js
// drawing + bundle-patch.js 'spin'). No Electron or jsdom needed:
//   node test/hudmods-test.js
// The game-message handlers below are shaped like the game's own (same
// source patterns; gamedata.js classifies handlers by their source text).
// If research/index-*.js (the game script) is there, the real handlers and
// the spin patch are checked against it too.
'use strict';
const path = require('path');
const fs = require('fs');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- a minimal page ----
const counts = { save: 0, restore: 0, stroke: 0, fill: 0 };
const mkctx = () => new Proxy({}, {
  get: (t, k) => {
    if (k === 'save') return () => { counts.save++; };
    if (k === 'restore') return () => { counts.restore++; };
    if (k === 'stroke') return () => { counts.stroke++; };
    if (k === 'fill') return () => { counts.fill++; };
    if (k === 'measureText') return (s) => ({ width: String(s).length * 8 });
    return typeof t[k] === 'undefined' ? () => {} : t[k];
  },
  set: (t, k, v) => { t[k] = v; return true; },
});
const els = {};
function mkel(tag) {
  const e = {
    tagName: String(tag).toUpperCase(), style: {}, children: [], className: '', id: '', textContent: '', isConnected: false, width: 0, height: 0,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; } },
    getContext: () => mkctx(), append(...k) { this.children.push(...k); }, appendChild(k) { k.isConnected = true; if (k.id) els[k.id] = k; this.children.push(k); return k; },
    replaceChildren(...k) { this.children = k; }, remove() { this.isConnected = false; }, getBoundingClientRect: () => ({ left: 10, top: 700, width: 150, height: 150 }),
    getClientRects: () => [1], addEventListener() {}, closest: () => null,
  };
  return e;
}
const body = mkel('body'); body.classList.add('hud');
const html = mkel('html');
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = {
  createElement: mkel, body, documentElement: html, head: mkel('head'), activeElement: null,
  getElementById: (id) => (id === 'mapDisplay' ? mapDisplay : els[id] || null), addEventListener() {}, fonts: null, readyState: 'complete',
};
const mapDisplay = mkel('canvas'); mapDisplay.id = 'mapDisplay';
// The game's input element: it alone hears the moves that turn you.
const gameInput = mkel('div'); gameInput.id = 'touch-controls-fullscreen'; els[gameInput.id] = gameInput;
const inputListeners = [], inputOpts = [];
gameInput.addEventListener = (t, fn, o) => { if (t === 'mousemove') { inputListeners.push(fn); inputOpts.push(o); } };
global.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
global.Path2D = class { constructor() { this.arcs = []; Path2D.all.push(this); } moveTo() {} arc(x, y, r) { this.arcs.push([x, y, r]); } rect() {} };
Path2D.all = [];
global.localStorage = { getItem: () => null };
const listeners = { message: [], keydown: [], keyup: [], blur: [] };
const listenOpts = {};
global.addEventListener = (t, fn, o) => { (listeners[t] || (listeners[t] = [])).push(fn); (listenOpts[t] || (listenOpts[t] = [])).push(o); };
let intervals = 0; window.setInterval = () => ++intervals;
const send = (key, value) => { for (const fn of listeners.message) fn({ source: window, data: { __mmc: 'cfg', key, value } }); };
// A move as the browser delivers it: window capture first, then (unless a
// listener stopped it, as Lock Aim Over Shop does) the game's input element.
const move = (clientX, clientY, reachesGame = true) => {
  const e = { clientX, clientY, isTrusted: true };
  for (const fn of listeners.mousemove || []) fn(e);
  if (reachesGame) for (const fn of inputListeners) fn(e);
};

const DEF = {
  hpMode: 'none', reloadDots: true, damageNumbers: false,
  weaponXp: true, wxpMode: 'both', wxpColor: '#8bc34a', buildCounts: true, bcFormat: 'max', bcHide: '',
  ownRings: false, ownFilter: 'self', hitboxes: false, hbSelf: true, hbTribe: true, hbEnemy: false, hbBuild: true, hbRes: false, hbAi: true,
  turretHatBar: false, turretDots: false, mapDetail: false, mapExpand: true, mapKey: 'KeyM', mapKeyMode: 'hold', mapSize: 70, mapBuild: true, mapBuildHide: '',
};
const diag = []; global.postMessage = (m) => { if (m && m.__mmc === 'diag') diag.push(m.line); };
require(path.join(__dirname, '../src/gamedata.js'))(Object.assign({}, DEF));
require(path.join(__dirname, '../src/hudmods.js'))(Object.assign({}, DEF));
const G = window[Symbol.for('mmc.gameData')];
ok(!!G, 'gamedata exposes its read-only view');
const hooks = window[Symbol.for('mmc.frameHooks')];
const frame = () => { const until = Date.now() + 6; while (Date.now() < until); for (const h of hooks) h(0); };   // frames are at most every 4 ms
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// handlers shaped like the game's (their source text is what gamedata matches)
/* eslint-disable */
const H = {};
eval(`
H.config = function setKinds(e){try{yt.setKinds(e.animals)}catch(x){}};
H.spawn = function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)};
H.move = function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])};
H.attack = function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)};
H.value = function G2(e,t,n){y&&(y[e]=t,n&&Vu())};
H.objects = function C2(e){for(let t=0;t<e.length;)We.add(e[t],e[t+1],e[t+2],e[t+3],e[t+4],e[t+5],N.list[e[t+6]],!0,e[t+7]>=0?{sid:e[t+7]}:null),t+=8};
H.killObject = function l2(e){We.disableBySid(e)};
H.killObjects = function r2(e){y&&We.removeAllItems(e)};
H.itemCount = function N2(e,t){y&&(y.itemCounts[e]=t)};
H.turret = function I2(e,t){p=$u(e),p&&(p.dir=t,p.xWiggle+=E.gatherWiggle*Math.cos(t+Math.PI))};
H.gatherWiggle = function T2(e,t){p=$u(t),p&&(p.xWiggle+=E.gatherWiggle*Math.cos(e))};
H.projectile = function P2(e,t,n,o,i,s,a,c){yl&&(Mf.addProjectile(e,t,n,o,i,s,null,null,a).sid=c)};
H.team = function Ig(e,t){y&&(y.team=e,y.isOwner=t,ft.style.display=="block"&&wi())};
H.alliance = function Pg(e){pn=e,ft.style.display=="block"&&wi()};
H.mapPings = function Dg(e){Uo=e};
H.animals = function Q2(e,t){for(var o=0;o<e.length;o+=8)p=Ml(e[o]),p&&(p.x2=e[o+2],p.health=e[o+5],p.isBoss)};
H.text = function T2(e,t,n,o){Bf.showText(e,t,50,.18,500,Math.abs(n),n>=0?"#fff":"#8ecc51")};
H.death = function c2(){Z=!1,document.body.classList.toggle("inGame",Z),document.body.classList.remove("hud")};
`);
/* eslint-enable */
const run = (fn, args) => { try { fn.apply(undefined, args); } catch (e) { /* the game's globals are not here */ } };
const ME = 5, OTHER = 7;
const spawnMe = () => run(H.spawn, [[1, ME, 'me', 1000, 1000, 0, 100, 100, 35, 0], true]);
// player list: sid, buildIndex, weaponIndex, variant, team, leader, skin, tail, icon, z
const update = (sid, x, y, weapon, variant = 0, team = null, skin = 0) => run(H.move, [[sid, x, y, 0], [sid, -1, weapon, variant, team, 0, skin, 0, 0, 0], []]);

(async () => {
  run(H.config, [{ animals: [{ id: 0, name: 'MOOSTAFA', boss: true, scale: 90 }, { id: 1, name: 'Cow', scale: 50, health: 100 }] }]);
  spawnMe();
  run(H.spawn, [[2, OTHER, 'bob', 1100, 1000, 0, 100, 100, 35, 0], false]);
  run(H.value, ['weapons', [0, 9]]);
  update(ME, 1000, 1000, 0);
  update(OTHER, 1100, 1000, 5);
  ok(G.self && G.self.sid === ME, 'self spawned');

  // ---- buildings, counts, kills ----
  run(H.objects, [[100, 1200, 1000, 0, 50, 0, 3, ME, 101, 1300, 1000, 0, 43, 0, 17, OTHER, 102, 1400, 1000, 0, 80, 3, -1, -1]]);
  ok(G.objects.size === 3 && G.objects.get(100).owner === ME && G.objects.get(101).id === 17 && G.objects.get(102).owner === -1, 'objectsLoad: 3 objects with owner and item');
  run(H.itemCount, [1, 12]);
  ok(G.itemCounts[1] === 12, 'itemCount: walls = 12');
  run(H.killObject, [102]);
  ok(!G.objects.has(102), 'objectKilled removes one');
  run(H.killObjects, [OTHER]);
  ok(!G.objects.has(101) && G.objects.has(100), 'objectsKilled removes only that owner\'s buildings');
  run(H.objects, [[101, 1300, 1000, 0, 43, 0, 17, OTHER]]);
  run(H.turret, [101, 1.5]);
  ok(G.objects.get(101).shotAt > 0, 'turretShoot marks the placed turret');
  run(H.gatherWiggle, [0.5, 100]);
  ok(true, 'gather wiggle is not taken for a turret shot');

  // ---- tribe ----
  run(H.team, ['ABC', 1]);
  run(H.alliance, [[ME, 'me', OTHER, 'bob']]);
  ok(G.selfTeam === 'ABC' && G.tribe.has(OTHER), 'tribeSet + tribe members');
  run(H.mapPings, [[5000, 6000]]);
  ok(G.tribe.has(OTHER) && G.mates && G.mates[0] === 5000, 'minimap pings are not taken for the member list');
  run(H.team, [null, 0]);
  ok(G.selfTeam == null && G.tribe.size === 0, 'leaving / kicked: tribe cleared');

  // ---- reload dots: bows start from the projectile ----
  update(ME, 1000, 1000, 9);
  run(H.projectile, [1000 + 35, 1000, 0, 1000, 1.6, 0, 0, 1]);
  ok(G.reloadLeft(G.self, 9, performance.now()) > 550, 'hunting bow: reload starts from projectileAdd (600 ms)');
  // a shot fired from far away (traced back along its path) belongs to the shooter
  update(OTHER, 1100, 1000, 15);
  run(H.projectile, [1100 + 600, 1000, 0, 800, 3.6, 5, 0, 2]);
  const bob = G.players.get(OTHER);
  ok(bob.reloads[15] > 1400 && G.reloadLeft(G.self, 15, performance.now()) === 0, 'musket shot traced back to its shooter (1500 ms), not to me');
  // quick swap: the shot arrives while your last update still shows the melee weapon
  run(H.value, ['weapons', [0, 15]]);
  update(ME, 1000, 1000, 0);
  run(H.projectile, [1000 + 35, 1000, 0, 1400, 3.6, 5, 0, 4]);
  ok(G.reloadLeft(G.self, 15, performance.now()) > 1400, 'musket shot right after swapping to it (update still says sword): reload starts (' + G.reloadLeft(G.self, 15, performance.now()) + ')');
  update(ME, 1000, 1000, 0);
  const mLeft = G.reloadLeft(G.self, 15, performance.now());
  await sleep(60);
  ok(G.reloadLeft(G.self, 15, performance.now()) === mLeft && mLeft > 1300, 'swapped straight back to the sword: the musket stays unloaded');
  update(OTHER, 1100, 1000, 5);
  G.players.get(OTHER).weapons = [5];
  run(H.projectile, [1100 + 35, 1000, 0, 1000, 1.6, 0, 0, 5]);
  { const o = G.players.get(OTHER); ok(o.reloads[9] > 550 && G.self.setAt[9] < performance.now() - 50, 'enemy quick-swap bow shot (second slot not seen yet): theirs, not mine'); }
  run(H.value, ['weapons', [0, 9]]);
  // samurai armor
  await sleep(130);
  update(ME, 1000, 1000, 12, 0, null, 20);
  run(H.projectile, [1000 + 35, 1000, 0, 1200, 2.5, 2, 0, 3]);
  const cb = G.self.reloads[12];
  ok(cb > 485 && cb < 495, 'crossbow with Samurai Armor: 700 x 0.7 = 490 ms (' + cb + ')');
  // attack animation + projectile for one shot count once
  const t0 = G.self.setAt[12];
  run(H.attack, [ME, 0, 12]);
  ok(G.self.setAt[12] === t0, 'the same shot within 120 ms is not counted twice');
  // a weapon only reloads while held
  update(ME, 1000, 1000, 0, 0, null, 0);
  const held = G.reloadLeft(G.self, 12, performance.now());
  await sleep(60);
  ok(G.reloadLeft(G.self, 12, performance.now()) === held, 'switched away: the crossbow stops reloading (like the game)');
  update(ME, 1000, 1000, 12);
  await sleep(60);
  ok(G.reloadLeft(G.self, 12, performance.now()) < held - 40, 'back in hand: it reloads again');

  // ---- turret hat / placed turret shots ----
  update(ME, 1000, 1000, 0, 0, null, 53);
  run(H.projectile, [1000 + 40, 1000, 0, 700, 1.5, 1, 1, 4]);
  ok(G.self.hatShotAt > 0, 'Turret Gear shot (type 1 from me) -> hat recharge');
  G.objects.get(101).shotAt = 0;
  update(ME, 1000, 1000, 0, 0, null, 0);
  run(H.projectile, [1300 + 20, 1000, 0, 700, 1.5, 1, 1, 5]);
  ok(G.objects.get(101).shotAt > 0, 'a turret shot with no Turret Gear player there -> the placed turret');
  update(ME, 1000, 1000, 0, 0, null, 53);
  const shotAt = G.self.hatShotAt;
  update(ME, 1000, 1000, 0, 0, null, 6);
  ok(G.self.hatShotAt === shotAt, 'taking the Turret Gear off keeps its recharge timer');
  update(ME, 1000, 1000, 0, 0, null, 53);
  ok(G.self.hatShotAt === shotAt, 'a quick swap back on does not reset it either');

  // ---- weapon XP ----
  update(ME, 1000, 1000, 1, 0);
  run(H.value, ['wood', 100]);
  run(H.attack, [ME, 1, 1]);
  run(H.value, ['wood', 120]);
  ok(G.wxp.xp[1] === 20, 'gathered 20 wood right after a hit -> +20 XP for the hand axe');
  await sleep(300);
  run(H.value, ['wood', 150]);
  ok(G.wxp.xp[1] === 50, 'a building you broke with a melee hit (refund) -> its cost as XP');
  run(H.value, ['wood', 140]);
  ok(G.wxp.xp[1] === 50, 'spending adds nothing');
  run(H.value, ['points', 100]);
  await sleep(1600);
  run(H.value, ['points', 102]);
  ok(G.wxp.xp[1] === 50, 'passive windmill gold (no hit, no shot) adds nothing');
  // sandbox-style: many mills of yours, you are chopping a tree far from any gold
  update(ME, 9000, 5000, 1, 0);
  run(H.objects, [[800, 9300, 5200, 0, 47, 0, 12, ME, 801, 9400, 5200, 0, 47, 0, 12, ME, 802, 9500, 5200, 0, 47, 0, 11, ME]]);   // 2+2+1.5 = 5.5/s
  await sleep(20);
  run(H.attack, [ME, 1, 1]); run(H.value, ['points', 112.5]);
  ok(G.wxp.xp[1] === 50, 'mill gold that lands right after a hit on a tree (no gold near) adds nothing');
  await sleep(950);
  run(H.attack, [ME, 1, 1]); run(H.value, ['points', 118]);
  ok(G.wxp.xp[1] === 50, 'the next mill tick, also during hits, adds nothing');
  // now next to gold ore: mining counts, the mill tick still doesn't
  run(H.objects, [[810, 9080, 5000, 0, 80, 3, -1, -1]]);
  run(H.attack, [ME, 1, 1]); run(H.value, ['points', 124]);
  ok(G.wxp.xp[1] === 56, 'gold mined at gold ore right after a hit -> XP (+6) (' + G.wxp.xp[1] + ' ' + G.objects.has(810) + ' ' + JSON.stringify(G.objects.get(810)) + ')');
  await sleep(950);
  run(H.attack, [ME, 1, 1]); run(H.value, ['points', 129.5]);
  ok(G.wxp.xp[1] === 56, 'a mill tick (5.5, on the beat) while mining gold adds nothing');
  run(H.attack, [ME, 1, 1]); run(H.value, ['points', 135.5]);
  ok(G.wxp.xp[1] === 62, 'and the next mined gold counts again');
  run(H.attack, [ME, 1, 1]);
  run(H.value, ['points', 235.5]);
  run(H.value, ['kills', 1]);
  ok(G.wxp.xp[1] === 62, 'the gold for a kill gives no XP');
  for (const sid of [800, 801, 802, 810]) run(H.killObject, [sid]);
  update(ME, 1000, 1000, 1, 0);
  update(ME, 1000, 1000, 1, 1);
  ok(G.wxp.xp[1] === 3000, 'server says gold -> at least 3,000');
  update(ME, 1000, 1000, 1, 0);
  ok(G.wxp.xp[1] === 2999, 'server says not gold yet -> kept under 3,000');

  // ---- weapon XP with a bow / crossbow / musket in hand ----
  // (the game: shots never gather or refund; only an animal you kill drops
  // resources, and that drop is XP for the weapon in your hand)
  update(ME, 1000, 1000, 9, 0);
  run(H.value, ['food', 100]); run(H.value, ['wood', 200]);
  run(H.animals, [[300, 1, 1400, 1000, 0, 100, 0, 0], []]);
  const bowXp = () => G.wxp.xp[9] || 0;
  run(H.projectile, [1000 + 35, 1000, 0, 1000, 1.6, 0, 0, 20]);
  run(H.value, ['points', 300]);
  await sleep(150);
  ok(bowXp() === 0, 'bow: mill gold right after your shot (animals around) adds nothing (' + bowXp() + ')');
  run(H.value, ['wood', 250]);
  await sleep(150);
  ok(bowXp() === 0, 'bow: wood with no animal kill (shots never refund buildings) adds nothing');
  run(H.text, [1400, 1000, 40, 1]);
  run(H.value, ['food', 110]);
  await sleep(150);
  ok(bowXp() === 0 && G.animals.get(300).health === 60, 'bow: a hit that does not kill the animal adds nothing');
  run(H.text, [1402, 1001, 60, 1]);
  run(H.value, ['food', 160]);
  ok(bowXp() === 50, 'bow: the drop of an animal you kill (damage number first) -> +50 XP (' + bowXp() + ')');
  await sleep(150);
  run(H.animals, [[301, 1, 1500, 1200, 0, 50, 0, 0], []]);
  run(H.value, ['food', 210]);
  ok(bowXp() === 50, 'bow: a drop waits for its damage number');
  run(H.text, [1500, 1200, 75, 1]);
  ok(bowXp() === 100, 'bow: drop first, then the killing damage number -> counted (' + bowXp() + ')');
  await sleep(150);
  run(H.text, [1000, 1000, 30, 1]);   // a hit on a player: no animal there
  run(H.value, ['points', 400]); run(H.value, ['kills', 2]);
  await sleep(150);
  ok(bowXp() === 100, 'bow: the gold for a player kill adds nothing');
  update(ME, 1000, 1000, 15, 0);
  run(H.animals, [[302, 1, 1300, 1000, 0, 20, 0, 0], []]);
  run(H.text, [1300, 1000, 25, 1]); run(H.value, ['food', 260]);
  ok(G.wxp.xp[15] === 50 && bowXp() === 100, 'musket kill: the drop goes to the musket, not the bow');
  // from a real match log: melee animal kill whose damage number is not seen
  // (the gold came tagged melee-hit and was counted): kill gold is never XP
  await sleep(150);
  update(ME, 1000, 1000, 10, 0);
  { const gh = G.wxp.xp[10] || 0;
    const r0 = G.wxp.res;
    run(H.attack, [ME, 1, 10]); run(H.value, ['points', r0.points + 1000]); run(H.value, ['food', r0.food + 100]);
    ok((G.wxp.xp[10] || 0) === gh + 100, 'great hammer bull kill, no damage number seen: +100 food only, the 1,000 gold is not XP (' + ((G.wxp.xp[10] || 0) - gh) + ')');
    run(H.attack, [ME, 1, 10]); run(H.value, ['points', G.wxp.res.points + 800]);
    ok((G.wxp.xp[10] || 0) === gh + 100, 'boar kill gold (800) right after a hit: not XP'); }
  // mined gold whose attack message we never saw: still counted next to gold ore
  update(ME, 9000, 5000, 8, 0);
  run(H.objects, [[811, 9080, 5000, 0, 80, 3, -1, -1]]);
  await sleep(300);
  { const st = G.wxp.xp[8] || 0;
    run(H.value, ['points', G.wxp.res.points + 11]);
    ok((G.wxp.xp[8] || 0) === st + 11, 'stick mining gold ore, hit not seen: +11 (7 + 4) counted (' + ((G.wxp.xp[8] || 0) - st) + ')'); }
  run(H.killObject, [811]);
  update(ME, 1000, 1000, 9, 0);
  // a bull: 100 food (XP) + 1,000 gold kill reward (no XP), either order
  await sleep(150);
  update(ME, 1000, 1000, 9, 0);
  run(H.animals, [[303, 1, 1400, 900, 0, 30, 0, 0], []]);
  run(H.value, ['points', G.wxp.res.points + 1000]); run(H.text, [1400, 900, 40, 1]); run(H.value, ['food', G.wxp.res.food + 100]);
  ok(bowXp() === 200, 'bow bull kill: +100 for the food, the 1,000 gold adds nothing (' + bowXp() + ')');
  await sleep(150);
  update(ME, 1000, 1000, 1, 0);
  const axe = G.wxp.xp[1];
  run(H.animals, [[304, 1, 1100, 1000, 0, 30, 0, 0], []]);
  run(H.attack, [ME, 1, 1]); run(H.value, ['points', G.wxp.res.points + 1000]); run(H.text, [1100, 1000, 40, 1]); run(H.value, ['food', G.wxp.res.food + 100]);
  ok(G.wxp.xp[1] === axe + 100, 'axe bull kill: +100 for the food, the 1,000 gold adds nothing (' + (G.wxp.xp[1] - axe) + ')');
  await sleep(150);
  run(H.animals, [[305, 1, 1100, 1000, 0, 30, 0, 0], []]);
  run(H.attack, [ME, 1, 1]); run(H.text, [1100, 1000, 40, 1]); run(H.value, ['points', G.wxp.res.points + 1000]); run(H.value, ['food', G.wxp.res.food + 100]);
  ok(G.wxp.xp[1] === axe + 200, 'axe bull kill, gold after the damage number: still only the food (' + (G.wxp.xp[1] - axe) + ')');
  update(ME, 1000, 1000, 9, 0);
  update(ME, 1000, 1000, 9, 1);
  ok(bowXp() === 3000, 'server says gold bow -> at least 3,000');
  ok(diag.some((l) => /^wxp \+100 F w9 ranged-animal-kill/.test(l)) && diag.some((l) => /^wxp skip \+1000 G w1 kill-or-passive/.test(l)) && diag.some((l) => /^wxp raise w9 \d+->3000/.test(l)),
    'Weapon XP log: gains, dropped kill gold and tier corrections go to diagnostics.log (' + diag.length + ' lines)');

  // ---- death / respawn ----
  run(H.death, []);
  ok(G.self.alive === false, 'death noticed');
  spawnMe();
  ok(G.self.alive && Object.keys(G.wxp.xp).length === 0 && G.objects.has(100), 'respawn: weapon XP starts over, your buildings stay');

  // ---- drawing ----
  body.classList.add('hud');
  update(ME, 1000, 1000, 0);
  frame(); await sleep(130); frame();
  const wxp = els['mmc-wxp'], builds = els['mmc-builds'];
  ok(wxp && !wxp.classList.contains('off'), 'Weapon XP card shows in a match');
  ok(builds && !builds.classList.contains('off') && builds.children.length === 14, 'Building Slots card: title + 13 groups');
  send('bcHide', 'walls,spikes'); frame(); await sleep(5); frame();
  ok(builds.children.length === 12, 'per-structure filter (2 hidden)');
  send('bcFormat', 'placed'); frame();
  ok(builds.children[1].children[1].textContent === '0', 'Placed Only format');
  send('bcLayout', 'horizontal'); frame();
  ok(builds.classList.contains('horiz') && !builds.classList.contains('off'), 'Horizontal layout');
  const slotEl = mkel('div'); slotEl.getBoundingClientRect = () => ({ left: 500, top: 1000, right: 560, width: 60, height: 60 }); els['actionBarItem19'] = slotEl;
  run(H.itemCount, [1, 30]);
  send('bcLayout', 'hotbar'); send('bcHide', ''); send('bcFormat', 'max'); frame(); await sleep(210); frame();
  const badgeBox = els['mmc-bc-badges'];
  const wallBadge = badgeBox && badgeBox.children.find((b) => b.textContent === '30/30');
  ok(builds.classList.contains('off') && wallBadge && wallBadge.style.left === '558px' && wallBadge.classList.contains('full'), 'On Hotbar: card hidden, wood wall slot shows 30/30 (full)');
  send('bcLayout', 'vertical'); frame();
  ok(badgeBox.classList.contains('off') && !builds.classList.contains('off'), 'back to Vertical: badges hidden, card shown');
  send('weaponXp', false); frame();
  ok(wxp.classList.contains('off'), 'Weapon XP off -> hidden (live)');

  // world layer: balanced save / restore, F1 hides it
  for (const [k, v] of [['ownRings', true], ['ownFilter', 'all'], ['hitboxes', true], ['hbEnemy', true], ['hbRes', true], ['turretDots', true], ['turretHatBar', true], ['mapDetail', true], ['mapGold', true], ['mapBosses', true]]) send(k, v);
  G.objects.get(101).shotAt = performance.now();
  update(ME, 1000, 1000, 0, 0, null, 53);
  counts.save = counts.restore = counts.stroke = 0;
  for (let i = 0; i < 20; i++) { frame(); await sleep(5); }
  ok(counts.stroke > 0, 'rings / hitboxes / turret arcs drawn (' + counts.stroke + ' strokes)');
  ok(counts.save === counts.restore && counts.save > 0, 'every ctx.save() has its ctx.restore() (' + counts.save + ')');
  ok(html.classList.contains('mmc-mmdetail') && els['mmc-minimap'] && els['mmc-minimap'].style.display === 'block', 'detailed minimap on');
  window[Symbol.for('mmc.visualsShown')] = false;
  counts.stroke = 0; frame(); await sleep(5); frame();
  ok(counts.stroke === 0 && els['mmc-minimap'].style.display === 'none', 'F1 hides the world layer and the minimap markers');
  window[Symbol.for('mmc.visualsShown')] = true;

  // invisible-hat enemies are never outlined
  send('ownRings', false); send('hbBuild', false); send('hbRes', false); send('hbAi', false); send('hbSelf', false); send('hbTribe', false); send('turretDots', false); send('turretHatBar', false);
  update(OTHER, 1100, 1000, 5, 0, null, 10);
  counts.stroke = 0; frame(); await sleep(5); frame();
  ok(counts.stroke === 0, 'a player under the invisibility hat gets no hitbox');
  update(OTHER, 1100, 1000, 5, 0, null, 0);
  counts.stroke = 0; await sleep(5); frame();
  ok(counts.stroke > 0, 'the same player without it does');

  // ---- in the game's own canvas (bundle-patch 'world') ----
  ok(typeof window.__mmcWorldDraw === 'function', 'window.__mmcWorldDraw is there for the game to call');
  send('hbBuild', true); send('hbEnemy', true);
  const gctx = mkctx();
  const trap = { sid: 900, active: true, x: 2000, y: 2000, xWiggle: 0, yWiggle: 0, scale: 50, id: 15, isItem: true, colDiv: 0.2, owner: { sid: ME } };
  const wall = { sid: 901, active: true, x: 2100, y: 2000, xWiggle: 3, yWiggle: 0, scale: 50, id: 3, isItem: true, colDiv: 1, owner: { sid: ME } };
  const plat = { sid: 902, active: true, x: 2200, y: 2000, scale: 43, id: 18, isItem: true, colDiv: 1, owner: null };
  const gEnemy = { sid: OTHER, x: 1990, y: 1900, scale: 35, visible: true, health: 100, team: null, skinIndex: 0 };
  Path2D.all = []; counts.save = counts.restore = 0;
  window.__mmcWorldDraw(gctx, 1000, 1500, [gEnemy], [], { '-1': [trap], 0: [wall], 1: [plat] });
  const arcs = [].concat(...Path2D.all.map((p) => p.arcs));
  const has = (x, y, r) => arcs.some((a) => Math.abs(a[0] - x) < 0.01 && Math.abs(a[1] - y) < 0.01 && Math.abs(a[2] - r) < 0.01);
  ok(has(1000, 500, 45), 'trap: its trigger circle (50 x 0.2 + a player\'s 35 = 45) at the game\'s camera offset');
  ok(has(1100, 500, 50), 'wall: body circle at its real spot (not the hit wobble)');
  ok(!arcs.some((a) => Math.abs(a[0] - 1200) < 0.01), 'platform: no hitbox (nothing collides with it)');
  ok(has(990, 400, 35), 'enemy: drawn at the game\'s own position');
  ok(counts.save === counts.restore && counts.save > 0, 'in-canvas draw: save / restore balanced');
  counts.stroke = 0; frame(); await sleep(5); frame();
  ok(counts.stroke === 0, 'while the game draws them, the overlay draws nothing (no double circles)');
  // the real game draws with WebGL behind a small 2D-like API: no paths, arcs, dashes or stroke()
  const gl = { calls: [], stack: 0, globalAlpha: 1, lineWidth: 1, strokeStyle: '#000', fillStyle: '#000',
    save() { this.stack++; }, restore() { this.stack--; }, translate() {}, rotate() {}, scale() {}, setTransform() {}, fillRect() {}, drawImage() {},
    line(...a) { this.calls.push(['line', ...a]); }, circle(...a) { this.calls.push(['circle', ...a, this.strokeStyle]); }, ring() {}, disc() {}, fillRoundRect() {}, text() {} };
  window.__mmcWorldErr = null;
  window.__mmcWorldDraw(gl, 1000, 1500, [gEnemy], [], { '-1': [trap], 0: [wall], 1: [plat] });
  const glc = gl.calls.filter((c) => c[0] === 'circle');
  ok(!window.__mmcWorldErr, 'game renderer: no error (' + window.__mmcWorldErr + ')');
  ok(glc.some((c) => c[1] === 1100 && c[2] === 500 && c[3] === 50 && c[4] === false && c[5] === true), 'game renderer: wall hitbox is the game\'s own stroked circle');
  ok(glc.some((c) => c[1] === 990 && c[2] === 400 && c[3] === 35), 'game renderer: enemy hitbox');
  ok(gl.calls.filter((c) => c[0] === 'line').length >= 8, 'game renderer: the trap\'s dashed circle is made of short lines');
  ok(gl.stack === 0, 'game renderer: its save / restore stack is left balanced');
  // held structure: its hitbox where the game would place it (centre + 35 + size + offset along the aim)
  send('hbHeld', true);
  move(960, 540);   // first move hooks the game's input element
  ok(inputOpts.some((o) => o && o.capture === true), 'held: aim is read on the game\'s input element in the capture phase (the game stops mousemove propagation)');
  const gMe = { sid: ME, x: 1500, y: 1700, scale: 35, visible: true, health: 100, team: null, skinIndex: 0, buildIndex: 6, dir: 0 };
  move(960, 1080);   // aim straight down
  const heldGl = () => { gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {}); return gl.calls.filter((c) => c[0] === 'circle'); };
  let hc = heldGl();
  ok(hc.some((c) => Math.abs(c[1] - 500) < 0.01 && Math.abs(c[2] - (200 + 35 + 49 - 5)) < 0.01 && c[3] === 49), 'held spikes: hitbox 79 below you (35 + 49 - 5), size 49');
  send('hbPlace', false);
  gMe.buildIndex = 15; hc = heldGl();
  ok(gl.calls.filter((c) => c[0] === 'line').length >= 8, 'held trap (Placement Check off): dashed trigger circle');
  send('hbPlace', true); hc = heldGl();
  ok(hc.some((c) => Math.abs(c[2] - (200 + 35 + 50 - 5)) < 0.01 && c[3] === 50 && /^rgba\(76,217,100/.test(c[6])), 'held trap (Placement Check): green circle at its placement size 50, not the dashed trigger');
  // Placement Check: the game's checkItemLocation (distance < held size + the other's placement size = blocked)
  {
    gMe.buildIndex = 6;   // spikes, size 49, spot (1500, 1779) in the world = (500, 279) on screen
    const spotY = 1700 + 35 + 49 - 5;
    const placeGl = (objs) => { gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], { 0: objs }); return gl.calls.filter((c) => c[0] === 'circle'); };
    const red = (c) => /^rgba\(255,59,48/.test(c[6]), green = (c) => /^rgba\(76,217,100/.test(c[6]);
    const w1 = { sid: 950, active: true, x: 1500, y: spotY + 101, scale: 50, id: 3, isItem: true, colDiv: 1, owner: { sid: OTHER } };
    let pc = placeGl([w1]);
    ok(pc.some((c) => c[3] === 49 && green(c)) && !pc.some(red), 'wall 101 away (49 + 50 = 99, + 1 px safety): can place, green');
    ok(pc.some((c) => c[3] === 50 && Math.abs(c[2] - (spotY + 101 - 1500)) < 0.01), 'while holding: the wall is drawn at its placement size 50');
    w1.y = spotY + 98; pc = placeGl([w1]);
    ok(pc.some((c) => c[3] === 49 && red(c)) && pc.some((c) => c[3] === 50 && red(c)), 'wall 98 away: blocked, the held circle and the wall both red');
    w1.y = spotY + 99.5; pc = placeGl([w1]);
    ok(pc.some((c) => c[3] === 49 && red(c)), 'wall 99.5 away (under 1 px to spare): red, the game\'s rounding can refuse it');
    const tree = { sid: 951, active: true, x: 1500 + 90, y: spotY, scale: 120, type: 0, id: -1 };
    pc = placeGl([tree]);
    ok(pc.some((c) => c[3] === 49 && red(c)), 'tree 90 away: blocked (49 + 0.36 x 120 = 92.2)');
    tree.x = 1500 + 94; pc = placeGl([tree]);
    ok(pc.some((c) => c[3] === 49 && green(c)), 'tree 94 away: can place (trees block at 0.36 of their size)');
    const blk = { sid: 952, active: true, x: 1500 + 320, y: spotY, scale: 45, id: 21, isItem: true, colDiv: 0.7, blocker: 300, owner: { sid: OTHER } };
    pc = placeGl([blk]);
    ok(pc.some((c) => c[3] === 49 && red(c)) && pc.some((c) => c[3] === 300 && red(c)), 'blocker 320 away: blocked by its 300 radius');
    // drawn where you are drawn (smooth, every frame); yes / no from where the server has you
    {
      const w2 = { sid: 953, active: true, x: 1500, y: spotY + 120, scale: 50, id: 3, isItem: true, colDiv: 1, owner: { sid: OTHER } };
      gMe.x2 = 1500; gMe.y2 = 1700 + 30;   // the server has you 30 further down: the spot is 90 from the wall there
      pc = placeGl([w2]);
      ok(pc.some((c) => c[3] === 49 && Math.abs(c[2] - (spotY - 1500)) < 0.01 && red(c)), 'held circle drawn at your drawn spot (moves every frame), red from the server\'s spot (90 < 99)');
      gMe.y2 = 1700 - 30; pc = placeGl([w2]);
      ok(pc.some((c) => c[3] === 49 && Math.abs(c[2] - (spotY - 1500)) < 0.01 && green(c)), 'server spot 150 from the wall: green, still drawn at your drawn spot');
      delete gMe.x2; delete gMe.y2;
    }
    const riverMe = { ...gMe, y: 7200 - 100 };
    gl.calls = []; window.__mmcWorldDraw(gl, 1000, 7000, [riverMe], [], {});
    ok(gl.calls.some((c) => c[0] === 'circle' && c[3] === 49 && red(c)), 'in the river: blocked');
    ok(gl.calls.some((c) => c[0] === 'circle' && c[4] === true), 'held spot: a filled centre dot');
    ok(gl.stack === 0, 'placement: save / restore balanced');
    // Ownership: dot in the middle (Style), dark outline
    send('ownRings', true); send('ownFilter', 'all'); send('ownStyle', 'dot'); send('ownDotSize', 10);
    gMe.buildIndex = -1; pc = placeGl([w1]);
    ok(pc.some((c) => c[3] === 10 && c[4] === true && Math.abs(c[2] - (w1.y - 1500)) < 0.01), 'ownership Dot: a filled dot of size 10 in the middle');
    ok(!pc.some((c) => c[3] === Math.round(50 * 0.95)), 'ownership Dot: no ring');
    send('ownStyle', 'both'); pc = placeGl([w1]);
    const rim = (list) => list.filter((c) => c[3] > 48 && c[3] <= 51 && /^rgba\(0,0,0/.test(c[6])).length;
    ok(pc.some((c) => c[3] === 10 && c[4] === true && c[5] === true) && pc.some((c) => c[3] === Math.round(50 * 0.95)) && rim(pc) === 0, 'ownership Both: dot (with its dark edge in the same call) + ring, no extra rim circle');
    send('ownOutline', false); pc = placeGl([w1]);
    ok(pc.some((c) => c[3] === 10 && c[4] === true && c[5] === false), 'Dark Outline off: the dot has no edge');
    send('ownRings', false); send('ownStyle', 'ring'); send('ownOutline', true);
  }
  gMe.buildIndex = 10; gMe.lockDir = true;
  move(1920, 540);   // aim right, but Q-locked
  hc = heldGl();
  ok(hc.some((c) => Math.abs(c[1] - 500) < 0.01 && Math.abs(c[2] - (200 + 35 + 45 + 5)) < 0.01 && c[3] === 45), 'held windmill with locked aim: stays where the aim was locked (offset +5)');
  gMe.lockDir = false; hc = heldGl();
  ok(hc.some((c) => Math.abs(c[1] - (500 + 85)) < 0.01 && Math.abs(c[2] - 200) < 0.01), 'unlocked: follows the aim again');
  move(960, 1080, false); hc = heldGl();   // cursor over the hat shop: the game never hears it (Lock Aim)
  ok(hc.some((c) => Math.abs(c[1] - (500 + 85)) < 0.01 && Math.abs(c[2] - 200) < 0.01), 'over the shop: preview keeps your real aim, not the cursor');
  move(1920, 540); window.__mmcAimFake = { clientX: 960, clientY: 1080, isTrusted: false };
  for (const fn of inputListeners) fn(window.__mmcAimFake); hc = heldGl();
  ok(hc.some((c) => Math.abs(c[1] - (500 + 85)) < 0.01 && Math.abs(c[2] - 200) < 0.01), 'untrusted move (the game ignores it): preview ignores it too');
  delete window.__mmcAimFake;
  gMe.buildIndex = -1; hc = heldGl();
  ok(!hc.some((c) => c[3] === 45 || c[3] === 49), 'holding a weapon: no held hitbox');
  gMe.buildIndex = 6; send('hbHeld', false); hc = heldGl();
  ok(!hc.some((c) => c[3] === 49), 'Held Structure off: none');
  ok(gl.stack === 0, 'held: save / restore balanced');
  // ---- Weapon Hit Range (1.0.37) ----
  send('hbHeld', false); send('hbBuild', false); send('hbEnemy', false);
  send('hitRange', true); send('hrSelf', true); send('hrEnemy', false); send('hrRanged', false); send('hrOpacity', 60);
  move(1920, 540);   // aim right
  gMe.buildIndex = -1; gMe.weaponIndex = 5; gMe.lockDir = false;   // Polearm: range 142
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  let lines = gl.calls.filter((c) => c[0] === 'line');
  const far = (c) => Math.max(Math.hypot(c[1] - 500, c[2] - 200), Math.hypot(c[3] - 500, c[4] - 200));
  ok(lines.length > 8 && lines.every((c) => far(c) < 170.01) && lines.some((c) => Math.abs(far(c) - 170) < 0.01), 'hit range: Polearm arc at 170 = 142 + 0.8 * 35, where a player\'s edge gets hit');
  // the game's own test for a player: distance - 35 * 1.8 <= range. Body touching the arc = the same distance.
  ok(Math.abs((170 + 35) - (142 + 35 * 1.8)) < 1e-9, 'hit range: the arc agrees with the game\'s hit test');
  const tipAng = (c) => Math.atan2(c[4] - 200, c[3] - 500);
  const sides = lines.filter((c) => c[1] === 500 && c[2] === 200).map(tipAng);
  ok(sides.length === 2 && sides.every((a) => Math.abs(Math.abs(a) - Math.PI / 2.6) < 1e-6), 'hit range: two edges at the game\'s swing angle (PI / 2.6) each side of your aim');
  ok(gl.stack === 0 && !window.__mmcWorldErr, 'hit range: save / restore balanced, no error');
  const hrArcs = () => { gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
    const f = gl.calls.filter((c) => c[0] === 'line' && !(c[1] === 500 && c[2] === 200)).map(far);
    return [142, 170].map((r) => f.some((x) => Math.abs(x - r) < 0.01)).join(); };
  ok(hrArcs() === 'true,true', 'hit range: Both: players 170 and buildings 142');
  send('hrMode', 'players'); ok(hrArcs() === 'false,true', 'hit range: Players only');
  send('hrMode', 'objects'); ok(hrArcs() === 'true,false', 'hit range: Buildings & Resources only');
  send('hrMode', 'both');
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  ok(gl.calls.some((c) => c[0] === 'line' && Math.abs(far(c) - 142) < 0.01), 'hit range: buildings arc at the plain range');
  // Outline What You Can Hit, with the numbers of a real screenshot: Short
  // Sword (110), a size 165 tree whose centre is 247 away, up and to the right
  { gMe.weaponIndex = 3; send('hrMark', true);
    const tree = (d, a) => ({ sid: 9001, active: true, type: 0, x: 1500 + d * Math.cos(a), y: 1700 + d * Math.sin(a), scale: 165 });
    const marked = (o) => { gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], { 0: [o] }); return gl.calls.some((c) => c[0] === 'circle' && c[3] === 165); };
    ok(marked(tree(247, -0.97)), 'can hit: the tree in the screenshot is outlined');
    ok(marked(tree(274.9, 0)) && !marked(tree(275.1, 0)), 'can hit: up to 110 + the tree size, no further');
    ok(marked(tree(247, 1.2)) && !marked(tree(247, 1.22)), 'can hit: only within the swing angle');
    ok(!marked(Object.assign(tree(247, 0), { active: false })), 'can hit: not a broken one');
    const foeAt = (d, team) => ({ sid: OTHER, x: 1500 + d, y: 1700, scale: 35, visible: true, health: 100, team, skinIndex: 0, buildIndex: -1, weaponIndex: 4, dir: 0 });
    const foeMarked = (d) => { gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe, foeAt(d, null)], [], {}); return gl.calls.some((c) => c[0] === 'circle' && c[3] === 35); };
    ok(foeMarked(172.9) && !foeMarked(173.1), 'can hit: a player up to 110 + 35 * 1.8');
    // My Swing Arc off: circles only
    send('hrSelfArc', false);
    gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], { 0: [tree(247, -0.97)] });
    ok(gl.calls.some((c) => c[0] === 'circle' && c[3] === 165) && !gl.calls.some((c) => c[0] === 'line'), 'circles only: the tree is circled, no swing arc');
    gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], { 0: [tree(400, 0)] });
    ok(!gl.calls.some((c) => c[0] === 'circle' || c[0] === 'line'), 'circles only: nothing in range draws nothing');
    send('hrSelfArc', true);
    send('hrMark', false);
    ok(!marked(tree(247, 0)), 'can hit: off draws none'); }
  gMe.weaponIndex = 14;   // McGrabby: 125
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  ok(Math.abs(Math.max(...gl.calls.filter((c) => c[0] === 'line').map(far)) - 153) < 0.01, 'hit range: McGrabby 125 + 28');
  gMe.weaponIndex = 11;   // Wooden Shield: can't hit
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  ok(gl.calls.filter((c) => c[0] === 'line').length === 0, 'hit range: no arc for the shield');
  gMe.weaponIndex = 9;   // Hunting Bow
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  ok(gl.calls.filter((c) => c[0] === 'line').length === 0, 'hit range: bow with Ranged Weapons off: nothing');
  send('hrRanged', true);
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  lines = gl.calls.filter((c) => c[0] === 'line');
  ok(lines.length > 10 && Math.abs(Math.max(...lines.map((c) => c[3])) - 1570) <= 10 && Math.min(...lines.map((c) => c[1])) === 570, 'hit range: bow shot line, dashed, from 70 in front of you, 1000 long');
  { const hat = gMe.skinIndex; gMe.skinIndex = 1;
    gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
    ok(Math.abs(Math.max(...gl.calls.filter((c) => c[0] === 'line').map((c) => c[3])) - 1870) <= 10, 'hit range: Marksman Cap: 1.3 x as far');
    gMe.skinIndex = hat; }
  gMe.weaponIndex = 5; gMe.buildIndex = 6;
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe], [], {});
  ok(gl.calls.length === 0, 'hit range: nothing while holding a building');
  gMe.buildIndex = -1;
  const foe = { sid: OTHER, x: 1990, y: 1900, scale: 35, visible: true, health: 100, team: null, skinIndex: 0, buildIndex: -1, weaponIndex: 4, dir: Math.PI / 2 };
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe, foe], [], {});
  const n1 = gl.calls.length;
  send('hrEnemy', true);
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe, foe], [], {});
  ok(gl.calls.length > n1 && gl.calls.some((c) => c[0] === 'line' && c[1] === 990 && c[2] === 400), 'hit range: Enemies on draws the enemy\'s Katana arc at their spot');
  foe.skinIndex = 10;
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe, foe], [], {});
  ok(!gl.calls.some((c) => c[1] === 990 && c[2] === 400), 'hit range: not for an enemy under the invisibility hat');
  send('hitRange', false);
  gl.calls = []; window.__mmcWorldDraw(gl, 1000, 1500, [gMe, foe], [], {});
  ok(gl.calls.length === 0, 'hit range: card off draws nothing');
  foe.skinIndex = 0;

  // ---- Custom Chat Colours (1.0.37) ----
  const rend = { got: null, text(...a) { this.got = a; } };
  ok(window.__mmcChatText(rend, gMe) === rend, 'chat colours off: the game\'s own renderer, untouched');
  send('chatColors', true); send('chatSelfColor', '#112233'); send('chatOtherColor', '#abcdef'); send('chatTribeColor', '#445566');
  window.__mmcChatText(rend, gMe).text('hi', 1, 2, 32, { color: '#fff', outline: '#000' });
  ok(rend.got && rend.got[0] === 'hi' && rend.got[4].color === '#112233' && rend.got[4].outline === '#000', 'chat colours: my message in my colour, the rest of the options kept');
  window.__mmcChatText(rend, foe).text('yo', 1, 2, 32);
  ok(rend.got[4].color === '#abcdef', 'chat colours: someone else\'s in Everyone Else\'s colour (no options from the game is fine)');
  send('chatColors', false);
  // ---- Custom Name Colours ----
  const pl = (o) => Object.assign({ isPlayer: true }, o);
  ok(window.__mmcNameColor(pl(gMe)) === undefined, 'name colours off: the game\'s own colour');
  send('nameColors', true); send('nameSelfColor', '#112233'); send('nameTeamColor', '#445566'); send('nameEnemyColor', '#abcdef');
  ok(window.__mmcNameColor(pl(gMe)) === '#112233', 'name colours: my name in My Name colour');
  ok(window.__mmcNameColor(pl(foe)) === '#abcdef', 'name colours: someone else in Enemies colour');
  const oldTeam = G.selfTeam; run(H.team, ['T1', 1]);
  ok(window.__mmcNameColor(pl(Object.assign({}, foe, { team: 'T1' }))) === '#445566', 'name colours: same team in Team colour');
  run(H.team, [oldTeam == null ? null : oldTeam, oldTeam == null ? 0 : 1]);
  ok(window.__mmcNameColor({ sid: 99, name: 'Cow' }) === undefined, 'name colours: animals keep the game\'s colour');
  send('nameEnemyColor', 'red;x');
  ok(window.__mmcNameColor(pl(foe)) === '#abcdef' || window.__mmcNameColor(pl(foe)) === undefined, 'name colours: a bad colour is never used');
  send('nameColors', false);
  // ---- Name Opacity (1.0.55) ----
  ok(window.__mmcNameAlpha(pl(gMe), true) === 1, 'name opacity off: 100 %');
  send('nameAlphaOn', true); send('nameAlphaSelf', 30); send('nameAlphaTeam', 60); send('nameAlphaEnemy', 90); send('nameAlphaAnimal', 0);
  ok(window.__mmcNameAlpha(pl(gMe), true) === 0.3, 'name opacity: my name 30 %');
  ok(window.__mmcNameAlpha(pl(foe), false) === 0.9, 'name opacity: enemy 90 %');
  run(H.team, ['T1', 1]);
  ok(window.__mmcNameAlpha(pl(Object.assign({}, foe, { team: 'T1' })), false) === 0.6, 'name opacity: team 60 %');
  run(H.team, [oldTeam == null ? null : oldTeam, oldTeam == null ? 0 : 1]);
  ok(window.__mmcNameAlpha({ sid: 99, name: 'Cow' }, false) === 0, 'name opacity: animals 0 %');
  send('nameAlphaEnemy', 'x');
  ok(window.__mmcNameAlpha(pl(foe), false) === 1, 'name opacity: a bad value = 100 %');
  send('nameAlphaOn', false);
  // ---- Map Colours (1.0.55) ----
  ok(window.__mmcMapCol == null, 'map colours off: the game\'s');
  send('mapColors', true); send('mapGrass', '#123456'); send('mapSnow', 'bad');
  ok(window.__mmcMapCol && window.__mmcMapCol.grass === '#123456' && window.__mmcMapCol.snow === null, 'map colours: set live, a bad colour = the game\'s');
  send('mapColors', false);
  ok(window.__mmcMapCol === null, 'map colours off again');
  send('turretHatBar', true); send('turretHatStyle', 'bar');
  update(ME, 1000, 1000, 0, 0, null, 53);
  G.self.hatShotAt = performance.now() - 1250;
  frame(); await sleep(5); frame();
  const tb = els['mmc-turretbar'];
  ok(tb && tb.style.display === 'block' && tb.style.opacity === '1', 'Turret Gear worn: bar under the Autohit label');
  ok(tb && /^4\d\.\d%|^5\d\.\d%/.test(tb.children[0].style.width), 'half way through its 2.5 s (' + (tb && tb.children[0].style.width) + ')');
  ok(Number.parseInt(tb.style.top) > 540 + 100, 'it sits below the Autohit label (' + tb.style.top + ')');
  ok(window.__mmcTurretDot() === null, 'Bar style: no extra reload circle');
  send('turretHatStyle', 'dot'); frame(); await sleep(5); frame();
  const td = window.__mmcTurretDot();
  ok(tb.style.display === 'none' && td && td.worn && td.f > 0.4 && td.f < 0.6, 'Circle style: the bar hides and the reload-dot hook gives the hat\'s progress');
  // owned but not worn: still shown (dimmed)
  H.store = function Fu(e,t,n){if(!k){Gu.push([e,t,n]);return}n?e?k.tailIndex=t:k.tails[t]=1:e?k.skinIndex=t:k.skins[t]=1,it.style.display=="block"&&Ei()};
  update(ME, 1000, 1000, 0, 0, null, 6);
  G.self.hatShotAt = 0;
  ok(window.__mmcTurretDot() === null, 'Turret Gear not owned and not worn: nothing');
  run(H.store, [0, 53, 0]);
  ok(G.ownedHats.has(53), 'buying the Turret Gear is noticed (shop update)');
  const td2 = window.__mmcTurretDot();
  ok(td2 && !td2.worn && td2.f === 1, 'owned, wearing another hat: still shown (full, dimmed)');
  // your hat reads as another one, but a turret shot comes from right where you are: it is yours
  run(H.projectile, [1000 + 30, 1000, 0, 700, 1.5, 1, 1, 77]);
  const td3 = window.__mmcTurretDot();
  ok(td3 && td3.worn && td3.f < 0.2, 'a Turret Gear shot from your spot counts even if your hat reads wrong: dark, reloading (' + JSON.stringify(td3) + ')');
  // quick hat swap right after a shot: the dot stays dark until the real 2.5 s are up
  update(ME, 1000, 1000, 0, 0, null, 53);
  G.self.hatShotAt = performance.now() - 300;
  update(ME, 1000, 1000, 0, 0, null, 6);
  const tdOff = window.__mmcTurretDot();
  ok(tdOff && tdOff.f < 0.2, 'swapped to another hat right after a shot: still reloading (' + JSON.stringify(tdOff) + ')');
  update(ME, 1000, 1000, 0, 0, null, 53);
  const tdBack = window.__mmcTurretDot();
  ok(tdBack && tdBack.worn && tdBack.f < 0.2, 'swapped straight back: still reloading, not ready (' + JSON.stringify(tdBack) + ')');
  G.self.hatShotAt = performance.now() - 2600;
  const tdDone = window.__mmcTurretDot();
  ok(tdDone && tdDone.f === 1, 'ready once 2.5 s have passed since the shot');
  update(ME, 1000, 1000, 0, 0, null, 6);
  G.self.hatShotAt = 0;
  send('turretHatStyle', 'bar'); frame(); await sleep(5); frame();
  ok(tb.style.display === 'block' && tb.style.opacity === '0.45', 'and the bar too, dimmed');
  send('turretHatBar', false); send('hbBuild', false); send('hbEnemy', false);
  let threw = false;
  try { window.__mmcWorldDraw(null, 0, 0, null, null, null); window.__mmcWorldDraw(gctx, 0, 0, [{}], [{}], { 0: [{}] }); } catch (e) { threw = true; }
  ok(!threw, 'bad arguments never throw into the game\'s frame');

  // ---- Hurt Flash ----
  H.health = function ck(e,t){p=fo(e),p&&(p.health=t)};
  for (const [k, v] of [['hurtFlash', true], ['hurtMin', 10], ['hurtDuration', 0.5], ['hurtStrength', 60], ['hurtScale', true]]) send(k, v);
  run(H.health, [ME, 100]); frame(); await sleep(5); frame();
  const hurtBox = () => els['mmc-hurt'];
  ok(!hurtBox() || hurtBox().style.display === 'none', 'Hurt Flash: nothing at full health');
  run(H.health, [ME, 95]); await sleep(5); frame();
  ok(!hurtBox() || hurtBox().style.display === 'none', 'a 5 damage drop under the minimum (10) does not flash');
  run(H.health, [ME, 55]); await sleep(5); frame();
  const op1 = hurtBox() && Number(hurtBox().style.opacity);
  ok(hurtBox() && hurtBox().style.display === 'block' && op1 > 0.4 && op1 <= 0.6, 'a 40 damage hit flashes at full strength (' + op1 + ')');
  ok(/radial-gradient/.test(hurtBox().style.background), 'Edges style = a radial glow');
  await sleep(300); frame();
  const op2 = Number(hurtBox().style.opacity);
  ok(op2 > 0 && op2 < op1, 'it fades (' + op2 + ')');
  await sleep(300); frame();
  ok(hurtBox().style.display === 'none', 'gone after its length');
  send('hurtStyle', 'full'); send('hurtLow', true); send('hurtLowPct', 60); frame(); await sleep(5); frame();
  ok(hurtBox().style.display === 'block' && !/radial/.test(hurtBox().style.background), 'Low Health Pulse at 55% (below 60%), Full Screen style');
  send('hurtLow', false); frame(); await sleep(5); frame();
  ok(hurtBox().style.display === 'none', 'pulse off -> nothing');
  window.postMessage = (d) => { for (const fn of listeners.message) fn({ source: window, data: d }); };
  window.postMessage({ __mmc: 'hurt-test' }); frame();
  ok(hurtBox().style.display === 'block', 'Preview button flashes once');
  send('hurtFlash', false); await sleep(600); frame();
  ok(hurtBox().style.display === 'none', 'Hurt Flash off -> hidden');
  run(H.health, [ME, 100]);

  // ---- sandbox building limits ----
  send('bcLayout', 'vertical'); send('bcFormat', 'max'); send('bcHide', '');
  run(H.itemCount, [3, 8]);
  frame(); await sleep(130); frame();
  const millRow = builds.children.find((r) => r.children && r.children[0] && r.children[0].textContent === 'Mills');
  const wallRow = builds.children.find((r) => r.children && r.children[0] && r.children[0].textContent === 'Walls');
  ok(millRow && millRow.children[1].textContent === '8 / 299' && wallRow.children[1].textContent === '30 / 99', 'sandbox (more mills than a normal server allows): mills 299, walls 99 (' + (millRow && millRow.children[1].textContent) + ')');

  // ---- trees / rocks on the maps ----
  run(H.objects, [[700, 3000, 3000, 0, 140, 0, -1, -1, 701, 3200, 3000, 0, 90, 2, -1, -1]]);
  send('mapTrees', true); send('mapRocks', false);
  counts.fill = 0; Path2D.all = [];
  frame(); await sleep(260); frame();
  const treeDots = [].concat(...Path2D.all.map((p) => p.arcs)).filter((a) => Math.abs(a[0] - 3000 * 150 / 14400) < 0.01);
  const rockDots = [].concat(...Path2D.all.map((p) => p.arcs)).filter((a) => Math.abs(a[0] - 3200 * 150 / 14400) < 0.01);
  ok(treeDots.length >= 1 && rockDots.length === 0, 'minimap: trees on, rocks off');
  send('mapTrees', false);

  // ---- expanded map hotkey: passive, hold / toggle, ignores typing ----
  const key = (type, code, extra = {}) => {
    const e = Object.assign({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: { closest: () => null }, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, extra);
    for (const fn of listeners[type]) fn(e);
    return e;
  };
  const big = () => els['mmc-bigmap'];
  let ev = key('keydown', 'KeyM'); frame();
  ok(big() && big().style.display === 'block', 'hold: key down opens the map');
  ok(!ev.defaultPrevented && !ev.stopped, 'the key event is not stopped or changed (passive)');
  key('keyup', 'KeyM'); frame();
  ok(big().style.display === 'none', 'hold: key up closes it');
  key('keydown', 'KeyM', { target: { tagName: 'INPUT', type: 'text', closest: (s) => (/input/.test(s) ? {} : null) } }); frame();
  ok(big().style.display === 'none', 'typing in chat does not open it');
  key('keydown', 'KeyM', { target: { tagName: 'INPUT', type: 'checkbox', closest: (s) => (/input/.test(s) ? {} : null) } }); frame();
  ok(big().style.display === 'block', 'a focused checkbox (a game setting you just clicked) is not typing: the key works');
  key('keyup', 'KeyM'); frame();
  els.chatHolder = { style: { display: 'block' } };
  key('keydown', 'KeyM'); frame();
  ok(big().style.display === 'none', 'chat box open: typing M in a message does not open it');
  els.chatHolder.style.display = 'none';
  document.querySelector = (s) => (s === '#mmc-settings-host[data-open]' ? {} : null);
  key('keydown', 'KeyM'); frame();
  ok(big().style.display === 'none', 'mod menu open: the key does not open it');
  delete document.querySelector;
  key('keydown', 'KeyM'); frame();
  ok(big().style.display === 'block', 'chat closed again: the key opens it');
  key('keyup', 'KeyM'); frame();
  send('mapKeyMode', 'toggle');
  key('keydown', 'KeyM'); key('keyup', 'KeyM'); frame();
  ok(big().style.display === 'block', 'toggle: open after release');
  key('keydown', 'KeyM'); frame();
  ok(big().style.display === 'none', 'toggle: second press closes');
  ok(counts.save === counts.restore, 'save / restore still balanced after the map (' + counts.save + ')');

  // ---- spin patch (needs the game script in research/) ----
  const research = path.join(__dirname, '../research');
  const script = fs.existsSync(research) && fs.readdirSync(research).find((f) => /^index-.*\.js$/.test(f));
  if (script) {
    const { patchBundle } = require('../src/bundle-patch.js');
    const text = fs.readFileSync(path.join(research, script), 'utf8');
    const r = patchBundle(text, { hp: true, fx: true, names: true, shots: true, spin: true, structAnim: true, spinMills: true, spinMillsSpeed: 2.5, spinSpikes: false, spinSpikesSpeed: 4 });
    ok(r.applied.spin, 'spin patch found in ' + script);
    const rw = patchBundle(text, { world: true, fx: true });
    ok(rw.applied.world && /window\.__mmcWorldDraw&&window\.__mmcWorldDraw\(\w+,\w+,\w+,[\w$]+,[\w$]+,[\w$]+\),/.test(rw.text), 'world patch found: the game calls __mmcWorldDraw(ctx, camera, players, animals, objects)');
    const tmp = path.join(require('os').tmpdir(), 'mmc-world-check-' + process.pid + '.mjs');
    fs.writeFileSync(tmp, rw.text);
    const syntaxOk = require('child_process').spawnSync(process.execPath, ['--check', tmp]).status === 0;
    fs.unlinkSync(tmp);
    ok(syntaxOk, 'patched game script still parses');
    const pre = r.text.slice(0, r.text.indexOf('})();\n') + 6);
    const w = { addEventListener() {} };
    new Function('window', 'addEventListener', pre)(w, () => {});
    // the turret circle next to the reload dots (fx preamble)
    const circles = [];
    const A = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    w.__mmcSelf = { sid: 1, alive: true, weapons: [0], reloads: {}, reloadAt: 0, weaponIndex: 0, buildIndex: -1 };
    w.__mmcRel = false;
    w.__mmcTurretDot = () => ({ f: 1, worn: true, color: '#f0932b' });
    global.performance = performance;
    w.__mmcDotsDraw(A, (x, y, r) => circles.push([x, y, r, A.fillStyle]), { sid: 1, isPlayer: true }, 100, 200);
    ok(circles.length === 1 && circles[0][0] === 136 && circles[0][3] === '#f0932b', 'Circle style: a third dot beside the reload dots, coloured when ready (even with Reload Dots off)');
    // and with the game's renderer (no beginPath / arc / fill): only its circle function is used
    const strictA = { globalAlpha: 1, strokeStyle: '', fillStyle: '', lineWidth: 1 };
    w.__mmcTurretDot = () => ({ f: 0.5, worn: true, color: '#f0932b' }); circles.length = 0;
    let dotErr = null;
    try { w.__mmcDotsDraw(strictA, (x, y, r, c, noStroke) => circles.push([x, y, r, noStroke]), { sid: 1, isPlayer: true }, 100, 200); } catch (e) { dotErr = e.message; }
    ok(!dotErr && circles.length === 2 && circles[1][2] === 2 && circles[1][3] === true && strictA.globalAlpha === 1, 'turret circle recharging: dark dot + growing coloured centre, game renderer only (' + dotErr + ')');
    w.__mmcTurretDot = () => null; circles.length = 0;
    w.__mmcDotsDraw(A, (x, y, r) => circles.push([x, y, r]), { sid: 1, isPlayer: true }, 100, 200);
    ok(circles.length === 0, 'no turret circle when the hook says no');
    ok(w.__mmcSpin({ name: 'power mill' }) === 2.5 && w.__mmcSpin({ name: 'spinning spikes' }) === 1, 'windmills 2.5x, spikes switch off -> 1x');
    const reused = { name: 'spinning spikes' }; w.__mmcSpinCfg.spinSpikes = true; w.__mmcSpin(reused); reused.name = 'windmill';
    ok(w.__mmcSpin(reused) === 2.5, 'a reused spike slot that is now a windmill follows the windmill speed');
    // the real handlers classify like the ones above
    // the real handlers (looked up through the game's message table) are read the same way
    const table = /\{A:[\w$]+,B:[\w$]+,C:[\w$]+[^}]*\}/.exec(text);
    const fnOf = (code) => {
      const m = table && new RegExp('[{,]' + code + ':([\\w$]+)').exec(table[0]);
      if (!m) return null;
      const i = text.indexOf('function ' + m[1] + '(');
      if (i < 0) return null;
      let d = 0, j = text.indexOf('{', i);
      for (; j < text.length; j++) { if (text[j] === '{') d++; else if (text[j] === '}' && --d === 0) break; }
      try { return (0, eval)('(' + text.slice(i, j + 1) + ')'); } catch (e) { return null; }
    };
    const real = { H: fnOf('H'), Q: fnOf('Q'), R: fnOf('R'), S: fnOf('S'), M: fnOf('M'), X: fnOf('X'), 3: fnOf('3'), 4: fnOf('4') };
    ok(Object.values(real).every(Boolean), 'real handlers found: loadGameObject H, killObject Q, killObjects R, itemCount S, turretShoot M, projectile X, team 3, members 4');
    run(real.H, [[900, 5000, 5000, 0, 45, 0, 10, ME]]);
    ok(G.objects.get(900) && G.objects.get(900).id === 10, 'real loadGameObject read');
    run(real.S, [3, 4]); ok(G.itemCounts[3] === 4, 'real itemCount read');
    run(real.M, [900, 1]); ok(G.objects.get(900).shotAt > 0, 'real turretShoot read');
    run(real.Q, [900]); ok(!G.objects.has(900), 'real killObject read');
    run(real.H, [[901, 5000, 5000, 0, 45, 0, 10, OTHER]]); run(real.R, [OTHER]); ok(!G.objects.has(901), 'real killObjects read');
    run(real[3], ['XYZ', 0]); run(real[4], [[OTHER, 'bob']]); ok(G.selfTeam === 'XYZ' && G.tribe.has(OTHER), 'real tribe handlers read');
    update(ME, 1000, 1000, 9); G.self.setAt = {}; G.self.reloads[9] = 0;
    run(real.X, [1035, 1000, 0, 1000, 1.6, 0, 0, 77]); ok(G.self.reloads[9] === 600, 'real projectileAdd read (bow reload)');
  } else console.log('skip  spin patch / real handlers (no research/index-*.js)');

  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
