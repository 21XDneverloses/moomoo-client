'use strict';
// Match Replay, the app's side: writes what the game page recorded (record.js)
// to disk, and opens the viewer window. Replays stay on this computer.
const path = require('path');
const fs = require('fs');
const { createStore } = require('./store');

const TEMP_KEEP = 3;         // matches recorded only for clips: the newest ones, until their clips have their part
const MIN_MS = 10000;        // shorter lives without a kill or a marker aren't kept

module.exports = function setup(d) {
  const { ipcMain, BrowserWindow, shell, app, cfg, log, gameWin, launcherWin, sandbox, textures } = d;
  const store = createStore(path.join(app.getPath('userData'), 'replays'), log);
  // Match Replay off, Killclipper on: matches are still written down, only until the
  // clips have their part of them (for the clip editor). Never listed.
  const temp = createStore(path.join(app.getPath('userData'), 'replays-temp'), log);
  let cur = store;                      // where the match that runs now goes
  const recent = [];                    // [{ id, st, wall }], newest last
  const pins = new Map();               // match id -> clips still being cut from it
  let viewer = null, showing = '';
  const alive = (w) => !!(w && !w.isDestroyed());
  const on = () => !!cfg().replayOn && !cfg().plainMode;
  const forClips = () => !!cfg().killclipper && cfg().kcMods !== false && !cfg().plainMode;
  const changed = () => { const w = launcherWin(); if (alive(w)) w.webContents.send('mmc:rp-changed'); };
  const toast = (text, bad) => { const w = gameWin(); if (alive(w)) w.webContents.send('mmc:rp-toast', text, !!bad); };
  const server = () => { try { return new URL(gameWin().webContents.getURL()).searchParams.get('server') || ''; } catch { return ''; } };
  const auto = () => ({ on: !!cfg().replayAuto, who: cfg().replayAutoWho || 'all', hide: String(cfg().replayAutoHide || '') });      // the viewer's automatic markers (moments.js)
  const limit = () => Math.max(10, Number(cfg().replayDiskMB) || 100) * 1e6;

  async function finish(id, t) {
    if (cur !== store) {
      await temp.end(id, t);
      for (const r of temp.list().sort((a, b) => b.at - a.at).slice(TEMP_KEEP)) if (!pins.get(r.id)) await temp.remove(r.id);
      return;
    }
    const held = !!pins.get(id);
    const r = await store.end(id, t, held ? 0 : MIN_MS);
    if (r && held && r.durMs < MIN_MS && !r.marks.length && !r.kills) {          // too short to keep, but a clip needs it first
      for (let i = 0; pins.get(id) && i < 60; i++) await new Promise((x) => setTimeout(x, 500));
      await store.remove(id); changed(); return;
    }
    if (r) {
      log(`replay saved ${(r.durMs / 1000).toFixed(0)}s ${(r.bytes / 1e6).toFixed(2)}MB kills=${r.kills} markers=${r.marks.length}${r.failed ? ' FAILED ' + r.failed.message : ''}`);
      if (r.failed) toast('Part of the replay could not be saved: ' + (r.failed.code === 'ENOSPC' ? 'the disk is full' : r.failed.message), true);
      delete r.failed;
      const gone = await store.enforce(limit(), r.id);
      if (gone.length) log(`replay limit: deleted ${gone.length} oldest`);
    }
    changed();
  }
  const endLive = () => { const l = cur.live(); if (l) finish(l.id, l.durMs).catch((e) => log('replay end: ' + e.message)); };

  ipcMain.on('mmc:rp', (e, m) => {
    const w = gameWin();
    if (!alive(w) || e.sender !== w.webContents || !m) return;
    if (m.type === 'nomark') { if (on()) toast('No match is being recorded right now', true); return; }
    if (m.type === 'start') {
      endLive();
      if (!on() && !forClips()) return;
      const at = new Date();
      cur = on() ? store : temp;
      recent.push({ id: m.id, st: cur, wall: Math.abs(Number(m.wall) - at) < 5000 ? Number(m.wall) : +at }); if (recent.length > 6) recent.shift();
      cur.start(m.id, { name: m.name, server: server(), map: sandbox() ? 'Sandbox' : 'moomoo.io', title: 'Match ' + at.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) });
      changed();
    } else if (m.type === 'data') cur.add(m.id, m.strings, m.buf, m.t);
    else if (m.type === 'ev') cur.event(m.id, m.ev);
    else if (m.type === 'mark') { const k = cur.mark(m.id, m); if (k) toast(k.text + ' added'); }
    else if (m.type === 'end') { const l = cur.live(); if (l && l.id === m.id) finish(m.id, m.t).catch((x) => log('replay end: ' + x.message)); }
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
          return { replay: r, auto: auto(), colors: store.COLORS, data: await store.read(showing), theme: { on: cfg().themeOn !== false, accent: cfg().themeAccent } };
        }
        if (action === 'textures') return textures();
        if (action === 'marks') { const r = await store.change(id, { marks: x }); changed(); return r ? { marks: r.marks } : { error: 'Not saved: this replay was deleted.' }; }
        if (action === 'auto') { if (x && typeof x.on === 'boolean') d.set('replayAuto', x.on); if (x && typeof x.who === 'string') d.set('replayAutoWho', x.who); if (x && typeof x.hide === 'string') d.set('replayAutoHide', x.hide); return auto(); }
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

  // ---- a clip's part of a match (killclipper/main.js) ----
  const matchAt = (wall) => recent.filter((r) => r.wall <= wall + 200).pop() || null;
  // A clip is coming with this moment (time of day) in it -> release()
  function pin(wall) {
    const r = matchAt(wall); if (!r) return () => {};
    pins.set(r.id, (pins.get(r.id) || 0) + 1);
    let held = true; const free = () => { if (!held) return; held = false; const n = pins.get(r.id) - 1; if (n > 0) pins.set(r.id, n); else pins.delete(r.id); };
    setTimeout(free, 60000).unref();
    return free;
  }
  // -> { fromMs, toMs }: where the clip is in the match data written to `to`, or null
  async function cut(wall, from, till, to) {
    const r = matchAt(wall); if (!r) return null;
    const fromMs = Math.round(from - r.wall), toMs = Math.round(till - r.wall);
    // the last seconds are still on their way from the game page
    for (let i = 0; i < 12; i++) { const l = r.st.live(); if (!l || l.id !== r.id || l.durMs >= toMs) break; await new Promise((x) => setTimeout(x, 400)); }
    await r.st.slice(r.id, to, toMs);
    return { fromMs, toMs };
  }

  return {
    pin, cut, textures,
    changed(key) { if (key === 'replayOn' || !(on() || forClips())) endLive(); if (key.startsWith('replayAuto')) { if (alive(viewer)) viewer.webContents.send('rp:auto', auto()); return; } if (key === 'replayDiskMB') store.enforce(limit()).then(changed, () => {}); },
    // the game window closed, or its page is loading again
    gameGone: endLive,
    idle: () => store.idle(),
    store, open, viewerWin: () => viewer,
  };
};
