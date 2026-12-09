'use strict';

// HUD modules (1.0.26), run in the game page after gamedata.js:
//
//   Weapon XP            card: progress of the held weapon to its next
//                        material (gold / diamond / ruby / emerald)
//   Building Slots       card: how many of each building you have placed
//   Ownership Rings      rings on placed buildings: yours / tribe / enemy
//   Hitboxes             collision circles for players, buildings,
//                        resources and animals
//   Turret Reload        bar under you while the Turret Gear recharges, and
//                        an arc on placed turrets after each shot
//   Detailed Minimap     biomes, gold ore and bosses on the game's minimap
//   Expanded Map         a big map on a hotkey (hold or toggle) with your
//                        buildings, gold ore and bosses
//
// Everything here only draws. All of it comes from what the server already
// sent (gamedata.js reads it, see window[Symbol.for('mmc.gameData')]):
// nothing is sent, no game or browser function is touched, no input is made.
// The map hotkey is a passive listener: it never stops or changes the key,
// and it does nothing while you type in chat or a text box.
//
// The canvas layers and the map are pointer-events:none, so every click,
// aim and key reaches the game as usual. F1 (the client's Visuals toggle)
// hides them with the other visuals. No shadows, blur or transitions are
// used (Lighter UI friendly), and with every module off nothing is drawn.

module.exports = function hudModsPage(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.hudmods');
  if (window[KEY]) return;
  window[KEY] = true;
  const cfg = Object.assign({}, initial);
  let cfgRev = 0;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg') return;
    cfg[e.data.key] = e.data.value;
    cfgRev++;
    if (e.data.key === 'mapKey' || e.data.key === 'mapKeyMode') setMapOpen(false);
  });

  const FONT = '"Hammersmith One", "Trebuchet MS", sans-serif';
  const gd = () => window[Symbol.for('mmc.gameData')];
  const inHud = () => !!(document.body && document.body.classList.contains('hud'));
  const visualsShown = () => window[Symbol.for('mmc.visualsShown')] !== false;
  const editing = () => !!window[Symbol.for('mmc.hudEdit')];
  const hexA = (hex, a) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    const n = m ? parseInt(m[1], 16) : 0xffffff;
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
  };
  const pct = (v, d) => { const n = Number(v); return (Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : d) / 100; };

  // ---- game data (from the game's item list; ids are list positions) ----
  const WEAPON_NAMES = ['Tool Hammer', 'Hand Axe', 'Great Axe', 'Short Sword', 'Katana', 'Polearm', 'Bat', 'Daggers', 'Stick',
    'Hunting Bow', 'Great Hammer', 'Wooden Shield', 'Crossbow', 'Repeater Crossbow', 'McGrabby', 'Musket'];
  const TIER_NAMES = ['Wood', 'Gold', 'Diamond', 'Ruby', 'Emerald'];
  const TIER_COLORS = ['#a0784a', '#f0c23b', '#7ad7f0', '#eb4d3d', '#3fd17a'];
  // item id -> building group id
  const ITEM_GROUP = [0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 11, 5, 6, 7, 8, 9, 10, 12, 13];
  // collision divider (game data colDiv; 1 when not listed)
  const COLDIV = { 14: 0.5, 15: 0.2, 16: 0.7, 19: 0.7, 21: 0.7, 22: 0.7 };
  // [group id, settings name, label, slot limit, map colour]
  const GROUPS = [
    [1, 'walls', 'Walls', 30, '#c9a26b'], [2, 'spikes', 'Spikes', 15, '#eb4d3d'], [3, 'mills', 'Mills', 7, '#f0932b'],
    [4, 'mine', 'Mine', 1, '#9aa0a6'], [5, 'traps', 'Traps', 6, '#8d6e63'], [6, 'boosts', 'Boosters', 12, '#5a9fd4'],
    [7, 'turrets', 'Turrets', 2, '#b0bec5'], [8, 'platforms', 'Platforms', 12, '#a1887f'], [9, 'pads', 'Healing Pads', 4, '#8bc34a'],
    [10, 'spawn', 'Spawn Pad', 1, '#ffffff'], [11, 'saplings', 'Saplings', 2, '#6cc24a'], [12, 'blockers', 'Blockers', 3, '#ce93d8'],
    [13, 'teleporters', 'Teleporters', 2, '#4dd0e1'],
  ];
  const GROUP_BY_ID = {};
  for (const g of GROUPS) GROUP_BY_ID[g[0]] = g;
  const hidden = (list, name) => (',' + String(list || '') + ',').indexOf(',' + name + ',') >= 0;
  const MAP = 14400, SNOW = 2400, RIVER = 7200, RIVER_HALF = 362, DESERT = MAP - SNOW;
  const TURRET_ITEM = 17, TURRET_HAT = 53, TURRET_RATE = 2200, HAT_RATE = 2500;

  // ---- styles ----
  const style = document.createElement('style');
  style.id = 'mmc-hudmods-style';
  style.textContent = `
  .mmc-card{position:fixed;z-index:101;pointer-events:none;user-select:none;font-family:${FONT};color:#fff;
    background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.08);border-radius:6px;padding:6px 9px;
    text-shadow:0 1px 0 #2f2f2f;line-height:1.15;font-size:13px;box-sizing:border-box}
  .mmc-card.off{display:none}
  #mmc-wxp{left:50%;top:96px;width:230px;transform:translateX(-50%)}
  #mmc-wxp .t{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:rgba(255,255,255,.88)}
  #mmc-wxp .t b{font-weight:normal;color:#fff}
  #mmc-wxp .bar{margin-top:4px;height:10px;border-radius:5px;background:rgba(0,0,0,.35);overflow:hidden;border:1px solid rgba(0,0,0,.25)}
  #mmc-wxp .fill{height:100%;width:0;border-radius:4px}
  #mmc-wxp .n{margin-top:3px;font-size:12px;text-align:center;color:rgba(255,255,255,.9)}
  #mmc-wxp.nobar .bar,#mmc-wxp.notext .n{display:none}
  #mmc-builds{right:12px;top:42%;min-width:132px;padding:5px 9px}
  #mmc-builds .r{display:flex;justify-content:space-between;gap:12px;font-size:12px;height:16px;align-items:center}
  #mmc-builds .r span:first-child{color:rgba(255,255,255,.8)}
  #mmc-builds .r.full span:last-child{color:#eb4d3d}
  #mmc-builds .h{font-size:11px;letter-spacing:.12em;color:#8bc34a;margin-bottom:2px}
  #mmc-builds.horiz{display:flex;align-items:center;gap:10px;min-width:0;padding:4px 9px;right:auto;left:50%;top:auto;bottom:96px;transform:translateX(-50%);width:max-content}
  #mmc-builds.horiz .h{margin:0;writing-mode:vertical-rl;transform:rotate(180deg);font-size:9px;letter-spacing:.1em}
  #mmc-builds.horiz .r{flex-direction:column;justify-content:center;gap:1px;height:auto;white-space:nowrap}
  #mmc-builds.horiz .r span:first-child{font-size:10px}
  #mmc-bc-badges{position:fixed;inset:0;pointer-events:none;z-index:101}
  #mmc-bc-badges.off{display:none}
  #mmc-bc-badges span{position:fixed;transform:translate(-100%,0);padding:1px 5px;border-radius:4px;font:11px ${FONT};color:#fff;
    background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.1);text-shadow:0 1px 0 #2f2f2f;white-space:nowrap;line-height:14px}
  #mmc-bc-badges span.full{color:#eb4d3d}
  #mmc-minimap{position:fixed;z-index:9;pointer-events:none;display:none}
  #mmc-bigmap{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:102;pointer-events:none;display:none;
    border-radius:6px;border:1px solid rgba(255,255,255,.1)}
  #mmHudWorld{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100}
  html.mmc-mmdetail #mapDisplay{background-image:linear-gradient(to bottom,
    rgba(255,255,255,.30) 0, rgba(255,255,255,.30) 16.667%, transparent 16.667%, transparent 47.486%,
    rgba(90,159,212,.45) 47.486%, rgba(90,159,212,.45) 52.514%, transparent 52.514%, transparent 83.333%,
    rgba(219,198,102,.32) 83.333%, rgba(219,198,102,.32) 100%)}
  `;
  const mount = () => { (document.head || document.documentElement).appendChild(style); };
  if (document.documentElement) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });

  const div = (cls, id) => { const d = document.createElement('div'); if (cls) d.className = cls; if (id) d.id = id; return d; };
  const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const setStyle = (st, k, v) => { if (st[k] !== v) st[k] = v; };

  // ---- HUD cards (registered with Edit HUD Layout) ----
  const wxpEl = div('mmc-card off', 'mmc-wxp');
  const wxpTop = div('t'), wxpName = document.createElement('b'), wxpTier = document.createElement('span');
  wxpTop.append(wxpName, wxpTier);
  const wxpBar = div('bar'), wxpFill = div('fill'), wxpNum = div('n');
  wxpBar.append(wxpFill);
  wxpEl.append(wxpTop, wxpBar, wxpNum);
  const buildEl = div('mmc-card off', 'mmc-builds');
  let buildSig = '';
  let registered = false;
  function attachCards() {
    if (!document.body) return;
    if (!wxpEl.isConnected && !wxpEl.classList.contains('float')) document.body.appendChild(wxpEl);
    if (!buildEl.isConnected && !buildEl.classList.contains('float')) document.body.appendChild(buildEl);
    if (!registered) {
      const hud = window[Symbol.for('mmc.hud')];
      if (hud) {
        hud.register({ id: 'wxp', label: 'Weapon XP', el: wxpEl });
        hud.register({ id: 'builds', label: 'Building Slots', el: buildEl });
        registered = true;
      }
    }
  }

  function paintWxp(G, show) {
    wxpEl.classList.toggle('off', !show);
    if (!show) return;
    const me = G && G.self;
    const mode = cfg.wxpMode === 'bar' || cfg.wxpMode === 'text' ? cfg.wxpMode : 'both';
    wxpEl.classList.toggle('nobar', mode === 'text');
    wxpEl.classList.toggle('notext', mode === 'bar');
    const w = me && Number.isInteger(me.weaponIndex) ? me.weaponIndex : (me && me.weapons ? me.weapons[0] : 0);
    const xp = Math.floor((G && G.wxp.xp[w]) || 0);
    const tiers = (G && G.XP_TIERS) || [0, 3000, 7000, 12000, 30000];
    let t = 0;
    while (t + 1 < tiers.length && xp >= tiers[t + 1]) t++;
    const max = t + 1 >= tiers.length;
    const lo = tiers[t], hi = max ? tiers[t] : tiers[t + 1];
    const f = max ? 1 : Math.max(0, Math.min(1, (xp - lo) / (hi - lo)));
    setText(wxpName, WEAPON_NAMES[w] || 'Weapon');
    setText(wxpTier, max ? TIER_NAMES[t] + ' (max)' : TIER_NAMES[t] + ' → ' + TIER_NAMES[t + 1]);
    setStyle(wxpTier.style, 'color', TIER_COLORS[max ? t : t + 1]);
    setStyle(wxpFill.style, 'width', (f * 100).toFixed(1) + '%');
    setStyle(wxpFill.style, 'background', /^#[0-9a-f]{6}$/i.test(cfg.wxpColor || '') ? cfg.wxpColor : '#8bc34a');
    setText(wxpNum, max ? xp.toLocaleString('en-US') + ' XP' : xp.toLocaleString('en-US') + ' / ' + hi.toLocaleString('en-US') + ' XP');
  }

  // Hotbar layout: a small count on each building in the game's item bar
  // (actionBarItem<weapons + item id>), placed over it; the bar is not changed.
  const badges = div('off', 'mmc-bc-badges');
  const badgeEls = new Map();   // item id -> span
  let badgeAt = 0;
  function paintBadges(G, show, now) {
    if (!badges.isConnected && document.body) document.body.appendChild(badges);
    badges.classList.toggle('off', !show);
    if (!show || now - badgeAt < 200) return;   // the bar moves rarely: 5 checks a second
    badgeAt = now;
    const counts = (G && G.itemCounts) || {};
    const withMax = cfg.bcFormat !== 'placed';
    for (let id = 3; id < ITEM_GROUP.length; id++) {
      const g = GROUP_BY_ID[ITEM_GROUP[id]];
      let b = badgeEls.get(id);
      const slot = g && !hidden(cfg.bcHide, g[1]) ? document.getElementById('actionBarItem' + (WEAPON_NAMES.length + id)) : null;
      const r = slot && slot.getClientRects().length ? slot.getBoundingClientRect() : null;
      if (!r || !r.width) { if (b && b.style.display !== 'none') b.style.display = 'none'; continue; }
      if (!b) { b = document.createElement('span'); badges.appendChild(b); badgeEls.set(id, b); }
      const n = counts[g[0]] || 0;
      setText(b, withMax ? n + '/' + g[3] : String(n));
      b.classList.toggle('full', n >= g[3]);
      setStyle(b.style, 'display', '');
      setStyle(b.style, 'left', Math.round(r.right - 2) + 'px');
      setStyle(b.style, 'top', Math.round(r.top + 2) + 'px');
    }
  }

  function paintBuilds(G, show) {
    const layout = cfg.bcLayout === 'horizontal' || cfg.bcLayout === 'hotbar' ? cfg.bcLayout : 'vertical';
    buildEl.classList.toggle('off', !show || layout === 'hotbar');
    buildEl.classList.toggle('horiz', layout === 'horizontal');
    if (!show || layout === 'hotbar') return;
    const counts = (G && G.itemCounts) || {};
    const withMax = cfg.bcFormat !== 'placed';
    let sig = layout + (withMax ? 'm' : 'p');
    const rows = [];
    for (const [id, name, label, limit] of GROUPS) {
      if (hidden(cfg.bcHide, name)) continue;
      const n = counts[id] || 0;
      rows.push([label, withMax ? n + ' / ' + limit : String(n), n >= limit]);
      sig += '|' + name + n;
    }
    if (sig === buildSig) return;
    buildSig = sig;
    const kids = [div('h')];
    kids[0].textContent = 'BUILDINGS';
    for (const [label, val, full] of rows) {
      const r = div(full ? 'r full' : 'r'), a = document.createElement('span'), b = document.createElement('span');
      a.textContent = label; b.textContent = val;
      r.append(a, b);
      kids.push(r);
    }
    buildEl.replaceChildren(...kids);
  }

  // ---- world layer: ownership rings, hitboxes, turret reloads ----
  const world = document.createElement('canvas');
  world.id = 'mmHudWorld';
  const wctx = world.getContext('2d');
  let worldDrawn = false;
  function sizeWorld(vw, vh) {
    const dpr = devicePixelRatio || 1;
    const W = Math.round(vw * dpr), H = Math.round(vh * dpr);
    if (world.width !== W || world.height !== H) { world.width = W; world.height = H; worldDrawn = false; }
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function clearWorld(vw, vh) { if (worldDrawn) { wctx.clearRect(0, 0, vw, vh); worldDrawn = false; } }

  // the paths of one frame, one per colour (reused, no per-frame objects)
  const PATHS = ['self', 'tribe', 'enemy', 'hbSelf', 'hbTribe', 'hbEnemy', 'hbBuild', 'hbRes', 'hbAi'];
  const path = {};
  const used = {};
  function arcTo(k, x, y, r) {
    if (!(r > 0)) return;
    const p = path[k];
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, Math.PI * 2);
    used[k] = true;
  }
  const isTribe = (G, sid) => {
    if (G.tribe.has(sid)) return true;
    const p = G.players.get(sid), team = G.selfTeam;
    return !!(p && team != null && p.team != null && p.team === team);
  };

  function drawWorld(G, now) {
    const vp = G.viewport, cam = G.camera, me = G.self;
    const vw = innerWidth, vh = innerHeight;
    sizeWorld(vw, vh);
    clearWorld(vw, vh);
    const rings = !!cfg.ownRings, hb = !!cfg.hitboxes, tDots = !!cfg.turretDots, tHat = !!cfg.turretHatBar;
    if (!vp || !cam || !me) return;
    const sc = vp.scale, hw = vw / 2, hh = vh / 2;
    const toX = (x) => (x - cam.x) * sc + hw, toY = (y) => (y - cam.y) * sc + hh;
    const pad = 260;
    const minX = cam.x - hw / sc - pad, maxX = cam.x + hw / sc + pad, minY = cam.y - hh / sc - pad, maxY = cam.y + hh / sc + pad;
    for (const k of PATHS) { path[k] = new Path2D(); used[k] = false; }
    const filter = cfg.ownFilter || 'all';
    const hbBuild = hb && cfg.hbBuild, hbRes = hb && cfg.hbRes;
    const turretArcs = [];
    if (rings || hbBuild || hbRes || tDots) {
      for (const o of G.objects.values()) {
        if (o.x < minX || o.x > maxX || o.y < minY || o.y > maxY) continue;
        const x = toX(o.x), y = toY(o.y);
        if (o.id >= 0) {
          if (rings && o.owner >= 0) {
            const cat = o.owner === me.sid ? 'self' : isTribe(G, o.owner) ? 'tribe' : 'enemy';
            if (filter === 'all' || filter === cat) arcTo(cat, x, y, o.scale * 0.95 * sc);
          }
          if (hbBuild) arcTo('hbBuild', x, y, o.scale * (COLDIV[o.id] || 1) * sc);
          if (tDots && o.id === TURRET_ITEM && o.shotAt && now - o.shotAt < TURRET_RATE) turretArcs.push(x, y, (now - o.shotAt) / TURRET_RATE, o.scale * sc);
        } else if (hbRes) {
          // trees and bushes / cacti collide at 0.6 of their size, rocks and gold at full size
          arcTo('hbRes', x, y, o.scale * (o.type === 0 || o.type === 1 ? 0.6 : 1) * sc);
        }
      }
    }
    if (hb && (cfg.hbSelf || cfg.hbTribe || cfg.hbEnemy)) {
      for (const p of G.players.values()) {
        if (!p.visible || p.health <= 0) continue;
        const mine = p === me;
        const mate = !mine && p.team != null && p.team === G.selfTeam;
        // players under the invisibility hat are not drawn (the game hides them too)
        if (!mine && !mate && p.skinIndex === 10) continue;
        G.sample(p, now);
        if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
        const k = mine ? 'hbSelf' : mate || G.tribe.has(p.sid) ? 'hbTribe' : 'hbEnemy';
        if (cfg[k]) arcTo(k, toX(p.x), toY(p.y), (p.scale || 35) * sc);
      }
    }
    if (hb && cfg.hbAi) {
      for (const a of G.animals.values()) {
        if (!a.visible || a.health <= 0 || (a.diver && a.state)) continue;
        G.sample(a, now);
        if (a.x < minX || a.x > maxX || a.y < minY || a.y > maxY) continue;
        arcTo('hbAi', toX(a.x), toY(a.y), (a.scale || 35) * sc);
      }
    }
    // stroke each colour once
    const ctx = wctx;
    ctx.save();
    ctx.lineJoin = 'round';
    const ringA = pct(cfg.ownOpacity, 60);
    const strokes = [
      ['self', cfg.ownSelfColor || '#8bc34a', ringA, 3], ['tribe', cfg.ownTribeColor || '#5a9fd4', ringA, 3], ['enemy', cfg.ownEnemyColor || '#eb4d3d', ringA, 3],
      ['hbSelf', cfg.hbSelfColor || '#8bc34a', pct(cfg.hbPlayerOpacity, 70), 2], ['hbTribe', cfg.hbTribeColor || '#5a9fd4', pct(cfg.hbPlayerOpacity, 70), 2],
      ['hbEnemy', cfg.hbEnemyColor || '#eb4d3d', pct(cfg.hbPlayerOpacity, 70), 2], ['hbBuild', cfg.hbBuildColor || '#f0932b', pct(cfg.hbBuildOpacity, 55), 2],
      ['hbRes', cfg.hbResColor || '#ffffff', pct(cfg.hbResOpacity, 45), 1.5], ['hbAi', cfg.hbAiColor || '#ffd84a', pct(cfg.hbResOpacity, 45), 2],
    ];
    for (const [k, color, alpha, lw] of strokes) {
      if (!used[k]) continue;
      ctx.strokeStyle = hexA(color, alpha);
      ctx.lineWidth = Math.max(1, lw * sc);
      ctx.stroke(path[k]);
      worldDrawn = true;
    }
    const tColor = /^#[0-9a-f]{6}$/i.test(cfg.turretColor || '') ? cfg.turretColor : '#f0932b';
    // placed turrets: an arc that fills up until the next shot can come
    for (let i = 0; i < turretArcs.length; i += 4) {
      const x = turretArcs[i], y = turretArcs[i + 1], f = turretArcs[i + 2], r = Math.max(6, turretArcs[i + 3] * 0.42);
      ctx.lineWidth = Math.max(2, 4 * sc);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = tColor;
      ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
      worldDrawn = true;
    }
    // Turret Gear: a small bar under your player while it recharges
    if (tHat && me.alive && me.skinIndex === TURRET_HAT) {
      G.sample(me, now);
      const f = me.hatShotAt ? Math.min(1, (now - me.hatShotAt) / HAT_RATE) : 1;
      const x = toX(me.x), y = toY(me.y) + ((me.scale || 35) + 84) * sc;   // under the HP bar and the Autohit label
      const w = 60 * sc, h = Math.max(4, 7 * sc);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      roundRect(ctx, x - w / 2 - 2, y - 2, w + 4, h + 4, (h + 4) / 2); ctx.fill();
      ctx.fillStyle = f >= 1 ? '#8bc34a' : tColor;
      if (f > 0) { roundRect(ctx, x - w / 2, y, Math.max(h, w * f), h, h / 2); ctx.fill(); }
      worldDrawn = true;
    }
    ctx.restore();
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---- minimap (the game's #mapDisplay): biomes by CSS, markers on a layer above it ----
  const mini = document.createElement('canvas');
  mini.id = 'mmc-minimap';
  const mctx = mini.getContext('2d');
  let miniRect = null, miniRectAt = 0, miniAt = 0, miniOn = false;
  function miniPlace(now) {
    if (now - miniRectAt < 500 && miniRect) return miniRect;
    miniRectAt = now;
    const md = document.getElementById('mapDisplay');
    if (!md) { miniRect = null; return null; }
    const r = md.getBoundingClientRect();
    const cs = getComputedStyle(md);
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') { miniRect = null; return null; }
    miniRect = { left: r.left, top: r.top, w: r.width, h: r.height };
    const st = mini.style;
    setStyle(st, 'left', r.left + 'px'); setStyle(st, 'top', r.top + 'px');
    setStyle(st, 'width', r.width + 'px'); setStyle(st, 'height', r.height + 'px');
    const dpr = devicePixelRatio || 1;
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (mini.width !== W || mini.height !== H) { mini.width = W; mini.height = H; }
    return miniRect;
  }
  function drawMini(G, now) {
    const want = !!cfg.mapDetail && inHud() && visualsShown();
    document.documentElement.classList.toggle('mmc-mmdetail', !!cfg.mapDetail);
    if (!want) { if (miniOn) { mini.style.display = 'none'; miniOn = false; } return; }
    if (!mini.isConnected && document.body) document.body.appendChild(mini);
    const r = miniPlace(now);
    if (!r) { if (miniOn) { mini.style.display = 'none'; miniOn = false; } return; }
    if (!miniOn) { mini.style.display = 'block'; miniOn = true; miniAt = 0; }
    if (now - miniAt < 250) return;   // markers change slowly: 4 a second
    miniAt = now;
    const dpr = devicePixelRatio || 1;
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mctx.clearRect(0, 0, r.w, r.h);
    mctx.save();
    drawMarkers(mctx, G, r.w, r.h, now, { gold: cfg.mapGold !== false, bosses: cfg.mapBosses !== false, builds: false, dot: 2 });
    mctx.restore();
  }

  // shared by the minimap and the expanded map: gold ore, bosses, buildings
  function drawMarkers(ctx, G, w, h, now, o) {
    if (!G) return;
    const k = w / MAP;
    if (o.gold) {
      ctx.fillStyle = '#f0c23b';
      ctx.beginPath();
      for (const ob of G.objects.values()) {
        if (ob.id >= 0 || ob.type !== 3) continue;
        const x = ob.x * k, y = ob.y * k, r = Math.max(o.dot, ob.scale * k * 0.8);
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (o.builds && G.self) {
      const mine = G.self.sid;
      const byGroup = {};
      for (const ob of G.objects.values()) {
        if (ob.id < 0 || ob.owner !== mine) continue;
        const g = GROUP_BY_ID[ITEM_GROUP[ob.id]];
        if (!g || hidden(cfg.mapBuildHide, g[1])) continue;
        (byGroup[g[0]] || (byGroup[g[0]] = [])).push(ob.x * k, ob.y * k);
      }
      const s = Math.max(2, o.dot * 1.2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      for (const id in byGroup) {
        ctx.fillStyle = GROUP_BY_ID[id][4];
        const a = byGroup[id];
        ctx.beginPath();
        for (let i = 0; i < a.length; i += 2) ctx.rect(a[i] - s, a[i + 1] - s, s * 2, s * 2);
        ctx.fill(); ctx.stroke();
      }
    }
    if (o.bosses) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round'; ctx.miterLimit = 2;
      ctx.font = Math.max(9, Math.round(o.dot * 4.5)) + 'px ' + FONT;
      for (const b of G.bosses.values()) {
        const x = b.x * k, y = b.y * k, r = Math.max(3, o.dot * 2.2);
        ctx.fillStyle = b.dead ? 'rgba(120,120,120,0.9)' : /treasure/i.test(b.name) ? '#f0c23b' : '#eb4d3d';
        ctx.strokeStyle = '#2f2f2f'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (o.labels) {
          const mins = Math.floor((now - b.at) / 60000);
          const t = String(b.name || 'Boss').toUpperCase() + (mins > 0 ? ' · ' + mins + 'm ago' : '');
          ctx.lineWidth = 3; ctx.strokeStyle = '#2f2f2f'; ctx.strokeText(t, x, y - r - 2);
          ctx.fillStyle = '#fff'; ctx.fillText(t, x, y - r - 2);
        }
      }
    }
  }

  // ---- expanded map (hotkey) ----
  const big = document.createElement('canvas');
  big.id = 'mmc-bigmap';
  const bctx = big.getContext('2d');
  let mapOpen = false, bigAt = 0, bigSize = 0;
  function setMapOpen(v) {
    v = !!v;
    if (v === mapOpen) return;
    mapOpen = v;
    bigAt = 0;
    if (!v) big.style.display = 'none';
  }
  const typing = (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('input,textarea,select,[contenteditable="true"]')) return true;
    const a = document.activeElement;
    return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable));
  };
  // Passive: the key still reaches the game; nothing is prevented or sent.
  window.addEventListener('keydown', (e) => {
    if (!cfg.mapExpand || !cfg.mapKey || e.code !== cfg.mapKey || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing(e) || !inHud()) return;
    if (cfg.mapKeyMode === 'toggle') setMapOpen(!mapOpen); else setMapOpen(true);
  }, { capture: true, passive: true });
  window.addEventListener('keyup', (e) => {
    if (cfg.mapKeyMode !== 'toggle' && e.code === cfg.mapKey) setMapOpen(false);
  }, { capture: true, passive: true });
  window.addEventListener('blur', () => { if (cfg.mapKeyMode !== 'toggle') setMapOpen(false); });

  function drawBig(G, now) {
    const want = mapOpen && !!cfg.mapExpand && inHud() && visualsShown();
    if (!want) { if (big.style.display !== 'none') big.style.display = 'none'; if (!inHud()) mapOpen = false; return; }
    if (!big.isConnected && document.body) document.body.appendChild(big);
    const size = Math.round(Math.max(200, Math.min(innerWidth, innerHeight) * Math.max(0.3, Math.min(0.95, (Number(cfg.mapSize) || 70) / 100))));
    const dpr = devicePixelRatio || 1;
    if (size !== bigSize || big.width !== Math.round(size * dpr)) {
      bigSize = size;
      big.width = big.height = Math.round(size * dpr);
      big.style.width = big.style.height = size + 'px';
      bigAt = 0;
    }
    if (big.style.display !== 'block') big.style.display = 'block';
    if (now - bigAt < 100) return;   // 10 a second is plenty for a map
    bigAt = now;
    const ctx = bctx, s = size;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    // background + biomes
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, s, s);
    const k = s / MAP;
    ctx.fillStyle = 'rgba(182,219,102,0.22)'; ctx.fillRect(0, SNOW * k, s, (DESERT - SNOW) * k);
    ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fillRect(0, 0, s, SNOW * k);
    ctx.fillStyle = 'rgba(219,198,102,0.34)'; ctx.fillRect(0, DESERT * k, s, (MAP - DESERT) * k);
    ctx.fillStyle = 'rgba(90,159,212,0.55)'; ctx.fillRect(0, (RIVER - RIVER_HALF) * k, s, RIVER_HALF * 2 * k);
    // grid every 1/8 of the map
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) { const p = Math.round(i * s / 8) + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.moveTo(0, p); ctx.lineTo(s, p); }
    ctx.stroke();
    const dot = Math.max(2, s / 260);
    drawMarkers(ctx, G, s, s, now, { gold: cfg.mapGold !== false, bosses: cfg.mapBosses !== false, builds: cfg.mapBuild !== false, dot, labels: true });
    // tribe members (the positions the game's own minimap shows) and you
    if (G && G.mates) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      for (let i = 0; i + 1 < G.mates.length; i += 2) { const x = G.mates[i] * k, y = G.mates[i + 1] * k; ctx.moveTo(x + dot * 2, y); ctx.arc(x, y, dot * 2, 0, Math.PI * 2); }
      ctx.fill();
    }
    const me = G && G.self;
    if (me && me.alive) {
      G.sample(me, now);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2f2f2f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(me.x * k, me.y * k, dot * 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // title
    ctx.font = Math.round(Math.max(12, s / 34)) + 'px ' + FONT;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    ctx.lineWidth = 3; ctx.strokeStyle = '#2f2f2f';
    const title = 'MAP';
    ctx.strokeText(title, 10, 8); ctx.fillStyle = '#fff'; ctx.fillText(title, 10, 8);
    ctx.restore();
  }

  // ---- one frame (from the client's frame loop) ----
  let lastRun = 0, lastCards = 0, lastHook = 0;
  function frame() {
    const now = performance.now();
    if (now - lastRun < 4) return;
    lastRun = now;
    const G = gd();
    const hud = inHud(), shown = visualsShown(), edit = editing();
    // cards: ~8 updates a second is plenty for numbers
    if (now - lastCards > 120 || cfgRev !== frame.rev) {
      lastCards = now; frame.rev = cfgRev;
      attachCards();
      const live = hud && shown && !!(G && G.self && G.self.alive);
      paintWxp(G, !!cfg.weaponXp && (edit || live));
      paintBuilds(G, !!cfg.buildCounts && (edit || live));
    }
    paintBadges(G, !!cfg.buildCounts && cfg.bcLayout === 'hotbar' && hud && shown && !edit && !!(G && G.self && G.self.alive), now);
    const worldOn = !!(cfg.ownRings || cfg.hitboxes || cfg.turretDots || cfg.turretHatBar);
    if (worldOn && hud && shown && G && G.self) {
      if (!world.isConnected && document.body) document.body.appendChild(world);
      drawWorld(G, now);
    } else if (worldDrawn) clearWorld(innerWidth, innerHeight);
    drawMini(G, now);
    drawBig(G, now);
  }
  frame.rev = -1;
  const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
  hooks.add(() => { lastHook = performance.now(); frame(); });
  // fallback while the game's loop is not running
  setInterval(() => { if (performance.now() - lastHook > 250) frame(); }, 100);
};
