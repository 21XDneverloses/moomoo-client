'use strict';
// How far something is turned in a picture. The game turns trees, bushes and
// rocks by chance when the page loads, and spinning spikes and windmills turn on
// their own: neither is in a match's data, but both can be seen in the recording.
// The thing is drawn unturned, both pictures are read in rings around its
// middle, and the turn is where the rings fit best.
//   rings(data, width, height, x, y, radius) -> RGB samples, -1 where there is no picture
//   compare(drawn, seen, sum, back) -> sum: how badly each whole degree fits, added up over several pictures
//     back: degrees it has turned by itself up to this picture, which don't count
//   add(sum, one) -> sum, with one more picture's     at(drawn, seen, degrees) -> how badly that one turn fits
//   best(sum) -> { turn (radians), sure, fit, usual } or null
(function (root) {
  const N = 360, RINGS = 12, CAP = 90;
  function rings(d, w, h, x, y, radius, free) {
    const out = new Int16Array(N * RINGS * 3).fill(-1);
    for (let r = 0; r < RINGS; r++) {
      const z = radius * (0.34 + 0.66 * (r + 0.5) / RINGS);
      for (let a = 0; a < N; a++) {
        const px = Math.round(x + Math.cos(a * Math.PI / 180) * z), py = Math.round(y + Math.sin(a * Math.PI / 180) * z);
        if (px < 0 || py < 0 || px >= w || py >= h || (free && !free(px, py))) continue;
        const p = (py * w + px) * 4, q = (r * N + a) * 3; out[q] = d[p]; out[q + 1] = d[p + 1]; out[q + 2] = d[p + 2];
      }
    }
    return out;
  }
  function compare(drawn, seen, sum = { cost: new Float64Array(N), n: 0 }, back = 0) {
    // a third of the points is plenty; what lies on top (a line, a name) counts only so much
    const at = []; for (let r = 0; r < RINGS; r++) for (let a = r % 3; a < N; a += 3) if (seen[(r * N + a) * 3] >= 0) at.push(r, a);
    if (at.length / 2 < N * RINGS / 3 * 0.12) return sum;
    const by = ((Math.round(back) % N) + N) % N;
    for (let s = 0; s < N; s++) {
      let c = 0;
      for (let i = 0; i < at.length; i += 2) {
        const row = at[i] * N, a = at[i + 1], p = (row + a) * 3, q = (row + (a - s + N) % N) * 3;
        const e = Math.abs(seen[p] - drawn[q]) + Math.abs(seen[p + 1] - drawn[q + 1]) + Math.abs(seen[p + 2] - drawn[q + 2]);
        c += e < CAP ? e : CAP;
      }
      sum.cost[(s - by + N) % N] += c;
    }
    sum.n += at.length / 2;
    return sum;
  }
  // One picture more: a clear one counts, one where the thing is covered or moving away hardly.
  function add(sum, one) {
    const b = best(one, 0.12); if (!b) return sum;
    sum = sum || { cost: new Float64Array(N), n: 0 };
    const w = Math.max(0, 1 - b.fit / Math.max(1, b.usual)) ** 2;
    for (let s = 0; s < N; s++) sum.cost[s] += one.cost[s] * w;
    sum.n += one.n * w; sum.seen = (sum.seen || 0) + one.n;
    return sum;
  }
  // how badly it fits at one known turn (degrees)
  function at(drawn, seen, turn) {
    const s = ((Math.round(turn) % N) + N) % N; let c = 0, n = 0;
    for (let r = 0; r < RINGS; r++) for (let a = 0; a < N; a += 2) {
      const p = (r * N + a) * 3, q = (r * N + (a - s + N) % N) * 3; if (seen[p] < 0) continue;
      const e = Math.abs(seen[p] - drawn[q]) + Math.abs(seen[p + 1] - drawn[q + 1]) + Math.abs(seen[p + 2] - drawn[q + 2]); c += e < CAP ? e : CAP; n++;
    }
    return n ? c / n : CAP;
  }
  function best(sum, part = 0.3) {
    if (!sum || (sum.seen || sum.n) < N * RINGS / 3 * part || !(sum.n > 0)) return null;
    const c = sum.cost; let b = 0; for (let s = 1; s < N; s++) if (c[s] < c[b]) b = s;
    const l = c[(b + N - 1) % N], r = c[(b + 1) % N], bend = l + r - 2 * c[b], more = bend > 0 ? (l - r) / (2 * bend) : 0;
    const usual = Float64Array.from(c).sort()[N / 2] / sum.n, fit = c[b] / sum.n;
    return { turn: (b + more) * Math.PI / 180, fit, usual, sure: usual > 3 && fit < usual * 0.62 };
  }
  // The river: 724 wide and up to 75 more, going and coming back in 6 seconds, as one steady wave.
  const waveAt = (t, start) => { const f = (((t + start) % 6000) + 6000) % 6000 / 3000; return 724 + 75 * (f < 1 ? f : 2 - f); };
  // where one column of the picture goes from one colour to another (rows from..to), or -1
  function edge(d, W, x, from, to) {
    const n = to - from, at = (y, c) => d[((from + y) * W + x) * 4 + c]; if (n < 8) return -1;
    let best = -1, most = 40; const sum = [0, 0, 0], all = [0, 0, 0];
    for (let y = 0; y < n; y++) for (let c = 0; c < 3; c++) all[c] += at(y, c);
    for (let y = 1; y < n; y++) {
      for (let c = 0; c < 3; c++) sum[c] += at(y - 1, c);
      if (y < 3 || y > n - 3) continue;
      let far = 0; for (let c = 0; c < 3; c++) far += Math.abs(sum[c] / y - (all[c] - sum[c]) / (n - y));
      const v = far * Math.sqrt(y * (n - y)) / n * 2; if (v > most) { most = v; best = from + y; }
    }
    return best;
  }
  // [[time, width]] -> where in the wave the clip starts, or null when it doesn't follow one
  function wave(list) {
    if (list.length < 3) return null; let b = null, least = Infinity;
    for (let s = 0; s < 6000; s += 20) { const e = list.map(([t, w]) => Math.abs(waveAt(t, s) - w)).sort((p, q) => p - q), m = e[e.length >> 1] + e[Math.floor(e.length * 0.8)] / 4; if (m < least) { least = m; b = s; } }
    return least < 4 ? b : null;
  }
  // what was read from a clip, as it comes from the editor
  function clean(x) {
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    if (!x || typeof x !== 'object') return null;
    return { late: num(x.late) ? Math.max(-30, Math.min(30, x.late)) : 0, flow: num(x.flow) ? x.flow : null,
      things: (Array.isArray(x.things) ? x.things : []).slice(0, 20000).filter((q) => Array.isArray(q) && Number.isInteger(q[0]) && q[0] >= 0 && num(q[1])).map((q) => [q[0], q[1], q[2] === 5 || q[2] === 7 ? q[2] : 0]) };
  }
  const api = { clean, waveAt, edge, wave, rings, compare, add, best, at };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ClipTurns = api;
})(typeof window !== 'undefined' ? window : globalThis);
