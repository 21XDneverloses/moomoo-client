'use strict';

// "Game-data overlay": the user's own "MooMoo.io Visuals (MERKED.io)"
// userscript, run in the page when the setting is on (default off).
//
// Unlike everything in visuals.js, this one reads the game's data: it replaces
// Function.prototype.apply so it sees the game's decoded server messages
// (players, animals, health, attacks, damage text). It sends nothing and
// changes nothing the game sends. The user reports it plays without freezes;
// the settings note tells people to turn it off if the game starts lagging or
// freezing.
//
// Changes from the userscript, so it fits the client:
//  - Three client settings use it: HP = Numbers (exact HP, animals too),
//    Reload Dots and Damage Numbers. It is loaded only when one is on.
//  - No title or hat renaming, aim line or Autohit label here: the client's
//    own Title Rename, Hat Names, Aim Line and Autohit Label do those.
//  - No F1 handler or saved on/off of its own: its layer is one of the
//    client's overlays, so the client's F1 shows / hides it with the rest.
// It must run before the game's code, so it is added at page start and
// the first of those settings turned on needs a Reload.

module.exports = function gameDataPage(initial) {
  'use strict';
  const cfg = Object.assign({}, initial);
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg') cfg[e.data.key] = e.data.value;
  });

  function visuals() {
    const root = globalThis;
    const key = Symbol.for('moomoo.standalone.visuals.v1');
    if (root[key]) return root[key];
    const invoke = Reflect.apply;
    const originalApply = Function.prototype.apply;
    const functionSource = Function.prototype.toString;
    const cleanups = [];
    const players = new Map(), animals = new Map(), animalKinds = new Map();
    const classifications = new WeakMap();
    const floating = [];
    const speeds = [300, 400, 400, 300, 300, 700, 300, 100, 400, 600, 400, 700, 700, 230, 700, 1500];
    let stopped = false, player = null, camera = null;
    let lastFrame = performance.now(), frameId, packets = 0, errors = 0;
    let viewport = null;
    const outline = '#3d3f42';
    const canvas = document.createElement('canvas');
    canvas.id = 'mmGameData';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100;';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Visuals: Canvas 2D is unavailable');
    const attachCanvas = () => { if (!canvas.isConnected && document.body) document.body.appendChild(canvas); };
    if (document.body) attachCanvas(); else document.addEventListener('DOMContentLoaded', attachCanvas, { once: true });

    function classify(fn) {
      if (classifications.has(fn)) return classifications.get(fn);
      const text = invoke(functionSource, fn, []);
      let kind = '';
      if (/\.setKinds\(/.test(text)) kind = 'config';
      else if (/\.setData\(/.test(text) && /\.spawn\(/.test(text)) kind = 'spawn';
      else if (/\.weaponIndex\s*=/.test(text) && /\.x2\s*=/.test(text)) kind = 'move';
      else if (/\.startAnim\(/.test(text) && !/\.sid\s*=/.test(text)) kind = 'attack';
      else if (/\.health\s*=/.test(text) && !/\.x2\s*=/.test(text) && !/\.maxHealth/.test(text)) kind = 'health';
      else if (/\.isBoss/.test(text) && /\.x2\s*=/.test(text) && /\.health\s*=/.test(text)) kind = 'animals';
      else if (/\.showText\(/.test(text)) kind = 'text';
      else if (/\.splice\(/.test(text) && /\.id\s*==/.test(text)) kind = 'removePlayer';
      else if (/\.inGame|classList\.remove\(["']hud["']\)/.test(text)) kind = 'death';
      else if (/\[\w+\]\s*=\s*\w+/.test(text)) kind = 'property';
      classifications.set(fn, kind);
      return kind;
    }
    function sample(entity, now) {
      if (entity.toX == null) return entity;
      const t = Math.min(entity.settle ? 1 : 1.7, (now - entity.at) / 170);
      entity.x = entity.fromX + (entity.toX - entity.fromX) * t;
      entity.y = entity.fromY + (entity.toY - entity.fromY) * t;
      return entity;
    }
    function move(entity, x, y, now) {
      sample(entity, now);
      entity.fromX = entity.visible ? entity.x : x;
      entity.fromY = entity.visible ? entity.y : y;
      entity.settle = entity.toX === x && entity.toY === y;
      entity.toX = x; entity.toY = y; entity.at = now; entity.visible = true;
    }
    function tickReload(entity, now) {
      if (entity.alive && entity.buildIndex < 0 && entity.weaponIndex != null) entity.reloads[entity.weaponIndex] = Math.max(0,
        (entity.reloads[entity.weaponIndex] || 0) - Math.max(0, now - entity.reloadAt));
      entity.reloadAt = now;
    }
    function observe(kind, args) {
      const now = performance.now();
      const a = args[0], b = args[1];
      if (kind === 'config' && a && Array.isArray(a.animals)) {
        players.clear(); animals.clear(); animalKinds.clear(); floating.length = 0;
        player = null; camera = null;
        for (const kind of a.animals) if (kind) animalKinds.set(kind.id, kind);
      } else if (kind === 'spawn' && Array.isArray(a) && a.length >= 10) {
        const entity = { id: a[0], sid: a[1], name: a[2], x: a[3], y: a[4], health: a[6], maxHealth: a[7], scale: a[8],
          visible: false, alive: true, isPlayer: true, buildIndex: -1, weapons: [], reloads: {}, reloadAt: now };
        players.set(entity.sid, entity);
        if (b) { player = entity; camera = { x: entity.x, y: entity.y }; }
      } else if (kind === 'move' && Array.isArray(a) && Array.isArray(b)) {
        for (let i = 0; i + 3 < a.length; i += 4) {
          const entity = players.get(a[i]);
          if (entity) move(entity, a[i + 1], a[i + 2], now);
        }
        for (let i = 0; i + 9 < b.length; i += 10) {
          const entity = players.get(b[i]);
          if (!entity) continue;
          tickReload(entity, now);
          Object.assign(entity, { buildIndex: b[i + 1], weaponIndex: b[i + 2], team: b[i + 4], skinIndex: b[i + 6] });
        }
        for (const sid of args[2] || []) { const entity = players.get(sid); if (entity) entity.visible = false; }
      } else if (kind === 'health') {
        const entity = players.get(a);
        if (entity && Number.isFinite(b)) entity.health = b;
      } else if (kind === 'attack' && Number.isInteger(args[2])) {
        const entity = players.get(a), weapon = args[2];
        if (entity && speeds[weapon]) {
          tickReload(entity, now);
          entity.reloads[weapon] = speeds[weapon] * (entity.skinIndex === 20 ? 0.78 : 1);
          if (!entity.weapons.includes(weapon)) entity.weapons[weapon < 9 ? 0 : 1] = weapon;
        }
      } else if (kind === 'property' && player && typeof a === 'string' && ['weapons', 'buildIndex', 'weaponIndex', 'maxHealth', 'skinIndex', 'team'].includes(a)) {
        player[a] = b;
      } else if (kind === 'animals' && Array.isArray(a)) {
        for (let i = 0; i + 7 < a.length; i += 8) {
          let entity = animals.get(a[i]);
          const kind = animalKinds.get(a[i + 1]);
          if (!entity) animals.set(a[i], entity = { sid: a[i], x: a[i + 2], y: a[i + 3], reloads: {}, reloadAt: now });
          entity.scale = (kind && kind.scale) || 35; entity.isBoss = !!(kind && kind.boss); entity.diver = !!(kind && kind.diver); entity.state = a[i + 7] || 0;
          entity.maxHealth = (kind && kind.health) || entity.maxHealth;
          move(entity, a[i + 2], a[i + 3], now); entity.health = a[i + 5];
        }
        for (const sid of b || []) { const entity = animals.get(sid); if (entity) entity.visible = false; }
      } else if (kind === 'removePlayer') { for (const [sid, entity] of players) if (entity.id === a) players.delete(sid); }
      else if (kind === 'death' && player) { player.alive = false; }
      else if (kind === 'text' && args.slice(0, 3).every(Number.isFinite)) floating.push({ x: a, y: b, value: Math.abs(args[2]), color: args[2] >= 0 ? '#fff' : '#8ecc51', at: now });
    }
    function dispatchApply(thisArg, args) {
      // The network dispatcher calls decoded handlers with an undefined receiver.
      // Reflect.apply preserves the receiver, result, exceptions and argument list.
      if (!stopped && thisArg == null && Array.isArray(args) && args.length <= 10) {
        try { const kind = classify(this); if (kind) { observe(kind, args); packets++; } } catch { errors++; }
      }
      return invoke(originalApply, this, [thisArg, args]);
    }
    Function.prototype.apply = dispatchApply;
    cleanups.push(() => { if (Function.prototype.apply === dispatchApply) Function.prototype.apply = originalApply; });

    function project(x, y) { return { x: (x - camera.x) * viewport.scale + viewport.width / 2, y: (y - camera.y) * viewport.scale + viewport.height / 2 }; }
    function cameraLocked() {
      const setting = document.getElementById('cameraLock');
      if (setting && typeof setting.checked === 'boolean') return setting.checked;
      try { return localStorage.getItem('camera_lock') === 'true'; } catch { return false; }
    }
    function updateViewport() {
      const width = innerWidth, height = innerHeight;
      const scale = Math.max(width / 1920, height / (1080 * 1.15), Math.sqrt(width * height / (1920 * 1080)));
      viewport = { width, height, scale };
      const dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function drawText(text, x, y, size, color, border = 0) {
      ctx.font = size + "px 'Hammersmith One', sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      drawn = true;
      if (border) { ctx.strokeStyle = outline; ctx.lineWidth = border; ctx.lineJoin = 'round'; ctx.strokeText(String(text), x, y); }
      ctx.fillStyle = color; ctx.fillText(String(text), x, y);
    }
    let drawn = true;   // something is on the layer (so it needs clearing)
    function draw(now) {
      if (stopped) return;
      const dt = Math.min(100, Math.max(0, now - lastFrame)); lastFrame = now;
      attachCanvas();
      updateViewport();
      if (drawn) { ctx.clearRect(0, 0, viewport.width, viewport.height); drawn = false; }
      for (const entity of players.values()) { sample(entity, now); tickReload(entity, now); }
      for (const entity of animals.values()) sample(entity, now);
      if (player && camera) {
        const blend = Math.min(1, 0.01 * dt); camera.x += (player.x - camera.x) * blend; camera.y += (player.y - camera.y) * blend;
        if (player.alive && cameraLocked()) { camera.x = player.x; camera.y = player.y; }
      }
      // Each part follows its own setting, live.
      if (player && camera && document.body && document.body.classList.contains('hud')) {
        const scale = viewport.scale;
        for (const entity of [...players.values(), ...animals.values()]) {
          if (!entity.visible || entity.health <= 0 || entity.isBoss || (entity.diver && entity.state) || (entity.skinIndex === 10 && entity !== player && !(entity.team && entity.team === player.team))) continue;
          const pos = project(entity.x, entity.y), barY = pos.y + (entity.scale + 34) * scale;
          if (cfg.hpMode === 'percent' && entity.maxHealth > 0) drawText(Math.round(entity.health / entity.maxHealth * 100) + '%', pos.x, barY + 11.5 * scale, 20 * scale, '#fff');
          else if (cfg.hpMode === 'numbers') drawText(Math.round(entity.health), pos.x, barY + 11.5 * scale, 20 * scale, '#fff');
          if (cfg.reloadDots && entity === player && player.alive) {
            for (let slot = 0; slot < 2; slot++) {
              const weapon = entity.weapons[slot]; if (weapon == null) continue;
              ctx.strokeStyle = outline; ctx.lineWidth = 2 * scale;
              ctx.fillStyle = entity.reloads[weapon] > 0 ? outline : slot === 0 ? '#3399ff' : '#ff69b4';
              drawn = true;
              ctx.beginPath(); ctx.arc(pos.x + (slot === 0 ? -12 : 12) * scale, barY - 10 * scale, 5 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            }
          }
        }
        if (cfg.damageNumbers) for (const text of floating) {
          const age = now - text.at; if (age > 500) continue;
          const pos = project(text.x, text.y - 0.18 * age), size = age < 25 / 0.7 ? 50 + 0.7 * age : Math.max(50, 100 - 0.7 * age);
          drawText(text.value, pos.x, pos.y, size * scale, text.color, 10 * scale);
        }
      }
      while (floating.length && now - floating[0].at > 500) floating.shift();
    }
    // Draw once per game frame, from the client's frame loop. (A loop of its
    // own on requestAnimationFrame ran thousands of times a second with FPS
    // unlock and redrew the whole layer each time: lag.) Without the client's
    // frame pacing, fall back to ~120 a second.
    let lastDraw = 0, lastHook = 0;
    const onFrame = (t) => { lastHook = performance.now(); const now = performance.now(); if (now - lastDraw < 4) return; lastDraw = now; draw(now); };
    const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
    hooks.add(onFrame);
    cleanups.push(() => hooks.delete(onFrame));
    frameId = setInterval(() => { const now = performance.now(); if (now - lastHook > 100 && now - lastDraw >= 8) { lastDraw = now; draw(now); } }, 8);
    const controller = {
      get status() { return { installed: !stopped, packets, players: players.size, hasPlayer: !!player, errors }; },
      dispose() {
        if (stopped) return; stopped = true; clearInterval(frameId);
        for (const cleanup of cleanups.reverse()) cleanup();
        canvas.remove(); delete root[key];
      },
    };
    root[key] = controller;
    return controller;
  }
  try { visuals(); } catch (e) { console.error('[MooMoo Visuals]', e); }
};
