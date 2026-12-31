'use strict';
// Highlight reel: the thumbnail. A picture made from your best moments, in one of a few ready-made styles;
// everything on it can be changed. plan.js keeps the choice in reel.thumb, reel.js fetches the pictures.
//   clean(t)              only a thumbnail that makes sense
//   shotsOf(P, reel, L)   -> [{ x (shot), q (kill), src (ms in its clip), foe, name }]: the pictures this style needs, the main one first
//   textOf(reel, L, t)    -> { text, sub }
//   draw(g, W, H, pics, t, words)    pics: [{ img, w, h, foe, name }]
//   tell(P, part, reel, { L, T, open }) -> null (not about the thumbnail) | what was done | { missed }
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  // name, what it starts with
  const STYLES = [
    ['hype', 'Hype', { zoom: 1.15, ink: '#ffe14a', at: 'bottom', tilt: true, look: 'vivid', dark: 0.15, mark: 'both' }],
    ['clean', 'Clean', { zoom: 1, ink: '#ffffff', at: 'left', tilt: false, look: 'none', dark: 0.35, mark: 'none' }],
    ['neon', 'Neon', { zoom: 1.1, ink: '#57e8ff', at: 'middle', tilt: false, look: 'cold', dark: 0.55, mark: 'none', border: true }],
    ['versus', 'Versus', { zoom: 1.5, ink: '#ffffff', at: 'bottom', tilt: true, look: 'vivid', dark: 0.1, mark: 'none' }],
    ['three', 'Three kills', { zoom: 1.1, ink: '#ffe14a', at: 'bottom', tilt: true, look: 'vivid', dark: 0.1, mark: 'circle' }],
    ['number', 'Big number', { zoom: 1.05, ink: '#ff4d4d', at: 'middle', tilt: false, look: 'punchy', dark: 0.5, mark: 'none' }],
    ['film', 'Film', { zoom: 1, ink: '#fff3d6', at: 'bottom', tilt: false, look: 'warm', dark: 0.25, mark: 'none' }],
    ['mono', 'Black and red', { zoom: 1.2, ink: '#ff3b3b', at: 'right', tilt: true, look: 'grey', dark: 0.25, mark: 'circle' }],
  ];
  const LOOKS = [['none', 'As recorded', 'none'], ['punchy', 'Punchy', 'contrast(1.15) saturate(1.3)'], ['vivid', 'Vivid', 'contrast(1.18) saturate(1.7) brightness(1.06)'], ['warm', 'Warm', 'sepia(0.35) saturate(1.35) contrast(1.08)'], ['cold', 'Cold', 'hue-rotate(18deg) saturate(1.1) contrast(1.12)'], ['grey', 'Black and white', 'grayscale(1) contrast(1.3)']];
  const PLACES = [['bottom', 'Bottom'], ['top', 'Top'], ['middle', 'Middle'], ['left', 'Left'], ['right', 'Right']], MARKS = [['none', 'Nothing'], ['circle', 'Circle'], ['arrow', 'Arrow'], ['both', 'Circle and arrow']];
  const styleOf = (k) => (STYLES.find((x) => x[0] === k) || STYLES[0]);
  const text = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 60), one = (l, v, d) => (l.some((x) => x[0] === v) ? v : d);
  function clean(t) {
    t = t || {}; const s = styleOf(t.style), d = s[2]; return { style: s[0], kill: clamp(Math.round(num(t.kill, 0)), 0, 200), off: clamp(Math.round(num(t.off, 0)), -3000, 1500), zoom: clamp(num(t.zoom, d.zoom), 0.6, 3), focus: ['me', 'foe'].includes(t.focus) ? t.focus : '', ...(typeof t.text === 'string' ? { text: text(t.text) } : {}), ...(typeof t.sub === 'string' ? { sub: text(t.sub) } : {}), idea: clamp(Math.round(num(t.idea, 0)), 0, 1000), ink: /^#[0-9a-f]{6}$/i.test(t.ink) ? t.ink.toLowerCase() : d.ink, size: clamp(num(t.size, 1), 0.4, 2), at: one(PLACES, t.at, d.at), tilt: typeof t.tilt === 'boolean' ? t.tilt : d.tilt, look: one(LOOKS, t.look, d.look), dark: clamp(num(t.dark, d.dark), 0, 0.9), mark: one(MARKS, t.mark, d.mark), border: typeof t.border === 'boolean' ? t.border : !!d.border };
  }
  // Another style: its own colours and places, but your words and your moment
  const styled = (t, name) => { const { kill, off, idea, focus } = clean(t); return clean({ style: name, kill, off, idea, focus, ...(t && typeof t.text === 'string' ? { text: t.text } : {}), ...(t && typeof t.sub === 'string' ? { sub: t.sub } : {}) }); };

  const killsOf = (L) => { const l = []; for (const x of L.shots) if (!x.shot.role && !x.shot.none) for (const q of x.kills) l.push({ x, q, n: l.length + 1 }); return l; };
  // How good a kill is for a picture: a strong one, the enemy near but not on top of you, a clean copy without the mods
  // mess: Map of clip|kill -> how much writing (a shop list, a chat) lies over the fight, 0 to 1; need: the style shows where the enemy is
  const keyOf = (y) => y.x.shot.clip + '|' + Math.round(y.x.shot.kills[y.q.k]);
  function worth(P, y, clips, mess, need) { const s = y.x.shot, c = (clips || []).find((k) => k.id === s.clip), f = P.foeAt(y.x, y.q, s.kills[y.q.k] - 90); let v = s.score + (y.x.big === 2 ? 2 : 0) + (c && c.clean ? 3 : 0) + (y.q.k ? 1 : 0); if (f) { const d = Math.hypot((f[0] - 0.5) * 16 / 9, f[1] - 0.5); v += (d > 0.05 && d < 0.4 ? 2 : -1) + (need ? 4 : 0); } if (mess && mess.has(keyOf(y))) v -= 9 * mess.get(keyOf(y)); return v; }
  function shotsOf(P, reel, L, clips, mess) {
    const t = clean(reel.thumb), all = killsOf(L); if (!all.length) { const x = L.shots[0]; return x ? [{ x, q: null, src: (x.shot.from + x.shot.to) / 2, foe: null, name: '' }] : []; }
    const need = t.mark !== 'none' || t.style === 'versus', best = all.slice().sort((a, b) => worth(P, b, clips, mess, need) - worth(P, a, clips, mess, need) || a.n - b.n), first = (t.kill && all[Math.min(all.length, t.kill) - 1]) || best[0], list = [first]; if (t.style === 'three') for (const y of [...best.filter((v) => v.x.shot.clip !== first.x.shot.clip), ...best]) if (list.length < 3 && !list.includes(y)) list.push(y);
    return list.map((y, i) => { const s = y.x.shot, k = s.kills[y.q.k], src = clamp(k - 90 + (i ? 0 : t.off), 0, s.durMs - 40); return { x: y.x, q: y.q, n: y.n, src, foe: P.foeAt(y.x, y.q, src), name: s.names[y.q.k] || '' }; });
  }
  // What fits this reel, the strongest first
  function ideas(P, reel, L, clips, mess) {
    const all = killsOf(L), n = all.length, t = clean(reel.thumb), main = shotsOf(P, reel, L, clips, mess)[0], s = main && main.x.shot, out = [], some = t.style === 'three'; if (!s) return ['HIGHLIGHTS'];
    const m = s.method && !/unknown/i.test(s.method) ? s.method.toUpperCase() : ''; if (some && n > 1) out.push(n + ' KILLS'); if (!some && s.why) out.push(s.why.toUpperCase() + '!'); if (!some && s.kills.length > 1) out.push(({ 2: 'DOUBLE', 3: 'TRIPLE', 4: 'QUAD' }[s.kills.length] || 'MULTI') + ' KILL!'); if (n > 1) out.push(n + ' KILLS'); if (m && !some) out.push(m + ' KILL!'); if (s.streak >= 3) out.push(s.streak + ' IN A ROW'); if (main.name && !some) out.push('BYE ' + main.name.toUpperCase().slice(0, 14)); out.push('TOO EASY', 'HOW?!', 'HIGHLIGHTS'); return [...new Set(out)];
  }
  function textOf(P, reel, L, clips, mess) { const t = clean(reel.thumb), l = ideas(P, reel, L, clips, mess); if (t.style === 'number' && t.text == null) { const n = killsOf(L).length || 1; return { text: String(n), sub: t.sub != null ? t.sub : n === 1 ? 'KILL' : 'KILLS' }; } return { text: t.text != null ? t.text : l[t.idea % l.length], sub: t.sub != null ? t.sub : reel.name || '' }; }

  // How much writing lies over you in the middle of a picture (the shop list opens there): many hard edges from light
  // to dark next to each other, row after row. 0 none, 1 a full list. turns: the plain number, edges per row
  function messOf(g, img, turns) {
    const W = 640, H = 360, x0 = 256, y0 = 144, w = 134, h = 68; g.canvas.width = W; g.canvas.height = H; g.drawImage(img, 0, 0, W, H); const d = g.getImageData(x0, y0, w, h).data, y = (i, j) => { const k = (j * w + i) * 4; return d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11; }; let sum = 0;
    for (let j = 0; j < h; j++) { let dir = 0; for (let i = 0; i < w - 2; i++) { const s = y(i + 2, j) - y(i, j), z = s > 34 ? 1 : s < -34 ? -1 : 0; if (z && z !== dir) { sum++; dir = z; } } }
    return turns ? sum / h : clamp((sum / h - 7) / 6, 0, 1);
  }

  // ---- drawing ----
  const HEAVY = '900 {}px "Arial Black","Segoe UI Black","Helvetica Neue",Impact,Arial,sans-serif', TALL = '400 {}px Impact,"Haettenschweiler","Arial Narrow Bold","Arial Black",sans-serif', PLAIN = '700 {}px "Segoe UI","Helvetica Neue",Arial,sans-serif';
  const fontOf = (style) => (style === 'film' || style === 'clean' ? PLAIN : style === 'number' || style === 'versus' ? TALL : HEAVY);
  // The part of a picture that fills w x h: around you and the enemy, or one of them. -> where a point of the picture ends up
  function cover(g, p, x, y, w, h, zoom, focus, filter, at) {
    const me = [0.5, 0.5], foe = p.foe, both = foe && !focus; let c = focus === 'foe' && foe ? foe : both ? [(me[0] + foe[0]) / 2, (me[1] + foe[1]) / 2] : me, z = 1.7; if (both) { const dx = Math.abs(foe[0] - 0.5) + 0.2, dy = Math.abs(foe[1] - 0.5) + 0.3; z = clamp(Math.min(0.8 / dx, 0.7 / dy), 1.35, 2.6); }
    z = Math.max(1, z * zoom); let sw = p.w / z, sh = p.h / z; if (sw / sh > w / h) sw = sh * w / h; else sh = sw * h / w; const ax = at === 'left' ? 0.7 : at === 'right' ? 0.3 : 0.5, ay = at === 'bottom' ? 0.34 : at === 'top' ? 0.66 : 0.5, sx = clamp(c[0] * p.w - sw * ax, 0, p.w - sw), sy = clamp(c[1] * p.h - sh * ay, 0, p.h - sh);
    g.save(); g.imageSmoothingQuality = 'high'; if (filter && filter !== 'none') g.filter = filter; g.drawImage(p.img, sx, sy, sw, sh, x, y, w, h); g.restore(); return (q) => [x + (q[0] * p.w - sx) / sw * w, y + (q[1] * p.h - sy) / sh * h, w / sw * p.w];
  }
  function lines(g, t, font, size, max) { g.font = font.replace('{}', size); const w = t.split(' '); const one = g.measureText(t).width; if (one <= max * 1.3 || w.length < 2) return [t]; let best = [t], bd = 1e9; for (let i = 1; i < w.length; i++) { const l = [w.slice(0, i).join(' '), w.slice(i).join(' ')], d = Math.max(...l.map((x) => g.measureText(x).width)); if (d < bd) { bd = d; best = l; } } return best; }
  function write(g, W, H, t, words, box) {
    if (!words.text && !words.sub) return; const u = H * 0.21 * t.size * (t.style === 'number' ? 2.3 : t.style === 'film' || t.style === 'clean' ? 0.62 : 1), font = fontOf(t.style), side = t.at === 'left' || t.at === 'right', max = box ? box.w : W * (side ? 0.5 : 0.92); let size = u, l = lines(g, words.text, font, size, max); g.font = font.replace('{}', size); const wide = Math.max(1, ...l.map((x) => g.measureText(x).width)); if (wide > max) size *= max / wide; size = Math.min(size, H * (side || t.at === 'middle' || t.style === 'number' ? 0.8 : 0.34 * Math.max(1, t.size)) / l.length); const step = size * (font === TALL ? 1.02 : 0.98), sub = words.sub ? Math.max(H * 0.045, Math.min(size * 0.34, H * 0.085)) : 0, high = l.length * step + (sub ? sub * 1.35 : 0);
    const cx = t.at === 'left' ? W * 0.05 : t.at === 'right' ? W * 0.95 : W / 2, top = t.at === 'top' ? H * 0.05 : t.at === 'bottom' ? H * 0.95 - high : (H - high) / 2, neon = t.style === 'neon', soft = t.style === 'film' || t.style === 'clean';
    g.save(); g.textAlign = t.at === 'left' ? 'left' : t.at === 'right' ? 'right' : 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.translate(cx, top + high / 2); if (t.tilt) g.rotate(-0.045); g.translate(0, -high / 2);
    const put = (s, y, px, fill, f) => { g.font = f.replace('{}', px); if (t.style === 'film') g.letterSpacing = px * 0.14 + 'px'; const edge = soft ? 0 : px * 0.17; if (edge && !neon) { g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = px * 0.12; g.shadowOffsetY = px * 0.07; g.lineWidth = edge; g.strokeStyle = '#0a0b0e'; g.strokeText(s, 0, y); g.restore(); } if (neon) { g.lineWidth = px * 0.05; g.strokeStyle = fill; g.shadowColor = fill; for (const b of [0.5, 0.25, 0.1]) { g.shadowBlur = px * b; g.strokeText(s, 0, y); } g.shadowBlur = 0; g.fillStyle = '#ffffff'; g.fillText(s, 0, y); } else { if (soft) { g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = px * 0.2; } if (t.style === 'hype' || t.style === 'three') { const s2 = g.createLinearGradient(0, y - px / 2, 0, y + px / 2); s2.addColorStop(0, '#ffffff'); s2.addColorStop(0.45, fill); s2.addColorStop(1, fill); g.fillStyle = s2; } else g.fillStyle = fill; g.fillText(s, 0, y); g.shadowBlur = 0; } g.letterSpacing = '0px'; };
    l.forEach((s, i) => put(s, (i + 0.5) * step, size, t.ink, font)); if (sub) put(words.sub, l.length * step + sub * 0.75, sub, t.ink === '#ffffff' ? '#ffe14a' : '#ffffff', PLAIN); g.restore();
  }
  function mark(g, W, H, at, t, from) {
    if (t.mark === 'none' || !at) return; const r = clamp(at[2] * 0.045, H * 0.07, H * 0.2), x = at[0], y = at[1]; if (x < -r || y < -r || x > W + r || y > H + r) return; g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    if (t.mark !== 'arrow') for (const [c, w] of [['#0a0b0e', 0.034], ['#ff2f2f', 0.02]]) { g.strokeStyle = c; g.lineWidth = H * w; g.beginPath(); g.ellipse(x, y, r * 1.12, r, -0.2, 0.15, Math.PI * 2 + 0.05); g.stroke(); }
    if (t.mark !== 'circle') { const dx = x < W / 2 ? 1 : -1, dy = from === 'top' ? 1 : -1, k = r + H * 0.03, d = Math.SQRT1_2; g.translate(x + dx * k * d, y + dy * k * d); g.rotate(Math.atan2(-dy, -dx)); const n = H * 0.26, a = H * 0.075; g.beginPath(); g.moveTo(0, 0); g.lineTo(-a * 1.25, -a); g.lineTo(-a * 1.25, -a * 0.42); g.lineTo(-n, -a * 0.3); g.lineTo(-n, a * 0.3); g.lineTo(-a * 1.25, a * 0.42); g.lineTo(-a * 1.25, a); g.closePath(); g.strokeStyle = '#0a0b0e'; g.lineWidth = H * 0.022; g.stroke(); g.fillStyle = '#ff2f2f'; g.fill(); }
    g.restore();
  }
  function shade(g, W, H, t) {
    if (t.dark <= 0) return; const a = t.dark, c = (v) => `rgba(0,0,0,${clamp(v, 0, 1)})`; let s; if (t.at === 'middle') { g.fillStyle = c(a); g.fillRect(0, 0, W, H); return; }
    s = t.at === 'left' ? g.createLinearGradient(0, 0, W * 0.8, 0) : t.at === 'right' ? g.createLinearGradient(W, 0, W * 0.2, 0) : t.at === 'top' ? g.createLinearGradient(0, 0, 0, H * 0.8) : g.createLinearGradient(0, H, 0, H * 0.2); s.addColorStop(0, c(a * 1.9)); s.addColorStop(1, c(0)); g.fillStyle = s; g.fillRect(0, 0, W, H); s = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05); s.addColorStop(0, c(0)); s.addColorStop(1, c(a + 0.2)); g.fillStyle = s; g.fillRect(0, 0, W, H);
  }
  function draw(g, W, H, pics, thumb, words) {
    const t = clean(thumb), f = LOOKS.find((x) => x[0] === t.look)[2]; g.save(); g.clearRect(0, 0, W, H); g.fillStyle = '#101216'; g.fillRect(0, 0, W, H); const p = pics[0]; let at = null;
    if (p && t.style === 'three' && pics.length > 1) {
      const n = pics.length, w = W / n, k = H * 0.09; for (const i of [...Array(n).keys()]) { const y = pics[i], x0 = i * w, a = i ? k : 0, b = i < n - 1 ? k : 0; g.save(); g.beginPath(); g.moveTo(x0 + a, 0); g.lineTo(x0 + w + b, 0); g.lineTo(x0 + w - b, H); g.lineTo(x0 - a, H); g.closePath(); g.clip(); const to = cover(g, y, x0 - k, 0, w + 2 * k, H, t.zoom, t.focus, f, t.at === 'left' || t.at === 'right' ? '' : t.at); if (y.foe && t.mark !== 'none') mark(g, W, H, to(y.foe), { mark: 'circle' }); g.restore(); if (i) { g.strokeStyle = '#ffffff'; g.lineWidth = H * 0.014; g.beginPath(); g.moveTo(x0 + k, -9); g.lineTo(x0 - k, H + 9); g.stroke(); } }
    } else if (p && t.style === 'versus' && p.foe) {
      const k = H * 0.12, half = (left) => { g.save(); g.beginPath(); if (left) { g.moveTo(0, 0); g.lineTo(W / 2 + k, 0); g.lineTo(W / 2 - k, H); g.lineTo(0, H); } else { g.moveTo(W, 0); g.lineTo(W / 2 + k, 0); g.lineTo(W / 2 - k, H); g.lineTo(W, H); } g.closePath(); g.clip(); cover(g, p, left ? 0 : W / 2 - k, 0, W / 2 + k, H, t.zoom * 1.5, left ? 'me' : 'foe', f); g.fillStyle = left ? 'rgba(40,120,255,.22)' : 'rgba(255,40,40,.24)'; g.fillRect(0, 0, W, H); g.restore(); }; half(true); half(false); g.strokeStyle = '#ffffff'; g.lineWidth = H * 0.016; g.beginPath(); g.moveTo(W / 2 + k, -9); g.lineTo(W / 2 - k, H + 9); g.stroke();
      const vs = H * 0.24; g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = TALL.replace('{}', vs); g.lineWidth = vs * 0.17; g.strokeStyle = '#0a0b0e'; const vy = t.at === 'middle' ? H * 0.17 : t.at === 'top' ? H * 0.6 : H * 0.4; g.strokeText('VS', W / 2, vy); g.fillStyle = '#ffe14a'; g.fillText('VS', W / 2, vy); g.restore();
    } else if (p) { const to = cover(g, p, 0, 0, W, H, t.zoom, t.focus, f, words.text || words.sub ? t.at : ''); if (p.foe) at = to(p.foe); }
    shade(g, W, H, t); if (at) mark(g, W, H, at, t, t.at === 'bottom' ? 'bottom' : 'top'); if (t.style === 'film') { g.fillStyle = '#000'; g.fillRect(0, 0, W, H * 0.075); g.fillRect(0, H * 0.925, W, H * 0.075); if (t.at === 'bottom') g.translate(0, -H * 0.07); }
    write(g, W, H, t, words); g.restore(); if (t.border) { g.save(); g.strokeStyle = t.ink; g.lineWidth = H * 0.022; if (t.style === 'neon') { g.shadowColor = t.ink; g.shadowBlur = H * 0.05; } g.strokeRect(H * 0.011, H * 0.011, W - H * 0.022, H - H * 0.022); g.restore(); }
  }

  // ---- "make the thumbnail text red" ----
  const INKS = [['#ff3b3b', /\bred\b/, 'red'], ['#ffe14a', /\b(yellow|gold)\b/, 'yellow'], ['#57e8ff', /\b(cyan|ice|light blue)\b/, 'light blue'], ['#4d8bff', /\bblue\b/, 'blue'], ['#5dff6e', /\b(green|lime)\b/, 'green'], ['#ff6fc4', /\bpink\b/, 'pink'], ['#b48cff', /\b(purple|violet)\b/, 'purple'], ['#ff9a3d', /\borange\b/, 'orange'], ['#ffffff', /\bwhite\b/, 'white'], ['#15181d', /\bblack\b/, 'black']];
  const NAMES = [['hype', /\b(hype|mrbeast|mr beast|youtube|clickbait|clickbaity)\b/], ['clean', /\b(clean|simple|minimal)\b/], ['neon', /\bneon\b/], ['versus', /\b(versus|vs)\b/], ['three', /\b(three kills|3 kills|collage|three pictures|3 pictures|three clips|3 clips)\b/], ['number', /\b(big number|number)\b/], ['film', /\b(film|cinematic|movie)\b/], ['mono', /\b(black and red|blackandred|red and black)\b/]];
  const ABOUT = /\b(thumb|thumbs|thumbnail\w*|thumnail\w*|thumbnial\w*|cover|cover picture)\b/;
  function tell(P, part, reel, { L, T, open, clips, mess }) {
    const about = ABOUT.test(part); if (!about && !open) return null; const s = ' ' + part.replace(ABOUT, ' ').replace(/\s+/g, ' ').trim() + ' ', t = clean(reel.thumb), had = reel.thumb || {}, did = []; const put = (o, what) => { Object.assign(t, o); did.push(what); };
    if (!about && /\b(lyrics?|song|music|sounds?|reel|video|transitions?|shake|slowmo|clips|every|all)\b/.test(s)) return null;
    const no = /\b(no|not|dont|without|remove|hide|less)\b/.test(s), noDark = /\b(no|not|dont|less|too)\b (so |as |that |make it |be )*dark/.test(s); let m;
    const done = () => { reel.thumb = clean(t); return `thumbnail: ${did.join(', ')}`; };
    if ((m = /\b(small text|subtitle|name|second line)\b(?: (?:to )?(?:says?|say|is|to|be))? ?(.*)$/.exec(s)) && /\b(small text|subtitle|second line)\b/.test(s)) { const w = m[2].trim(); if (/\b(no|hide|remove|without|dont)\b.*\b(small text|subtitle|second line)\b/.test(s)) put({ sub: '' }, 'no small text'); else if (w) put({ sub: w.toUpperCase() }, `small text "${w.toUpperCase()}"`); if (did.length) return done(); }
    if ((m = /\b(?:says?|saying|write|written|with the text|text to|title to|text is|called)\b[ :]*"?([^"]{1,40}?)"? $/.exec(s)) && !INKS.some((x) => new RegExp('^' + x[1].source + '$').test(m[1].trim()))) { put({ text: m[1].trim().toUpperCase() }, `text "${m[1].trim().toUpperCase()}"`); return done(); }
    const style = NAMES.find((x) => x[1].test(s) && !(x[0] === 'three' && /\bkill 3\b/.test(s))); if (style && !no && !/\btext\b/.test(s)) { Object.assign(t, styled({ ...had, style: style[0] }, style[0])); did.push(styleOf(style[0])[1] + ' style'); }
    else if (/\b(another|other|different|new|change|next|random)\b/.test(s) && !/\b(moment|frame|kill|clip|picture|text|words|title|colou?r)\b/.test(s)) { const n = STYLES[(STYLES.findIndex((x) => x[0] === t.style) + 1) % STYLES.length]; Object.assign(t, styled(had, n[0])); did.push(n[1] + ' style'); }
    if (/\b(another|other|different|new|change|better|next)\b.*\b(text|words|title)\b/.test(s) && !INKS.some((x) => x[1].test(s))) { delete t.text; put({ idea: t.idea + 1 }, 'another text'); }
    else if (/\b(text|words|title|letters)\b/.test(s) || (open && /\b(put|move|place) (them|it|that) /.test(s)) || (open && /\b(tilt|straight)\b/.test(s))) {
      if (/\b(no|remove|hide|without)\b (the )?(big )?(text|words|title)\b/.test(s)) put({ text: '', sub: '' }, 'no text'); if (/\b(bigger|larger|huge|big)\b/.test(s)) put({ size: t.size * 1.25 }, 'bigger text'); else if (/\b(smaller|tiny|small)\b/.test(s)) put({ size: t.size * 0.8 }, 'smaller text');
      const at = PLACES.find((x) => new RegExp(`\\b${x[0]}\\b|${x[0] === 'middle' ? '\\bcent(er|re)\\b' : '^$'}`).test(s)); if (at) put({ at: at[0] }, 'text at the ' + at[0]); if (/\bstraight\b/.test(s) || (/\btilt/.test(s) && no)) put({ tilt: false }, 'straight text'); else if (/\btilt/.test(s)) put({ tilt: true }, 'tilted text');
    }
    const ink = INKS.find((x) => x[1].test(s)), grey = /\b(blackandwhite|gr[ae]y)\b/.test(s); if (ink && !style && !grey && !/\b(circle|arrow)\b/.test(s)) put({ ink: ink[0] }, ink[2] + ' text'); if (grey) put({ look: 'grey' }, 'black and white'); else if (!style) { const k = /\b(vivid|colou?rful|saturated)\b/.test(s) ? 'vivid' : /\bpunchy\b/.test(s) ? 'punchy' : /\bwarm/.test(s) ? 'warm' : /\bcold/.test(s) ? 'cold' : /\b(normal|original) colou?rs?\b/.test(s) ? 'none' : ''; if (k) put({ look: k }, LOOKS.find((x) => x[0] === k)[1].toLowerCase() + ' colours'); }
    if (/\bzoom/.test(s) || /\bcloser\b|\bfurther\b/.test(s)) { const out = /\bout\b|\bless\b|\bfurther\b/.test(s); put({ zoom: t.zoom * (out ? 0.8 : 1.25) }, out ? 'zoomed out' : 'zoomed in'); } if (/\b(on|show|focus|follow|closer to) (the |my )?(enemy|other (guy|player))\b/.test(s)) put({ focus: 'foe' }, 'on the enemy'); else if (/\b(on|show|focus) me\b/.test(s)) put({ focus: 'me' }, 'on you'); else if (/\b(both|two) (of us|players)\b/.test(s)) put({ focus: '' }, 'on both of you');
    if (/\b(darker|dark)\b/.test(s) && !noDark) put({ dark: t.dark + 0.2 }, 'darker'); else if (/\b(brighter|lighter|bright)\b/.test(s) || noDark) put({ dark: t.dark - 0.2 }, 'brighter');
    const c = /\bcircles?\b/.test(s), a = /\barrows?\b/.test(s); if (c || a) { const on = { c: /circle|both/.test(t.mark), a: /arrow|both/.test(t.mark) }; if (c) on.c = !no; if (a) on.a = !no; put({ mark: on.c ? (on.a ? 'both' : 'circle') : on.a ? 'arrow' : 'none' }, [c && (no ? 'no circle' : 'a circle around the enemy'), a && (no ? 'no arrow' : 'an arrow to the enemy')].filter(Boolean).join(' and ')); } if (/\b(border|frame around|outline around)\b/.test(s)) put({ border: !no }, no ? 'no border' : 'a border');
    const all = killsOf(L); if ((m = /\bkill (\d+)\b/.exec(s)) || /\b(last|best|first|second|third|fourth|fifth) (kill|clip|moment)\b/.test(s)) { const w = /\b(last|best|first|second|third|fourth|fifth) (kill|clip|moment)\b/.exec(s), n = m ? Number(m[1]) : w[1] === 'last' ? all.length : w[1] === 'best' ? 0 : ['first', 'second', 'third', 'fourth', 'fifth'].indexOf(w[1]) + 1; if (n > all.length) return { missed: `There are only ${all.length} kills in this reel.` }; put({ kill: n, off: 0 }, n ? 'kill ' + n : 'your best kill'); }
    else if (/\b(this|current) (moment|frame|picture|spot|part)\b|\bright here\b|\bwhat i see\b/.test(s)) { const i = P.shotAt(L, T), x = L.shots[i], y = x && all.filter((v) => v.x === x).pop(); if (!y) return { missed: 'There is no kill in this part of the reel.' }; put({ kill: y.n, off: P.srcAt(x, T, reel.fx) - x.shot.kills[y.q.k] + 90 }, 'the moment you see now'); }
    else if (/\b(another|other|different|new|change|next|better)\b.*\b(moment|frame|kill|clip|picture)\b/.test(s)) { const now = shotsOf(P, reel, L, clips, mess)[0]; put({ kill: ((now && now.n) || 0) % Math.max(1, all.length) + 1, off: 0 }, 'another moment'); } else if (/\bearlier\b/.test(s)) put({ off: t.off - 200 }, 'a bit earlier'); else if (/\blater\b/.test(s)) put({ off: t.off + 200 }, 'a bit later');
    if (!did.length) { const big = /\b(bigger|larger)\b/.test(s); if (big || /\bsmaller\b/.test(s)) put({ size: t.size * (big ? 1.25 : 0.8) }, big ? 'bigger text' : 'smaller text'); else if (about && /\b(make|create|give|want|good|nice|cool|auto\w*|best|add|do|show|open|reset)\b/.test(s) && !s.replace(/\b(make|create|give|want|good|nice|cool|auto\w*|best|add|do|show|open|reset|a|an|the|me|my|for|this|it|please|really|very|i|of|reel|video|montage|u|you|can|one|with|from|to|look|looking|ones|some)\b/g, '').trim()) { for (const k of Object.keys(t)) delete t[k]; Object.assign(t, clean({ style: had.style })); did.push('made from your best kill'); } }
    return did.length ? done() : about ? { missed: 'I don\'t know how to do that to the thumbnail. Try "thumbnail text red", "thumbnail zoom in" or "neon thumbnail".' } : null;
  }
  const api = { STYLES, LOOKS, PLACES, MARKS, clean, styled, keyOf, messOf, shotsOf, killsOf, ideas, textOf, draw, tell, ABOUT }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReelThumb = api;
})(typeof window !== 'undefined' ? window : globalThis);
