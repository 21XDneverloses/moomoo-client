'use strict';
// The clip editor's stage: a moment of a match drawn again, with the overlay
// mods you pick. The match comes from the data saved with the clip (the same as
// Match Replay's), the ground, players and buildings from replay/draw.js, and
// the mods are the client's own code (keystrokes.js, gamedata.js, hudmods.js),
// given the recorded messages and keys instead of a running game.
//   stage.load({ data, sets, cfg, from, to (ms: the part that is needed) }) -> { duration }
//   stage.mods({ settingKey: value })     stage.frame(ms)
/* global ReplayEngine, ReplayDraw, stageClock, stageMods */
(function () {
  const { OP, LEN, EACH, parse, build, last } = ReplayEngine;
  const TICK = 111, canvas = document.getElementById('gameCanvas');
  let R = null, draw = null, list = [], strings = [], at = 0, time = -1, base = 1e6, cfg = {}, mouse = null, held = new Set(), started = false, dirty = () => {};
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
      if (m[0] === 'state') known(m[1][0] || {}); else if (['itemCount', 'team', 'store', 'assign', 'property'].includes(m[0])) feed(m[0], ...m[1]);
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
    const g = G(), by = -base, x = { at, view: { ...view }, mouse: mouse && { ...mouse }, held: [...held], team: g.selfTeam, me: g.self && g.self.sid, hud: document.body.classList.contains('hud') };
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
    view = { ...x.view }; at = x.at; for (const c of x.held) key(c, 1);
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
    at = 0; time = -1;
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
    return { x: e.x, y: e.y, d: animal || !u.me || !mouse ? u.track.at(time - TICK, out).d : aim() };
  }
  const out = { x: 0, y: 0, d: 0 };
  const aim = () => Math.atan2(mouse.y - view.h / 2, mouse.x - view.w / 2);

  function frame(t) {
    if (!R) return;
    t = Math.max(0, Math.min(R.duration, t));
    if (t < time || time < 0) rewind();
    // after a jump the cards get a few frames to settle
    if (t - time > 400) for (const back of [240, 120]) if (t - back > time) { runTo(t - back); time = t - back; camera(time); hooks(); }
    runTo(t); time = t;
    const g = G();
    for (const q of R.players) { const e = g.players.get(q.sid); if (e && e.name === q.name) e.dir = q.me && mouse ? aim() : q.track.at(t - TICK, out).d; }
    camera(t); hooks(); world();
  }
  // the ground, buildings and players (also again when a picture has arrived)
  function world() {
    const g = G(), cam = g.camera, vp = g.viewport;
    if (cam && vp && time >= 0) draw(time, { x: cam.x, y: cam.y, scale: vp.scale, names: !!cfg.clipNames, bars: !!cfg.clipBars, noTexts: true, place });
  }

  function mods(more) {
    for (const [k, v] of Object.entries(more)) { cfg[k] = v; window.dispatchEvent(new MessageEvent('message', { source: window, data: { __mmc: 'cfg', key: k, value: v } })); }
  }
  function load(x) {
    const chunks = parse(x.data instanceof Uint8Array ? x.data : new Uint8Array(x.data));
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
    // Drawn by the page here, not inside the game's own frame; there is no item bar to put counts on.
    cfg = { ...x.cfg, clipStage: true, hpInCanvas: false, fxInCanvas: false, bcLayout: x.cfg.bcLayout === 'hotbar' ? 'vertical' : x.cfg.bcLayout, mapDetail: false, mapExpand: false };
    if (!started) { started = true; for (const m of ['hud', 'keystrokes', 'gamedata', 'hudmods']) stageMods[m](cfg); }
    else mods(cfg);
    draw = ReplayDraw(canvas, R, x.sets, () => dirty());
    if (typeof draw !== 'function') draw = draw.draw;
    prepare(Number.isFinite(x.from) ? x.from : 0, Number.isFinite(x.to) ? x.to : R.duration);
    return { duration: R.duration, view: (() => { const v = list.find((e) => e.op === OP.VIEW); return v ? { w: v.d[v.p], h: v.d[v.p + 1] } : null; })() };
  }
  // after a change: the same moment again, from the start of the match
  const again = () => { if (R && time >= 0) { const t = time; time = -1; frame(t); } };
  window.stage = { load, mods, frame, again, get time() { return time; }, onPictures(fn) { dirty = fn; }, last };

  // ---- inside the editor (an iframe there) ----
  if (window.parent !== window) {
    let waiting = 0;
    dirty = () => { window.parent.postMessage({ stage: 'pictures' }, '*'); if (!waiting) waiting = setTimeout(() => { waiting = 0; world(); }, 60); };
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || !e.data) return;
      const m = e.data;
      if (m.load) window.parent.postMessage({ stage: 'loaded', ...load(m.load) }, '*');
      if (m.px > 0 && m.px !== ratio) { ratio = m.px; if (time >= 0) again(); }
      if (m.mods) { mods(m.mods); if (time >= 0) again(); }
      if (Number.isFinite(m.t)) { frame(m.t); window.parent.postMessage({ stage: 'drawn', n: m.n }, '*'); }
    });
    window.addEventListener('resize', () => { if (time >= 0) again(); });
    window.parent.postMessage({ stage: 'ready' }, '*');
  }
})();
