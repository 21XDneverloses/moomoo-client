'use strict';

const { app, BrowserWindow, Menu, ipcMain, shell, session, screen, powerMonitor } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');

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
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const GAME_URL = process.env.MMC_URL || 'https://moomoo.io/';
const ALLOWED_HOST = /(^|\.)moomoo\.io$/i;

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
    if (server && /^[\w:.-]+$/.test(server)) return 'https://moomoo.io/?server=' + encodeURIComponent(server);
    return isClient ? 'https://moomoo.io/' : null;
  } catch {
    return null;
  }
}
const linkFromArgv = (argv) => (argv || []).map(linkToGameUrl).find(Boolean) || null;

let pendingUrl = null;    // a link that arrived before the window existed

function logLine(text) {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'diagnostics.log'),
      `${new Date().toISOString()} ${text}\n`);
  } catch { /* ignore */ }
}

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
  configVersion: 4,
  fpsCap: IS_WIN10 ? 240 : 0,   // cap while playing; 0 = unlimited (Windows 10 starts at 240, see above)
  lobbyCap: 60,       // cap on the main menu and death screen
  altCap: 60,         // what F8 switches to
  renderPct: 100,     // render scaling, % of the screen's full resolution
  hideGrid: true,
  lightUI: true,
  showFps: true,
  netHud: true,       // on-screen ping / server-stall readout
  // Visuals (from the Performance + Visuals userscript); all apply live.
  // None of them replace any browser or game function (the game reports
  // that to its server, which then freezes you).
  hpMode: 'percent',     // labels on health bars: 'none' | 'numbers' (exact, game data) | 'percent' (screen read)
  reloadDots: false,     // your weapons' reload dots (game data)
  autoUpdate: true,      // check for and download client updates
  betaChannel: false,    // hidden: also offer beta versions (owner only)
  updatePin: null,       // a version picked in the launcher: no automatic updates until 'Follow latest'
  showLauncher: true,    // open the launcher first (off = straight into the game)
  customMenu: true,      // restyled main menu (CSS only)
  damageNumbers: false,  // floating damage numbers (game data)
  // KEYSTROKES overlay parts (live)
  ksKeys: true, ksMods: true, ksMouse: true, ksStats: true, ksScroll: true, ksDial: true, ksHistory: true,
  hpLabelOffset: 18,      // HP label distance below the bar, px
  hpScanEvery: 3,         // scan for bars every N visual ticks (~60 per second)
  riverReflections: true, // animated cloud reflections on water
  reflectionStrength: 0.45,
  reflectionSpeed: 1,
  vignette: 0.6,          // dark screen edges, 0-1
  aimLine: true,          // short line from your player towards the mouse
  autohitLabel: true,     // "Autohit" under your player, red while auto-gather is on
  hatNames: true,         // short names/colours for hats in the store
  titleRename: true,      // main menu title "MooMoo Client"
  // Troubleshooting
  plainMode: false,       // behave exactly like the browser (no page changes, no unlock, no ad blocker, no monitor)
  fpsUnlock: true,        // engine switches that lift the 60 Hz/vsync limit (app restart)
  framePacing: true,      // FPS caps / smooth Unlimited via the game's frame timer (page reload)
  renderOverride: true,   // Render Scaling via devicePixelRatio (page reload)
  visualsOn: true,        // the VISUALS layers (page reload)
  netMonitor: true,       // count server messages for the Network Readout (live)
  blockAds: true,
  // Input and frame scheduling (live)
  batchMouse: true,       // held-button mouse moves: at most one per game frame to the game
  taskYield: true,        // empty engine frames let waiting tasks (network, timers) run every 4 ms
  stallGuard: true,       // fixed match caps above 120 also back off when frames pile up
  // Stats box (resource monitor), F3; each row its own switch
  statsBox: false,
  statsFrame: true, statsInput: true, statsNet: true, statsCpu: true, statsMem: true, statsPower: true,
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
    saved.configVersion = DEFAULTS.configVersion;
    config = { ...DEFAULTS, ...saved };
  } catch {
    config = { ...DEFAULTS };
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

const adsOn = () => !!config.blockAds && !config.plainMode;
function applyAdBlocking() {
  const ses = session.defaultSession;
  if (blocker) {
    const on = blocker.isBlockingEnabled(ses);
    if (adsOn() && !on) blocker.enableBlockingInSession(ses);
    if (!adsOn() && on) blocker.disableBlockingInSession(ses);
  } else if (adsOn() !== fallbackOn) {
    ses.webRequest.onBeforeRequest(adsOn() ? fallbackFilter : null);
    fallbackOn = adsOn();
  }
}

let win = null;
let usingAltCap = false;
let inMatch = true;
let lastFps = 0;

const activeCap = () => {
  if (usingAltCap) return config.altCap;
  return inMatch ? config.fpsCap : config.lobbyCap;
};

// devicePixelRatio the game should see; 0 = leave it alone (full resolution).
function renderScale() {
  if (config.renderPct >= 100) return 0;
  const sf = (win && screen.getDisplayMatching(win.getBounds()).scaleFactor)
    || screen.getPrimaryDisplay().scaleFactor || 1;
  return (sf * config.renderPct) / 100;
}
const capLabel = (v) => (v > 0 ? `${v} FPS` : 'Unlimited');

function updateTitle() {
  if (!win) return;
  const fps = config.showFps ? `  ·  ${lastFps} FPS` : '';
  win.setTitle(`MooMoo Client  ·  cap: ${capLabel(activeCap())}${fps}`);
}

function pushCap() {
  if (win) win.webContents.send('mmc:cap', activeCap());
  updateTitle();
  buildMenu();
}

function setSetting(key, value, { reload = false } = {}) {
  config[key] = value;
  saveConfig();
  if (key === 'fpsCap' || key === 'altCap' || key === 'lobbyCap') pushCap();
  else buildMenu();
  if (reload && win) win.webContents.reload();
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
          label: 'Render scaling (reloads)',
          submenu: [100, 85, 75, 65, 50, 40].map((p) =>
            radio(p === 100 ? '100% (sharpest)' : `${p}%`, 'renderPct', p, { reload: true })),
        },
        {
          label: 'Hide grid (reloads)',
          type: 'checkbox',
          checked: config.hideGrid,
          click: (item) => setSetting('hideGrid', item.checked, { reload: true }),
        },
        {
          label: 'Lighter UI (reloads)',
          type: 'checkbox',
          checked: config.lightUI,
          click: (item) => setSetting('lightUI', item.checked, { reload: true }),
        },
        {
          label: 'Block ads (reloads)',
          type: 'checkbox',
          checked: config.blockAds,
          click: (item) => {
            config.blockAds = item.checked;
            saveConfig();
            applyAdBlocking();
            buildMenu();
            if (win) win.webContents.reload();
          },
        },
        {
          label: 'Show FPS in title bar',
          type: 'checkbox',
          checked: config.showFps,
          click: (item) => { setSetting('showFps', item.checked); updateTitle(); },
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
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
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
  win = new BrowserWindow({
    show: !process.env.MMC_INPUT_TEST,   // dev stress test runs hidden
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
  win.webContents.once('did-finish-load', () => {
    app.getGPUInfo('basic').then((info) => {
      const dev = (info.gpuDevice || []).map((d) => `${d.vendorString || d.vendorId}/${d.deviceString || d.deviceId}${d.active ? '*' : ''}`).join(',');
      const st = app.getGPUFeatureStatus();
      logLine(`gpu ${dev} webgl=${st.webgl} compositing=${st.gpu_compositing} raster=${st.rasterization} video=${st.video_decode}`);
    }).catch((e) => logLine(`gpu info unavailable: ${e.message}`));
  });
  win.on('closed', () => { win = null; });

  win.webContents.on('did-navigate', (_e, url) => logLine(`page ${url}`));
  if (!config.plainMode && config.netMonitor !== false) watchNetwork(win);

  win.loadURL(process.env.MMC_URL || pendingUrl || GAME_URL);
  pendingUrl = null;
  updateTitle();
}

// ---- Server message timing for the Network Readout and diagnostics ----
// Observed by the app through Chromium's debugger protocol, so the game's own
// WebSocket is never touched (the game checks for changes and reports them).
// It only counts incoming frames; it never sends or changes anything.
let netCount = 0, netLast = 0, netMaxGap = 0;
function watchNetwork(w) {
  const dbg = w.webContents.debugger;
  try {
    if (!dbg.isAttached()) dbg.attach('1.3');
  } catch (e) {
    logLine(`net-watch unavailable: ${e.message}`);
    return;
  }
  dbg.sendCommand('Network.enable', { maxTotalBufferSize: 1024, maxResourceBufferSize: 0 }).catch(() => {});
  if (!dbg.__mmcMsg) dbg.__mmcMsg = true; else return;
  dbg.on('message', (_e, method) => {
    if (method !== 'Network.webSocketFrameReceived') return;
    const now = Date.now();
    if (netLast) netMaxGap = Math.max(netMaxGap, now - netLast);
    netLast = now;
    netCount++;
  });
  if (!dbg.__mmcHooked) {
    dbg.__mmcHooked = true;
    dbg.on('detach', (_e, reason) => logLine(`net-watch detached: ${reason}`));
  }
}
function netAttached() {
  try { return !!(win && !win.isDestroyed() && win.webContents.debugger.isAttached()); } catch { return false; }
}
function applyNetMonitor() {
  if (!win || win.isDestroyed()) return;
  const want = !config.plainMode && config.netMonitor !== false;
  if (want && !netAttached()) watchNetwork(win);
  if (!want && netAttached()) { try { win.webContents.debugger.detach(); } catch { /* ignore */ } }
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
    let app_ = 0, page = 0, gpu = 0, memKB = 0;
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
    }
    for (const pid of cpuPrev.keys()) if (!seen.has(pid)) cpuPrev.delete(pid);
    const t = os.cpus().reduce((a, c) => { const x = c.times; a.idle += x.idle; a.all += x.user + x.nice + x.sys + x.idle + x.irq; return a; }, { idle: 0, all: 0 });
    let sysPct = null;
    if (sysCpuPrev && t.all > sysCpuPrev.all) sysPct = Math.round(100 * (1 - (t.idle - sysCpuPrev.idle) / (t.all - sysCpuPrev.all)));
    sysCpuPrev = t;
    let power = null;
    try { power = powerMonitor.isOnBatteryPower() ? 'battery' : 'plugged in'; } catch { /* unknown */ }
    sys = { cores, appCores: app_ / 100, appPct: Math.round(app_ / cores), pageCores: page / 100, gpuCores: gpu / 100, sysPct,
      appMB: Math.round(memKB / 1024), freeMB: Math.round(os.freemem() / 1048576), totalMB: Math.round(os.totalmem() / 1048576), power };
    if (config.statsBox && win && !win.isDestroyed()) win.webContents.send('mmc:sys', sys);
  } catch { /* never let this break the app */ }
}
const f2 = (v) => (v == null ? '-' : v.toFixed(2));
const sysLine = () => (sys ? ` appCores=${f2(sys.appCores)} pageCores=${f2(sys.pageCores)} gpuCores=${f2(sys.gpuCores)} sysCpu=${sys.sysPct ?? '-'}%` +
  ` appMB=${sys.appMB} freeMB=${sys.freeMB} power=${sys.power ? sys.power.replace(' ', '-') : '-'}` : '');
let sysTick = 0;
setInterval(() => { sysTick++; if (config.statsBox || sysTick % 2 === 0) sampleSys(); }, 500);

// Diagnostics: one line per second from the page, kept to the last ~2 MB.
const diagPath = () => path.join(app.getPath('userData'), 'diagnostics.log');
ipcMain.on('mmc:diag', (_e, line) => {
  try {
    const p = diagPath();
    try { if (fs.statSync(p).size > 2 * 1024 * 1024) fs.renameSync(p, p + '.old'); } catch { /* new file */ }
    fs.appendFileSync(p, `${new Date().toISOString()} ${String(line).slice(0, 600)} ads=${adsBlocked}${sysLine()}\n`);
  } catch { /* never let logging break the app */ }
});

// Which groups of changes are active (Plain Mode turns them all off).
function groups() {
  const plain = !!config.plainMode;
  return {
    plain,
    pageTweaks: !plain,
    rafOverride: !plain && config.framePacing !== false,
    dprOverride: !plain && config.renderOverride !== false && renderScale() > 0,
    visuals: !plain && config.visualsOn !== false,
    adblock: !plain && !!config.blockAds,
    cdp: !plain && config.netMonitor !== false && netAttached(),
    frameUnlock: FRAME_UNLOCK,
  };
}
const groupsLine = () => Object.entries(groups()).map(([k, v]) => `${k}=${v ? 1 : 0}`).join(' ');

ipcMain.on('mmc:config', (e) => {
  const g = groups();
  e.returnValue = { ...config, renderScale: g.dprOverride ? renderScale() : 0, activeCap: activeCap(), groups: g,
    autoMax: IS_WIN10 ? 500 : 2000 };
});
ipcMain.on('mmc:restart', () => { app.relaunch(); app.exit(0); });

// ---- In-game settings panel ----
const PANEL_KEYS = {
  fpsCap: { type: 'number', min: 0, max: 2000 },
  lobbyCap: { type: 'number', min: 0, max: 2000 },
  altCap: { type: 'number', min: 1, max: 2000 },
  renderPct: { type: 'number', min: 25, max: 100 },
  hideGrid: { type: 'boolean' },
  lightUI: { type: 'boolean' },
  showFps: { type: 'boolean' },
  blockAds: { type: 'boolean' },
  netHud: { type: 'boolean' },
  hpMode: { type: 'string', values: ['none', 'numbers', 'percent'] },
  reloadDots: { type: 'boolean' },
  autoUpdate: { type: 'boolean' },
  betaChannel: { type: 'boolean' },
  showLauncher: { type: 'boolean' },
  customMenu: { type: 'boolean' },
  damageNumbers: { type: 'boolean' },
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
  aimLine: { type: 'boolean' },
  autohitLabel: { type: 'boolean' },
  hatNames: { type: 'boolean' },
  titleRename: { type: 'boolean' },
  plainMode: { type: 'boolean' },
  fpsUnlock: { type: 'boolean' },
  framePacing: { type: 'boolean' },
  renderOverride: { type: 'boolean' },
  visualsOn: { type: 'boolean' },
  netMonitor: { type: 'boolean' },
  batchMouse: { type: 'boolean' },
  taskYield: { type: 'boolean' },
  stallGuard: { type: 'boolean' },
  statsBox: { type: 'boolean' },
  statsFrame: { type: 'boolean' },
  statsInput: { type: 'boolean' },
  statsNet: { type: 'boolean' },
  statsCpu: { type: 'boolean' },
  statsMem: { type: 'boolean' },
  statsPower: { type: 'boolean' },
};
ipcMain.on('mmc:settings', (e) => { e.returnValue = { ...config }; });
ipcMain.on('mmc:set', (_e, key, value) => {
  const spec = PANEL_KEYS[key];
  if (!spec || typeof value !== spec.type) return;
  if (spec.values && !spec.values.includes(value)) return;
  if (spec.type === 'number') {
    if (!Number.isFinite(value)) return;
    value = Math.max(spec.min, Math.min(spec.max, value));
    if (spec.int || key === 'renderPct' || key.endsWith('Cap')) value = Math.round(value);
  }
  config[key] = value;
  saveConfig();
  // Hand the new value to the page so it applies without a reload.
  if (win && !win.isDestroyed()) win.webContents.send('mmc:cfg', key, value);
  if (launcher && !launcher.isDestroyed()) launcher.webContents.send('mmc:cfg', key, value);
  if (key === 'blockAds' || key === 'plainMode') applyAdBlocking();
  if (key === 'netMonitor' || key === 'plainMode') applyNetMonitor();
  if (key === 'showFps') updateTitle();
  pushCap(); // also rebuilds the menu
});
ipcMain.on('mmc:reload', () => { if (win) win.webContents.reload(); });
ipcMain.on('mmc:in-match', (_e, value) => {
  const next = !!value;
  if (next !== inMatch) {
    inMatch = next;
    pushCap();
    if (next) logLine(`match-start ${groupsLine()} fpsCap=${config.fpsCap} lobbyCap=${config.lobbyCap} altCap=${config.altCap}${usingAltCap ? ' (F8 cap in use)' : ''} batchMouse=${config.batchMouse ? 1 : 0} taskYield=${config.taskYield ? 1 : 0} stallGuard=${config.stallGuard ? 1 : 0}`);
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
  launcher.once('ready-to-show', () => launcher.show());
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
// game window closes, the launcher comes back.
function startGame(link) {
  if (link) { const t = linkToGameUrl(link) || (isGameUrl(link) ? link : null); if (t) pendingUrl = t; }
  if (win && !win.isDestroyed()) {
    if (pendingUrl) { win.loadURL(pendingUrl); pendingUrl = null; }
    win.show(); win.focus();
  } else {
    createWindow();
    win.on('closed', () => { if (launcher && !launcher.isDestroyed() && config.showLauncher !== false) { launcher.show(); launcher.focus(); } });
  }
  if (launcher && !launcher.isDestroyed()) launcher.hide();
}
ipcMain.on('launcher:play', (_e, link) => startGame(typeof link === 'string' && link.length < 300 ? link : null));
ipcMain.on('launcher:window', (e, what) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (what === 'min') w.minimize();
  else if (what === 'close') { if (win && !win.isDestroyed()) w.hide(); else w.close(); }
});
ipcMain.on('launcher:info', (e) => {
  e.returnValue = { version: app.getVersion(), platform: process.platform, arch: process.arch,
    config: { ...config }, update: require('./updater').getState(), gameOpen: !!(win && !win.isDestroyed()) };
});
ipcMain.on('launcher:open', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/(github\.com\/21XDneverloses\/|moomoo\.io\/)/.test(url)) shell.openExternal(url);
});

if (gotLock) app.whenReady().then(async () => {
  if (process.defaultApp) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL);
  }
  loadConfig();
  logLine(`app-start ${groupsLine()}`);
  logLine(`platform ${process.platform} ${process.arch} os=${require('os').release()}${IS_WIN ? ` winBuild=${WIN_BUILD} win10=${IS_WIN10 ? 1 : 0}` : ''} electron=${process.versions.electron} chrome=${process.versions.chrome}`);
  buildMenu();
  if (adsOn()) await loadBlocker();
  applyAdBlocking();
  // The launcher opens first, unless a server link / test URL starts the game
  // directly or the launcher is switched off.
  if (process.env.MMC_INPUT_TEST) { startGame(); require('../test/input-test')(() => win, app); }
  else if (pendingUrl || process.env.MMC_URL || config.showLauncher === false) startGame();
  else createLauncher();
  app.on('activate', () => { if (!win && !launcher) createLauncher(); });
  require('./updater').start({
    enabled: () => config.autoUpdate !== false,
    getConfig: () => config,
    setConfig: (k, v) => { config[k] = v; saveConfig(); },
    send: (s) => {
      for (const w of [win, launcher]) if (w && !w.isDestroyed()) w.webContents.send('mmc:update', s);
    },
    log: logLine,
  });
});

app.on('window-all-closed', () => app.quit());
// Make sure the app is really gone after it is asked to quit: something still
// shutting down (a hung page, the network monitor, the ad blocker) must not
// leave a background process behind, which also blocks the Windows installer.
app.on('before-quit', () => { setTimeout(() => app.exit(0), 4000).unref(); });

if (process.env.MMC_TEST_CLOSE) {
  app.whenReady().then(() => setTimeout(() => app.quit(), Number(process.env.MMC_TEST_CLOSE)));
}
