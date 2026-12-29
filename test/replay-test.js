// Match Replay logic (no Electron): recording, the file, playing it back.
//   node test/replay-test.js
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const src = (f) => path.join(__dirname, '../src', f);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
// ---- a minimal page, with a clock the test moves ----
let clock = 1000;
performance.now = () => clock;
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 1 })), set: (t, k, v) => { t[k] = v; return true; } });
const mkel = () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => true, toggle() {} }, getContext: () => ctx, append() {}, appendChild() {}, remove() {}, addEventListener() {} });
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkel, body: mkel(), documentElement: mkel(), head: mkel(), getElementById: () => null, addEventListener() {}, fonts: null };
global.localStorage = { getItem: () => null };
const msgs = []; let hide = null; global.addEventListener = (t, fn) => { if (t === 'message') msgs.push(fn); if (t === 'pagehide') hide = fn; };
const timers = []; const realTimeout = setTimeout;
window.setInterval = () => 1; window.setTimeout = (f, ms) => { timers.push({ f, at: clock + ms }); return timers.length; }; window.clearTimeout = (i) => { if (timers[i - 1]) timers[i - 1].f = null; };
const later = (ms) => { clock += ms; for (const x of timers) if (x.f && x.at <= clock) { const f = x.f; x.f = null; f(); } };
let out = []; global.postMessage = (m) => { if (m && m.__mmc === 'rp') out.push(m); };
require(src('gamedata.js'))({ hpMode: 'none' });
require(src('replay/record.js'))({ replayOn: false });
const say = (d) => { for (const fn of msgs) fn({ source: window, data: d }); };
const set = (v) => say({ __mmc: 'cfg', key: 'replayOn', value: v });
const run = (0, eval)('(function(){' + require('./replay/handlers') + 'return run;})()');
const E = require(src('replay/engine.js')), { createStore } = require(src('replay/store.js'));
const look = (sid, o) => [sid, o.build == null ? -1 : o.build, o.weapon || 0, o.tier || 0, o.team || null, 0, o.hat || 0, o.acc || 0, 0, 0];
const near = (a, b, e = 0.6) => Math.abs(a - b) <= e;
const at = (q, t) => q.track.at(t, {});
const chunksOf = (list) => list.filter((m) => m.type === 'data').map((m) => ({ strings: m.strings, data: new Float32Array(m.buf) }));

(async () => {
  const join = () => { run('config', { animals: [{ id: 0, src: 'cow_1', name: 'Cow', scale: 72, health: 500 }] });
    run('objects', [1, 1100, 3000, 0, 80, 0, null, -1, 2, 900, 3000, 0.5, 50, null, 3, 5]);
    run('spawn', ['a', 5, 'me', 1000, 3000, 0, 100, 100, 35, 2], true); run('spawn', ['b', 7, 'bob', 1500, 3000, 0, 100, 100, 35, 4], false); run('spawn', ['x', 8, 'far', 9000, 9000, 0, 100, 100, 35, 4], false); };
  join(); run('move', [5, 1000, 3000, 0], look(5, {}), []);
  ok(!out.length && !window[Symbol.for('mmc.replayTap')], 'off: nothing listens, nothing is posted');

  // ---- one life ----
  set(true); clock += 100; join();
  const t0 = clock;
  run('move', [5, 1000, 3000, 0, 7, 1500, 3000, 300], [...look(5, { weapon: 4, tier: 3, hat: 7, team: 'AB' }), ...look(7, { weapon: 5, acc: 11 })], []);
  for (let i = 1; i <= 40; i++) {
    clock += 111;
    run('move', i <= 20 ? [5, 1000 + i * 10, 3000, 10 * i, 7, 1500 - i * 5, 3000, 300] : [5, 1200 + (i - 20) * 10, 3000, 0], [], []);
    run('animals', [30, 0, 2000, 3000 + (i > 10 ? 50 : 0), 157, 500, null, 0], []);
  }
  run('projectile', 1200, 3000, 0, 1000, 1.6, 0, 1, 9); run('objects', [3, 1300, 3000, 0, 45, null, 10, 5]); run('objects', [2, 900, 3000, 0.5, 50, null, 3, 5]);
  clock += 111; run('killObject', 2); run('attack', 5, 1, 4);
  say({ __mmc: 'rp-mark' });
  clock += 500; run('text', 1400, 3000, 60, 1); run('health', 7, 0); run('move', [], [], [7]); run('value', 'kills', 1, 1);
  const killAt = clock - t0;
  clock += 1000; run('spawn', ['c', 7, 'zoe', 5000, 5000, 0, 100, 100, 35, 1], false); clock += 1000; run('move', [7, 1450, 3100, 0], look(7, {}), []);
  clock += 1000; run('move', [], [], [7]);
  clock += 2000; run('move', [7, 1200, 3100, 0], [], []);
  clock += 500; run('killObjects', 5); run('death'); later(4100);
  ok(out[0].type === 'start' && out[0].name === 'me' && out[out.length - 1].type === 'end' && out[out.length - 1].why === 'death', 'a replay starts with your spawn and ends 4 s after your death');
  ok(out.filter((m) => m.type === 'ev').map((m) => m.ev).join() === 'kill,death', 'the kill and the death are reported');
  const mk = out.find((m) => m.type === 'mark');
  ok(mk && mk.x === 1400 && mk.y === 3000 && near(mk.t, 41 * 111, 2), 'the marker key: time and place');

  // ---- the file ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-')), S = createStore(dir), id = out[0].id;
  ok(S.start(id, { title: 'Match', name: 'me' }), 'the store takes the id the page made');
  for (const m of out) { if (m.type === 'data') S.add(id, m.strings, m.buf, m.t); else if (m.type === 'ev') S.event(id, m.ev); else if (m.type === 'mark') S.mark(id, m); }
  ok(S.list().length === 0, 'a match that is still running is not in the list');
  const meta = await S.end(id, out[out.length - 1].t, 10000);
  ok(meta && meta.kills === 1 && meta.died && meta.marks.length === 1 && meta.marks[0].text === 'Marker 1', 'list entry: kills, death, marker');
  const R = E.build(E.parse(new Uint8Array(await S.read(id))));
  const mem = E.build(chunksOf(out)), first = out;
  ok(!R.damaged && R.duration === mem.duration && R.objects.length === mem.objects.length && R.players.length === mem.players.length, 'the file reads back the same as what was recorded');

  // ---- playing it back ----
  const bob = R.players.find((q) => q.name === 'bob'), zoe = R.players.find((q) => q.name === 'zoe');
  ok(R.me && R.me.name === 'me' && R.players[0] === R.me && bob && zoe && R.players.length === 3, 'you first, then everyone who was on your screen; a reused id is a new player');
  ok(near(at(R.me, 1110).x, 1100) && near(at(R.me, 1110 + 55).x, 1105, 1), 'positions between two updates are filled in');
  ok(near(at(bob, 0).x, 1500) && near(at(bob, 111 * 30).x, 1400), 'someone standing still stays where they were');
  ok(R.me.look.at(500).hat === 7 && R.me.look.at(500).tier === 3 && R.me.look.at(500).team === 'AB' && bob.look.at(500).acc === 11 && bob.look.at(500).weapon === 5, 'hat, accessory, weapon, tier and clan');
  ok(R.me.skin === 2 && bob.skin === 4, 'skin colours');
  ok(R.events[0].type === 'kill' && R.events[0].text === 'Killed bob' && near(R.events[0].t, killAt, 2) && R.events[1].type === 'death', 'the kill knows who it was');
  ok(!mem.players.some((q) => q.name === 'far'), 'someone who only joined, and was never on your screen, is not in the replay');
  ok(bob.track.seenAt(1000) && !bob.track.seenAt(killAt + 5), 'gone from the screen when the server says so');
  const gap = zoe.track.nextSeen(killAt);
  ok(near(gap, killAt + 2000, 3) && !zoe.track.seenAt(killAt + 1500), 'someone who joins far away is not on screen before an update shows them');
  const back = zoe.track.nextSeen(gap + 1200);
  ok(back > 0 && at(zoe, back - 60).x === 1450, 'someone who left the screen is not slid across it');
  const wall = R.objects.filter((o) => o.sid === 2), mill = R.objects.find((o) => o.sid === 3);
  ok(wall.length === 1 && near(wall[0].to, 41 * 111, 2) && mill.from > 0 && mill.to <= R.duration, 'buildings appear and go when they did; one sent twice is one');
  ok(R.shots.length === 1 && near(R.shots[0].ms, 625, 1) && R.texts[0].v === 60 && R.kinds.get(0).src === 'cow_1', 'shots, damage numbers, animal kinds');
  const cow = R.animals[0];
  ok(near(at(cow, 111 * 11).d, Math.PI / 2, 0.01), 'an animal faces the way it walks (the game sends its direction x100)');
  ok(R.animals.length === 1 && cow.track.t.length === 2, 'an animal standing still costs nothing');

  // ---- another player's numbers (their healing, the damage they did) ----
  {
    set(false); out = []; run('config', { animals: [{ id: 0, src: 'cow_1', name: 'Cow', scale: 72, health: 500 }] }); set(true); clock += 100;
    run('objects', [50, 2000, 2090, 0, 49, null, 6, 7]);                                                     // bob's spikes
    for (const [id, sid, name, x, y] of [['a', 5, 'me', 1000, 1000], ['b', 7, 'bob', 1500, 1500], ['c', 8, 'zoe', 1600, 1500], ['d', 9, 'mate', 1580, 1560], ['e', 10, 'kim', 1900, 1500], ['f', 11, 'gil', 2000, 2010]]) run('spawn', [id, sid, name, x, y, 0, 100, 100, 35, 0], sid === 5);
    run('move', [5, 1000, 1000, 0, 7, 1500, 1500, 0, 8, 1600, 1500, 314, 9, 1580, 1560, 0, 10, 1900, 1500, 314, 11, 2000, 2010, 0],
      [...look(5, {}), ...look(7, { weapon: 4, team: 'AB' }), ...look(8, { weapon: 9 }), ...look(9, { team: 'AB' }), ...look(10, {}), ...look(11, {})], []);
    const step = (ms = 400) => { clock += ms; run('move', [5, 1000, 1000, 0], [], []); };
    step(); run('attack', 7, 1, 4); run('health', 8, 60); run('health', 9, 80);                            // hits zoe; the clan mate's loss is not his
    step(); run('health', 7, 70);                                                                          // nobody did that
    step(); run('health', 7, 90);                                                                          // he heals
    step(); run('attack', 7, 0, 4); run('health', 8, 55);                                                  // a swing that hit nothing, poison
    step(); run('attack', 7, 1, 4); run('health', 10, 50);                                                 // out of reach
    step(); run('health', 11, 80);                                                                         // on his spikes
    step(); run('projectile', 1530, 1500, 0, 1000, 1.6, 0, 1, 9); step(200); run('health', 10, 25);         // an arrow, but he holds a sword
    step(); run('projectile', 1570, 1500, 3.14, 1000, 1.6, 0, 1, 10); step(60); run('health', 7, 65);       // zoe's arrow hits him
    // as seen in a real fight: a hit without the hit mark, told after the knockback; a turret hat told after its shot
    step(); run('attack', 7, 0, 4); run('move', [10, 1620, 1500, 314], [], []); step(); run('attack', 7, 0, 4); run('move', [10, 1760, 1500, 314], [], []); run('health', 10, 0); run('health', 10, -5);
    step(); run('spawn', ['g', 12, 'tur', 3000, 3000, 0, 100, 100, 35, 0], false); run('spawn', ['h', 13, 'hit', 3150, 3000, 0, 100, 100, 35, 0], false);
    run('move', [12, 3000, 3000, 0, 13, 3150, 3000, 0], [...look(12, {}), ...look(13, {})], []); step();
    run('projectile', 3070, 3000, 0, 700, 1.5, 1, 1, 11); clock += 10; run('move', [], look(12, { hat: 53 }), []); run('health', 13, 80);
    run('text', 1000, 1000, 11, 1); step(2500); say({ __mmc: 'cfg', key: 'replayOn', value: false });
    const Q = E.build(chunksOf(out)), of = (name) => E.numbers(Q, Q.players.find((q) => q.name === name)).map((x) => x.v).join();
    ok(of('bob') === '40,-20,20,25', 'following bob: his hit, his healing, his spikes, and nothing that isn\'t his (' + of('bob') + ')');
    ok(of('tur') === '20', 'a turret hat put on in the same update counts (' + of('tur') + ')');
    ok(of('zoe') === '25' && of('kim') === '' && of('mate') === '', 'an arrow counts for the one who shot it (' + of('zoe') + ')');
    ok(E.numbers(Q, Q.me) === Q.texts && E.numbers(Q, null) === Q.texts && of('me') === '11', 'following yourself: your own numbers, as the game showed them');
    out = [];
  }

  // ---- switched on in the middle of a life; the server starts over ----
  set(false); out = []; join(); clock += 3000; set(true); ok(!out.length, 'switched on mid-match: waits for the next update');
  run('move', [5, 1010, 3000, 0], look(5, { weapon: 3 }), []); clock += 2500; run('move', [5, 1020, 3000, 0], [], []);
  ok(out[0].type === 'start' && E.build(chunksOf(out)).objects.length === 2, 'and has the buildings that were already there');
  // someone the game knew already, off the screen when the replay began, walks in
  clock += 500; run('move', [8, 1200, 3000, 0], look(8, { hat: 7 }), []); clock += 2500; run('move', [8, 1250, 3000, 0], [], []);
  { const Q = E.build(chunksOf(out)), far = Q.players.filter((q) => q.name === 'far'); ok(far.length === 1 && !far[0].track.seenAt(1000) && far[0].track.seenAt(Q.duration - 100) && far[0].look.at(Q.duration).hat === 7, 'someone who walks in later is in it, with name and hat'); }
  { const old = [{ strings: ['me'], data: new Float32Array([E.OP.PLAYER, 0, 5, 0, 10, 20, 0, 100, 100, 35, 0, 1, E.OP.MOVES, 100, 2, 5, 11, 20, 0, 9, 50, 60, 157]) }, { strings: [], data: new Float32Array([E.OP.MOVES, 200, 1, 9, 70, 60, 157]) }], Q = E.build(old), nine = Q.players.filter((q) => q.sid === 9);
    ok(nine.length === 1 && nine[0].name === '' && !nine[0].track.seenAt(50) && at(nine[0], 200).x === 70 && !Q.damaged && E.complete(E.complete(old))[0].data.length === old[0].data.length + 12, 'an older replay without them: put in where they first move, once'); }
  run('config', { animals: [] }); ok(out[out.length - 1].why === 'left', 'a new connection ends it');
  out = []; join(); clock += 100; hide(); ok(out[out.length - 1].type === 'end', 'closing the page ends it');

  // ---- size and speed: an hour with 12 players ----
  out = []; join(); for (let s = 20; s < 32; s++) run('spawn', ['p' + s, s, 'player' + s, 0, 0, 0, 100, 100, 35, 0], false);
  const c0 = process.hrtime.bigint(); let N = 9 * 3600;
  for (let i = 0; i < N; i++) { clock += 111; const a = [5, 1000 + (i % 500), 3000, (i % 6) * 50]; for (let s = 20; s < 32; s++) a.push(s, 1000 + ((i * s) % 700), 3000 + ((i * 3) % 400), ((i * s) % 6) * 50); run('move', a, i % 9 ? [] : look(5, { hat: i % 50 }), []); }
  const us = Number(process.hrtime.bigint() - c0) / 1e3 / N;
  run('death'); later(4100);
  const S2 = createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'rp2-'))), id2 = out[0].id; S2.start(id2, { title: 'hour' });
  for (const m of out) if (m.type === 'data') S2.add(id2, m.strings, m.buf, m.t);
  const big = await S2.end(id2, 1, 0), t1 = Date.now(), RB = E.build(E.parse(new Uint8Array(await S2.read(id2)))), built = Date.now() - t1;
  console.log(`     1 hour, 13 moving players: ${(big.bytes / 1e6).toFixed(1)} MB on disk, ${us.toFixed(1)} us per server update (9 a second), opens in ${built} ms`);
  ok(us < 200 && big.bytes < 1.5e6 && near(RB.duration, N * 111, 200), 'light to record');

  // ---- library ----
  const cut = path.join(dir, id + '.mmr');
  // as it is on disk while a match runs: 2-second pieces
  const S4 = createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'rp4-')));
  S4.start('livematch1', { title: 'x' }); for (const c of chunksOf(first)) S4.add('livematch1', c.strings, c.data.buffer, 5); await S4.idle();
  const small = fs.readFileSync(cut), all = fs.readFileSync(path.join(S4.root, 'livematch1.mmr'));
  ok(small.subarray(0, 4).toString() === 'MMR2' && small.length < all.length, `a finished replay is rewritten smaller (${all.length} -> ${small.length} bytes)`);
  const again = E.build(E.parse(new Uint8Array(await S.read(id))));
  ok(JSON.stringify(again.objects) === JSON.stringify(mem.objects) && again.players.every((q, k) => q.track.x.every((v, i) => near(v, mem.players[k].track.x[i], 0.51)) && q.track.d.every((v, i) => near(v, mem.players[k].track.d[i], 0.0051)) && JSON.stringify(q.look) === JSON.stringify(mem.players[k].look) && JSON.stringify(q.hp) === JSON.stringify(mem.players[k].hp)), 'and nothing is lost: buildings, places, directions, gear, health');
  fs.writeFileSync(cut, all.subarray(0, all.length - 7));
  const half = E.build(E.parse(new Uint8Array(await S.read(id))));
  ok(half.me && half.duration > 0, 'a file cut off by a crash still plays up to there'); fs.writeFileSync(cut, all);
  await S.change(id, { title: 'My  best\n', marks: [{ t: 5, x: 1, y: 2, text: 'b' }, { t: 1, x: 1, y: 2, text: '<b>a</b>', color: 'red' }] });
  const S3 = createStore(dir), r3 = S3.list()[0];
  ok(r3.title === 'My  best' && r3.marks.map((m) => m.text).join() === '<b>a</b>,b' && r3.marks[0].color === '#f0c94b', 'names and markers survive a restart, in order');
  ok(!S3.get('../../x') && (await S3.read('../config')) === null, 'an id is never a path');
  await S3.change(id, { saved: true }); await S3.enforce(0); ok(S3.list().length === 1, 'a kept replay is never deleted by the limit');
  await S3.change(id, { saved: false }); await S3.enforce(0); ok(!S3.list().length && !fs.readdirSync(dir).length, 'the limit deletes the oldest');
  S3.start('shortone1', { title: 'x' }); S3.add('shortone1', ['a'], new Float32Array([14, 5, 0]).buffer, 5); ok(await S3.end('shortone1', 3000, 10000) === null && !fs.readdirSync(dir).length, 'a 3 second life is not kept');
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
void realTimeout;
