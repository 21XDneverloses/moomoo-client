'use strict';
// Highlight reel: finds the beats of a song. Plain numbers in, plain numbers out
// (no page, no sound): the reel window gives it the song as one channel.
//   analyse(samples, rate) -> { durMs, bpm, sure, silent, beats: [ms], strong, energy: [0..1 per beat], peaks: [0..1] }
// sure: a clear beat was found. Without one the beats are an even count (120 a minute).
// strong: which beat of every four is the heavy one (0..3).
(function (root) {
  const N = 1024, HOP = 256;
  const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), win = new Float32Array(N), rev = new Uint16Array(N);
  for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }
  for (let i = 0, b = Math.log2(N); i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); let r = 0; for (let k = 0; k < b; k++) if (i & (1 << k)) r |= 1 << (b - 1 - k); rev[i] = r; }
  function fft(re, im) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { const a = re[i]; re[i] = re[j]; re[j] = a; } }
    for (let size = 2; size <= N; size *= 2) {
      const half = size / 2, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = i, k = 0; j < i + half; j++, k += step) {
        const c = cosT[k], s = sinT[k], r = re[j + half] * c + im[j + half] * s, q = im[j + half] * c - re[j + half] * s;
        re[j + half] = re[j] - r; im[j + half] = im[j] - q; re[j] += r; im[j] += q;
      }
    }
  }
  const mean = (a) => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };
  const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };

  async function analyse(x, rate, pause = () => Promise.resolve()) {
    const durMs = x.length / rate * 1000, frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1), fps = rate / HOP;
    const P = 900, peaks = new Array(P).fill(0);
    let top = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]), p = Math.min(P - 1, Math.floor(i * P / x.length)); if (v > peaks[p]) peaks[p] = v; if (v > top) top = v; }
    for (let i = 0; i < P; i++) peaks[i] = top > 0 ? Math.round(peaks[i] / top * 100) / 100 : 0;
    const silent = top < 0.002;
    const even = () => { const beats = []; for (let t = 0; t < durMs; t += 500) beats.push(t); return { durMs, bpm: 120, sure: false, silent, beats, strong: 0, energy: energyOf(beats), peaks }; };
    const loud = new Float32Array(frames), flux = new Float32Array(frames), low = new Float32Array(frames);
    function energyOf(beats) {
      const e = beats.map((b, i) => { const a = Math.max(0, Math.floor(b / 1000 * fps)), z = Math.min(frames, Math.floor((beats[i + 1] || durMs) / 1000 * fps)); let s = 0; for (let k = a; k < z; k++) s += loud[k]; return z > a ? s / (z - a) : 0; });
      const m = Math.max(...e, 1e-9); return e.map((v) => Math.round(v / m * 100) / 100);
    }
    if (silent || frames < fps * 2) return even();

    // how much new sound starts in each frame
    const re = new Float32Array(N), im = new Float32Array(N), M = N / 2; let before = new Float32Array(M), mag = new Float32Array(M);
    const lowTo = Math.max(3, Math.round(160 * N / rate)), k = 60 / top;
    for (let f = 0; f < frames; f++) {
      let e = 0; for (let i = 0; i < N; i++) { const v = x[f * HOP + i]; e += v * v; re[i] = v * win[i]; im[i] = 0; }
      loud[f] = Math.sqrt(e / N); fft(re, im);
      let s = 0, l = 0; for (let i = 1; i < M; i++) { const h = Math.hypot(re[i], im[i]); mag[i] = Math.log1p(k * h / 16); const d = mag[i] - before[i]; if (d > 0) s += d; if (i <= lowTo) l += h; }
      if (f) flux[f] = s; low[f] = l;
      const t = before; before = mag; mag = t;
      if (f % 1500 === 1499) await pause();
    }
    // against what is usual around it
    const on = new Float32Array(frames), r = Math.round(fps * 0.4); let sum = 0;
    for (let i = 0; i < Math.min(frames, r); i++) sum += flux[i];
    for (let i = 0; i < frames; i++) { if (i + r < frames) sum += flux[i + r]; if (i - r - 1 >= 0) sum -= flux[i - r - 1]; const n = Math.min(frames - 1, i + r) - Math.max(0, i - r) + 1; on[i] = Math.max(0, flux[i] - sum / n); }
    let dev = 0; for (const v of on) dev += v * v; dev = Math.sqrt(dev / frames) || 1; const faint = dev < 3; for (let i = 0; i < frames; i++) on[i] = Math.min(6, on[i] / dev);

    // the tempo: how well the song fits itself one beat later
    const lag = (bpm) => 60 * fps / bpm, m0 = mean(on), ac = [], from = Math.floor(lag(200)), to = Math.ceil(lag(60)) * 4 + 2;
    let zero = 0; for (let i = 0; i < frames; i++) zero += (on[i] - m0) ** 2; zero = zero / frames || 1;
    for (let l = from - 1; l <= Math.min(to, frames - 2); l++) { let s = 0; for (let i = l; i < frames; i++) s += (on[i] - m0) * (on[i - l] - m0); ac[l] = s / (frames - l) / zero; if (l % 100 === 0) await pause(); }
    const at = (l) => { const a = Math.floor(l), f = l - a; return ((ac[a] || 0) * (1 - f)) + ((ac[a + 1] || 0) * f); };
    let best = 0, bpm = 120; const pull = (b) => Math.exp(-0.5 * (Math.log2(b / 125) / 0.7) ** 2);
    for (let b = 70; b <= 190; b += 0.25) { const l = lag(b), s = (at(l) + 0.6 * at(2 * l) + 0.4 * at(4 * l)) / 2 * pull(b); if (s > best) { best = s; bpm = b; } }
    const fit = best / pull(bpm), period = lag(bpm);
    await pause();

    // the beats: a path through the starts of sounds that keeps to the tempo
    const score = new Float32Array(frames), back = new Int32Array(frames).fill(-1);
    for (let i = 0; i < frames; i++) {
      let b = 0, w = -1; const a = Math.max(0, Math.round(i - 2 * period)), z = Math.round(i - period / 2);
      for (let j = a; j <= z; j++) { const d = Math.log((i - j) / period), s = score[j] - 100 * d * d; if (w < 0 || s > b) { b = s; w = j; } }
      const o = on[i] + 0.5 * ((on[i - 1] || 0) + (on[i + 1] || 0));
      if (w >= 0 && b > 0) { score[i] = o + b; back[i] = w; } else score[i] = o;
    }
    let end = 0; for (let i = Math.max(0, Math.floor(frames - period * 1.5)); i < frames; i++) if (score[i] > score[end] || !end) end = i;
    const path = []; for (let i = end; i >= 0; i = back[i]) path.unshift(i);
    // a sound shows up in this frame when it has come some way into the window (measured on clicks)
    const LATE = (N * 0.66) / rate * 1000; let beats = path.map((i) => i / fps * 1000 + LATE);
    if (beats.length < 4 || fit < 0.13 || faint) return even();

    // music made with a machine keeps exactly to its tempo: then the beats become exactly even
    const line = (b) => { const n = b.length, mx = (n - 1) / 2, my = mean(b); let u = 0, d = 0; b.forEach((v, i) => { u += (i - mx) * (v - my); d += (i - mx) ** 2; }); const step = u / d; return { step, start: my - step * mx }; };
    let L = line(beats); const off = beats.map((v, i) => Math.abs(v - L.start - L.step * i)).sort((a, b) => a - b);
    if (off[Math.floor(off.length * 0.9)] < 30) { const near = beats.map((v, i) => [i, v]).filter(([i, v]) => Math.abs(v - L.start - L.step * i) < 20); if (near.length > 3) { const mi = mean(near.map((p) => p[0])), mv = mean(near.map((p) => p[1])); let u = 0, d = 0; for (const [i, v] of near) { u += (i - mi) * (v - mv); d += (i - mi) ** 2; } L = { step: u / d, start: mv - u / d * mi }; } beats = beats.map((_v, i) => L.start + L.step * i); }
    // from the first sound to the last
    const step = median(beats.slice(1).map((b, i) => b - beats[i]));
    while (beats[0] - step >= -20) beats.unshift(Math.max(0, beats[0] - step));
    while (beats[beats.length - 1] + step < durMs) beats.push(beats[beats.length - 1] + step);
    beats = beats.filter((b) => b >= 0 && b < durMs).map((b) => Math.round(b * 10) / 10);
    // the heavy beat of every four: where the bass starts
    const heavy = [0, 0, 0, 0], count = [0, 0, 0, 0];
    beats.forEach((b, i) => { const c = Math.round((b - LATE) / 1000 * fps); let v = 0; for (let j = c; j <= c + 6; j++) v = Math.max(v, (low[j] || 0) - (low[c - 6] || 0)); heavy[i % 4] += v; count[i % 4]++; });
    const h = heavy.map((v, i) => v / (count[i] || 1)), strong = h.indexOf(Math.max(...h));
    return { durMs, bpm: Math.round(60000 / step * 10) / 10, sure: true, silent: false, beats, strong, energy: energyOf(beats), peaks };
  }
  const api = { analyse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReelBeat = api;
})(typeof window !== 'undefined' ? window : globalThis);
