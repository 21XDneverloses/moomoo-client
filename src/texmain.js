'use strict';
// Texture Packs (main process side): the 'mmc:tex' IPC the in-game menu and
// the launcher use, file pickers, and handing the active pack to the game.
//
// The game page gets the pack two ways:
//  - preload.js asks for it at page start ('mmc:tex-init') and hands it to
//    texpage.js; every change after that is sent live ('mmc:tex-files').
//  - the game's own image requests (moomoo.io/img/...) for a replaced texture
//    are answered with your file (Chromium's debugger protocol, Fetch domain,
//    the same way the game's script is patched). That covers the images the
//    game's stylesheet and HTML use, and is the fallback if the game's script
//    changed and the hooks in texpatch.js weren't found.
// Settings: texturePacks (on / off, default off), texturePack (the active pack's name).

const path = require('path');
const fs = require('fs');
const { store: makeStore, dataUrl, imageType, cleanName, upgradeOldBuiltin } = require('./texpacks');
const cat = require('./launcher/texcatalog');
const { gallery: makeGallery, plain } = require('./gallery');

module.exports = function texMain({ ipcMain, dialog, shell, app, cfg, set, gameWin, launcherWin, log, refetch, fetch: get }) {
  // the built-in pack ships in src/packs (read from app.asar like any other file)
  // "Existenz pack" (1.0.54): third-party community art, see src/packs/CREDITS.md
  const BUILTIN = 'MooMoo Client';
  const EXTRA_BUILTINS = ['Existenz pack'];
  const store = makeStore(path.join(app.getPath('userData'), 'texture-packs'),
    Object.fromEntries([BUILTIN, ...EXTRA_BUILTINS].map((n) => [n, path.join(__dirname, 'packs', n)])));
  let active = new Map();   // key -> Buffer of the active pack (only while on)
  const on = () => !!cfg().texturePacks && !cfg().plainMode;
  const activeName = () => (store.exists(cfg().texturePack) ? cfg().texturePack : '');

  // A pack copied from an older built-in one (editing the built-in pack makes "My Pack") keeps
  // that version's pictures, e.g. 1.0.50's boost pad that pointed a quarter off. A picture that is
  // still exactly an old built-in one is shown as today's built-in one (or the game's, if the
  // built-in pack no longer has it); anything the user drew or changed stays as it is.
  let oldBuiltin = null, builtinFiles = null;
  function upgradeOld(name, files) {
    if (name === BUILTIN) return files;
    if (!oldBuiltin) { try { oldBuiltin = require('./packs/old-builtin.json'); } catch (e) { oldBuiltin = {}; } }
    return upgradeOldBuiltin(files, () => builtinFiles || (builtinFiles = store.read(BUILTIN)), oldBuiltin);
  }
  function load() { active = on() && activeName() ? upgradeOld(activeName(), store.read(activeName())) : new Map(); }
  load();

  function state(extra) {
    return { enabled: !!cfg().texturePacks, plain: !!cfg().plainMode, active: activeName(), packs: store.list(),
      replaced: [...active.keys()], catalog: cat.CATEGORIES, labels: cat.LABELS, folder: store.root, ...extra };
  }
  const filesObj = (m) => { const o = {}; for (const [k, b] of m) o[k] = new Uint8Array(b.buffer, b.byteOffset, b.length); return o; };
  // tell the game page (live) and both menus (repaint)
  function push(diff) {
    const w = gameWin();
    if (w && !w.isDestroyed()) {
      if (diff === 'all') w.webContents.send('mmc:tex-files', filesObj(active), true);
      else if (diff) w.webContents.send('mmc:tex-files', diff, false);
    }
    if (refetch) try { refetch(); } catch { /* best effort */ }
    const s = state();
    for (const t of [gameWin(), launcherWin()]) if (t && !t.isDestroyed()) t.webContents.send('mmc:tex-changed', s);
  }
  // after the setting changed (on / off, or another pack picked)
  function settingChanged() { load(); push('all'); }
  function select(name) {
    set('texturePack', name || '');
    settingChanged();
  }
  // the pack edits go to: the active one, or a new "My Pack" (picked and switched on)
  function editPack() {
    let n = activeName();
    const off = !cfg().texturePacks;
    if (off) set('texturePacks', true);
    if (!n) { n = store.freeName('My Pack'); store.create(n); select(n); }
    // the built-in pack can't change: edit a copy of it
    else if (store.isBuiltin(n)) { n = store.copy(n, 'My Pack'); select(n); }
    else if (off) settingChanged();
    return n;
  }
  function putFile(key, buf) {
    const n = editPack();
    store.put(n, key, buf);
    load();
    push({ [key]: active.has(key) ? new Uint8Array(active.get(key)) : null });
  }
  function resetFile(key) {
    let n = activeName();
    if (!n) return;
    if (store.isBuiltin(n)) { n = store.copy(n, 'My Pack'); select(n); }
    store.remove(n, key);
    load();
    push({ [key]: null });
  }
  const zipFilter = [{ name: 'Texture pack (.zip)', extensions: ['zip'] }];
  const imgFilter = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }];
  const parentOf = (e) => { const { BrowserWindow } = require('electron'); return BrowserWindow.fromWebContents(e.sender) || undefined; };

  const actions = {
    state: () => state(),
    // the active pack's images, for the thumbnails
    thumbs: () => { const o = {}; for (const [k, b] of (activeName() ? store.read(activeName()) : new Map())) o[k] = dataUrl(b); return o; },
    // the game's own textures the app has kept (from the game page)
    defaults: () => { const o = {}; for (const [k, b] of store.readDefaults()) o[k] = dataUrl(b); return o; },
    missingDefaults: () => { const have = store.readDefaults(); return cat.ALL.filter((k) => !have.has(k)); },
    saveDefaults: (_e, map) => ({ saved: store.saveDefaults(map) }),
    enable: (_e, v) => { set('texturePacks', !!v); settingChanged(); return state(); },
    select: (_e, name) => { if (name && !store.exists(name)) throw new Error('No pack called ' + name + '.'); select(name); return state(); },
    create: (_e, name) => { const n = store.create(name || store.freeName('My Pack')); if (!cfg().texturePacks) set('texturePacks', true); select(n); return state({ msg: 'Made ' + n + '. Click a texture to replace it.' }); },
    rename: (_e, from, to) => { const n = store.rename(from, to); if (cfg().texturePack === from) set('texturePack', n); push(null); return state(); },
    remove: (_e, name) => { store.del(name); if (cfg().texturePack === name) select(''); else push(null); return state({ msg: 'Deleted ' + name + '.' }); },
    clear: () => { const n = activeName(); if (n) { store.clear(n); load(); push('all'); } return state({ msg: n ? 'Every texture in ' + n + ' is back to the game\'s.' : '' }); },
    set: (_e, key, bytes) => { putFile(key, Buffer.from(bytes)); return state({ msg: cat.label(key) + ' replaced.' }); },
    reset: (_e, key) => { resetFile(key); return state({ msg: cat.label(key) + ' is back to the game\'s.' }); },
    // several dropped files at once: by their file names (like the zip import)
    drop: (_e, list) => {
      let n = 0, skipped = 0;
      for (const f of list || []) {
        const key = f.key && cat.validKey(f.key) ? f.key : cat.keyFor(f.name);
        if (!key) { skipped++; continue; }
        try { putFile(key, Buffer.from(f.bytes)); n++; } catch { skipped++; }
      }
      return state({ msg: n ? n + ' texture' + (n === 1 ? '' : 's') + ' replaced' + (skipped ? ', ' + skipped + ' left out (name them like the game\'s files)' : '') + '.' : 'Drop an image on the texture it replaces, or name it like the game\'s file (hat_7.png).' });
    },
    pick: async (e, key) => {
      if (!cat.validKey(key)) throw new Error('Unknown texture.');
      const r = await dialog.showOpenDialog(parentOf(e), { title: 'Image for ' + cat.label(key), properties: ['openFile'], filters: imgFilter });
      if (r.canceled || !r.filePaths[0]) return state();
      putFile(key, fs.readFileSync(r.filePaths[0]));
      return state({ msg: cat.label(key) + ' replaced.' });
    },
    importBytes: (_e, name, bytes) => { const r = store.importZip(Buffer.from(bytes), name); if (!cfg().texturePacks) set('texturePacks', true); select(r.name); return state({ msg: importMsg(r) }); },
    import: async (e, folder) => {
      const r = await dialog.showOpenDialog(parentOf(e), folder
        ? { title: 'Import a texture pack folder', properties: ['openDirectory'] }
        : { title: 'Import a texture pack', properties: ['openFile'], filters: zipFilter });
      if (r.canceled || !r.filePaths[0]) return state();
      const p = r.filePaths[0];
      const res = folder ? store.importFolder(p) : store.importZip(fs.readFileSync(p), path.basename(p));
      if (!cfg().texturePacks) set('texturePacks', true);
      select(res.name);
      return state({ msg: importMsg(res) });
    },
    export: async (e, name) => {
      name = name || activeName();
      if (!store.exists(name)) throw new Error('Pick a pack first.');
      const r = await dialog.showSaveDialog(parentOf(e), { title: 'Export ' + name, defaultPath: path.join(app.getPath('downloads'), name + '.zip'), filters: zipFilter });
      if (r.canceled || !r.filePath) return state();
      fs.writeFileSync(r.filePath, store.exportZip(name));
      return state({ msg: 'Saved ' + path.basename(r.filePath) + '.' });
    },
    exportDefaults: async (e) => {
      const d = store.exportDefaults();
      if (!d.count) throw new Error('Open the game once first: the client keeps a copy of its textures while it runs.');
      const r = await dialog.showSaveDialog(parentOf(e), { title: 'Export the game\'s textures', defaultPath: path.join(app.getPath('downloads'), 'moomoo-default-textures.zip'), filters: zipFilter });
      if (r.canceled || !r.filePath) return state();
      fs.writeFileSync(r.filePath, d.zip);
      return state({ msg: 'Saved ' + d.count + ' textures to ' + path.basename(r.filePath) + '. Edit them and import the zip as a new pack.' });
    },
    open: (_e, name) => { const p = name && store.exists(name) ? store.dirOf(name) : store.root; shell.openPath(p); return state(); },
  };
  const importMsg = (r) => 'Imported ' + r.name + ': ' + r.added + ' texture' + (r.added === 1 ? '' : 's') + (r.skipped ? ', ' + r.skipped + ' file' + (r.skipped === 1 ? '' : 's') + ' left out (not a texture of the game\'s)' : '') + '.';

  // ---- the launcher's Gallery (gallery.js) ----
  // The online list sits next to the downloads. Test hook: MMC_GALLERY_URL=<address ending in />.
  const gal = makeGallery({ store, bundled: path.join(__dirname, 'gallery'), log,
    base: process.env.MMC_GALLERY_URL || 'https://raw.githubusercontent.com/21XDneverloses/moomoo-client-releases/main/gallery/',
    players: process.env.MMC_PLAYERS_URL || '',
    fetch: get || (() => Promise.reject(new Error('no network'))),
    onJob: (id, job) => { const w = launcherWin(); if (w && !w.isDestroyed()) w.webContents.send('mmc:gal', id, job); },
    // a new pack only shows up in the lists; an update of the pack in use shows in the game right away
    onInstalled: (name, updated) => { if (updated && name === activeName()) settingChanged(); else push(null); } });
  const galState = (extra) => ({ ...gal.list(), active: cfg().texturePacks ? activeName() : '', plain: !!cfg().plainMode, ...extra });
  const galName = (id) => { const i = gal.installed().get(id); if (!i) throw new Error('Install it first.'); return i.name; };
  const watched = new WeakSet();
  const galActions = {
    list: () => galState(),
    refresh: async () => { await gal.refresh(); return galState(); },
    cover: async (_e, id) => ({ url: await gal.cover(id) }),
    preview: async (e, id) => {
      // the launcher closed while a pack is open: don't keep its pictures
      if (!watched.has(e.sender)) { watched.add(e.sender); e.sender.once('destroyed', () => gal.closePreview()); }
      const files = await gal.preview(id);
      if (e.sender.isDestroyed()) gal.closePreview();
      return { files, labels: cat.LABELS, catalog: cat.CATEGORIES.map((c) => ({ id: c.id, label: c.label })) };
    },
    closePreview: () => { gal.closePreview(); return {}; },
    install: async (_e, id) => {
      const r = await gal.install(id);
      return galState({ msg: r.updated ? r.name + ' is up to date.' + (r.kept ? ' The textures you changed yourself stayed yours.' : '') : 'Installed ' + r.name + '. Click Use to play with it.' });
    },
    cancel: (_e, id) => { gal.cancel(id); return galState(); },
    use: (_e, id) => {
      const n = galName(id);
      if (!cfg().texturePacks) set('texturePacks', true);
      select(n);
      return galState({ msg: cfg().plainMode ? n + ' is picked, but Plain Mode is on, so the game keeps its own textures until you switch that off.' : 'Using ' + n + '.' });
    },
    remove: (_e, id) => {
      const n = galName(id), was = n === cfg().texturePack;
      store.del(n);
      if (was) select(''); else push(null);
      return galState({ msg: 'Removed ' + n + '.' + (was ? ' The game is back to its own textures.' : '') });
    },
    // ---- players' packs ----
    // the packs that can be shared, the ones you shared, and the maker name used last time
    shareInfo: async () => {
      const packs = store.list().filter((p) => !p.builtin && p.count).map((p) => { try { const s = gal.shareable(p.name); return { name: p.name, count: s.files.size, left: s.left }; } catch (e) { return { name: p.name, why: e.message }; } });
      let mine = [], mineError = '';
      try { mine = await gal.mine(); } catch (e) { mineError = plain(e); }
      return { packs, mine, mineError, author: gal.author(), active: activeName() };
    },
    // its pictures: the page makes the cover (and PNGs of the other kinds)
    shareFiles: (_e, name) => { const o = {}; for (const [k, b] of gal.shareable(name).files) o[k] = dataUrl(b); return { files: o }; },
    share: async (_e, o) => { await gal.share(o || {}); return { ok: true }; },
    unshare: async (_e, id) => { await gal.unshare(id); return galState(); },
    report: async (_e, id) => { await gal.report(id); return galState({ msg: 'Reported. Thank you, it will be looked at.' }); },
    checker: async (_e, code) => { await gal.setChecker(code); return galState(); },
    approve: async (_e, id) => { await gal.review(id, 'approve'); return galState(); },
    reject: async (_e, id, note) => { await gal.review(id, 'reject', note); return galState(); },
    takedown: async (_e, id, note) => { await gal.review(id, 'takedown', note); return galState(); },
  };
  ipcMain.handle('mmc:gal', async (e, action, id, more) => {
    const fn = Object.prototype.hasOwnProperty.call(galActions, action) ? galActions[action] : null;
    if (!fn) return { error: 'Unknown action.' };
    try { return await fn(e, id, more); } catch (err) {
      if (err && err.name === 'AbortError') return { cancelled: true };
      log('gallery ' + action + ' failed: ' + (err && err.message));
      return { error: plain(err) };
    }
  });

  ipcMain.handle('mmc:tex', async (e, action, ...args) => {
    const fn = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
    if (!fn) return state({ error: 'Unknown action.' });
    try { return await fn(e, ...args); } catch (err) {
      log('texture-packs ' + action + ' failed: ' + (err && err.message));
      return state({ error: (err && err.message) || 'That didn\'t work.' });
    }
  });
  // the page asks at start: the active pack (empty when off)
  ipcMain.on('mmc:tex-init', (e) => { e.returnValue = { on: on(), files: filesObj(active) }; });

  // ---- the game's image requests ----
  const PATTERNS = ['https://moomoo.io/img/*', 'https://sandbox.moomoo.io/img/*'].map((urlPattern) => ({ urlPattern, requestStage: 'Request' }));
  // only catch the game's image requests when the pack has image files (the built-in
  // pack only has drawn buildings: those never go through the network)
  const wanted = () => on() && [...active.keys()].some((k) => !cat.drawn(k));
  // -> true if it answered the request
  async function onImage(dbg, p) {
    let u;
    try { u = new URL(p.request.url); } catch { return false; }
    if (!/^\/img\//.test(u.pathname) || u.searchParams.has('mmc') || !active.size) return false;
    const key = decodeURIComponent(u.pathname.slice(5)).toLowerCase();
    const b = active.get(key);
    if (!b) return false;
    await dbg.sendCommand('Fetch.fulfillRequest', {
      requestId: p.requestId, responseCode: 200,
      responseHeaders: [{ name: 'content-type', value: imageType(b) || 'image/png' }, { name: 'cache-control', value: 'no-store' }],
      body: b.toString('base64'),
    });
    return true;
  }
  log(`texture-packs ${on() ? 'on' : 'off'} pack=${activeName() || '-'} files=${active.size} packs=${store.list().length}`);
  return { PATTERNS, wanted, onImage, settingChanged, store, state, cleanName, gallery: gal };
};
