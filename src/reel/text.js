'use strict';
// Highlight reel: everything that is written in the picture, for the preview and the
// file. plan.js (words) says what and since when, this draws it on a see-through canvas.
(function (root) {
  const FONTS = { heavy: ['900', '"Arial Black","Segoe UI Black","Helvetica Neue",Impact,"Segoe UI",Arial,sans-serif'], impact: ['400', 'Impact,"Haettenschweiler","Arial Narrow",sans-serif'], plain: ['700', '"Segoe UI","Helvetica Neue",Arial,sans-serif'], round: ['700', '"Comic Sans MS","Comic Sans","Chalkboard SE",cursive'], serif: ['700', 'Georgia,"Times New Roman",serif'], mono: ['700', 'Consolas,"Courier New",monospace'] };
  let I = null, F = FONTS.heavy, Z = 1; const font = (px) => `${F[0]} ${px}px ${F[1]}`;        // the colours, font and size of what is being drawn (plan.js: st)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pop = (age, ms) => { const u = clamp(age / ms, 0, 1); return u >= 1 ? 1 : 1 + 0.45 * (1 - u) ** 2 * Math.cos(u * 4); };
  const BEHIND = (w, fx) => (w.kind === 'lyric' && fx.layer) || (w.kind === 'kill' && !w.small && fx.layerKill);
  // Has it changed since the last picture? (moving words: every picture; still ones: no new texture)
  const keyOf = (l) => l.map((w) => [w.kind, w.text, w.sub, JSON.stringify(w.st), w.now, w.age < 450 || w.wordAge < 200 ? Math.round(w.age) : 0, w.left < 260 ? Math.round(w.left) : 0].join('|')).join('~');
  function fit(g, text, size, max) { g.font = font(size); const w = g.measureText(text).width; if (w > max) { size *= max / w; g.font = font(size); } return size; }
  function put(g, text, x, y, size, { fill = I.title, edge = 0.1, spin = 0, scale = 1, alpha = 1, glow = '' } = {}) {
    g.save(); g.globalAlpha = clamp(alpha, 0, 1); g.translate(x, y); if (spin) g.rotate(spin); g.scale(scale, scale); g.lineJoin = 'round'; g.lineWidth = size * edge * 2; g.strokeStyle = I.edge;
    if (edge) g.strokeText(text, 0, 0); if (glow) { g.shadowColor = glow; g.shadowBlur = size * 0.35; } g.fillStyle = fill; g.fillText(text, 0, 0); g.restore();
  }
  // one line, or two if it would get too small
  function rows(g, text, size, max) { const w = text.split(' '); g.font = font(size); if (g.measureText(text).width <= max * 1.15 || w.length < 3) return [w]; let best = 1, bd = 1e9; for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < bd) { bd = d; best = i; } } return [w.slice(0, best), w.slice(best)]; }
  function lyric(g, W, H, w, behind) {
    const u = Math.min(W, H * 1.2) * Z, tall = H > W, max = W * 0.9, y0 = behind ? H * (tall ? 0.42 : 0.36) : H * (tall ? 0.8 : 0.84), out = Math.min(1, w.left / 120), into = clamp(w.age / 140, 0, 1);
    if (w.style === 'word') { const t = w.text.split(' ')[w.now] || ''; const s = fit(g, t.toUpperCase(), u * (behind ? 0.2 : 0.11), max); put(g, t.toUpperCase(), W / 2, y0, s, { fill: I.lit, scale: pop(w.wordAge, 170), alpha: out, edge: behind ? 0 : 0.09 }); return; }
    const text = behind ? w.text.toUpperCase() : w.text, base = u * (behind ? 0.115 : 0.062), lines = rows(g, text, base, max); let size = base; for (const l of lines) size = Math.min(size, fit(g, l.join(' '), base, max)); g.font = font(size);
    let n = 0; g.textAlign = 'left'; const gap = g.measureText(' ').width;
    lines.forEach((l, i) => {
      const y = y0 + (i - (lines.length - 1) / 2) * size * 1.18 + (1 - into) * size * 0.25; let x = W / 2 - (l.reduce((a, t) => a + g.measureText(t).width, 0) + gap * (l.length - 1)) / 2;
      for (const t of l) { const width = g.measureText(t).width, on = w.style === 'line' || n <= w.now, now = w.style === 'karaoke' && n === w.now; g.textAlign = 'center'; put(g, t, x + width / 2, y, size, { fill: now ? I.lit : I.lyric, alpha: out * into * (on ? 1 : 0.38), scale: now ? pop(w.wordAge, 160) * 0.12 + 0.93 : 1, edge: behind ? 0 : 0.09 }); g.textAlign = 'left'; x += width + gap; n++; }
    });
    g.textAlign = 'center';
  }
  const DRAW = {
    kill(g, W, H, w, behind) { const u = Math.min(W, H * 1.4) * Z, y = H * (H > W ? (behind ? 0.61 : 0.2) : w.low ? (behind ? 0.69 : 0.75) : behind ? 0.3 : 0.22), out = Math.min(1, w.left / 160), big = w.small ? 0.055 : w.big === 2 ? 0.125 : 0.085, s = fit(g, w.text, u * big * (behind ? 1.5 : 1), W * 0.86); put(g, w.text, W / 2, y, s, { fill: w.small ? I.who : I.kill, scale: pop(w.age, 220), spin: w.small ? 0 : -0.035, alpha: out, edge: behind ? 0.03 : 0.1 }); if (w.sub) { const z = fit(g, w.sub, u * 0.036, W * 0.7); put(g, w.sub, W / 2, y + s * 0.5 + z * 0.95, z, { fill: I.who, alpha: out * clamp((w.age - 90) / 120, 0, 1) }); } },
    title(g, W, H, w) { const u = Math.min(W, H * 1.4) * Z, a = Math.min(clamp(w.age / 180, 0, 1), w.left / 220), s = fit(g, w.text, u * 0.13, W * 0.84); put(g, w.text, W / 2, H * 0.47, s, { fill: I.title, scale: pop(w.age, 260), alpha: a }); if (w.sub) { const z = fit(g, w.sub, u * 0.036, W * 0.7); g.letterSpacing = z * 0.4 + 'px'; put(g, w.sub, W / 2, H * 0.47 + s * 0.62 + z, z, { fill: I.title2, alpha: a * clamp((w.age - 150) / 150, 0, 1) }); g.letterSpacing = '0px'; } },
    end(g, W, H, w) { const u = Math.min(W, H * 1.4) * Z, a = clamp(w.age / 250, 0, 1), s = fit(g, w.text, u * 0.12, W * 0.84); put(g, w.text, W / 2, H * 0.48, s, { fill: I.end, scale: pop(w.age, 300), alpha: a }); if (w.sub) { const z = fit(g, w.sub, u * 0.045, W * 0.7); put(g, w.sub, W / 2, H * 0.48 + s * 0.6 + z, z, { fill: I.end2, alpha: clamp((w.age - 200) / 250, 0, 1) }); } },
    count(g, W, H, w) { const u = Math.min(W, H * 1.4), s = u * 0.05 * Z, y = H * (H > W ? 0.09 : 0.15), z = s * 0.34; g.font = font(z); const wide = w.sub ? g.measureText(w.sub).width : 0, x = W - Math.max(u * 0.055, wide / 2 + u * 0.02); if (w.sub) put(g, w.sub, x, y + s * 0.78, z, { fill: I.count2 }); g.font = font(s); put(g, w.text, x, y, s, { fill: I.count, scale: pop(w.age, 240) }); },
    tag(g, W, H, w) { const u = Math.min(W, H * 1.4), s = u * 0.032 * Z, y = H * (H > W ? 0.09 : 0.15); g.font = font(s); g.textAlign = 'left'; put(g, w.text, u * 0.045 + s * 1.1, y, s, { fill: I.tag, alpha: w.left / 120 }); g.fillStyle = '#ff5b5b'; if (w.age % 700 < 450) { g.beginPath(); g.arc(u * 0.045 + s * 0.4, y, s * 0.32, 0, 7); g.fill(); } g.textAlign = 'center'; },
    lyric,
  };
  function draw(g, W, H, list, behind) { g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; for (const w of list) if (DRAW[w.kind] && (w.text || w.sub)) { I = w.st.ink; F = FONTS[w.st.font] || FONTS.heavy; Z = w.st.size; DRAW[w.kind](g, W, H, w, behind); } }
  root.ReelText = { draw, keyOf, BEHIND };
})(window);
