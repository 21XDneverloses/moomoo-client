// Whose reload starts when a bow / crossbow / musket shot arrives (gamedata.js
// onProjectile). The server starts a shot two body sizes in front of the shooter,
// so in an insta it starts right on top of the enemy. Run: node test/shot-owner-test.js
'use strict';
const ctx = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 8 }) : () => {}), set: () => true });
const mkcanvas = () => ({ style: {}, getContext: () => ctx, remove() {}, isConnected: true, appendChild() {} });
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkcanvas, body: { appendChild() {}, classList: { contains: () => true } }, getElementById: () => null, addEventListener() {}, fonts: null, readyState: 'complete' };
global.localStorage = { getItem: () => null };
global.addEventListener = () => {}; window.setInterval = () => 0;
let now = 1000;
Object.defineProperty(global, 'performance', { value: { now: () => now }, configurable: true });
require('../src/gamedata.js')({ hpMode: 'none', reloadDots: true, damageNumbers: false });
const G = window[Symbol.for('mmc.gameData')];
const run = (fn, args) => fn.apply(undefined, args);
const config = function (a) { try { a.setKinds(1); } catch (e) { /* stand-in */ } };
const spawn = function (a, b) { try { const x = {}; x.setData(a); x.spawn(b); } catch (e) { /* stand-in */ } };
const move = function (a, b) { try { const e = {}; e.weaponIndex = 1; e.x2 = 2; } catch (e) { /* stand-in */ } };
const attack = function (a, b, c) { try { a.startAnim(b, c); } catch (e) { /* stand-in */ } };
const shot = function (a, b, c, d, e, f, g) { try { a.addProjectile(b); } catch (x) { /* stand-in */ } };
const values = function (a, b) { const o = {}; o[a] = b; };

let bad = 0;
const ok = (v, name) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) bad++; };
const KATANA = 4, POLEARM = 5, MUSKET = 15, TICK = 111;
const look = (sid, weapon) => [sid, -1, weapon, 0, null, 0, 0, 0, 0, 0];
// me: [x, y], enemy: [x, y]; both as the server has them now
function tick(me, enemy, mine, theirs) { now += TICK; run(move, [[5, me[0], me[1], 0, 6, enemy[0], enemy[1], 0], [...look(5, mine), ...look(6, theirs)], []]); }
function fire(x, y, dir, type) { run(shot, [x + 70 * Math.cos(dir), y + 70 * Math.sin(dir), dir, 1400, 3.6, type, 0]); }
function start(enemyWeapons) {
  now += 5000;
  run(config, [{ animals: [] }]);
  run(spawn, [[1, 5, 'me', 0, 0, 0, 100, 100, 35, 0], true]);
  run(spawn, [[2, 6, 'enemy', 0, 0, 0, 100, 100, 35, 0], false]);
  run(values, ['weapons', [KATANA, MUSKET]]);
  const e = G.players.get(6);
  e.weapons = enemyWeapons;
  return e;
}
const left = (p, w) => G.reloadLeft(p, w, now);

for (const [name, theirs] of [['enemy with an unknown second weapon', [POLEARM]], ['enemy who owns a musket too', [POLEARM, MUSKET]], ['enemy with a bow', [POLEARM, 9]]]) {
  for (const speed of [0, 40, 70]) {
    for (const [gap, dir] of [[75, 0], [110, 2], [140, 4]]) {
      const e = start(theirs), at = (k) => [1000 + Math.cos(dir) * speed * k, 1000 + Math.sin(dir) * speed * k];
      const foe = (k) => { const p = at(Math.max(k, 3)); return [p[0] + Math.cos(dir) * gap, p[1] + Math.sin(dir) * gap]; };
      tick(at(0), foe(0), KATANA, POLEARM); tick(at(1), foe(1), KATANA, POLEARM); tick(at(2), foe(2), KATANA, POLEARM);
      run(attack, [5, true, KATANA]);
      // swapped and shot inside one server turn: the shot comes before the update that shows the musket
      now += TICK; fire(...at(3), dir, 5);
      const mine = left(G.self, MUSKET), his = left(e, MUSKET);
      ok(mine > 1400 && his === 0, `insta, ${name}, moving ${speed} a turn, ${gap} apart: my musket reloads (${Math.round(mine)} / enemy ${Math.round(his)})`);
      tick(at(3), foe(3), MUSKET, POLEARM); now += 400;
      ok(left(G.self, MUSKET) < mine && G.reloadFrac(G.self, MUSKET, now) > 0, 'and the bar fills while it is in hand');
    }
  }
}
{ // the enemy's own shot stays the enemy's
  const e = start([POLEARM, MUSKET]);
  for (let i = 0; i < 3; i++) tick([1000, 1000], [1110, 1000], KATANA, i < 2 ? POLEARM : MUSKET);
  fire(1110, 1000, Math.PI, 5);
  ok(left(e, MUSKET) > 1400 && left(G.self, MUSKET) === 0, "an enemy's shot at me starts the enemy's reload, not mine");
}
{ // both own one, mine is still reloading: the next shot is the enemy's
  const e = start([POLEARM, MUSKET]);
  for (let i = 0; i < 3; i++) tick([1000, 1000], [1110, 1000], MUSKET, POLEARM);
  fire(1000, 1000, 0, 5);
  now += TICK; fire(1110, 1000, Math.PI, 5);
  ok(left(e, MUSKET) > 1400 && left(G.self, MUSKET) < 1500, 'shooting back at once: each reload belongs to its shooter');
}
// very fast: shot and swap back before any update shows the musket in hand
for (const order of ['shot first', 'update first']) for (const kick of [0, 60]) {
  const e = start([POLEARM]);
  for (let i = 0; i < 3; i++) tick([1000, 1000], [1110, 1000], KATANA, POLEARM);
  now += TICK;
  const back = () => run(move, [[5, 1000 - kick, 1000, 0], [...look(5, KATANA), ...look(6, POLEARM)], []]);
  if (order === 'update first') back();
  fire(1000, 1000, 0, 5); run(attack, [5, true, KATANA]);
  if (order === 'shot first') back();
  ok(left(G.self, MUSKET) > 1400 && left(e, MUSKET) === 0, `very fast insta (${order}, pushed ${kick}): the bar starts`);
  tick([1000, 1000], [1110, 1000], KATANA, POLEARM);
  const a = left(G.self, MUSKET); for (let i = 0; i < 5; i++) tick([1000, 1000], [1110, 1000], KATANA, POLEARM);
  ok(left(G.self, MUSKET) === a && a > 1200, `and it waits at ${Math.round(a)} ms left while the katana is in hand`);
  tick([1000, 1000], [1110, 1000], MUSKET, POLEARM); now += 300;
  ok(Math.abs(left(G.self, MUSKET) - (a - 300)) < 1, 'and goes on once the musket is back in hand');
}
// the first insta of a life: the musket was never in hand in an update yet
const loadout = function (e, t) { const k = {}; e && (t ? k.weapons = e : k.items = e); };
for (const [name, told, had] of [['the game said so', true, null], ['the game did not say', false, null], ['it replaced a crossbow', true, 12]]) {
  const e = start([POLEARM]);
  G.self.weapons = []; G.self.armed = false;
  if (had) run(loadout, [[KATANA, had], true]);
  if (told) { run(loadout, [[KATANA, MUSKET], true]); run(loadout, [[1, 4, 6], undefined]); ok(G.self.weapons[0] === KATANA && G.self.weapons[1] === MUSKET, 'the new musket is known at once'); }
  for (let i = 0; i < 3; i++) tick([1000, 1000], [1110, 1000], KATANA, POLEARM);
  run(attack, [5, true, KATANA]); now += TICK; fire(1000, 1000, 0, 5);
  ok(left(G.self, MUSKET) > 1400 && left(e, MUSKET) === 0, `first very fast insta (${name}): the bar starts`);
}
{ // I own a hammer: a musket shot next to me can't be mine
  const e = start([POLEARM]);
  run(loadout, [[KATANA, 10], true]);
  for (let i = 0; i < 3; i++) tick([1000, 1000], [1060, 1000], KATANA, POLEARM);
  fire(1060, 1000, 0, 5);
  ok(G.self.weapons[1] === 10 && left(G.self, MUSKET) === 0 && left(e, MUSKET) > 1400, "a shot of a weapon I don't own is not mine");
}
console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
