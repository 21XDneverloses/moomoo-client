'use strict';
// Highlight reel: everything that is written in the picture, for the preview and the
// file. plan.js (words) says what and since when, this draws it on a see-through canvas.
(function (root) {
  const FONTS = { heavy: ['900', '"Arial Black","Segoe UI Black","Helvetica Neue",Impact,"Segoe UI",Arial,sans-serif'], impact: ['400', 'Impact,"Haettenschweiler","Arial Narrow",sans-serif'], plain: ['700', '"Segoe UI","Helvetica Neue",Arial,sans-serif'], round: ['700', '"Comic Sans MS","Comic Sans","Chalkboard SE",cursive'], serif: ['700', 'Georgia,"Times New Roman",serif'], mono: ['700', 'Consolas,"Courier New",monospace'] };
  let I = null, F = FONTS.heavy, Z = 1; const font = (px) => `${F[0]} ${px}px ${F[1]}`;        // the colours, font and size of what is being drawn (plan.js: st)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pop = (age, ms) => { const u = clamp(age / ms, 0, 1); return u >= 1 ? 1 : 1 + 0.45 * (1 - u) ** 2 * Math.cos(u * 4); };
  const CUT = (reel) => !!(reel.fx.layer && reel.back && reel.back.fill === 'cut');
  const BEHIND = (w, reel) => (w.kind === 'lyric' && reel.fx.layer) || (w.kind === 'kill' && !w.small && reel.fx.layerKill && !CUT(reel));        // (words cut out of the dark have no colour of their own)
  // Has it changed since the last picture? (moving words: every picture; still ones: no new texture)
  const keyOf = (l) => l.map((w) => [w.kind, w.text, w.sub, JSON.stringify([w.st, w.back, w.place]), w.now, w.age < 450 || w.wordAge < 200 || w.hit < 420 ? Math.round(w.age) : 0, w.left < 260 ? Math.round(w.left) : 0].join('|')).join('~');
  function fit(g, text, size, max) { g.font = font(size); const w = g.measureText(text).width; if (w > max) { size *= max / w; g.font = font(size); } return size; }
  function put(g, text, x, y, size, { fill = I.title, edge = 0.1, spin = 0, scale = 1, alpha = 1, glow = '' } = {}) {
    g.save(); g.globalAlpha = clamp(alpha, 0, 1); g.translate(x, y); if (spin) g.rotate(spin); g.scale(scale, scale); g.lineJoin = 'round'; g.lineWidth = size * edge * 2; g.strokeStyle = I.edge;
    if (edge) g.strokeText(text, 0, 0); if (glow) { g.shadowColor = glow; g.shadowBlur = size * 0.35; } g.fillStyle = fill; g.fillText(text, 0, 0); g.restore();
  }
  // one line, or two if it would get too small
  function rows(g, text, size, max) { const w = text.split(' '); g.font = font(size); if (g.measureText(text).width <= max * 1.15 || w.length < 3) return [w]; let best = 1, bd = 1e9; for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < bd) { bd = d; best = i; } } return [w.slice(0, best), w.slice(best)]; }
  // The words behind the players: [{ t, x, y, k (size), on (sung already), now }], in layers from the back to the front
  const mixed = (a, b, u) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - u) + parseInt(b.slice(i, i + 2), 16) * u).toString(16).padStart(2, '0')).join('');
  function letters(g, t, x, y, size, fill, color, alpha, k = 1, full = false) {
    g.save(); g.globalAlpha = clamp(alpha, 0, 1); g.translate(x, y); g.scale(k, k); g.lineJoin = 'round'; g.strokeStyle = color; g.fillStyle = color; const line = (n) => { g.lineWidth = Math.max(1.5, size * n); g.strokeText(t, 0, 0); };
    if (fill === 'outline') { line(0.035); if (full) g.fillText(t, 0, 0); }
    else if (fill === 'glass') { const a = g.globalAlpha; g.globalAlpha = a * (full ? 0.62 : 0.3); g.fillText(t, 0, 0); g.globalAlpha = a * 0.8; line(0.014); }
    else if (fill === 'fade') { const s = g.createLinearGradient(0, -size * 0.42, 0, size * 0.42); s.addColorStop(0, color); s.addColorStop(1, color + (full ? '66' : '14')); g.fillStyle = s; g.fillText(t, 0, 0); }
    else if (fill === 'neon') { g.shadowColor = color; g.shadowBlur = size * 0.38; line(0.06); g.shadowBlur = 0; g.shadowColor = 'transparent'; g.strokeStyle = mixed(color, '#ffffff', 0.7); line(0.022); if (full) { g.fillStyle = mixed(color, '#ffffff', 0.55); g.fillText(t, 0, 0); } }
    else g.fillText(t, 0, 0);
    g.restore();
  }
  // Where the words behind the players are, 0..1: [left, top, right, bottom] (without the copies of a wall or a stack)
  let box = null; const boxed = (W, H, x, y, w, h) => { const b = [(x - w / 2) / W, (y - h / 2) / H, (x + w / 2) / W, (y + h / 2) / H]; box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b; };
  function layers(g, W, H, b, list, line, size, y0, rows, alpha) {
    g.font = font(size); for (const q of list) boxed(W, H, q.x, q.y, g.measureText(q.t).width * q.k, size * 0.86 * q.k);
    const all = (fn) => { for (const q of list) fn(q, alpha * (q.on ? 1 : 0.38), q.now ? I.lit : I.lyric); }, step = size * 1.16, half = (rows - 1) / 2, thin = b.fill === 'cut' || b.fill === 'neon' ? 'outline' : b.fill;
    if (b.wall) { g.font = font(size); const row = line + '  ·  ', wide = Math.max(size, g.measureText(row).width), last = Math.ceil(H / step) + 1; for (let r = -last; r <= last; r++) { const y = y0 + (r + (rows % 2 ? 0 : 0.5)) * step; if (y < -size || y > H + size || Math.abs(y - y0) < (half + 0.6) * step) continue; for (let x = W / 2 + (r % 2 ? wide / 2 : 0) - Math.ceil(W / wide + 1) * wide; x < W + wide; x += wide) if (x > -wide) letters(g, row, x, y, size, thin, I.lyric, alpha * 0.2); } }
    else if (b.echo && line.length > 2) for (const [n, a] of [[3, 0.12], [2, 0.24], [1, 0.42]]) for (const s of [-1, 1]) all((q, v, c) => letters(g, q.t, q.x, q.y + s * n * step * (rows > 1 ? rows * 0.98 : 0.86), size, thin, c, v * a));
    if (b.fill !== 'cut' && b.shade) { g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = size * 0.16; const far = 4 * W; g.shadowOffsetX = far + size * 0.1; g.shadowOffsetY = size * 0.2; all((q, v) => { g.globalAlpha = v * 0.75; g.fillStyle = '#000'; g.fillText(q.t, q.x - far, q.y); }); g.restore(); }
    if (b.fill !== 'cut' && b.deep) { const n = 9; for (let i = n; i > 0; i--) all((q, v, c) => letters(g, q.t, q.x + i / n * size * 0.05, q.y + i / n * size * 0.13, size, 'solid', mixed(c, '#000000', 0.62 + 0.2 * i / n), q.on ? v : v * 0.6, q.k)); }
    all((q, v, c) => letters(g, q.t, q.x, q.y, size, b.fill === 'cut' ? 'solid' : b.fill, b.fill === 'cut' ? '#ffffff' : c, v, q.k, q.now));
  }
  function lyric(g, W, H, w, behind) {
    const jump = w.hit < 420 ? 0.3 * Math.exp(-w.hit / 130) : 0;       // a kill right now
    const b = behind && w.back, spot = (behind || !w.back) && w.place, cx = spot ? W * spot[0] : W / 2;        // (a readable line in front of layered words keeps its place)
    let y0 = 0; const u = Math.min(W, H * 1.2) * Z * (b ? b.size : 1), tall = H > W, max = spot ? 2 * (Math.min(cx, W - cx) - W * (b ? 0.05 : 0.02)) * (b ? 0.88 : 0.97) : W * (b && b.size > 1 ? 0.96 : 0.9), out = Math.min(1, w.left / 120), into = clamp(w.age / 140, 0, 1); y0 = spot ? H * spot[1] : behind ? H * ((tall ? 0.42 : 0.36) + (b ? b.y : 0)) : H * (tall ? 0.8 : 0.84); const inside = (half) => { if (spot) y0 = Math.max(half + H * (b ? 0.07 : 0.03), Math.min(H * (b ? 0.93 : 0.97) - half, y0)); };
    if (w.style === 'word') { const t = w.text.split(' ')[w.now] || ''; const s = fit(g, t.toUpperCase(), u * (behind ? 0.2 : 0.11), max); inside(s * 0.75); if (b) { layers(g, W, H, b, [{ t: t.toUpperCase(), x: cx, y: y0, k: pop(w.wordAge, 170) + jump, on: true, now: true }], b.wall ? w.text.toUpperCase() : t.toUpperCase(), s, y0, 1, out * b.alpha); return; } put(g, t.toUpperCase(), cx, y0, s, { fill: I.lit, scale: pop(w.wordAge, 170) + jump, alpha: out, edge: behind ? 0 : 0.09 }); return; }
    const text = behind ? w.text.toUpperCase() : w.text, base = u * (behind ? 0.115 : 0.062), lines = rows(g, text, base, max); let size = base; for (const l of lines) size = Math.min(size, fit(g, l.join(' '), base, max)); g.font = font(size); inside(lines.length * size * (behind ? 0.72 : 0.62));
    const list = []; let n = 0; g.textAlign = 'left'; const gap = g.measureText(' ').width;
    lines.forEach((l, i) => {
      const y = y0 + (i - (lines.length - 1) / 2) * size * 1.18 + (1 - into) * size * 0.25; let x = cx - (l.reduce((a, t) => a + g.measureText(t).width, 0) + gap * (l.length - 1)) / 2;
      for (const t of l) { const width = g.measureText(t).width, on = w.style === 'line' || n <= w.now, now = w.style === 'karaoke' && n === w.now; g.textAlign = 'center'; if (b) list.push({ t, x: x + width / 2, y, k: (now ? pop(w.wordAge, 160) * 0.12 + 0.93 : 1) + jump * (now || w.style === 'line' ? 1 : 0.15), on, now }); else put(g, t, x + width / 2, y, size, { fill: now ? I.lit : I.lyric, alpha: out * into * (on ? 1 : 0.38), scale: (now ? pop(w.wordAge, 160) * 0.12 + 0.93 : 1) + jump * (now || w.style === 'line' ? 1 : 0.15), edge: behind ? 0 : 0.09 }); g.textAlign = 'left'; x += width + gap; n++; }
    });
    g.textAlign = 'center'; if (b) layers(g, W, H, b, list, text, size, y0, lines.length, out * into * b.alpha);
  }
  const DRAW = {
    kill(g, W, H, w, behind) { const u = Math.min(W, H * 1.4) * Z, y = H * (H > W ? (behind ? 0.61 : 0.2) : w.low ? (behind ? 0.69 : w.low === 2 ? 0.6 : 0.75) : behind ? 0.3 : 0.22), out = Math.min(1, w.left / 160), big = w.small ? 0.055 : w.big === 2 ? 0.125 : 0.085, s = fit(g, w.text, u * big * (behind ? 1.5 : 1), W * 0.86); put(g, w.text, W / 2, y, s, { fill: w.small ? I.who : I.kill, scale: pop(w.age, 220), spin: w.small ? 0 : -0.035, alpha: out, edge: behind ? 0.03 : 0.1 }); if (behind) { g.font = font(s); boxed(W, H, W / 2, y + (w.sub ? u * 0.025 : 0), g.measureText(w.text).width * pop(w.age, 220) * 1.03, s * 1.3 * pop(w.age, 220)); } if (w.sub) { const z = fit(g, w.sub, u * 0.036, W * 0.7); put(g, w.sub, W / 2, y + s * 0.5 + z * 0.95, z, { fill: I.who, alpha: out * clamp((w.age - 90) / 120, 0, 1) }); } },
    title(g, W, H, w) { const u = Math.min(W, H * 1.4) * Z, a = Math.min(clamp(w.age / 180, 0, 1), w.left / 220), s = fit(g, w.text, u * 0.13, W * 0.84); put(g, w.text, W / 2, H * 0.47, s, { fill: I.title, scale: pop(w.age, 260), alpha: a }); if (w.sub) { const z = fit(g, w.sub, u * 0.036, W * 0.7); g.letterSpacing = z * 0.4 + 'px'; put(g, w.sub, W / 2, H * 0.47 + s * 0.62 + z, z, { fill: I.title2, alpha: a * clamp((w.age - 150) / 150, 0, 1) }); g.letterSpacing = '0px'; } },
    end(g, W, H, w) { const u = Math.min(W, H * 1.4) * Z, a = clamp(w.age / 250, 0, 1), s = fit(g, w.text, u * 0.12, W * 0.84); put(g, w.text, W / 2, H * 0.48, s, { fill: I.end, scale: pop(w.age, 300), alpha: a }); if (w.sub) { const z = fit(g, w.sub, u * 0.045, W * 0.7); put(g, w.sub, W / 2, H * 0.48 + s * 0.6 + z, z, { fill: I.end2, alpha: clamp((w.age - 200) / 250, 0, 1) }); } },
    count(g, W, H, w) { const u = Math.min(W, H * 1.4), s = u * 0.05 * Z, y = H * (H > W ? 0.09 : 0.15), z = s * 0.34; g.font = font(z); const wide = w.sub ? g.measureText(w.sub).width : 0, x = W - Math.max(u * 0.055, wide / 2 + u * 0.02); if (w.sub) put(g, w.sub, x, y + s * 0.78, z, { fill: I.count2 }); g.font = font(s); put(g, w.text, x, y, s, { fill: I.count, scale: pop(w.age, 240) }); },
    tag(g, W, H, w) { const u = Math.min(W, H * 1.4), s = u * 0.032 * Z, y = H * (H > W ? 0.09 : 0.15); g.font = font(s); g.textAlign = 'left'; put(g, w.text, u * 0.045 + s * 1.1, y, s, { fill: I.tag, alpha: w.left / 120 }); g.fillStyle = '#ff5b5b'; if (w.age % 700 < 450) { g.beginPath(); g.arc(u * 0.045 + s * 0.4, y, s * 0.32, 0, 7); g.fill(); } g.textAlign = 'center'; },
    // a text at a certain time, where you want it
    caption(g, W, H, w) { const u = Math.min(W, H * 1.4) * Z, at = w.at || 'middle', size = u * 0.075 * (w.much || 1), side = /left/.test(at) ? -1 : /right/.test(at) ? 1 : 0, max = W * (side ? 0.44 : 0.9), lines = rows(g, w.text, size, max); let s = size; for (const l of lines) s = Math.min(s, fit(g, l.join(' '), size, max)); const y = H * (/top/.test(at) ? 0.17 : /bottom/.test(at) ? 0.83 : 0.5), a = Math.min(1, w.age / 120 + 0.2, w.left / 180), x = side < 0 ? W * 0.05 : side > 0 ? W * 0.95 : W / 2; g.textAlign = side < 0 ? 'left' : side > 0 ? 'right' : 'center'; lines.forEach((l, i) => put(g, l.join(' '), x, y + (i - (lines.length - 1) / 2) * s * 1.15, s, { fill: I.title, alpha: a, scale: pop(w.age, 220), edge: 0.1 })); g.textAlign = 'center'; },
    // your name in a corner, all the time
    sign(g, W, H, w) { const u = Math.min(W, H * 1.4) * Z, at = w.at || 'bottomright', s = u * 0.03, side = /left/.test(at) ? -1 : /right/.test(at) ? 1 : 0; g.textAlign = side < 0 ? 'left' : side > 0 ? 'right' : 'center'; put(g, w.text, side < 0 ? W * 0.025 : side > 0 ? W * 0.975 : W / 2, H * (/top/.test(at) ? 0.045 : /bottom/.test(at) ? 0.955 : 0.5), fit(g, w.text, s, W * 0.4), { fill: '#ffffff', alpha: 0.72, edge: 0.07 }); g.textAlign = 'center'; },
    lyric,
  };
  function draw(g, W, H, list, behind) { box = null; g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; for (const w of list) if (DRAW[w.kind] && (w.text || w.sub)) { I = w.st.ink; F = FONTS[w.st.font] || FONTS.heavy; Z = w.st.size; DRAW[w.kind](g, W, H, w, behind); } return box; }
  root.ReelText = { draw, keyOf, BEHIND, CUT };
})(window);
