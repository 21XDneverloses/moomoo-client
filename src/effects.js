'use strict';

// Effects (1.0.71), run in the game page after gamedata.js and hudmods.js:
//
//   Kill Effects    an effect where someone you killed stood
//   Swing Trails    an arc behind a swinging melee weapon
//   Break Effects   pieces fly when a building is destroyed
//   Place Effects   a ring, dust or sparks where a building is placed
//
// Everything here only draws, from messages the server already sent
// (gamedata.js hands each one over before it reads it, Symbol 'mmc.fxTap').
// Nothing is sent, no input is made. All four start off and are live; with all
// of them off there is no tap and the game's call returns at once.
//
// The game calls window.__mmcEffects(ctx, camX, camY, players) once a frame
// (bundle-patch.js 'effects'): after the world, before names, health bars and
// Killclipper's clean copy, so effects are part of the picture in clips too.
// If that hook is not found, an overlay canvas shows the same.
//
// Kept light: every list has a fixed size and its entries are used again, a
// particle's place is worked out from its age (nothing is stepped), and all of
// it is drawn with the game renderer's line() alone. Its circles are pictures
// kept per size and colour, which a growing ring would fill memory with.

module.exports = function effectsPage(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.effects'), TAP = Symbol.for('mmc.fxTap');
  if (window[KEY]) return;
  const cfg = Object.assign({}, initial);
  const gd = () => window[Symbol.for('mmc.gameData')];
  const shown = () => window[Symbol.for('mmc.visualsShown')] !== false;
  const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const col = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  const TAU = Math.PI * 2, EDGE = '#35354e';
  const rnd = (a, b) => a + Math.random() * (b - a);
  const px = (p) => (p.toX != null ? p.toX : p.x), py = (p) => (p.toY != null ? p.toY : p.y);

  // ---- game data ----
  // Where the end of each melee weapon is while held, from the game's weapon
  // sizes: [forward, sideways, swing ms, share of the length that is blade]
  const WEAPON = { 0: [32, 77, 300, 0.4], 1: [38, 83, 400, 0.4], 2: [27, 84, 400, 0.4], 3: [27, 134, 300, 0.55], 4: [27, 147, 300, 0.55], 5: [27, 141, 700, 0.3],
    6: [27, 129, 300, 0.55], 7: [99, 0, 100, 0.45], 8: [38, 83, 400, 0.4], 10: [26, 84, 400, 0.4], 14: [27, 141, 700, 0.3] };
  const TIERS = ['#ffffff', '#ffd23f', '#7ad7f0', '#ff4d5e', '#3fd17a'];
  const WOOD = '#a5743f', STONE = '#a3a7ad', DARK = '#7c8087';
  const BREAK = { 3: [WOOD, '#8a5f33'], 4: [STONE, DARK], 5: ['#8f93a3', '#6f7384'], 6: [STONE, WOOD], 7: [STONE, WOOD], 8: ['#8ecc51', STONE], 9: [STONE, WOOD],
    10: [WOOD, '#e3ddcb'], 11: [WOOD, '#e3ddcb'], 12: [WOOD, '#e3ddcb'], 13: [STONE, DARK], 14: ['#8cba51', WOOD], 15: [WOOD, '#8a5f33'], 16: ['#5a9fd4', STONE], 17: [STONE, DARK],
    18: [WOOD, '#8a5f33'], 19: ['#8bc34a', '#ffffff'], 20: ['#e6e6e6', DARK], 21: ['#ce93d8', DARK], 22: ['#4dd0e1', DARK] };
  const TRAP = 15, BUSH = 10;
  // The server shows you things up to 1.3 x half the largest view away.
  const SEE_X = 960 * 1.3, SEE_Y = 540 * 1.3;

  // ---- one picture's worth of effects (the match; a preview has its own) ----
  const SHARD = 0, SPARK = 1, STAR = 2;
  function layer(maxParts, maxRings) {
    const L = { until: 0, parts: [], rings: [], bolts: [], swings: [], np: 0, nr: 0, nb: 0 };
    for (let i = 0; i < maxParts; i++) L.parts.push({ owner: '', shape: 0, x: 0, y: 0, vx: 0, vy: 0, g: 0, size: 0, rot: 0, vr: 0, color: '', at: 0, life: 0 });
    for (let i = 0; i < maxRings; i++) L.rings.push({ owner: '', x: 0, y: 0, r0: 0, r1: 0, w: 0, color: '', at: 0, life: 0 });
    for (let i = 0; i < 4; i++) L.bolts.push({ owner: '', x: 0, y: 0, k: 1, color: '', at: 0, life: 0, bend: new Float32Array(20) });
    for (let i = 0; i < 16; i++) L.swings.push({ owner: '', sid: null, weapon: 0, far: 0, dir: 0, color: '', at: 0 });
    return L;
  }
  // the last effect is over: every entry is free, and there is nothing to do until the next
  const idle = (L, now) => { if (now < L.until) return false; if (L.until) { L.until = 0; wipe(L); } return true; };
  const live = (L, at, life) => { if (at + life > L.until) L.until = at + life; };
  function part(L, owner, shape, x, y, dir, speed, g, size, color, at, life) {
    const p = L.parts[L.np]; L.np = (L.np + 1) % L.parts.length;      // full: the oldest goes
    p.owner = owner; p.shape = shape; p.x = x; p.y = y; p.vx = Math.cos(dir) * speed; p.vy = Math.sin(dir) * speed; p.g = g;
    p.size = size; p.rot = rnd(0, TAU); p.vr = rnd(-8, 8); p.color = color; p.at = at; p.life = life; live(L, at, life);
  }
  function ring(L, owner, x, y, r0, r1, w, color, at, life) {
    const r = L.rings[L.nr]; L.nr = (L.nr + 1) % L.rings.length;
    r.owner = owner; r.x = x; r.y = y; r.r0 = r0; r.r1 = r1; r.w = w; r.color = color; r.at = at; r.life = life; live(L, at, life);
  }
  function bolt(L, owner, x, y, k, color, at) {
    const b = L.bolts[L.nb]; L.nb = (L.nb + 1) % L.bolts.length;
    b.owner = owner; b.x = x; b.y = y; b.k = k; b.color = color; b.at = at; b.life = 420; live(L, at, 420);
    for (let i = 0; i < b.bend.length; i++) b.bend[i] = rnd(-1, 1);
  }
  const wipe = (L, owner) => { for (const l of [L.parts, L.rings, L.bolts, L.swings]) for (const e of l) if (!owner || e.owner === owner) e.owner = ''; };

  // ---- the effects ----
  const PARTY = ['#ff5d73', '#ffd84a', '#5ad1ff', '#7ee559', '#c58bff'];
  function killEffect(L, x, y, at) {
    const c = col(cfg.fxKillColor, '#ffd84a'), k = num(cfg.fxKillSize, 100, 50, 200) / 100, style = cfg.fxKillStyle;
    const many = (n, f) => { for (let i = 0; i < n; i++) f(i / n * TAU + rnd(-0.15, 0.15), i); };
    if (style === 'shockwave') {
      ring(L, 'kill', x, y, 20 * k, 170 * k, 16 * k, c, at, 520); ring(L, 'kill', x, y, 10 * k, 110 * k, 8 * k, '#ffffff', at, 420);
      many(12, (a) => part(L, 'kill', SPARK, x, y, a, 520 * k, 0, 7 * k, c, at, 420));
    } else if (style === 'lightning') {
      bolt(L, 'kill', x, y, k, c, at); ring(L, 'kill', x, y, 12 * k, 95 * k, 9 * k, c, at, 380);
      many(14, (a) => part(L, 'kill', SPARK, x, y, a, rnd(300, 620) * k, 0, 6 * k, c, at, rnd(260, 460)));
    } else if (style === 'confetti') {
      many(34, (a, i) => part(L, 'kill', SHARD, x, y, a, rnd(180, 620) * k, 260, rnd(9, 14) * k, PARTY[i % PARTY.length], at, rnd(800, 1200)));
    } else if (style === 'stars') {
      many(12, (a) => part(L, 'kill', STAR, x, y, a, rnd(220, 460) * k, 0, rnd(16, 30) * k, c, at, rnd(600, 900)));
      ring(L, 'kill', x, y, 15 * k, 80 * k, 6 * k, c, at, 350);
    } else {      // burst
      ring(L, 'kill', x, y, 15 * k, 105 * k, 11 * k, c, at, 380);
      many(16, (a, i) => part(L, 'kill', SHARD, x, y, a, rnd(260, 620) * k, 0, rnd(10, 18) * k, i % 3 ? c : '#ffffff', at, rnd(480, 760)));
      many(8, (a) => part(L, 'kill', SPARK, x, y, a, 700 * k, 0, 6 * k, c, at, 320));
    }
  }
  function breakEffect(L, x, y, scale, id, at) {
    const two = cfg.fxBreakAuto === false ? null : BREAK[id], one = col(cfg.fxBreakColor, '#a5743f'), s = num(scale, 45, 20, 120);
    const n = Math.round(9 * num(cfg.fxBreakAmount, 100, 50, 200) / 100);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rnd(-0.3, 0.3), out = rnd(0, s * 0.6);
      part(L, 'break', SHARD, x + Math.cos(a) * out, y + Math.sin(a) * out, a, rnd(110, 380), 0, rnd(0.18, 0.4) * s, two ? two[i % 3 ? 0 : 1] : one, at, rnd(420, 720));
    }
  }
  function placeEffect(L, x, y, scale, at) {
    const c = col(cfg.fxPlaceColor, '#ffffff'), s = num(scale, 45, 20, 120), style = cfg.fxPlaceStyle;
    if (style === 'dust') for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + rnd(-0.2, 0.2); part(L, 'place', SHARD, x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9, a, rnd(60, 150), 0, rnd(8, 15), c, at, rnd(300, 480)); }
    else if (style === 'sparks') for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; part(L, 'place', SPARK, x + Math.cos(a) * s, y + Math.sin(a) * s, a, rnd(200, 330), 0, 5, c, at, rnd(220, 340)); }
    else ring(L, 'place', x, y, s * 0.7, s * 1.55, 8, c, at, 340);
  }
  function swingEffect(L, sid, weapon, hit, tier, at) {
    let s = L.swings.find((e) => e.owner && e.sid === sid) || L.swings.find((e) => !e.owner || at - e.at > 1000);
    if (!s) return;      // 16 people swinging at once: enough
    s.owner = 'swing'; s.sid = sid; s.weapon = weapon; s.far = hit ? -Math.PI / 2 : -Math.PI; s.dir = null; s.at = at;
    s.color = cfg.fxSwingMode === 'tier' ? TIERS[tier] || TIERS[0] : col(cfg.fxSwingColor, '#ffffff');
    live(L, at, WEAPON[weapon][2] / 4 + FADE);
  }

  // ---- drawing: lines only ----
  let ctx = null, gl = false, ox = 0, oy = 0, alpha0 = 1;
  const pen = (color, alpha, w) => { ctx.strokeStyle = color; ctx.globalAlpha = alpha0 * Math.max(0, Math.min(1, alpha)); ctx.lineWidth = w; };
  function seg(x0, y0, x1, y1) {
    if (gl) ctx.line(x0 - ox, y0 - oy, x1 - ox, y1 - oy);
    else { ctx.beginPath(); ctx.moveTo(x0 - ox, y0 - oy); ctx.lineTo(x1 - ox, y1 - oy); ctx.stroke(); }
  }
  // a square: a line as long as it is thick
  const box = (x, y, size, rot) => { const c = Math.cos(rot) * size / 2, s = Math.sin(rot) * size / 2; ctx.lineWidth = size; seg(x - c, y - s, x + c, y + s); };
  function arc(x, y, r, a0, a1, n) {
    let ax = x + Math.cos(a0) * r, ay = y + Math.sin(a0) * r;
    for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, bx = x + Math.cos(a) * r, by = y + Math.sin(a) * r; seg(ax, ay, bx, by); ax = bx; ay = by; }
  }
  function drawParts(L, now, v) {
    for (const p of L.parts) {
      if (!p.owner) continue;
      const age = now - p.at, f = age / p.life;
      if (f >= 1) { p.owner = ''; continue; }
      if (f < 0) continue;
      const t = age / 1000, go = (1 - Math.exp(-5 * t)) / 5, x = p.x + p.vx * go, y = p.y + p.vy * go + p.g * t * t / 2;      // (air slows it down)
      if (x < v.l || x > v.r || y < v.t || y > v.b) continue;
      const a = f < 0.6 ? 1 : (1 - f) / 0.4, size = p.size * (1 - 0.5 * f), rot = p.rot + p.vr * t;
      if (p.shape === SPARK) {
        const h = Math.hypot(p.vx, p.vy) || 1, len = Math.max(4, h * 0.07 * (1 - f)); pen(p.color, a, Math.max(1.5, size * 0.7)); seg(x, y, x - p.vx / h * len, y - p.vy / h * len);
      } else if (p.shape === STAR) {
        pen(p.color, a, Math.max(2, size * 0.22));
        for (let i = 0; i < 2; i++) { const q = rot + i * Math.PI / 2, c = Math.cos(q) * size / 2, s = Math.sin(q) * size / 2; seg(x - c, y - s, x + c, y + s); }
        ctx.lineWidth = Math.max(1.5, size * 0.14);
        for (let i = 0; i < 2; i++) { const q = rot + Math.PI / 4 + i * Math.PI / 2, c = Math.cos(q) * size / 4, s = Math.sin(q) * size / 4; seg(x - c, y - s, x + c, y + s); }
      } else { pen(EDGE, a, 1); box(x, y, size + 5, rot); pen(p.color, a, 1); box(x, y, size, rot); }
    }
  }
  function drawRings(L, now, v) {
    for (const r of L.rings) {
      if (!r.owner) continue;
      const f = (now - r.at) / r.life;
      if (f >= 1) { r.owner = ''; continue; }
      if (f < 0 || r.x + r.r1 < v.l || r.x - r.r1 > v.r || r.y + r.r1 < v.t || r.y - r.r1 > v.b) continue;
      const e = 1 - Math.pow(1 - f, 3); pen(r.color, 0.85 * (1 - f), Math.max(1, r.w * (1 - 0.7 * f)));
      arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, 0, TAU, r.r1 > 90 ? 36 : 24);
    }
  }
  function drawBolts(L, now) {
    for (const b of L.bolts) {
      if (!b.owner) continue;
      const f = (now - b.at) / b.life;
      if (f >= 1) { b.owner = ''; continue; }
      if (f < 0) continue;
      const n = 10, high = 420 * b.k, second = f > 0.35 ? 10 : 0;      // (it jumps to a second shape once)
      for (const [w, c, a] of [[16, b.color, 0.35], [8, b.color, 0.9], [3, '#ffffff', 1]]) {
        pen(c, a * (1 - f), w * b.k);
        let x = b.x + b.bend[second] * 40 * b.k, y = b.y - high;
        for (let i = 1; i <= n; i++) { const nx = i === n ? b.x : b.x + b.bend[second + i % 10] * 34 * b.k, ny = b.y - high * (1 - i / n); seg(x, y, nx, ny); x = nx; y = ny; }
      }
    }
  }
  // The trail follows the weapon as the game swings it: a quarter of the swing
  // time there (a quarter turn on a hit, half a turn on a miss), then back. It
  // is drawn on the way there and fades while the weapon comes back.
  const FADE = 200, BANDS = 3;
  function drawSwings(L, now, find) {
    const strength = num(cfg.fxSwingOpacity, 60, 10, 100) / 100;
    for (const s of L.swings) {
      if (!s.owner) continue;
      const w = WEAPON[s.weapon], out = w[2] / 4, age = now - s.at;
      if (age >= out + FADE) { s.owner = ''; continue; }
      if (age < 0) continue;
      const p = find(s.sid); if (!p) continue;
      if (age < out || s.dir == null) s.dir = p.dir;
      const f = Math.min(1, (age + 4) / out), fade = age < out ? 1 : 1 - (age - out) / FADE;
      const tip = Math.hypot(w[0], w[1]) * p.scale / 35, from = s.dir + Math.atan2(w[1], w[0]), to = from + s.far * f, blade = tip * w[3], bw = blade / BANDS;
      const n = Math.max(3, Math.min(14, Math.ceil(Math.abs(to - from) / 0.23)));
      for (let b = 0; b < BANDS; b++) {      // streaks: the outer one is the longest, widest and brightest (narrow, so the bends between lines don't show)
        const start = to - (to - from) * (1 - b / BANDS * 0.75), r = tip - bw * (b + 0.5);
        const parts = Math.max(2, Math.round(n * (1 - b / BANDS * 0.75)));
        for (let i = 0; i < parts; i++) {
          const a0 = start + (to - start) * i / parts, a1 = start + (to - start) * (i + 1) / parts;
          pen(s.color, strength * fade * ((i + 1) / parts) * (1 - b * 0.2), bw * (0.5 - b * 0.12));
          seg(p.x + Math.cos(a0) * r, p.y + Math.sin(a0) * r, p.x + Math.cos(a1) * r, p.y + Math.sin(a1) * r);
        }
      }
    }
  }
  // view: { l, t, r, b } in the world; find(sid) -> { x, y, dir, scale } or null
  function paint(L, to, camX, camY, view, find, now) {
    ctx = to; gl = typeof to.line === 'function' && typeof to.stroke !== 'function'; ox = camX; oy = camY;
    alpha0 = Number.isFinite(to.globalAlpha) ? to.globalAlpha : 1; const was = to.globalAlpha;
    to.save();
    try {
      if (!gl) { to.lineCap = 'butt'; to.setLineDash([]); }
      drawSwings(L, now, find); drawRings(L, now, view); drawParts(L, now, view); drawBolts(L, now);
    } finally { to.restore(); to.globalAlpha = was; ctx = null; }
  }

  // ---- what the server says ----
  const world = layer(260, 24);
  const texts = [];      // your last hits: { at, x, y, used }
  let owed = 0, owedAt = -1e9, kills = null, quiet = 0, lastX = null, lastY = null, step = 0, beastAt = -1e9;
  function victimAt(t, G) {
    let best = null, bd = 130;
    for (const p of G.players.values()) { if (p === G.self || p.visible === false) continue; const d = Math.hypot(px(p) - t.x, py(p) - t.y); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  // Your kill count went up: at your last hit that has no kill yet. The number
  // comes before the count; if not, it is waited for.
  function payKills(G, now) {
    while (owed > 0) {
      let t = null; for (const e of texts) if (!e.used && Math.abs(owedAt - e.at) < 400) t = e;
      if (!t) { if (now - owedAt > 250) owed = 0; return; }
      const v = victimAt(t, G), x = v ? px(v) : t.x, y = v ? py(v) : t.y;
      for (const e of texts) if (Math.hypot(e.x - t.x, e.y - t.y) < 130) e.used = true;      // (all hits on that one)
      owed--; killEffect(world, x, y, now);
    }
  }
  function placed(G, x, y, scale, id, owner, now) {
    const me = G.self; if (!me || now < quiet) return false;
    if (owner === me.sid) return true;
    if (cfg.fxPlaceWho === 'self') return false;
    if (id === TRAP && !G.tribe.has(owner)) return false;      // (an enemy's trap isn't pointed out)
    return true;
  }
  function tap(kind, a, now) {
    const G = gd(); if (!G) return;
    const me = G.self, x = a[0], b = a[1];
    if (kind === 'config') { reset(); return; }
    if (kind === 'spawn') { if (b) { reset(); quiet = now + 1000; } return; }
    if (!me) return;
    if (kind === 'attack') {
      if (!cfg.fxSwing || !WEAPON[a[2]]) return;
      const p = G.players.get(x); if (!p || (p !== me && cfg.fxSwingWho !== 'all')) return;
      if (p !== me && p.skinIndex === BUSH && !G.tribe.has(p.sid)) return;      // (hiding as a bush stays hidden)
      swingEffect(world, p.sid, a[2], !!b, p.weaponVariant, now);
    } else if (kind === 'move' && Array.isArray(x)) {
      for (let i = 0; i + 3 < x.length; i += 4) if (x[i] === me.sid) {
        const d = lastX == null ? 0 : Math.hypot(x[i + 1] - lastX, x[i + 2] - lastY); lastX = x[i + 1]; lastY = x[i + 2]; step = d > 400 ? 0 : d;
        if (d > 400) quiet = now + 700;      // a teleport: everything around is new
        break;
      }
    } else if (kind === 'text') {
      if (!cfg.fxKill || !(a[2] > 0) || !Number.isFinite(x) || !Number.isFinite(b)) return;
      if (texts.length > 23) texts.shift();
      texts.push({ at: now, x, y: b, used: false }); if (owed) payKills(G, now);
    } else if (kind === 'property' && x === 'kills' && Number.isFinite(b)) {
      const up = kills == null ? 1 : b - kills; kills = b;
      if (!cfg.fxKill || !(up > 0) || !(b > 0)) return;
      owed = Math.min(4, owed + up); owedAt = now; payKills(G, now);
    } else if (kind === 'objectKilled') {
      const o = cfg.fxBreak && G.objects.get(x); if (o && o.id >= 0 && near(G, o)) breakEffect(world, o.x, o.y, o.scale, o.id, now);
    } else if (kind === 'objectsKilled') {
      if (!cfg.fxBreak) return;      // all of someone's buildings go: the ones on screen, a few of them
      let n = 0; for (const o of G.objects.values()) if (o.owner === x && o.id >= 0 && near(G, o)) { breakEffect(world, o.x, o.y, o.scale, o.id, now); if (++n >= 12) break; }
    } else if (kind === 'objectsLoad' && cfg.fxPlace && Array.isArray(x) && x.length % 8 === 0) {
      // The same message brings new buildings and ones you walk up to. Those come
      // in at the edge of what the server shows, outside the screen.
      let n = 0; const m = 90 + 1.5 * step, mx = px(me), my = py(me);
      for (let i = 0; i + 7 < x.length && n < 8; i += 8) {
        const id = x[i + 6], s = x[i + 4]; if (!(id >= 0) || G.objects.has(x[i])) continue;
        if (Math.abs(x[i + 1] - mx) - s > SEE_X - m || Math.abs(x[i + 2] - my) - s > SEE_Y - m) continue;
        if (placed(G, x[i + 1], x[i + 2], s, id, x[i + 7], now)) { placeEffect(world, x[i + 1], x[i + 2], s, now); n++; }
      }
    }
  }
  const near = (G, o) => Math.abs(o.x - px(G.self)) < SEE_X && Math.abs(o.y - py(G.self)) < SEE_Y;
  function reset() { wipe(world); world.until = 0; texts.length = 0; owed = 0; kills = null; quiet = 0; lastX = lastY = null; step = 0; }
  // an animal you killed: gamedata.js works it out from your hit
  function beasts(G, now) {
    const at = G.wxp ? G.wxp.killAt : -1e9; if (at === beastAt) return; beastAt = at;
    if (!cfg.fxKill || !cfg.fxKillAnimals || now - at > 300) return;
    let t = null; for (const e of texts) if (Math.abs(e.at - at) < 30) t = e;
    if (t && !t.used) { t.used = true; killEffect(world, t.x, t.y, now); }
  }

  // ---- in the game's frame ----
  const any = () => !!(cfg.fxKill || cfg.fxSwing || cfg.fxBreak || cfg.fxPlace);
  let hookedAt = -1e9, list = null, G0 = null, failed = false;
  const at = { x: 0, y: 0, dir: 0, scale: 35 }, view = { l: 0, t: 0, r: 0, b: 0 };
  function findLive(sid) {
    for (const p of list) {
      if (!p || p.sid !== sid || p.isPlayer === false) continue;
      if (!p.visible || p.invisible || !Number.isFinite(p.x)) return null;
      const aim = G0.self && sid === G0.self.sid && !p.lockDir && window.__mmcAim ? window.__mmcAim() : null;
      at.x = p.x; at.y = p.y; at.dir = aim != null ? aim : p.dir || 0; at.scale = p.scale || 35; return at;
    }
    return null;
  }
  const see = (l, t, w, h) => { view.l = l - 60; view.t = t - 60; view.r = l + w + 60; view.b = t + h + 60; };
  window.__mmcEffects = function (c, camX, camY, players) {
    if (failed || !any()) return;
    try {
      const now = performance.now(), G = gd(); hookedAt = now;
      if (!G) return;
      if (owed) payKills(G, now); beasts(G, now);
      if (idle(world, now) || !shown() || !c || !Array.isArray(players)) return;
      const v = G.viewport, k = v && v.scale > 0 ? v.scale : 1; list = players; G0 = G;
      see(camX, camY, innerWidth / k, innerHeight / k);
      paint(world, c, camX, camY, view, findLive, now);
    } catch (e) {
      failed = true;      // never break the game's frame: the overlay takes over
      try { console.warn('[MooMoo Client] effects in the game failed, using the overlay:', e && e.message); } catch (x) { /* */ }
    } finally { list = G0 = null; }
  };

  // ---- the overlay, only if the game never calls ----
  let over = null;
  const drop = () => { if (over) { over.remove(); over = null; } };
  function sized(c) { const d = devicePixelRatio || 1, W = Math.round(innerWidth * d), H = Math.round(innerHeight * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return d; }
  function findMine(sid) {      // (other players' facing is only known in the game's own frame)
    const p = G0.self, aim = window.__mmcAim && window.__mmcAim(); if (!p || sid !== p.sid || !p.alive || aim == null) return null;
    at.x = p.x; at.y = p.y; at.dir = aim; at.scale = p.scale || 35; return at;
  }
  let lastRun = 0;
  function frame() {
    const now = performance.now();
    if (!any() || (!failed && now - hookedAt < 300)) { drop(); return; }
    if (now - lastRun < 4) return; lastRun = now;
    const G = gd(); if (!G || !G.self || !G.camera || !G.viewport) { drop(); return; }
    if (owed) payKills(G, now); beasts(G, now);
    if (idle(world, now) || !shown() || !document.body) { drop(); return; }
    if (!over) { over = document.createElement('canvas'); over.id = 'mmcEffects'; over.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:98'; document.body.appendChild(over); }
    const d = sized(over), c = over.getContext('2d'), k = G.viewport.scale, l = G.camera.x - innerWidth / 2 / k, t = G.camera.y - innerHeight / 2 / k;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, over.width, over.height); c.setTransform(d * k, 0, 0, d * k, 0, 0);
    G0 = G; see(l, t, innerWidth / k, innerHeight / k);
    try { paint(world, c, l, t, view, findMine, now); } finally { G0 = null; }
  }

  // ---- Preview (the button on each card): in the middle of the window, over the menu ----
  let demo = null;
  function endDemo() { if (demo) { clearInterval(demo.timer); demo.c.remove(); demo = null; } }
  function preview(what) {
    endDemo();
    const L = layer(80, 4), c = document.createElement('canvas'), now = performance.now();
    c.id = 'mmcEffectsPreview'; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483647';
    if (what === 'kill') killEffect(L, 0, 0, now); else if (what === 'break') breakEffect(L, 0, 0, 50, 3, now);
    else if (what === 'place') placeEffect(L, 0, 0, 50, now); else if (what === 'swing') swingEffect(L, 0, 4, false, 1, now); else return;
    (document.body || document.documentElement).appendChild(c);
    const me = { x: 0, y: 0, dir: -Math.PI / 2, scale: 35 }, all = { l: -1e4, t: -1e4, r: 1e4, b: 1e4 };
    demo = { c, timer: setInterval(() => {
      const t = performance.now(); if (t >= L.until) { endDemo(); return; }
      const d = sized(c), g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(d, 0, 0, d, 0, 0);
      try { paint(L, g, -innerWidth / 2, -innerHeight / 2, all, () => me, t); } catch (e) { endDemo(); }
    }, 12) };
  }

  // ---- settings, live ----
  const OWNER = { fxKill: 'kill', fxSwing: 'swing', fxBreak: 'break', fxPlace: 'place' };
  const apply = () => { window[TAP] = any() ? tap : null; if (!any()) { reset(); drop(); } };
  window.addEventListener('message', (e) => {
    const d = e.source === window && e.data; if (!d) return;
    if (d.__mmc === 'fx-test') { preview(d.what); return; }
    if (d.__mmc !== 'cfg' || typeof d.key !== 'string' || !d.key.startsWith('fx')) return;
    cfg[d.key] = d.value;
    if (OWNER[d.key]) { if (!d.value) { wipe(world, OWNER[d.key]); if (d.key === 'fxKill') { texts.length = 0; owed = 0; } } apply(); }
  });
  window[KEY] = { world, count: () => [world.parts, world.rings, world.bolts, world.swings].map((l) => l.filter((e) => e.owner).length) };
  apply();
  const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
  hooks.add(frame);
};
