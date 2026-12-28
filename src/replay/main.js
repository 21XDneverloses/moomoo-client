'use strict';
// Match Replay, the app's side: writes what the game page recorded (record.js)
// to disk, and opens the viewer window. Replays stay on this computer.
const path = require('path');
const fs = require('fs');
const { createStore } = require('./store');

const MIN_MS = 10000;        // shorter lives without a kill or a marker aren't kept

module.exports = function setup(d) {
  const { ipcMain, BrowserWindow, shell, app, cfg, log, gameWin, launcherWin, sandbox, textures } = d;
  const store = createStore(path.join(app.getPath('userData'), 'replays'), log);
  let viewer = null, showing = '';
  const alive = (w) => !!(w && !w.isDestroyed());
  const on = () => !!cfg().replayOn && !cfg().plainMode;
  const changed = () => { const w = launcherWin(); if (alive(w)) w.webContents.send('mmc:rp-changed'); };
  const toast = (text, bad) => { const w = gameWin(); if (alive(w)) w.webContents.send('mmc:rp-toast', text, !!bad); };
  const server = () => { try { return new URL(gameWin().webContents.getURL()).searchParams.get('server') || ''; } catch { return ''; } };
  const limit = () => Math.max(10, Number(cfg().replayDiskMB) || 500) * 1e6;

  async function finish(id, t) {
    const r = await store.end(id, t, MIN_MS);
    if (r) {
      log(`replay saved ${(r.durMs / 1000).toFixed(0)}s ${(r.bytes / 1e6).toFixed(2)}MB kills=${r.kills} markers=${r.marks.length}${r.failed ? ' FAILED ' + r.failed.message : ''}`);
      if (r.failed) toast('Part of the replay could not be saved: ' + (r.failed.code === 'ENOSPC' ? 'the disk is full' : r.failed.message), true);
      delete r.failed;
      const gone = await store.enforce(limit(), r.id);
      if (gone.length) log(`replay limit: deleted ${gone.length} oldest`);
    }
    changed();
  }
  const endLive = () => { const l = store.live(); if (l) finish(l.id, l.durMs).catch((e) => log('replay end: ' + e.message)); };

  ipcMain.on('mmc:rp', (e, m) => {
    const w = gameWin();
    if (!alive(w) || e.sender !== w.webContents || !m) return;
    if (m.type === 'nomark') { if (on()) toast('No match is being recorded right now', true); return; }
    if (m.type === 'start') {
      if (!on()) return;
      endLive();
      const at = new Date();
      store.start(m.id, { name: m.name, server: server(), map: sandbox() ? 'Sandbox' : 'moomoo.io', title: 'Match ' + at.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) });
      changed();
    } else if (m.type === 'data') store.add(m.id, m.strings, m.buf, m.t);
    else if (m.type === 'ev') store.event(m.id, m.ev);
    else if (m.type === 'mark') { const k = store.mark(m.id, m); if (k) toast(k.text + ' added'); }
    else if (m.type === 'end') { const l = store.live(); if (l && l.id === m.id) finish(m.id, m.t).catch((x) => log('replay end: ' + x.message)); }
  });

  // ---- the viewer ----
  function open(id) {
    const r = store.get(id);
    if (!r) return false;
    showing = id;
    if (alive(viewer)) { viewer.webContents.send('rp:open'); viewer.show(); viewer.focus(); return true; }
    viewer = new BrowserWindow({ width: 1280, height: 800, minWidth: 860, minHeight: 540, title: 'Match Replay', backgroundColor: '#0d1013', show: false, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'viewer-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
    const w = viewer;
    w.removeMenu && process.platform !== 'darwin' && w.removeMenu();     // its keys (F8, Ctrl+0 ...) belong to the game window
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('page-title-updated', (e) => e.preventDefault());
    w.on('closed', () => { if (viewer === w) { viewer = null; showing = ''; } });
    w.once('ready-to-show', () => { if (!process.env.MMC_HIDDEN) w.show(); });
    w.loadFile(path.join(__dirname, 'viewer.html')).catch((e) => log('replay viewer: ' + e.message));
    return true;
  }
  const fromViewer = (e) => alive(viewer) && e.sender === viewer.webContents;
  const fromLauncher = (e) => { const w = launcherWin(); return alive(w) && e.sender === w.webContents; };
  const reveal = (id) => shell.showItemInFolder(path.join(store.root, id + '.mmr'));

  ipcMain.handle('rp', async (e, action, id, x) => {
    const v = fromViewer(e);
    if (!v && !fromLauncher(e)) return null;
    try {
      if (v) {                       // the viewer only ever touches the replay it shows
        if (action === 'load') {
          const r = store.get(showing);
          if (!r) return { error: 'This replay isn\'t on the disk any more.' };
          viewer.setTitle(r.title + ' · Match Replay');
          return { replay: r, colors: store.COLORS, data: await store.read(showing), theme: { on: cfg().themeOn !== false, accent: cfg().themeAccent } };
        }
        if (action === 'textures') return textures();
        if (action === 'marks') { const r = await store.change(id, { marks: x }); changed(); return r ? { marks: r.marks } : { error: 'Not saved: this replay was deleted.' }; }
        return null;
      }
      if (action === 'list') {
        const all = store.list(), l = store.live();
        return { replays: all, live: l ? { at: l.at, kills: l.kills, marks: l.marks.length } : null, bytes: all.filter((r) => !r.saved).reduce((s, r) => s + r.bytes, 0), limitBytes: limit() };
      }
      if (action === 'open') return { ok: open(id) };
      if (action === 'change') { const r = await store.change(id, { title: x && x.title, saved: x && x.saved }); return r ? { replay: r } : { error: 'This replay isn\'t there any more.' }; }
      if (action === 'delete') { if (showing === id && alive(viewer)) viewer.close(); return { ok: await store.remove(id) }; }
      if (action === 'show') { if (store.get(id)) reveal(id); return { ok: true }; }
      if (action === 'folder') { fs.mkdirSync(store.root, { recursive: true }); shell.openPath(store.root); return { ok: true }; }
    } catch (err) { log('replay ' + action + ': ' + err.message); return { error: 'That didn\'t work: ' + err.message }; }
    return null;
  });
  ipcMain.on('rp:library', (e) => { const w = gameWin(); if (alive(w) && e.sender === w.webContents) d.openLibrary(); });

  return {
    changed(key) { if (!on()) endLive(); if (key === 'replayDiskMB') store.enforce(limit()).then(changed, () => {}); },
    // the game window closed, or its page is loading again
    gameGone: endLive,
    idle: () => store.idle(),
    store, open, viewerWin: () => viewer,
  };
};
