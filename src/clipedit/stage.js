'use strict';
// The clip editor's stage: a moment of a match drawn again, with the overlay
// mods you pick. The match comes from the data saved with the clip (the same as
// Match Replay's), the ground, players and buildings from replay/draw.js, and
// the mods are the client's own code (keystrokes.js, gamedata.js, hudmods.js),
// given the recorded messages and keys instead of a running game.
//   stage.load({ data, sets, cfg, from, to (ms: the part that is needed) }) -> { duration }
//   over: null (the whole picture) or edit.js 'plan'.over (see-through, to go over the recording); was: the mods' settings while recording
//   stage.mods({ settingKey: value }, over)     stage.frame(ms)
/* global ReplayEngine, ReplayDraw, ClipTurns, stageClock, stageMods */
(function () {
  const { OP, LEN, EACH, parse, build, last } = ReplayEngine;
  const canvas = document.getElementById('gameCanvas');
  let R = null, draw = null, list = [], strings = [], at = 0, time = -1, base = 1e6, cfg = {}, mouse = null, moves = null, held = new Set(), started = false, dirty = () => {};
  const G = () => window[Symbol.for('mmc.gameData')];
  const feed = (kind, ...args) => window[Symbol.for('mmc.gameFeed')](kind, args);
  const S = (i) => (i >= 0 && strings[i] != null ? strings[i] : null);

  // ---- one recorded entry, back to the message or key it was ----
  function key(code, v) {
    const mouseKey = /^M\d$/.test(code);
    if (v) held.add(code); else held.delete(code);
    if (mouseKey) (v === 2 ? document.body : canvas).dispatchEvent(new MouseEvent(v ? 'mousedown' : 'mouseup', { button: Number(code[1]), bubbles: true }));
    else document.body.dispatchEvent(new KeyboardEvent(v ? 'keydown' : 'keyup', { code, bubbles: true, shiftKey: held.has('ShiftLeft') || held.has('ShiftRight'), altKey: held.has('AltLeft') || held.has('AltRight') }));
  }
  function point(x, y) { mouse = { x, y }; window.dispatchEvent(new MouseEvent('mousemove', { clientX: x / view.w * innerWidth, clientY: y / view.h * innerHeight })); }
  function play(e) {
    const d = e.d, p = e.p, op = e.op, n = e.n;
    if (op === OP.PLAYER) { if (d[p + 9] === 1) document.body.classList.add('hud'); feed('spawn', ['p' + d[p], d[p], S(d[p + 1]) || '', d[p + 2], d[p + 3], d[p + 4], d[p + 5], d[p + 6], d[p + 7], d[p + 8]], d[p + 9] === 1); }
    else if (op === OP.MOVES) feed('move', Array.from(d.subarray(p, p + n * 4)), [], []);
    else if (op === OP.LOOK) feed('move', [], [d[p], d[p + 1], d[p + 2], d[p + 3], S(d[p + 4]) || null, d[p + 5], d[p + 6], d[p + 7], d[p + 8], d[p + 9]], []);
    else if (op === OP.GONE) feed('move', [], [], Array.from(d.subarray(p, p + n)));
    else if (op === OP.LEFT) feed('removePlayer', 'p' + d[p]);
    else if (op === OP.HP) feed('health', d[p], d[p + 1]);
    else if (op === OP.ATTACK) feed('attack', d[p], d[p + 1], d[p + 2]);
    else if (op === OP.ANIMALS) { const a = []; for (let i = 0; i < n; i++) { const q = p + i * 7; a.push(d[q], d[q + 1], d[q + 2], d[q + 3], d[q + 4], d[q + 5], null, d[q + 6]); } feed('animals', a, []); }
    else if (op === OP.AGONE) feed('animals', [], Array.from(d.subarray(p, p + n)));
    else if (op === OP.SHOT) feed('projectile', d[p], d[p + 1], d[p + 2], d[p + 3], d[p + 4], d[p + 5], d[p + 6]);
    else if (op === OP.OBJ) { const a = Array.from(d.subarray(p, p + n * 8)); for (let i = 6; i < a.length; i += 8) if (a[i] < 0) a[i] = null; feed('objectsLoad', a); }
    else if (op === OP.OBJDEL) feed('objectKilled', d[p]);
    else if (op === OP.OBJOWNER) feed('objectsKilled', d[p]);
    else if (op === OP.TEXT) feed('text', d[p], d[p + 1], d[p + 2]);
    else if (op === OP.KILLS) feed('property', 'kills', d[p]);
    else if (op === OP.DEATH) { feed('death'); document.body.classList.remove('hud'); }
    else if (op === OP.TURRET) feed('turretShoot', d[p], d[p + 1]);
    else if (op === OP.VALUE) feed('property', S(d[p]), d[p + 1]);
    else if (op === OP.KEY) key(S(d[p]) || '', d[p + 1]);
    else if (op === OP.MOUSE) point(d[p], d[p + 1]);
    else if (op === OP.WHEEL) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: d[p], bubbles: true }));
    else if (op === OP.FPS) window.dispatchEvent(new MessageEvent('message', { source: window, data: { __mmc: 'fps', fps: d[p] } }));
    else if (op === OP.VIEW) { if (d[p] > 0 && d[p + 1] > 0) view = { w: d[p], h: d[p + 1] }; }
    else if (op === OP.RAW) {
      let m; try { m = JSON.parse(S(d[p])); } catch (x) { return; }
      if (!Array.isArray(m) || !Array.isArray(m[1])) return;
      if (m[0] === 'state') known(m[1][0] || {}); else if (m[0] === 'hud') hudAt = m[1]; else if (m[0] === 'bar') barAt = m[1]; else if (['itemCount', 'team', 'store', 'assign', 'property'].includes(m[0])) feed(m[0], ...m[1]);
    }
  }
  let view = { w: innerWidth, h: innerHeight };
  // The editor shows the stage smaller than the game was: it is drawn with only the pixels that are seen.
  let ratio = 0; const real = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => ratio || real.get.call(window) });
  function known(s) {
    const g = G(), me = g.self;
    if (me && Array.isArray(s.weapons)) me.weapons = s.weapons.slice();
    feed('team', s.team == null ? null : s.team);
    for (const sid of s.tribe || []) g.tribe.add(sid);
    document.getElementById('cameraLock').checked = !!s.lock;
    Object.assign(g.itemCounts, s.counts);
    Object.assign(g.wxp.xp, s.xp); Object.assign(g.wxp.res, s.res); Object.assign(g.wxp.tier, s.tier);
  }

  // ---- time ----
  // Going back starts again from a copy of what the mods knew just before the
  // clip, not from the start of the match: a clip can be an hour into one.
  const LEAD = 5000;                    // ms before the clip: reloads, floating numbers and clicks a second
  let from = 0, saved = null, cams = null, camStep = 7;
  // Times in the mods' data (at, reloadAt, shotAt ...) belong to the clock, which only goes forwards: they move along.
  const isTime = (k) => k === 'at' || /At$/.test(k);
  function copy(v, by, time) {
    if (typeof v === 'number') return time ? v + by : v;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => copy(x, by, false));
    const o = {}; for (const k in v) o[k] = copy(v[k], by, k === 'setAt' ? 'all' : time === 'all' || isTime(k)); return o;
  }
  const maps = ['players', 'animals', 'objects', 'bosses'];
  function save() {
    const g = G(), by = -base, x = { at, view: { ...view }, mouse: mouse && { ...mouse }, held: [...held], team: g.selfTeam, me: g.self && g.self.sid, hudAt, barAt, hud: document.body.classList.contains('hud') };
    for (const m of maps) x[m] = [...g[m]].map(([k, v]) => [k, copy(v, by)]);
    x.tribe = [...g.tribe]; x.hats = [...g.ownedHats]; x.counts = { ...g.itemCounts }; x.wxp = copy(g.wxp, by); x.hurt = copy(g.hurt, by);
    return x;
  }
  function restore(x) {
    const g = G(), by = base, me = x.players.find(([k]) => k === x.me);
    if (me) { const e = me[1]; feed('spawn', [e.id, e.sid, e.name, e.x, e.y, 0, e.health, e.maxHealth, e.scale, 0], true); Object.assign(g.self, copy(e, by)); }
    feed('team', x.team);
    for (const m of maps) for (const [k, v] of x[m]) if (m !== 'players' || k !== x.me) g[m].set(k, copy(v, by));
    for (const v of x.tribe) g.tribe.add(v); for (const v of x.hats) g.ownedHats.add(v);
    Object.assign(g.itemCounts, x.counts); Object.assign(g.wxp, copy(x.wxp, by)); Object.assign(g.hurt, copy(x.hurt, by));
    view = { ...x.view }; hudAt = x.hudAt; barAt = x.barAt; at = x.at; for (const c of x.held) key(c, 1);
    if (x.mouse) point(x.mouse.x, x.mouse.y);
    document.body.classList.toggle('hud', x.hud);
  }
  function rewind(whole) {
    base = stageClock.now + 1e5; stageClock.set(base);      // the mods' clock never runs backwards
    window.dispatchEvent(new Event('blur')); held = new Set(); mouse = null;
    const ks = globalThis[Symbol.for('moomoo.standalone.keystrokes.v1')]; if (ks) { ks.enabled = true; ks.resetPeak(); }
    feed('config', { animals: [...R.kinds].map(([id, k]) => ({ id, name: k.name, src: k.src, scale: k.scale, health: k.health, boss: k.boss })) });
    G().hurt.at = -1e9;
    document.body.classList.add('hud');
    at = 0; time = -1; hudAt = barAt = null;
    if (saved && !whole) { stageClock.set(base + from); restore(saved); time = from; }
  }
  const hooks = () => { for (const f of window[Symbol.for('mmc.frameHooks')] || []) f(stageClock.now); };
  function runTo(t) {
    while (at < list.length && list[at].t <= t) { const e = list[at++]; stageClock.set(Math.max(stageClock.now, base + e.t)); play(e); }
    stageClock.set(Math.max(stageClock.now, base + t));
  }
  // Once, after loading: up to the clip, then the way the game's camera went
  // (it follows you a little behind, a bit more each frame), so any moment has
  // its exact place however you got there.
  function prepare(clipFrom, clipTo) {
    saved = null; cams = null; from = Math.max(0, Math.min(R.duration, clipFrom) - LEAD);
    rewind(true); runTo(from);
    if (from > 0 && G().self) saved = save(); else from = 0;
    rewind();
    let fps = 0; for (const e of list) if (e.op === OP.FPS && e.d[e.p] > 0 && (e.t <= clipTo || !fps)) fps = e.d[e.p];
    camStep = 1000 / Math.max(40, Math.min(250, fps || 144));
    const n = Math.ceil((Math.min(R.duration, clipTo) - from) / camStep) + 2, blend = Math.min(1, 0.01 * camStep), lock = document.getElementById('cameraLock');
    const xy = new Float32Array(n * 2); let who = null, x = 0, y = 0;
    for (let i = 0; i < n; i++) {
      runTo(from + i * camStep);
      const me = G().self;
      if (me) { G().sample(me, stageClock.now); if (me !== who || (lock.checked && me.alive)) { who = me; x = me.x; y = me.y; } else { x += (me.x - x) * blend; y += (me.y - y) * blend; } }
      xy[i * 2] = x; xy[i * 2 + 1] = y;
    }
    cams = xy; time = -1;
  }
  function camera(t) {
    const cam = G().camera; if (!cam || !cams) return cam;
    const f = Math.max(0, Math.min(cams.length / 2 - 1.001, (t - from) / camStep)), i = Math.floor(f), k = f - i;
    cam.x = cams[i * 2] + (cams[i * 2 + 2] - cams[i * 2]) * k; cam.y = cams[i * 2 + 1] + (cams[i * 2 + 3] - cams[i * 2 + 1]) * k;
    return cam;
  }
  // where the mods have someone right now, so rings and labels sit on them
  function place(u, animal) {
    const g = G(), e = (animal ? g.animals : g.players).get(u.sid);
    if (!e || !e.visible || (!animal && e.name !== u.name)) return null;
    g.sample(e, stageClock.now);
    return { x: e.x, y: e.y, d: animal || !u.me || !mouse ? u.track.facing(time) : aim() };
  }
  const aim = () => ReplayEngine.aimAt(moves, R.me, view, time);

  let shown = -1;
  function frame(t) {
    if (!R) return;
    document.body.style.visibility = over && t < 0 ? 'hidden' : '';      // (the match had not begun)
    shown = t; t = Math.max(0, Math.min(R.duration, t + (over && over.clean ? 0 : late)));
    if (t < time || time < 0) rewind();
    // after a jump the cards get a few frames to settle
    if (t - time > 400) for (const back of [240, 120]) if (t - back > time) { runTo(t - back); time = t - back; camera(time); hooks(); }
    runTo(t); time = t;
    const g = G();
    for (const q of R.players) { if (q.spawns[0] > t) continue; const e = g.players.get(q.sid); if (e && e.name === q.name) e.dir = q.me && mouse ? aim() : q.track.facing(t); }
    camera(t); if (!over) hooks(); world();
  }
  // ---- over the recording ----
  // What is over the recording: the new mods, and the spots where a mod was that is
  // off now. Those are the places that mod itself paints, a little wider, or the
  // place of its card or label. In them the world is drawn again with the mods
  // that stay; the game's own buttons and lists lie on top and are left alone.
  const PAINTED = ['hitboxes', 'hbPlace', 'hitRange', 'ownRings', 'turretDots', 'reloadDots', 'damageNumbers'];
  const LINES = { hb: 1, place: 1, range: 1, rings: 1, turret: 1, dmg: 1 };
  let over = null, cards = {}, hudAt = null, inBar = false;      // inBar: the recording has the building counts on the item bar, so there is no card
  const mask = document.createElement('canvas'), mg = mask.getContext('2d');
  const outline = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.width < innerWidth * 0.9 ? [r.left - 4, r.top - 4, r.width + 8, r.height + 8] : null; };
  function measure() {
    const hud = window[Symbol.for('mmc.hud')] || { parts: [], place() {} };
    for (let i = 0; i < 2; i++) for (const m of hud.parts) hud.place(m.id);      // (a card gets its place once its size is known)
    const all = hud.parts, of = (ok) => all.filter((m) => ok(m.id)).map((m) => outline(m.el)).filter(Boolean);
    const keys = [...document.querySelectorAll('#mmks .panel')].map(outline).filter(Boolean), hat = document.querySelector('.mmc-turretbar');
    cards = { ks: [...keys, ...of((id) => id.startsWith('ks-'))], xp: of((id) => id === 'wxp'), slots: cfg.bcLayout === 'hotbar' ? [] : of((id) => id === 'builds'), turret: hat && outline(hat) ? [outline(hat)] : [] };
  }
  const paint = (set) => { const more = {}; for (const k of PAINTED) if (cfg[k] !== set[k]) more[k] = set[k]; if (Object.keys(more).length) mods(more); };
  const layers = () => ['mmHudWorld', 'mmGameData'].map((id) => document.getElementById(id)).filter((c) => c && c.width && c.style.display !== 'none');
  const box = (x, y, w, h) => { const c = G().camera, k = G().viewport.scale; const l = Math.round((x - c.x) * k + innerWidth / 2), t = Math.round((y - c.y) * k + innerHeight / 2); return [l, t, Math.round(w * k), Math.round(h * k)]; };
  const seen = (m) => [...m.values()].filter((e) => { if (!e.visible || e.alive === false) return false; G().sample(e, stageClock.now); return true; });
  // where someone's health bar, reload and name are
  const own = () => (cfg.hbarOn ? { wide: 50 * (cfg.hbarLength / 100 || 1), thick: 9 + 8 * (cfg.hbarThick / 100 || 1), up: !!cfg.hbarVertical } : { wide: 50, thick: 17, up: false });
  function barOf(e) {
    const b = own();
    return b.up ? box(e.x - e.scale - 60, e.y - 80, 2 * e.scale + 120, 170) : box(e.x - b.wide - 7, e.y + e.scale + 32, 2 * b.wide + 14, Math.max(23, b.thick + 3));
  }
  function reloadOf(e) {
    const custom = window.__mmcReloadOwn(), z = custom ? Math.max(0.5, Math.min(2.5, (Number(cfg.reloadSize) || 100) / 100)) : 1, low = custom && cfg.reloadPos === 'below', top = e.y + e.scale + 34;
    const hat = e === G().self && cfg.turretHatStyle === 'dot' ? 28 * z : 0, th = own().up ? 17 : own().thick;
    if (custom && cfg.reloadStyle === 'bars') { const h = Math.max(3, 6 * z); return box(e.x - 50 * z - 4, low ? top + th : top - h - 7, 100 * z + 8 + hat, h + 6); }
    const y = low ? top + th + 4 + 5 * z : top - 10 * z; return box(e.x - 17 * z - 4, y - 5 * z - 4, 34 * z + 8 + hat, 10 * z + 8);
  }
  const BIG = { MOOSTAFA: 50 / 30, MOOFIE: 50 / 30, Treasure: 35 / 30, 'Crab King': 50 / 30 };      // bosses have bigger letters
  function nameOf(e, tight) {      // tight: only where its letters surely are
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.font = '30px "Hammersmith One", sans-serif';
    if (!e.isPlayer) {      // (a cow, pig or sheep has a name that isn't in the data: room for the longest)
      const b = R.animals.findLast((x) => x.sid === e.sid), kind = b && R.kinds.get(b.type), name = kind && kind.name && !/^(cow|pig|sheep)/i.test(kind.name) ? kind.name : 'Jononthecool';
      const big = BIG[name] || 1, w = mg.measureText(name).width / 2 * big + 8 * big;
      return box(e.x - w, e.y - e.scale - 34 - 19 * big, 2 * w, 38 * big);
    }
    const q = R.players.findLast((x) => x.sid === e.sid && x.name === e.name && x.spawns[0] <= time), L = q && q.look.at(time), icon = L && (L.leader || L.icon > 0) ? 100 : 0;
    const w = mg.measureText((e.name || (q ? 'somebody unknown' : 'unknown')) + (L && L.team ? '[' + L.team + '] ' : '')).width / 2 + 8 + (q && q.clan ? mg.measureText('solo:' + q.clan).width / 2 : L && L.team ? (tight ? 28 : 45) : 0) + (tight ? 0 : icon);      // (older clips don't have the clan)
    const more = q && !q.name && !tight ? 5 : 0;
    return box(e.x - w, e.y - e.scale - 34 - (icon && !tight ? 38 : 19) - more, 2 * w, (icon && !tight ? 70 : 38) + 2 * more);
  }
  function hudPlaces() {
    if (hudAt) return hudAt.map(([x, y, w, h]) => [x / view.w * innerWidth, y / view.h * innerHeight, w / view.w * innerWidth, h / view.h * innerHeight]);
    const W = view.w, H = view.h, u = innerWidth / W, v = innerHeight / H;      // (clips from before 1.0.70 don't say: where the game has them)
    return [[18, 18, 194, 32], [W - 444, 18, 426, 54], [W - 262, 18, 244, 332], [W - 90, 354, 72, 52], [18, H - 208, 130, 50], [18, H - 152, 134, 134], [W - 142, H - 178, 124, 162], [W / 2 - 40, H - 126, 80, 30], [W / 2 - 165, H - 98, 330, 25], [W / 2 - 302, H - 73, 604, 71]].map(([x, y, w, h]) => [x * u, y * v, w * u, h * v]);
  }
  // ---- the item bar ----
  // The building counts belong on the game's item bar, which is in the recording. To put them on, the
  // client's own code gets slots to look for (empty ones, where the game had them). To take them off,
  // the top of each slot is drawn again over the clean video: its colour and the picture the recorder kept.
  let barAt = null, barPics = [];
  const slotEls = new Map(), onBar = () => !!cfg.buildCounts && cfg.bcLayout === 'hotbar', FIRST = 16;      // (the 16 weapons come first)
  const barSlots = () => { const u = innerWidth / view.w, v = innerHeight / view.h; return barAt[3].map(([i, x, y, w, h]) => [i, x * u, y * v, w * u, h * v]); };
  function setSlots() {
    const there = over && barAt && onBar() && !barAt[0] ? barSlots() : [], now = new Set(there.map(([i]) => i));
    for (const [i, x, y, w, h] of there) {
      let e = slotEls.get(i); if (!e) { e = document.createElement('div'); e.id = 'actionBarItem' + i; e.style.cssText = 'position:fixed;pointer-events:none'; document.body.append(e); slotEls.set(i, e); }
      const s = `${x},${y},${w},${h}`; if (e.dataset.at !== s) { e.dataset.at = s; Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); } e.style.display = '';
    }
    for (const [i, e] of slotEls) if (!now.has(i)) e.style.display = 'none';
  }
  const barPic = (i) => { const l = barPics.filter((p) => p.i === i); return l.findLast((p) => p.t <= time) || l[0]; };
  // -> the places that are drawn here, not taken from the recording
  function bareSlots(c) {
    if (!barAt || !barAt[0] || onBar()) return [];
    const out = [], v = innerHeight / view.h;
    for (const [i, x, y, w, h] of barSlots()) {
      if (i < FIRST) continue; const p = barPic(i); if (!p || !p.im.complete || !p.im.width) continue;
      const low = Math.min(h, (barAt[0] + 1) * v, p.im.height / 66 * w); c.clearRect(x, y, w, h);
      c.save(); c.beginPath(); c.rect(x, y, w, low); c.clip(); c.beginPath(); c.roundRect(x, y, w, h, barAt[2] * v); c.fillStyle = barAt[1]; c.fill(); c.drawImage(p.im, x, y, w, p.im.height / p.im.width * w); c.restore();
      out.push([x, y, w, low]);
    }
    return out;
  }
  // Drawing the world again is right where it is known exactly. Trees and rocks are
  // turned by chance, and the water's edge moves: a small spot there
  // is filled from the recording around it instead (fill.js).
  function unsure([x, y, w, h]) {
    const right = Math.min(innerWidth, x + w), low = Math.min(innerHeight, y + h); x = Math.max(0, x); y = Math.max(0, y); w = right - x; h = low - y; if (w <= 0 || h <= 0) return false;      // (what can't be seen doesn't matter)
    const c = G().camera, k = G().viewport.scale, x0 = (x - innerWidth / 2) / k + c.x, y0 = (y - innerHeight / 2) / k + c.y, x1 = x0 + w / k, y1 = y0 + h / k;
    const near = (a, b, r) => Math.hypot(a - Math.max(x0, Math.min(x1, a)), b - Math.max(y0, Math.min(y1, b))) < r;
    if (h / k > 48) return false;
    if (flow == null) for (const edge of [6800, 7562]) if (y1 > edge && y0 < edge + 38) return true;
    return R.objects.some((o) => free(o) && o.from <= time && o.to > time && turnOf(o, time) == null && near(o.x, o.y, o.scale * 1.1 + 6));
  }
  // ---- how far things are turned, read from the recording (turns.js) ----
  // For what turns by itself: how much further than its own turning says.
  let turns = new Map(), points = new Map(), sums = new Map(), drawnAlone = new Map(), tools = null;
  const LAGS = [-24, -18, -12, -6, 0, 6, 12, 18, 24]; let lags = LAGS.map(() => 0), late = 0;      // ms from where the clip should be by edit.js LAG
  const free = (o) => o.id < 0 || (o.id > 8 && o.id < 13);
  const turnOf = (o) => { const x = turns.get(o); return x === undefined ? null : x; };
  let widths = [], flow = null;      // how wide the river was, and where in its wave the clip starts
  const view2 = new OffscreenCanvas(2, 2), vg = view2.getContext('2d', { willReadFrequently: true });
  function pixels(pic) {      // (a step of its own: reading a picture back takes a while, and the editor stays quick)
    const W = innerWidth, H = innerHeight; if (view2.width !== W || view2.height !== H) { view2.width = W; view2.height = H; }
    vg.drawImage(pic, 0, 0, W, H); return { W, H, d: vg.getImageData(0, 0, W, H).data };
  }
  // ---- the open shop: its letters stay as they are in the recording (turns.js 'shop') ----
  let masks = [], shops = [];      // [[time, which mask or -1]]
  function lookForShop(t, { d, W, H }) {
    const m = ClipTurns.shop(d, W, H, W / view.w, H / view.h, (Number(cfg.shopZoom) || 100) / 100); let n = -1;
    if (m) { n = masks.findIndex((q) => !ClipTurns.unlike(q.m, m)); if (n < 0) { masks.push({ m }); n = masks.length - 1; } }
    if (!shops.some((q) => q[0] === t)) { shops.push([t, n]); shops.sort((a, b) => a[0] - b[0]); }
  }
  // the moments to look at again: in the middle of two that differ
  const unclear = () => shops.flatMap((q, i) => { const p = shops[i - 1]; return p && p[1] !== q[1] && q[0] - p[0] > 110 ? [(p[0] + q[0]) / 2] : []; });
  function picture(q) {
    if (!q.c) { const { COLS, ROWS } = ClipTurns, c = q.c = new OffscreenCanvas(COLS, ROWS), g = c.getContext('2d'), i = g.createImageData(COLS, ROWS); for (let p = 0; p < q.m.length; p++) i.data[p * 4 + 3] = q.m[p] ? 255 : 0; g.putImageData(i, 0, 0); }
    return q.c;
  }
  // takes the shop out of what is drawn on g, where 1 is one pixel of this window
  function leaveShop(g) {
    let i = -1; while (i + 1 < shops.length && shops[i + 1][0] <= shown) i++;
    const z = (Number(cfg.shopZoom) || 100) / 50, w = ClipTurns.COLS * z * innerWidth / view.w, h = ClipTurns.ROWS * z * innerHeight / view.h;
    for (const n of new Set([shops[i], shops[i + 1]].filter(Boolean).map((q) => q[1]))) {
      if (n < 0) continue; const x = innerWidth / 2 - w / 2, y = innerHeight / 2 - h / 2;
      if (cfg.shopClear) { g.globalCompositeOperation = 'destination-out'; g.drawImage(picture(masks[n]), x, y, w, h); g.globalCompositeOperation = 'source-over'; } else g.clearRect(x + 2, innerHeight / 2 - 102 * z / 2 * innerHeight / view.h, w - 4, 204 * z / 2 * innerHeight / view.h);      // (it has a dark back: all of it)
    }
  }
  function learn(t, seenAt) {
    if (!tools || !tools.single) return true;
    const g = G(), k = g.viewport.scale, W = innerWidth, H = innerHeight, keep = shown;
    frame(t);
    const cam = { ...g.camera }, near = R.objects.filter((o) => free(o) && o.from <= time && o.to > time && Math.abs(o.x - cam.x) * k < W / 2 + o.scale * k * 0.5 && Math.abs(o.y - cam.y) * k < H / 2 + o.scale * k * 0.5);
    const done = () => { if (keep >= 0) frame(keep); };
    if (near.some((o) => { if (drawnAlone.has(o)) return false; const z = Math.ceil(o.scale * 2.6 * k), each = (tools.starred(o) ? [5, 7] : [0]).map((n) => [n, tools.single(o, time, z, k, cfg, n)]); if (each.some((x) => !x[1])) return true; drawnAlone.set(o, each.map(([n, d]) => [n, ClipTurns.rings(d, z, z, z / 2, z / 2, o.scale * 1.08 * k)])); return false; })) { done(); return false; }      // (a picture is still loading)
    const d = seenAt.d; if (seenAt.W !== W || seenAt.H !== H) { done(); return false; }      // (the window changed: look again)
    const all = [...seen(g.players), ...seen(g.animals)], off = [...hudPlaces(), ...all.flatMap((e) => [nameOf(e), barOf(e), box(e.x - e.scale - 20, e.y - e.scale - 20, 2 * e.scale + 40, 2 * e.scale + 40)])];
    for (const side of [-1, 1]) {
      const row = (w) => (7200 + side * w / 2 - cam.y) * k + H / 2, a = Math.round(Math.min(row(716), row(806))), b = Math.round(Math.max(row(716), row(806))); if (a < 0 || b > H) continue;
      const got = []; for (let x = 8; x < W; x += 16) if (!off.some((q) => x >= q[0] && x < q[0] + q[2] && q[1] < b && a < q[1] + q[3])) { const y = ClipTurns.edge(d, W, x, a, b); if (y >= 0) got.push(y); }
      if (got.length > 12) { got.sort((p, q) => p - q); widths.push([time, Math.abs((got[got.length >> 1] - H / 2) / k + cam.y - 7200) * 2]); }
    }
    let still = 0;
    for (const o of near) {
      const enough = turns.has(o) && Object.values(sums.get(o) || {}).some((q) => q.seen > 6000); if (enough && (o.id >= 0 || still > 1)) continue;      // (seen well a few times)
      const by0 = ReplayEngine.pushAt(R, o, time), x = (o.x + by0[0] - cam.x) * k + W / 2, y = (o.y + by0[1] - cam.y) * k + H / 2, r = o.scale * 1.08 * k, mine = off.filter((q) => q[0] < x + r && x - r < q[0] + q[2] && q[1] < y + r && y - r < q[1] + q[3]);
      const above = o.id < 0 ? [] : near.filter((q) => q.id < 0 && q.type === 0).map((q) => [(q.x - cam.x) * k + W / 2, (q.y - cam.y) * k + H / 2, q.scale * k]).filter((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + r);
      const clear = (a, b) => !mine.some((q) => a >= q[0] && b >= q[1] && a < q[0] + q[2] && b < q[1] + q[3]) && !above.some((q) => Math.hypot(a - q[0], b - q[1]) < q[2]), seenNow = ClipTurns.rings(d, W, H, x, y, r, clear);
      const s = sums.get(o) || {}, by = tools.turns(o) ? (o.dir + tools.spin(o, cfg) * time) * 180 / Math.PI : 0;
      if (!enough) for (const [n, q] of drawnAlone.get(o)) s[n] = ClipTurns.add(s[n], ClipTurns.compare(q, seenNow, undefined, by)); sums.set(o, s);
      // While the camera moves, the place of something that stands still tells how far the video is behind the data.
      const known = o.id < 0 && still < 2 && turns.has(o) && drawnAlone.get(o).find((q) => q[0] === (points.get(o) || 0));
      if (known) still++; if (known) LAGS.forEach((ms, i) => { const c = camera(Math.max(0, t + ms)), a = (o.x + by0[0] - c.x) * k + W / 2, b = (o.y + by0[1] - c.y) * k + H / 2; lags[i] += ClipTurns.at(known[1], ClipTurns.rings(d, W, H, a, b, r, clear), turns.get(o) * 180 / Math.PI); });
    }
    flow = ClipTurns.wave(widths);
    { let b = 0; for (let i = 1; i < lags.length; i++) if (lags[i] < lags[b]) b = i;
      const l = lags[b - 1], r = lags[b + 1], bend = l + r - 2 * lags[b]; if (b && b < lags.length - 1 && bend > 0.5) late = LAGS[b] + (l - r) / (2 * bend) * (LAGS[1] - LAGS[0]); }
    // trees of one size have the same number of points
    const votes = {}, kind = (o) => o.scale + ' ' + Math.sign(Math.max(0, o.y - 12000)) + Math.sign(Math.max(0, 2400 - o.y)), fits = new Map();
    for (const [o, s] of sums) { const f = {}; fits.set(o, f); for (const n in s) { const b = f[n] = ClipTurns.best(s[n]); if (b && n > 0) { const v = votes[kind(o)] = votes[kind(o)] || { 5: 0, 7: 0 }; v[n] += b.fit * s[n].seen; } } }
    for (const [o, f] of fits) { const v = votes[kind(o)], n = tools.starred(o) ? (v && v[7] < v[5] ? 7 : 5) : 0, b = f[n]; if (b && b.sure) { turns.set(o, b.turn); if (n) points.set(o, n); } else { turns.delete(o); points.delete(o); } }
    done(); return true;
  }
  const learned = () => ({ late, flow, masks: masks.map((q) => q.s || (q.s = ClipTurns.zip(q.m))), shops, things: R.objects.flatMap((o, i) => (turns.has(o) ? [[i, turns.get(o), points.get(o) || 0]] : [])) });
  const small = new OffscreenCanvas(2, 2), sg = small.getContext('2d');      // the holes, at half the size
  const solid = document.createElement('canvas'), kg = solid.getContext('2d');     // lines on a player or a building: those are drawn again
  const both = document.createElement('canvas'), bg = both.getContext('2d');
  const thin = document.createElement('canvas'), tg = thin.getContext('2d');
  let holes = null, exact = false;       // exact: for the export, as bytes; the preview gets them without a trip off the graphics card
  const meet = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  function overlay() {
    const g = G(), was = over.gone, has = (id) => was.includes(id), c = canvas.getContext('2d'), redo = [], fill = [], labels = [], r = window.devicePixelRatio || 1;
    const people = seen(g.players), all = [...people, ...seen(g.animals)], sort = (q) => {
      labels.push(q); if (!unsure(q)) { redo.push(q); return; }
      // only the part of it where something isn't known is filled
      const n = Math.max(1, Math.round(q[2] / 26)); let was = null;
      for (let i = 0; i < n; i++) { const a = q[0] + Math.round(q[2] * i / n), b = q[0] + Math.round(q[2] * (i + 1) / n), part = [a, q[1], b - a, q[3]], to = unsure(part) ? fill : redo; if (was === to) to[to.length - 1][2] = b - to[to.length - 1][0]; else to.push(part); was = to; }
    };
    for (const id of was) for (const q of cards[id] || []) sort(q);
    if (has('bars')) for (const e of all) { sort(barOf(e)); if (over.kept.reloadDots && e.isPlayer && (e === g.self || (window.__mmcReloadOwn() && cfg.reloadWho !== 'self'))) sort(reloadOf(e)); }      // (they touch)
    else if (has('hp') && !own().up) for (const e of all) fill.push(box(e.x - 27, e.y + e.scale + 33, 54, 23));
    else if (has('hp')) for (const e of all) sort(barOf(e));
    if (has('dots')) for (const e of people) if (e === g.self || cfg.reloadWho !== 'self') sort(reloadOf(e));
    if (has('names')) for (const e of all) sort(nameOf(e));
    // a health number that one of them touches: all of it, so it isn't half old and half new
    const touched = [...redo]; if (over.bars && over.label) for (const e of all) { const q = box(e.x - 27, e.y + e.scale + 33, 54, 23); if (e.health > 0 && touched.some((b) => meet(q, b)) && !unsure(q)) { redo.push(q); labels.push(q); } }
    // a swinging weapon that one of them touches: all of it, so it has no notch (but not over what else is written there)
    if (touched.length && tools.swinging) {
      const text = over.names ? all.map((e) => nameOf(e, true)) : [], me = g.self; if (me) text.push(box(me.x - 58, me.y + me.scale + 33, 116, 58), box(me.x - 22, me.y - 22, 44, 44));      // (the middle: the pointer that shows where you aim)
      for (const q of R.players) {
        if (!q.track.seenAt(time) || !(q.hp.at(time) > 0)) continue; const pos = place(q, false); if (!pos) continue;
        const cam = g.camera, l = tools.swinging(q, pos, time, { x: cam.x, y: cam.y, scale: g.viewport.scale, w: innerWidth, h: innerHeight });
        if (l.some((a) => touched.some((b) => meet(a, b)))) for (const a of l) if (!unsure(a) && !text.some((b) => meet(a, b))) { redo.push(a); labels.push(a); }
      }
    }
    // cards that stay: they are in the recording, so nothing goes over them (unless a card that goes lies there)
    const stay = [['ks', 'keystrokes'], ['xp', 'weaponXp'], ['slots', 'buildCounts'], ['turret', 'turretHatBar']].filter(([id, key]) => !has(id) && over.was[key] && !(id === 'slots' && inBar)).flatMap(([id]) => cards[id] || []).filter((q) => !was.some((id) => (cards[id] || []).some((m) => meet(m, q))));
    const lines = was.some((id) => LINES[id]), mine = was.flatMap((id) => cards[id] || []), hud = hudPlaces().filter((q) => !mine.some((m) => m[0] < q[0] + q[2] && q[0] < m[0] + m[2] && m[1] < q[1] + q[3] && q[1] < m[1] + m[3])), W = innerWidth, H = innerHeight, w = Math.round(W * r), h = Math.round(H * r), hw = Math.round(W / 2), hh = Math.round(H / 2);
    for (const [x, a, b] of [[mask, w, h], [small, hw, hh], [solid, hw, hh], [thin, hw, hh], [both, hw, hh]]) if (x.width !== a || x.height !== b) { x.width = a; x.height = b; }
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, hw, hh); sg.fillStyle = '#fff'; holes = null;
    if (lines) {
      paint(Object.fromEntries(PAINTED.map((k) => [k, !!over.was[k] && !over.kept[k]]).concat(has('place') ? [['hitboxes', true]] : []))); hooks();
      // made wider in two rounds, at half the size: cheap enough for every frame
      const wider = (to, from, d) => { for (let i = 0; i < 6; i++) to.drawImage(from, Math.cos(i * Math.PI / 3) * d, Math.sin(i * Math.PI / 3) * d); };
      kg.setTransform(1, 0, 0, 1, 0, 0); tg.setTransform(1, 0, 0, 1, 0, 0); kg.clearRect(0, 0, hw, hh); tg.clearRect(0, 0, hw, hh);
      for (const l of layers()) kg.drawImage(l, 0, 0, hw, hh);
      wider(tg, solid, 0.9); wider(sg, thin, 1.2);
    }
    kg.setTransform(1, 0, 0, 1, 0, 0); kg.clearRect(0, 0, hw, hh);
    const boxes = [];
    if (lines || fill.length) {
      const cam = g.camera, k = g.viewport.scale, disc = (x, y, z) => { const a = (x - cam.x) * k + W / 2, b = (y - cam.y) * k + H / 2; if (a < -z * k || b < -z * k || a > W + z * k || b > H + z * k) return; const l = a - z * k, u = b - z * k, d = 2 * z * k; if (!lines && !fill.some((q) => q[0] < l + d && l < q[0] + q[2] && q[1] < u + d && u < q[1] + q[3])) return; boxes.push([Math.floor(a - z * k), Math.floor(b - z * k), Math.ceil(2 * z * k) + 1, Math.ceil(2 * z * k) + 1]); kg.moveTo(a + z * k, b); kg.arc(a, b, z * k, 0, 7); };
      kg.setTransform(hw / W, 0, 0, hh / H, 0, 0); kg.beginPath();
      for (const e of all) disc(e.x, e.y, e.scale + 9);
      // (one that turns by itself: only if the recording told how far)
      for (const o of R.objects) if (o.id >= 0 && o.from <= time && o.to > time && (!free(o) || turnOf(o, time) != null)) disc(o.x, o.y, o.scale * (o.id > 12 ? 1.5 : 1.3));
      kg.fill(); kg.setTransform(1, 0, 0, 1, 0, 0);
      tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, hw, hh); tg.drawImage(small, 0, 0); tg.setTransform(hw / W, 0, 0, hh / H, 0, 0); tg.fillStyle = '#fff'; for (const q of fill) tg.fillRect(...q);
      kg.globalCompositeOperation = 'source-in'; kg.drawImage(thin, 0, 0); kg.globalCompositeOperation = 'source-over';
      sg.globalCompositeOperation = 'destination-out'; sg.drawImage(solid, 0, 0); sg.globalCompositeOperation = 'source-over';
    }
    sg.setTransform(hw / W, 0, 0, hh / H, 0, 0); for (const q of fill) sg.fillRect(...q);
    if (lines || fill.length) {
      kg.setTransform(hw / W, 0, 0, hh / H, 0, 0);
      const leave = (q) => { sg.clearRect(...q); kg.clearRect(...q); };
      for (const q of hud) leave(q);
      leaveShop(sg); leaveShop(kg);
      for (const [id, key] of [['ks', 'keystrokes'], ['xp', 'weaponXp'], ['slots', 'buildCounts']]) if (!has(id) && over.was[key] && !(id === 'slots' && inBar)) for (const q of cards[id]) leave(q);
      if (lines && over.names) for (const e of all) leave(nameOf(e, true));
      if (lines && over.kept.hpMode !== 'none' && !own().up) for (const e of all) leave(box(e.x - 25, e.y + e.scale + 36, 50, 19));      // the health number
      holes = { w: hw, h: hh };
      if (exact) { const d = sg.getImageData(0, 0, hw, hh).data, data = holes.data = new Uint8Array(hw * hh); for (let i = 0, p = 3; i < data.length; i++, p += 4) data[i] = d[p]; }
    }
    // in those places: the world where it is known, and the mods that stay
    if (redo.length || holes || lines) {
      paint(over.kept); hooks();
      scene(over.names, over.bars, [...boxes, ...redo]);
      bg.setTransform(1, 0, 0, 1, 0, 0); bg.clearRect(0, 0, hw, hh);
      if (boxes.length) { bg.drawImage(solid, 0, 0); bg.setTransform(hw / W, 0, 0, hh / H, 0, 0); for (const q of redo) bg.fillRect(...q); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(both, 0, 0, w, h); c.restore(); bg.setTransform(1, 0, 0, 1, 0, 0); }
      if (fill.length) { c.save(); c.beginPath(); for (const [x, y, a, b] of fill) c.rect(x - 3, y - 3, a + 6, b + 6); c.clip(); for (const e of all) units(c, e, e === g.self || g.tribe.has(e.sid) || (e.team != null && e.team === g.selfTeam), over.bars); c.restore(); }
      bg.setTransform(1, 0, 0, 1, 0, 0); bg.drawImage(small, 0, 0); bg.setTransform(hw / W, 0, 0, hh / H, 0, 0); for (const q of redo) bg.fillRect(...q);
      mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, w, h); for (const l of layers()) mg.drawImage(l, 0, 0, w, h);
      mg.globalCompositeOperation = 'destination-in'; mg.drawImage(both, 0, 0, w, h); mg.globalCompositeOperation = 'source-over';
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(mask, 0, 0); c.restore();
      for (const q of [...hud, ...stay]) c.clearRect(...q);
      leaveShop(c);
    } else scene(false, false, []);
    const text = document.getElementById('mmGameDataLabels');
    if (text) text.style.clipPath = over.label ? `path("${labels.map(([x, y, a, b]) => `M${x.toFixed(1)} ${y.toFixed(1)}h${a.toFixed(1)}v${b.toFixed(1)}h${(-a).toFixed(1)}z`).join('') || 'M0 0'}")` : '';
    if (holes && !exact) holes.map = small.transferToImageBitmap();
    paint(over.added); hooks();
    // the reload in its own style (the plain dots come from gamedata.js)
    if (cfg.reloadDots && window.__mmcReloadOwn()) for (const e of people) units(c, e, false, false);
    paint(running());
  }
  // While time passes, a mod that keeps count (damage numbers) has to be on if it was or will be.
  const running = () => (over.clean ? cfg : Object.fromEntries(PAINTED.map((k) => [k, k === 'damageNumbers' ? !!(over.was[k] || over.added[k]) : cfg[k]])));
  // The bar under someone, and their reload in the client's own style, by the same code as in the game.
  const E = { healthBarWidth: 50, healthBarPad: 4.5, nameY: 34 };
  function units(g, e, good, health) {
    const cam = G().camera, k = G().viewport.scale, y = e.scale + 34;
    if (!g.fillRoundRect) g.fillRoundRect = function (x, y, w, h, r) { if (!(w > 0 && h > 0)) return; this.beginPath(); this.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); this.fill(); };
    const ring = (x, y, r, a, noLine) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); if (!noLine) g.stroke(); };
    g.save(); g.translate((e.x - cam.x) * k + innerWidth / 2, (e.y - cam.y) * k + innerHeight / 2); g.scale(k, k);
    if (health && e.health > 0) {
      g.fillStyle = '#3d3f42'; window.__mmcBarRR(g, e, E, 0, -54.5, y, 109, 17, 8);
      g.fillStyle = good ? '#8ecc51' : '#cc5151'; window.__mmcBarRR(g, e, E, 1, -50, y + 4.5, 100 * Math.min(1, e.health / (e.maxHealth || 100)), 8, 7);
    }
    if (e.isPlayer) window.__mmcReloadDraw(g, ring, e, 0, y);
    g.restore();
  }
  function bar(g, u, animal, good) { const e = (animal ? G().animals : G().players).get(u.sid); if (e) units(g, e, good, barsOn); }
  let barsOn = true;
  function see(o) {
    over = o || null; holes = null;
    document.documentElement.style.background = document.body.style.background = over ? 'transparent' : '';
    const text = document.getElementById('mmGameDataLabels'); if (text && !over) text.style.clipPath = '';
    if (over) paint(running());
  }
  // Over the clean video: names, bars and every mod that is on. The game's own boxes come from the recording (holes.boxes).
  function signs() {
    hooks(); barsOn = over.bars; const cam = G().camera, c = canvas.getContext('2d');
    draw(time, { x: cam.x, y: cam.y, scale: G().viewport.scale, names: over.names, bars: over.bars, noTexts: true, place, look: cfg, bar, labels: true });
    let hud = hudPlaces().filter((q) => q[2] > 0 && q[3] > 0); for (const q of hud) c.clearRect(...q);
    const own = bareSlots(c); if (own.length) hud = hud.flatMap((q) => { const s = own.find((b) => Math.abs(b[0] - q[0]) < 2 && Math.abs(b[1] - q[1]) < 2 && Math.abs(b[2] - q[2]) < 2); return s ? [[q[0], q[1] + s[3], q[2], q[3] - s[3]]] : [q]; });
    holes = { boxes: hud.map(([x, y, w, h]) => [x / innerWidth, y / innerHeight, w / innerWidth, h / innerHeight]) };
  }
  // the ground, buildings and players (also again when a picture has arrived)
  function scene(names, bars, spots) {
    barsOn = bars; const cam = G().camera; draw(time, { x: cam.x, y: cam.y, scale: G().viewport.scale, names, bars, noTexts: true, place, look: cfg, spots, bar });
  }
  function world() {
    if (!G().camera || !G().viewport || time < 0) return;
    setSlots();
    if (over && over.clean) signs(); else if (over) overlay(); else scene(!!cfg.clipNames, !!cfg.clipBars);
  }

  function mods(more, o) {
    for (const [k, v] of Object.entries(more)) { cfg[k] = v; window.dispatchEvent(new MessageEvent('message', { source: window, data: { __mmc: 'cfg', key: k, value: v } })); }
    if (o !== undefined) see(o);
  }
  function load(x) {
    const chunks = ReplayEngine.complete(parse(x.data instanceof Uint8Array ? x.data : new Uint8Array(x.data)));
    R = build(chunks); strings = []; list = [];
    for (const c of chunks) {
      for (const s of c.strings) strings.push(s);
      const d = c.data;
      for (let i = 0; i + 1 < d.length;) {
        const op = d[i], each = EACH[op], size = each || LEN[op], n = each ? d[i + 2] : 1, p = i + (each ? 3 : 2);
        if (size === undefined || !(n >= 0) || p + n * size > d.length) break;
        if (op !== OP.KIND) list.push({ op, t: d[i + 1], n, d, p });
        i = p + n * size;
      }
    }
    barPics = []; for (const e of list) if (e.op === OP.RAW && S(e.d[e.p]).startsWith('["barpic"')) try { const [i, src] = JSON.parse(S(e.d[e.p]))[1]; if (!/^data:image\//.test(src)) continue; const im = new Image(); im.onload = () => dirty(); im.src = src; barPics.push({ i, t: e.t, im }); } catch (x) { /* not readable */ }
    // Drawn by the page here, not inside the game's own frame.
    inBar = x.cfg.bcLayout === 'hotbar';
    cfg = { ...x.cfg, clipStage: true, hpInCanvas: false, fxInCanvas: false, mapDetail: false, mapExpand: false };
    if (!started) { started = true; for (const m of ['hud', 'keystrokes', 'gamedata', 'hudmods']) stageMods[m](cfg); }
    else mods(cfg);
    see(null);
    draw = ReplayDraw(canvas, R, x.sets, () => dirty(), true);
    tools = draw; if (typeof draw !== 'function') draw = draw.draw;
    moves = { t: [], x: [], y: [] }; for (const e of list) if (e.op === OP.MOUSE) { moves.t.push(e.t); moves.x.push(e.d[e.p]); moves.y.push(e.d[e.p + 1]); }
    late = Number(x.turns && x.turns.late) || 0; lags = LAGS.map(() => 0); widths = []; masks = ((x.turns && x.turns.masks) || []).map((s) => ({ s, m: ClipTurns.unzip(s) })); shops = ((x.turns && x.turns.shops) || []).slice(); flow = x.turns && Number.isFinite(x.turns.flow) ? x.turns.flow : null; const told = ((x.turns && x.turns.things) || []).filter(([i]) => R.objects[i]); turns = new Map(told.map(([i, v]) => [R.objects[i], v])); points = new Map(told.filter((q) => q[2]).map(([i, , n]) => [R.objects[i], n])); R.pointsOf = (o) => points.get(o); R.water = (t) => ClipTurns.waveAt(t, flow == null ? 1500 : flow); sums = new Map(); drawnAlone = new Map(); R.turnOf = turnOf;
    exact = !!x.exact;
    prepare(Number.isFinite(x.from) ? x.from : 0, Number.isFinite(x.to) ? x.to : R.duration);
    if (x.was) { mods(x.was); frame(Math.min(R.duration, ((x.from || 0) + (x.to || 0)) / 2)); measure(); time = -1; mods(Object.fromEntries(Object.keys(x.was).map((k) => [k, x.cfg[k]]))); }
    see(x.over);
    return { duration: R.duration, bar: barPics.length > 0 || list.some((e) => e.op === OP.RAW && S(e.d[e.p]).startsWith('["bar"')), view: (() => { const v = list.find((e) => e.op === OP.VIEW); return v ? { w: v.d[v.p], h: v.d[v.p + 1] } : null; })() };
  }
  // after a change: the same moment again, from the start of the match
  const again = () => { if (R && time >= 0) { time = -1; frame(shown); } };
  window.stage = { learn, learned, load, mods, frame, again, get time() { return time; }, get holes() { return holes; }, onPictures(fn) { dirty = fn; }, last };

  // ---- inside the editor (an iframe there) ----
  if (window.parent !== window) {
    let waiting = 0;
    dirty = () => { window.parent.postMessage({ stage: 'pictures' }, '*'); if (!waiting) waiting = setTimeout(() => { waiting = 0; world(); }, 60); };
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || !e.data) return;
      const m = e.data;
      if (m.load) window.parent.postMessage({ stage: 'loaded', ...load(m.load) }, '*');
      if (m.px > 0 && m.px !== ratio) { ratio = m.px; if (time >= 0) again(); }
      if (m.learn) { const q = m.learn, now = R, say = (ok) => window.parent.postMessage({ stage: 'learned', n: q.n, ok, turns: learned(), again: unclear() }, '*'); let d = null; try { d = pixels(q.pic); } finally { q.pic.close(); } new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }).then(() => { let ok = true; try { if (R === now) { lookForShop(q.t, d); if (!q.quick) ok = learn(q.t, d); } } finally { say(ok); } }); }
      if (m.mods) { mods(m.mods, m.over); if (time >= 0) again(); }
      if (Number.isFinite(m.t)) { frame(m.t); window.parent.postMessage({ stage: 'drawn', n: m.n, t: m.t, holes: over ? holes : null }, '*', holes && over && !holes.boxes ? [holes.map || holes.data.buffer] : []); holes = null; }
    });
    window.addEventListener('resize', () => { if (time >= 0) again(); });
    window.parent.postMessage({ stage: 'ready' }, '*');
  }
})();
