'use strict';
// Match Replay: the recorder. Runs in the game page, on what gamedata.js has
// already read from the server's messages, and writes it down as small numbers
// (positions, health, what everyone holds and wears, buildings, shots, damage
// numbers). No picture is taken, nothing is drawn, nothing is sent to the game,
// and nothing runs while Match Replay is off.
//
// One replay is one life: from your spawn until a few seconds after your death.
// The numbers go to the app every 2 seconds (replay/main.js writes them to disk).
// Record layout (every value is a 32-bit float; engine.js reads it back):
//   [op, time in ms since the start, ...values]
module.exports = function replayRecord(initial) {
  'use strict';
  const OP = { PLAYER: 1, MOVES: 2, LOOK: 3, GONE: 4, HP: 5, ATTACK: 6, ANIMALS: 7, AGONE: 8, SHOT: 9, OBJ: 10, OBJDEL: 11, OBJOWNER: 12, TEXT: 13, KILLS: 14, DEATH: 15, LEFT: 16, KIND: 17, TURRET: 18, VALUE: 19, RAW: 20, KEY: 21, MOUSE: 22, WHEEL: 23, FPS: 24, VIEW: 25 };
  const FLUSH_MS = 2000, AFTER_DEATH_MS = 4000, ROOM = 4096;
  // Match Replay, or Killclipper with Mod Choices: a clip then gets its part of this (killclipper/main.js)
  const set = { replayOn: !!(initial && initial.replayOn), killclipper: !!(initial && initial.killclipper), kcMods: !(initial && initial.kcMods === false) };
  const cfg = { on: false };
  const data = () => window[Symbol.for('mmc.gameData')];
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

  // What is known about everyone, kept between replays: the server only sends changes.
  const people = new Map();      // sid -> { id, name, skin, scale, maxHp, dir, look: [9 values] }
  const beasts = new Map();      // sid -> [type, x, y, dir, hp, state] as last written
  let R = null;                  // the replay being recorded
  let endTimer = 0;

  const buf = new Float32Array(1 << 16);
  let n = 0;
  function text(s, max) {
    s = String(s == null ? '' : s).slice(0, max || 60);
    let i = R.strings.get(s);
    if (i === undefined) { i = R.strings.size; R.strings.set(s, i); R.fresh.push(s); }
    return i;
  }
  const post = (m, move) => window.postMessage({ __mmc: 'rp', id: R.id, ...m }, '*', move || []);
  function flush() {
    if (!R) return;
    R.flushed = performance.now();
    if (!n && !R.fresh.length) return;
    const out = buf.slice(0, n);
    n = 0;
    const strings = R.fresh; R.fresh = [];
    post({ type: 'data', strings, buf: out.buffer, t: Math.round(R.flushed - R.t0) }, [out.buffer]);
  }
  const room = (k) => { if (n + k > buf.length) flush(); };
  const head = (op, t) => { buf[n++] = op; buf[n++] = t; };

  function putPlayer(t, sid, p, x, y, hp, me) {
    room(ROOM); R.put.add(sid);
    head(OP.PLAYER, t);
    buf[n++] = sid; buf[n++] = text(p.name); buf[n++] = x; buf[n++] = y; buf[n++] = num(p.dir, 0);
    buf[n++] = num(hp, 100); buf[n++] = num(p.maxHp, 100); buf[n++] = num(p.scale, 35); buf[n++] = num(p.skin, 0); buf[n++] = me;      // 1 = you, 2 = on your screen already, 0 = joined (seen once an update moves them)
    if (p.clan) putRaw(t, 'clan', [sid, p.clan]);
  }
  // look: build item, weapon, weapon tier, team, leader, hat, accessory, icon, layer
  function putLook(t, sid, look) {
    room(ROOM);
    head(OP.LOOK, t); buf[n++] = sid;
    for (let i = 0; i < 9; i++) buf[n++] = i === 3 ? (look[3] == null || look[3] === '' ? -1 : text(look[3])) : num(look[i], look[i] === true ? 1 : i < 1 ? -1 : 0);
  }
  function putObjects(t, list) {
    for (let at = 0; at < list.length; at += 400) {
      const part = list.slice(at, at + 400);
      room(ROOM);
      head(OP.OBJ, t); buf[n++] = part.length;
      for (const o of part) { buf[n++] = o.sid; buf[n++] = o.x; buf[n++] = o.y; buf[n++] = num(o.dir, 0); buf[n++] = num(o.scale, 50); buf[n++] = num(o.type, -1); buf[n++] = num(o.id, -1); buf[n++] = num(o.owner, -1); }
    }
  }
  function putBeast(sid, b) { buf[n++] = sid; for (let i = 0; i < 6; i++) buf[n++] = num(b[i], 0); }

  // A new replay: everything already on screen goes in first.
  function start(now) {
    if (R) stop('next');
    const G = data(), self = G && G.self;
    if (!self) return;
    clearTimeout(endTimer);
    R = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), t0: now, flushed: now, strings: new Map(), fresh: [], put: new Set(), kills: null, dead: false };
    n = 0; boxAt = -1e9; boxWas = ''; barWas = ''; pics = new Map(); ready = [];
    post({ type: 'start', wall: Math.round(Date.now() - (performance.now() - now)), name: String(self.name || '').slice(0, 40) });
    for (const k of (G.animalKinds ? G.animalKinds.values() : [])) {
      room(ROOM); head(OP.KIND, 0);
      buf[n++] = num(k.id, 0); buf[n++] = text(k.src || k.name); buf[n++] = text(k.name); buf[n++] = num(k.scale, 35); buf[n++] = num(k.health, 100); buf[n++] = num(k.spriteMlt, 1); buf[n++] = k.boss ? 1 : 0;
    }
    const objs = [];
    for (const o of G.objects.values()) if (Number.isFinite(o.x) && Number.isFinite(o.y)) objs.push(o);
    putObjects(0, objs);
    for (const p of G.players.values()) {
      if (p !== self && (!p.visible || !(p.health > 0))) continue;
      const q = people.get(p.sid) || remember(p);
      putPlayer(0, p.sid, q, num(p.toX, p.x), num(p.toY, p.y), p.health, p === self ? 1 : 2);
      putLook(0, p.sid, q.look || [num(p.buildIndex, -1), num(p.weaponIndex, 0), num(p.weaponVariant, 0), p.team, 0, num(p.skinIndex, 0), 0, 0, 0]);
    }
    beasts.clear();
    // For the clip editor, which runs the overlay mods again: what they know beside the players and buildings.
    const w = G.wxp || {};
    putRaw(0, 'state', [{ weapons: self.weapons || [], team: G.selfTeam == null ? null : G.selfTeam, tribe: [...(G.tribe || [])].slice(0, 200), counts: { ...G.itemCounts }, xp: { ...w.xp }, res: { ...w.res }, tier: { ...w.tier }, lock: !!(document.getElementById('cameraLock') || {}).checked }]);
    putView(0);
    for (const c of down) putKey(0, c, 1);
  }
  function putRaw(t, kind, args) {
    let s; try { s = JSON.stringify([kind, args]); } catch (e) { return; }
    if (s.length > 4000) return;
    room(ROOM); head(OP.RAW, t); buf[n++] = text(s, 4000);
  }
  // Where the game's own boxes are, so the clip editor doesn't paint over them. Looked at once a second.
  const BOXES = '#leaderboard, #mapDisplay, .actionBarItem, #foodDisplay, #woodDisplay, #stoneDisplay, #scoreDisplay, #killCounter, #ageBar, #ageText, #storeButton, #allianceButton, #chatButton, #upgradeHolder, #itemInfoHolder, #storeMenu, #allianceMenu, #chatHolder, #pingDisplay, #settingsButton, #menuButton, .gameButton, #topInfoHolder';
  let boxAt = -1e9, boxWas = '';
  function boxes(t, now) {
    if (now - boxAt < 1000 || !document.querySelectorAll) return; boxAt = now;
    const list = []; for (const e of document.querySelectorAll(BOXES)) { let r = e.getBoundingClientRect(); if (r.width >= innerWidth * 0.7 && r.height > 1 && e.textContent && document.createRange) { const q = document.createRange(); q.selectNodeContents(e); r = q.getBoundingClientRect(); }      // (a line of text as wide as the window: only its words)
      if (r.width > 1 && r.height > 1 && r.width < innerWidth * 0.7 && list.length < 60) list.push([Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]); }
    const s = JSON.stringify(list); if (list.length && s !== boxWas) { boxWas = s; putRaw(t, 'hud', list); }
    slots(t);
  }
  // The item bar, slot by slot, so the clip editor can put the building counts on it or take them off:
  //   'bar'    [how far down the counts reach (0: there are none), the slots' colour, their round corners, [[number, x, y, w, h]]]
  //   'barpic' [number, the top TOP pixels of its picture]: kept once, and only if there are counts
  const TOP = 24, SLOT = /^actionBarItem(\d+)$/;
  let barWas = '', pics = new Map(), ready = [];
  function slots(t) {
    for (const [r, x] of ready.splice(0)) if (r === R) putRaw(t, 'barpic', x);
    const list = [], els = []; let look = null, low = 0;
    for (const e of document.querySelectorAll('.actionBarItem')) {
      const m = SLOT.exec(e.id || ''), r = m && e.getBoundingClientRect(); if (!r || !(r.width > 1) || (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) continue;
      list.push([+m[1], Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]); els.push([+m[1], e]); look = look || getComputedStyle(e);
    }
    if (!list.length) return;
    const counts = document.getElementById('mmc-bc-badges'), top = list[0][2];
    if (counts && !counts.classList.contains('off')) for (const b of counts.children) { const r = b.getBoundingClientRect(); if (r.height > 1) low = Math.max(low, Math.ceil(r.bottom - top)); }
    if (low > list[0][4]) low = list[0][4];
    const x = [low, look.backgroundColor, parseFloat(look.borderTopLeftRadius) || 0, list], s = JSON.stringify(x);
    if (s !== barWas) { barWas = s; putRaw(t, 'bar', x); }
    if (low) for (const [i, e] of els) {
      const url = (/^url\("?(data:image[^")]+|blob:[^")]+)"?\)/.exec(getComputedStyle(e).backgroundImage) || [])[1]; if (!url || pics.get(i) === url) continue; pics.set(i, url);
      const im = new Image(), r = R; im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = Math.min(TOP, im.height); c.getContext('2d').drawImage(im, 0, 0); let u = c.toDataURL(); if (u.length > 3800) u = c.toDataURL('image/webp', 0.9); if (u.length <= 3800) ready.push([r, [i, u]]); }; im.src = url;
    }
  }
  function putKey(t, code, v) { room(ROOM); head(OP.KEY, t); buf[n++] = text(code); buf[n++] = v; }
  function putView(t) { room(ROOM); head(OP.VIEW, t); buf[n++] = window.innerWidth || 0; buf[n++] = window.innerHeight || 0; }
  function stop(why) {
    if (!R) return;
    clearTimeout(endTimer);
    flush();
    post({ type: 'end', why, t: Math.round(performance.now() - R.t0) });
    R = null; n = 0;
  }
  const remember = (p) => { const q = { id: p.id, name: p.name, skin: 0, scale: num(p.scale, 35), maxHp: num(p.maxHealth, 100), dir: 0, look: null }; people.set(p.sid, q); return q; };

  // Called by gamedata.js after it has read a message, with the same time.
  function tap(kind, args, now) {
    const a = args[0], b = args[1];
    if (kind === 'config') { if (a && Array.isArray(a.animals)) { stop('left'); people.clear(); beasts.clear(); } return; }
    if (kind === 'spawn') {
      if (!Array.isArray(a) || a.length < 10) return;
      const q = { id: a[0], name: a[2], dir: num(a[5], 0), maxHp: num(a[7], 100), scale: num(a[8], 35), skin: num(a[9], 0), clan: typeof a[12] === 'string' ? a[12].slice(0, 20) : '', look: null };
      people.set(a[1], q);
      if (b) start(now);
      else if (R) putPlayer(Math.round(now - R.t0), a[1], q, num(a[3], 0), num(a[4], 0), a[6], 0);
      return;
    }
    if (!R) {
      // switched on in the middle of a match: start with the next update
      const G = data();
      if (kind === 'move' && G && G.self && G.self.alive) start(now); else { if (kind === 'move') looks(b, 0, false); return; }
    }
    const t = Math.round(now - R.t0);
    room(ROOM);
    if (kind === 'move') {
      if (Array.isArray(a) && a.length >= 4) {
        // [sid, x, y, dir] for everyone who moved or turned
        const max = Math.min(a.length - 3, 4000);
        // (someone the game knew already, who was off the screen when this replay began)
        for (let i = 0; i < max; i += 4) if (!R.put.has(a[i])) {
          const G = data(), p = G && G.players.get(a[i]), q = people.get(a[i]) || (p && remember(p)); if (!q) continue;
          putPlayer(t, a[i], q, num(a[i + 1], 0), num(a[i + 2], 0), p ? p.health : 100, 2); if (q.look) putLook(t, a[i], q.look);
        }
        room(ROOM);
        head(OP.MOVES, t); const at = n++; let c = 0;
        for (let i = 0; i < max; i += 4) {
          const q = people.get(a[i]); if (q) q.dir = num(a[i + 3], q.dir);
          buf[n++] = a[i]; buf[n++] = a[i + 1]; buf[n++] = a[i + 2]; buf[n++] = num(a[i + 3], 0); c++;
        }
        buf[at] = c;
      }
      looks(b, t, true);
      boxes(t, now);
      gone(OP.GONE, args[2], t);
    } else if (kind === 'animals') {
      if (Array.isArray(a) && a.length >= 8) {
        room(ROOM); head(OP.ANIMALS, t); const at = n++; let c = 0;
        // [sid, type, x, y, dir, health, name, state]: only the ones that changed
        for (let i = 0; i + 7 < a.length && c < 500; i += 8) {
          const old = beasts.get(a[i]);
          if (old && old[0] === a[i + 1] && old[1] === a[i + 2] && old[2] === a[i + 3] && old[3] === a[i + 4] && old[4] === a[i + 5] && old[5] === num(a[i + 7], 0)) continue;
          const v = [a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], num(a[i + 7], 0)];
          beasts.set(a[i], v); putBeast(a[i], v); c++;
        }
        if (c) buf[at] = c; else n = at - 2;
      }
      if (Array.isArray(b)) for (const sid of b) beasts.delete(sid);
      gone(OP.AGONE, b, t);
    } else if (kind === 'health') { head(OP.HP, t); buf[n++] = a; buf[n++] = num(b, 0); }
    else if (kind === 'attack') { head(OP.ATTACK, t); buf[n++] = a; buf[n++] = b ? 1 : 0; buf[n++] = num(args[2], 0); }
    else if (kind === 'projectile') { if (args.length >= 6) { head(OP.SHOT, t); for (let i = 0; i < 6; i++) buf[n++] = num(args[i], 0); buf[n++] = num(args[6], 0); } }
    else if (kind === 'objectsLoad') {
      if (Array.isArray(a)) { const list = []; for (let i = 0; i + 7 < a.length; i += 8) if (Number.isFinite(a[i]) && Number.isFinite(a[i + 1])) list.push({ sid: a[i], x: a[i + 1], y: a[i + 2], dir: a[i + 3], scale: a[i + 4], type: a[i + 5], id: a[i + 6], owner: a[i + 7] }); if (list.length) putObjects(t, list); }
    } else if (kind === 'objectKilled') { head(OP.OBJDEL, t); buf[n++] = num(a, -1); }
    else if (kind === 'objectsKilled') { head(OP.OBJOWNER, t); buf[n++] = num(a, -1); }
    else if (kind === 'turretShoot') { head(OP.TURRET, t); buf[n++] = num(a, -1); buf[n++] = num(b, 0); }
    else if (kind === 'text') { if ([a, b, args[2]].every(Number.isFinite)) { head(OP.TEXT, t); buf[n++] = a; buf[n++] = b; buf[n++] = args[2]; } }
    else if (kind === 'removePlayer') { for (const [sid, q] of people) if (q.id === a) { head(OP.LEFT, t); buf[n++] = sid; people.delete(sid); R.put.delete(sid); break; } }
    else if (kind === 'itemCount' || kind === 'team' || kind === 'store') putRaw(t, kind, args.slice(0, 3));
    else if (kind === 'assign' && Array.isArray(a) && a.length && a.length % 2 === 0 && typeof a[1] === 'string') putRaw(t, kind, [a.slice(0, 200)]);
    else if (kind === 'property' && a !== 'kills' && typeof a === 'string') {
      if (Number.isFinite(b)) { head(OP.VALUE, t); buf[n++] = text(a); buf[n++] = b; }
      else if (a === 'weapons' || a === 'team') putRaw(t, kind, [a, b]);
    }
    else if (kind === 'property' && a === 'kills' && Number.isFinite(b)) {
      const up = b > (R.kills == null ? b - 1 : R.kills) && b > 0;
      R.kills = b;
      head(OP.KILLS, t); buf[n++] = b;
      if (up) post({ type: 'ev', ev: 'kill', t });
    } else if (kind === 'death' && !R.dead) {
      R.dead = true; head(OP.DEATH, t);
      post({ type: 'ev', ev: 'death', t });
      endTimer = setTimeout(() => stop('death'), AFTER_DEATH_MS);
    }
    if (now - R.flushed > FLUSH_MS) flush();
  }
  function looks(b, t, write) {
    if (!Array.isArray(b)) return;
    for (let i = 0; i + 9 < b.length; i += 10) {
      const q = people.get(b[i]); if (!q) continue;
      const old = q.look; let same = !!old;
      for (let k = 0; same && k < 9; k++) same = old[k] === b[i + 1 + k];
      if (same) continue;
      q.look = b.slice(i + 1, i + 10);
      if (write) putLook(t, b[i], q.look);
    }
  }
  function gone(op, list, t) {
    if (!Array.isArray(list) || !list.length) return;
    room(ROOM); head(op, t);
    const c = Math.min(list.length, 2000); buf[n++] = c;
    for (let i = 0; i < c; i++) buf[n++] = num(list[i], -1);
  }

  // The marker key (replay/page.js): this moment, where you are.
  function mark() {
    const G = data(), p = G && G.self;
    if (!R || !p) { window.postMessage({ __mmc: 'rp', type: 'nomark' }, '*'); return; }
    post({ type: 'mark', t: Math.round(performance.now() - R.t0), x: Math.round(num(p.toX, p.x)), y: Math.round(num(p.toY, p.y)) });
  }

  // What the Keystrokes overlay shows: its keys, the mouse, the wheel and the FPS.
  // Only those keys, and never while you type (chat, names, codes).
  const KEYS = /^(Digit\d|Key[A-Z]|Semicolon|Comma|Period|Slash|Tab|Space|(Shift|Alt)(Left|Right))$/;
  const typing = (e) => { const x = (e.composedPath && e.composedPath()[0]) || e.target;
    return !!x && (x.isContentEditable || x.tagName === 'TEXTAREA' || x.tagName === 'SELECT' || (x.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/.test(x.type))); };
  const down = new Set(), since = () => Math.round(performance.now() - R.t0), pas = { capture: true, passive: true };
  let mouseAt = 0;
  const keyDown = (code, v) => { if (down.has(code)) return; down.add(code); if (R) putKey(since(), code, v); };
  const keyUp = (code) => { if (down.delete(code) && R) putKey(since(), code, 0); };
  const allUp = () => { for (const c of [...down]) keyUp(c); };
  window.addEventListener('keydown', (e) => { if (cfg.on && !e.repeat && KEYS.test(e.code) && !typing(e)) keyDown(e.code, 1); }, pas);
  window.addEventListener('keyup', (e) => { keyUp(e.code); if (e.key === 'Meta') allUp(); }, pas);
  window.addEventListener('mousedown', (e) => { if (cfg.on && e.button < 5) keyDown('M' + e.button, e.target && (e.target.id === 'gameCanvas' || e.target.id === 'touch-controls-fullscreen') ? 1 : 2); }, pas);
  window.addEventListener('mouseup', (e) => keyUp('M' + e.button), pas);
  window.addEventListener('blur', allUp);
  window.addEventListener('wheel', (e) => { if (R && e.deltaY) { room(ROOM); head(OP.WHEEL, since()); buf[n++] = e.deltaY < 0 ? -1 : 1; } }, pas);
  window.addEventListener('mousemove', (e) => {          // 30 places a second at most
    if (!R) return;
    const now = performance.now(); mouseX = e.clientX; mouseY = e.clientY;
    if (now - mouseAt >= 33) moved(); else if (!mouseLater) mouseLater = setTimeout(moved, 33 - (now - mouseAt));      // (where it stops counts too)
  }, pas);
  let mouseX = 0, mouseY = 0, mouseLater = 0;
  function moved() {
    clearTimeout(mouseLater); mouseLater = 0; if (!R) return;
    mouseAt = performance.now(); room(ROOM); head(OP.MOUSE, Math.round(mouseAt - R.t0)); buf[n++] = mouseX; buf[n++] = mouseY;
  }
  window.addEventListener('resize', () => { if (R) putView(since()); });

  const KEY = Symbol.for('mmc.replayTap');
  const apply = () => { cfg.on = set.replayOn || (set.killclipper && set.kcMods); if (!cfg.on) { stop('off'); people.clear(); beasts.clear(); } window[KEY] = cfg.on ? tap : null; if (!cfg.on) down.clear(); };
  apply();
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d) return;
    if (d.__mmc === 'cfg' && d.key in set) { set[d.key] = !!d.value; if (d.key === 'replayOn') stop('off'); apply(); }     // (a replay for clips only and a kept one are two files)
    else if (d.__mmc === 'fps' && R && Number.isFinite(Number(d.fps))) { room(ROOM); head(OP.FPS, since()); buf[n++] = Math.round(Number(d.fps)); }
    else if (d.__mmc === 'rp-mark') mark();
  });
  window.addEventListener('pagehide', () => stop('left'));
};
