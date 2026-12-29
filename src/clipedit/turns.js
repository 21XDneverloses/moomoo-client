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
  // The open shop. It is in the middle of the window, and its letters are white, light blue (the button on the
  // right that every row has) or purple. Names, rings and bars never are: the game darkens the world.
  // -> null, or which places (2 by 2 of the game's pixels) are its letters and pictures: a Uint8Array, COLS * ROWS
  const COLS = 208, ROWS = 170;
  function shop(d, W, H, u, v, zoom = 1) {
    const out = new Uint8Array(COLS * ROWS), blue = new Uint8Array(COLS * ROWS), green = new Uint8Array(COLS * ROWS), z = zoom * 2, rows = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const x0 = Math.round(W / 2 + (c - COLS / 2) * z * u), y0 = Math.round(H / 2 + (r - ROWS / 2) * z * v), x1 = Math.max(x0 + 1, Math.round(x0 + z * u)), y1 = Math.max(y0 + 1, Math.round(y0 + z * v));
      if (x0 < 0 || y0 < 0 || x1 > W || y1 > H) continue;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * W + x) * 4, R = d[p], G = d[p + 1], B = d[p + 2], i = r * COLS + c;
        if (R < 175 && G > 200 && B > 200 && B > R + 50) { blue[i] = 1; if (c > COLS / 2 + 30) out[i] = 1; }
        if (Math.min(R, G, B) > 215 || (B > 190 && B > G + 65 && R > G + 20 && c < COLS / 2 + 30)) out[i] = 1;
        if (G > 175 && G > R + 35 && G > B + 60) green[i] = 1;      // a health bar
      }
    }
    for (let r = 0, from = -1; r <= ROWS; r++) {
      let n = 0; if (r < ROWS) for (let c = COLS / 2 + 30; c < COLS; c++) n += blue[r * COLS + c];
      if (n >= 2) { if (from < 0) from = r; } else if (from >= 0) { if (r - from >= 3 && r - from <= 14) rows.push((from + r) / 2); from = -1; }
    }
    if (rows.length < 2) return null;
    const m = new Uint8Array(COLS * ROWS), put = (r, c) => { if (r >= 0 && c >= 0 && r < ROWS && c < COLS) m[r * COLS + c] = 1; };
    for (const y of rows) {
      const a = Math.max(0, Math.round(y - 12)), b = Math.min(ROWS, Math.round(y + 12)), top = Math.round(y - 8), low = Math.round(y + 8); let first = COLS;
      for (let r = a; r < b; r++) for (let c = 0; c < COLS; c++) { if (out[r * COLS + c] && r >= top && r <= low) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (!green[(r + i) * COLS + c + j]) put(r + i, c + j); if (c > COLS / 2 + 30 && blue[r * COLS + c]) first = Math.min(first, c); }
      for (let r = a + 2; r < b - 2; r++) for (let c = 6; c < 28; c++) put(r, c);      // its picture
      if (first > COLS / 2 + 72) for (let r = Math.round(y - 6); r < y + 7; r++) for (let c = COLS / 2 + 34; c < first; c++) put(r, c);      // the price
    }
    return m;
  }
  // (another button or hat changes only a few places: looked at in blocks)
  const unlike = (a, b) => {
    if (!a || !b) return a !== b;
    for (let r = 0; r < ROWS; r += 10) for (let c = 0; c < COLS; c += 13) {
      let n = 0, all = 0; for (let y = r; y < r + 10; y++) for (let x = c; x < c + 13; x++) { const i = y * COLS + x; n += a[i] !== b[i]; all += a[i] || b[i]; }
      if (n > 26 && n > all * 0.5) return true;
    }
    return false;
  };
  const zip = (m) => { let s = ''; for (let i = 0; i < m.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b |= m[i + j] << j; s += String.fromCharCode(b); } return btoa(s); };
  const unzip = (s) => { const b = atob(s), m = new Uint8Array(COLS * ROWS); for (let i = 0; i < m.length; i++) m[i] = b.charCodeAt(i >> 3) >> (i & 7) & 1; return m; };
  // what was read from a clip, as it comes from the editor
  function clean(x) {
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    if (!x || typeof x !== 'object') return null;
    const masks = (Array.isArray(x.masks) ? x.masks : []).slice(0, 300).filter((s) => typeof s === 'string' && s.length === Math.ceil(COLS * ROWS / 24) * 4 && /^[A-Za-z0-9+/]+=*$/.test(s));
    const shops = (Array.isArray(x.shops) && masks.length === (x.masks || []).length ? x.shops : []).slice(0, 5000).filter((q) => Array.isArray(q) && num(q[0]) && Number.isInteger(q[1]) && q[1] >= -1 && q[1] < masks.length).map((q) => [q[0], q[1]]);
    return { masks, shops, late: num(x.late) ? Math.max(-30, Math.min(30, x.late)) : 0, flow: num(x.flow) ? x.flow : null,
      things: (Array.isArray(x.things) ? x.things : []).slice(0, 20000).filter((q) => Array.isArray(q) && Number.isInteger(q[0]) && q[0] >= 0 && num(q[1])).map((q) => [q[0], q[1], q[2] === 5 || q[2] === 7 ? q[2] : 0]) };
  }
  const api = { COLS, ROWS, shop, unlike, zip, unzip, clean, waveAt, edge, wave, rings, compare, add, best, at };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ClipTurns = api;
})(typeof window !== 'undefined' ? window : globalThis);
