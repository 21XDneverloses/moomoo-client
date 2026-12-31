'use strict';
// Killclipper, the app's side: when to record, the clips on disk, the limit,
// and the calls of the launcher tab and the game's settings card. The work
// itself happens in the recorder's own process (recorder.js), so neither the
// game page nor this process touches a video frame. Nothing leaves the computer.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Readable } = require('stream');
const { MessageChannelMain } = require('electron');
const { createLibrary, LIBS } = require('./library');
const { recover } = require('./recover');
const createShare = require('./share');
const createEditor = require('../clipedit/main');
const createReel = require('../reel/main');
const { clipSize, gameSize, clipFps, evenFps } = require('./plan');

const SCHEME = 'mmcclip';
// Before the app is ready: clips play through their own address (seeking works).
const registerScheme = (protocol) => protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);

const { modsOf } = require('../clipedit/edit');
const looks = require('../looks');
const LOBBY_MS = 30000;         // recording rests this long after you leave a match
const RESTART = ['kcRes', 'kcFps', 'kcMbps', 'kcCodec', 'kcMode'];   // settings that need a new recording
const vendorOf = (gpu, platform) => (platform === 'darwin' ? 'VideoToolbox' : /nvidia/i.test(gpu) ? 'NVENC' : /amd|radeon/i.test(gpu) ? 'AMF' : /intel/i.test(gpu) ? 'Quick Sync' : 'hardware');
const nameOf = (codec) => (/^hvc1/.test(codec) ? 'H.265' : 'H.264');
// 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x2520) Direct3D11 ..., D3D11)' -> 'NVIDIA GeForce RTX 3060 Laptop GPU'
const cardName = (s) => { const m = /ANGLE \([^,]*, ([^,]*)/.exec(s); return (m ? m[1].replace(/^ANGLE Metal Renderer: /, '') : s).replace(/\s*\(0x[0-9a-f]+\).*$/i, '').replace(/\s+Direct3D.*$/i, '').trim(); };
const NO_HW = 'No hardware video encoder was found on this computer, so Killclipper is off. It never records with the CPU, because that would slow the game down. A graphics driver update can help.';

module.exports.registerScheme = registerScheme;
module.exports.setup = function setup(d) {
  const { ipcMain, BrowserWindow, session, protocol, shell, clipboard, app, cfg, set, log, gameWin, launcherWin, refreshHz, gpuName, sandbox, openLibrary } = d;
  const lib = createLibrary(path.join(app.getPath('userData'), 'clips'), log);
  const share = createShare({ api: d.shareUrl, BrowserWindow, session, ipcMain, log });
  const token = crypto.randomBytes(12).toString('hex');       // part of every clip address, new each start
  const soft = !!process.env.MMC_KC_SOFTWARE_TEST;            // automated tests on machines without a graphics card
  if (soft) log('killclipper TEST MODE: software encoder allowed');

  let rec = null, ready = null;
  let S = { state: 'off', text: '' };
  let match = false, lobbyTimer = 0, recording = false, starting = false, tries = 0, retryTimer = 0, sizeTimer = 0;
  let liveBytes = 0, liveCheck = 0, lastStats = null, statN = 0, closing = null, sum = null;

  const on = () => !!cfg().killclipper && !cfg().plainMode;
  const alive = (w) => !!(w && !w.isDestroyed());
  const publicState = () => ({ ...S, on: on(), stats: recording ? lastStats : null, encoder: vendorOf(gpuName(), process.platform), limitGB: cfg().kcDiskGB,
    // for the settings: the card, and the format in use with what the test measured
    card: cardName(gpuName()), format: checked ? formatNow() : null });
  function setState(state, text = '', more = {}) {
    S = { state, text, ...more };
    for (const w of [gameWin(), launcherWin()]) if (alive(w)) w.webContents.send('mmc:kc-state', publicState());
  }
  // The game page waits for frames differently while recording (holdUntil in
  // preload.js). A page that loads after recording began has to hear it too.
  const tellGame = () => { const w = gameWin(); if (alive(w)) w.webContents.send('mmc:kc-state', publicState()); };
  const toast = (text, bad) => { const w = gameWin(); if (alive(w) && (bad || cfg().kcToast !== false)) w.webContents.send('mmc:kc-toast', text, !!bad); };

  // ---- the clean video (clean.js): a channel from the game page to the recorder ----
  function cleanOn() {
    const w = gameWin(), c = cfg();
    if (!recording || !alive(w) || !alive(rec) || c.kcMods === false || c.plainMode) return;
    const s = wanted(), { port1, port2 } = new MessageChannelMain();
    rec.webContents.postMessage('kc:clean', null, [port1]);
    w.webContents.postMessage('mmc:kc-clean', { w: s.width, h: s.height, codec: c.kcCodec === 'auto' && formats.order[0] === 'avc1' ? 'h264' : c.kcCodec, soft }, [port2]);
  }
  const cleanOff = () => { if (alive(rec)) rec.webContents.send('kc:clean-stop'); const w = gameWin(); if (alive(w)) w.webContents.send('mmc:kc-clean', null); };
  ipcMain.on('mmc:kc-clean-ready', (e) => { if (fromGame(e)) cleanOn(); });

  // ---- the recorder window ----
  function open() {
    if (alive(rec)) return ready;
    const ses = session.fromPartition('killclipper');          // in memory, nothing shared with the game page
    // Only ever the client's own game page: no screen, no other window.
    ses.setDisplayMediaRequestHandler((_r, cb) => { const w = gameWin(); try { cb(alive(w) ? { video: w.webContents.mainFrame } : {}); } catch (e) { log('killclipper capture: ' + e.message); } });
    ses.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !/^(file|devtools|blob|data):/.test(r.url) }));
    rec = new BrowserWindow({ show: false, width: 200, height: 100, title: 'Killclipper', skipTaskbar: true, focusable: false,
      webPreferences: { session: ses, backgroundThrottling: false, nodeIntegration: true, contextIsolation: false, sandbox: false, spellcheck: false } });
    const w = rec;
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('render-process-gone', (_e, x) => { log('killclipper recorder gone: ' + x.reason); if (rec === w) { rec = null; w.destroy(); recording = starting = checking = false; again('the recorder stopped'); } });
    w.on('closed', () => { if (rec === w) { rec = null; recording = starting = checking = false; } });
    ready = new Promise((r) => { w.kcReady = r; });
    w.loadFile(path.join(__dirname, 'recorder.html')).catch((e) => log('killclipper recorder: ' + e.message));
    return ready;
  }
  // -> resolves once everything recorded is on disk and the window is gone
  function close() {
    if (!alive(rec)) return Promise.resolve();
    if (closing) return closing;
    const w = rec;
    cleanOff(); endSummary();
    closing = new Promise((r) => {
      const t = setTimeout(r, 3000);
      w.kcClosed = () => { clearTimeout(t); r(); };
      w.webContents.send('kc:stop', true);
    }).then(() => { closing = null; if (alive(w)) w.destroy(); if (rec === w) rec = null; recording = starting = checking = false; liveBytes = 0; sync(); });
    return closing;
  }

  let lastSize = null;
  function wanted() {
    const w = gameWin(), c = cfg();
    let now = null;
    if (alive(w)) { const b = w.getContentBounds(), k = d.screenScale(); now = { width: b.width * k, height: b.height * k }; }
    const size = gameSize(now, alive(w) && w.isMinimized(), lastSize);
    if (size === now) lastSize = now;
    return { ...clipSize(size.width, size.height, c.kcRes), fps: clipFps(c.kcFps, c.fpsCap, refreshHz()), cap: c.fpsCap, codec: c.kcCodec, order: formats.order, speeds: Object.fromEntries(formats.tests.map((t) => [t.family, t.speed])), mbps: c.kcMbps, len: c.kcLength, post: c.kcAfter, mode: c.kcMode, dir: lib.dir('killclipper'), testSoftware: soft };
  }

  // Switched on: is there a hardware encoder at all? Asked before any recording.
  let recSize = {};
  let formats = { order: [], tests: [] };   // what the graphics card's own encoders did in the test
  let checked = false, checking = false, checkN = 0;
  // The card whose encoder has worked on this computer before. While it is the same
  // card, a "no encoder" answer is a hiccup (driver restart, encoder in use), so the
  // feature stays on and asks again later instead of switching itself off.
  const okFile = path.join(app.getPath('userData'), 'killclipper-card.txt');
  let okCard = null, waitTimer = 0, waits = 0;
  try { okCard = fs.readFileSync(okFile, 'utf8'); } catch { /* never worked yet */ }
  const cardId = () => { const n = gpuName().trim(); return /\w/.test(n) ? n : ''; };       // '' = not known (yet)
  const workedBefore = () => okCard !== null && (!okCard || !cardId() || okCard === cardId());
  async function check() {
    if (checked || checking) return;
    checking = true;
    setState('checking', 'Testing your graphics card\'s video encoder…');
    await open();
    if (alive(rec)) rec.webContents.send('kc:check', wanted()); else checking = false;
  }
  function formatNow() {
    const auto = cfg().kcCodec === 'auto', family = auto ? formats.order[0] : cfg().kcCodec === 'h264' ? 'avc1' : 'hvc1';
    const t = formats.tests.find((x) => x.family === family);
    return t ? { name: nameOf(family), auto, speed: t.speed } : null;
  }
  function onChecked(c) {
    checking = false;
    if (!on()) return sync();
    if (!c) {
      // The graphics process can still be starting: ask a few times before giving up.
      if (++checkN < 4) { setTimeout(() => { if (on() && !checked) check(); }, 1500); return; }
      return unsupported();
    }
    checked = true; checkN = waits = 0;
    if (okCard === null || (cardId() && okCard !== cardId())) { okCard = cardId(); fs.writeFile(okFile, okCard, () => { /* only a hint */ }); }
    formats = { order: c.order || [], tests: c.tests || [] };
    log(`killclipper formats ${formats.tests.map((t) => `${nameOf(t.family)}=${t.speed}fps@${t.fps}${t.why ? ' (' + t.why + ')' : ''}`).join(' ') || 'none'} card="${gpuName().trim()}"`);
    log(`killclipper encoder ok ${vendorOf(gpuName(), process.platform)} ${c.codec} ${c.fps}fps ${c.mbps}Mbps`);
    setState('ready', 'Ready. Recording starts when you join a match.');
    sync();
  }
  function unsupported() {
    checkN = 0; checked = false;
    if (workedBefore()) {
      starting = recording = false;
      const s = Math.min(60, 10 * ++waits);
      log(`killclipper encoder not answering, asking again in ${s} s`);
      if (waits === 1) toast('Killclipper is waiting for the video encoder', true);
      setState('waiting', 'The graphics card\'s video encoder isn\'t answering right now. Killclipper keeps trying.');
      clearTimeout(waitTimer); waitTimer = setTimeout(() => { waitTimer = 0; sync(); }, s * 1000);
      return;
    }
    log('killclipper off: no hardware encoder');
    set('killclipper', false);           // -> changed() -> sync() closes the recorder
    setState('unsupported', NO_HW);
    toast('Killclipper is off: no hardware video encoder found', true);
  }

  // One place that decides what should be running now.
  function sync() {
    const w = gameWin();
    if (closing) return;
    if (!on()) { clearTimeout(retryTimer); clearTimeout(waitTimer); waitTimer = waits = 0; checked = false; if (alive(rec)) close(); if (S.state !== 'unsupported') setState('off'); return; }
    if (!checked) { if (!waitTimer) check(); return; }
    const want = alive(w) && (match || lobbyTimer) && S.state !== 'full';
    if (want && !recording && !starting) begin();
    else if (!want && (recording || starting)) pause();
    else if (!alive(w) && alive(rec)) close().then(() => { if (on()) setState('ready', 'Ready. Recording starts when you join a match.'); });
  }
  async function begin() {
    starting = true; clearTimeout(retryTimer);
    await open();
    if (!alive(rec) || !starting) return;
    const s = recSize = wanted();
    log(`killclipper start ${s.width}x${s.height} fps=${s.fps} codec=${s.codec} mode=${s.mode} length=${s.len}+${s.post}`);
    // (a "user gesture": the capture call needs one)
    rec.webContents.executeJavaScript(`kcStart(${JSON.stringify(s)})`, true).catch((e) => { starting = false; again(e.message); });
  }
  function pause() {
    starting = recording = false; lastStats = null; endSummary(); cleanOff();
    if (alive(rec)) rec.webContents.send('kc:stop', false);
    if (S.state !== 'full') setState('ready', 'Ready. Recording starts when you join a match.');
  }
  function again(why) {
    starting = recording = false; lastStats = null; cleanOff();
    if (!on() || !alive(gameWin())) return;
    if (++tries > 5) { setState('error', `Recording stopped (${why}). Switch Killclipper off and on to try again.`); toast('Killclipper stopped recording', true); return; }
    setState('checking', 'Starting again…');
    clearTimeout(retryTimer); retryTimer = setTimeout(sync, 1000 * tries);
  }
  function restart() { if (recording || starting) { pause(); setTimeout(sync, 200); } }

  // Session totals for diagnostics.log
  function endSummary() {
    if (sum && sum.n) log(`killclipper summary seconds=${sum.n} fps=${(sum.fps / sum.n).toFixed(1)}/${sum.want} dropped=${sum.drop} gapMaxMs=${sum.gap.toFixed(0)} mbps=${(sum.mbps / sum.n).toFixed(1)}`);
    sum = null;
  }

  // ---- limit ----
  const limitBytes = () => Math.max(0.1, Number(cfg().kcDiskGB) || 2) * 1e9;
  async function enforce(keep) {
    const gone = await lib.enforce(limitBytes(), { extra: liveBytes, keep });
    if (gone.length) { log(`killclipper limit ${cfg().kcDiskGB} GB: deleted ${gone.length} oldest`); changedClips(); }
    // The file being written alone is over the limit: nothing older is left to delete.
    if (liveBytes > limitBytes()) {
      pause(); setState('full', `Live recording stopped: this session alone reached the ${cfg().kcDiskGB} GB disk limit.`);
      toast('Live recording stopped: disk limit reached', true);
    }
  }
  const changedClips = () => { const w = launcherWin(); if (alive(w)) w.webContents.send('mmc:kc-clips'); };

  // ---- what the recorder reports ----
  const titleOf = (type, kills, m, at) => {
    if (type === 'session') return 'Session ' + new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    if (type === 'kill') return kills > 1 ? `${kills} kills` : m.victim ? `${m.method === 'Unknown' ? 'Killed' : m.method + ' on'} ${m.victim}` : m.method === 'Unknown' ? 'Kill' : `${m.method} kill`;
    if (type === 'death') return m.killer ? `Killed by ${m.killer}` : 'Death';
    return 'Saved clip';
  };
  async function onClip({ file, bytes, info, clean }) {
    if (path.dirname(file) !== lib.dir('killclipper')) return;
    const kills = info.events.filter((e) => e.type === 'kill');
    const m = kills[0] || info.events[0] || {};
    const at = info.at || Date.now();
    const c = await lib.add({ ...info, ...(info.type === 'session' ? {} : m), type: info.type, events: info.events, at, atMs: m.atMs, kills: kills.length,
      victim: info.type === 'kill' ? m.victim : '', streak: info.events.reduce((a, e) => Math.max(a, e.streak || 0), 0),
      map: m.map || mapName(''), server: m.server || serverName(), title: titleOf(info.type, kills.length, m, at) }, file, bytes);
    log(`killclipper saved ${c.type} ${(c.durMs / 1000).toFixed(1)}s ${c.fps}fps gapMaxMs=${info.gapMaxMs} ${c.codec} ${(bytes / 1e6).toFixed(1)}MB method=${c.method || '-'} weapon=${c.weapon || '-'}`);
    // Its clean video gets the clip's id as its name.
    if (clean && clean.file === file + '.clean.part') {
      const at = LIBS.find((l) => lib.get(l, c.id));
      try { await fs.promises.rename(clean.file, lib.cleanOf(at, c.id)); await lib.setClean(at, c.id, clean); log(`killclipper clean video ${clean.w}x${clean.h} ${clean.fps}fps ${(clean.bytes / 1e6).toFixed(1)}MB offMs=${clean.offMs}`); }
      catch (e) { log('killclipper clean video not kept: ' + e.message); fs.promises.rm(clean.file, { force: true }).catch(() => {}); }
    }
    if (info.type === 'session') liveBytes = 0;
    else { toast(`Clip saved: ${c.title}`); addMatch(c, info).catch((e) => log('killclipper match data: ' + e.message)); }
    await enforce(c.id);
    changedClips();
  }
  // The clip's part of the match as data, for the clip editor's mod choices.
  async function addMatch(c, info) {
    const ev = info.events.find((e) => Number.isFinite(e.wall)), r = d.replay && d.replay();
    if (!ev || !r) return;
    try {
      const from = ev.wall - ev.atMs, tmp = path.join(lib.dir('killclipper'), c.id + '.mmr');
      const m = cfg().kcMods === false ? null : await r.cut(ev.wall, from, from + c.durMs, tmp);
      if (!m) return;
      m.mods = modsOf(cfg());        // what is already in the picture
      m.look = looks.pick(cfg());  // and in which colours (a theme may be on or off when the clip is edited)
      const at = LIBS.find((l) => lib.get(l, c.id));      // moved or deleted meanwhile
      if (at !== 'killclipper') { if (at) await fs.promises.rename(tmp, lib.dataOf(at, c.id)); else { await fs.promises.rm(tmp, { force: true }); return; } }
      await lib.setMatch(at, c.id, m); changedClips();
    } finally { for (const e of info.events) { const free = pinned.get(e.wall); if (free) { free(); pinned.delete(e.wall); } } }
  }
  const pinned = new Map();
  // Stops filming the game page for a moment (framereset.js). Resolves to the
  // function that starts filming again; the recording itself goes on.
  let released = null;
  async function letGo() {
    if (!alive(rec) || (!recording && !starting)) return () => {};
    const w = rec;
    await new Promise((ok) => { const t = setTimeout(() => released(), 700); released = () => { clearTimeout(t); released = null; ok(); }; w.webContents.send('kc:let-go'); });
    await new Promise((ok) => setTimeout(ok, 100));   // the browser hears about it a moment later
    return () => { if (alive(w)) w.webContents.send('kc:film'); };
  }
  ipcMain.on('kc:rec', (e, what, x) => {
    if (!alive(rec) || e.sender !== rec.webContents) return;
    if (what === 'ready') rec.kcReady();
    else if (what === 'closed') { if (rec.kcClosed) rec.kcClosed(); }
    else if (what === 'checked') onChecked(x);
    else if (what === 'released') { if (released) released(); }
    else if (what === 'log') log('killclipper ' + x);
    else if (what === 'started') {
      if (!starting && !recording) return;
      starting = false; recording = true; sum = sum || { n: 0, fps: 0, drop: 0, gap: 0, mbps: 0, want: x.fps };
      const w = wanted(), wantFps = Math.round(evenFps(w.fps, w.cap));
      log(`killclipper recording ${x.codec} ${x.w}x${x.h} ${x.fps}fps ${x.mbps}Mbps ${x.latency}`);
      cleanOn();
      setState('recording', '', { codec: /^hvc1/.test(x.codec) ? 'H.265' : 'H.264', w: x.w, h: x.h, fps: x.fps, mbps: x.mbps, mode: cfg().kcMode,
        note: x.fps < wantFps ? `${wantFps} FPS is too much for this graphics card's encoder while you play, so clips are ${x.fps} FPS to keep the game smooth.` : '' });
    } else if (what === 'stats') {
      if (!recording) return;
      lastStats = x; tries = 0;
      if (sum && ++statN > 2) { sum.n++; sum.fps += x.fps; sum.drop += x.drop; sum.gap = Math.max(sum.gap, x.gapMaxMs); sum.mbps += x.mbps; }
      if (statN % 2 === 0) tellGame();
      if (statN % 10 === 0) log(`killclipper fps=${x.fps.toFixed(1)} encoded=${x.enc.toFixed(1)} dropped=${x.drop} queueMax=${x.qMax} gapMaxMs=${x.gapMaxMs.toFixed(1)} mbps=${x.mbps.toFixed(1)} bufferMB=${x.ringMB.toFixed(0)} bufferS=${x.ringS.toFixed(0)} cleanMB=${x.cleanMB.toFixed(0)}`);
    } else if (what === 'clip') onClip(x).catch((err) => log('killclipper clip not listed: ' + err.message));
    else if (what === 'missed') toast('Nothing recorded yet', true);
    else if (what === 'liveBytes') { liveBytes = x; if (Date.now() - liveCheck > 10000) { liveCheck = Date.now(); enforce(null); } }
    else if (what === 'writeFailed') {
      const full = x.code === 'ENOSPC';
      log(`killclipper write failed ${x.code || ''} ${x.text}`);
      toast(full ? 'Clip not saved: the disk is full' : 'Clip not saved', true);
      if (full) { pause(); setState('full', 'Recording stopped: the disk is full.'); }
    } else if (what === 'failed') {
      log(`killclipper failed ${x.why} ${x.text}${x.tried && x.tried.length ? ' tried=' + x.tried : ''}`);
      starting = recording = false;
      if (x.why === 'encoder' && !(x.tried && x.tried.length)) { if (on()) unsupported(); } else again(x.text);
    }
  });

  // ---- what the game page reports ----
  const serverName = () => { const w = gameWin(); try { return new URL(w.webContents.getURL()).searchParams.get('server') || ''; } catch { return ''; } };
  const mapName = (place) => (sandbox() ? 'Sandbox' : 'moomoo.io') + (place ? ' · ' + place : '');
  const txt = (v) => (typeof v === 'string' ? v.slice(0, 60) : '');
  const fromGame = (e) => { const w = gameWin(); return alive(w) && e.sender === w.webContents; };
  ipcMain.on('mmc:kc', (e, ev) => {
    if (!fromGame(e) || !on() || !ev || !['kill', 'death'].includes(ev.type)) return;
    const want = cfg().kcClips;
    if (want === 'manual' || (want === 'kill' && ev.type !== 'kill')) return;
    pass({ type: ev.type, ago: Number(ev.ago) || 0, method: txt(ev.method) || 'Unknown', weapon: txt(ev.weapon), victim: txt(ev.victim), killer: txt(ev.killer),
      streak: Number(ev.streak) || 0, matchMs: Number(ev.matchMs) || 0, map: mapName(txt(ev.place)), server: serverName() });
  });
  let spawnAt = 0, lastSave = 0;
  ipcMain.on('mmc:kc-save', (e) => {
    if (!fromGame(e) || !cfg().killclipper || Date.now() - lastSave < 500) return;
    lastSave = Date.now();
    if (!recording) { toast('Killclipper isn\'t recording right now', true); return; }
    pass({ type: 'manual', ago: 0, method: '', weapon: '', victim: '', matchMs: spawnAt ? Date.now() - spawnAt : 0, map: mapName(''), server: serverName() });
  });
  function pass(ev) {
    if (!recording || !alive(rec)) return;
    ev.wall = Date.now() - ev.ago;
    const r = d.replay && d.replay(); if (r && cfg().kcMods !== false) { pinned.set(ev.wall, r.pin(ev.wall)); if (pinned.size > 50) pinned.delete(pinned.keys().next().value); }
    rec.webContents.send('kc:clip', ev);
  }

  const editor = createEditor({ ipcMain, BrowserWindow, session, cfg, log, lib, enforce, launcherWin, textures: () => (d.replay && d.replay() ? d.replay().textures() : null), changedClips: () => changedClips(),
    urlOf: (l, id) => `${SCHEME}://${token}/${l}/${id}.mp4`, inMatch: () => match, reveal: (f) => shell.showItemInFolder(f) });

  const reel = createReel({ app, ipcMain, BrowserWindow, session, dialog: d.dialog, shell, clipboard, cfg, log, lib, base: `${SCHEME}://${token}/`, urlOf: (l, id) => `${SCHEME}://${token}/${l}/${id}.mp4`, inMatch: () => match, changedClips: () => changedClips() });

  // ---- launcher tab / settings card ----
  const isUi = (e) => [gameWin(), launcherWin()].some((w) => alive(w) && e.sender === w.webContents);
  ipcMain.on('kc:state', (e) => { e.returnValue = isUi(e) ? publicState() : null; });
  ipcMain.on('kc:open-library', (e) => { if (isUi(e)) openLibrary(); });
  ipcMain.handle('kc', async (e, action, l, id, x) => {
    const w = launcherWin();
    if (!alive(w) || e.sender !== w.webContents) return null;
    try {
      if (action === 'list') return { clips: lib.list(), canShare: share.on, base: `${SCHEME}://${token}/`, limitBytes: limitBytes(), bytes: Object.fromEntries(LIBS.map((n) => [n, lib.bytes(n)])) };
      if (action === 'folder') { fs.mkdirSync(lib.dir(LIBS.includes(l) ? l : 'killclipper'), { recursive: true }); await shell.openPath(lib.dir(LIBS.includes(l) ? l : 'killclipper')); return { ok: true }; }
      if (action === 'reel') return reel.open();
      if (!lib.get(l, id)) return { error: 'That clip is gone.' };
      if (action === 'show') { shell.showItemInFolder(lib.fileOf(l, id)); return { ok: true }; }
      if (action === 'edit') return editor.open(l, id);
      if (action === 'delete') { await lib.remove(l, id); return { ok: true }; }
      if (action === 'rename') return { clip: await lib.rename(l, id, x) };
      if (action === 'move') { const clip = await lib.move(l, id); await enforce(id); return { clip }; }
      if (action === 'share') {
        const c = lib.get(l, id);
        if (!share.on) return { error: 'Links are not set up in this version.' };
        if (match && !c.share) return { error: 'Leave your match first. Making a link uses the graphics card and your connection.' };
        if (!c.share) {
          const { url, original } = await share.upload(c, lib.fileOf(l, id), (stage, p) => { if (alive(w)) w.webContents.send('mmc:kc-share', id, stage, p); });
          await clipboard.writeText(url);
          // moved to the other library meanwhile: the link belongs to the clip, wherever it is
          await lib.setShare(lib.get(l, id) ? l : l === 'saved' ? 'killclipper' : 'saved', id, { url });
          return { url, original };
        }
        await clipboard.writeText(c.share.url); return { url: c.share.url };
      }
      if (action === 'thumb') {
        const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]{100,400000})$/.exec(String(x));
        if (m) await fs.promises.writeFile(lib.thumbOf(l, id), Buffer.from(m[1], 'base64'));
        return { ok: !!m };
      }
    } catch (err) {
      log(`killclipper ${action} failed: ${err.message}`);
      if (err.plain) return { error: err.message };
      if (action === 'share') return { error: 'Couldn\'t reach the file host. Check your connection and try again.' };
      return { error: err.code === 'EBUSY' || err.code === 'EPERM' ? 'The clip is open somewhere. Close it and try again.' : 'That didn\'t work (' + (err.code || err.message) + ').' };
    }
    return null;
  });
  protocol.handle(SCHEME, async (req) => {
    const u = new URL(req.url), m = /^\/(killclipper|saved)\/([a-z0-9]{8,32})\.(mp4|jpg|clean\.mp4)$/.exec(u.pathname);
    const own = u.hostname === token && !m ? await reel.serve(u.pathname) : null;
    const file = own ? own.file : u.hostname === token && m ? (m[3] === 'mp4' ? lib.fileOf(m[1], m[2]) : m[3] === 'jpg' ? lib.thumbOf(m[1], m[2]) : lib.cleanOf(m[1], m[2])) : null;
    let size; try { size = file && (await fs.promises.stat(file)).size; } catch { /* gone */ }
    if (!size) return new Response('', { status: 404 });
    const head = { 'content-type': own ? own.type : m[3] === 'jpg' ? 'image/jpeg' : 'video/mp4', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
    const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
    const from = r ? Number(r[1]) : 0, to = r && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
    if (from > to) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(file, { start: from, end: to })), { status: r ? 206 : 200,
      headers: { ...head, 'content-length': String(to - from + 1), ...(r ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) } });
  });

  // Finish what a crash left behind, then hold the limit.
  recover(lib.dir('killclipper'), log).then(async (list) => {
    for (const r of list) await lib.add({ ...r.info, title: titleOf('session', 0, {}, r.info.at) + ' (recovered)', map: '', server: '' }, r.file, r.bytes);
    await enforce(null);
  }).catch((e) => log('killclipper recover: ' + e.message));

  // The app is quitting: let the last clip reach the disk first.
  app.on('before-quit', (e) => {
    if (!alive(rec) || rec.kcQuit) return;
    e.preventDefault(); rec.kcQuit = true;
    close().then(() => app.quit());
  });

  // The recorder's window is never seen, so it must not keep the app running once the last
  // real one is closed ('window-all-closed' doesn't come while it is there). One that still
  // makes a video (sharing a clip, saving an edit) is waited for: it closes when it is done.
  app.on('browser-window-created', (_e, w) => w.on('closed', () => setTimeout(() => {
    if (alive(rec) && BrowserWindow.getAllWindows().every((x) => x === rec)) { log('last window closed'); app.quit(); }
  }, 500)));

  // Not before the app has a window of its own: the recorder's would be the only
  // one, and closing it after the encoder check would quit the app.
  app.once('browser-window-created', () => setTimeout(sync, 0));
  return {
    state: publicState, lib, editor, reel, letGo, finish: () => close(),
    // the game window opened, closed, or was resized
    game() {
      const w = gameWin();
      if (alive(w) && !w.kcWatched) {
        w.kcWatched = true;
        w.on('resize', () => { clearTimeout(sizeTimer); sizeTimer = setTimeout(() => { if (!alive(w) || w.isMinimized()) return; const s = wanted(); if (s.width !== recSize.width || s.height !== recSize.height) restart(); }, 1200); });
        w.on('closed', () => { match = false; share.hold(false); clearTimeout(lobbyTimer); lobbyTimer = 0; if (S.state === 'full') S.state = 'ready'; setTimeout(sync, 0); });
      }
      sync();
    },
    inMatch(v) {
      if (v === match) return;
      match = v; reel.inMatch(v); share.hold(v); clearTimeout(lobbyTimer); lobbyTimer = 0;
      if (v) { spawnAt = Date.now(); if (S.state === 'full' && cfg().kcMode !== 'live') S.state = 'ready'; }
      // Live mode keeps one recording for the whole session; the rolling buffer rests in the menu.
      else if (cfg().kcMode === 'live') lobbyTimer = 1;
      else lobbyTimer = setTimeout(() => { lobbyTimer = 0; sync(); }, LOBBY_MS);
      sync();
    },
    changed(key) {
      if (key === 'reelOn') return reel.changed();
      if (key === 'killclipper' || key === 'plainMode') { if (cfg().killclipper) { tries = 0; checkN = 0; S = { state: 'off', text: '' }; } sync(); }
      else if (RESTART.includes(key)) { if (S.state === 'full') S.state = 'ready'; clearTimeout(sizeTimer); sizeTimer = setTimeout(() => { if (recording || starting) restart(); else sync(); }, 600); }
      else if (key === 'fpsCap' && !(cfg().kcFps > 0)) { clearTimeout(sizeTimer); sizeTimer = setTimeout(restart, 600); }
      else if (key === 'kcMods') { cleanOff(); cleanOn(); }
      else if ((key === 'kcLength' || key === 'kcAfter') && alive(rec)) rec.webContents.send('kc:tune', { len: cfg().kcLength, post: cfg().kcAfter });
      else if (key === 'kcDiskGB') { if (S.state === 'full') { S.state = 'ready'; } enforce(null).then(changedClips); sync(); }
    },
  };
};
