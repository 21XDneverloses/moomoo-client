'use strict';
// Highlight reel: the edit itself, for the reel window (preview) and the export,
// so both show the same. Time is counted in the song's beats: a shot is some
// beats before its first kill (lead), between its kills (gaps) and after its
// last one (tail). So a kill is always exactly on a beat, whatever is changed.
//   reel = { v, seed, shots: [{ clip, title, durMs, from, to, kills: [ms in the clip], lead, gaps, tail, trans }],
//            start, end (the part of the song: numbers of its beats), fx: { ramps, slow, zoom, shake, flash, trans }, power, want (seconds) }
(function (root) {
  const TRANS = [['whip', 'Whip pan'], ['zoom', 'Zoom through'], ['spin', 'Spin'], ['glitch', 'Glitch'], ['slices', 'Slices'], ['ink', 'Ink'], ['ripple', 'Ripple'], ['blade', 'Blade'], ['flash', 'Flash'], ['cut', 'Straight cut']];
  const FX = [['ramps', 'Speed ramps'], ['slow', 'Slow motion on kills'], ['zoom', 'Zooms'], ['shake', 'Shake'], ['flash', 'Flashes'], ['trans', 'Transitions']];
  const MAX_SHOTS = 60, MAX_LEAD = 16, MAX_TAIL = 16, MAX_GAP = 16, JOIN = 4500, SHOWS_LATE = 38;     // (edit.js LAG: the video shows a moment this much later)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const random = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const NO_SONG = { durMs: 120000, bpm: 120, sure: false, beats: Array.from({ length: 240 }, (_, i) => i * 500), strong: 0, energy: new Array(240).fill(1), peaks: [] };

  // ---- the good moments of the clips ----
  // Kills close together are one moment. A clip without a known kill has its middle (only when it is asked for).
  function momentsOf(c, all) {
    const kills = []; for (const k of (c.kills || []).filter((k) => k >= 0 && k <= c.durMs).sort((a, b) => a - b)) if (!kills.length || k - kills[kills.length - 1] > 250) kills.push(k);
    const groups = []; for (const k of kills) { const g = groups[groups.length - 1]; if (g && k - g[g.length - 1] < JOIN && g.length < 6) g.push(k); else groups.push([k]); }
    if (!groups.length) { if (!all || !(c.durMs > 0)) return []; groups.push([clamp(num(c.atMs, 0) || c.durMs / 2, 0, c.durMs)]); }
    return groups.map((g) => ({ clip: c.id, title: c.title, durMs: c.durMs, kills: g, score: g.length * 4 + Math.min(10, c.streak || 0) * 0.5 + ({ Insta: 3, Boost: 2, 'Boost Spike': 3, Trap: 1.5, Spike: 1 }[c.method] || 0) + (kills.length ? 0 : -5) - (c.type === 'session' ? 1 : 0) }));
  }

  const beatMs = (song) => { const b = song.beats; return b.length > 1 ? (b[b.length - 1] - b[0]) / (b.length - 1) : 500; };
  const heavy = (song, i) => ((i - song.strong) % 4 + 4) % 4 === 0;

  // One moment as a shot that starts `pos` beats after a heavy beat.
  function shotOf(m, beat, pos, roomy) {
    const k = m.kills, first = k[0], last = k[k.length - 1];
    let lead = 4 - (pos % 4); if (lead < 2) lead += 4;
    if ((roomy || lead * beat < 800) && first > (lead + 4) * beat * 0.7) lead += 4;
    while (lead > 1 && first < lead * beat * 0.45) lead--;          // hardly anything before the kill
    const gaps = []; for (let i = 1; i < k.length; i++) gaps.push(clamp(Math.round((k[i] - k[i - 1]) / (beat * 1.25)), 1, 8));
    let tail = roomy ? 4 : 2; if (tail * beat < 700) tail += 2;
    while (tail > 1 && m.durMs - last < tail * beat * 0.4) tail--;
    return { clip: m.clip, title: m.title, durMs: m.durMs, kills: k.slice(), lead, gaps, tail, from: Math.max(0, first - lead * beat * 1.35), to: Math.min(m.durMs, last + tail * beat * 0.8), trans: 'cut' };
  }
  const beatsOf = (s) => s.lead + s.gaps.reduce((a, b) => a + b, 0) + s.tail;
  const length = (reel) => reel.shots.reduce((a, s) => a + beatsOf(s), 0);

  function mix(shots, seed) {
    const rnd = random(seed), names = TRANS.map((t) => t[0]).filter((t) => t !== 'cut'); let bag = [], was = '';
    for (const s of shots) { if (!bag.length) bag = names.map((n) => [rnd(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); let i = bag.findIndex((n) => n !== was); if (i < 0) i = 0; [was] = bag.splice(i, 1); s.trans = was; }
  }
  // The part of the song with the most in it, from a heavy beat on.
  function startOf(song, n) {
    const last = song.beats.length - n; let best = song.strong % 4, top = -1;
    if (last <= best) return Math.min(best, Math.max(0, song.beats.length - 8));
    const sum = [0]; for (const e of song.energy) sum.push(sum[sum.length - 1] + e);
    for (let i = best; i <= last; i += 4) { const e = (sum[i + n] - sum[i]) / n + 0.25 * ((song.energy[i + 4] || 0) - (song.energy[Math.max(0, i - 4)] || 0)) - i / song.beats.length * 0.02; if (e > top) { top = e; best = i; } }
    return best;
  }
  // The automatic edit. opt: { seed, want (seconds), fx, power, keep: the moments in this order, all of them }
  function make(moments, song, opt) {
    song = song || NO_SONG; const rnd = random(opt.seed), beat = beatMs(song), wantBeats = Math.max(8, (opt.want || 30) * 1000 / beat);
    let list = moments.slice();
    if (!opt.keep) {
      list.sort((a, b) => b.score - a.score || (a.clip < b.clip ? -1 : 1));
      const take = []; let n = 0; for (const m of list) { if (take.length >= MAX_SHOTS || n >= wantBeats) break; take.push(m); n += beatsOf(shotOf(m, beat, 2, false)); }
      list = order(take, rnd);
    }
    const few = list.length < 4, shots = []; let pos = 0;
    list.slice(0, MAX_SHOTS).forEach((m, i) => { const s = shotOf(m, beat, pos, few || i === 0 || i === list.length - 1); shots.push(s); pos += beatsOf(s); });
    mix(shots, opt.seed);
    const reel = { v: 1, seed: opt.seed >>> 0, shots, start: 0, end: song.beats.length, fx: { ...Object.fromEntries(FX.map(([k]) => [k, true])), ...opt.fx }, power: num(opt.power, 1), want: opt.want || 30 };
    reel.start = startOf(song, length(reel)); return reel;
  }
  // The best one last, the second best first, the rest in any order.
  function order(take, rnd) { if (take.length < 3) return take.slice().reverse(); const [a, b, ...rest] = take; return [b, ...rest.map((m) => [rnd(), m]).sort((x, y) => x[0] - y[0]).map((x) => x[1]), a]; }
  const momentOf = (s) => ({ clip: s.clip, title: s.title, durMs: s.durMs, kills: s.kills.slice(), score: s.kills.length });
  // Another order, other transitions, the same clips.
  function shuffle(reel, song, seed) {
    const rnd = random(seed), old = reel.shots.map((s) => s.clip + s.from).join(); let list = reel.shots;
    for (let i = 0; i < 8; i++) { list = reel.shots.map((s) => [rnd(), s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); if (list.length < 2 || list.map((s) => s.clip + s.from).join() !== old) break; }
    const r = make(list.map(momentOf), song, { ...reel, seed, keep: true }); r.start = reel.start; r.end = reel.end; return r;
  }
  // The same clips in the same order, cut to another song.
  const refit = (reel, song) => make(reel.shots.map(momentOf), song, { ...reel, keep: true });

  // ---- changes by hand ----
  // Kill number k of a shot, d beats later (or earlier). The cuts around it stay where they are. -> moved
  function moveKill(s, k, d) {
    const parts = [s.lead, ...s.gaps, s.tail], n = parts[k] + d, m = parts[k + 1] - d;
    if (n < 1 || m < 1 || n > 32 || m > 32) return false;
    parts[k] = n; parts[k + 1] = m; s.lead = parts[0]; s.tail = parts.pop(); s.gaps = parts.slice(1); return true;
  }
  // d more beats at the start / end of a shot, at the speed it has there.
  function trim(s, side, d, beat) {
    const front = side === 'from', have = front ? s.lead : s.tail, n = clamp(have + d, 1, front ? MAX_LEAD : MAX_TAIL); if (n === have) return false;
    const edge = front ? s.kills[0] : s.kills[s.kills.length - 1], used = Math.abs(edge - s[side]), room = front ? edge : s.durMs - edge;
    if (n > have && room - used < beat * 0.25) return false;            // the clip has no more
    const speed = Math.max(0.3, used / (have * beat)), src = Math.min(room, n * beat * speed);
    s[front ? 'lead' : 'tail'] = n; s[side] = front ? edge - src : edge + src; return true;
  }

  // ---- when is what shown ----
  // The song's part again and again if the reel is longer: beat number k of the reel in ms (and in the song).
  function clock(reel, song) {
    song = song || NO_SONG; const b = song.beats, a = clamp(reel.start, 0, Math.max(0, b.length - 2)), z = clamp(reel.end, a + 1, b.length), beat = beatMs(song);
    const n = z - a, end = z < b.length ? b[z] : b[z - 1] + beat, loop = end - b[a];
    return { from: b[a], loop, n, at: (k) => Math.floor(k / n) * loop + b[a + ((k % n) + n) % n] - b[a] };
  }
  function layout(reel, song) {
    const c = clock(reel, song), out = []; let pos = 0;
    reel.shots.forEach((s, i) => {
      const t0 = c.at(pos), kills = []; let at = pos + s.lead; s.kills.forEach((src, k) => { if (k) at += s.gaps[k - 1]; kills.push({ t: c.at(at), src, beat: at }); });
      const end = at + s.tail; out.push({ i, shot: s, pos, end, t0, t1: c.at(end), kills }); pos = end;
    });
    // around each cut both shots are seen: never as far as a kill
    out.forEach((x, i) => { const y = out[i + 1]; x.over = y && reel.fx.trans && x.shot.trans !== 'cut' ? Math.min(230, 0.45 * (x.t1 - x.kills[x.kills.length - 1].t), 0.45 * (y.kills[0].t - y.t0)) : 0; });
    return { shots: out, total: out.length ? out[out.length - 1].t1 : 0, beats: pos, from: c.from, loop: c.loop, repeats: out.length ? Math.max(0, Math.ceil(out[out.length - 1].t1 / c.loop - 1e-6) - 1) : 0, at: c.at };
  }
  // The moment of the clip that shot x shows at T: ramps are smooth curves between the cut and each kill.
  function srcAt(x, T, fx) {
    const edge = fx.ramps ? 1.7 : 1, kill = fx.slow ? 0.3 : fx.ramps ? 0.7 : 1, K = [{ t: x.t0, src: x.shot.from, m: edge }, ...x.kills.map((k) => ({ ...k, m: kill })), { t: x.t1, src: x.shot.to, m: edge }];
    let v; const first = K[0], last = K[K.length - 1];
    if (T <= first.t) v = first.src - (first.t - T) * Math.min(3, edge * (K[1].src - first.src) / (K[1].t - first.t));
    else if (T >= last.t) v = last.src + (T - last.t) * Math.min(3, edge * (last.src - K[K.length - 2].src) / (last.t - K[K.length - 2].t));
    else { let i = 0; while (T > K[i + 1].t) i++; const a = K[i], b = K[i + 1], u = (T - a.t) / (b.t - a.t), u2 = u * u, u3 = u2 * u; v = a.src + (b.src - a.src) * ((u3 - 2 * u2 + u) * a.m + (3 * u2 - 2 * u3) + (u3 - u2) * b.m); }
    return clamp(v, 0, x.shot.durMs);
  }
  const shotAt = (L, T) => { let i = 0; while (i < L.shots.length - 1 && T >= L.shots[i].t1) i++; return i; };
  // Everything about the picture at T:
  //   { a, b: shot numbers (b -1: no transition), srcA, srcB, kind, p (0..1 through the transition), dir, seed, zoom, x, y, turn, split, flash, fade }
  function look(L, reel, T) {
    const n = L.shots.length; if (!n) return null;
    const i = shotAt(L, T), fx = reel.fx, k = clamp(num(reel.power, 1), 0.4, 1.6); let a = i, b = -1, p = 0;
    if (i > 0 && T < L.shots[i - 1].t1 + L.shots[i - 1].over) { a = i - 1; b = i; } else if (i < n - 1 && T >= L.shots[i].t1 - L.shots[i].over && L.shots[i].over) b = i + 1;
    const A = L.shots[a], B = b < 0 ? null : L.shots[b]; if (B) p = clamp((T - A.t1 + A.over) / (2 * A.over), 0, 1);
    const o = { a, b, srcA: srcAt(A, T, fx), srcB: B ? srcAt(B, T, fx) : 0, kind: B ? A.shot.trans : 'cut', p, dir: [[1, 0], [-1, 0], [0, 1], [0, -1]][(reel.seed + a * 7) % 4], seed: ((reel.seed % 997) + a * 13.7) % 997, zoom: 1, x: 0, y: 0, turn: 0, split: 0, flash: 0, fade: 1 };
    const S = L.shots[i]; let hit = null, next = null; for (const q of S.kills) { if (q.t <= T) hit = q; else if (!next) next = q; }
    if (fx.zoom) {
      if (next) { const from = hit ? hit.t : S.t0; o.zoom += 0.1 * k * clamp((T - from) / (next.t - from), 0, 1) ** 2; }
      if (hit) { const d = T - hit.t; o.zoom += 0.26 * k * Math.exp(-d / 230) + 0.1 * k * Math.exp(-d / 900); }
    }
    if (hit) {
      const d = T - hit.t;
      if (fx.shake) { const s = 0.02 * k * Math.exp(-d / 150), w = d / 1000; o.x = s * Math.sin(w * 95 + o.seed); o.y = s * Math.sin(w * 117 + o.seed * 2 + 1); o.turn = s * 0.9 * Math.sin(w * 81 + 2); o.split = 0.007 * k * Math.exp(-d / 120); }
      if (fx.flash) { const z = S.kills[S.kills.indexOf(hit) - 1]; if (!z || hit.t - z.t > 350) o.flash = Math.min(0.75, 0.5 * k) * Math.exp(-d / 70); }     // never a flicker
    }
    if (o.zoom > 1) o.zoom = Math.max(o.zoom, 1 + 2 * Math.max(Math.abs(o.x), Math.abs(o.y)));
    o.fade = Math.min(1, T / 150, Math.max(0, (L.total - T) / 500));
    return o;
  }

  // Only a reel that makes sense gets through (it comes from a page or an old file). clips: id -> { durMs }
  function clean(r, clips, song) {
    if (!r || !Array.isArray(r.shots)) return null;
    const whole = (v, a, b, d) => clamp(Math.round(num(v, d)), a, b), nb = (song || NO_SONG).beats.length, shots = [];
    for (const s of r.shots.slice(0, MAX_SHOTS)) {
      const c = s && clips.get(s.clip); if (!c || !(c.durMs > 0)) continue;
      const kills = (Array.isArray(s.kills) ? s.kills : []).slice(0, 6).filter((k) => Number.isFinite(k) && k >= 0 && k <= c.durMs).sort((a, b) => a - b); if (!kills.length) continue;
      shots.push({ clip: s.clip, title: c.title, durMs: c.durMs, kills, lead: whole(s.lead, 1, 32, 2), tail: whole(s.tail, 1, 32, 2), gaps: kills.slice(1).map((_k, i) => whole((s.gaps || [])[i], 1, 32, 1)), from: clamp(num(s.from, 0), 0, kills[0]), to: clamp(num(s.to, c.durMs), kills[kills.length - 1], c.durMs), trans: TRANS.some((t) => t[0] === s.trans) ? s.trans : 'cut' });
    }
    const start = whole(r.start, 0, Math.max(0, nb - 4), 0);
    return { v: 1, seed: whole(r.seed, 0, 4294967295, 1), shots, start, end: whole(r.end, Math.min(nb, start + 4), nb, nb), fx: Object.fromEntries(FX.map(([k]) => [k, !(r.fx && r.fx[k] === false)])), power: clamp(num(r.power, 1), 0.4, 1.6), want: whole(r.want, 10, 120, 30) };
  }
  const api = { TRANS, FX, NO_SONG, SHOWS_LATE, MAX_SHOTS, momentsOf, shotOf, make, shuffle, refit, mix, moveKill, trim, beatMs, heavy, beatsOf, length, clock, layout, srcAt, shotAt, look, clean, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReelPlan = api;
})(typeof window !== 'undefined' ? window : globalThis);
