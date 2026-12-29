// Match Replay's automatic markers (src/replay/moments.js), on made-up recordings.
//   node test/replay-moments-test.js
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '../src/replay/engine.js')), M = require(path.join(__dirname, '../src/replay/moments.js')), { OP } = E;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
// A recording written by hand, the way record.js writes one.
function tape() {
  const strings = [], d = [], str = (s) => { let i = strings.indexOf(s); if (i < 0) i = strings.push(s) - 1; return i; };
  const T = {
    put: (op, t, ...v) => { d.push(op, t, ...v); return T; },
    player: (t, sid, name, x, y, how = 2, hp = 100) => T.put(OP.PLAYER, t, sid, str(name), x, y, 0, hp, 100, 35, 0, how),
    look: (t, sid, o = {}) => T.put(OP.LOOK, t, sid, o.build == null ? -1 : o.build, o.weapon || 0, o.tier || 0, o.team ? str(o.team) : -1, 0, o.hat || 0, 0, 0, 0),
    move: (t, ...list) => T.put(OP.MOVES, t, list.length, ...list.flatMap(([sid, x, y, dir]) => [sid, x, y, (dir || 0) * 100])),
    hp: (t, sid, v) => T.put(OP.HP, t, sid, v), swing: (t, sid, weapon, hit = 1) => T.put(OP.ATTACK, t, sid, hit, weapon), num: (t, x, y, v) => T.put(OP.TEXT, t, x, y, v),
    kills: (t, n) => T.put(OP.KILLS, t, n), death: (t) => T.put(OP.DEATH, t), broke: (t, sid) => T.put(OP.OBJDEL, t, sid), clear: (t, sid) => T.put(OP.OBJOWNER, t, sid), gone: (t, sid) => T.put(OP.GONE, t, 1, sid),
    build: (t, sid, id, owner, x, y, scale = 50) => T.put(OP.OBJ, t, 1, sid, x, y, 0, scale, -1, id, owner),
    kind: (id, name, boss) => T.put(OP.KIND, 0, id, str(name), str(name), 90, 1800, 1, boss ? 1 : 0),
    animal: (t, sid, type, x, y, hp) => T.put(OP.ANIMALS, t, 1, sid, type, x, y, 0, hp, 0), agone: (t, sid) => T.put(OP.AGONE, t, 1, sid),
    raw: () => ({ strings, data: new Float32Array(d) }),
    find: () => { const R = E.build([T.raw()]); return M.about(M.find(R), R.me); },
  };
  return T;
}
const start = (o) => tape().player(0, 5, 'me', 1000, 1000, 1).look(0, 5, o);
const of = (list, type) => list.filter((m) => m.type === type);
const text = (list, type) => of(list, type).map((m) => m.text).join(' | ');
const end = 60000;

// ---- nothing, and broken ----
ok(M.find(E.build([])).length === 0, 'an empty replay: no markers, no error');
ok(start().move(end, [5, 1001, 1000]).find().length === 0, 'a quiet life has none');
ok(M.TYPES.length === 10 && new Set(M.TYPES.map((x) => x.color)).size === 10, 'ten kinds, each with its own colour');

// ---- kills and multi-kills ----
{ const T = start().player(0, 7, 'bob', 1080, 1000).look(0, 7).player(0, 8, 'zoe', 1080, 1040).look(0, 8);
  T.num(5000, 1080, 1000, 40).hp(5000, 7, 0).kills(5010, 1).num(9000, 1080, 1040, 40).hp(9000, 8, 0).kills(9010, 2).kills(30000, 3).move(end, [5, 1001, 1000]);
  const m = T.find(); ok(text(m, 'kill') === 'Killed bob | Killed zoe | Kill', 'kills: ' + text(m, 'kill')); ok(text(m, 'multi') === 'Double kill in 4 s' && of(m, 'multi')[0].t === 5010, 'two within 8 s are a double kill, the third is too late: ' + text(m, 'multi')); }
{ const m = start().kills(5000, 1).kills(6000, 3).kills(12000, 4).move(end, [5, 1, 1]).find(); ok(text(m, 'multi') === '4 kills in 7 s', 'two kills in one update both count: ' + text(m, 'multi')); }
{ const m = start().kills(3000, 7).kills(20000, 8).move(end, [5, 1, 1]).find(); ok(!of(m, 'multi').length, 'a count that was already there when the recording began is not a multi-kill'); }

// ---- deaths, close escapes ----
{ const T = start().player(0, 7, 'bob', 1080, 1000).look(0, 7, { weapon: 4 }).move(100, [7, 1080, 1000, Math.PI]);
  T.swing(5000, 7, 4).hp(5000, 5, 60).swing(5300, 7, 4).hp(5300, 5, 20).swing(5600, 7, 4).hp(5600, 5, -20).death(5600).move(6000, [7, 1081, 1000]);
  const m = T.find(); ok(text(m, 'death') === 'Killed by bob', 'a death says who it was: ' + text(m, 'death')); ok(!of(m, 'escape').length, 'low health right before you die is no escape'); }
ok(text(start().hp(5000, 5, 20).hp(5100, 5, -5).death(5105).move(8000, [5, 1, 1]).find(), 'death') === 'Died', 'and nothing it can\'t know');
{ const m = start().hp(5000, 5, 60).hp(5200, 5, 12).hp(5600, 5, 32).hp(6500, 5, 90).hp(8000, 5, 9).hp(9000, 5, 100).move(end, [5, 1, 1]).find();
  ok(text(m, 'escape') === 'Got away with 9 HP' && of(m, 'escape')[0].t === 5200 && !('low' in of(m, 'escape')[0]), 'a close escape, one marker for the whole of it: ' + text(m, 'escape')); }
ok(!of(start().hp(5000, 5, 12).hp(5500, 5, 90).hp(9000, 5, 0).death(9000).move(13000, [5, 1, 1]).find(), 'escape').length, 'healed but dead 4 s later: no escape');
ok(!of(start().hp(5000, 5, 12).move(end, [5, 1, 1]).find(), 'escape').length, 'never healed: no escape');

// ---- big hits ----
{ const T = start({ weapon: 4 }).player(0, 7, 'bob', 1080, 1000).look(0, 7, { weapon: 5 }).kind(1, 'Bull').animal(100, 50, 1, 1000, 1200, 1800).move(100, [7, 1080, 1000, Math.PI]);
  T.num(5000, 1080, 1000, 45).num(5120, 1080, 1000, 50).num(9000, 1000, 1200, 90).num(12000, 1080, 1000, 40).num(12600, 1080, 1000, 40).num(20000, 1080, 1000, -90);
  T.swing(30000, 7, 5).hp(30000, 5, 22).hp(30500, 5, 100).move(end, [5, 1001, 1000]);
  const m = T.find(); ok(text(m, 'hit') === 'Hit bob for 95 | Took 78 from bob', 'big hits, given and taken; not animals, healing or two separate hits: ' + text(m, 'hit')); }

// ---- big fights ----
{ const fight = (n, me) => { const T = start({ weapon: 4 }); for (let k = 0; k < n; k++) T.player(0, 20 + k, 'p' + k, 1090, 960 + k * 30).look(0, 20 + k, { weapon: 4 }).move(50 + k, [20 + k, 1090, 960 + k * 30, Math.PI]);
    for (let i = 0; i < 12; i++) { const t = 5000 + i * 900; T.swing(t, me ? 5 : 20, 4).hp(t, 20 + (i % (n - 1 || 1)) + (me ? 0 : 1), 60).hp(t + 400, 20 + (i % (n - 1 || 1)) + (me ? 0 : 1), 100); }
    return T.move(end, [5, 1001, 1000]).find(); };
  ok(/^Fight between 3 players, 10 s$/.test(text(fight(3, true), 'fight')), 'a fight with two others: ' + text(fight(3, true), 'fight'));
  ok(!of(fight(4, false), 'fight').length, 'others fighting next to you, without you: not yours');
  ok(!of(start().player(0, 7, 'bob', 1080, 1000).look(0, 7).swing(5000, 5, 0).hp(5000, 7, 75).move(end, [5, 1001, 1000]).find(), 'fight').length, 'one hit is no fight'); }

// ---- bosses ----
{ const T = start().kind(1, 'Bull').kind(6, 'MOOSTAFA', true); T.animal(2000, 50, 1, 1200, 1000, 1800).animal(4000, 60, 6, 1300, 1000, 18000).agone(9000, 60).animal(12000, 60, 6, 1300, 1000, 60).num(15000, 1300, 1000, 70).agone(15010, 60).move(end, [5, 1001, 1000]);
  const m = T.find(); ok(text(m, 'boss') === 'MOOSTAFA appears | MOOSTAFA is killed' && of(m, 'boss')[1].t === 15010, 'a boss: when it comes (once) and when it falls, not every bull: ' + text(m, 'boss')); }
ok(text(start().kind(6, 'MOOSTAFA', true).animal(4000, 60, 6, 1300, 1000, 9000).agone(9000, 60).move(end, [5, 1001, 1000]).find(), 'boss') === 'MOOSTAFA appears', 'one that only walks away wasn\'t killed');

// ---- traps ----
{ const T = start({ team: 'AB' }).player(0, 7, 'bob', 1400, 1000).look(0, 7).player(0, 9, 'pal', 1500, 1000).look(0, 9, { team: 'AB' });
  T.build(1000, 300, 15, 7, 1100, 1000).build(1000, 301, 15, 5, 1300, 1000).build(1000, 302, 15, 9, 1000, 1100);
  T.move(3000, [5, 1090, 1000]).move(3111, [5, 1090, 1000, 1]).move(3222, [5, 1090, 1000, 2]).move(5000, [5, 1150, 1000]);                 // caught in bob's, turning
  T.move(6000, [5, 1000, 1100]).move(9000, [5, 1100, 1100]);                                                                                    // standing on pal's: harmless
  T.move(10000, [7, 1300, 1000]).move(10111, [7, 1310, 1000]).broke(12000, 301).move(12100, [7, 1200, 1000]).move(end, [5, 1101, 1100]);
  T.move(end + 1, [7, 1199, 1000]);
  const m = T.find(); ok(text(m, 'trap') === "Caught in bob's trap | Trapped bob", 'traps: yours and theirs, not a clan mate\'s: ' + text(m, 'trap')); ok(of(m, 'trap')[0].t === 3000, 'at the moment it closes'); }
ok(!of(start().player(0, 7, 'bob', 3000, 3000).look(0, 7).build(1000, 300, 15, 7, 1100, 1000).move(3000, [5, 1090, 1000]).move(3111, [5, 1130, 1000]).move(3222, [5, 1170, 1000]).move(end, [5, 1200, 1000]).find(), 'trap').length, 'walking over one is not being caught');

// ---- weapon upgrades ----
{ const T = start().look(9000, 5, { weapon: 1 }).look(20000, 5, { weapon: 4 }).look(21000, 5, { weapon: 9 }).look(22000, 5, { weapon: 4 }).look(30000, 5, { weapon: 4, tier: 1 }).look(31000, 5, { weapon: 9 }).look(32000, 5, { weapon: 4, tier: 1 }).look(40000, 5, { weapon: 4, tier: 3 }).look(41000, 5, { build: 6, weapon: 4, tier: 3 }).move(end, [5, 1, 1]);
  const m = T.find(); ok(text(m, 'weapon') === 'Got the Hand Axe | Got the Katana | Got the Hunting Bow | Katana is now Gold | Katana is now Ruby', 'weapons: ' + text(m, 'weapon')); }
{ const m = start({ weapon: 4, tier: 2 }).look(3000, 5, { weapon: 10, tier: 1 }).look(5000, 5, { weapon: 4, tier: 3 }).look(9000, 5, { weapon: 5, tier: 0 }).move(end, [5, 1, 1]).find(); ok(text(m, 'weapon') === 'Katana is now Ruby | Got the Polearm', 'recording that began mid-life: what you had is not new: ' + text(m, 'weapon')); }
{ const m = start({ weapon: 4, tier: 2 }).look(111, 5, {}).look(9000, 5, { weapon: 4 }).move(end, [5, 1, 1]).find(); ok(text(m, 'weapon') === 'Got the Katana', 'the last life\'s weapon in the first moment doesn\'t count: ' + text(m, 'weapon')); }

ok(!of(start().look(0, 5, { weapon: 4, tier: 3 }).look(200, 5, { weapon: 4, tier: 3 }).move(end, [5, 1, 1]).find(), 'weapon').length, 'what you hold in the first second is not an upgrade');
ok(!of(start().death(5000).move(9000, [5, 1, 1]).find(), 'hit').length, 'a death nothing explains is not a big hit as well');

// ---- your base ----
{ const base = (owner = 5) => { const T = start({ weapon: 10 }); for (let k = 0; k < 8; k++) T.build(1000, 300 + k, k ? 5 : 12, owner, 2000 + (k % 4) * 100, 2000 + (k >> 2) * 100); return T; };
  let m = base().move(2000, [5, 2100, 2200]).broke(40000, 303).broke(45000, 302).broke(70000, 301).move(90000, [5, 2100, 2201]).find(); ok(text(m, 'base') === 'Base loses 2 buildings | Base loses a building' && of(m, 'base')[0].t === 40000, 'your base: ' + text(m, 'base'));
  ok(!of(base(7).broke(40000, 303).broke(41000, 302).move(90000, [5, 1, 1]).find(), 'base').length, 'someone else\'s base is not yours');
  ok(!of(base().move(2000, [5, 2300, 2050]).swing(40000, 5, 10).broke(40010, 303).move(90000, [5, 2300, 2051]).find(), 'base').length, 'taking your own wall down is not an attack');
  ok(!of(base().death(40000).clear(40010, 5).move(44000, [5, 1, 1]).find(), 'base').length, 'everything going away when you die is not one either');
  ok(!of(start().build(1000, 300, 6, 5, 1100, 1000).build(1000, 301, 6, 5, 1100, 1100).broke(40000, 300).move(90000, [5, 1, 1]).find(), 'base').length, 'two spikes are no base'); }

// ---- the other players ----
{ const T = start().player(0, 7, 'bob', 1080, 1000).look(0, 7, { weapon: 4 }).player(0, 8, 'zoe', 1150, 1000).look(0, 8, { weapon: 3 }).move(100, [7, 1080, 1000, 0], [8, 1150, 1040, Math.PI]).move(900, [8, 1150, 1000, Math.PI]);
  T.build(1000, 300, 15, 7, 1150, 1000).swing(3000, 7, 4).hp(3000, 8, 60).swing(3400, 7, 4).hp(3400, 8, 20).hp(3500, 8, 100).swing(15000, 7, 4).hp(15000, 8, 60).swing(15400, 7, 4).hp(15400, 8, -10).look(20000, 7, { weapon: 4, tier: 2 }).hp(25000, 7, 0).num(30000, 1080, 1000, 40).move(end, [5, 1001, 1000]);
  const l = M.find(E.build([T.raw()])), R = l.find((m) => m.who.name === 'bob').who, zoe = l.find((m) => m.who.name === 'zoe').who, all = M.about(l, null);
  ok(text(M.about(l, R), 'kill') === 'Killed zoe' && text(M.about(l, R), 'weapon') === 'Katana is now Diamond' && text(M.about(l, R), 'trap') === 'Trapped zoe' && text(M.about(l, R), 'death') === 'Died', 'bob: his kill, weapon, trap, and a death nobody can be named for');
  ok(text(M.about(l, zoe), 'death') === 'Killed by bob' && text(M.about(l, zoe), 'escape') === 'Got away with 20 HP' && text(M.about(l, zoe), 'trap') === "Caught in bob's trap", 'zoe: the same from her side');
  ok(of(all, 'kill').length === 1 && of(all, 'death').length === 1 && of(all, 'trap').length === 1 && !M.about(l, E.build([T.raw()]).me).length, 'everyone: each thing once; yours has none of it'); }

// ---- order, the replay is untouched, a long busy match ----
{ const T = start(), rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(5); const who = Array.from({ length: 14 }, (_, k) => 20 + k);
  T.kind(1, 'Bull').kind(6, 'MOOSTAFA', true);
  for (const s of who) T.player(0, s, 'p' + s, 1000, 1000).look(0, s, { weapon: 4 });
  for (let k = 0; k < 1500; k++) T.build(k * 100, 1000 + k, [5, 6, 15, 12][k % 4], who[k % 14], 800 + rnd() * 1400, 800 + rnd() * 1400);
  const N = 9 * 3600; for (let i = 1; i <= N; i++) { const t = i * 111; T.move(t, [5, 1000 + (i % 700), 1200], ...who.map((s, k) => [s, 1000 + ((i * 7 + k * 60) % 700), 1000 + ((i * 3 + k * 80) % 500), (i + k) % 6]));
    if (i % 4 === 0) { const s = who[i % 14]; T.swing(t, s, 4).hp(t, who[(i + 3) % 14], 60).hp(t + 50, who[(i + 3) % 14], 100); } if (i % 40 === 0) T.swing(t, who[1], 4).hp(t, 5, 55).hp(t + 60, 5, 100).num(t, 1100, 1100, 40); if (i % 300 === 0) T.animal(t, 60, 6, 1000 + (i % 900), 1500, 9000); }
  const raw = T.raw(), R = E.build([raw]), before = JSON.stringify([R.events.map((e) => [e.t, e.text]), R.texts.length]), t0 = Date.now(), m = M.find(R), ms = Date.now() - t0;
  console.log(`     1 hour, 15 players fighting without a break: ${m.length} markers in ${ms} ms`);
  ok(ms < 4000, 'fast enough on the longest matches'); ok(m.every((x, i) => (!i || m[i - 1].t <= x.t) && Number.isFinite(x.t) && x.t <= R.duration && x.text && !/undefined|NaN/.test(x.text)), 'in order, all of them readable');
  ok(JSON.stringify([R.events.map((e) => [e.t, e.text]), R.texts.length]) === before, 'the replay itself is not changed'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
