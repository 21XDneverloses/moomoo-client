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
//   Hurt Flash           the screen edges flash red when you take damage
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
  let cfgRev = 0, hurtPreview = -1e9;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.__mmc === 'hurt-test') { hurtPreview = performance.now(); return; }
    if (e.data.__mmc !== 'cfg') return;
    cfg[e.data.key] = e.data.value;
    cfgRev++;
    if (/^map(Colors|Grass|Snow|Desert|Bank|River)$/.test(e.data.key)) mapCols();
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
  // Sandbox servers allow more: the game uses group.sandboxLimit (mills,
  // boost pads, teleporters: 299) or else max(limit * 3, 99). It knows it is
  // on sandbox from the address (the same test is used here); a count over
  // the normal limit also means sandbox (the server allowed it).
  const SANDBOX_LIMIT = { 3: 299, 6: 299, 13: 299 };
  const sandboxHost = (() => {
    try {
      const h = location.hostname;
      return h === 'sandbox.moomoo.io' || h === 'sandbox-dev.moomoo.io' || /^sandbox-[a-z0-9]+\.moomoo\.io$/.test(h);
    } catch (e) { return false; }
  })();
  let sandboxSeen = false;
  function isSandbox(counts) {
    if (sandboxHost || sandboxSeen) return true;
    for (const g of GROUPS) if ((counts[g[0]] || 0) > g[3]) { sandboxSeen = true; return true; }
    return false;
  }
  const limitOf = (g, sandbox) => (sandbox ? SANDBOX_LIMIT[g[0]] || Math.max(g[3] * 3, 99) : g[3]);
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
    // Numbers: XP so far out of the next material, or how much is still needed for it.
    const left = cfg.wxpNum === 'left';
    setText(wxpNum, max ? xp.toLocaleString('en-US') + ' XP'
      : left ? (hi - xp).toLocaleString('en-US') + ' XP to ' + TIER_NAMES[t + 1]
        : xp.toLocaleString('en-US') + ' / ' + hi.toLocaleString('en-US') + ' XP');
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
    const withMax = cfg.bcFormat !== 'placed', sandbox = isSandbox(counts);
    for (let id = 3; id < ITEM_GROUP.length; id++) {
      const g = GROUP_BY_ID[ITEM_GROUP[id]];
      let b = badgeEls.get(id);
      const slot = g && !hidden(cfg.bcHide, g[1]) ? document.getElementById('actionBarItem' + (WEAPON_NAMES.length + id)) : null;
      const r = slot && slot.getClientRects().length ? slot.getBoundingClientRect() : null;
      if (!r || !r.width) { if (b && b.style.display !== 'none') b.style.display = 'none'; continue; }
      if (!b) { b = document.createElement('span'); badges.appendChild(b); badgeEls.set(id, b); }
      const n = counts[g[0]] || 0, max = limitOf(g, sandbox);
      setText(b, withMax ? n + '/' + max : String(n));
      b.classList.toggle('full', n >= max);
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
    const withMax = cfg.bcFormat !== 'placed', sandbox = isSandbox(counts);
    let sig = layout + (withMax ? 'm' : 'p') + (sandbox ? 's' : '');
    const rows = [];
    for (const g of GROUPS) {
      const [id, name, label] = g;
      if (hidden(cfg.bcHide, name)) continue;
      const n = counts[id] || 0, limit = limitOf(g, sandbox);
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

  // ---- world: ownership rings, hitboxes, turret reloads ----
  // Drawn INSIDE the game's canvas when the client's canvas patch is on
  // (bundle-patch.js 'world': the game calls window.__mmcWorldDraw(ctx,
  // camX, camY, players, animals, objectLayers) right after it has drawn the
  // world and the health bars, with its own camera and its own interpolated
  // positions, so every circle sits exactly on what you see). If the patch is
  // off or not found, the same drawing goes on an overlay canvas from the
  // client's own copy of the game state (close, but not frame-exact).
  //
  // Collision sizes are the game's: an object collides at
  // scale * (items, rocks, gold: 1; trees, bushes, cacti: 0.6) * colDiv, a
  // player / animal at its scale. Walk-on items (trap, boost pad, healing
  // pad, teleporter) never block; they go off when a player's circle touches
  // theirs, so for those the ring shows where a player's CENTRE sets them
  // off (their size + a player's 35), dashed. Platforms, spawn pads and
  // blockers can't be touched at all and get no hitbox.
  const world = document.createElement('canvas');
  world.id = 'mmHudWorld';
  const wctx = world.getContext('2d');
  let worldDrawn = false, inCanvasAt = -1e9;
  function sizeWorld(vw, vh) {
    const dpr = devicePixelRatio || 1;
    const W = Math.round(vw * dpr), H = Math.round(vh * dpr);
    if (world.width !== W || world.height !== H) { world.width = W; world.height = H; worldDrawn = false; }
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function clearWorld(vw, vh) { if (worldDrawn) { wctx.clearRect(0, 0, vw, vh); worldDrawn = false; } }

  const PLAYER_R = 35;
  const TRIGGER = { 15: 1, 16: 1, 19: 1, 22: 1 };      // trap, boost pad, healing pad, teleporter
  const NO_BODY = { 18: 1, 20: 1, 21: 1 };             // platform, spawn pad, blocker
  // Item size and place offset by item id (game items list). The game places a
  // held item at your centre + (35 + size + offset) along your aim
  // (player.buildItem: scale + item.scale + (item.placeOffset || 0)).
  const ITEM_SIZE = { 3: 50, 4: 50, 5: 52, 6: 49, 7: 52, 8: 52, 9: 52, 10: 45, 11: 47, 12: 47, 13: 65, 14: 110,
    15: 50, 16: 45, 17: 43, 18: 43, 19: 45, 20: 45, 21: 45, 22: 45 };
  const ITEM_PLACE = { 10: 5, 11: 5, 12: 5, 13: 0, 14: -15 };   // others -5
  // Your aim, as the game works it out (angle from the screen centre to the
  // mouse, from clientX / clientY and the window size). Read only.
  // Only moves the game itself hears count: the game reads the mouse from
  // mousemove on #touch-controls-fullscreen alone (trusted events only), so a
  // move over the hat shop (which blocks it, or Lock Aim stops it), a menu or
  // a coalesced move does not turn you and must not turn the preview either.
  // The listener sits on that element in the capture phase: it runs at the
  // target, before the game's own handler (which stops propagation), and
  // after every window / document listener that might stop the move.
  const GAME_INPUT = 'touch-controls-fullscreen';
  let aimDir = null, heldDir = null, aimEl = null;
  window.__mmcAim = () => aimDir;   // (effects.js: your swing trail)
  const readAim = (e) => {
    if (e.isTrusted === false || typeof e.clientX !== 'number') return;
    aimDir = Math.atan2(e.clientY - window.innerHeight / 2, e.clientX - window.innerWidth / 2);
  };
  // Hook the game's input element (found on the first move, again if the game replaces it).
  const hookAim = () => {
    const el = document.getElementById(GAME_INPUT);
    if (!el || el === aimEl) return;
    if (aimEl && aimEl.removeEventListener) aimEl.removeEventListener('mousemove', readAim, true);
    aimEl = el;
    el.addEventListener('mousemove', readAim, { capture: true, passive: true });
  };
  window.addEventListener('mousemove', hookAim, { capture: true, passive: true });
  function heldSpot(p) {
    const id = p.buildIndex;
    if (!Number.isInteger(id) || !ITEM_SIZE[id]) return null;
    // Q (lock direction) freezes the aim, so the preview freezes too
    if (!p.lockDir || heldDir == null) heldDir = aimDir != null ? aimDir : (p.dir || 0);
    const d = (p.scale || PLAYER_R) + ITEM_SIZE[id] + (ITEM_PLACE[id] != null ? ITEM_PLACE[id] : -5);
    // Drawn from where the game draws you (smooth, like your health bar), so
    // it moves with you every frame. The yes / no is worked out from where
    // the server has you (x2 / y2, its newest update, ~9 a second): that is
    // where the server places it. 1.0.59 drew it there too, so the circle
    // only moved ~9 times a second and looked laggy.
    const cx = Math.cos(heldDir) * d, cy = Math.sin(heldDir) * d;
    const ox = Number.isFinite(p.x2) ? p.x2 : p.x, oy = Number.isFinite(p.y2) ? p.y2 : p.y;
    return { id, x: p.x + cx, y: p.y + cy, sx: ox + cx, sy: oy + cy, r: ITEM_SIZE[id] * (COLDIV[id] || 1), s: ITEM_SIZE[id] };
  }
  // Placement (1.0.59), the game's own check (checkItemLocation): a held item
  // of size s can't go where any active object's centre is closer than
  // s + that object's placement size: its blocker radius if it has one
  // (blocker 300), else items, rocks and gold their size, trees, bushes and
  // cacti 0.36 x their size (getScale(0.6, isItem)). Nothing but platforms
  // goes in the river. So two placement circles that overlap = can't place.
  const BLOCKER = { 21: 300 };
  const objPlace = (o) => o.blocker || (objItem(o) && BLOCKER[o.id]) ||
    o.scale * (objItem(o) || o.type === 2 || o.type === 3 || o.type === 4 ? 1 : 0.36);
  const inRiver = (y) => {
    const c = window.config || {}, m = Number(c.mapScale) || 14400, w = Number(c.riverWidth) || 724;
    return y >= m / 2 - w / 2 && y <= m / 2 + w / 2;
  };
  const objOwner = (o) => (o.owner && typeof o.owner === 'object' ? o.owner.sid : o.owner);
  const objItem = (o) => o.id != null && o.id >= 0;
  const objColDiv = (o) => (objItem(o) ? (o.colDiv || COLDIV[o.id] || 1) : 1);
  const objBody = (o) => o.scale * (objItem(o) || o.type === 2 || o.type === 3 ? 1 : 0.6) * objColDiv(o);
  // the paths of one frame, one per colour
  const PATHS = ['self', 'tribe', 'enemy', 'hbSelf', 'hbTribe', 'hbEnemy', 'hbBuild', 'hbPad', 'hbRes', 'hbAi', 'hbBlock', 'hbOk', 'hbNo'];
  const dots = [];   // filled circles (ownership dots, the held spot's centre): [x, y, r, colour, alpha] in drawing px
  const path = {};
  const used = {};
  const circ = {};   // the same circles as flat [x, y, r, ...] lists, for the game's own renderer
  for (const k of PATHS) circ[k] = [];
  let K = 1, AX = 0, AY = 0;   // world -> drawing: x * K + AX
  let GL = false;              // drawing with the game's renderer (see paintWorld)
  function arcTo(k, wx, wy, wr) {
    if (!(wr > 0)) return;
    const x = wx * K + AX, y = wy * K + AY, r = wr * K;
    circ[k].push(x, y, r);
    if (!GL) { const p = path[k]; p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); }
    used[k] = true;
  }
  // The game draws its world with WebGL behind a small 2D-like API (save,
  // restore, fillRect, line, circle(x, y, r, fill, stroke), ring, text ...):
  // no paths, arcs or dashes. With it, circles are its own stroked circles
  // and dashes / partial arcs are short lines.
  const isGameRenderer = (ctx) => typeof ctx.circle === 'function' && typeof ctx.line === 'function' && typeof ctx.stroke !== 'function';
  function glArc(ctx, x, y, r, a0, a1, dashed) {
    // few segments: each is one draw call of the game's renderer, every frame
    const n = Math.max(8, Math.min(dashed ? 24 : 32, Math.round(Math.abs(a1 - a0) * r / (dashed ? 9 : 6))));
    let px = x + Math.cos(a0) * r, py = y + Math.sin(a0) * r;
    for (let i = 1; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n, nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r;
      if (!dashed || i % 2) ctx.line(px, py, nx, ny);
      px = nx; py = ny;
    }
  }
  function dashLine(ctx, x0, y0, x1, y1, dash) {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.min(200, Math.round(len / Math.max(2, dash))));
    for (let i = 0; i < n; i += 2) {
      const t0 = i / n, t1 = Math.min(1, (i + 1) / n);
      ctx.line(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1);
    }
  }
  const isTribe = (G, sid) => {
    if (G.tribe.has(sid)) return true;
    const p = G.players.get(sid), team = G.selfTeam;
    return !!(p && team != null && p.team != null && p.team === team);
  };
  const hasWorld = () => !!(cfg.ownRings || cfg.hitboxes || cfg.turretDots || (cfg.hitRange && (cfg.hrSelf || cfg.hrEnemy)));

  // ---- Weapon Hit Range (1.0.37) ----
  // Melee weapon range by weapon id (game items list: weapons[i].range; the
  // Wooden Shield has none, it can't hit). The game's hit test (player.gather):
  //   players / animals:     distance - scale * 1.8 <= range
  //   buildings / resources: distance - scale       <= range
  // and the direction to the target's centre within gatherAngle (PI / 2.6)
  // each side of where you face. So a player (scale 35) is hit as soon as
  // their body is within range + 0.8 * 35 of your centre: that is the arc.
  // Buildings / resources: a dashed arc at the plain range. Show (hrMode) picks.
  // Ranged weapons: the shot starts 2 * scale in front of you and flies its
  // projectile's range, x 1.3 with the Marksman Cap (hat 1, aMlt).
  const MELEE_RANGE = { 0: 65, 1: 70, 2: 75, 3: 110, 4: 118, 5: 142, 6: 110, 7: 65, 8: 70, 10: 75, 14: 125 };
  const PLAYER_EXTRA = 0.8 * PLAYER_R;
  const MARKSMAN_HAT = 1, MARKSMAN = 1.3;
  const SHOT_RANGE = { 9: 1000, 12: 1200, 13: 1200, 15: 1400 };
  const SWING = Math.PI / 2.6;
  // -> [kind ('melee' | 'shot'), facing, range, start (shots)] or null
  function rangeOf(p, mine) {
    if (!(p.buildIndex == null || p.buildIndex < 0)) return null;   // holding a building
    const w = p.weaponIndex;
    if (!Number.isInteger(w)) return null;
    let dir = p.dir || 0;
    if (mine && aimDir != null && !p.lockDir) dir = aimDir;
    if (MELEE_RANGE[w] != null) return ['melee', dir, MELEE_RANGE[w], 0];
    if (cfg.hrRanged && SHOT_RANGE[w] != null) {
      const from = 2 * (p.scale || PLAYER_R);
      return ['shot', dir, from + SHOT_RANGE[w] * (p.skinIndex === MARKSMAN_HAT ? MARKSMAN : 1), from];
    }
    return null;
  }

  // src: { objects, players, animals (iterables), live (game objects: true) }
  function paintWorld(ctx, G, src, now) {
    const me = G.self;
    if (!me) return false;
    const rings = !!cfg.ownRings, hb = !!cfg.hitboxes, tDots = !!cfg.turretDots;
    GL = isGameRenderer(ctx);
    for (const k of PATHS) { circ[k].length = 0; if (!GL) path[k] = new Path2D(); used[k] = false; }
    const filter = cfg.ownFilter || 'all';
    const hbBuild = hb && cfg.hbBuild, hbRes = hb && cfg.hbRes;
    const turretArcs = [];
    dots.length = 0;
    let drawn = false;
    // ownership: ring, dot in the middle, or both (1.0.59)
    const ownStyle = cfg.ownStyle || 'dot', ringOn = ownStyle !== 'dot', dotOn = ownStyle !== 'ring';
    const dotR = Math.max(2, Math.min(40, Number(cfg.ownDotSize) || 6));
    const ownCol = { self: cfg.ownSelfColor || '#8bc34a', tribe: cfg.ownTribeColor || '#5a9fd4', enemy: cfg.ownEnemyColor || '#eb4d3d' };
    // the structure you hold: where it would go, and (Placement Check) whether it can
    let held = null;
    if (hb && cfg.hbHeld && cfg.hbBuild) {
      for (const p of src.players) {
        if (p.sid !== me.sid || !p.visible || !(p.health > 0)) continue;
        if (!src.live) G.sample(p, now);
        held = heldSpot(p);
        break;
      }
    }
    const placing = !!(held && cfg.hbPlace !== false);
    let blocked = placing && held.id !== 18 && inRiver(held.sy);
    // 1 px safety: the game rounds your aim and position before the server
    // checks, so a spot with under 1 px to spare can go either way: red
    // close enough to matter for this spot (blocking, or nearly)
    const nearHeld = (o, ps) => { const dx = o.x - held.sx, dy = o.y - held.sy, r = held.s + ps + 90; return dx * dx + dy * dy < r * r; };
    const blocks = (o, ps) => { const dx = o.x - held.sx, dy = o.y - held.sy, r = held.s + ps + 1; return dx * dx + dy * dy < r * r; };
    if (rings || hbBuild || hbRes || tDots || placing) {
      for (const o of src.objects) {
        if (src.live && !o.active) continue;
        if (!src.live && src.out(o.x, o.y)) continue;
        if (objItem(o)) {
          const owner = objOwner(o);
          if (rings && owner != null && owner >= 0) {
            const cat = owner === me.sid ? 'self' : isTribe(G, owner) ? 'tribe' : 'enemy';
            // rings follow the picture (it wobbles when hit), hitboxes don't
            if (filter === 'all' || filter === cat) {
              const wx = o.x + (o.xWiggle || 0), wy = o.y + (o.yWiggle || 0);
              if (ringOn) arcTo(cat, wx, wy, o.scale * 0.95);
              if (dotOn) dots.push(wx * K + AX, wy * K + AY, dotR * K, ownCol[cat], 'own');
            }
          }
          const ps = placing ? objPlace(o) : 0;
          if (placing && nearHeld(o, ps)) {
            // while you hold a structure: the buildings around the spot at
            // their placement size, the ones in the way in red
            if (blocks(o, ps)) { blocked = true; arcTo('hbBlock', o.x, o.y, ps); }
            else if (hbBuild) arcTo('hbBuild', o.x, o.y, ps);
          } else if (hbBuild && !NO_BODY[o.id]) {
            if (TRIGGER[o.id]) arcTo('hbPad', o.x, o.y, objBody(o) + PLAYER_R);
            else arcTo('hbBuild', o.x, o.y, objBody(o));
          }
          if (tDots && o.id === TURRET_ITEM) {
            const d = src.live ? G.objects.get(o.sid) : o;
            if (d && d.shotAt && now - d.shotAt < TURRET_RATE) turretArcs.push(o.x, o.y, (now - d.shotAt) / TURRET_RATE, o.scale);
          }
        } else if (placing && nearHeld(o, objPlace(o))) {
          const ps = objPlace(o);
          if (blocks(o, ps)) { blocked = true; arcTo('hbBlock', o.x, o.y, ps); }
          else if (hbRes) arcTo('hbRes', o.x, o.y, ps);
        } else if (hbRes) arcTo('hbRes', o.x, o.y, objBody(o));
      }
    }
    if (held && placing) {
      // green = it can go here, red = something is in the way (or the river)
      arcTo(blocked ? 'hbNo' : 'hbOk', held.x, held.y, held.s);
      dots.push(held.x * K + AX, held.y * K + AY, 4 * K, blocked ? (cfg.hbNoColor || '#ff3b30') : (cfg.hbOkColor || '#4cd964'), 'held');
    } else if (held && !NO_BODY[held.id]) {
      if (TRIGGER[held.id]) arcTo('hbPad', held.x, held.y, held.r + PLAYER_R);
      else arcTo('hbBuild', held.x, held.y, held.r);
    }
    if (hb && (cfg.hbSelf || cfg.hbTribe || cfg.hbEnemy || (cfg.hbHeld && cfg.hbBuild))) {
      for (const p of src.players) {
        if (!p.visible || !(p.health > 0)) continue;
        const mine = p.sid === me.sid;
        const mate = !mine && (isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam));
        // players under the invisibility hat are not drawn (the game hides them too)
        if (!mine && !mate && p.skinIndex === 10) continue;
        if (!src.live) { G.sample(p, now); if (src.out(p.x, p.y)) continue; }
        const k = mine ? 'hbSelf' : mate ? 'hbTribe' : 'hbEnemy';
        if (cfg[k]) arcTo(k, p.x, p.y, p.scale || PLAYER_R);
      }
    }
    const ranges = [];
    if (cfg.hitRange && (cfg.hrSelf || cfg.hrEnemy)) {
      for (const p of src.players) {
        if (!p.visible || !(p.health > 0)) continue;
        const mine = p.sid === me.sid;
        // My Swing Arc off: only the circles on what you can hit (Outline What You Can Hit)
        if (mine ? !(cfg.hrSelf && cfg.hrSelfArc !== false) : !cfg.hrEnemy) continue;
        if (!mine && (isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam))) continue;
        if (!mine && p.skinIndex === 10) continue;   // invisibility hat: the game hides them too
        if (!src.live) { G.sample(p, now); if (src.out(p.x, p.y)) continue; }
        const r = rangeOf(p, mine);
        if (r) ranges.push(mine, p.x, p.y, r[0], r[1], r[2], r[3]);
      }
    }
    // Outline What You Can Hit: the game's own test (see rangeOf), for you
    // only. A tree's hit circle goes through its points, so it is bigger than
    // the star looks between them: the outline is that circle.
    const marks = [];
    if (cfg.hitRange && cfg.hrSelf && cfg.hrMark) {
      let m = null;
      for (const p of src.players) if (p.sid === me.sid && p.visible && p.health > 0) { m = p; break; }
      const r = m && rangeOf(m, true);
      if (r && r[0] === 'melee') {
        const can = (o, f) => {
          const dx = o.x - m.x, dy = o.y - m.y;
          if (Math.hypot(dx, dy) - o.scale * f > r[2]) return false;
          const d = Math.abs(Math.atan2(dy, dx) - r[1]) % (Math.PI * 2);
          return Math.min(d, Math.PI * 2 - d) <= SWING;
        };
        for (const o of src.objects) if (!(src.live && !o.active) && !o.dontGather && can(o, 1)) marks.push(o.x, o.y, o.scale);
        for (const p of src.players) {
          if (p === m || !p.visible || !(p.health > 0) || p.skinIndex === 10 || isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam)) continue;
          if (!src.live) G.sample(p, now);
          if (can(p, 1.8)) marks.push(p.x, p.y, p.scale || PLAYER_R);
        }
        for (const a of src.animals) {
          if (!a.visible || !(a.health > 0) || (src.live ? !a.active : (a.diver && a.state))) continue;
          if (!src.live) G.sample(a, now);
          if (can(a, 1.8)) marks.push(a.x, a.y, a.scale || PLAYER_R);
        }
      }
    }
    if (hb && cfg.hbAi) {
      for (const a of src.animals) {
        if (!a.visible || !(a.health > 0) || (src.live ? !a.active : (a.diver && a.state))) continue;
        if (!src.live) { G.sample(a, now); if (src.out(a.x, a.y)) continue; }
        arcTo('hbAi', a.x, a.y, a.scale || PLAYER_R);
      }
    }
    ctx.save();
    try {
    ctx.globalAlpha = 1;
    if (!GL) { ctx.lineJoin = 'round'; ctx.setLineDash([]); }
    const ringA = pct(cfg.ownOpacity, 60), plA = pct(cfg.hbPlayerOpacity, 70), bA = pct(cfg.hbBuildOpacity, 55), rA = pct(cfg.hbResOpacity, 45);
    // 1.0.58: line thickness for the rings and for the hitboxes (100% = as before)
    const rW = Math.max(0.3, Math.min(4, (Number(cfg.ownWidth) || 100) / 100)), hW = Math.max(0.3, Math.min(4, (Number(cfg.hbWidth) || 100) / 100));
    const noCol = cfg.hbNoColor || '#ff3b30', okCol = cfg.hbOkColor || '#4cd964';
    const ownOutline = cfg.ownOutline !== false;
    const strokes = [
      ['hbBlock', noCol, Math.max(bA, 0.85), 2.5 * hW], ['hbOk', okCol, 0.95, 3 * hW], ['hbNo', noCol, 0.95, 3 * hW],
      ['self', cfg.ownSelfColor || '#8bc34a', ringA, 3 * rW], ['tribe', cfg.ownTribeColor || '#5a9fd4', ringA, 3 * rW], ['enemy', cfg.ownEnemyColor || '#eb4d3d', ringA, 3 * rW],
      ['hbSelf', cfg.hbSelfColor || '#8bc34a', plA, 2 * hW], ['hbTribe', cfg.hbTribeColor || '#5a9fd4', plA, 2 * hW], ['hbEnemy', cfg.hbEnemyColor || '#eb4d3d', plA, 2 * hW],
      ['hbBuild', cfg.hbBuildColor || '#f0932b', bA, 2 * hW], ['hbPad', cfg.hbBuildColor || '#f0932b', bA, 2 * hW],
      ['hbRes', cfg.hbResColor || '#ffffff', rA, 1.5 * hW], ['hbAi', cfg.hbAiColor || '#ffd84a', rA, 2 * hW],
    ];
    for (const [k, color, alpha, lw] of strokes) {
      if (!used[k]) continue;
      const w = Math.max(1, lw * K);
      // a thin dark rim just outside the placement circles, so they read on
      // grass, snow and sand alike (only a few circles; ownership rings get
      // none: one more circle per building every frame was too costly, the
      // dots carry their dark edge in the same call)
      const edge = k === 'hbOk' || k === 'hbNo' || k === 'hbBlock';
      if (edge) {
        ctx.strokeStyle = 'rgba(0,0,0,' + (alpha * 0.6).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, 1.5 * K);
        const c = circ[k], out = w / 2 + Math.max(0.5, 0.75 * K);
        for (let i = 0; i < c.length; i += 3) {
          if (GL) ctx.circle(c[i], c[i + 1], Math.round(c[i + 2] + out), false, true);
          else { ctx.beginPath(); ctx.arc(c[i], c[i + 1], c[i + 2] + out, 0, Math.PI * 2); ctx.stroke(); }
        }
      }
      ctx.strokeStyle = hexA(color, alpha);
      ctx.lineWidth = w;
      if (GL) {
        const c = circ[k];
        for (let i = 0; i < c.length; i += 3) {
          if (k === 'hbPad') glArc(ctx, c[i], c[i + 1], c[i + 2], 0, Math.PI * 2, true);
          else ctx.circle(c[i], c[i + 1], Math.round(c[i + 2]), false, true);
        }
      } else {
        if (k === 'hbPad') ctx.setLineDash([8 * K, 6 * K]);
        ctx.stroke(path[k]);
        if (k === 'hbPad') ctx.setLineDash([]);
      }
      drawn = true;
    }
    // filled dots: ownership dots (with a dark edge) and the held spot's centre
    for (let i = 0; i < dots.length; i += 5) {
      const x = dots[i], y = dots[i + 1], r = Math.max(2, dots[i + 2]), own = dots[i + 4] === 'own';
      ctx.fillStyle = hexA(dots[i + 3], own ? Math.max(ringA, 0.35) : 1);
      ctx.strokeStyle = 'rgba(0,0,0,' + (own ? (ownOutline ? 0.6 * Math.max(ringA, 0.35) : 0) : 0.6).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1, 2 * K);
      if (GL) ctx.circle(x, y, Math.max(2, Math.round(r)), true, !own || ownOutline);
      else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); if (!own || ownOutline) ctx.stroke(); }
      drawn = true;
    }
    const tColor = /^#[0-9a-f]{6}$/i.test(cfg.turretColor || '') ? cfg.turretColor : '#f0932b';
    // placed turrets: an arc that fills up until the next shot can come
    for (let i = 0; i < turretArcs.length; i += 4) {
      const x = turretArcs[i] * K + AX, y = turretArcs[i + 1] * K + AY, f = turretArcs[i + 2], r = Math.max(6, turretArcs[i + 3] * 0.42 * K);
      ctx.lineWidth = Math.max(2, 4 * K);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      if (GL) ctx.circle(x, y, Math.round(r), false, true);
      else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
      ctx.strokeStyle = tColor;
      if (GL) glArc(ctx, x, y, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2, false);
      else { ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); }
      drawn = true;
    }
    if (marks.length) {
      ctx.strokeStyle = hexA(cfg.hrSelfColor || '#ffffff', pct(cfg.hrOpacity, 60));
      ctx.lineWidth = Math.max(2, 4 * K);
      for (let i = 0; i < marks.length; i += 3) {
        const x = marks[i] * K + AX, y = marks[i + 1] * K + AY, r = marks[i + 2] * K;
        if (GL) ctx.circle(x, y, Math.round(r), false, true);
        else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
      }
      drawn = true;
    }
    // weapon hit range: the swing arc (melee) or the shot line (ranged)
    if (ranges.length) {
      const hrA = pct(cfg.hrOpacity, 60);
      for (let i = 0; i < ranges.length; i += 7) {
        const mine = ranges[i], x = ranges[i + 1] * K + AX, y = ranges[i + 2] * K + AY, kind = ranges[i + 3], dir = ranges[i + 4], r = (ranges[i + 5] + (kind === 'melee' ? PLAYER_EXTRA : 0)) * K;
        ctx.strokeStyle = hexA(mine ? (cfg.hrSelfColor || '#ffffff') : (cfg.hrEnemyColor || '#eb4d3d'), hrA);
        ctx.lineWidth = Math.max(1, 2 * K);
        if (kind === 'shot') {
          const s = ranges[i + 6] * K, sx = x + Math.cos(dir) * s, sy = y + Math.sin(dir) * s;
          const ex = x + Math.cos(dir) * r, ey = y + Math.sin(dir) * r;
          if (GL) dashLine(ctx, sx, sy, ex, ey, 10 * K);
          else { ctx.setLineDash([10 * K, 8 * K]); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]); }
        } else {
          // solid: a player whose edge touches it gets hit; dashed: the same for a building / resource
          const mode = cfg.hrMode || 'both', rb = ranges[i + 5] * K;
          const a0 = dir - SWING, a1 = dir + SWING, ro = mode === 'objects' ? rb : r;
          const x0 = x + Math.cos(a0) * ro, y0 = y + Math.sin(a0) * ro, x1 = x + Math.cos(a1) * ro, y1 = y + Math.sin(a1) * ro;
          if (GL) { ctx.line(x, y, x0, y0); ctx.line(x, y, x1, y1); }
          else { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.lineTo(x1, y1); ctx.stroke(); }
          if (mode !== 'objects') {
            if (GL) glArc(ctx, x, y, r, a0, a1, false);
            else { ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke(); }
          }
          if (mode !== 'players') {
            if (GL) glArc(ctx, x, y, rb, a0, a1, true);
            else { ctx.setLineDash([8 * K, 6 * K]); ctx.beginPath(); ctx.arc(x, y, rb, a0, a1); ctx.stroke(); ctx.setLineDash([]); }
          }
        }
        drawn = true;
      }
    }
    } finally { ctx.restore(); }   // the game's renderer keeps its own save stack: always balanced
    return drawn;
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

  // ---- Turret Gear reload (shown once you own the hat; dimmed while you wear another) ----
  // Style 'bar': a bar under the Autohit label (screen centre = you, sized
  // like that label). Style 'dot': a third circle beside your weapon reload
  // dots, drawn by the game-canvas patch through window.__mmcTurretDot().
  function turretState(G, now) {
    const me = G && G.self;
    if (!cfg.turretHatBar || !me || !me.alive) return null;
    // worn = the hat your player update says, or it fired in the last 2.5 s
    const worn = me.skinIndex === TURRET_HAT || (me.hatShotAt > 0 && now - me.hatShotAt < HAT_RATE + 100);
    if (!worn && !(G.ownedHats && G.ownedHats.has(TURRET_HAT))) return null;
    // progress since the last shot, worn or not: swapping hats never refills it
    const f = me.hatShotAt > 0 ? Math.min(1, (now - me.hatShotAt) / HAT_RATE) : 1;
    return { f, worn };
  }
  const turretColor = () => (/^#[0-9a-f]{6}$/i.test(cfg.turretColor || '') ? cfg.turretColor : '#f0932b');
  window.__mmcTurretDot = function () {
    try {
      if (cfg.turretHatStyle !== 'dot' || !inHud() || !visualsShown()) return null;
      const t = turretState(gd(), performance.now());
      return t ? { f: t.f, worn: t.worn, color: turretColor() } : null;
    } catch (e) { return null; }
  };
  // ---- Reload Bars (1.0.58): the Reload card's Style / Show / Position / colours ----
  // Called by the game for every health bar it draws (bundle-patch.js 'fx',
  // window.__mmcDotsDraw), with its own canvas, circle helper and the bar's
  // spot (x = centre, y = top of the dark box). Returns true when it drew
  // this unit's reload itself; false = the classic dots (or nothing) as before.
  // Only the game's own renderer calls are used (fillRoundRect, its circle).
  const RL_DARK = '#3d3f42';
  const colOr = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
  const reloadClassic = () => (cfg.reloadStyle || 'dots') === 'dots' && (cfg.reloadWho || 'self') === 'self' && (cfg.reloadPos || 'above') === 'above' &&
    !cfg.reloadHideReady && !cfg.reloadOnlyHeld && (Number(cfg.reloadSize) || 100) === 100 &&
    colOr(cfg.reloadPrimary, '#3399ff').toLowerCase() === '#3399ff' && colOr(cfg.reloadSecondary, '#ff69b4').toLowerCase() === '#ff69b4';
  window.__mmcReloadOwn = () => !reloadClassic();
  window.__mmcReloadDraw = function (A, ue, p, x, y) {
    try {
      if (!cfg.reloadDots || !p || !p.isPlayer || !A || !visualsShown() || reloadClassic()) return false;
      const G = gd(), me = G && G.self;
      if (!G || !me) return false;
      const mine = p.sid === me.sid;
      const who = cfg.reloadWho || 'self';
      if (!mine) {
        if (who === 'self') return false;
        if (who === 'enemies' && isTribe(G, p.sid)) return true;
      }
      const e = mine ? me : G.players.get(p.sid);
      if (!e || e.alive === false) return true;
      const now = performance.now();
      const k = Math.max(0.5, Math.min(2.5, (Number(cfg.reloadSize) || 100) / 100));
      const style = cfg.reloadStyle || 'dots';
      const below = cfg.reloadPos === 'below';
      const cols = [colOr(cfg.reloadPrimary, '#3399ff'), colOr(cfg.reloadSecondary, '#ff69b4')];
      const held = e.buildIndex < 0 ? e.weaponIndex : null;
      const ga = A.globalAlpha;
      // the box's height: 17, or taller with Health Bar Size (Below Bar goes under it)
      let boxH = 17;
      try { if (barFor(p) && !cfg.hbarVertical) boxH = Math.max(1, 8 * barNum(cfg.hbarThick, 50, 400, 100) / 100) + 9; } catch (err) { boxH = 17; }
      const parts = [];
      for (let i = 0; i < 2; i++) {
        const w = e.weapons && e.weapons[i];
        if (w == null) continue;
        if (cfg.reloadOnlyHeld && w !== held) continue;
        const f = G.reloadFrac ? G.reloadFrac(e, w, now) : (G.reloadLeft(e, w, now) > 0 ? 0 : 1);
        if (cfg.reloadHideReady && f >= 1) continue;
        parts.push({ i, f });
      }
      const t = mine && window.__mmcTurretDot ? window.__mmcTurretDot() : null;
      if (!parts.length && !t) return true;
      if (style === 'bars') {
        const W = 100 * k, h = Math.max(3, 6 * k), gap = 4 * k;
        const yy = below ? y + boxH + 3 : y - h - 4;
        const n = parts.length, bw = n === 2 ? (W - gap) / 2 : W * 0.6;
        parts.forEach((q, j) => {
          const bx = n === 2 ? x - W / 2 + j * (bw + gap) : x - bw / 2;
          A.fillStyle = RL_DARK; A.fillRoundRect(bx, yy, bw, h, h / 2);
          const fw = Math.max(0, (bw - 2) * q.f);
          if (fw > 0.5) { A.fillStyle = q.f >= 1 ? cols[q.i] : cols[q.i]; A.globalAlpha = ga * (q.f >= 1 ? 1 : 0.75); A.fillRoundRect(bx + 1, yy + 1, fw, h - 2, (h - 2) / 2); A.globalAlpha = ga; }
        });
        if (t) {
          const tw = 22 * k, tx = x + W / 2 + 6 * k;
          A.globalAlpha = ga * (t.worn ? 1 : 0.45);
          A.fillStyle = RL_DARK; A.fillRoundRect(tx, yy, tw, h, h / 2);
          if (t.f > 0) { A.fillStyle = t.f >= 1 ? t.color : t.color; A.fillRoundRect(tx + 1, yy + 1, Math.max(1, (tw - 2) * t.f), h - 2, (h - 2) / 2); }
          A.globalAlpha = ga;
        }
        return true;
      }
      // dots / clock: circles, 12 px each side of the centre (like the game's spacing)
      const r = 5 * k, yy = below ? y + boxH + 4 + r : y - 10 * k;
      const spot = (i) => x + (i === 0 ? -12 : 12) * k;
      for (const q of parts) {
        A.strokeStyle = RL_DARK; A.lineWidth = 2;
        if (style === 'clock') {
          A.fillStyle = q.f >= 1 ? cols[q.i] : RL_DARK; ue(spot(q.i), yy, r);
          if (q.f < 1 && q.f > 0) { A.fillStyle = cols[q.i]; ue(spot(q.i), yy, Math.max(1, (r - 1) * q.f), void 0, true); }
        } else {
          A.fillStyle = q.f >= 1 ? cols[q.i] : RL_DARK; ue(spot(q.i), yy, r);
        }
      }
      if (t) {
        A.globalAlpha = ga * (t.worn ? 1 : 0.45);
        A.strokeStyle = RL_DARK; A.lineWidth = 2; A.fillStyle = t.f >= 1 ? t.color : RL_DARK; ue(x + 36 * k, yy, r);
        if (t.f < 1 && t.f > 0) { A.fillStyle = t.color; ue(x + 36 * k, yy, Math.max(1, (r - 1) * t.f), void 0, true); }
        A.globalAlpha = ga;
      }
      return true;
    } catch (err) { return false; }
  };
  const tBarEl = div('', 'mmc-turretbar');
  tBarEl.style.cssText = 'position:fixed;left:50%;pointer-events:none;z-index:101;display:none;background:#3d3f42;box-sizing:border-box;transform:translateX(-50%)';
  const tBarFill = div('', '');
  tBarFill.style.cssText = 'height:100%;width:0';
  tBarEl.append(tBarFill);
  let tBarKey = '';
  function drawTurretBar(G, now, live) {
    const t = live && cfg.turretHatStyle !== 'dot' ? turretState(G, now) : null;
    if (!t) { if (tBarEl.style.display !== 'none') tBarEl.style.display = 'none'; return; }
    if (!tBarEl.isConnected && document.body) document.body.appendChild(tBarEl);
    // same size rule as the Autohit label (visuals.js): 16 px text at cy + 100
    const w = innerWidth, h = innerHeight;
    const sc = Math.max(w / 1920, h / (1080 * 1.15), Math.sqrt(w * h / (1920 * 1080)));
    const pad = Math.max(2, Math.round(2.5 * sc));
    const drop = window.__mmcBarDrop ? window.__mmcBarDrop() : 0;
    const key = w + 'x' + h + 'x' + drop;
    if (key !== tBarKey) {
      tBarKey = key;
      Object.assign(tBarEl.style, { top: Math.round(h / 2 + (113 + drop) * sc) + 'px', width: Math.round(84 * sc) + 'px', height: Math.round(11 * sc) + 'px',
        borderRadius: Math.round(6 * sc) + 'px', padding: pad + 'px' });
      tBarFill.style.borderRadius = Math.round(4 * sc) + 'px';
    }
    setStyle(tBarEl.style, 'display', 'block');
    setStyle(tBarEl.style, 'opacity', t.worn ? '1' : '0.45');
    setStyle(tBarFill.style, 'width', (t.f * 100).toFixed(1) + '%');
    setStyle(tBarFill.style, 'background', t.f >= 1 ? '#8ecc51' : turretColor());
  }

  // overlay fallback: the client's copy of the game state, its own camera
  const near = [];
  let nearAt = -1e9, nearCount = -1, nearX = 0, nearY = 0;
  function drawWorld(G, now) {
    const vp = G.viewport, cam = G.camera, me = G.self;
    const vw = innerWidth, vh = innerHeight;
    sizeWorld(vw, vh);
    clearWorld(vw, vh);
    if (!vp || !cam || !me) return;
    const sc = vp.scale, hw = vw / 2, hh = vh / 2, pad = 260;
    const minX = cam.x - hw / sc - pad, maxX = cam.x + hw / sc + pad, minY = cam.y - hh / sc - pad, maxY = cam.y + hh / sc + pad;
    K = sc; AX = hw - cam.x * sc; AY = hh - cam.y * sc;
    // Every object seen so far stays known (thousands after a while), so the
    // ones around the screen are picked out only when something was placed or
    // broken, or every 100 ms (nobody crosses 200 units in that time).
    if (now - nearAt >= 100 || nearCount !== G.objects.size || Math.abs(cam.x - nearX) > 200 || Math.abs(cam.y - nearY) > 200) {
      nearAt = now; nearCount = G.objects.size; nearX = cam.x; nearY = cam.y; near.length = 0;
      for (const o of G.objects.values()) if (o.x > minX - 200 && o.x < maxX + 200 && o.y > minY - 200 && o.y < maxY + 200) near.push(o);
    }
    worldDrawn = paintWorld(wctx, G, {
      live: false, objects: near, players: [...G.players.values()], animals: [...G.animals.values()],   // (looped over more than once)
      out: (x, y) => x < minX || x > maxX || y < minY || y > maxY,
    }, now) || worldDrawn;
  }

  // in the game's canvas (called by the game, see bundle-patch.js 'world')
  const liveObjs = [];
  window.__mmcWorldDraw = function (ctx, camX, camY, players, animals, layers) {
    try {
      if (!hasWorld() || !inHud() || !visualsShown()) return;
      const G = gd();
      if (!G || !G.self || !ctx || !Array.isArray(players)) return;
      const now = performance.now();
      liveObjs.length = 0;
      if (layers) for (const k in layers) { const l = layers[k]; if (Array.isArray(l)) for (let i = 0; i < l.length; i++) liveObjs.push(l[i]); }
      K = 1; AX = -camX; AY = -camY;
      paintWorld(ctx, G, { live: true, objects: liveObjs, players, animals: Array.isArray(animals) ? animals : [] }, now);
      liveObjs.length = 0;
      inCanvasAt = now;   // drawn here: the overlay stands down
    } catch (e) {
      // never break the game's frame; the overlay takes over
      liveObjs.length = 0;
      if (!window.__mmcWorldErr) { window.__mmcWorldErr = String(e && e.message || e); try { console.warn('[MooMoo Client] in-canvas world drawing failed, using the overlay:', window.__mmcWorldErr); } catch (x) { /* */ } }
    }
  };

  // ---- Custom Chat Colours (1.0.37) ----
  // The game asks window.__mmcChatText(renderer, player) for the renderer to
  // draw a chat bubble's text with (bundle-patch.js 'chatColor'). Off: its
  // own renderer. On: one reused wrapper whose text() passes everything to
  // the game's renderer with only the colour changed (yours / tribe / others,
  // tribe from the server's clan list and team). Only changes what you see.
  const chatR = { r: null, color: '#ffffff', text(s, x, y, size, o) {
    const opt = Object.assign({}, o && typeof o === 'object' ? o : null, { color: this.color });
    return this.r.text(s, x, y, size, opt);
  } };
  window.__mmcChatText = function (r, p) {
    try {
      if (!cfg.chatColors || !r || !p) return r;
      const G = gd(), me = G && G.self;
      const mine = !!(me && p.sid === me.sid);
      const mate = !mine && !!(G && (isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam)));
      const c = mine ? cfg.chatSelfColor : mate ? cfg.chatTribeColor : cfg.chatOtherColor;
      if (!/^#[0-9a-f]{6}$/i.test(c || '')) return r;
      chatR.r = r; chatR.color = c;
      return chatR;
    } catch (e) { return r; }
  };

  // ---- Custom Name Colours ----
  // The game asks window.__mmcNameColor(player) for the colour of a name it is
  // about to draw (bundle-patch.js 'nameColor'). undefined = the game's own
  // colour. Players only (animals keep theirs); team = the server's clan list
  // or same team. Only changes what you see.
  window.__mmcNameColor = function (p) {
    try {
      if (!cfg.nameColors || !p || !p.isPlayer) return void 0;
      const G = gd(), me = G && G.self;
      const mine = !!(me && p.sid === me.sid);
      const mate = !mine && !!(G && (isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam)));
      const c = mine ? cfg.nameSelfColor : mate ? cfg.nameTeamColor : cfg.nameEnemyColor;
      return /^#[0-9a-f]{6}$/i.test(c || '') ? c : void 0;
    } catch (e) { return void 0; }
  };

  // ---- Name Opacity (1.0.55) ----
  // The game asks window.__mmcNameAlpha(player, isMe) for the opacity of a
  // whole name label (clan tag, name, crown, icon) before drawing it
  // (bundle-patch.js 'nameAlpha'); 1 = as the game draws it. Your name, your
  // tribe's, everyone else's and animals' each have their own slider. Focus
  // Mode still decides which names are drawn at all (Keep My Name, Show),
  // this only fades the ones that are. Only changes what you see.
  window.__mmcNameAlpha = function (p, me) {
    try {
      if (!cfg.nameAlphaOn || !p) return 1;
      if (!p.isPlayer) return pct(cfg.nameAlphaAnimal, 100);
      if (me) return pct(cfg.nameAlphaSelf, 100);
      const G = gd();
      const mate = !!(G && (isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam)));
      return pct(mate ? cfg.nameAlphaTeam : cfg.nameAlphaEnemy, 100);
    } catch (e) { return 1; }
  };

  // ---- Map Colours (1.0.55) ----
  // The game's ground fill (grass, snow, desert, the river's sand bank and
  // water) asks window.__mmcMapCol.<part> first (bundle-patch.js 'mapColor');
  // null = the game's own colours. Only the ground colour changes.
  function mapCols() {
    const ok = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
    window.__mmcMapCol = cfg.mapColors ? { grass: ok(cfg.mapGrass), snow: ok(cfg.mapSnow), desert: ok(cfg.mapDesert), bank: ok(cfg.mapBank), river: ok(cfg.mapRiver) } : null;
  }
  mapCols();

  // ---- Health Bar Size (1.0.39) ----
  // The game draws a unit's health bar as a dark box (2 x healthBarWidth +
  // 2 x healthBarPad wide, 17 tall, under the unit at scale + nameY) and a
  // green / red fill inside it. Both calls come here (bundle-patch.js 'bars')
  // with the game's own arguments. Off, or a unit the card leaves out: drawn
  // exactly as the game would. On: Length / Thickness scale the fill (the
  // box keeps its padding around it), and Upright stands the bar beside the
  // unit, emptying from the top down. Only changes what you see.
  const barLbl = { p: null, x: 0, y: 0 };
  const barNum = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const isUnitPlayer = (p) => p.isPlayer === true || (p.isAI !== true && p.weaponIndex !== undefined);
  const barFor = (p) => {
    if (!cfg.hbarOn || !p || !visualsShown()) return false;
    const who = cfg.hbarWho;
    if (who !== 'players' && who !== 'self') return true;
    if (!isUnitPlayer(p)) return false;
    if (who === 'players') return true;
    const G = gd(), me = G && G.self;
    return !!(me && p.sid === me.sid);
  };
  // Health Bar Colours (1.0.58, Health Bar Size card): the fill in your own
  // colours for you / tribe / enemies / animals, and a Low Health colour
  function barColor(A, p) {
    try {
      if (!cfg.hbarOn || !cfg.hbarColors || !p || !visualsShown()) return;
      const G = gd(), me = G && G.self;
      const f = p.maxHealth > 0 ? p.health / p.maxHealth : 1;
      let c;
      if (cfg.hbarLow && f * 100 < barNum(cfg.hbarLowPct, 5, 90, 30)) c = cfg.hbarLowColor;
      else if (!isUnitPlayer(p)) c = cfg.hbarAnimalColor;
      else if (me && p.sid === me.sid) c = cfg.hbarSelfColor;
      else if (G && (isTribe(G, p.sid) || (p.team != null && p.team === G.selfTeam))) c = cfg.hbarTeamColor;
      else c = cfg.hbarEnemyColor;
      if (/^#[0-9a-f]{6}$/i.test(c || '')) A.fillStyle = c;
    } catch (e) { /* the game's own colour */ }
  }
  window.__mmcBarRR = function (A, p, E, kind, x, y, w, h, r) {
    if (kind === 1) barColor(A, p);
    let custom = false;
    try { custom = barFor(p) && !!E; } catch (e) { custom = false; }
    if (!custom) { if (kind === 1 && barLbl.p === p) barLbl.p = null; return A.fillRoundRect(x, y, w, h, r); }
    try {
      const W0 = barNum(E.healthBarWidth, 1, 500, 50), pad = barNum(E.healthBarPad, 0, 50, 4.5), nameY = barNum(E.nameY, -500, 500, 34);
      // where the game put it: the bar's centre line and the box's top edge
      const cx = kind === 0 ? x + w / 2 : x + W0, top = kind === 0 ? y : y - pad;
      const len = 2 * W0 * barNum(cfg.hbarLength, 50, 300, 100) / 100;
      const th = Math.max(1, (17 - 2 * pad) * barNum(cfg.hbarThick, 50, 400, 100) / 100);
      const f = p.maxHealth > 0 ? Math.max(0, Math.min(1, p.health / p.maxHealth)) : 0;
      if (cfg.hbarVertical) {
        const sc = barNum(p.scale, 1, 500, 35);
        const py = top - sc - nameY;                                   // the unit's centre
        const side = cfg.hbarSide === 'left' ? -1 : 1;
        const bx = cx + side * (sc + 10 + pad + th / 2);             // the bar's centre line
        const bTop = py - len / 2;
        if (kind === 0) return A.fillRoundRect(bx - th / 2 - pad, bTop - pad, th + 2 * pad, len + 2 * pad, r);
        // the label goes under the upright bar (it is too narrow to hold it)
        barLbl.p = p; barLbl.x = bx; barLbl.y = bTop + len + pad + 14;
        const fh = len * f;
        return A.fillRoundRect(bx - th / 2, bTop + len - fh, th, fh, r);
      }
      if (kind === 0) return A.fillRoundRect(cx - len / 2 - pad, top, len + 2 * pad, th + 2 * pad, r);
      barLbl.p = p; barLbl.x = cx; barLbl.y = top + pad + th / 2 + 3;  // the game's label: 3 below the middle
      return A.fillRoundRect(cx - len / 2, top + pad, len * f, th, r);
    } catch (e) {
      return A.fillRoundRect(x, y, w, h, r);
    }
  };
  // where the HP label goes for the bar just drawn (null = where the game puts it)
  window.__mmcBarLabel = function (p) { return barLbl.p && barLbl.p === p ? barLbl : null; };
  // how much lower your own bar now ends (game units), so the Autohit label and
  // the Turret Gear bar under it move down with it
  window.__mmcBarDrop = function () {
    try {
      if (!window.__mmcBarsHooked || !cfg.hbarOn || cfg.hbarVertical || !visualsShown()) return 0;
      return Math.max(0, (17 - 9) * (barNum(cfg.hbarThick, 50, 400, 100) / 100 - 1));
    } catch (e) { return 0; }
  };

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
    drawMarkers(mctx, G, r.w, r.h, now, { gold: !!cfg.mapGold, bosses: !!cfg.mapBosses, builds: !!cfg.miniBuild, pics: false, dot: 1.4, res: resKinds() });
    mctx.restore();
  }

  // resources on the maps: type 0 tree, 1 bush (a cactus in the desert), 2 rock
  const RES_COLORS = { tree: '#2f7d32', rock: '#9e9e9e', bush: '#8bd45a', cactus: '#a3a83a' };
  function resKinds() {
    if (!cfg.mapTrees && !cfg.mapRocks && !cfg.mapBushes && !cfg.mapCacti) return null;
    return { tree: !!cfg.mapTrees, rock: !!cfg.mapRocks, bush: !!cfg.mapBushes, cactus: !!cfg.mapCacti };
  }
  const resPaths = { tree: null, rock: null, bush: null, cactus: null };
  // o.k = pixels per world unit, o.ox / o.oy = world point at the map's top
  // left (the whole map: k = w / MAP and 0, 0; zoomed: a window around you)
  function drawResources(ctx, G, o, dot, kinds) {
    const k = o.k, ox = o.ox, oy = o.oy, W = o.w, H = o.h;
    for (const n in resPaths) resPaths[n] = kinds[n] ? new Path2D() : null;
    for (const ob of G.objects.values()) {
      if (ob.id >= 0 || ob.type > 2) continue;
      const n = ob.type === 0 ? 'tree' : ob.type === 2 ? 'rock' : ob.y >= DESERT ? 'cactus' : 'bush';
      const p = resPaths[n];
      if (!p) continue;
      const x = (ob.x - ox) * k, y = (ob.y - oy) * k, r = Math.max(dot * 0.6, ob.scale * k * (ob.type === 2 ? 0.8 : 0.5));
      if (x < -r || y < -r || x > W + r || y > H + r) continue;
      p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2);
    }
    for (const n in resPaths) if (resPaths[n]) { ctx.fillStyle = RES_COLORS[n]; ctx.fill(resPaths[n]); }
  }
  // The game's own picture of a building (its world sprite, texture packs
  // included), from the game's sprite function (texpatch.js exposes it).
  // null = not available (the game was updated): coloured squares instead.
  function buildSprite(id) {
    try {
      const f = window.__mmcTexFns && window.__mmcTexFns();
      if (!f || !f.item || !f.list || !f.list[id]) return null;
      const c = f.item(f.list[id], false);
      return c && c.width ? c : null;
    } catch (e) { return null; }
  }
  const OWNER_RING = { self: null, tribe: '#5a9fd4', enemy: '#eb4d3d' };

  // shared by the minimap and the expanded map: resources, gold ore, bosses, buildings
  function drawMarkers(ctx, G, w, h, now, o) {
    if (!G) return;
    if (o.k == null) { o.k = w / MAP; o.ox = 0; o.oy = 0; }
    o.w = w; o.h = h;
    const k = o.k, ox = o.ox, oy = o.oy;
    const vis = (x, y, r) => x >= -r && y >= -r && x <= w + r && y <= h + r;
    if (o.res) drawResources(ctx, G, o, o.dot, o.res);
    if (o.gold) {
      ctx.fillStyle = '#f0c23b';
      ctx.beginPath();
      for (const ob of G.objects.values()) {
        if (ob.id >= 0 || ob.type !== 3) continue;
        const x = (ob.x - ox) * k, y = (ob.y - oy) * k, r = Math.max(o.dot, ob.scale * k * 0.8);
        if (!vis(x, y, r)) continue;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (o.builds && G.self) {
      const mine = G.self.sid;
      const want = { self: true, tribe: !!o.tribe, enemy: !!o.enemy };
      const pics = o.pics !== false;
      const byGroup = {}, rings = [], spr = {};
      const minPx = Math.max(3, o.minIcon || 8);
      for (const ob of G.objects.values()) {
        if (ob.id < 0) continue;
        const who = ob.owner === mine ? 'self' : ob.owner >= 0 && isTribe(G, ob.owner) ? 'tribe' : 'enemy';
        if (!want[who]) continue;
        const g = GROUP_BY_ID[ITEM_GROUP[ob.id]];
        if (!g || hidden(cfg.mapBuildHide, g[1])) continue;
        const x = (ob.x - ox) * k, y = (ob.y - oy) * k;
        const sp = pics ? (ob.id in spr ? spr[ob.id] : (spr[ob.id] = buildSprite(ob.id))) : null;
        if (sp) {
          // true size on the map, but never smaller than the icon size
          const z = Math.max(minPx, sp.width * k);
          if (!vis(x, y, z)) continue;
          ctx.save(); ctx.translate(x, y); if (ob.dir) ctx.rotate(ob.dir);
          ctx.drawImage(sp, -z / 2, -z / 2, z, z);
          ctx.restore();
          if (OWNER_RING[who]) rings.push(x, y, z * 0.42, who);
        } else {
          if (!vis(x, y, 6)) continue;
          (byGroup[g[0]] || (byGroup[g[0]] = [])).push(x, y);
          if (OWNER_RING[who]) rings.push(x, y, Math.max(2, o.dot * 1.2) + 1.5, who);
        }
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
      // tribe / enemy buildings get a ring in the Ownership Rings colours
      ctx.lineWidth = 1.5;
      for (let i = 0; i < rings.length; i += 4) {
        ctx.strokeStyle = rings[i + 3] === 'tribe' ? colOr(cfg.ownTribeColor, OWNER_RING.tribe) : colOr(cfg.ownEnemyColor, OWNER_RING.enemy);
        ctx.beginPath(); ctx.arc(rings[i], rings[i + 1], rings[i + 2], 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (o.bosses) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round'; ctx.miterLimit = 2;
      ctx.font = Math.max(9, Math.round(o.dot * 4.5)) + 'px ' + FONT;
      for (const b of G.bosses.values()) {
        const x = (b.x - ox) * k, y = (b.y - oy) * k, r = Math.max(3, o.dot * 2.2);
        if (!vis(x, y, 40)) continue;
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
  // Typing a chat message (or in any text box, or the mod menu) never opens the map.
  const shown = (id) => {
    const n = document.getElementById(id);
    if (!n) return false;
    if (n.style.display === 'none') return false;
    if (n.style.display) return true;
    return getComputedStyle(n).display !== 'none';
  };
  // Typing = a box that takes text (the game's own rule: not a checkbox,
  // slider, button, colour or file input), or the client's menu is open.
  const NOT_TEXT = { checkbox: 1, radio: 1, button: 1, submit: 1, reset: 1, range: 1, color: 1, file: 1, image: 1 };
  const textBox = (n) => !!n && !!n.tagName && (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable ||
    (n.tagName === 'INPUT' && !NOT_TEXT[(n.type || 'text').toLowerCase()]));
  const typing = (e) => {
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (textBox(t) || textBox(document.activeElement)) return true;
    if (document.querySelector && document.querySelector('#mmc-settings-host[data-open]')) return true;
    return shown('chatHolder');   // the game's chat box is open
  };
  // Passive: a key still reaches the game; nothing is prevented or sent.
  const mapDown = (e) => {
    if (!cfg.mapExpand || !cfg.mapKey || e.code !== cfg.mapKey || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing(e) || !inHud()) return;
    if (cfg.mapKeyMode === 'toggle') setMapOpen(!mapOpen); else setMapOpen(true);
    return true;
  };
  const mapUp = (e) => { if (cfg.mapKeyMode !== 'toggle' && e.code === cfg.mapKey) setMapOpen(false); };
  window.addEventListener('keydown', mapDown, { capture: true, passive: true });
  window.addEventListener('keyup', mapUp, { capture: true, passive: true });
  // The same from a mouse button (mousekeys.js); that click stays out of the game.
  window.addEventListener('mmc-key', (e) => {
    const [what, code] = String(e.detail).split(' ');
    if (what === 'up') mapUp({ code });
    else if (what === 'down' && mapDown({ code, target: document.activeElement })) e.preventDefault();
  });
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
    const me = G && G.self;
    if (me && me.alive) G.sample(me, now);
    // Zoom (1.0.58): the whole map, or a window around you (2x / 4x / 8x)
    const zoom = Math.max(1, Math.min(8, Number(cfg.mapZoom) || 1));
    const span = MAP / zoom;
    let ox = 0, oy = 0;
    if (zoom > 1) {
      const cx = me ? me.x : MAP / 2, cy = me ? me.y : MAP / 2;
      ox = Math.max(0, Math.min(MAP - span, cx - span / 2));
      oy = Math.max(0, Math.min(MAP - span, cy - span / 2));
    }
    const k = s / span;
    const X = (wx) => (wx - ox) * k, Y = (wy) => (wy - oy) * k;
    // background + biomes
    ctx.fillStyle = 'rgba(0,0,0,' + (pct(cfg.mapOpacity, 50)).toFixed(2) + ')'; ctx.fillRect(0, 0, s, s);
    const band = (y0, y1, col) => { const a = Math.max(0, Y(y0)), b = Math.min(s, Y(y1)); if (b > a) { ctx.fillStyle = col; ctx.fillRect(0, a, s, b - a); } };
    band(SNOW, DESERT, 'rgba(182,219,102,0.22)');
    band(0, SNOW, 'rgba(255,255,255,0.32)');
    band(DESERT, MAP, 'rgba(219,198,102,0.34)');
    band(RIVER - RIVER_HALF, RIVER + RIVER_HALF, 'rgba(90,159,212,0.55)');
    // grid every 1/8 of the map, with A-H / 1-8 labels (Grid Labels)
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const px = Math.round(X(i * MAP / 8)) + 0.5, py = Math.round(Y(i * MAP / 8)) + 0.5;
      if (px > 0 && px < s) { ctx.moveTo(px, 0); ctx.lineTo(px, s); }
      if (py > 0 && py < s) { ctx.moveTo(0, py); ctx.lineTo(s, py); }
    }
    ctx.stroke();
    const dot = Math.max(2, s / 260) * Math.min(2, Math.sqrt(zoom));
    const mo = { gold: !!cfg.mapGold, bosses: !!cfg.mapBosses, builds: cfg.mapBuild !== false, dot, labels: true, res: resKinds(),
      k, ox, oy, pics: (cfg.mapBuildLook || 'pics') === 'pics', minIcon: Number(cfg.mapIconSize) || 8, tribe: !!cfg.mapBuildTribe, enemy: !!cfg.mapBuildEnemy };
    drawMarkers(ctx, G, s, s, now, mo);
    // tribe members (the positions the game's own minimap shows) and you
    if (G && G.mates) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      for (let i = 0; i + 1 < G.mates.length; i += 2) { const x = X(G.mates[i]), y = Y(G.mates[i + 1]); ctx.moveTo(x + dot * 2, y); ctx.arc(x, y, dot * 2, 0, Math.PI * 2); }
      ctx.fill();
    }
    if (me && me.alive) {
      // View Box: the part of the world on your screen
      const vp = G.viewport, cam = G.camera;
      if (cfg.mapViewBox && vp && cam && vp.scale > 0) {
        const hw = vp.width / 2 / vp.scale, hh = vp.height / 2 / vp.scale;
        ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(X(cam.x - hw), Y(cam.y - hh), hw * 2 * k, hh * 2 * k);
      }
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2f2f2f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(me.x), Y(me.y), dot * 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.font = Math.round(Math.max(12, s / 34)) + 'px ' + FONT;
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    // grid labels: columns A-H along the top, rows 1-8 down the left (whole-map squares)
    if (cfg.mapGridLabels) {
      ctx.font = Math.round(Math.max(10, s / 48)) + 'px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = '#2f2f2f'; ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 8; i++) {
        const cx = X((i + 0.5) * MAP / 8), cy = Y((i + 0.5) * MAP / 8);
        if (cx > 8 && cx < s - 8) { const t = 'ABCDEFGH'[i]; ctx.strokeText(t, cx, s - 12); ctx.fillText(t, cx, s - 12); }
        if (cy > 28 && cy < s - 8) { const t = String(i + 1); ctx.strokeText(t, s - 12, cy); ctx.fillText(t, s - 12, cy); }
      }
      ctx.font = Math.round(Math.max(12, s / 34)) + 'px ' + FONT;
    }
    // title (+ zoom)
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.lineWidth = 3; ctx.strokeStyle = '#2f2f2f';
    const title = 'MAP' + (zoom > 1 ? ' · ' + zoom + 'x' : '');
    ctx.strokeText(title, 10, 8); ctx.fillStyle = '#fff'; ctx.fillText(title, 10, 8);
    // Legend: how many of each building of yours (the server's own counts)
    if (cfg.mapLegend && G && G.itemCounts) {
      const rows = [];
      for (const g of GROUPS) { const n = G.itemCounts[g[0]] || 0; if (n > 0 && !hidden(cfg.mapBuildHide, g[1])) rows.push([g[2], n, g[4]]); }
      if (rows.length) {
        const fs = Math.round(Math.max(10, s / 52)), lh = fs + 5, pw = fs * 9, ph = rows.length * lh + 8;
        ctx.font = fs + 'px ' + FONT;
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(8, s - ph - 8, pw, ph);
        rows.forEach(([name, n, col], i) => {
          const y = s - ph - 4 + i * lh;
          ctx.fillStyle = col; ctx.fillRect(14, y + 3, fs - 4, fs - 4);
          ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(name, 14 + fs, y);
          ctx.textAlign = 'right'; ctx.fillText(String(n), 8 + pw - 6, y);
        });
      }
    }
    ctx.restore();
  }

  // ---- Hurt Flash: the screen edges flash when your own health drops ----
  // From your health as the server sends it (gamedata.js hurt.at / amount).
  // One fixed layer, pointer-events:none, only its opacity changes per frame
  // (no CSS transitions or blur). Optional slow pulse while your health is low.
  const hurtEl = div('', 'mmc-hurt');
  hurtEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99;opacity:0;display:none';
  let hurtSig = '', hurtA = -1, hurtSeen = 0, hurtSkip = -1;
  function drawHurt(G, now, live) {
    let a = 0;
    const strength0 = pct(cfg.hurtStrength, 60), dur0 = Math.max(100, Math.min(2000, (Number(cfg.hurtDuration) || 0.5) * 1000));
    // the card's Preview button: one 30-damage hit, in or out of a match
    if (now - hurtPreview < dur0) a = strength0 * (cfg.hurtScale === false ? 1 : 0.75) * (1 - (now - hurtPreview) / dur0);
    if (cfg.hurtFlash && live && G && G.hurt) {
      const h = G.hurt, me = G.self;
      const strength = pct(cfg.hurtStrength, 60);
      const dur = Math.max(100, Math.min(2000, (Number(cfg.hurtDuration) || 0.5) * 1000));
      if (h.count !== hurtSeen) {
        // a hit smaller than the minimum is ignored (cookies / poison ticks etc.)
        hurtSeen = h.count;
        hurtSkip = h.amount < (Number(cfg.hurtMin) || 0) ? h.at : -1;
      }
      const t = now - h.at;
      if (t >= 0 && t < dur && hurtSkip !== h.at) {
        const k = cfg.hurtScale === false ? 1 : Math.max(0.35, Math.min(1, h.amount / 40));
        a = Math.max(a, strength * k * (1 - t / dur));
      }
      if (cfg.hurtLow && me && me.alive && me.maxHealth > 0 && me.health > 0 && me.health / me.maxHealth * 100 <= (Number(cfg.hurtLowPct) || 30)) {
        a = Math.max(a, strength * (0.25 + 0.2 * Math.sin(now / 1000 * Math.PI * 2 * 0.9)));
      }
    }
    a = Math.round(a * 100) / 100;
    if (a <= 0) { if (hurtA !== 0) { hurtEl.style.display = 'none'; hurtA = 0; } return; }
    if (!hurtEl.isConnected && document.body) document.body.appendChild(hurtEl);
    const color = /^#[0-9a-f]{6}$/i.test(cfg.hurtColor || '') ? cfg.hurtColor : '#ff0000';
    const size = Math.max(5, Math.min(50, Number(cfg.hurtSize) || 25));
    const sig = (cfg.hurtStyle === 'full' ? 'f' : 'e') + color + size;
    if (sig !== hurtSig) {
      hurtSig = sig;
      hurtEl.style.background = cfg.hurtStyle === 'full' ? hexA(color, 0.45)
        : 'radial-gradient(ellipse at center, transparent ' + (100 - size * 1.6).toFixed(0) + '%, ' + hexA(color, 0.35) + ' ' + (100 - size * 0.7).toFixed(0) + '%, ' + hexA(color, 0.95) + ' 100%)';
    }
    if (hurtA <= 0) hurtEl.style.display = 'block';
    if (a !== hurtA) { hurtEl.style.opacity = String(a); hurtA = a; }
  }

  // ---- one frame (from the client's frame loop) ----
  let lastRun = 0, lastCards = 0, lastHook = 0;
  function frame() {
    const now = performance.now();
    if (now - lastRun < 4 && !cfg.clipStage) return;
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
    // the game draws them itself while its frame calls __mmcWorldDraw
    const inCanvas = now - inCanvasAt < 300;
    if (hasWorld() && hud && shown && G && G.self && !inCanvas) {
      if (!world.isConnected && document.body) document.body.appendChild(world);
      drawWorld(G, now);
    } else if (worldDrawn) clearWorld(innerWidth, innerHeight);
    drawMini(G, now);
    drawBig(G, now);
    drawHurt(G, now, hud && shown && !edit && !!(G && G.self && G.self.alive));
    drawTurretBar(G, now, hud && shown && !edit);
  }
  frame.rev = -1;
  const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
  hooks.add(() => { lastHook = performance.now(); frame(); });
  // fallback while the game's loop is not running
  setInterval(() => { if (performance.now() - lastHook > 250) frame(); }, 100);
};
