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
    window.__mmcFloating = floating;   // read by the in-canvas damage numbers (bundle-patch.js)
    // Damage Numbers settings (the card's options). Both drawing paths, the
    // game's own frame (bundle-patch.js) and this file's overlay, ask
    // dmgStyle() how a number looks now, so the settings apply the same way.
    const dmgDur = () => { const d = Number(cfg.dmgDuration); return (Number.isFinite(d) ? Math.max(0.3, Math.min(2, d)) : 0.5) * 1000; };
    const DMG_TIERS = [[70, '#ff4a4a'], [40, '#ff9a3c'], [20, '#ffd84a']];
    const dmgStyleOut = { size: 0, rise: 0, color: '', outline: true, bold: false, dx: 0, alpha: 1, rot: 0, text: '' };
    const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
    const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
    const easeOut = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
    // Effect (1.0.58): how a number moves over its life (p = 0 new .. 1 gone).
    // Each returns a size factor (1 = the normal curve), sideways / vertical
    // offsets in world units (y down), a turn and an alpha; t.seed (0..1, set
    // when the number is made) gives each number its own side and spread.
    function dmgEffect(name, t, p, age) {
      const side = t.seed < 0.5 ? -1 : 1, e = { k: 1, dx: 0, dy: 0, rot: 0, a: 1, rise: true };
      switch (name) {
        case 'pop':      // jumps in big, settles, then floats up
          e.k = p < 0.12 ? lerp(0.35, 1.55, p / 0.12) : p < 0.26 ? lerp(1.55, 1, (p - 0.12) / 0.14) : 1; break;
        case 'bounce': { // hops to one side and bounces twice on landing
          e.rise = false; e.dx = side * (30 + 40 * t.seed2) * easeOut(p);
          const h = 70, q = p < 0.55 ? p / 0.55 : p < 0.8 ? (p - 0.55) / 0.25 : (p - 0.8) / 0.2, hh = p < 0.55 ? h : p < 0.8 ? h * 0.35 : h * 0.12;
          e.dy = -4 * hh * q * (1 - q); break;
        }
        case 'fall':     // a small hop, then drops with gravity
          e.rise = false; e.dx = side * 25 * t.seed2 * p; e.dy = -55 * p + 190 * p * p; e.rot = side * 0.5 * p; break;
        case 'shake':    // stays put and shakes, calming down
          e.rise = false; e.dx = Math.sin(age * 0.09 + t.seed * 6) * 9 * (1 - p); e.dy = Math.cos(age * 0.11) * 3 * (1 - p); break;
        case 'slam':     // starts huge, slams down to size, small rise
          e.k = p < 0.14 ? lerp(2.4, 0.95, easeOut(p / 0.14)) : p < 0.22 ? lerp(0.95, 1.05, (p - 0.14) / 0.08) : 1.05; e.a = p < 0.14 ? lerp(0.35, 1, p / 0.14) : 1; break;
        case 'spin':     // spins once while it rises
          e.rot = side * (1 - easeOut(Math.min(1, p * 2))) * Math.PI * 2; break;
        case 'zoom':     // grows and fades away
          e.k = lerp(0.6, 1.7, easeOut(p)); e.a = 1 - p * p; e.rise = false; e.dy = -20 * p; break;
        case 'wave':     // weaves left and right while rising
          e.dx = Math.sin(p * Math.PI * 3 + t.seed * 6) * 16; break;
        case 'still':    // no movement at all
          e.rise = false; break;
        default: break;  // 'float': the game's own rise
      }
      return e;
    }
    function dmgStyle(t, now) {
      const dur = dmgDur(), age = now - t.at;
      if (age < 0 || age > dur) return null;
      if (t.heal && cfg.dmgHeals === false) return null;
      if (t.taken && !cfg.dmgTaken) return null;
      const k = Math.max(0.5, Math.min(2, (Number(cfg.dmgSize) || 100) / 100));
      const rise = Number.isFinite(Number(cfg.dmgRise)) ? Number(cfg.dmgRise) : 1;
      const o = dmgStyleOut, p = age / dur;
      if (t.seed == null) { t.seed = Math.random(); t.seed2 = Math.random(); }
      const fx = dmgEffect(cfg.dmgEffect || 'float', t, p, age);
      // Big Hits: hits at or over the threshold are drawn bigger
      const crit = !t.heal && num(cfg.dmgCrit, 0, 0, 500) > 0 && t.value >= num(cfg.dmgCrit, 0, 0, 500) ? num(cfg.dmgCritSize, 140, 100, 300) / 100 : 1;
      o.size = (age < 25 / 0.7 ? 50 + 0.7 * age : Math.max(50, 100 - 0.7 * age)) * k * fx.k * crit;
      o.rise = (fx.rise ? 0.18 * age * (500 / dur) * rise : 0) - fx.dy * Math.max(rise, 0.25);   // the same total height whatever the duration
      const spread = num(cfg.dmgSpread, 0, 0, 80);
      o.dx = fx.dx + (spread ? (t.seed2 * 2 - 1) * spread : 0);
      o.rot = fx.rot;
      o.alpha = fx.a * (cfg.dmgFade ? (p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45)) : 1);
      if (t.taken) o.color = cfg.dmgTakenColor || '#ff5252';
      else if (t.heal) o.color = cfg.dmgHealColor || '#8ecc51';
      else if (crit > 1 && /^#[0-9a-f]{6}$/i.test(cfg.dmgCritColor || '')) o.color = cfg.dmgCritColor;
      else if (cfg.dmgColorMode === 'size') { o.color = cfg.dmgColor || '#ffffff'; for (const [min, c] of DMG_TIERS) if (t.value >= min) { o.color = c; break; } }
      else o.color = cfg.dmgColor || '#ffffff';
      o.outline = cfg.dmgOutline !== false;
      o.bold = !!cfg.dmgBold;
      o.text = (cfg.dmgPrefix === 'sign' ? (t.heal ? '+' : '-') : '') + t.value + (crit > 1 && cfg.dmgCritMark ? '!' : '');
      return o;
    }
    window.__mmcDmgStyle = dmgStyle;
    // A new number. Stack Hits: a hit on the same target soon after the last
    // one adds to that number (which pops again) instead of starting another.
    function addFloat(x, y, value, heal, taken, now) {
      if (cfg.dmgStack && !heal) {
        for (let i = floating.length - 1; i >= 0; i--) {
          const t = floating[i];
          if (now - t.at > 450) break;
          if (t.heal || t.taken !== taken || Math.hypot(t.x - x, t.y - y) > 140) continue;
          floating.splice(i, 1);
          t.value += value; t.x = x; t.y = y; t.at = now;
          floating.push(t);   // keep the list oldest first
          return;
        }
      }
      floating.push({ x, y, value, heal, taken, at: now, seed: Math.random(), seed2: Math.random() });
    }
    const speeds = [300, 400, 400, 300, 300, 700, 300, 100, 400, 600, 400, 700, 700, 230, 700, 1500];
    // ---- 1.0.26: what the HUD modules read (hudmods.js), all from incoming messages ----
    // Placed objects (buildings and resources) the server has sent us:
    // sid -> { sid, x, y, dir, scale, type, id (item, or -1 for a resource), owner (sid or -1), shotAt }
    const objects = new Map();
    const itemCounts = {};               // building group id -> how many you have placed (the server's count)
    const tribe = new Set();             // sids in your tribe (setAlliancePlayers)
    const bosses = new Map();            // last place a boss / treasure was seen: kind name -> { x, y, at, name }
    // Ranged weapons do not send the attack animation (only melee does), so
    // their reload starts from the projectile the server sends instead.
    const PROJ_WEAPON = { 0: 9, 2: 12, 3: 13, 5: 15 };   // projectile type -> weapon id
    const PROJ_RANGE = { 0: 1000, 1: 700, 2: 1200, 3: 1200, 4: 700, 5: 1400 };
    const TURRET_HAT = 53;
    const SAMURAI = 0.7;   // Samurai Armor atkSpd (game data, Dec 2026 script; was .78)
    // Weapon XP (estimate). The server never sends XP; it adds it in
    // addResource(type, amount, noXp): every resource you EARN goes to the
    // weapon you hold, as XP. That is gathering (wood / food / stone / gold,
    // +4 on gold ore, +1 with the gold hat), the refund for a building you
    // break (its full cost), animal drops, and gold stolen with McGrabby.
    // Not counted (the server passes noXp, or adds it another way): gold for
    // kills, and passive gold from windmills / the Windmill Hat. So: every
    // rise of food / wood / stone / gold is XP for the held weapon, except
    // the passive gold tick (gold that comes with no hit and no shot of
    // yours) and the kill reward (gold that comes with your kill count).
    // weaponVariant (sent for everyone) keeps the estimate inside the tier
    // the server says the weapon is in.
    // Bows, crossbows and the musket: their shots never gather and never
    // refund (the game's projectile hit only does damage; addResource is only
    // called from the melee swing), and the gold for a kill and passive gold
    // give no XP. What a ranged weapon earns is the drop of an animal you
    // kill (shot or turret: the drop goes to the weapon in your hand when it
    // dies). So while one is in hand, a resource rise counts only if it comes
    // with your killing blow on an animal: the damage number the server sends
    // you, at an animal whose health it takes to 0, within the same tick.
    // Only its drop (food: a bull gives 100) is XP: the gold an animal gives
    // for the kill (a bull's 1,000) is a kill reward like a player kill's,
    // with no XP, for any weapon.
    const RANGED = new Set([9, 12, 13, 15]);   // Hunting Bow, Crossbow, Repeater Crossbow, Musket
    const XP_TIERS = [0, 3000, 7000, 12000, 30000];   // gold, diamond, ruby, emerald (game data: emerald 3e4)
    const hurt = { at: -1e9, amount: 0, count: 0 };
    // hats you own (bought or worn), from the shop update: updateStore(equip, id, isAccessory)
    const ownedHats = new Set();
    const wxp = { xp: {}, hitAt: -1e9, hitWeapon: -1, shotAt: -1e9, res: {}, passive: 0, passiveAt: -1e9, lastGold: null, killAt: -1e9, pend: [], tier: {} };
    let selfTeam = null, mates = null;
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
      // 1.0.26: buildings, slot counts, tribe, projectiles and turret shots
      // (see the HUD modules, hudmods.js). Read only, like the rest.
      else if (/\.skins\[[\w$]+\]\s*=\s*1/.test(text) && /\.skinIndex\s*=/.test(text)) kind = 'store';
      else if (/\.addProjectile\(/.test(text)) kind = 'projectile';
      else if (/\.itemCounts\[[\w$]+\]\s*=/.test(text)) kind = 'itemCount';
      else if (/\.disableBySid\(/.test(text)) kind = 'objectKilled';
      else if (/\.removeAllItems\(/.test(text)) kind = 'objectsKilled';
      else if (/\.add\([\w$]+\[[\w$]+\]/.test(text) && /\{sid:/.test(text)) kind = 'objectsLoad';
      else if (/\.weapons\s*=[^=]/.test(text) && /\.items\s*=[^=]/.test(text)) kind = 'loadout';
      else if (/gatherWiggle/.test(text) && /\.dir\s*=/.test(text)) kind = 'turretShoot';
      else if (/\.isOwner\s*=/.test(text) && /\.team\s*=/.test(text)) kind = 'team';
      else if (/^function\s*[\w$]*\([\w$]+\)\{[\w$]+=[\w$]+(?:,[^{}]*)?\}$/.test(text)) kind = 'assign';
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
    // Killclipper (killclipper/detect.js) is told each message after it was read, with the same time.
    const GAME_TAP = Symbol.for('mmc.gameTap'), REPLAY_TAP = Symbol.for('mmc.replayTap');   // (replay/record.js)
    const FX_TAP = Symbol.for('mmc.fxTap');   // effects.js is told before: it needs what a building was before it is gone
    let seenAt = 0;
    function observe(kind, args) {
      const now = seenAt = performance.now();
      const a = args[0], b = args[1];
      if (kind === 'config' && a && Array.isArray(a.animals)) {
        players.clear(); animals.clear(); animalKinds.clear(); floating.length = 0;
        objects.clear(); tribe.clear(); bosses.clear(); ownedHats.clear(); for (const k in itemCounts) delete itemCounts[k];
        wxp.xp = {}; wxp.res = {}; wxp.lastGold = null; wxp.passive = 0; wxp.killAt = -1e9; wxp.pend = []; wxp.tier = {}; selfTeam = null; mates = null;
        player = null; camera = null;
        for (const kind of a.animals) if (kind) animalKinds.set(kind.id, kind);
      } else if (kind === 'spawn' && Array.isArray(a) && a.length >= 10) {
        const entity = { id: a[0], sid: a[1], name: a[2], x: a[3], y: a[4], health: a[6], maxHealth: a[7], scale: a[8],
          visible: false, alive: true, isPlayer: true, buildIndex: -1, weapons: [], reloads: {}, reloadAt: now };
        players.set(entity.sid, entity);
        if (b) {
          player = entity; camera = { x: entity.x, y: entity.y }; window.__mmcSelfSid = entity.sid; window.__mmcSelf = entity;
          wxp.xp = {}; wxp.res = {}; wxp.hitAt = wxp.shotAt = wxp.killAt = -1e9; wxp.lastGold = null; wxp.pend = []; wxp.tier = {}; entity.team = selfTeam; xpLog('spawn (estimate reset)');
        }
      } else if (kind === 'move' && Array.isArray(a) && Array.isArray(b)) {
        for (let i = 0; i + 3 < a.length; i += 4) {
          const entity = players.get(a[i]);
          if (entity) move(entity, a[i + 1], a[i + 2], now);
        }
        for (let i = 0; i + 9 < b.length; i += 10) {
          const entity = players.get(b[i]);
          if (!entity) continue;
          tickReload(entity, now);
          // The Turret Gear's 2.5 s recharge runs from its last shot: taking the
          // hat off and putting it back on does not refill it, so hatShotAt is
          // kept through hat swaps (it used to be cleared here, which made a
          // quick swap show the dot as reloaded).
          Object.assign(entity, { buildIndex: b[i + 1], weaponIndex: b[i + 2], weaponVariant: b[i + 3], team: b[i + 4], skinIndex: b[i + 6] });
          if (entity === player) { selfTeam = entity.team; anchorXp(entity.weaponIndex, entity.weaponVariant); }
          // others' weapons are only known from what they hold (and shots / swings):
          // the one in hand goes in its slot (primary < 9, secondary 9+), for enemy reload bars
          else if (entity.buildIndex < 0 && Number.isInteger(entity.weaponIndex) && speeds[entity.weaponIndex]) entity.weapons[entity.weaponIndex < 9 ? 0 : 1] = entity.weaponIndex;
        }
        for (const sid of args[2] || []) { const entity = players.get(sid); if (entity) entity.visible = false; }
      } else if (kind === 'health') {
        const entity = players.get(a);
        if (entity && Number.isFinite(b)) {
          // Damage I Take: the game shows no number for hits you take, so
          // your own health going down makes one over you.
          if (entity === player && cfg.damageNumbers && cfg.dmgTaken && player.alive && Number.isFinite(entity.health) && b < entity.health && b > 0)
            addFloat(entity.x, entity.y, Math.round(entity.health - b), false, true, now);
          // Hurt Flash (hudmods.js): when and how much your own health dropped
          if (entity === player && player.alive && Number.isFinite(entity.health) && b < entity.health) {
            hurt.at = now; hurt.amount = entity.health - b; hurt.count++;
          }
          entity.health = b;
        }
      } else if (kind === 'attack' && Number.isInteger(args[2])) {
        const entity = players.get(a), weapon = args[2];
        if (entity && speeds[weapon]) {
          startReload(entity, weapon, now);
          if (entity === player && b) { wxp.hitAt = now; wxp.hitWeapon = weapon; }
        }
      } else if (kind === 'loadout') {
        // updateItems(list, isWeapons): your own weapons, sent when you pick one.
        // Without it a new musket was only known after its first counted shot.
        if (b && player && Array.isArray(a) && a.length && a.every(Number.isInteger)) {
          player.weapons = [a.find((w) => w < 9), a.find((w) => w >= 9)];
          player.armed = true;      // the list is the game's own: nothing else can be yours
        }
      } else if (kind === 'property' && player && typeof a === 'string' && ['weapons', 'buildIndex', 'weaponIndex', 'maxHealth', 'skinIndex', 'team'].includes(a)) {
        if (a === 'buildIndex' || a === 'weaponIndex') tickReload(player, now);
        player[a] = b;
      } else if (kind === 'property' && player && (a === 'food' || a === 'wood' || a === 'stone' || a === 'points') && Number.isFinite(b)) {
        onResource(a, b, now);
      } else if (kind === 'property' && player && a === 'kills' && Number.isFinite(b)) {
        // the kill reward (gold) comes right before the kill count and gives no XP
        const g = wxp.lastGold;
        if (g && now - g.at < 150) dropXp(g.weapon, g.amount, 'player-kill-gold');
        wxp.lastGold = null;
      } else if (kind === 'animals' && Array.isArray(a)) {
        for (let i = 0; i + 7 < a.length; i += 8) {
          let entity = animals.get(a[i]);
          const kind = animalKinds.get(a[i + 1]);
          if (!entity) animals.set(a[i], entity = { sid: a[i], x: a[i + 2], y: a[i + 3], reloads: {}, reloadAt: now });
          entity.scale = (kind && kind.scale) || 35; entity.isBoss = !!(kind && kind.boss); entity.diver = !!(kind && kind.diver); entity.state = a[i + 7] || 0;
          entity.maxHealth = (kind && kind.health) || entity.maxHealth;
          move(entity, a[i + 2], a[i + 3], now); entity.health = a[i + 5];
          const nm = kind && kind.name ? String(kind.name) : '';
          if (entity.isBoss || /treasure/i.test(nm)) {
            let bs = bosses.get(nm || ('boss' + a[i + 1]));
            if (!bs) bosses.set(nm || ('boss' + a[i + 1]), bs = { name: nm || 'Boss', x: 0, y: 0, at: 0, dead: false });
            bs.x = a[i + 2]; bs.y = a[i + 3]; bs.at = now; bs.dead = !(a[i + 5] > 0);
          }
        }
        for (const sid of b || []) { const entity = animals.get(sid); if (entity) entity.visible = false; }
      } else if (kind === 'removePlayer') { for (const [sid, entity] of players) if (entity.id === a) players.delete(sid); }
      else if (kind === 'death' && player) { player.alive = false; }
      else if (kind === 'text' && args.slice(0, 3).every(Number.isFinite)) { onDamageText(a, b, args[2], now); addFloat(a, b, Math.abs(args[2]), args[2] < 0, false, now); }
      else if (kind === 'objectsLoad' && Array.isArray(a) && a.length % 8 === 0) {
        // [sid, x, y, dir, scale, type, item id, owner sid] per object
        for (let i = 0; i + 7 < a.length; i += 8) {
          if (!Number.isFinite(a[i]) || !Number.isFinite(a[i + 1])) continue;
          const o = objects.get(a[i]) || {};
          o.sid = a[i]; o.x = a[i + 1]; o.y = a[i + 2]; o.dir = a[i + 3]; o.scale = a[i + 4]; o.type = a[i + 5];
          o.id = Number.isFinite(a[i + 6]) ? a[i + 6] : -1; o.owner = a[i + 7] >= 0 ? a[i + 7] : -1; o.shotAt = o.shotAt || 0;
          objects.set(a[i], o);
        }
        if (objects.size > 20000) { let n = objects.size - 20000; for (const k of objects.keys()) { if (n-- <= 0) break; objects.delete(k); } }
      } else if (kind === 'objectKilled') objects.delete(a);
      else if (kind === 'objectsKilled') { for (const [k, o] of objects) if (o.owner === a) objects.delete(k); }
      else if (kind === 'itemCount' && Number.isFinite(a) && Number.isFinite(b)) itemCounts[a] = b;
      else if (kind === 'turretShoot') { const o = objects.get(a); if (o) o.shotAt = now; }
      else if (kind === 'team' && args.length <= 2) {
        selfTeam = a == null ? null : a;
        if (player) player.team = selfTeam;
        if (selfTeam == null) tribe.clear();
      } else if (kind === 'assign' && Array.isArray(a) && args.length === 1) {
        // setAlliancePlayers: [sid, name, sid, name, ...] (the minimap pings, [x, y, ...], are left alone)
        let pairs = a.length % 2 === 0;
        for (let i = 0; pairs && i < a.length; i += 2) pairs = Number.isInteger(a[i]) && typeof a[i + 1] === 'string';
        if (pairs) { tribe.clear(); for (let i = 0; i < a.length; i += 2) tribe.add(a[i]); }
        else if (a.length % 2 === 0 && a.every(Number.isFinite)) mates = a.slice(0, 200);   // tribe members on the game's minimap
      } else if (kind === 'store') {
        if (!args[2] && Number.isInteger(b)) ownedHats.add(b);
      } else if (kind === 'projectile' && args.length >= 6 && [a, b, args[2], args[3]].every(Number.isFinite)) onProjectile(a, b, args[2], args[3], args[5], now);
    }
    // A weapon was used: its reload starts (attack-speed hats shorten it).
    // The attack animation and the projectile can both arrive for one shot:
    // the second within 120 ms is the same shot.
    function startReload(entity, weapon, now) {
      tickReload(entity, now);
      if (!entity.setAt) entity.setAt = {};
      if (now - (entity.setAt[weapon] || -1e9) < 120) return;
      entity.setAt[weapon] = now;
      entity.reloads[weapon] = speeds[weapon] * (entity.skinIndex === 20 ? SAMURAI : 1);
      (entity.reloadMax || (entity.reloadMax = {}))[weapon] = entity.reloads[weapon];   // full length, for reload bars
      if (!entity.weapons.includes(weapon)) entity.weapons[weapon < 9 ? 0 : 1] = weapon;
    }
    // projectileAdd(x, y, dir, range left, speed, type, layer, sid): the shot
    // is traced back along its path to where it was fired, and given to the
    // player there holding the matching ranged weapon (or wearing the Turret
    // Gear for a turret shot; otherwise it is a placed turret's).
    function onProjectile(x, y, dir, range, type, now) {
      const back = Math.max(0, (PROJ_RANGE[type] || range) - range);
      const ox = x - Math.cos(dir) * back, oy = y - Math.sin(dir) * back;
      let best = null, bestD = 140;
      const weapon = PROJ_WEAPON[type];
      for (const p of players.values()) {
        if (!p.alive || !p.visible) continue;
        // a turret shot from right where YOU are is yours even if your hat
        // reads as something else (placed turrets are checked below)
        // A ranged shot can come from a player whose last update still shows
        // the melee weapon: swap to the bow / musket and fire inside one
        // server tick (111 ms) and the shot arrives before the update that
        // says you switched. So the weapon in their second slot counts too
        // (or an unknown second slot), just a little behind one held now.
        let pen = 0;
        if (weapon != null && p.weaponIndex !== weapon) {
          const second = p.weapons && p.weapons[1];
          if (second === weapon) pen = 20;
          else if ((p === player ? !p.armed : second == null) && p.weaponIndex < 9) pen = 40;
          else continue;
        } else if (weapon == null && p.skinIndex !== TURRET_HAT && p !== player) continue;
        sample(p, now);
        let d;
        if (weapon != null) {
          // A weapon's shot starts two body sizes in front of the shooter: in
          // an insta that is right on top of the enemy, who used to get the
          // reload. So measure from where the shooter stood, against both the
          // drawn spot and the newest one the server sent (the drawn one is late).
          const ahead = 2 * (p.scale || 35), bx = ox - Math.cos(dir) * ahead, by = oy - Math.sin(dir) * ahead;
          d = Math.hypot(p.x - bx, p.y - by);
          if (p.toX != null) d = Math.min(d, Math.hypot(p.toX - bx, p.toY - by));
          // someone whose weapon is still reloading can't have fired it
          if ((p.reloads[weapon] || 0) - (p.weaponIndex === weapon && p.buildIndex < 0 ? now - p.reloadAt : 0) > 250) pen += 60;
          d += pen;
        } else d = Math.hypot(p.x - ox, p.y - oy);
        if (d < bestD) { best = p; bestD = d; }
      }
      if (best && weapon != null) {
        // it was in their hand for that shot: it reloads from now until an
        // update says they switched away (only the held weapon reloads)
        tickReload(best, now);
        best.weaponIndex = weapon; best.buildIndex = -1;
        startReload(best, weapon, now);
        if (best === player) wxp.shotAt = now;
        return;
      }
      if (best && best === player && best.skinIndex !== TURRET_HAT) {
        // only if no placed turret could have fired it
        for (const o of objects.values()) if (o.id === 17 && Math.abs(o.x - ox) + Math.abs(o.y - oy) < 120) { best = null; break; }
      }
      if (best) { best.hatShotAt = now; return; }
      if (type === 1 || type === 4) {
        let tb = null, td = 120;
        for (const o of objects.values()) {
          if (o.id !== 17) continue;
          const d = Math.abs(o.x - ox) + Math.abs(o.y - oy);
          if (d < td) { tb = o; td = d; }
        }
        if (tb) tb.shotAt = now;
      }
    }
    // playerValue for food / wood / stone / gold (see Weapon XP above)
    function onResource(a, b, now) {
      const before = wxp.res[a];
      wxp.res[a] = b;
      if (before == null || !(b > before) || !player.alive) return;
      let gain = b - before;
      const melee = now - wxp.hitAt < 250 && wxp.hitWeapon >= 0;
      const weapon = melee ? wxp.hitWeapon
        : Number.isInteger(player.weaponIndex) ? player.weaponIndex : -1;
      if (weapon < 0) return;
      if (a === 'points' && now - wxp.killAt < 100) return;   // an animal's kill gold (no XP)
      if (!melee && RANGED.has(weapon)) {
        // bow / crossbow / musket in hand: only an animal's kill drop counts
        // (see RANGED above). The drop and the damage number arrive in the
        // same tick (a few ms apart), in either order, so a rise waits up to 100 ms for it.
        if (now - wxp.killAt < 100) addXp(weapon, gain, a, 'ranged-animal-kill');
        else {
          wxp.pend = wxp.pend.filter((p) => now - p.at < 100);
          wxp.pend.push({ at: now, amount: gain, weapon, res: a, gold: a === 'points' });
        }
        return;
      }
      if (a === 'points') {
        // Gold you earn comes with a hit (same server tick) or, for a kill
        // with a bow / musket, some time after your shot, and only next to
        // something that gives gold: gold ore, an animal, another player
        // (McGrabby). Windmill / Windmill Hat gold is a tick about once a
        // second of the same amount; on sandbox with many mills it lands
        // between your hits all the time, so it is told apart by its amount,
        // its rhythm and by there being no gold source next to you.
        const hit = now - wxp.hitAt < 250, shot = now - wxp.shotAt < 1500;
        const pps = ownPps();
        const sameAsTick = (wxp.passive > 0 && Math.abs(gain - wxp.passive) < 0.01) || (pps > 0 && Math.abs(gain - pps) < 0.01);
        const onBeat = now - wxp.passiveAt > 850 && now - wxp.passiveAt < 1300;
        // The only gold that is XP is mined (one hit on gold ore: the
        // weapon's gather + 4, at most 11 with the stick; +1 more with the
        // gold hat, sent apart) and McGrabby's steal (up to 250). Anything
        // bigger is a kill reward (an animal's: cow 150, boar 800, bull
        // 1,000...; a player's: age x 100) or passive mill gold: no XP. A
        // real match log showed animal kill gold counted as XP, putting the
        // card ~1,000 ahead per animal.
        if (gain > GOLD_MINE_MAX && !(weapon === MCGRABBY && gain <= 250)) {
          xpLog('skip +' + Math.round(gain * 10) / 10 + ' G w' + weapon + ' kill-or-passive (too big to be mined)');
          if (!(hit || shot)) { wxp.passive = gain; wxp.passiveAt = now; }
          wxp.lastGold = null;   // nothing of it was counted, so nothing to take back
          return;
        }
        // mined gold whose hit we did not see (the attack message can come
        // late or not at all): the right amount, next to gold ore, off the mill beat
        if (!hit && !shot && gain === (GATHER[weapon] || 1) + 4 && nearGoldOre() && !(sameAsTick && onBeat)) {
          addXp(weapon, gain, a, 'gold-ore');
          return;
        }
        if ((!hit && !shot) || (sameAsTick && (onBeat || !nearGold(hit))) || (hit && !nearGold(true) && !(shot && nearGold(false))) || (!hit && shot && !nearGold(false))) {
          wxp.passive = gain; wxp.passiveAt = now; if (hit || shot) xpLog("skip +" + Math.round(gain * 10) / 10 + " G w" + weapon + " passive (hit=" + (hit ? 1 : 0) + " shot=" + (shot ? 1 : 0) + " pps=" + pps + ")"); return;
        }
        wxp.lastGold = { at: now, amount: gain, weapon };
      }
      addXp(weapon, gain, a, melee ? 'melee-hit' : now - wxp.shotAt < 1500 ? 'after-shot' : 'no-hit');
    }
    // A damage number the server sent you (showText, positive = damage you
    // dealt). At an animal whose last health it takes to 0, it is your
    // killing blow: its drop is ranged-weapon XP (see RANGED above).
    function onDamageText(x, y, dmg, now) {
      if (!player || !(dmg > 0)) return;
      // the animal it was shown on: the nearest one there (it is drawn at
      // the animal's server position, which can be a tick newer than ours)
      let hit = null, best = Infinity;
      for (const an of animals.values()) {
        const ax = an.toX != null ? an.toX : an.x, ay = an.toY != null ? an.toY : an.y;
        const d = Math.hypot(ax - x, ay - y);
        if (an.health > 0 && d <= (an.scale || 35) && d < best) { hit = an; best = d; }
      }
      if (!hit) return;
      const kill = hit.health - dmg <= 0.5;
      hit.health = Math.max(0, hit.health - dmg);   // two hits in one tick
      if (!kill) return;
      wxp.killAt = now;
      for (const p of wxp.pend) if (now - p.at < 100 && !p.gold) addXp(p.weapon, p.amount, p.res, 'ranged-animal-kill');
      wxp.pend = [];
      // melee: kill gold that came just before the damage number comes off
      const g = wxp.lastGold;
      if (g && now - g.at < 100) dropXp(g.weapon, g.amount, 'animal-kill-gold');
      wxp.lastGold = null;
    }
    // passive gold a second from your mills you know of (+ the Windmill Hat)
    const MILL_PPS = { 10: 1, 11: 1.5, 12: 2 };
    function ownPps() {
      let n = player && player.skinIndex === 14 ? 1.5 : 0;
      if (player) for (const o of objects.values()) if (o.owner === player.sid && MILL_PPS[o.id]) n += MILL_PPS[o.id];
      return n;
    }
    // something you can earn gold from within reach: gold ore, an animal, another player
    const GOLD_MINE_MAX = 15, MCGRABBY = 14;
    // weapon gather per hit (game data): stick 7, great axe 4, hand axe 2, others 1, McGrabby 0
    const GATHER = { 0: 1, 1: 2, 2: 4, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 7, 10: 1, 14: 0 };
    function nearGoldOre() {
      if (!player) return false;
      const px = player.toX != null ? player.toX : player.x, py = player.toY != null ? player.toY : player.y;
      for (const o of objects.values()) {
        if (o.id >= 0 || o.type !== 3) continue;
        if (Math.abs(o.x - px) < 260 + o.scale && Math.abs(o.y - py) < 260 + o.scale) return true;
      }
      return false;
    }
    function nearGold(melee) {
      if (!player) return false;
      // the last position the server sent (no in-between guess)
      const px = player.toX != null ? player.toX : player.x, py = player.toY != null ? player.toY : player.y, reach = melee ? 260 : 1500;
      for (const o of objects.values()) {
        if (o.id >= 0 || o.type !== 3) continue;
        if (Math.abs(o.x - px) < reach + o.scale && Math.abs(o.y - py) < reach + o.scale) return true;
      }
      for (const a of animals.values()) { const ax = a.toX != null ? a.toX : a.x, ay = a.toY != null ? a.toY : a.y; if (a.health > 0 && Math.abs(ax - px) < reach && Math.abs(ay - py) < reach) return true; }
      if (melee) for (const p of players.values()) { const qx = p.toX != null ? p.toX : p.x, qy = p.toY != null ? p.toY : p.y; if (p !== player && p.alive && p.visible && Math.abs(qx - px) < reach && Math.abs(qy - py) < reach) return true; }
      return false;
    }
    // Weapon XP log (diagnostics.log, lines starting 'wxp'): every gain the
    // card counts with its reason, every amount it drops, and every time the
    // server's tier (weaponVariant) corrects the estimate. To find what the
    // estimate gets wrong from one real match.
    const RES_SHORT = { food: 'F', wood: 'W', stone: 'S', points: 'G' };
    function xpLog(line) {
      if (cfg.clipStage) return;
      try { if (typeof window.postMessage === 'function') window.postMessage({ __mmc: 'diag', line: 'wxp ' + line }, '*'); } catch { /* never break the game */ }
    }
    function addXp(weapon, amount, res, why) {
      wxp.xp[weapon] = (wxp.xp[weapon] || 0) + amount;
      xpLog('+' + Math.round(amount * 10) / 10 + ' ' + (RES_SHORT[res] || res) + ' w' + weapon + ' ' + why + ' =' + Math.round(wxp.xp[weapon]));
    }
    function dropXp(weapon, amount, why) {
      if (!wxp.xp[weapon]) return;
      wxp.xp[weapon] = Math.max(0, wxp.xp[weapon] - amount);
      xpLog('-' + Math.round(amount * 10) / 10 + ' w' + weapon + ' ' + why + ' =' + Math.round(wxp.xp[weapon]));
    }
    // weaponVariant (0 none, 1 gold, 2 diamond, 3 ruby, 4 emerald) for the held weapon
    function anchorXp(weapon, variant) {
      if (!Number.isInteger(weapon) || !Number.isInteger(variant) || variant < 0 || variant >= XP_TIERS.length) return;
      const cur = wxp.xp[weapon] || 0, lo = XP_TIERS[variant], hi = variant + 1 < XP_TIERS.length ? XP_TIERS[variant + 1] - 1 : Infinity;
      if (wxp.tier[weapon] !== variant) {
        if (wxp.tier[weapon] != null) xpLog('tier w' + weapon + ' ' + wxp.tier[weapon] + '->' + variant + ' estimate=' + Math.round(cur));
        wxp.tier[weapon] = variant;
      }
      if (cur < lo) { wxp.xp[weapon] = lo; xpLog('raise w' + weapon + ' ' + Math.round(cur) + '->' + lo + ' (server tier ' + variant + ')'); }
      else if (cur > hi) { wxp.xp[weapon] = hi; xpLog('cap w' + weapon + ' ' + Math.round(cur) + '->' + hi + ' (server tier ' + variant + ')'); }
    }
    function dispatchApply(thisArg, args) {
      // The network dispatcher calls decoded handlers with an undefined receiver.
      // Reflect.apply preserves the receiver, result, exceptions and argument list.
      if (!stopped && thisArg == null && Array.isArray(args) && args.length <= 10) {
        try { const kind = classify(this); if (kind) { const fx = window[FX_TAP]; if (fx) { try { fx(kind, args, performance.now()); } catch { errors++; } } observe(kind, args); packets++; const tap = window[GAME_TAP]; if (tap) tap(kind, args, seenAt); const rt = window[REPLAY_TAP]; if (rt) rt(kind, args, seenAt); } } catch { errors++; }
      }
      return invoke(originalApply, this, [thisArg, args]);
    }
    // The clip editor plays recorded messages (clipedit/stage.js); there is no game to listen to there.
    if (cfg.clipStage) window[Symbol.for('mmc.gameFeed')] = observe;
    else Function.prototype.apply = dispatchApply;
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
      if (!viewport) viewport = {};
      viewport.width = width; viewport.height = height; viewport.scale = scale;
      const dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
        lastSig = NaN;   // resizing clears the layer: repaint
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // Text is drawn through small cached pictures (one per text / size /
    // colour), not stroked and filled again for every label on every frame:
    // the labels follow the players and animals, so the layer is repainted
    // when something moved, but each label is one drawImage.
    const sprites = new Map();
    const spriteFor = (text, size, color, border, bold) => {
      size = Math.max(6, Math.round(size));
      const dpr = devicePixelRatio || 1;
      const key = text + '|' + size + '|' + color + '|' + border + '|' + dpr + (bold ? '|b' : '');
      let sp = sprites.get(key);
      if (sp) return sp;
      const pad = Math.ceil(border / 2) + 2, font = (bold ? 'bold ' : '') + size + "px 'Hammersmith One', sans-serif";
      const c = document.createElement('canvas'), x = c.getContext('2d');
      x.font = font;
      const w = Math.ceil(x.measureText(String(text)).width) + pad * 2, h = Math.ceil(size * 1.4) + pad * 2;
      c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
      if (border) { x.strokeStyle = outline; x.lineWidth = border; x.lineJoin = 'round'; x.strokeText(String(text), w / 2, h / 2); }
      x.fillStyle = color; x.fillText(String(text), w / 2, h / 2);
      sp = { c, w, h };
      if (sprites.size > 400) sprites.clear();
      sprites.set(key, sp);
      return sp;
    };
    // pictures made before the game's font finished loading use the fallback font
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => sprites.clear());
    function drawText(text, x, y, size, color, border = 0, bold = false) {
      const sp = spriteFor(text, size, color, Math.round(border), bold);
      ctx.drawImage(sp.c, x - sp.w / 2, y - sp.h / 2, sp.w, sp.h);
      drawn = true;
    }
    // HP labels are small page elements (one per player / animal) that the
    // browser moves with a transform, not canvas drawing: only a label whose
    // position or text actually changed is touched.
    const labelBox = document.createElement('div');
    labelBox.id = 'mmGameDataLabels';
    labelBox.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:100;contain:layout paint style;';
    const attachLabels = () => { if (!labelBox.isConnected && document.body) document.body.appendChild(labelBox); };
    const labels = new Map();   // entity -> { el, text, tf, size, shown, used }
    function label(entity, text, x, y, size) {
      let l = labels.get(entity);
      if (!l) {
        const el = document.createElement('div');
        el.style.cssText = "position:absolute;left:0;top:0;color:#fff;white-space:nowrap;font-family:'Hammersmith One',sans-serif;will-change:transform;line-height:1;";
        labelBox.appendChild(el);
        labels.set(entity, l = { el, text: '', tf: '', size: 0, shown: true, used: true });
      }
      l.used = true;
      if (!l.shown) { l.el.style.display = ''; l.shown = true; }
      if (l.text !== text) { l.el.textContent = text; l.text = text; }
      const px = Math.round(size);
      if (l.size !== px) { l.el.style.fontSize = px + 'px'; l.size = px; }
      const tf = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
      if (l.tf !== tf) { l.el.style.transform = tf; l.tf = tf; }
    }
    function labelsBegin() { for (const l of labels.values()) l.used = false; }
    function labelsEnd() {
      for (const [entity, l] of labels) {
        if (l.used) continue;
        if (l.shown) { l.el.style.display = 'none'; l.shown = false; }
        // someone who left or respawned is a new entity (with the same sid): the old label goes
        if (players.get(entity.sid) !== entity && animals.get(entity.sid) !== entity) { l.el.remove(); labels.delete(entity); }
      }
    }
    let drawn = true;   // something is on the layer (so it needs clearing)
    let lastSig = NaN, cfgRev = 0;
    const visible = [];   // reused every frame (no per-frame arrays)
    window.addEventListener('message', (e) => { if (e.source === window && e.data && e.data.__mmc === 'cfg') cfgRev++; });
    function draw(now) {
      if (stopped) return;
      const dt = Math.min(100, Math.max(0, now - lastFrame)); lastFrame = now;
      attachCanvas(); attachLabels();
      updateViewport();
      if (player && camera && !cfg.clipStage) {      // (the clip editor puts the camera where it was)
        const blend = Math.min(1, 0.01 * dt); camera.x += (player.x - camera.x) * blend; camera.y += (player.y - camera.y) * blend;
        if (player.alive && cameraLocked()) { camera.x = player.x; camera.y = player.y; }
      }
      // With every label switched off there is nothing to draw or follow.
      // (HP labels drawn by the game itself, see bundle-patch.js, are not drawn here)
      const hp = !(cfg.hpInCanvas && window.__mmcHpHooked) && (cfg.hpMode === 'percent' || cfg.hpMode === 'numbers');
      const fx = !!(cfg.fxInCanvas && window.__mmcFxHooked);   // dots + damage numbers drawn by the game itself
      const need = hp || (cfg.reloadDots && !fx) || (cfg.damageNumbers && !fx);
      const ready = need && player && camera && document.body && document.body.classList.contains('hud');
      if (!ready) {
        if (drawn) { ctx.clearRect(0, 0, viewport.width, viewport.height); drawn = false; }
        if (lastSig === lastSig) { labelsBegin(); labelsEnd(); lastSig = NaN; }
        while (floating.length && now - floating[0].at > dmgDur()) floating.shift();
        return;
      }
      // One pass: move everything to where the game draws it now, and note
      // what is on screen. If nothing moved, changed or is animating since
      // the last picture, that picture is still right: nothing is redrawn.
      let sig = camera.x * 3 + camera.y * 7 + viewport.width * 0.37 + viewport.height * 0.11 + cfgRev * 101;
      let animating = floating.length > 0;
      visible.length = 0;
      const scan = (entity, isPlayer) => {
        if (isPlayer) { sample(entity, now); tickReload(entity, now); } else sample(entity, now);
        if (!entity.visible || entity.health <= 0 || entity.isBoss || (entity.diver && entity.state) || (entity.skinIndex === 10 && entity !== player && !(entity.team && entity.team === player.team))) return;
        visible.push(entity);
        sig += entity.x * 1.31 + entity.y * 1.73 + entity.health * 0.97 + entity.maxHealth * 0.13;
        if (!fx && cfg.reloadDots && entity === player && player.alive && (entity.reloads[entity.weapons[0]] > 0 || entity.reloads[entity.weapons[1]] > 0)) animating = true;
      };
      for (const entity of players.values()) scan(entity, true);
      for (const entity of animals.values()) scan(entity, false);
      if (!animating && sig === lastSig) return;
      lastSig = sig;
      if (drawn) { ctx.clearRect(0, 0, viewport.width, viewport.height); drawn = false; }
      // Each part follows its own setting, live.
      const scale = viewport.scale;
      labelsBegin();
      for (const entity of visible) {
        const pos = project(entity.x, entity.y), barY = pos.y + (entity.scale + 34) * scale;
        if (!hp) { /* HP labels off, or drawn inside the game */ }
        else if (cfg.hpMode === 'percent' && entity.maxHealth > 0) label(entity, Math.round(entity.health / entity.maxHealth * 100) + '%', pos.x, barY + 11.5 * scale, 20 * scale);
        else if (cfg.hpMode === 'numbers') label(entity, String(Math.round(entity.health)), pos.x, barY + 11.5 * scale, 20 * scale);
        if (!fx && cfg.reloadDots && entity === player && player.alive && !(cfg.clipStage && window.__mmcReloadOwn && window.__mmcReloadOwn())) {
          for (let slot = 0; slot < 2; slot++) {
            const weapon = entity.weapons[slot]; if (weapon == null) continue;
            ctx.strokeStyle = outline; ctx.lineWidth = 2 * scale;
            ctx.fillStyle = entity.reloads[weapon] > 0 ? outline : slot === 0 ? '#3399ff' : '#ff69b4';
            drawn = true;
            ctx.beginPath(); ctx.arc(pos.x + (slot === 0 ? -12 : 12) * scale, barY - 10 * scale, 5 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          }
        }
      }
      labelsEnd();
      if (!fx && cfg.damageNumbers) for (const text of floating) {
        const st = dmgStyle(text, now); if (!st) continue;
        const pos = project(text.x + st.dx, text.y - st.rise);
        if (st.alpha <= 0) continue;
        ctx.save(); ctx.globalAlpha = st.alpha;
        if (st.rot) { ctx.translate(pos.x, pos.y); ctx.rotate(st.rot); ctx.translate(-pos.x, -pos.y); }
        drawText(st.text, pos.x, pos.y, st.size * scale, st.color, st.outline ? 10 * scale : 0, st.bold);
        ctx.restore();
      }
      while (floating.length && now - floating[0].at > dmgDur()) floating.shift();
    }
    // Draw once per game frame, from the client's frame loop. (A loop of its
    // own on requestAnimationFrame ran thousands of times a second with FPS
    // unlock and redrew the whole layer each time: lag.) Without the client's
    // frame pacing, fall back to ~120 a second.
    let lastDraw = 0, lastHook = 0;
    const onFrame = (t) => { lastHook = performance.now(); const now = performance.now(); if (now - lastDraw < 4 && !cfg.clipStage) return; lastDraw = now; draw(now); };
    const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
    hooks.add(onFrame);
    cleanups.push(() => hooks.delete(onFrame));
    frameId = setInterval(() => { const now = performance.now(); if (now - lastHook > 100 && now - lastDraw >= 8) { lastDraw = now; draw(now); } }, 8);
    // Read-only view for the HUD modules (hudmods.js). They only draw.
    window[Symbol.for('mmc.gameData')] = {
      players, animals, animalKinds, objects, itemCounts, tribe, bosses, XP_TIERS, wxp, hurt, ownedHats,
      get self() { return player; },
      get selfTeam() { return selfTeam; },
      get mates() { return mates; },
      get camera() { return camera; },
      get viewport() { return viewport; },
      sample,
      reloadLeft(entity, weapon, now) {
        if (!entity || !entity.reloads || weapon == null) return 0;
        const held = weapon === entity.weaponIndex && entity.buildIndex < 0;
        return Math.max(0, (entity.reloads[weapon] || 0) - (held ? Math.max(0, now - entity.reloadAt) : 0));
      },
      // 0 = just used, 1 = ready (reload bars)
      reloadFrac(entity, weapon, now) {
        if (!entity || weapon == null) return 1;
        const left = this.reloadLeft(entity, weapon, now);
        if (left <= 0) return 1;
        const max = (entity.reloadMax && entity.reloadMax[weapon]) || speeds[weapon] || left;
        return Math.max(0, Math.min(1, 1 - left / max));
      },
      reloadSpeed: (weapon) => speeds[weapon] || 0,
    };
    const controller = {
      get status() { return { installed: !stopped, packets, players: players.size, hasPlayer: !!player, errors }; },
      dispose() {
        if (stopped) return; stopped = true; clearInterval(frameId);
        for (const cleanup of cleanups.reverse()) cleanup();
        canvas.remove(); labelBox.remove(); delete root[key];
      },
    };
    root[key] = controller;
    return controller;
  }
  try { visuals(); } catch (e) { console.error('[MooMoo Visuals]', e); }
};
