'use strict';

const { app, BrowserWindow, Menu, ipcMain, shell, session, screen, powerMonitor, net, dialog, protocol, clipboard } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { createPresence } = require('./discord-presence');
const { createOnline } = require('./online');
const createFrameTrace = require('./frametrace');
const createFrameReset = require('./framereset');
const createGameWindow = require('./gamewindow');
const promptDialog = require('./prompt/main');
const servers = require('./servers');
const killclipper = require('./killclipper/main');
const looks = require('./looks');

killclipper.registerScheme(protocol);

const DISCORD_CLIENT_ID = '1578143214055989258'; // Discord Application ID (Developer Portal). Empty = presence off.
// The client's own live counter (counter/worker.js on Cloudflare). Empty = off.
// Links for shared Killclipper clips: catbox.moe (no account). Used only after Share link is pressed and confirmed.
const SHARE_URL = process.env.MMC_SHARE_URL || 'https://catbox.moe/user/api.php';
const COUNTER_URL = process.env.MMC_COUNTER_URL || 'https://moomoo-client-counter.21xdaslgyt.workers.dev';

app.setName('MooMoo Client');
// Dev tests only: a separate data folder (own settings, own single-instance
// lock), so a test never touches a client someone is playing in.
if (process.env.MMC_USER_DATA) app.setPath('userData', process.env.MMC_USER_DATA);

// Read the saved settings early: the engine switches below can only be set
// before the app starts, so changing them needs an app restart.
const EARLY = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8')); } catch { return {}; }
})();
const PLAIN_AT_LAUNCH = !!EARLY.plainMode;

// Windows 10 (build < 22000) has the older presentation path (DWM without
// flip-model on many drivers). There, an uncapped, vsync-off, zero-copy setup
// plus a flood of mouse input while a button is held makes presents stall:
// jitter and short freezes while dragging. Windows 11 and macOS keep the full
// setup; Windows 10 gets the safer one below.
const WIN_BUILD = process.platform === 'win32' ? Number(String(require('os').release()).split('.')[2]) || 0 : 0;
const IS_WIN = process.platform === 'win32';
const IS_WIN10 = IS_WIN && WIN_BUILD > 0 && WIN_BUILD < 22000;
const FRAME_UNLOCK = !PLAIN_AT_LAUNCH && EARLY.fpsUnlock !== false;

// ---------------------------------------------------------------------------
// Uncapped FPS, done by the browser engine itself (FPS Unlock).
// These switches remove Chromium's vsync / 60 Hz limit: requestAnimationFrame
// fires as fast as frames can actually be drawn, and the browser still gets a
// turn between every frame for input, networking and painting. Plain Mode
// leaves the engine exactly as a normal Chromium browser.
// ---------------------------------------------------------------------------
if (FRAME_UNLOCK) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}
if (!PLAIN_AT_LAUNCH) {
  // Forcing blocklisted GPU drivers and zero-copy uploads helps on macOS but
  // is a known source of stalls on Windows drivers, so Windows keeps
  // Chromium's own (safer) choice.
  if (!IS_WIN) {
    app.commandLine.appendSwitch('ignore-gpu-blocklist');
    app.commandLine.appendSwitch('enable-zero-copy');
  }
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  // Dedicated GPU: on laptops with two GPUs (e.g. Intel + NVIDIA Optimus, or
  // a MacBook with two), ask for the fast one. The game draws with WebGL
  // (powerPreference "high-performance"), but Chromium picks one GPU for the
  // whole app, so this has to be an app switch. On Windows the per-app
  // Windows graphics preference is also set (see applyWinGpuPref below).
  if (EARLY.gpuHighPerf !== false) app.commandLine.appendSwitch('force_high_performance_gpu');
}
// Graphics backend: always Chromium's default (ANGLE on Direct3D 11 on Windows,
// Metal on macOS). 1.0.12 removed the Vulkan / OpenGL choice: a saved value is
// moved back to 'auto' when the settings load (loadConfig).
const GPU_BACKEND = 'auto';
if (!PLAIN_AT_LAUNCH) {
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const HIDDEN_TEST = !!(process.env.MMC_INPUT_TEST || process.env.MMC_UI_TEST || process.env.MMC_SHOT || process.env.MMC_MENU_TEST);
const GAME_URL = process.env.MMC_URL || 'https://moomoo.io/';
const SANDBOX_URL = 'https://sandbox.moomoo.io/';   // moomoo.io's own sandbox servers
const ALLOWED_HOST = /(^|\.)moomoo\.io$/i;
const isSandboxHost = (h) => /^sandbox\.moomoo\.io$/i.test(h || '');

// ---- Server links: moomooclient://join?server=... ----
// Browsers can't hand https links to an app, so a small userscript turns
// https://moomoo.io/?server=X into moomooclient://join?server=X, which macOS /
// Windows pass to this app. Only the server name is used; nothing is sent anywhere.
const PROTOCOL = 'moomooclient';
function linkToGameUrl(link) {
  try {
    const u = new URL(String(link));
    const isClient = u.protocol === `${PROTOCOL}:`;
    const isGame = u.protocol === 'https:' && ALLOWED_HOST.test(u.hostname);
    if (!isClient && !isGame) return null;
    let server = u.searchParams.get('server');
    // The game's Invite links carry the server in the hash: #region:name
    if (!server && u.hash) {
      try { server = decodeURIComponent(u.hash.slice(1)); } catch { server = ''; }
      if (!/^[\w-]+:[\w.-]+$/.test(server)) server = '';
    }
    // A sandbox link stays on the sandbox site (moomooclient://join?sandbox=1&server=X too).
    const base = (isGame ? isSandboxHost(u.hostname) : u.searchParams.get('sandbox') === '1') ? SANDBOX_URL : 'https://moomoo.io/';
    if (server && /^[\w:.-]+$/.test(server)) return base + '?server=' + encodeURIComponent(server);
    return isClient ? base : null;
  } catch {
    return null;
  }
}
const linkFromArgv = (argv) => (argv || []).map(linkToGameUrl).find(Boolean) || null;

let pendingUrl = null;    // a link that arrived before the window existed

// The settings that aren't at their default, for diagnostics.log (one line per
// match). Not the profiles, HUD positions, servers or anything typed in.
function changedSettings() {
  const out = {};
  for (const k in DEFAULTS) {
    const v = config[k];
    if (/^(profiles|activeProfile|hudLayout|pickServer|updatePin|keybinds|configVersion)$/.test(k) || (typeof v === 'object' && v) || JSON.stringify(v) === JSON.stringify(DEFAULTS[k])) continue;
    if (typeof v === 'string' && v.length > 40) continue;
    out[k] = v;
  }
  return JSON.stringify(out).slice(0, 4000);
}

function logLine(text) {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'diagnostics.log'),
      `${new Date().toISOString()} ${text}\n`);
  } catch { /* ignore */ }
}

// Discord Rich Presence: only talks to the local Discord app (never the game
// server). Runs while the game window is open and the setting is on.
const presence = createPresence({ clientId: DISCORD_CLIENT_ID, log: logLine });
function applyPresence() {
  if (win && !win.isDestroyed() && config.discordPresence !== false) {
    presence.set({ inMatch: matchKnown && inMatch }); // "In the menu" until the page says otherwise
    presence.start();
  } else presence.stop();
}

// "N playing on MooMoo Client": runs while the app is open and the setting is
// on. Only an anonymous random id goes to the client's own counter.
const online = createOnline({
  url: COUNTER_URL,
  fetch: (u, o) => net.fetch(u, o),
  log: logLine,
  onCount: (n) => { for (const w of [win, launcher]) if (w && !w.isDestroyed()) w.webContents.send('mmc:online', n); },
});
function applyOnline() {
  if (config.showOnlineCount !== false) online.start(); else online.stop();
}
ipcMain.on('mmc:online-get', (e) => { e.returnValue = online.count; });

function openGameLink(link) {
  const target = linkToGameUrl(link);
  if (!target) return;
  logLine(`open-link ${target}`);
  if (win && !win.isDestroyed()) {
    win.loadURL(target);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  } else {
    pendingUrl = target;
    if (app.isReady()) startGame();
  }
}

// One window only: a second launch (e.g. from a link) hands its link to this one.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const link = linkFromArgv(argv);
    if (link) openGameLink(link);
    else {
      const w = (win && !win.isDestroyed()) ? win : launcher;
      if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
    }
  });
  // macOS delivers links here (also on a cold start, before the app is ready).
  app.on('open-url', (e, url) => { e.preventDefault(); openGameLink(url); });
  // Windows / Linux cold start: the link is on the command line.
  pendingUrl = linkFromArgv(process.argv);
}

// ---- Settings (saved to config.json in the app's data folder) ----
const DEFAULTS = {
  configVersion: 7,
  gpuBudget: 85,     // Unlimited runs at this % of the GPU limit measured in the lobby
  fpsCap: IS_WIN10 ? 240 : 120,   // cap while playing; 0 = unlimited; default 120 = a healthy middle, an exact multiple of a 60 Hz screen (Windows 10 starts at 240, see above)
  lobbyCap: 60,       // cap on the main menu and death screen
  altCap: 60,         // what F8 switches to
  bgCap: 60,          // cap while another app is focused (the game window is in the background); 0 = keep the normal cap
  hiddenCap: 30,      // cap while the game window is minimized or hidden; 0 = keep the normal cap
  cpuSaver: true,     // the frame loop rests between game frames instead of spinning (preload.js nap)
  renderPct: 100,     // render scaling, % of the screen's full resolution
  hideGrid: true,
  lightUI: true,
  showFps: true,
  netHud: true,       // on-screen ping / server-stall readout
  // Visuals (from the Performance + Visuals userscript); all apply live.
  // None of them replace any browser or game function (the game reports
  // that to its server, which then freezes you).
  fxInCanvas: true,      // always on (7): reload dots + damage numbers drawn inside the game's own frame (bundle-patch.js)
  smoothNet: false,      // OPT-IN (restart): other players / mobs glide through server pauses (bundle-patch.js)
  hpInCanvas: true,      // always on (7): HP labels drawn inside the game's own frame by rewriting its script as it loads (bundle-patch.js)
  hpMode: 'percent',     // labels on health bars: 'none' | 'numbers' (exact, game data) | 'percent' (screen read)
  reloadDots: false,     // your weapons' reload dots (game data)
  autoUpdate: true,      // check for and download client updates
  betaChannel: false,    // hidden: also offer beta versions (owner only)
  updatePin: null,       // a version picked in the launcher: no automatic updates until 'Follow latest'
  showLauncher: true,    // open the launcher first (off = straight into the game)
  pickServer: '',        // launcher server picker (PLAY): '' = Auto (the game picks), 'region:' or 'region:name'
  customMenu: true,      // restyled main menu (CSS only)
  damageNumbers: false,  // floating damage numbers (game data)
  // Damage Numbers card options (all live)
  dmgSize: 100,           // % of the normal size
  dmgDuration: 0.5,       // seconds a number stays
  dmgRise: 1,             // how high numbers float (x normal)
  dmgColorMode: 'fixed',  // 'fixed' = Damage Colour | 'size' = colour by hit size
  dmgColor: '#ffffff',
  dmgHealColor: '#8ecc51',
  dmgHeals: true,         // show heal numbers
  dmgStack: false,        // quick hits on one target add up in one number
  dmgTaken: false,        // numbers for damage you take (from your own health)
  dmgTakenColor: '#ff5252',
  dmgOutline: true,
  dmgBold: false,
  // 1.0.58 extra options (all live)
  reloadStyle: 'dots', reloadWho: 'self', reloadPos: 'above', reloadPrimary: '#3399ff', reloadSecondary: '#ff69b4',
  reloadHideReady: false, reloadOnlyHeld: false, reloadSize: 100,
  dmgEffect: 'float', dmgFade: false, dmgSpread: 0, dmgPrefix: 'none', dmgCrit: 0, dmgCritSize: 140, dmgCritColor: '#ff4a4a', dmgCritMark: false,
  mapZoom: '1', mapBuildLook: 'pics', mapIconSize: 8, mapBuildTribe: false, mapBuildEnemy: false, mapViewBox: true, mapGridLabels: false, mapLegend: false, mapOpacity: 50, miniBuild: false,
  aimColor: '#000000', aimLength: 12, aimWidth: 2, aimOpacity: 100, aimToMouse: false, aimDot: true,
  autohitOnColor: '#ff0000', autohitOffColor: '#000000', autohitSize: 16, autohitHideOff: false,
  ownWidth: 100, hbWidth: 100,
  // 1.0.59: ownership dots / outline, Placement Check while holding a structure
  ownStyle: 'dot', ownDotSize: 6, ownOutline: true, hbPlace: true, hbOkColor: '#4cd964', hbNoColor: '#ff3b30',
  hbarColors: false, hbarSelfColor: '#8ecc51', hbarTeamColor: '#5a9fd4', hbarEnemyColor: '#cc5151', hbarAnimalColor: '#cc5151', hbarLow: false, hbarLowPct: 30, hbarLowColor: '#ffb84a',
  // KEYSTROKES overlay: master switch (live), then each part
  keystrokes: true,
  ksKeys: true, ksMods: true, ksMouse: true, ksStats: true, ksScroll: true, ksDial: true, ksHistory: true,
  hpLabelOffset: 18,      // HP label distance below the bar, px
  hpScanEvery: 3,         // scan for bars every N visual ticks (~60 per second)
  riverReflections: true, // animated cloud reflections on water
  reflectionStrength: 0.45,
  reflectionSpeed: 1,
  vignette: 0.6,          // dark screen edges, 0-1
  // Motion Blur (1.0.31, MoomooVisuals' per-sprite blur, motionblur.js): OPT-IN,
  // switching it on applies after a restart (it rewrites the game's script
  // as it loads); every part below is live.
  motionBlur: false,
  motionBlurAmount: 10,         // strength, 1-30 (MoomooVisuals' scale; 10 = its default)
  motionBlurQuality: 'low',     // samples per pixel: low 3, balanced 5, high 9
  motionBlurMax: 40,            // longest trail, px
  motionBlurSelf: true,         // your own player
  motionBlurOthers: true,       // other players and animals
  motionBlurSwing: true,        // weapon swings / turning
  motionBlurObjects: true,      // spinning and shaking structures
  motionBlurShots: true,        // arrows, bullets, turret shots
  motionBlurScenery: false,     // the world smears while your camera moves
  aimLine: true,          // short line from your player towards the mouse
  keepShots: true,        // show projectiles that arrive while the window is not focused (bundle-patch.js 'shots', live)
  autohitLabel: true,     // "Autohit" under your player, red while auto-gather is on
  hatNames: true,         // short names/colours for hats in the store
  titleRename: true,      // main menu title "MooMoo Client"
  // Texture Packs (1.0.48, texmain.js): swap any of the game's textures; live
  texturePacks: true,    // use the active pack (21xd 12-19: on, with the built-in MooMoo Client pack; can be turned off)
  texturePack: 'MooMoo Client', // the active pack (built in, or a folder in <userData>/texture-packs)
  // Troubleshooting
  plainMode: false,       // behave exactly like the browser (no page changes, no unlock, no ad blocker, no monitor)
  fpsUnlock: true,        // engine switches that lift the 60 Hz/vsync limit (app restart)
  visualsOn: true,        // always on since 1.0.33 (no switch; Plain Mode still turns the visual mods off)
  netMonitor: true,       // count server messages for the Network Readout (live)
  blockAds: true,
  showOnlineCount: true,  // "N playing on MooMoo Client" in the launcher and main menu (anonymous ping, live)
  discordPresence: true,  // Discord status "Playing MooMoo Client" (local Discord app only, live)
  // Stats box (resource monitor), F3; each row its own switch
  statsBox: false,
  statsFrame: true, statsInput: true, statsNet: true, statsCpu: true, statsMem: true, statsPower: true, statsGpu: true,
  // Graphics (app restart)
  gpuHighPerf: true,      // use the dedicated / high-performance GPU
  gpuBackend: 'auto',     // always 'auto' (the Vulkan / OpenGL choice was removed in 1.0.12)
  // HUD
  hideLeaderboard: false, // hide the game's leaderboard (CSS only, live)
  hoverInfo: false,       // the game's info box, top left, while the mouse is over a hat or item (CSS only, live)
  hudLayout: {},          // HUD editor: { moduleId: { x, y, s } } (x / y = 0-1 of the free space, s = scale)
  hudSnap: true,          // HUD editor snaps to edges, centre lines and other modules
  // SHOP (from the Invisible Hat Shop userscript), each live
  shopMods: true,        // the Shop card's master switch (sub-settings kept)
  menuKey: 'ShiftRight',  // key that opens / closes the mod menu (a KeyboardEvent.code)
  // PROFILES (like Lunar Client): the active profile's settings are the
  // settings above; the others are kept here as { name: { key: value } }.
  activeProfile: 'Default',
  profiles: {},
  shopClear: false, shopHide: false, shopScrollAnywhere: true, shopNoNames: false, shopPages: false, shopNoCut: true, shopRows: '0', shopClickThrough: false, shopMiddleUnequip: false,
  shopAimLock: false,     // no longer read: Lock Aim Over Shop is now simply Click-Through Shop off
  shopEmptyOff: 'acc',    // a click on empty space in the shop takes off: 'acc' (accessory) | 'both' | 'none'
  // Quick Hats (quickhats.js, live): hold the key, favourites show around the mouse
  quickHats: true, quickHatKey: 'KeyF', quickHatList: 'h6,h7,h40,h12,a11', quickHatSize: 44, quickHatOpacity: 75, quickEmpty: 'acc',
  shopRightThrough: true, // right-clicks go through the shop to the game, as if it were closed
  shopScrollLines: 4,     // hat shop: rows scrolled per mouse-wheel step, the same for everyone (no smooth scroll)
  shopZoom: 100,          // hat shop size, % (50-200), CSS zoom on the shop only (the Zoom card zooms the whole page)
  startRes: true,         // "Start with 100 resources": the game's own follow-unlock flag (localStorage moofoll)
  zoom: 100,              // page zoom, % (25-300), like the browser's Ctrl +/-
  zoomKeys: true,         // plain zoom hotkeys (no Cmd/Ctrl) in the game, rebindable
  zoomInKey: 'Equal',     // KeyboardEvent.code, = by default
  zoomOutKey: 'Minus',    // KeyboardEvent.code, - by default
  keybinds: {},           // toggle keys: { settingKey | 'card.<id>': KeyboardEvent.code }, none by default
  // THEME (all live, CSS only; see theme.js): dark translucent panels for the
  // game's page HUD and the client's own UI.
  themeOn: true,
  themePanel: '#141418',  // panel colour
  themeOpacity: 75,       // panel opacity, %
  themeText: '#ffffff',
  themeAccent: '#7ee559', // highlights, toggles, sliders, XP bar fill
  themeRadius: 8,         // corner radius, px
  // THEMES tab (1.0.71, looks.js): the one-click theme that is on, and your own
  // look from before it. A theme only writes the colour settings above / below.
  look: '',
  lookBackup: {},
  // FOCUS MODE card (all live; see focus.js): Cmd/Ctrl+Shift+F hides what is
  // switched on below. Names / chat bubbles need the in-canvas patch (off in Plain Mode).
  focusOn: false,
  focusNameMode: 'hide',  // other players' names: 'hide' | 'anon' | 'show'
  focusKeepOwn: false, focusAnimalNames: true, focusChatBubbles: true,
  focusClans: true, focusSettings: true, focusChat: true, focusFriends: true, focusAutoGather: true,
  focusShop: true, focusShopHide: false, focusLeaderboard: false, focusLeaderNames: true, focusKills: true, focusResources: false, focusMinimap: true,
  focusAge: false, focusItems: false, focusNetStats: true, focusClientHud: true, focusNotices: true,
  // HUD MODULES (1.0.26, all live, all off by default; see hudmods.js and
  // bundle-patch.js 'spin'). They only draw what the server already sent.
  structAnim: false,      // Structure Animation Speed card
  spinMills: true, spinMillsSpeed: 1, spinSpikes: true, spinSpikesSpeed: 1,
  spinTurrets: true, spinTurretsSpeed: 1, spinOther: true, spinOtherSpeed: 1,
  weaponXp: false,        // Weapon XP card (estimate from gathered resources)
  wxpMode: 'both',        // 'bar' | 'text' | 'both'
  wxpNum: 'progress',     // Weapon XP numbers: 'progress' (x / next) | 'left' (XP still needed)
  wxpColor: '#8bc34a',
  buildCounts: false,     // Building Slots card
  bcFormat: 'max',        // 'placed' (12) | 'max' (12 / 30)
  bcLayout: 'vertical',   // 'vertical' | 'horizontal' card, or 'hotbar' (a count on each building in the item bar)
  bcHide: '',             // building groups left off the card (comma list of names)
  ownRings: false,        // Ownership Rings on placed buildings
  ownFilter: 'self',      // 'self' | 'tribe' | 'enemy' | 'all'
  ownSelfColor: '#8bc34a', ownTribeColor: '#5a9fd4', ownEnemyColor: '#eb4d3d', ownOpacity: 60,
  hitboxes: false,        // Hitboxes card
  hbSelf: true, hbTribe: true, hbEnemy: false, hbBuild: true, hbHeld: true, hbRes: false, hbAi: true,
  hbSelfColor: '#8bc34a', hbTribeColor: '#5a9fd4', hbEnemyColor: '#eb4d3d', hbBuildColor: '#f0932b', hbResColor: '#ffffff', hbAiColor: '#ffd84a',
  hbPlayerOpacity: 70, hbBuildOpacity: 55, hbResOpacity: 45,
  turretHatBar: false,    // Turret Gear recharge bar under you
  turretDots: false,      // reload arc on placed turrets after each shot
  turretColor: '#f0932b',
  turretHatStyle: 'bar',  // Turret Gear reload: 'bar' under the Autohit label, 'dot' beside the reload dots
  hurtFlash: false,       // Hurt Flash: screen edges flash when your health drops
  hurtStyle: 'edges', hurtColor: '#ff0000', hurtStrength: 60, hurtSize: 25, hurtDuration: 0.5,
  hurtScale: true, hurtMin: 0, hurtLow: false, hurtLowPct: 30,
  // 1.0.71: effects (effects.js, live, only drawn), each its own switch
  fxKill: false,          // where someone you killed stood
  fxKillStyle: 'burst',   // 'burst' | 'shockwave' | 'lightning' | 'confetti' | 'stars'
  fxKillColor: '#ffd84a', fxKillSize: 100, fxKillAnimals: false,
  fxSwing: false,         // an arc behind a swinging melee weapon
  fxSwingWho: 'all',      // 'self' | 'all'
  fxSwingMode: 'one',     // 'one' colour | 'tier' (the weapon's material)
  fxSwingColor: '#ffffff', fxSwingOpacity: 60,
  fxBreak: false,         // pieces when a building is destroyed
  fxBreakAmount: 100, fxBreakAuto: true, fxBreakColor: '#a5743f',
  fxPlace: false,         // where a building is placed
  fxPlaceStyle: 'ring',   // 'ring' | 'dust' | 'sparks'
  fxPlaceWho: 'all',      // 'self' | 'all'
  fxPlaceColor: '#ffffff',
  mapDetail: false,       // biomes, gold ore and bosses on the game's minimap
  mapBosses: false, mapGold: false,
  mapTrees: false, mapRocks: false, mapBushes: false, mapCacti: false,   // resources you have seen, on both maps
  mapExpand: false,       // Expanded Map on a hotkey
  mapKey: 'KeyM', mapKeyMode: 'hold', mapSize: 70, mapBuild: true, mapBuildHide: '',
  // 1.0.37: Custom Mouse Pointer (cursor.js, live, CSS only)
  cursorOn: false,
  cursorStyle: 'crosshair', // 'crosshair' | 'cross' | 'dot' | 'ring' | 'ringdot' | 'arrow' | 'image'
  cursorColor: '#ffffff', cursorSize: 24, cursorOutline: true, cursorMenus: false,
  cursorImage: '',          // your own picture, shrunk to 64 px PNG (data: URL)
  cursorHotspot: 'center',  // 'center' | 'tip' (top left) for your own picture
  // Weapon Hit Range (hudmods.js, live): the swing arc of a melee weapon
  hitRange: false,
  hrSelf: true, hrEnemy: false, hrRanged: false, hrMark: true, hrSelfArc: true,
  hrMode: 'both',          // 'both' | 'players' (solid arc) | 'objects' (dashed arc: buildings / resources)
  hrSelfColor: '#ffffff', hrEnemyColor: '#eb4d3d', hrOpacity: 60,
  // Custom Chat Colours (bundle-patch.js 'chatColor' + hudmods.js, live)
  chatColors: false,
  chatSelfColor: '#7ee559', chatTribeColor: '#5a9fd4', chatOtherColor: '#ffffff',
  // Custom Name Colours (bundle-patch.js 'nameColor' + hudmods.js, live)
  nameColors: false,
  nameSelfColor: '#ffffff', nameTeamColor: '#7ee559', nameEnemyColor: '#ff6b6b',
  // 1.0.55: Name Opacity (bundle-patch.js 'nameAlpha' + hudmods.js, live), % per group
  nameAlphaOn: false,
  nameAlphaSelf: 50, nameAlphaTeam: 50, nameAlphaEnemy: 50, nameAlphaAnimal: 50,
  // 1.0.55: Map Colours (bundle-patch.js 'mapColor' + hudmods.js, live): ground colours
  mapColors: false,
  mapGrass: '#b6db66', mapSnow: '#ffffff', mapDesert: '#dbc666', mapBank: '#dbc666', mapRiver: '#91b2db',
  // 1.0.71: Lighting (bundle-patch.js 'light' + lighting.js, live): three cards, all off by default
  lightOn: false,           // Day & Night
  lightTime: 'cycle',       // 'cycle' | 'real' (this computer's clock) | 'day' | 'sunset' | 'night' | 'sunrise'
  lightCycle: 10,           // minutes from one morning to the next
  lightDay: 60,             // how much of the game's own dark blue tint goes away by day, %
  lightDark: 60,            // how dark the night is, %
  lightSunset: true, lightSunsetPower: 60,
  glowOn: false,            // Player Glow
  glowPower: 60, glowSize: 100, glowNight: false,
  glowSelf: true, glowSelfColor: '#ffd9a0', glowTeam: true, glowTeamColor: '#8ecbff', glowEnemy: true, glowEnemyColor: '#ff9a7a',
  weatherOn: false,         // Weather
  weatherType: 'auto',      // 'auto' (changes by itself, by place) | 'rain' | 'storm' | 'snow' | 'fog' | 'sand'
  weatherAmount: 50, weatherFlash: true,
  // 1.0.39: Health Bar Size (bundle-patch.js 'bars' + hudmods.js, live)
  hbarOn: false,
  hbarLength: 100,          // % of the game's length
  hbarThick: 100,           // % of the game's thickness
  hbarVertical: false,      // upright beside the unit, empties from the top down
  hbarSide: 'right',        // 'right' | 'left' (upright bar)
  hbarWho: 'all',           // 'all' (players + mobs) | 'players' | 'self'
  // 1.0.61: Killclipper (killclipper/, live): records clips of your kills and deaths
  killclipper: false,
  kcMode: 'buffer',         // 'buffer' = rolling buffer, clips on demand | 'live' = the whole session to disk too
  kcClips: 'both',          // 'kill' | 'both' (kills and deaths) | 'manual' (only the hotkey)
  kcKey: 'F9',              // saves the last kcLength seconds
  kcLength: 30, kcAfter: 3, // seconds before / after the moment
  kcRes: '1080',            // 'native' | '2160' | '1440' | '1080' | '720' | '480': clip height, never scaled up
  kcFps: 0,                 // 0 = the Match FPS Cap
  kcMbps: 0,                // 0 = automatic
  kcCodec: 'auto',          // 'auto' = tested on this graphics card, H.265 if it is fast enough | 'hevc' | 'h264'
  kcDiskGB: 2,              // the Killclipper library's limit, oldest deleted first
  kcToast: true,
  kcMods: true,             // 1.0.68: clips keep their part of the match as data, so the clip editor can switch overlay mods
  // 1.0.67: Match Replay (replay/, live): records each match as data and plays it back in its own window
  replayOn: false,
  replayMarkKey: 'F7',      // drops a marker while you play
  replayDiskMB: 100,        // oldest deleted first; kept replays don't count
  replayAuto: false,        // 1.0.71: the viewer finds kills, fights, escapes ... by itself (replay/moments.js)
  replayAutoWho: 'all',     // whose: 'all' | 'me' | 'follow' (the player you follow)
  replayAutoHide: '',       // the kinds you filtered out, with commas
  // 1.0.71: highlight reels (reel/, live): the button on the launcher's Clips page
  reelOn: false,
};
const configPath = () => path.join(app.getPath('userData'), 'config.json');
let config = { ...DEFAULTS };

function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    // Version 1 lowered the render scale to 0.6 by default, which looks blurry
    // on high-resolution screens. Move old settings to native once.
    if (!saved.configVersion) saved.renderScale = 0;
    // Version 4 replaces the fixed render scale with a percentage.
    if (saved.renderPct === undefined) {
      const sf = screen.getPrimaryDisplay().scaleFactor || 1;
      saved.renderPct = saved.renderScale > 0
        ? Math.max(25, Math.min(100, Math.round((saved.renderScale / sf) * 20) * 5))
        : 100;
    }
    delete saved.renderScale;
    // The HP on/off toggle became None / Numbers / %.
    if (saved.hpMode === undefined) saved.hpMode = saved.showHpOnBars === false ? 'none' : 'percent';
    delete saved.showHpOnBars;
    if (saved.gameDataOverlay === true) { saved.reloadDots = true; saved.damageNumbers = true; }
    delete saved.gameDataOverlay;
    saved.titleRename = true;   // the title is always "MooMoo Client" now
    // Windows 10: move "No Limit" to 240 once (the user can set it back).
    if (IS_WIN10 && !saved.win10Tuned) {
      if (!saved.fpsCap) saved.fpsCap = 240;
      saved.win10Tuned = true;
    }
    // Frame pacing, the render-scaling override, task yield, mouse batching
    // and the stall guard are always automatic now (no settings): old manual
    // values are dropped.
    for (const k of ['framePacing', 'renderOverride', 'batchMouse', 'taskYield', 'stallGuard']) delete saved[k];
    // 1.0.12: the graphics backend is always automatic (Vulkan / OpenGL removed).
    const movedBackend = saved.gpuBackend !== undefined && saved.gpuBackend !== 'auto';
    if (movedBackend) logLine(`gpuBackend ${saved.gpuBackend} -> auto (Vulkan / OpenGL removed)`);
    saved.gpuBackend = 'auto';
    // 1.0.14: the default cap is now a healthy middle (120); No Limit (0) and caps above 240 move to it once (the user can set them back).
    if ((saved.configVersion || 0) < 6 && !IS_WIN10 && (saved.fpsCap === 0 || saved.fpsCap > 240)) saved.fpsCap = 120;
    // 7: HP labels, reload dots and damage numbers are always drawn in the
    // game's own canvas (no setting any more); Plain Mode still turns it off.
    saved.hpInCanvas = true;
    saved.fxInCanvas = true;
    // 1.0.33: the Visuals master switch is gone (it silently turned off every
    // visual / HUD mod while their own cards still said Enabled). Plain Mode
    // still turns them all off.
    saved.visualsOn = true;
    // 1.0.31: Motion Blur is the MoomooVisuals per-sprite blur; the old
    // frame-trail strength (0.1-1) has no meaning there.
    delete saved.motionBlurStrength;
    // 1.0.59: 4-Hat Pages is back. 1.0.55-1.0.58 turned it into Hats Shown 4
    // + Scroll Speed 4; whoever has exactly that gets the pages back, once.
    if (!saved.shopPagesBack) {
      if (saved.shopRows === '4' && Number(saved.shopScrollLines) === 4 && saved.shopPages !== true) {
        saved.shopPages = true; saved.shopRows = '0';
        logLine('shopRows 4 + shopScrollLines 4 -> shopPages');
      }
      saved.shopPagesBack = true;
    }
    // 1.0.73: Ownership Rings are a small dot in the middle now. The old ring
    // default is saved in every config, so it moves over once (also in saved
    // profiles); the ring can be picked again.
    if (!saved.ownDotNow) {
      for (const c of [saved, ...Object.values(saved.profiles || {})]) {
        if (!c || typeof c !== 'object') continue;
        if (c.ownStyle === 'ring') c.ownStyle = 'dot';
        if (c.ownDotSize === 10) c.ownDotSize = DEFAULTS.ownDotSize;
      }
      saved.ownDotNow = true;
    }
    saved.configVersion = DEFAULTS.configVersion;
    config = { ...DEFAULTS, ...saved };
    if (movedBackend) saveConfig();
  } catch {
    config = { ...DEFAULTS, ownDotNow: true };
  }
}
function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
  } catch (e) {
    console.error('Could not save settings:', e);
  }
}

// ---- Built-in ad blocker ----
// Uses the same kind of filter lists as Brave and uBlock Origin (EasyList and
// EasyPrivacy, via Ghostery's adblocker engine). The lists are downloaded on
// first launch, saved, and refreshed once a week. If they can't be
// downloaded, a short built-in list of ad networks is blocked instead.
const FALLBACK_AD_HOSTS = [
  'adinplay.com', 'doubleclick.net', 'googlesyndication.com', 'googletagservices.com',
  'googleadservices.com', 'adservice.google.com', 'imasdk.googleapis.com',
  'amazon-adsystem.com', 'adnxs.com', 'pubmatic.com', 'rubiconproject.com', 'openx.net',
  'criteo.com', 'criteo.net', 'casalemedia.com', 'taboola.com', 'outbrain.com',
  'moatads.com', 'aniview.com', 'playwire.com', 'cpmstar.com', 'venatus.com',
  'adsafeprotected.com', 'smartadserver.com', '33across.com', 'sharethrough.com',
  'yieldmo.com', 'indexww.com', 'lijit.com', 'sovrn.com', 'teads.tv', 'spotxchange.com',
];
const fallbackHostRe = new RegExp(
  `(^|\\.)(${FALLBACK_AD_HOSTS.map((h) => h.replace(/\./g, '\\.')).join('|')})$`, 'i');

let blocker = null;          // Ghostery engine once loaded
let fallbackOn = false;
let adsBlocked = 0;

function fallbackFilter(details, callback) {
  let host = '';
  try { host = new URL(details.url).hostname; } catch { /* keep empty */ }
  const block = fallbackHostRe.test(host);
  if (block) adsBlocked++;
  callback({ cancel: block });
}

async function loadBlocker() {
  try {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
    const cachePath = path.join(app.getPath('userData'), 'adblock-engine.bin');
    try {
      const age = Date.now() - fs.statSync(cachePath).mtimeMs;
      if (age > 7 * 24 * 3600 * 1000) fs.unlinkSync(cachePath);
    } catch { /* no cache yet */ }
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), 8000));
    blocker = await Promise.race([
      ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
        path: cachePath,
        read: fs.promises.readFile,
        write: fs.promises.writeFile,
      }),
      timeout,
    ]);
    // Make sure the ad networks known to serve the game's ads are always covered.
    blocker.updateFromDiff({ added: FALLBACK_AD_HOSTS.map((h) => `||${h}^`) });
    blocker.on('request-blocked', (r) => { adsBlocked++; if (process.env.MMC_LOG_FPS) console.log('blocked', r.url); });
  } catch (e) {
    console.error('Ad blocker lists unavailable, using the built-in list:', e.message);
    blocker = null;
  }
}

// "Labels in the game's canvas" (always on unless Plain Mode or Visuals are
// off): the game's script is rewritten as it loads (see bundle-patch.js); if
// the code it looks for is missing, the page overlay draws them instead.
//
// Only the game's own script (moomoo.io/assets/index-*.js) is ever paused and
// rewritten, through Chromium's debugger protocol (Fetch domain) on the game
// window. Every other request, including Cloudflare's "checking you're human"
// page, its cookies and redirects, goes through Chromium exactly as in a
// normal browser. (1.0.14 used protocol.handle('https'), which re-sent EVERY
// https request from the app process; that broke Cloudflare's check.)
const patchedBundles = new Map();
const bundlePatchWanted = () => {
  if (config.plainMode) return false;
  // Always: the Texture Packs hooks must already be in the game's script so that
  // turning packs on, adding a texture or switching packs works without a reload.
  // Every other edit is still gated by its own setting (see patchGameScript).
  return true;
};
const GAME_SCRIPT_PATTERNS = [
  { urlPattern: 'https://moomoo.io/assets/index-*.js*', resourceType: 'Script', requestStage: 'Response' },
  { urlPattern: 'https://sandbox.moomoo.io/assets/index-*.js*', resourceType: 'Script', requestStage: 'Response' },
];
// Everything the patch needs from today's settings. The edits themselves are
// the same for every setting (each hook asks a live switch), so the edited
// script is kept per game file; the preamble (the starting values of the
// live switches) is built fresh each time, so a reload never brings back
// yesterday's values.
function patchOpts() {
  const canvasFx = config.visualsOn !== false;
  const { MOTION_KEYS } = require('./motionblur');
  return { hp: canvasFx, mode: config.hpMode, fx: canvasFx, reloadDots: config.reloadDots, damageNumbers: config.damageNumbers,
    smooth: true, smoothOn: !!config.smoothNet,
    names: canvasFx, chatColor: canvasFx, nameColor: canvasFx, nameAlpha: canvasFx, mapColor: canvasFx, shots: canvasFx, keepShots: config.keepShots,
    world: canvasFx, bars: canvasFx, clean: true, light: canvasFx, effects: canvasFx, spin: canvasFx, structAnim: config.structAnim, spinMills: config.spinMills, spinMillsSpeed: config.spinMillsSpeed, spinSpikes: config.spinSpikes, spinSpikesSpeed: config.spinSpikesSpeed,
    spinTurrets: config.spinTurrets, spinTurretsSpeed: config.spinTurretsSpeed, spinOther: config.spinOther, spinOtherSpeed: config.spinOtherSpeed,
    native: true, grid: true, tex: true, motion: true, ...Object.fromEntries(MOTION_KEYS.map((k) => [k, config[k]])) };
}
let lastApplied = null;   // what the last patched game script got (the menu asks: live or reload?)
function patchGameScript(url, text) {
  const o = patchOpts();
  const id = url;
  let hit = patchedBundles.get(id);
  if (!hit) {
    const { patchBundle } = require('./bundle-patch');
    hit = patchBundle(text, o);
    patchedBundles.set(id, hit);
    logLine(`hp-in-canvas ${new URL(url).pathname} ${hit.patched ? 'patched ' + JSON.stringify(hit.applied) : 'not patched (code not found or not the game script)'}`);
  }
  lastApplied = hit.patched ? hit.applied : {};
  if (!hit.patched) return hit;
  return { ...hit, text: require('./bundle-patch').preamble(o, hit.applied) + hit.body };
}
ipcMain.on('mmc:patched', (e) => { e.returnValue = lastApplied; });
async function onScriptPaused(dbg, p) {
  const go = () => dbg.sendCommand('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
  try {
    const u = new URL(p.request.url);
    // Texture Packs: the game's images (requested before any response, see texmain.js)
    if (!p.responseStatusCode && /^\/img\//.test(u.pathname)) { if (!(tex && await tex.onImage(dbg, p))) go(); return; }
    if (!/^(sandbox\.)?moomoo\.io$/.test(u.hostname) || p.responseStatusCode !== 200 || !bundlePatchWanted()) return go();
    const { body, base64Encoded } = await dbg.sendCommand('Fetch.getResponseBody', { requestId: p.requestId });
    const text = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
    const hit = patchGameScript(p.request.url, text);
    if (!hit.patched) return go();
    const drop = /^(content-length|content-encoding|cache-control|etag|last-modified)$/i;
    const headers = (p.responseHeaders || []).filter((h) => !drop.test(h.name));
    headers.push({ name: 'cache-control', value: 'no-store' });
    await dbg.sendCommand('Fetch.fulfillRequest', {
      requestId: p.requestId, responseCode: 200, responseHeaders: headers,
      body: Buffer.from(hit.text, 'utf8').toString('base64'),
    });
  } catch (e) { logLine('hp-in-canvas error ' + e.message); go(); }
}
function attachDebugger(w) {
  const dbg = w.webContents.debugger;
  try {
    if (!dbg.isAttached()) dbg.attach('1.3');
  } catch (e) {
    logLine(`debugger unavailable: ${e.message}`);
    return null;
  }
  if (!dbg.__mmcDetach) {
    dbg.__mmcDetach = true;
    dbg.on('detach', (_e, reason) => logLine(`debugger detached: ${reason}`));
  }
  return dbg;
}
// Resolves once the game script watch is active, so the first page load is covered.
const texWanted = () => !!(tex && tex.wanted());
const fetchPatterns = () => [...(bundlePatchWanted() ? GAME_SCRIPT_PATTERNS : []), ...(texWanted() ? tex.PATTERNS : [])];
// Texture Packs switched on / off while the game is open: start / stop answering image requests.
function refreshFetch() {
  if (!win || win.isDestroyed()) return;
  if (fetchPatterns().length) installBundlePatch(win);
  else { try { win.webContents.debugger.sendCommand('Fetch.disable').catch(() => {}); } catch { /* not attached */ } }
}
function installBundlePatch(w) {
  if (!bundlePatchWanted() && !texWanted()) return Promise.resolve();
  const dbg = attachDebugger(w);
  if (!dbg) return Promise.resolve();
  if (!dbg.__mmcFetch) {
    dbg.__mmcFetch = true;
    dbg.on('message', (_e, method, params) => { if (method === 'Fetch.requestPaused') onScriptPaused(dbg, params); });
  }
  return dbg.sendCommand('Fetch.enable', { patterns: fetchPatterns() })
    .catch((e) => logLine('hp-in-canvas unavailable: ' + e.message));
}

// Cloudflare's human check (Turnstile, challenges.cloudflare.com): log any
// request that fails or is refused, so a stuck "Checking you're human" box can
// be traced in diagnostics.log. Record only; requests are not changed. The 401
// on /pat/ is expected (Private Access Tokens aren't available here) and not logged.
let cfLogged = 0, cfWindow = 0;
function logChallengeRequest(d, what) {
  const now = Date.now();
  if (now - cfWindow > 60000) { cfWindow = now; cfLogged = 0; }
  if (++cfLogged > 20) return;
  let p = d.url;
  try { const u = new URL(d.url); p = u.hostname + u.pathname.split('/').slice(0, 6).join('/'); } catch { /* keep url */ }
  logLine(`human-check request ${what} ${d.method} ${p} type=${d.resourceType}`);
}
function watchChallengeRequests() {
  const filter = { urls: ['*://challenges.cloudflare.com/*'] };
  const ses = session.defaultSession;
  ses.webRequest.onCompleted(filter, (d) => {
    if (d.statusCode < 400 || (d.statusCode === 401 && /\/pat\//.test(d.url))) return;
    logChallengeRequest(d, `status=${d.statusCode}`);
  });
  ses.webRequest.onErrorOccurred(filter, (d) => logChallengeRequest(d, `error=${d.error}${adsOn() ? ' (ad blocker on)' : ''}`));
}

const adsOn = () => !!config.blockAds && !config.plainMode;
function applyAdBlocking() {
  const ses = session.defaultSession;
  if (blocker) {
    const on = blocker.isBlockingEnabled(ses);
    // With blocking off, a page that was loaded with it on still asks for its
    // cosmetic filters: answer with nothing instead of an error in the page.
    const quiet = ['@ghostery/adblocker/inject-cosmetic-filters', '@ghostery/adblocker/is-mutation-observer-enabled'];
    if (adsOn() && !on) { for (const c of quiet) ipcMain.removeHandler(c); blocker.enableBlockingInSession(ses); }
    if (!adsOn() && on) { blocker.disableBlockingInSession(ses); for (const c of quiet) { try { ipcMain.handle(c, () => (c.includes('mutation') ? false : undefined)); } catch (e) { /* already answered */ } } }
  } else if (adsOn() !== fallbackOn) {
    ses.webRequest.onBeforeRequest(adsOn() ? fallbackFilter : null);
    fallbackOn = adsOn();
  }
}

let win = null;
let usingAltCap = false;
let inMatch = true;
let matchKnown = false;   // the page has reported menu / match at least once
let lastFps = 0;

// Is the game window in the background? 'hidden' = minimized or hidden,
// 'unfocused' = shown but another app (or another window) has the focus.
// Dev tests run hidden windows: they keep the normal cap.
function bgState() {
  if (!win || win.isDestroyed() || HIDDEN_TEST) return '';
  if (win.isMinimized() || !win.isVisible()) return 'hidden';
  if (!win.isFocused()) return 'unfocused';
  return '';
}
// The cap the page runs at right now. Unfocused / Minimized Cap only ever
// lower it (with FPS unlock a background game window used to keep running at
// the full match cap, spinning a CPU core while you used other apps).
const activeCap = () => {
  const base = usingAltCap ? config.altCap : inMatch ? config.fpsCap : config.lobbyCap;
  const bg = bgState();
  const lim = bg === 'hidden' ? config.hiddenCap : bg === 'unfocused' ? config.bgCap : 0;
  return lim > 0 && (!(base > 0) || base > lim) ? lim : base;
};

// devicePixelRatio the game should see; 0 = leave it alone (full resolution).
const screenScale = () => (win && !win.isDestroyed() && screen.getDisplayMatching(win.getBounds()).scaleFactor)
  || screen.getPrimaryDisplay().scaleFactor || 1;
function renderScale() {
  if (config.renderPct >= 100) return 0;
  return (screenScale() * config.renderPct) / 100;
}
// The screen's refresh rate (Hz) the game window is on; the pacer never goes below it.
function refreshHz() {
  try {
    const d = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
    const hz = Number(process.env.MMC_TEST_REFRESH) || Math.round(d.displayFrequency || 0);
    return hz >= 30 && hz <= 1000 ? hz : 60;
  } catch { return 60; }
}
const capLabel = (v) => (v > 0 ? `${v} FPS` : 'Unlimited');

function updateTitle() {
  if (!win) return;
  const fps = config.showFps ? `  ·  ${lastFps} FPS` : '';
  win.setTitle(`MooMoo Client${currentSandbox() ? ' (Sandbox)' : ''}  ·  cap: ${capLabel(activeCap())}${bgState() ? ' (background)' : ''}${fps}`);
}

function sendCap() {
  lastSent = capKey();
  if (win && !win.isDestroyed()) win.webContents.send('mmc:cap', activeCap(), inMatch, usingAltCap, !!bgState());
  updateTitle();
}
const capKey = () => `${activeCap()} ${bgState()} ${inMatch} ${usingAltCap}`;
function pushCap() {
  sendCap();
  buildMenu();
}
// Focus / minimize changes: only the cap changes (no menu rebuild).
// lastSent is what the page was really told last, by any route. The events can
// come before the window's own state has changed (Windows, quick alt-tabs), so
// it is looked at again shortly after, and twice a second as a safety net:
// otherwise the game could stay at the background cap after coming back.
let lastSent = '', bgTimers = [];
function checkCap() {
  if (win && !win.isDestroyed() && capKey() !== lastSent) sendCap();
}
function onBgChange() {
  checkCap();
  bgTimers.forEach(clearTimeout);
  bgTimers = [30, 150].map((ms) => setTimeout(checkCap, ms));
}
setInterval(checkCap, 500);

function setSetting(key, value, { reload = false } = {}) {
  config[key] = value;
  saveConfig();
  if (key === 'fpsCap' || key === 'altCap' || key === 'lobbyCap' || key === 'bgCap' || key === 'hiddenCap') pushCap();
  else buildMenu();
  if (reload && win) win.webContents.reload();
}

// The app menu bar: the same live path as the in-game menu; a page reload only
// for what can't apply live.
function menuSet(key, value) {
  applySetting(key, value);
  buildMenu();
  if (reloadKeys().includes(key) && win && !win.isDestroyed()) win.webContents.reload();
}

function radio(label, key, value, opts) {
  return {
    label,
    type: 'radio',
    checked: config[key] === value,
    click: () => setSetting(key, value, opts),
  };
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const caps = [0, 1000, 500, 360, 240, 165, 144, 120, 60];
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    {
      label: 'Performance',
      submenu: [
        {
          label: 'Client Settings…',
          accelerator: 'CmdOrCtrl+,',
          click: () => { if (win) win.webContents.send('mmc:toggle-settings'); },
        },
        { type: 'separator' },
        {
          label: usingAltCap
            ? `Switch to main cap (${capLabel(config.fpsCap)})`
            : `Switch to F8 cap (${capLabel(config.altCap)})`,
          accelerator: 'F8',
          click: () => { usingAltCap = !usingAltCap; pushCap(); },
        },
        { type: 'separator' },
        { label: 'Match FPS cap', submenu: caps.map((c) => radio(capLabel(c), 'fpsCap', c)) },
        { label: 'Lobby FPS cap', submenu: caps.map((c) => radio(capLabel(c), 'lobbyCap', c)) },
        { label: 'F8 cap', submenu: caps.filter((c) => c > 0).map((c) => radio(capLabel(c), 'altCap', c)) },
        { type: 'separator' },
        {
          label: 'Render scaling',
          submenu: [100, 85, 75, 65, 50, 40].map((p) => ({
            label: p === 100 ? '100% (sharpest)' : `${p}%`, type: 'radio', checked: config.renderPct === p, click: () => menuSet('renderPct', p),
          })),
        },
        {
          label: 'Hide grid',
          type: 'checkbox',
          checked: config.hideGrid,
          click: (item) => menuSet('hideGrid', item.checked),
        },
        {
          label: 'Lighter UI',
          type: 'checkbox',
          checked: config.lightUI,
          click: (item) => menuSet('lightUI', item.checked),
        },
        {
          label: 'Block ads',
          type: 'checkbox',
          checked: config.blockAds,
          click: (item) => menuSet('blockAds', item.checked),
        },
        {
          label: 'Show FPS in title bar',
          type: 'checkbox',
          checked: config.showFps,
          click: (item) => { setSetting('showFps', item.checked); updateTitle(); },
        },
        { type: 'separator' },
        {
          label: 'Focus Mode',
          type: 'checkbox',
          checked: !!config.focusOn,
          accelerator: 'CmdOrCtrl+Shift+F',
          click: (item) => { applySetting('focusOn', item.checked); buildMenu(); },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { label: `Zoom: ${config.zoom}%`, enabled: false },
        { label: 'Actual Size (100%)', accelerator: 'CmdOrCtrl+0', click: () => setZoom(100) },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => stepZoom(1) },
        { label: 'Zoom In ', accelerator: 'CmdOrCtrl+Plus', visible: false, click: () => stepZoom(1) },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => stepZoom(-1) },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- Zoom (Client Settings -> DISPLAY, or Cmd/Ctrl + / - / 0) ----
// Like the browser's zoom: the game's menus, chat, store, leaderboard and the
// client's overlays get bigger or smaller. The game always shows the same
// part of the world whatever the window size, so zoom changes nothing in
// play. Saved, and applied before the page draws.
const ZOOM_STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];
const clampZoom = (v) => Math.max(25, Math.min(300, Math.round(Number(v) || 100)));
function applyZoom() {
  if (!win || win.isDestroyed()) return;
  const f = clampZoom(config.zoom) / 100;
  try { if (Math.abs(win.webContents.getZoomFactor() - f) > 0.001) win.webContents.setZoomFactor(f); } catch { /* not loaded yet */ }
}
function setZoom(v) {
  config.zoom = clampZoom(v);
  saveConfig();
  applyZoom();
  if (win && !win.isDestroyed()) win.webContents.send('mmc:cfg', 'zoom', config.zoom);
  buildMenu();
}
function stepZoom(dir) {
  const z = clampZoom(config.zoom);
  const next = dir > 0 ? ZOOM_STEPS.find((s) => s > z) : [...ZOOM_STEPS].reverse().find((s) => s < z);
  if (next) setZoom(next);
}

// ---- GPU: which graphics card and backend are really in use ----
let gpuSummary = null;   // { name, backend, renderer, ... }
function gpuBackendOf(renderer) {
  const m = /(Vulkan|Direct3D11|D3D11|Direct3D9|D3D9|Metal|OpenGL ES|OpenGL|SwiftShader)/i.exec(String(renderer || ''));
  if (!m) return '?';
  const b = m[1].toLowerCase();
  return b.includes('11') ? 'D3D11' : b.includes('9') ? 'D3D9' : b === 'vulkan' ? 'Vulkan' : b === 'metal' ? 'Metal' : b === 'swiftshader' ? 'Software' : 'OpenGL';
}
function readGpuInfo(why) {
  return app.getGPUInfo('complete').then((info) => {
    const aux = info.auxAttributes || {};
    const devs = info.gpuDevice || [];
    const active = devs.find((d) => d.active) || devs[0] || {};
    const renderer = String(aux.glRenderer || '');
    // "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)" -> the card's name
    // "ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Version 26.6)"; Vulkan: "ANGLE (NVIDIA, Vulkan 1.3.x (NVIDIA GeForce ... (0x...)), NVIDIA-...)"
    let name = '';
    const inner = /^ANGLE \((.*)\)\s*$/.exec(renderer);
    if (inner) {
      const parts = inner[1].split(/,\s*(?![^()]*\))/);
      name = String(parts[1] || parts[0] || '');
      const vk = /^Vulkan [\d.]+ \((.*)\)$/.exec(name);
      if (vk) name = vk[1];
      name = name.replace(/^ANGLE \w+ Renderer:\s*/i, '').replace(/\s*\(0x[0-9a-f]+\)/ig, '')
        .replace(/\s+(Direct3D\S*|D3D\S*)\s+vs_\S+\s+ps_\S+$/i, '').replace(/\s+OpenGL.*$/i, '').replace(/^(\w+) \1 /, '$1 ').trim();
    }
    if (!name) name = active.deviceString || renderer || '?';
    const st = app.getGPUFeatureStatus();
    gpuSummary = {
      name: name || '?', backend: gpuBackendOf(renderer), renderer, vendor: aux.glVendor || active.vendorString || '',
      devices: devs.map((d) => `${d.vendorString || d.vendorId}/${d.deviceString || d.deviceId}${d.active ? '*' : ''}`).join(','),
      webgl: st.webgl, compositing: st.gpu_compositing, raster: st.rasterization,
      highPerf: !PLAIN_AT_LAUNCH && EARLY.gpuHighPerf !== false, setting: GPU_BACKEND,
    };
    logLine(`gpu(${why}) name="${gpuSummary.name}" backend=${gpuSummary.backend} setting=${GPU_BACKEND} highPerf=${gpuSummary.highPerf ? 1 : 0}` +
      ` devices=${gpuSummary.devices} webgl=${st.webgl} compositing=${st.gpu_compositing} raster=${st.rasterization} video=${st.video_decode}` +
      ` renderer="${renderer.slice(0, 160)}"`);
    for (const w of [win, launcher]) if (w && !w.isDestroyed()) w.webContents.send('mmc:gpu', gpuSummary);
    return gpuSummary;
  }).catch((e) => logLine(`gpu info unavailable: ${e.message}`));
}

function isGameUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:' && process.env.MMC_URL) return true; // local test page
    return u.protocol === 'https:' && ALLOWED_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

function createWindow() {
  win = createGameWindow({
    show: !HIDDEN_TEST,   // dev tests run hidden
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#000000',
    title: 'MooMoo Client',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false, // the ad blocker's page script needs this; the page itself still has no Node access
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
      zoomFactor: clampZoom(config.zoom) / 100,
    },
  });

  // Keep the window on the game. Other links open in the normal browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!isGameUrl(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('page-title-updated', (e) => e.preventDefault());
  // Unfocused / Minimized Cap follow the window.
  lastSent = '';
  setWinTimer(wantWinTimer());
  for (const ev of ['focus', 'blur', 'minimize', 'restore', 'hide', 'show']) win.on(ev, onBgChange);

  // The game asks "are you sure you want to leave?" when the page closes.
  // Electron has no dialog for that and silently cancels the close, which is
  // why Cmd+Q and the close button did nothing. Always allow leaving.
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault());

  // If the page is too busy to answer, close anyway after a moment.
  win.on('close', () => {
    const w = win;
    setTimeout(() => { if (w && !w.isDestroyed()) w.destroy(); }, 1500);
  });
  win.webContents.on('did-finish-load', pushCap);
  win.webContents.on('did-navigate', applyZoom);
  win.webContents.on('dom-ready', applyZoom);
  win.webContents.once('did-finish-load', () => readGpuInfo('game'));
  win.on('closed', () => { win = null; if (replay) replay.gameGone(); matchKnown = false; presence.stop(); setWinTimer(false); });

  win.webContents.on('did-navigate', (_e, url) => { if (replay) replay.gameGone(); frameTrace.reset(); frameReset.reset(); logLine(`page ${url}`); updateTitle(); });
  const presenceSite = (_e, url) => { try { presence.set({ sandbox: isSandboxHost(new URL(url).hostname) }); } catch { /* ignore */ } };
  win.webContents.on('did-navigate', presenceSite);
  win.webContents.on('did-navigate-in-page', presenceSite);
  applyPresence();
  if (!config.plainMode && config.netMonitor !== false) watchNetwork(win);

  const first = process.env.MMC_URL || pendingUrl || GAME_URL;
  pendingUrl = null;
  const w = win;
  if (kc) kc.game();
  installBundlePatch(w).then(() => { if (!w.isDestroyed()) w.loadURL(first); });
  updateTitle();
}

// ---- Server message timing for the Network Readout and diagnostics ----
// Observed by the app through Chromium's debugger protocol, so the game's own
// WebSocket is never touched (the game checks for changes and reports them).
// It only counts incoming frames; it never sends or changes anything.
let netCount = 0, netLast = 0, netMaxGap = 0;
function watchNetwork(w) {
  const dbg = attachDebugger(w);
  if (!dbg) return;
  dbg.sendCommand('Network.enable', { maxTotalBufferSize: 1024, maxResourceBufferSize: 0 }).catch(() => {});
  if (dbg.__mmcMsg) return;
  dbg.__mmcMsg = true;
  dbg.on('message', (_e, method) => {
    if (method !== 'Network.webSocketFrameReceived') return;
    const now = Date.now();
    if (netLast) netMaxGap = Math.max(netMaxGap, now - netLast);
    netLast = now;
    netCount++;
  });
}
function netAttached() {
  try { return !!(win && !win.isDestroyed() && win.webContents.debugger.isAttached()); } catch { return false; }
}
function applyNetMonitor() {
  if (!win || win.isDestroyed()) return;
  const want = !config.plainMode && config.netMonitor !== false;
  if (want) watchNetwork(win);   // safe to repeat: attaches once, re-enables Network
  if (!want && netAttached()) {
    if (bundlePatchWanted()) win.webContents.debugger.sendCommand('Network.disable').catch(() => {});
    else { try { win.webContents.debugger.detach(); } catch { /* ignore */ } }
  }
}
setInterval(() => {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('mmc:net', { count: netCount, ago: netLast ? Date.now() - netLast : null, maxGap: netMaxGap });
  netCount = 0;
  netMaxGap = 0;
}, 250);

// ---- CPU / memory / power, once a second (twice while the Stats box is shown) ----
// From the app's own process list (app.getAppMetrics); nothing in the page.
// Per-process CPU is in "cores" (1.00 = one core fully busy).
let sys = null, sysCpuPrev = null, sysAt = 0;
const cpuPrev = new Map();   // pid -> cumulative CPU seconds
function sampleSys() {
  try {
    const cores = os.cpus().length || 1;
    let app_ = 0, page = 0, gpu = 0, browser = 0, memKB = 0;
    const pagePid = win && !win.isDestroyed() ? win.webContents.getOSProcessId() : -1;
    const now = Date.now(), dt = sysAt ? (now - sysAt) / 1000 : 0;
    sysAt = now;
    const seen = new Set();
    for (const m of app.getAppMetrics()) {
      // Busy time of this process since the last sample, in % of one core
      // (from its cumulative CPU time; percentCPUUsage as a fallback).
      let c = 0;
      const cum = m.cpu && m.cpu.cumulativeCPUUsage;
      if (typeof cum === 'number') {
        const prev = cpuPrev.get(m.pid);
        if (prev != null && dt > 0) c = Math.max(0, (cum - prev) / dt * 100);
        cpuPrev.set(m.pid, cum); seen.add(m.pid);
      } else c = (m.cpu && m.cpu.percentCPUUsage) || 0;
      app_ += c; memKB += (m.memory && m.memory.workingSetSize) || 0;
      if (m.pid === pagePid) page += c;
      if (m.type === 'GPU') gpu += c;
      if (m.type === 'Browser') browser += c;
    }
    for (const pid of cpuPrev.keys()) if (!seen.has(pid)) cpuPrev.delete(pid);
    const t = os.cpus().reduce((a, c) => { const x = c.times; a.idle += x.idle; a.all += x.user + x.nice + x.sys + x.idle + x.irq; return a; }, { idle: 0, all: 0 });
    let sysPct = null;
    if (sysCpuPrev && t.all > sysCpuPrev.all) sysPct = Math.round(100 * (1 - (t.idle - sysCpuPrev.idle) / (t.all - sysCpuPrev.all)));
    sysCpuPrev = t;
    let power = null;
    try { power = powerMonitor.isOnBatteryPower() ? 'battery' : 'plugged in'; } catch { /* unknown */ }
    sys = { cores, appCores: app_ / 100, appPct: Math.round(app_ / cores), pageCores: page / 100, gpuCores: gpu / 100, browserCores: browser / 100, sysPct,
      appMB: Math.round(memKB / 1024), freeMB: Math.round(os.freemem() / 1048576), totalMB: Math.round(os.totalmem() / 1048576), power,
      gpu: gpuSummary ? { name: gpuSummary.name, backend: gpuSummary.backend, highPerf: gpuSummary.highPerf } : null };
    if (config.statsBox && win && !win.isDestroyed()) win.webContents.send('mmc:sys', sys);
  } catch { /* never let this break the app */ }
}
const f2 = (v) => (v == null ? '-' : v.toFixed(2));
const sysLine = () => (sys ? ` appCores=${f2(sys.appCores)} pageCores=${f2(sys.pageCores)} gpuCores=${f2(sys.gpuCores)} browserCores=${f2(sys.browserCores)} sysCpu=${sys.sysPct ?? '-'}%` +
  ` appMB=${sys.appMB} freeMB=${sys.freeMB} power=${sys.power ? sys.power.replace(' ', '-') : '-'}` : '');
let sysTick = 0;
setInterval(() => { sysTick++; if (config.statsBox || sysTick % 2 === 0) sampleSys(); }, 500);

// Diagnostics: one line per second from the page, kept to the last ~2 MB.
const diagPath = () => path.join(app.getPath('userData'), 'diagnostics.log');
// Beta channel, in a match: records which browser step grows when frames get slower (frametrace.js).
const frameTrace = createFrameTrace({
  wanted: () => config.betaChannel === true && !config.plainMode && matchKnown && inMatch,
  target: () => (netAttached() ? { dbg: win.webContents.debugger, pid: win.webContents.getOSProcessId() } : null),
  log: logLine,
});
// Clears Chromium's stuck frame statistics when frames have got slower
// (framereset.js). The page is told first, so the game doesn't take it for
// the player leaving the window.
const frameReset = createFrameReset({
  wanted: () => !config.plainMode && matchKnown && inMatch,
  blink: async () => {
    const w = win;
    if (!w || w.isDestroyed() || !w.isFocused()) return false;
    const film = kc ? await kc.letGo() : null;   // a filmed page can't be hidden
    try { return await blinkGame(w); } finally { if (film) film(); }
  },
  log: logLine,
});
async function blinkGame(w) {
  if (w.isDestroyed()) return false;
  const ready = new Promise((ok) => {
    const on = (e) => { if (w.isDestroyed() || e.sender !== w.webContents) return; stop(true); };
    const timer = setTimeout(() => stop(false), 1000);
    const stop = (v) => { clearTimeout(timer); ipcMain.removeListener('mmc:blink-ready', on); ok(v); };
    ipcMain.on('mmc:blink-ready', on);
  });
  w.webContents.send('mmc:blink');
  return (await ready) && !w.isDestroyed() && w.isFocused() && w.blinkPage();
}
ipcMain.on('mmc:diag', (e, line) => {
  if (win && !win.isDestroyed() && e.sender === win.webContents) { frameTrace.line(String(line)); frameReset.line(String(line)); }
  try {
    const p = diagPath();
    try { if (fs.statSync(p).size > 2 * 1024 * 1024) fs.renameSync(p, p + '.old'); } catch { /* new file */ }
    fs.appendFileSync(p, `${new Date().toISOString()} ${String(line).slice(0, 900)} ads=${adsBlocked}${sysLine()}\n`);
  } catch { /* never let logging break the app */ }
});

// Which groups of changes are active (Plain Mode turns them all off).
function groups() {
  const plain = !!config.plainMode;
  return {
    plain,
    pageTweaks: !plain,
    rafOverride: !plain,
    dprOverride: !plain && renderScale() > 0,
    visuals: !plain && config.visualsOn !== false,
    adblock: !plain && !!config.blockAds,
    cdp: !plain && config.netMonitor !== false && netAttached(),
    frameUnlock: FRAME_UNLOCK,
  };
}
const groupsLine = () => Object.entries(groups()).map(([k, v]) => `${k}=${v ? 1 : 0}`).join(' ');

// The page forgets the GPU limit it measured for No Limit whenever this
// changes: render %, graphics backend or GPU choice. It is kept across updates.
const pacerTag = () => `${config.renderPct}|${GPU_BACKEND}|${!PLAIN_AT_LAUNCH && EARLY.gpuHighPerf !== false ? 1 : 0}`;
ipcMain.on('mmc:config', (e) => {
  const g = groups();
  e.returnValue = { ...config, renderScale: g.dprOverride ? renderScale() : 0, screenScale: screenScale(), activeCap: activeCap(), bgLimited: !!bgState(), groups: g, refreshHz: refreshHz(),
    autoMax: IS_WIN10 ? 500 : 2000, pacerTag: pacerTag(), inMatch, altInUse: usingAltCap };
});
// window.prompt() for the game page (private lobby password etc.), see src/prompt/main.js.
promptDialog.setup({ accent: () => (config.themeOn !== false ? config.themeAccent : '') });
ipcMain.on('mmc:restart', () => { app.relaunch(); (kc ? kc.finish() : Promise.resolve()).finally(() => app.exit(0)); });
ipcMain.on('mmc:gpu-info', (e) => { e.returnValue = gpuSummary ? { ...gpuSummary, platform: process.platform } : { platform: process.platform }; });
// Escape menu: QUIT MATCH reloads the page to the game's main menu (the app
// stays open); QUIT CLIENT closes the app. Both are confirmed in the page first.
ipcMain.on('mmc:quit-match', () => {
  if (!win || win.isDestroyed()) return;
  logLine('quit-match');
  win.webContents.reload();
});
// Escape menu: switch between the normal game and the sandbox (main menu of the other site).
ipcMain.on('mmc:switch-site', () => {
  if (!win || win.isDestroyed()) return;
  const to = currentSandbox() ? GAME_URL : SANDBOX_URL;
  logLine(`switch-site ${to}`);
  win.loadURL(to);
});
ipcMain.on('mmc:quit-app', () => { logLine('quit-app'); app.quit(); });

// ---- Texture Packs (texmain.js) ----
let texQuiet = false;   // the pack manager's own setting changes (it updates the page itself)
let tex = null;
function setupTextures() {   // after loadConfig()
  try {
    tex = require('./texmain')({ ipcMain, dialog, shell, app, cfg: () => config, log: logLine, fetch: (u, o) => session.defaultSession.fetch(u, o),
      set: (k, v) => { texQuiet = true; try { applySetting(k, v); } finally { texQuiet = false; } refreshFetch(); },
      gameWin: () => win, launcherWin: () => launcher, refetch: () => refreshFetch() });
  } catch (e) { logLine('texture-packs unavailable: ' + e.message); }
}

// ---- Killclipper (killclipper/main.js) ----
let kc = null;
function setupKillclipper() {   // after loadConfig()
  try {
    kc = killclipper.setup({ dialog, ipcMain, BrowserWindow, session, protocol, shell, clipboard, shareUrl: SHARE_URL, app, cfg: () => config, log: logLine,
      set: (k, v) => applySetting(k, v), gameWin: () => win, launcherWin: () => launcher, refreshHz, screenScale,
      gpuName: () => (gpuSummary ? gpuSummary.name + ' ' + gpuSummary.vendor : ''), sandbox: currentSandbox, replay: () => replay,
      openLibrary: () => { const open = launcher && !launcher.isDestroyed(); libraryFirst = open ? '' : 'clips'; createLauncher(); if (open) launcher.webContents.send('mmc:kc-show'); } });
  } catch (e) { logLine('killclipper unavailable: ' + e.message); }
}
let libraryFirst = '';   // the launcher opens on this page (Clips / Replays)

// ---- Match Replay (replay/main.js) ----
let replay = null;
function setupReplay() {   // after setupTextures()
  try {
    replay = require('./replay/main')({ set: applySetting, ipcMain, BrowserWindow, shell, app, cfg: () => config, log: logLine, gameWin: () => win, launcherWin: () => launcher, sandbox: currentSandbox,
      textures: () => {   // your texture pack, the game's own pictures (the copy the client keeps), and the built-in pack as a last resort
        const st = tex && tex.store, all = (m) => Object.fromEntries([...m].map(([k, b]) => [k, require('./texpacks').dataUrl(b)]));
        return st ? { pack: config.texturePacks && st.exists(config.texturePack) ? all(st.read(config.texturePack)) : {}, game: all(st.readDefaults()), builtin: all(st.read('MooMoo Client')) } : null;
      },
      openLibrary: () => { const open = launcher && !launcher.isDestroyed(); libraryFirst = open ? '' : 'replays'; createLauncher(); if (open) launcher.webContents.send('mmc:rp-show'); } });
  } catch (e) { logLine('replay unavailable: ' + e.message); }
}

// ---- In-game settings panel ----
const PANEL_KEYS = {
  fpsCap: { type: 'number', min: 0, max: 2000 },
  gpuBudget: { type: 'number', min: 50, max: 95, int: true },
  lobbyCap: { type: 'number', min: 0, max: 2000 },
  altCap: { type: 'number', min: 1, max: 2000 },
  bgCap: { type: 'number', min: 0, max: 2000 },
  hiddenCap: { type: 'number', min: 0, max: 2000 },
  cpuSaver: { type: 'boolean' },
  renderPct: { type: 'number', min: 25, max: 100 },
  hideGrid: { type: 'boolean' },
  lightUI: { type: 'boolean' },
  showFps: { type: 'boolean' },
  blockAds: { type: 'boolean' },
  discordPresence: { type: 'boolean' },
  showOnlineCount: { type: 'boolean' },
  netHud: { type: 'boolean' },
  hpMode: { type: 'string', values: ['none', 'numbers', 'percent'] },
  hpInCanvas: { type: 'boolean' },
  fxInCanvas: { type: 'boolean' },
  smoothNet: { type: 'boolean' },
  reloadDots: { type: 'boolean' },
  autoUpdate: { type: 'boolean' },
  betaChannel: { type: 'boolean' },
  showLauncher: { type: 'boolean' },
  pickServer: { type: 'string', pattern: /^(|[\w-]{1,40}:([\w.-]{1,40})?)$/ },   // = servers.PICK_RE
  customMenu: { type: 'boolean' },
  damageNumbers: { type: 'boolean' },
  dmgSize: { type: 'number', min: 50, max: 200, int: true },
  dmgDuration: { type: 'number', min: 0.3, max: 2 },
  dmgRise: { type: 'number', min: 0, max: 3 },
  dmgColorMode: { type: 'string', values: ['fixed', 'size'] },
  dmgColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  dmgHealColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  dmgHeals: { type: 'boolean' },
  dmgStack: { type: 'boolean' },
  dmgTaken: { type: 'boolean' },
  dmgTakenColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  dmgOutline: { type: 'boolean' },
  dmgBold: { type: 'boolean' },
  reloadStyle: { type: 'string', values: ['dots', 'bars', 'clock'] },
  reloadWho: { type: 'string', values: ['self', 'enemies', 'all'] },
  reloadPos: { type: 'string', values: ['above', 'below'] },
  reloadPrimary: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  reloadSecondary: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  reloadHideReady: { type: 'boolean' },
  reloadOnlyHeld: { type: 'boolean' },
  reloadSize: { type: 'number', min: 50, max: 250, int: true },
  dmgEffect: { type: 'string', values: ['float', 'pop', 'bounce', 'fall', 'shake', 'slam', 'spin', 'zoom', 'wave', 'still'] },
  dmgFade: { type: 'boolean' },
  dmgSpread: { type: 'number', min: 0, max: 80, int: true },
  dmgPrefix: { type: 'string', values: ['none', 'sign'] },
  dmgCrit: { type: 'number', min: 0, max: 500, int: true },
  dmgCritSize: { type: 'number', min: 100, max: 300, int: true },
  dmgCritColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  dmgCritMark: { type: 'boolean' },
  mapZoom: { type: 'string', values: ['1', '2', '4', '8'] },
  mapBuildLook: { type: 'string', values: ['pics', 'squares'] },
  mapIconSize: { type: 'number', min: 3, max: 30, int: true },
  mapBuildTribe: { type: 'boolean' },
  mapBuildEnemy: { type: 'boolean' },
  mapViewBox: { type: 'boolean' },
  mapGridLabels: { type: 'boolean' },
  mapLegend: { type: 'boolean' },
  mapOpacity: { type: 'number', min: 0, max: 90, int: true },
  miniBuild: { type: 'boolean' },
  aimColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  aimLength: { type: 'number', min: 4, max: 400, int: true },
  aimWidth: { type: 'number', min: 1, max: 10, int: true },
  aimOpacity: { type: 'number', min: 5, max: 100, int: true },
  aimToMouse: { type: 'boolean' },
  aimDot: { type: 'boolean' },
  autohitOnColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  autohitOffColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  autohitSize: { type: 'number', min: 10, max: 40, int: true },
  autohitHideOff: { type: 'boolean' },
  ownWidth: { type: 'number', min: 30, max: 400, int: true },
  ownStyle: { type: 'string', values: ['ring', 'dot', 'both'] },
  ownDotSize: { type: 'number', min: 3, max: 30, int: true },
  ownOutline: { type: 'boolean' },
  hbPlace: { type: 'boolean' },
  hbOkColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbNoColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbWidth: { type: 'number', min: 30, max: 400, int: true },
  hbarColors: { type: 'boolean' },
  hbarSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbarTeamColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbarEnemyColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbarAnimalColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbarLow: { type: 'boolean' },
  hbarLowPct: { type: 'number', min: 5, max: 90, int: true },
  hbarLowColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  keystrokes: { type: 'boolean' },
  ksKeys: { type: 'boolean' },
  ksMods: { type: 'boolean' },
  ksMouse: { type: 'boolean' },
  ksStats: { type: 'boolean' },
  ksScroll: { type: 'boolean' },
  ksDial: { type: 'boolean' },
  ksHistory: { type: 'boolean' },
  hpLabelOffset: { type: 'number', min: 0, max: 40 },
  hpScanEvery: { type: 'number', min: 1, max: 10, int: true },
  riverReflections: { type: 'boolean' },
  reflectionStrength: { type: 'number', min: 0, max: 1 },
  reflectionSpeed: { type: 'number', min: 0, max: 3 },
  vignette: { type: 'number', min: 0, max: 1 },
  motionBlur: { type: 'boolean' },
  motionBlurAmount: { type: 'number', min: 1, max: 30, int: true },
  motionBlurQuality: { type: 'string', values: ['low', 'balanced', 'high'] },
  motionBlurMax: { type: 'number', min: 10, max: 80, int: true },
  motionBlurSelf: { type: 'boolean' },
  motionBlurOthers: { type: 'boolean' },
  motionBlurSwing: { type: 'boolean' },
  motionBlurObjects: { type: 'boolean' },
  motionBlurShots: { type: 'boolean' },
  motionBlurScenery: { type: 'boolean' },
  aimLine: { type: 'boolean' },
  keepShots: { type: 'boolean' },
  autohitLabel: { type: 'boolean' },
  hatNames: { type: 'boolean' },
  titleRename: { type: 'boolean' },
  plainMode: { type: 'boolean' },
  texturePacks: { type: 'boolean' },
  texturePack: { type: 'string', pattern: /^$|^[A-Za-z0-9][A-Za-z0-9 _.()'&+-]{0,39}$/ },
  fpsUnlock: { type: 'boolean' },
  visualsOn: { type: 'boolean' },
  netMonitor: { type: 'boolean' },
  statsBox: { type: 'boolean' },
  statsFrame: { type: 'boolean' },
  statsInput: { type: 'boolean' },
  statsNet: { type: 'boolean' },
  statsCpu: { type: 'boolean' },
  statsMem: { type: 'boolean' },
  statsPower: { type: 'boolean' },
  statsGpu: { type: 'boolean' },
  gpuHighPerf: { type: 'boolean' },
  hideLeaderboard: { type: 'boolean' },
  hoverInfo: { type: 'boolean' },
  hudSnap: { type: 'boolean' },
  zoom: { type: 'number', min: 25, max: 300, int: true },
  zoomKeys: { type: 'boolean' },
  zoomInKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  zoomOutKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  keybinds: { type: 'object' },
  hudLayout: { type: 'object' },
  startRes: { type: 'boolean' },
  shopMods: { type: 'boolean' },
  menuKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  shopClear: { type: 'boolean' },
  shopHide: { type: 'boolean' },
  shopScrollAnywhere: { type: 'boolean' },
  shopNoNames: { type: 'boolean' },
  shopPages: { type: 'boolean' },
  shopNoCut: { type: 'boolean' },
  shopRows: { type: 'string', values: ['0', '1', '2', '3', '4', '5', '6', '7', '8'] },
  shopClickThrough: { type: 'boolean' },
  shopAimLock: { type: 'boolean' },
  shopMiddleUnequip: { type: 'boolean' },
  shopRightThrough: { type: 'boolean' },
  shopEmptyOff: { type: 'string', values: ['acc', 'both', 'none'] },
  quickHats: { type: 'boolean' },
  quickHatKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  quickHatList: { type: 'string', pattern: /^$|^[ha]\d{1,2}(,[ha]\d{1,2}){0,7}$/ },
  quickHatSize: { type: 'number', min: 28, max: 80, int: true },
  quickHatOpacity: { type: 'number', min: 20, max: 100, int: true },
  quickEmpty: { type: 'string', values: ['acc', 'both', 'none'] },
  shopScrollLines: { type: 'number', min: 1, max: 10, int: true },
  shopZoom: { type: 'number', min: 50, max: 200, int: true },
  themeOn: { type: 'boolean' },
  themePanel: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  themeOpacity: { type: 'number', min: 0, max: 100, int: true },
  themeText: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  themeAccent: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  themeRadius: { type: 'number', min: 0, max: 16, int: true },
  look: { type: 'string', pattern: /^[a-z0-9-]{0,24}$/ },
  lookBackup: { type: 'object' },
  focusOn: { type: 'boolean' },
  focusNameMode: { type: 'string', values: ['hide', 'anon', 'show'] },
  focusChatBubbles: { type: 'boolean' },
  focusNotices: { type: 'boolean' },
  focusKeepOwn: { type: 'boolean' },
  focusAnimalNames: { type: 'boolean' },
  focusClans: { type: 'boolean' },
  focusSettings: { type: 'boolean' },
  focusChat: { type: 'boolean' },
  focusFriends: { type: 'boolean' },
  focusAutoGather: { type: 'boolean' },
  focusShop: { type: 'boolean' },
  focusShopHide: { type: 'boolean' },
  focusLeaderboard: { type: 'boolean' },
  focusLeaderNames: { type: 'boolean' },
  focusKills: { type: 'boolean' },
  focusResources: { type: 'boolean' },
  focusMinimap: { type: 'boolean' },
  focusAge: { type: 'boolean' },
  focusItems: { type: 'boolean' },
  focusNetStats: { type: 'boolean' },
  focusClientHud: { type: 'boolean' },
  structAnim: { type: 'boolean' },
  spinMills: { type: 'boolean' }, spinSpikes: { type: 'boolean' }, spinTurrets: { type: 'boolean' }, spinOther: { type: 'boolean' },
  spinMillsSpeed: { type: 'number', min: 0, max: 5 }, spinSpikesSpeed: { type: 'number', min: 0, max: 5 },
  spinTurretsSpeed: { type: 'number', min: 0, max: 5 }, spinOtherSpeed: { type: 'number', min: 0, max: 5 },
  weaponXp: { type: 'boolean' },
  wxpMode: { type: 'string', values: ['bar', 'text', 'both'] },
  wxpNum: { type: 'string', values: ['progress', 'left'] },
  wxpColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  buildCounts: { type: 'boolean' },
  bcFormat: { type: 'string', values: ['placed', 'max'] },
  bcLayout: { type: 'string', values: ['vertical', 'horizontal', 'hotbar'] },
  bcHide: { type: 'string', pattern: /^[a-z,]{0,200}$/ },
  ownRings: { type: 'boolean' },
  ownFilter: { type: 'string', values: ['self', 'tribe', 'enemy', 'all'] },
  ownSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  ownTribeColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  ownEnemyColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  ownOpacity: { type: 'number', min: 5, max: 100, int: true },
  hitboxes: { type: 'boolean' },
  hbSelf: { type: 'boolean' }, hbTribe: { type: 'boolean' }, hbEnemy: { type: 'boolean' },
  hbBuild: { type: 'boolean' }, hbHeld: { type: 'boolean' }, hbRes: { type: 'boolean' }, hbAi: { type: 'boolean' },
  hbSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbTribeColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbEnemyColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbBuildColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbResColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbAiColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbPlayerOpacity: { type: 'number', min: 5, max: 100, int: true },
  hbBuildOpacity: { type: 'number', min: 5, max: 100, int: true },
  hbResOpacity: { type: 'number', min: 5, max: 100, int: true },
  turretHatBar: { type: 'boolean' },
  turretDots: { type: 'boolean' },
  turretColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  turretHatStyle: { type: 'string', values: ['bar', 'dot'] },
  hurtFlash: { type: 'boolean' },
  hurtStyle: { type: 'string', values: ['edges', 'full'] },
  hurtColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hurtStrength: { type: 'number', min: 5, max: 100, int: true },
  hurtSize: { type: 'number', min: 5, max: 50, int: true },
  hurtDuration: { type: 'number', min: 0.1, max: 2 },
  hurtScale: { type: 'boolean' },
  hurtMin: { type: 'number', min: 0, max: 100, int: true },
  hurtLow: { type: 'boolean' },
  hurtLowPct: { type: 'number', min: 10, max: 60, int: true },
  fxKill: { type: 'boolean' },
  fxKillStyle: { type: 'string', values: ['burst', 'shockwave', 'lightning', 'confetti', 'stars'] },
  fxKillColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  fxKillSize: { type: 'number', min: 50, max: 200, int: true },
  fxKillAnimals: { type: 'boolean' },
  fxSwing: { type: 'boolean' },
  fxSwingWho: { type: 'string', values: ['self', 'all'] },
  fxSwingMode: { type: 'string', values: ['one', 'tier'] },
  fxSwingColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  fxSwingOpacity: { type: 'number', min: 10, max: 100, int: true },
  fxBreak: { type: 'boolean' },
  fxBreakAmount: { type: 'number', min: 50, max: 200, int: true },
  fxBreakAuto: { type: 'boolean' },
  fxBreakColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  fxPlace: { type: 'boolean' },
  fxPlaceStyle: { type: 'string', values: ['ring', 'dust', 'sparks'] },
  fxPlaceWho: { type: 'string', values: ['self', 'all'] },
  fxPlaceColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  mapDetail: { type: 'boolean' },
  mapBosses: { type: 'boolean' },
  mapGold: { type: 'boolean' },
  mapTrees: { type: 'boolean' },
  mapRocks: { type: 'boolean' },
  mapBushes: { type: 'boolean' },
  mapCacti: { type: 'boolean' },
  mapExpand: { type: 'boolean' },
  mapKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  mapKeyMode: { type: 'string', values: ['hold', 'toggle'] },
  mapSize: { type: 'number', min: 30, max: 95, int: true },
  mapBuild: { type: 'boolean' },
  mapBuildHide: { type: 'string', pattern: /^[a-z,]{0,200}$/ },
  cursorOn: { type: 'boolean' },
  cursorStyle: { type: 'string', values: ['crosshair', 'cross', 'dot', 'ring', 'ringdot', 'arrow', 'image'] },
  cursorColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  cursorSize: { type: 'number', min: 8, max: 64, int: true },
  cursorOutline: { type: 'boolean' },
  cursorMenus: { type: 'boolean' },
  cursorImage: { type: 'string', pattern: /^(data:image\/png;base64,[A-Za-z0-9+/]{1,60000}={0,2})?$/ },
  cursorHotspot: { type: 'string', values: ['center', 'tip'] },
  hitRange: { type: 'boolean' },
  hrSelf: { type: 'boolean' }, hrEnemy: { type: 'boolean' }, hrRanged: { type: 'boolean' }, hrMark: { type: 'boolean' }, hrSelfArc: { type: 'boolean' },
  hrMode: { type: 'string', values: ['both', 'players', 'objects'] },
  hrSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hrEnemyColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hrOpacity: { type: 'number', min: 5, max: 100, int: true },
  chatColors: { type: 'boolean' },
  chatSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  chatTribeColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  chatOtherColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  nameColors: { type: 'boolean' },
  nameSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  nameTeamColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  nameEnemyColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  nameAlphaOn: { type: 'boolean' },
  nameAlphaSelf: { type: 'number', min: 0, max: 100, int: true },
  nameAlphaTeam: { type: 'number', min: 0, max: 100, int: true },
  nameAlphaEnemy: { type: 'number', min: 0, max: 100, int: true },
  nameAlphaAnimal: { type: 'number', min: 0, max: 100, int: true },
  lightOn: { type: 'boolean' },
  lightTime: { type: 'string', values: ['cycle', 'real', 'day', 'sunset', 'night', 'sunrise'] },
  lightCycle: { type: 'number', min: 2, max: 60, int: true },
  lightDay: { type: 'number', min: 0, max: 100, int: true },
  lightDark: { type: 'number', min: 10, max: 100, int: true },
  lightSunset: { type: 'boolean' },
  lightSunsetPower: { type: 'number', min: 10, max: 100, int: true },
  glowOn: { type: 'boolean' },
  glowPower: { type: 'number', min: 10, max: 100, int: true },
  glowSize: { type: 'number', min: 30, max: 300, int: true },
  glowNight: { type: 'boolean' },
  glowSelf: { type: 'boolean' }, glowTeam: { type: 'boolean' }, glowEnemy: { type: 'boolean' },
  glowSelfColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  glowTeamColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  glowEnemyColor: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  weatherOn: { type: 'boolean' },
  weatherType: { type: 'string', values: ['auto', 'rain', 'storm', 'snow', 'fog', 'sand'] },
  weatherAmount: { type: 'number', min: 10, max: 100, int: true },
  weatherFlash: { type: 'boolean' },
  mapColors: { type: 'boolean' },
  mapGrass: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  mapSnow: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  mapDesert: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  mapBank: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  mapRiver: { type: 'string', pattern: /^#[0-9a-fA-F]{6}$/ },
  hbarOn: { type: 'boolean' },
  hbarLength: { type: 'number', min: 50, max: 300, int: true },
  hbarThick: { type: 'number', min: 50, max: 400, int: true },
  hbarVertical: { type: 'boolean' },
  hbarSide: { type: 'string', values: ['right', 'left'] },
  hbarWho: { type: 'string', values: ['all', 'players', 'self'] },
  killclipper: { type: 'boolean' },
  kcMode: { type: 'string', values: ['buffer', 'live'] },
  kcClips: { type: 'string', values: ['kill', 'both', 'manual'] },
  kcKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  kcLength: { type: 'number', min: 5, max: 120, int: true },
  kcAfter: { type: 'number', min: 0, max: 15, int: true },
  kcRes: { type: 'string', values: ['native', '2160', '1440', '1080', '720', '480'] },
  kcFps: { type: 'number', min: 0, max: 240, int: true },
  kcMbps: { type: 'number', min: 0, max: 80, int: true },
  kcCodec: { type: 'string', values: ['auto', 'hevc', 'h264'] },
  kcDiskGB: { type: 'number', min: 0.5, max: 200 },
  kcToast: { type: 'boolean' },
  kcMods: { type: 'boolean' },
  replayOn: { type: 'boolean' },
  replayMarkKey: { type: 'string', pattern: /^[A-Za-z0-9]{1,24}$/ },
  replayDiskMB: { type: 'number', min: 50, max: 20000, int: true },
  replayAuto: { type: 'boolean' },
  replayAutoWho: { type: 'string', values: ['all', 'me', 'follow'] },
  replayAutoHide: { type: 'string', pattern: /^[a-z,]{0,120}$/ },
  reelOn: { type: 'boolean' },
};
// HUD editor positions: only known shapes of plain numbers are kept.
function cleanLayout(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  let n = 0;
  for (const [id, p] of Object.entries(v)) {
    if (n >= 40 || !/^[a-z][a-z0-9-]{0,30}$/.test(id) || !p || typeof p !== 'object') continue;
    const x = Number(p.x), y = Number(p.y), sc = p.s == null ? 1 : Number(p.s);
    if (![x, y, sc].every(Number.isFinite)) continue;
    out[id] = { x: Math.max(0, Math.min(1, +x.toFixed(4))), y: Math.max(0, Math.min(1, +y.toFixed(4))), s: Math.max(0.4, Math.min(3, +sc.toFixed(3))) };
    n++;
  }
  return out;
}
// Toggle keybinds: only on / off settings (or module cards) and real key codes, one switch per key.
function cleanKeybinds(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {}, used = new Set();
  for (const [id, code] of Object.entries(v)) {
    if (Object.keys(out).length >= 150) break;
    if (typeof code !== 'string' || !/^[A-Za-z0-9]{1,24}$/.test(code) || code === 'Escape' || used.has(code)) continue;
    const okId = /^card\.[a-z0-9-]{1,30}$/.test(id) || (PANEL_KEYS[id] && PANEL_KEYS[id].type === 'boolean' && typeof DEFAULTS[id] === 'boolean');
    if (!okId) continue;
    out[id] = code;
    used.add(code);
  }
  return out;
}
ipcMain.on('mmc:settings', (e) => { e.returnValue = { ...config }; });
// Your own look, kept while a theme is on: only the settings a theme may change, each checked.
function cleanLook(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const k of looks.LOOK_KEYS) {
    const spec = PANEL_KEYS[k], x = v[k];
    if (typeof x !== spec.type || (spec.values && !spec.values.includes(x)) || (spec.pattern && !spec.pattern.test(x))) continue;
    if (spec.type === 'number' && !(x >= spec.min && x <= spec.max)) continue;
    out[k] = x;
  }
  return out;
}
// One setting from the menu (or a profile / preset): checked, saved, handed to the page.
function applySetting(key, value, save = true) {
  const spec = PANEL_KEYS[key];
  if (!spec || typeof value !== spec.type) return false;
  if (spec.values && !spec.values.includes(value)) return false;
  if (spec.pattern && !spec.pattern.test(value)) return false;
  if (key === 'hudLayout') { value = cleanLayout(value); if (!value) return false; }
  if (key === 'lookBackup') { value = cleanLook(value); if (!value) return false; }
  if (key === 'keybinds') { value = cleanKeybinds(value); if (!value) return false; }
  if (key === 'zoom') { if (!Number.isFinite(value)) return false; setZoom(value); return true; }
  if (spec.type === 'number') {
    if (!Number.isFinite(value)) return false;
    value = Math.max(spec.min, Math.min(spec.max, value));
    if (spec.int || key === 'renderPct' || key.endsWith('Cap')) value = Math.round(value);
  }
  config[key] = value;
  if (save) saveConfig();
  if (win && !win.isDestroyed()) win.webContents.send('mmc:cfg', key, value);
  if (launcher && !launcher.isDestroyed()) launcher.webContents.send('mmc:cfg', key, value);
  if (key === 'blockAds' || key === 'plainMode') applyAdBlocking();
  if (key === 'netMonitor' || key === 'plainMode') applyNetMonitor();
  if (key === 'showFps') updateTitle();
  if (key === 'discordPresence') applyPresence();
  if (key === 'showOnlineCount') applyOnline();
  if (key === 'cpuSaver' || key === 'plainMode') setWinTimer(wantWinTimer());
  if (kc && key === 'reelOn') kc.changed(key);
  if (kc && (key === 'killclipper' || key === 'plainMode' || key === 'fpsCap' || key.startsWith('kc'))) kc.changed(key);
  if (replay && (key === 'replayOn' || key === 'plainMode' || key === 'replayDiskMB' || key.startsWith('replayAuto') || key === 'killclipper' || key === 'kcMods')) replay.changed(key);
  if ((key === 'texturePacks' || key === 'texturePack') && tex && !texQuiet) { tex.settingChanged(); refreshFetch(); }
  return true;
}

// ---- Profiles + presets ----
// App-wide switches stay out of profiles (updates, launcher, Plain Mode,
// GPU, the always-on canvas hooks, the menu key).
const NOT_IN_PROFILE = new Set(['autoUpdate', 'betaChannel', 'showLauncher', 'pickServer', 'plainMode', 'gpuHighPerf', 'hpInCanvas', 'fxInCanvas', 'titleRename', 'menuKey', 'keybinds', 'discordPresence', 'showOnlineCount', 'texturePacks', 'texturePack',
  'killclipper', 'kcMode', 'kcClips', 'kcKey', 'kcLength', 'kcAfter', 'kcRes', 'kcFps', 'kcMbps', 'kcCodec', 'kcDiskGB', 'kcToast', 'kcMods', 'replayOn', 'replayMarkKey', 'replayDiskMB', 'replayAuto', 'replayAutoWho', 'replayAutoHide',
  'reelOn']);
const PROFILE_KEYS = () => Object.keys(PANEL_KEYS).filter((k) => !NOT_IN_PROFILE.has(k));
// Everything else applies live. FPS Unlock is an engine switch (app restart). Render
// Scaling and the grid are live once the game script has the hooks for them.
const RESTART_KEYS = ['fpsUnlock'];
const RELOAD_KEYS = ['visualsOn'];
const reloadKeys = () => [...RELOAD_KEYS, ...(lastApplied && lastApplied.native ? [] : ['renderPct']), ...(lastApplied && lastApplied.grid ? [] : ['hideGrid'])];
const PRESETS = {
  Default: { label: 'Client Defaults', desc: 'Every setting back to how the client starts.', values: () => Object.fromEntries(PROFILE_KEYS().map((k) => [k, DEFAULTS[k]])) },
  PvP: { label: 'PvP', desc: 'Exact HP numbers, reload dots, damage numbers, aim line, keystrokes, the fast shop tweaks and smoothing.',
    values: () => ({ hpMode: 'numbers', reloadDots: true, damageNumbers: true, aimLine: true, autohitLabel: true, keystrokes: true, netHud: true,
      shopMods: true, shopClickThrough: true, shopMiddleUnequip: true, shopRightThrough: true, shopNoCut: true, shopPages: true, shopRows: '0', shopScrollLines: 4, smoothNet: true }) },
  Performance: { label: 'Performance', desc: 'Lighter menus, no reflections or vignette, fewer overlays, ads blocked.',
    values: () => ({ lightUI: true, blockAds: true, riverReflections: false, vignette: 0, motionBlur: false, lightOn: false, glowOn: false, weatherOn: false, keystrokes: false, statsBox: false, hatNames: false, customMenu: false }) },
  Clean: { label: 'Clean', desc: 'Only the game and HP %: no stats, ping, keystrokes, aim line or labels.',
    values: () => ({ hpMode: 'percent', statsBox: false, netHud: false, keystrokes: false, aimLine: false, autohitLabel: false, reloadDots: false, damageNumbers: false, hideLeaderboard: false }) },
  Visual: { label: 'Visual', desc: 'Reflections, vignette, the custom main menu and hat names on.',
    values: () => ({ visualsOn: true, riverReflections: true, reflectionStrength: 0.6, vignette: 0.6, customMenu: true, hatNames: true, lightUI: false }) },
};
const PROFILE_NAME = /^[^\u0000-\u001f<>]{1,24}$/;
const cleanName = (n) => (typeof n === 'string' && !/^(__proto__|constructor|prototype)$/.test(n.trim()) ? n.trim() : '');
function snapshot() { const o = {}; for (const k of PROFILE_KEYS()) if (config[k] !== undefined) o[k] = config[k]; return o; }
// Apply a set of values; returns what will only apply after a reload / restart.
function applyValues(values) {
  const changed = [];
  for (const [k, v] of Object.entries(values || {})) {
    if (!PROFILE_KEYS().includes(k)) continue;
    if (JSON.stringify(config[k]) === JSON.stringify(v)) continue;
    if (applySetting(k, v, false)) changed.push(k);
  }
  saveConfig();
  pushCap();
  return { changed, needs: changed.some((k) => RESTART_KEYS.includes(k)) ? 'restart' : changed.some((k) => reloadKeys().includes(k)) ? 'reload' : null };
}
// One-click themes: 'look' from a menu is the whole theme, '' is your own look back.
function setLook(id) {
  const vals = looks.change(id, config, DEFAULTS);
  if (!vals) return;
  const res = applyValues(vals);
  if (!res.changed.includes('look')) applySetting('look', id);   // the same theme again: the menus still redraw
  logLine(`look ${id || 'own'} (${res.changed.length} changed)`);
}
const applyProfile = (vals) => applyValues(looks.forProfile(vals, config, DEFAULTS));
function profileInfo(extra) {
  if (!config.profiles || typeof config.profiles !== 'object') config.profiles = {};
  const names = [...new Set([config.activeProfile || 'Default', ...Object.keys(config.profiles)])].sort((a, b) => a.localeCompare(b));
  return { active: config.activeProfile || 'Default', names, presets: Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label, desc: p.desc })), ...extra };
}
ipcMain.on('mmc:profiles', (e) => { e.returnValue = profileInfo(); });
ipcMain.on('mmc:profile', (e, action, a, b) => {
  const fail = (error) => { e.returnValue = profileInfo({ error }); };
  if (!config.profiles || typeof config.profiles !== 'object') config.profiles = {};
  const active = config.activeProfile || 'Default';
  const name = cleanName(a);
  const exists = (n) => n === active || Object.prototype.hasOwnProperty.call(config.profiles, n);
  let res = {};
  if (action === 'create' || action === 'duplicate') {
    // new profile from the current settings (create) or from another one (duplicate a -> b)
    const to = cleanName(action === 'create' ? a : b);
    if (!PROFILE_NAME.test(to)) return fail('Use 1-24 letters for the name.');
    if (exists(to)) return fail('There is already a profile called ' + to + '.');
    if (Object.keys(config.profiles).length >= 30) return fail('That\'s the most profiles (30).');
    const from = action === 'create' || name === active ? snapshot() : { ...config.profiles[name] };
    config.profiles[active] = snapshot();
    delete config.profiles[to];
    config.profiles[to] = from;
    config.activeProfile = to;
    res = applyProfile(from);
    delete config.profiles[to];
  } else if (action === 'switch') {
    if (!exists(name)) return fail('No profile called ' + name + '.');
    if (name !== active) {
      config.profiles[active] = snapshot();
      const vals = config.profiles[name] || {};
      config.activeProfile = name;
      delete config.profiles[name];
      res = applyProfile(vals);
    }
  } else if (action === 'rename') {
    const to = cleanName(b);
    if (!exists(name)) return fail('No profile called ' + name + '.');
    if (!PROFILE_NAME.test(to)) return fail('Use 1-24 letters for the name.');
    if (to !== name && exists(to)) return fail('There is already a profile called ' + to + '.');
    if (name === active) config.activeProfile = to;
    else { config.profiles[to] = config.profiles[name]; if (to !== name) delete config.profiles[name]; }
  } else if (action === 'delete') {
    if (!exists(name)) return fail('No profile called ' + name + '.');
    const others = Object.keys(config.profiles).filter((n) => n !== active);
    if (name === active) {
      if (!others.length) return fail('This is your only profile.');
      const next = others.sort((x, y) => x.localeCompare(y))[0];
      const vals = config.profiles[next] || {};
      config.activeProfile = next;
      delete config.profiles[next];
      res = applyProfile(vals);
    } else delete config.profiles[name];
  } else if (action === 'preset') {
    const p = PRESETS[a];
    if (!p) return fail('No preset called ' + a + '.');
    res = applyValues(p.values());
  } else return fail('Unknown action.');
  saveConfig();
  logLine(`profile ${action} ${name || a || ''} -> active ${config.activeProfile}${res.changed ? ' (' + res.changed.length + ' changed)' : ''}`);
  e.returnValue = profileInfo({ needs: res.needs || null, changed: res.changed || [] });
});

ipcMain.on('mmc:set', (_e, key, value) => {
  if (key === 'look') { if (typeof value === 'string') setLook(value); return; }
  if (key === 'lookBackup') return;   // only setLook writes it
  if (!applySetting(key, value)) return;
  pushCap(); // also rebuilds the menu
});
// Zoom In / Zoom Out hotkeys from the page (settings-ui.js): one step, like Cmd/Ctrl + / -.
// A mouse button (or Tab) bound in the game's own controls: press / release the key that stands for it (mousekeys.js).
ipcMain.on('mmc:game-key', (e, n, down) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || !Number.isInteger(n) || n < 19 || n > 24) return;
  e.sender.sendInputEvent({ type: down ? 'keyDown' : 'keyUp', keyCode: 'F' + n });
});
ipcMain.on('mmc:zoom-step', (_e, dir) => { if (dir === 1 || dir === -1) stepZoom(dir); });
ipcMain.on('mmc:reload', () => { if (win) win.webContents.reload(); });
// Windows rounds this app's timers to ~15.6 ms by default, so a 1-2 ms rest
// came back 13-24 ms late and CPU Saver kept pausing itself (log from the
// owner's Windows 11 PC, 2026-12-19). While the game window is open (and
// CPU Saver is on) the app asks Windows for 1 ms timers, as games and
// Chrome do (winmm timeBeginPeriod, through koffi); released when the game
// window closes. If it can't be loaded, nothing changes: the rests keep
// backing off on their own as before.
let winTimer = null;
function setWinTimer(want) {
  if (!IS_WIN) return;
  try {
    if (!winTimer) {
      const lib = require('koffi').load('winmm.dll');
      winTimer = { on: false, begin: lib.func('uint32 __stdcall timeBeginPeriod(uint32)'), end: lib.func('uint32 __stdcall timeEndPeriod(uint32)') };
    }
    if (winTimer.failed || winTimer.on === !!want) return;
    const r = (want ? winTimer.begin : winTimer.end)(1);
    winTimer.on = !!want;
    logLine(`win-timer ${want ? '1ms' : 'default'} result=${r}`);
  } catch (e) {
    winTimer = { failed: true, on: false };
    logLine(`win-timer unavailable ${String(e && e.message).slice(0, 160)}`);
  }
}
const wantWinTimer = () => !!(win && !win.isDestroyed()) && !config.plainMode && config.cpuSaver !== false;

// CPU Saver (preload.js nap): the game page waits here for 1-4 ms between
// two game frames instead of spinning through empty frames. Always answered.
ipcMain.on('mmc:nap', (e, ms) => {
  const n = Math.min(4, Math.max(0, Math.floor(Number(ms) || 0)));
  if (!n) { e.returnValue = 0; return; }
  setTimeout(() => { e.returnValue = 1; }, n);
});
ipcMain.on('mmc:in-match', (_e, value) => {
  const next = !!value;
  matchKnown = true;
  presence.set({ inMatch: next });
  if (kc) kc.inMatch(next);
  if (next !== inMatch) {
    inMatch = next;
    pushCap();
    if (next) logLine('settings ' + changedSettings());
    if (next) logLine(`match-start ${groupsLine()} fpsCap=${config.fpsCap} lobbyCap=${config.lobbyCap} altCap=${config.altCap}${usingAltCap ? ' (F8 cap in use)' : ''} refreshHz=${refreshHz()}`);
  }
});
ipcMain.on('mmc:fps', (_e, fps) => {
  lastFps = Math.round(Number(fps) || 0);
  if (config.showFps) updateTitle();
  if (process.env.MMC_LOG_FPS) console.log('fps', lastFps, 'adsBlocked', adsBlocked, blocker ? 'ghostery' : 'fallback');
});

// ---- Launcher ----
let launcher = null;
function createLauncher() {
  if (launcher && !launcher.isDestroyed()) { launcher.show(); launcher.focus(); return; }
  launcher = new BrowserWindow({
    width: 1080, height: 660, minWidth: 900, minHeight: 560,
    frame: false, titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : undefined,
    backgroundColor: '#0d1013', show: false, title: 'MooMoo Client',
    webPreferences: { preload: path.join(__dirname, 'launcher', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  launcher.loadFile(path.join(__dirname, 'launcher', 'index.html'));
  launcher.once('ready-to-show', () => { if (!HIDDEN_TEST) launcher.show(); });
  // Test hook: MMC_SHOT=<dir> saves screenshots of the launcher pages, then quits.
  if (process.env.MMC_SHOT) {
    launcher.webContents.once('did-finish-load', async () => {
      const dir = process.env.MMC_SHOT;
      for (const page of ['home', 'settings', 'versions', 'about']) {
        await launcher.webContents.executeJavaScript(`document.querySelector('.nav[data-page="${page}"]').click(); 1`);
        await new Promise((r) => setTimeout(r, 2500));
        await new Promise((r) => setTimeout(r, 500));
        fs.writeFileSync(path.join(dir, `launcher-${page}.png`), (await launcher.webContents.capturePage()).toPNG());
      }
      // MMC_SHOT_SANDBOX=1: press SANDBOX, then switch sites from the Esc menu
      // and press PLAY again. Main menus only: no server is joined.
      if (process.env.MMC_SHOT_SANDBOX) {
        const res = [];
        const note = async (step) => {
          await new Promise((r) => setTimeout(r, 9000));
          const wc = win.webContents;
          res.push({ step, url: wc.getURL(), title: win.getTitle(), visible: win.isVisible(),
            escButton: await wc.executeJavaScript(`(() => { const h = document.getElementById('mmc-settings-host'); return h ? 'host' : 'none'; })()`),
            menu: await wc.executeJavaScript(`!!document.getElementById('mainMenu') && getComputedStyle(document.getElementById('mainMenu')).display`),
            clientUi: await wc.executeJavaScript(`[...document.querySelectorAll('#mmc-stats,#mmc-net-hud,.mmks-w,#mmc-settings-host')].map(e => e.id || e.className)`) });
          fs.writeFileSync(path.join(dir, `sandbox-${step}.png`), (await wc.capturePage()).toPNG());
        };
        await launcher.webContents.executeJavaScript(`document.querySelector('.nav[data-page="home"]').click(); document.getElementById('sandbox').click(); 1`);
        await note('1-sandbox-button');
        ipcMain.emit('mmc:switch-site');
        await note('2-esc-switch-to-normal');
        ipcMain.emit('mmc:switch-site');
        await note('3-esc-switch-to-sandbox');
        await launcher.webContents.executeJavaScript(`document.getElementById('play').click(); 1`);
        await note('4-play-button');
        await launcher.webContents.executeJavaScript(`document.getElementById('serverLink').value = 'https://moomoo.io/?server=x'; document.getElementById('sandbox').click(); document.getElementById('status').textContent`).then((t) => res.push({ step: '5-mismatch', status: t }));
        res.push({ step: '6-links', normal: linkToGameUrl('https://moomoo.io/?server=us:1'), sandbox: linkToGameUrl('https://sandbox.moomoo.io/?server=us:1'), client: linkToGameUrl('moomooclient://join?sandbox=1&server=us:1') });
        fs.writeFileSync(path.join(dir, 'sandbox-result.json'), JSON.stringify(res, null, 1));
      }
      if (process.env.MMC_SHOT_GAME) {
        startGame();
        for (const t of [3, 6, 12]) {
          await new Promise((r) => setTimeout(r, t === 3 ? 3000 : t === 6 ? 3000 : 6000));
          fs.writeFileSync(path.join(dir, `game-menu-${t}.png`), (await win.webContents.capturePage()).toPNG());
        }
      }
      app.quit();
    });
  }
  launcher.webContents.on('will-navigate', (e) => e.preventDefault());
  launcher.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  launcher.on('closed', () => { launcher = null; });
}
// Play: open (or show) the game window and tuck the launcher away; when the
// game window closes, the launcher comes back. mode 'normal' / 'sandbox' picks
// the site when no link is given (same window, same settings, same features);
// an open game on the other site is switched over.
function currentSandbox() {
  try { return !!(win && !win.isDestroyed() && isSandboxHost(new URL(win.webContents.getURL()).hostname)); } catch { return false; }
}
function startGame(link, mode) {
  if (link) { const t = linkToGameUrl(link) || (isGameUrl(link) ? link : null); if (t) pendingUrl = t; }
  if (!pendingUrl && (mode === 'sandbox' || mode === 'normal') && !process.env.MMC_URL) {
    const wantSandbox = mode === 'sandbox';
    if (!(win && !win.isDestroyed()) ? wantSandbox : currentSandbox() !== wantSandbox) pendingUrl = wantSandbox ? SANDBOX_URL : GAME_URL;
  }
  if (pendingUrl) logLine(`play ${mode || 'link'} ${pendingUrl}`);
  if (win && !win.isDestroyed()) {
    if (pendingUrl) { win.loadURL(pendingUrl); pendingUrl = null; }
    if (!HIDDEN_TEST) { win.show(); win.focus(); }
  } else {
    createWindow();
    win.on('closed', () => {
      if (launcherParked && config.showLauncher !== false) createLauncher();
      launcherParked = false;
      setTimeout(autoInstallIfIdle, 1000);   // an update that came in during play
    });
  }
  // The launcher is closed while the game runs (it comes back when the game
  // window closes): a hidden launcher kept a whole page (~50-100 MB) alive
  // for nothing. The screenshot test still uses it after Play, so it only hides.
  if (launcher && !launcher.isDestroyed()) {
    launcherParked = true;
    if (process.env.MMC_SHOT) launcher.hide(); else launcher.destroy();
  }
}
let launcherParked = false;   // the launcher was open when the game started: reopen it after
// Updates install by themselves: a downloaded update is installed (and the
// client restarted) right away while only the launcher is open, or as soon as
// the game window closes. A running game is never interrupted.
function autoInstallIfIdle() {
  if (config.autoUpdate === false || HIDDEN_TEST) return;
  const updater = require('./updater');
  if (updater.getState().state !== 'ready') return;
  if (win && !win.isDestroyed()) return;
  logLine(`update auto-install ${updater.getState().latest}`);
  updater.install();
}
ipcMain.on('launcher:play', (_e, link, mode) => startGame(typeof link === 'string' && link.length < 300 ? link : null, mode === 'sandbox' ? 'sandbox' : 'normal'));
// Server picker: moomoo.io's public server list, read with the game's own
// session (same cookies as the game page). Read only; nothing goes to a game server.
// Test hook: MMC_SERVERS_MOCK=<file.json> answers with that list instead.
ipcMain.handle('launcher:servers', (_e, mode) => servers.fetchServers(process.env.MMC_SERVERS_MOCK
  ? async () => ({ ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(process.env.MMC_SERVERS_MOCK, 'utf8')) })
  : (u, o) => session.defaultSession.fetch(u, o), mode === 'sandbox' ? 'sandbox' : 'normal'));
ipcMain.on('launcher:window', (e, what) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (what === 'min') w.minimize();
  else if (what === 'close') { if (win && !win.isDestroyed()) w.hide(); else w.close(); }
});
ipcMain.on('launcher:info', (e) => {
  e.returnValue = { version: app.getVersion(), platform: process.platform, arch: process.arch,
    config: { ...config }, update: require('./updater').getState(), gameOpen: !!(win && !win.isDestroyed()), page: libraryFirst };
  libraryFirst = '';
});
ipcMain.on('launcher:open', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/(github\.com\/21XDneverloses\/|(sandbox\.)?moomoo\.io\/)/.test(url)) shell.openExternal(url);
});

if (gotLock) app.whenReady().then(async () => {
  watchChallengeRequests();
  if (process.env.MMC_USER_DATA) {
    // A test copy with its own data folder: server links stay with the installed client.
  } else if (process.defaultApp) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL);
  }
  loadConfig();
  logLine(`app-start ${groupsLine()}`);
  setupTextures();
  setupKillclipper();
  setupReplay();
  logLine(`platform ${process.platform} ${process.arch} os=${require('os').release()}${IS_WIN ? ` winBuild=${WIN_BUILD} win10=${IS_WIN10 ? 1 : 0}` : ''} electron=${process.versions.electron} chrome=${process.versions.chrome}`);
  logLine(`graphics backend=${GPU_BACKEND} highPerf=${!PLAIN_AT_LAUNCH && EARLY.gpuHighPerf !== false ? 1 : 0} zoom=${config.zoom}`);
  buildMenu();
  if (adsOn()) await loadBlocker();
  applyAdBlocking();
  applyOnline();
  // The launcher opens first, unless a server link / test URL starts the game
  // directly or the launcher is switched off.
  if (process.env.MMC_INPUT_TEST) { startGame(); require('../test/input-test')(() => win, app); }
  else if (process.env.MMC_UI_TEST) { startGame(); require('../test/ui-test')(() => win, app, ipcMain); }
  else if (process.env.MMC_MENU_TEST) { startGame(); require('../test/menu-test')(() => win, app); }
  else if (pendingUrl || process.env.MMC_URL || config.showLauncher === false) startGame();
  else createLauncher();
  app.on('activate', () => { if (!win && !launcher) createLauncher(); });
  require('./updater').start({
    enabled: () => config.autoUpdate !== false,
    getConfig: () => config,
    setConfig: (k, v) => { config[k] = v; saveConfig(); },
    send: (s) => {
      for (const w of [win, launcher]) if (w && !w.isDestroyed()) w.webContents.send('mmc:update', s);
      if (s.state === 'ready') setTimeout(autoInstallIfIdle, 1500);
    },
    log: logLine,
  });
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => presence.stop());
// Make sure the app is really gone after it is asked to quit: something still
// shutting down (a hung page, the network monitor, the ad blocker) must not
// leave a background process behind, which also blocks the Windows installer.
app.on('before-quit', () => { if (replay) replay.gameGone(); setWinTimer(false); presence.stop(); online.stop(); setTimeout(() => app.exit(0), 4000).unref(); });

if (process.env.MMC_TEST_CLOSE) {
  app.whenReady().then(() => setTimeout(() => app.quit(), Number(process.env.MMC_TEST_CLOSE)));
}
