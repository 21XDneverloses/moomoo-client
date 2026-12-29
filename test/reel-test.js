// The highlight reel's rules: beats (reel/beat.js), the edit (reel/plan.js), the song file (reel/songs.js).
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), src = (f) => path.join(__dirname, '../src/reel', f);
const { analyse } = require(src('beat.js')), P = require(src('plan.js')), createSongs = require(src('songs.js'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const R = 22050; let sd = 1; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 1073741823.5 - 1; };
function music(bpm, secs, off, plain) { const x = new Float32Array(R * secs), st = 60 / bpm; for (let i = 0; i < x.length; i++) x[i] = rnd() * (plain ? 0.3 : 0.01); if (!plain) for (let b = 0; off + b * st < secs; b++) { const a = Math.round((off + b * st) * R), amp = b % 4 ? 0.35 : 0.9; for (let i = 0; i < R * 0.15 && a + i < x.length; i++) x[a + i] += amp * Math.sin(6.283 * (60 * i / R + 6 * (1 - Math.exp(-i / R / 0.02)))) * Math.exp(-i / R / 0.06); } return x; }
(async () => {
  // ---- beats ----
  for (const [bpm, secs, off] of [[128, 40, 0.3], [100, 30, 0.1], [140, 45, 0.52], [123.4, 90, 0.3]]) {
    const a = await analyse(music(bpm, secs, off), R), st = 60000 / bpm, far = a.beats.map((v) => { const q = (v - off * 1000) / st; return Math.abs(q - Math.round(q)) * st; });
    ok(a.sure && Math.abs(a.bpm - bpm) < 0.3 && Math.max(...far) < 8 && Math.round((a.beats[a.strong] - off * 1000) / st) % 4 === 0, `${bpm} beats a minute: found ${a.bpm}, at most ${Math.max(...far).toFixed(1)} ms off, the heavy beat too`);
  }
  for (const [n, x] of [['noise', music(1, 20, 0, true)], ['silence', new Float32Array(R * 20)], ['a very short sound', music(120, 1, 0)], ['nothing', new Float32Array(0)]]) { const a = await analyse(x, R); ok(!a.sure && a.silent === (n === 'silence' || n === 'nothing') && a.beats.every((v, i) => v === i * 500), n + ': an even pace'); }
  // ---- the edit ----
  const song = await analyse(music(128, 60, 0.3), R), clip = (id, durMs, kills, x) => ({ id, title: id, durMs, kills, type: 'kill', ...x });
  const C = [clip('a', 10000, [7000]), clip('b', 12000, [3000, 5000, 9000], { streak: 5 }), clip('c', 300, [150]), clip('d', 6e6, [5000, 3e6, 5.9e6], { type: 'session' }), clip('e', 8000, [8000], { method: 'Insta' }), clip('f', 5000, [0]), clip('g', 5000, [])];
  const m = C.flatMap((c) => P.momentsOf(c, false)); ok(m.length === 8 && m.filter((x) => x.clip === 'd').length === 3 && !m.some((x) => x.clip === 'g') && P.momentsOf(C[6], true)[0].kills[0] === 2500, 'the good moments: kills close together are one, a session has several');
  let bad = 0, n = 0; const near = (t) => Math.min(...song.beats.map((b) => Math.abs(b - t)));
  const check = (r, s) => { const L = P.layout(r, s); for (const x of L.shots) { let was = -1; for (let t = x.t0 - 250; t <= x.t1 + 250; t += 10) { const v = P.srcAt(x, t, r.fx); if (!(v >= was - 1e-6) || v < 0 || v > x.shot.durMs) bad++; was = v; n++; } for (const q of x.kills) { if (Math.abs(P.srcAt(x, q.t, r.fx) - q.src) > 0.01) bad++; if (s === song && near(q.t + L.from) > 1 && !L.repeats) bad++; } } for (let t = 0; t < L.total; t += 7) { const k = P.look(L, r, t); if (Object.values(k).some((v) => typeof v === 'number' && !Number.isFinite(v))) bad++; } return L; };
  for (let seed = 1; seed < 40; seed++) { const r = P.make(m, song, { seed, want: 10 + seed }); r.fx.ramps = seed % 2 > 0; r.fx.slow = seed % 3 > 0; check(r, song); const q = P.shuffle(r, song, seed + 99); check(q, song); if (q.shots.length !== r.shots.length) bad++; check(P.refit(r, P.NO_SONG), P.NO_SONG); }
  ok(!bad, `every kill is on a beat, time in a clip never runs back or out of it (${n} moments)`);
  const r = P.make(m, song, { seed: 5, want: 30 }), h = P.layout(r, song); ok(h.shots.filter((x) => P.heavy(song, r.start + x.kills[0].beat)).length >= h.shots.length / 2, 'most kills are on a heavy beat');
  const one = P.make(P.momentsOf(C[0]), song, { seed: 1 }), s = one.shots[0], cut = P.layout(one, song).total, k0 = s.lead; ok(one.shots.length === 1 && cut > 1500, 'one clip is enough: ' + Math.round(cut) + ' ms'); ok(P.make([], song, { seed: 1 }).shots.length === 0 && P.look(P.layout(P.make([], null, { seed: 1 }), null), one, 0) === null, 'no clips: an empty reel');
  ok(P.moveKill(s, 0, 1) && s.lead === k0 + 1 && P.layout(one, song).total === cut && !P.moveKill(s, 0, 50), 'a kill moves to another beat, the cuts stay'); check(one, song); while (P.trim(s, 'from', -1, 469)); ok(s.lead === 1 && s.from < s.kills[0], 'trimmed down to one beat'); while (P.trim(s, 'from', 1, 469)); ok(s.from >= 0, 'and out again, never past the start of the clip'); check(one, song);
  const tiny = { ...song, beats: song.beats.slice(0, 6) }; { const q = P.refit(r, tiny), L = P.layout(q, tiny); ok(L.repeats > 0 && L.shots.every((x, i) => x.t1 > x.t0 && (!i || x.t0 === L.shots[i - 1].t1)), 'a short song plays again and again'); }
  const map = new Map(C.map((c) => [c.id, c])), J = JSON.parse(JSON.stringify(r)); ok(require('util').isDeepStrictEqual(P.clean(J, map, song), J), 'a remembered reel comes back the same');
  const x = P.clean({ shots: [{ clip: 'gone', kills: [1] }, { clip: 'a', kills: [NaN, -4, 5000, 1e9], lead: 'x', tail: 1e9, from: 6000, to: 0, trans: 'evil' }, null], start: 1e9, end: -1, power: 1e9 }, map, song); ok(x.shots.length === 1 && x.shots[0].lead === 2 && x.shots[0].tail === 32 && x.shots[0].from === 5000 && x.shots[0].trans === 'cut' && x.end > x.start, 'nonsense is cleaned'); check(x, song);
  // ---- the song file ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-')), f = path.join(dir, 'My tune.mp3'), S = createSongs({ dir: path.join(dir, 'songs') }), kept = () => fs.readdirSync(path.join(dir, 'songs')), fail = (p) => p.then(() => 'worked', (e) => (e.plain ? e.message : 'not plain')); fs.writeFileSync(f, Buffer.alloc(50000, 7));
  const g = await S.own(f); ok(g.title === 'My tune' && fs.readFileSync(path.join(dir, 'songs', g.file)).length === 50000 && (await S.own(f)).file === g.file && kept().length === 1, 'your song file is copied, once');
  fs.writeFileSync(path.join(dir, 'empty.mp3'), ''); ok(/empty/.test(await fail(S.own(path.join(dir, 'empty.mp3')))) && /opened/.test(await fail(S.own(path.join(dir, 'none.mp3')))), 'an empty or missing file says so'); await S.sweep(g.file); const left = kept().length; await S.sweep(''); ok(left === 1 && !kept().length, 'only the song in use is kept');
  fs.rmSync(dir, { recursive: true, force: true }); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
