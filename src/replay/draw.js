'use strict';
// Match Replay: draws one moment of a match the way the game draws it (sizes,
// colours and layers are the game's), at any zoom. No playback logic in here.
(function (root) {
  // (the river: 724 wide, up to 75 more as the water moves; the sand is always 838 across)
  const MAP = 14400, SNOW = 2400, RIVER = 724 + 36, SAND = (724 + 114) / 2, OUT = '#525252', DARK = '#3d3f42', TAU = Math.PI * 2;
  const SKINS = ['#bf8f54', '#cbb091', '#896c4b', '#fadadc', '#ececec', '#c37373', '#4c4c4c', '#ecaff7', '#738cc3', '#8bc373'];
  const TIER = ['', '_g', '_d', '_r', '_e'], TIER_NAME = ['', 'Gold', 'Diamond', 'Ruby', 'Emerald'];
  // [picture, name, length, width, x offset, y offset, swing ms, drawn above the hands]
  const WEAPONS = [['hammer_1', 'Tool Hammer', 140, 140, -3, 18, 300], ['axe_1', 'Hand Axe', 140, 140, 3, 24, 400], ['great_axe_1', 'Great Axe', 140, 140, -8, 25, 400], ['sword_1', 'Short Sword', 130, 210, -8, 46, 300],
    ['samurai_1', 'Katana', 130, 210, -8, 59, 300], ['spear_1', 'Polearm', 130, 210, -8, 53, 700], ['bat_1', 'Bat', 110, 180, -8, 53, 300], ['dagger_1', 'Daggers', 110, 110, 18, 0, 100], ['stick_1', 'Stick', 140, 140, 3, 24, 400],
    ['bow_1', 'Hunting Bow', 120, 120, -6, 0, 0], ['great_hammer_1', 'Great Hammer', 140, 140, -9, 25, 400], ['shield_1', 'Wooden Shield', 120, 120, 6, 0, 0], ['crossbow_1', 'Crossbow', 120, 120, -4, 0, 0, 1], ['crossbow_2', 'Repeater Crossbow', 120, 120, -4, 0, 0, 1],
    ['grab_1', 'McGrabby', 130, 210, -8, 53, 700], ['musket_1', 'Musket', 205, 205, 25, 0, 0, 1]];
  const ITEMS = ['apple', 'cookie', 'cheese', 'wood_wall', 'stone_wall', 'castle_wall', 'spikes', 'greater_spikes', 'poison_spikes', 'spinning_spikes', 'windmill', 'faster_windmill', 'power_mill', 'mine', 'sapling', 'pit_trap', 'boost_pad', 'turret', 'platform', 'healing_pad', 'spawn_pad', 'blocker', 'teleporter'];
  // how large an accessory is and how far behind the middle of its player (capes: 90, and no further than all of them)
  const WORN = { 11: [97, 25], 12: [105, 18], 13: [138, 22], 14: [115, 20], 15: [95, 15], 17: [80, 12], 18: [178, 26], 19: [138, 22], 20: [95, 20], 21: [178, 26] };
  const FLAT = new Set([15, 16, 18, 19, 20, 21, 22]);               // walked on: under the players
  // how much larger or smaller than its body the game draws a building's picture
  const PAD = { 6: -23, 7: -23, 8: -23, 9: -23, 10: 25, 11: 25, 12: 25 };
  const SPIN = { 9: 0.003, 10: 0.0016, 11: 0.0025, 12: 0.005 };     // turns, radians a ms
  // held in the hand: how far a building's picture begins behind the edge of whoever holds it, and how large the building is
  const HOLD = [[22, 15], [27, 15], [27, 15], [50, 20], [50, 20], [52, 20], [49, 8], [52, 8], [52, 8], [52, 8], [45, 20], [47, 20], [47, 20], [65, 20], [110, 50], [50, 20], [45, 20], [43, 20], [43, 20], [45, 20], [45, 20], [45, 20], [45, 20]];
  const COLORS = { wall: '#a5974c', spike: '#939393', mill: '#a5974c', other: '#cebd5f' };

  function pictures(sets, redraw) {
    const got = new Map(); let open = 0;
    function get(key, plain) {
      let e = got.get(key);
      if (!e) {
        const from = [sets.pack && sets.pack[key], sets.game && sets.game[key], /^(world|items)\//.test(key) ? null : 'https://moomoo.io/img/' + key, sets.builtin && sets.builtin[key]].filter(Boolean);
        got.set(key, e = { img: null });
        open++; const next = () => { const src = from.shift(); if (!src) { open--; return; } const i = new Image(); i.onload = () => { e.img = i; open--; redraw(); }; i.onerror = next; i.src = src; };
        next();
      }
      return e.img || (plain ? get(plain) : null);
    }
    get.waiting = () => open > 0;
    return get;
  }

  root.ReplayDraw = function ReplayDraw(canvas, R, sets, redraw, clear) {
    let g = canvas.getContext('2d', { alpha: !!clear }); const pic = pictures(sets || {}, redraw), E = root.ReplayEngine;
    let W = 0, H = 0, dpr = 1, k = 1, cx = 0, cy = 0, T = 0;
    const p0 = { x: 0, y: 0, d: 0 };
    let look = {};
    const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
    // the health bar, or what the clip editor has for it (o.bar: the client's own bars)
    const under = (o, u, animal, ...a) => { if (o.bar) o.bar(g, u, animal, a[4]); else bar(...a); };
    let alone = false, points = 0;
    let only = null;        // the places that are drawn, if not all of it
    const biome = (y) => (y <= SNOW ? 1 : y >= MAP - SNOW ? 2 : 0);
    // The game's order: pads and traps, players, walls, spikes and rocks, mills, turrets and platforms (players on one after them), bushes and gold, trees.
    const HIGH = new Set([10, 11, 12, 17, 18]);
    const layerOf = (o) => (o.id >= 0 ? (HIGH.has(o.id) ? 2 : FLAT.has(o.id) ? 0 : 1) : o.type === 0 ? 4 : o.type === 2 ? 1 : 3);
    const layers = [[], [], [], [], []];
    for (const o of R.objects) layers[layerOf(o)].push(o);
    const X = (x) => (x - cx) * k + W / 2, Y = (y) => (y - cy) * k + H / 2;
    // (the client's Structure Animation Speed)
    const spin = (o) => { const v = SPIN[o.id], n = o.id === 9 ? 'spinSpikes' : 'spinMills', by = Number(look[n + 'Speed']); return v ? v * (look.structAnim && look[n] && by >= 0 && by <= 5 ? by : 1) : 0; };
    const inView = (x, y, r) => { const a = X(x), b = Y(y), q = r * k; return a > -q && b > -q && a < W + q && b < H + q && (!only || only.some((s) => a > s[0] - q && b > s[1] - q && a < s[0] + s[2] + q && b < s[1] + s[3] + q)); };

    function circle(x, y, r, fill, line) { g.beginPath(); g.arc(x, y, r, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = OUT; g.lineWidth = line; g.stroke(); } }
    function star(points, outer, inner) { g.beginPath(); for (let i = 0; i < points * 2; i++) { const r = i % 2 ? inner : outer, a = (i / points) * Math.PI; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }
    // (each bulge of a bush is a little different in the game, by chance)
    function bush(s) { let i = -Math.PI / 2; g.beginPath(); g.moveTo(0, -s * 0.7); for (let c = 0; c < 6; c++) { const a = i + Math.PI / 6, z = i + Math.PI / 3; g.quadraticCurveTo(Math.cos(a) * s * 1.1, Math.sin(a) * s * 1.1, Math.cos(z) * s * 0.7, Math.sin(z) * s * 0.7); i = z; } g.closePath(); }
    // own shapes, for pictures the client has no copy of
    function resource(o, b) {
      const s = o.scale;
      g.lineJoin = 'round'; g.lineWidth = 5.5; g.strokeStyle = OUT;
      if (o.type === 0) { const n = points || (R.pointsOf && R.pointsOf(o)) || (o.sid % 2 ? 7 : 5); star(n, s, s * 0.7); g.fillStyle = b === 1 ? '#e3f1f4' : '#9ebf57'; g.fill(); g.stroke(); star(n, s * 0.5, s * 0.35); g.fillStyle = b === 1 ? '#ffffff' : '#b4db62'; g.fill(); }
      else if (o.type === 1 && b === 2) { star(6, s * 0.71, s * 0.3); g.fillStyle = '#606060'; g.fill(); g.stroke(); circle(0, 0, s * 0.55, '#89a54c', 5.5); circle(0, 0, s * 0.3, '#a5c65b'); }
      else if (o.type === 1) { bush(s); g.fillStyle = b === 1 ? '#e3f1f4' : '#89a54c'; g.fill(); g.stroke(); for (let i = 0; i < 4; i++) circle(Math.cos(i * 1.57) * s * 0.36, Math.sin(i * 1.57) * s * 0.36, 11, b === 1 ? '#6a64af' : '#c15555'); }
      else { star(3, s, s); const rock = o.type === 2; g.fillStyle = rock ? (b === 2 ? '#938d77' : '#939393') : '#e0c655'; g.fill(); g.stroke(); star(3, s * 0.55, s * 0.65); g.fillStyle = rock ? (b === 2 ? '#b2ab90' : '#bcbcbc') : '#ebdca3'; g.fill(); }
    }
    function building(o) {
      const s = o.scale, id = o.id;
      g.lineJoin = 'round'; g.lineWidth = 5.5; g.strokeStyle = OUT;
      if (id >= 6 && id <= 9) { star(id === 6 ? 5 : 6, s, s * 0.6); g.fillStyle = id === 8 ? '#7b935d' : COLORS.spike; g.fill(); g.stroke(); circle(0, 0, s * 0.5, '#a5974c', 5.5); circle(0, 0, s * 0.3, '#c9b758'); }
      else if (id >= 3 && id <= 5) { star(id === 5 ? 4 : 3, s, s * 0.9); g.fillStyle = id === 3 ? COLORS.wall : id === 4 ? '#939393' : '#83898e'; g.fill(); g.stroke(); }
      else if (FLAT.has(id)) { g.beginPath(); g.rect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6); g.fillStyle = COLORS.other; g.fill(); g.stroke(); }
      else circle(0, 0, s, COLORS.other, 5.5);
    }
    const packed = (name) => !!(sets && sets.pack && sets.pack['world/' + name + '.png']);
    function drawObject(o, t) {
      if (o.from > t || o.to <= t || !inView(o.x, o.y, o.scale * 1.6)) return;
      const b = biome(o.y), px = o.scale * k;
      if (px < 2.2) { g.fillStyle = o.id >= 0 ? '#8a7a45' : o.type === 0 ? '#86a648' : o.type === 1 ? '#6f8d3e' : o.type === 3 ? '#e0c655' : '#8f8f8f'; g.fillRect(X(o.x) - 1.2, Y(o.y) - 1.2, 2.6, 2.6); return; }
      const by = alone ? [0, 0] : E.pushAt(R, o, t);
      g.save(); g.translate(X(o.x + by[0]), Y(o.y + by[1])); g.scale(k, k);
      let im, size;
      if (o.id >= 0) {
        const tu = R.turrets.get(o);
        let d = o.dir + spin(o) * t;
        if (tu) { const i = E.last(tu.t, t); if (i >= 0) d = tu.d[i]; }
        const seen = SPIN[o.id] && R.turnOf ? R.turnOf(o, t) : null; if (seen != null) d += seen;
        g.rotate(alone ? 0 : d);
        im = pic('items/' + (ITEMS[o.id] || 'x') + '.png'); size = o.scale * 2.5 + 5.5 + (PAD[o.id] || 0);
        if (o.id === 15) g.globalAlpha = 0.6;      // a trap: hidden from others, faint for you
        if (im) g.rotate(Math.PI / 2);
      } else {
        // The game turns each one by chance when the page loads and that isn't in the data: any turn, always the same one
        // (the clip editor reads it from the recording: turnOf).
        const seen = R.turnOf ? R.turnOf(o, t) : null;
        g.rotate(alone ? 0 : seen != null ? seen : (Math.sin(o.sid * 127.1) * 43758.5453 % 1 + 1) % 1 * (Math.PI + 1));
        const n = [['tree', 'tree_snow', 'tree_desert'], ['bush', 'bush_snow', 'cactus'], ['rock', 'rock_snow', 'rock_desert'], ['gold', 'gold', 'gold']][o.type];
        im = n && ((packed(n[b]) && pic('world/' + n[b] + '.png')) || (!(o.type === 1 && b === 2) && packed(n[0]) && pic('world/' + n[0] + '.png')));      // (a texture pack's; otherwise drawn like the game does)
        size = o.scale * 2.1 + 5.5;
      }
      if (im) { const f = size / Math.max(im.naturalWidth, im.naturalHeight); g.drawImage(im, -im.naturalWidth * f / 2, -im.naturalHeight * f / 2, im.naturalWidth * f, im.naturalHeight * f); }
      else if (o.id >= 0) building(o); else resource(o, b);
      g.restore();
    }
    // the swing: a quarter of the time there, the rest back
    function swing(q, t) {
      const i = E.last(q.hits.t, t);
      if (i < 0) return 0;
      const ms = (WEAPONS[q.hits.weapon[i]] || [])[6] || 0, f = (t - q.hits.t[i]) / ms, go = f + 3.5 / ms;      // (it starts with a whole frame, so half of one ahead, and loses that where it turns back)
      if (!(f < 1)) return 0;
      const far = q.hits.hit[i] ? -Math.PI / 2 : -Math.PI;
      return go < 0.25 ? far * go * 4 : far * Math.min(1, 1 - (f - 0.25) / 0.75);
    }
    // Where someone's weapon is while it swings, as small places along it on the screen: [[x, y, w, h]].
    // (which frame a swing began on isn't known, so it can be a few degrees off: the clip editor redraws all of it then)
    const shapes = new Map(), CELL = 12;
    function shape(im) {      // the parts of a picture that have something in them: [[x, y]], from 0 to 1
      if (!shapes.has(im)) {
        const c = new OffscreenCanvas(CELL, CELL), x = c.getContext('2d', { willReadFrequently: true }), l = []; x.drawImage(im, 0, 0, CELL, CELL);
        const d = x.getImageData(0, 0, CELL, CELL).data; for (let i = 0; i < CELL * CELL; i++) if (d[i * 4 + 3] > 8) l.push([(i % CELL + 0.5) / CELL, (Math.floor(i / CELL) + 0.5) / CELL]);
        shapes.set(im, l);
      }
      return shapes.get(im);
    }
    function swinging(q, pos, t) {
      const L = q.look.at(t), w = WEAPONS[L.weapon], i = E.last(q.hits.t, t); if (!w || L.build >= 0 || i < 0 || t - q.hits.t[i] > ((WEAPONS[q.hits.weapon[i]] || [])[6] || 0)) return [];
      const im = weapon(L, w); if (!im) return [];
      // (on its way out it is the fastest: there where it is a frame earlier and later too)
      const z = Math.max(w[2], w[3]) / CELL / 2 + 14, first = t - q.hits.t[i] < w[6] * 0.3 + 8;
      return (first ? [-9, 0, 9] : [0]).flatMap((late) => { const a = pos.d + swing(q, t + late), c = Math.cos(a), n = Math.sin(a); return shape(im).map(([u, v]) => { const x = q.scale + w[4] + (u - 0.5) * w[2], y = w[5] + (v - 0.5) * w[3]; return [X(pos.x + x * c - y * n) - z * k, Y(pos.y + x * n + y * c) - z * k, 2 * z * k, 2 * z * k]; }); });
    }
    const weapon = (L, w) => pic('weapons/' + w[0] + (TIER[L.tier] || '') + '.png', L.tier > 0 ? 'weapons/' + w[0] + '.png' : null);
    function drawPlayer(q, pos, t) {
      const L = q.look.at(t), s = q.scale, w = WEAPONS[L.weapon], hold = L.build >= 0;
      g.save(); g.translate(X(pos.x), Y(pos.y)); g.scale(k, k);
      if (s * k < 5) { const z = 5 / (s * k); g.scale(z, z); circle(0, 0, s, q.me ? '#7ee559' : SKINS[q.skin] || SKINS[0], 14); g.restore(); return; }
      g.rotate(pos.d + swing(q, t));
      const acc = L.acc > 0 && pic('accessories/access_' + L.acc + '.png');
      if (acc) { const [z, back] = WORN[L.acc] || [90, 0]; g.drawImage(acc, -20 - back - z / 2, -z / 2, z, z); }
      const tool = () => { const im = weapon(L, w); if (im) g.drawImage(im, s + w[4] - w[2] / 2, w[5] - w[3] / 2, w[2], w[3]); };
      if (!hold && w && !w[7]) tool();
      const skin = SKINS[q.skin] || SKINS[0], a = Math.PI / 4;
      circle(Math.cos(a) * s, Math.sin(a) * s, 14, skin, 5.5); circle(Math.cos(a) * s, -Math.sin(a) * s, 14, skin, 5.5);
      if (!hold && w && w[7]) tool();
      if (hold) { const im = pic('items/' + (ITEMS[L.build] || 'x') + '.png'); if (im) { const h = HOLD[L.build] || [45, 20], z = h[0] * 2.5 + 5.5 + (PAD[L.build] || 0); g.save(); g.translate(s - h[1] + z / 2, 0); g.rotate(Math.PI / 2); g.drawImage(im, -z / 2, -z / 2, z, z); g.restore(); } }
      circle(0, 0, s, skin, 5.5);
      if (L.hat > 0) {
        g.rotate(Math.PI / 2);
        const h = pic('hats/hat_' + L.hat + '.png'); if (h) g.drawImage(h, -60, -60, 120, 120);
        if (L.hat === 11 || L.hat === 14 || L.hat === 53) { const top = pic('hats/hat_' + L.hat + '_top.png'); if (top) g.drawImage(top, -60, -60, 120, 120); }
      }
      g.restore();
    }
    function words(s, x, y, size, fill) { g.font = size + 'px "Hammersmith One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = Math.max(2.5, size * 0.27); g.strokeStyle = DARK; g.strokeText(s, x, y); g.fillStyle = fill; g.fillText(s, x, y); }
    // the name as the game writes it: [team:clan] name, a crown for a leader
    function label(q, L, x, y, size, color) {
      const parts = [], font = (s) => s + 'px "Hammersmith One", sans-serif', tag = L.team || q.clan;
      if (tag) { const same = L.team === q.clan; if (same) parts.push(['[' + q.clan + '] ', '#ffd34d', 0.7]); else { parts.push(['[' + (L.team || 'solo') + (q.clan ? ':' : '] '), '#fff', 0.7]); if (q.clan) parts.push([q.clan, '#ffd34d', 0.7], ['] ', '#fff', 0.7]); } }
      parts.push([q.name || 'unknown', '#fff', 1]);
      const wide = parts.map(([s, , z]) => { g.font = font(size * z); return g.measureText(s).width; }), all = wide.reduce((a, b) => a + b, 0);
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 8 * k; g.strokeStyle = DARK;
      let at = x - all / 2; parts.forEach(([s, c, z], i) => { g.font = font(size * z); g.strokeText(s, at, y); g.fillStyle = i === parts.length - 1 && color ? color : c;      // (Name Colours: only the name, not the tag)
        g.fillText(s, at, y); at += wide[i]; });
      if (L.leader) { const im = pic('icons/crown.png'); if (im) g.drawImage(im, x - all / 2 - 65 * k, y - 35 * k, 60 * k, 60 * k); }
    }
    function box(x, y, w, h, r, c) { if (w <= 0) return; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); g.fillStyle = c; g.fill(); }
    function bar(pos, scale, hp, max, good) {
      if (!(hp > 0) || k < 0.16) return;
      const x = X(pos.x) - 50 * k, y = Y(pos.y + scale + 34);
      box(x - 4.5 * k, y, 109 * k, 17 * k, 8 * k, DARK); box(x, y + 4.5 * k, 100 * k * Math.min(1, hp / max), 8 * k, 7 * k, good ? '#8ecc51' : '#cc5151');
    }

    function ground() {
      const c = (k, d) => (look.mapColors ? hex(look[k], d) : d);
      g.fillStyle = c('mapGrass', '#b6db66'); g.fillRect(0, 0, W, H);
      const band = (y0, y1, f) => { const a = Math.max(0, Y(y0)), b = Math.min(H, Y(y1)); if (b > a) { g.fillStyle = f; g.fillRect(0, a, W, b - a); } };
      band(-1e6, SNOW, c('mapSnow', '#ffffff')); band(MAP - SNOW, 1e6, c('mapDesert', '#dbc666'));
      band(MAP / 2 - SAND, MAP / 2 + SAND, c('mapBank', '#dbc666')); const wet = R.water ? R.water(T) : RIVER; band(MAP / 2 - wet / 2, MAP / 2 + wet / 2, c('mapRiver', '#91b2db'));
      if (k > 0.3 && !look.hideGrid) {
        const step = 60 * k; g.strokeStyle = 'rgba(0,0,0,.06)'; g.lineWidth = Math.max(1, 4 * k); g.beginPath();
        for (let x = ((W / 2 - cx * k) % step + step) % step; x < W; x += step) { g.moveTo(x, 0); g.lineTo(x, H); }
        for (let y = ((H / 2 - cy * k) % step + step) % step; y < H; y += step) { g.moveTo(0, y); g.lineTo(W, y); }
        g.stroke();
      }
    }
    function trail(q, t) {
      const tr = q.track, from = Math.max(0, E.last(tr.t, t - 15000));
      g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(2, 5 * k); g.strokeStyle = 'rgba(255,255,255,.75)';
      g.beginPath(); let pen = false, lx = 0, ly = 0;
      for (let i = from; i < tr.t.length && tr.t[i] <= t; i++) {
        const jump = pen && Math.hypot(tr.x[i] - lx, tr.y[i] - ly) > 500;
        if (!pen || jump) g.moveTo(X(tr.x[i]), Y(tr.y[i])); else g.lineTo(X(tr.x[i]), Y(tr.y[i]));
        pen = true; lx = tr.x[i]; ly = tr.y[i];
      }
      if (pen) { tr.at(t, p0); g.lineTo(X(p0.x), Y(p0.y)); }
      g.stroke();
    }

    // o: { x, y, scale (screen px per world unit), follow, trail, screen, names, marks }
    // The clip editor also gives: place(unit, isAnimal) -> { x, y, d } (where the overlay mods have them), bars, noTexts,
    // look: the client's settings for map, name and health bar colours, spots: null (all of it) or the only places to draw, [[x, y, w, h]]
    function draw(t, o) {
      dpr = root.devicePixelRatio || 1; W = canvas.clientWidth; H = canvas.clientHeight;
      const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingQuality = 'high';
      T = t; k = o.scale; cx = o.x; cy = o.y; look = o.look || {};
      only = o.spots || null;
      if (o.labels) g.clearRect(0, 0, W, H);      // only names, bars and the dark edges, see-through
      if (!o.spots) { scene(t, o); return; }
      g.clearRect(0, 0, W, H); if (!o.spots.length) return;
      // (on whole pixels: a half covered one would get too little of the night)
      const px = g.getTransform().a, on = (v) => Math.round(v * px) / px;
      g.save(); g.beginPath(); for (const s of o.spots) { const a = on(s[0]), b = on(s[1]); g.rect(a, b, on(s[0] + s[2]) - a, on(s[1] + s[3]) - b); } g.clip(); scene(t, o); g.restore();
    }
    function scene(t, o) {
      if (!o.labels) ground();
      const here = [];
      for (const q of R.players) if (q.track.seenAt(t) && q.hp.at(t) > 0) { const pos = (o.place && o.place(q, false)) || q.track.at(t, { x: 0, y: 0, d: 0 }); if (inView(pos.x, pos.y, 160)) here.push([q, pos, q.look.at(t)]); }
      const beasts = [];
      for (const b of R.animals) if (b.track.seenAt(t) && b.hp.at(t) > 0) { const pos = (o.place && o.place(b, true)) || b.track.at(t, { x: 0, y: 0, d: 0 }), kind = R.kinds.get(b.type) || { scale: 60, src: '', mlt: 1, health: 100 }; if (inView(pos.x, pos.y, kind.scale * 2)) beasts.push([b, pos, kind]); }
      if (!o.labels) things(t, o, here, beasts);
      signs(t, o, here, beasts);
    }
    function things(t, o, here, beasts) {
      for (const x of layers[0]) drawObject(x, t);
      if (o.follow && o.trail) trail(o.follow, t);
      for (const x of here) if (!(x[2].layer > 0)) drawPlayer(x[0], x[1], t);
      for (const [b, pos, kind] of beasts) {
        const s = kind.scale * 1.2 * (kind.mlt || 1), im = kind.src && pic('animals/' + kind.src + '.png');
        g.save(); g.translate(X(pos.x), Y(pos.y)); g.scale(k, k); g.rotate(pos.d - Math.PI / 2); void b;
        if (im) g.drawImage(im, -s, -s, s * 2, s * 2); else circle(0, 0, kind.scale, '#b9856b', 5.5);
        g.restore();
      }
      for (const x of layers[1]) drawObject(x, t);
      for (const s of R.shots) {
        const age = t - s.t;
        if (age < 0) break;
        if (age > s.ms) continue;
        const x = s.x + Math.cos(s.dir) * s.speed * age, y = s.y + Math.sin(s.dir) * s.speed * age;
        if (!inView(x, y, 90)) continue;
        g.save(); g.translate(X(x), Y(y)); g.scale(k, k); g.rotate(s.dir);
        const im = s.type === 1 || s.type === 4 ? null : pic('weapons/' + (s.type === 5 ? 'bullet_1' : 'arrow_1') + '.png');
        if (im) { const z = s.type === 5 ? 160 : 103; g.drawImage(im, -z / 2, -z / 2, z, z); } else circle(0, 0, 10, '#939393', 5.5);
        g.restore();
      }
      for (const x of layers[2]) drawObject(x, t);
      for (const x of here) if (x[2].layer > 0) drawPlayer(x[0], x[1], t);
      for (const x of layers[3]) drawObject(x, t);
      for (const x of layers[4]) drawObject(x, t);
      // past the edge of the map, then the game's own evening tint
      g.fillStyle = 'rgba(0,0,0,.35)'; const l = X(0), r = X(MAP), u = Math.max(0, Y(0)), d = Math.min(H, Y(MAP));
      if (u > 0) g.fillRect(0, 0, W, u); if (d < H) g.fillRect(0, d, W, H - d); if (l > 0) g.fillRect(0, u, l, d - u); if (r < W) g.fillRect(r, u, W - r, d - u);
      g.fillStyle = 'rgba(0,0,70,.35)'; g.fillRect(0, 0, W, H);
    }
    function signs(t, o, here, beasts) {
      const mine = R.me && R.me.look.at(t).team;
      if (o.screen && R.me && 1080 * k < H * 0.96) { R.me.track.at(t, p0); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5; g.setLineDash([8, 6]); g.strokeRect(X(p0.x - 960), Y(p0.y - 540), 1920 * k, 1080 * k); g.setLineDash([]); }
      if (o.follow) {
        const q = o.follow, seen = q.track.seenAt(t) && q.hp.at(t) > 0;
        q.track.at(t, p0);
        if (!seen) { g.globalAlpha = 0.4; drawPlayer(q, { x: p0.x, y: p0.y, d: p0.d }, t); g.globalAlpha = 1; words(E.last(q.track.t, t) < 0 ? 'first seen here later' : 'last seen here', X(p0.x), Y(p0.y) + Math.max(14, 60 * k), 14, '#fff'); }
        g.strokeStyle = '#7ee559'; g.lineWidth = 2.5; g.beginPath(); g.arc(X(p0.x), Y(p0.y), Math.max(11, (q.scale + 22) * k), 0, TAU); g.stroke();
      }
      if (o.names || o.bars || o.labels) {
        for (const [q, pos, L] of here) {
          const good = q.me || (!!mine && L.team === mine), size = Math.max(11, Math.min(34, 30 * k)), who = q.me ? 'Self' : good ? 'Team' : 'Enemy';
          g.globalAlpha = look.nameAlphaOn ? Math.max(0, Math.min(1, look['nameAlpha' + who] / 100)) : 1;
          if (o.names && o.look) label(q, L, X(pos.x), Y(pos.y) - (q.scale + 34) * k, 30 * k, look.nameColors ? hex(look['name' + who + 'Color'], '') : '');
          else if (o.names) words((L.team ? '[' + L.team + '] ' : '') + (q.name || 'unknown'), X(pos.x), Y(pos.y) - Math.max(16, (q.scale + 34) * k), size, '#fff');
          g.globalAlpha = 1;
          if (o.bars !== false || o.bar) under(o, q, false, pos, q.scale, q.hp.at(t), q.maxHp || 100, good);
        }
        if (o.names && o.look) for (const [, pos, kind] of beasts) if (kind.name && !kind.boss && !/^(cow|pig|sheep)/i.test(kind.name)) label({ name: kind.name }, {}, X(pos.x), Y(pos.y) - (kind.scale + 34) * k, 30 * k, '');
        if (o.bars !== false) for (const [b, pos, kind] of beasts) under(o, b, true, pos, kind.scale, b.hp.at(t), kind.health || 100, false);
      }
      if (look.vignette > 0 && look.visualsOn !== false) {
        const v = g.createRadialGradient(0, 0, 0, 0, 0, 1); v.addColorStop(0.45, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${Math.min(1, look.vignette)})`);
        g.save(); g.translate(W / 2, H / 2); g.scale(W * Math.SQRT1_2, H * Math.SQRT1_2); g.fillStyle = v; g.fillRect(-1, -1, 2, 2); g.restore();
      }
      // the numbers of whoever you follow (yours otherwise)
      const texts = o.noTexts ? [] : E.numbers(R, o.follow);
      for (let i = last(texts, t); i >= 0; i--) {
        const x = texts[i], age = t - x.t;
        if (age > 500 || k < 0.16) break;
        words(String(Math.round(Math.abs(x.v))), X(x.x), Y(x.y - 0.18 * age), Math.max(13, Math.min(60, 50 * k)), x.v >= 0 ? '#fff' : '#8ecc51');
      }
      for (const m of o.marks || []) {
        const now = Math.abs(m.t - t) < 3000, x = X(m.x), y = Y(m.y);
        if (x < -80 || y < -40 || x > W + 80 || y > H + 60) continue;
        g.globalAlpha = now ? 1 : 0.5;
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 5, y - 9, x - 11, y - 13, x - 11, y - 21); g.arc(x, y - 21, 11, Math.PI, 0); g.bezierCurveTo(x + 11, y - 13, x + 5, y - 9, x, y); g.closePath();
        g.fillStyle = m.color; g.fill(); g.strokeStyle = '#1b1d1f'; g.lineWidth = 2; g.stroke(); circle(x, y - 21, 4, '#1b1d1f');
        if (now) words(m.text, x, y - 44, 14, '#fff');
        g.globalAlpha = 1;
      }
    }
    // One thing by itself, unturned, on its ground: size x size pixels, scale of them to a unit. null while its picture is loading.
    function single(o, t, size, scale, colors, n) {
      const c = new OffscreenCanvas(size, size), was = [g, W, H, k, cx, cy, only, look];
      g = c.getContext('2d', { willReadFrequently: true }); W = H = size; k = scale; cx = o.x; cy = o.y; only = null; look = colors || {}; alone = true; points = n || 0;
      try { ground(); drawObject(o, t); g.fillStyle = 'rgba(0,0,70,.35)'; g.fillRect(0, 0, W, H); return pic.waiting() ? null : g.getImageData(0, 0, size, size).data; } finally { [g, W, H, k, cx, cy, only, look] = was; alone = false; points = 0; }
    }
    const times = new Map(), last = (list, t) => { let ts = times.get(list); if (!ts) times.set(list, ts = list.map((x) => x.t)); return E.last(ts, t); };
    return { draw, single, swinging: (q, pos, t, o) => { W = o.w; H = o.h; k = o.scale; cx = o.x; cy = o.y; return swinging(q, pos, t); }, spin: (o, colors) => { const was = look; look = colors || {}; const v = spin(o); look = was; return v; }, turns: (o) => !!SPIN[o.id],
      // a tree the game draws itself has 5 or 7 points: the first one of its size to be drawn decides for all
      starred: (o) => o.id < 0 && o.type === 0 && !packed(['tree', 'tree_snow', 'tree_desert'][biome(o.y)]) && !packed('tree'), toWorld: (x, y) => ({ x: (x - W / 2) / k + cx, y: (y - H / 2) / k + cy }),
      // the player under the pointer
      hit(x, y) { let best = null, bd = 1e9; for (const q of R.players) { if (!q.track.seenAt(T) || !(q.hp.at(T) > 0)) continue; q.track.at(T, p0); const d = Math.hypot(X(p0.x) - x, Y(p0.y) - y); if (d < Math.max(14, q.scale * 1.3 * k) && d < bd) { bd = d; best = q; } } return best; } };
  };
  root.ReplayDraw.SKINS = SKINS;
  root.ReplayDraw.weaponName = (L) => (L.build >= 0 ? (ITEMS[L.build] || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : (TIER_NAME[L.tier] ? TIER_NAME[L.tier] + ' ' : '') + ((WEAPONS[L.weapon] || [])[1] || ''));
  root.ReplayDraw.MAP = MAP;
})(window);
