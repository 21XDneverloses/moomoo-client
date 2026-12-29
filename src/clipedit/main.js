'use strict';
// The clip editor, the app's side: its window, the match data of a clip, and
// making the finished video. The original clip is never changed.
const path = require('path');
const fs = require('fs');
const ED = require('./edit');
const TURNS = require('./turns');
const looks = require('../looks');
const { work } = require('../replay/store');

const STRIP = 8, REDRAW_FPS = 60, VIDEO_FPS = 120;       // px under the picture (shoot.js); the most frames a second
const even = (v) => Math.max(2, Math.round(v / 2) * 2);

module.exports = function setup(d) {
  const { ipcMain, BrowserWindow, session, cfg, log, lib, urlOf, textures, inMatch, launcherWin, changedClips, enforce } = d;
  let win = null, showing = null, job = null, made = null;
  const alive = (w) => !!(w && !w.isDestroyed());
  const clip = () => showing && ['killclipper', 'saved'].map((l) => ({ l, c: lib.get(l, showing) })).find((x) => x.c) || null;      // (it may have been moved)

  function open(l, id) {
    const c = lib.get(l, id);
    if (c && c.type === 'reel') return { error: 'Change a reel in the highlight reel window, then save it again.' };
    if (!c || c.type === 'session') return { error: 'Live sessions can\'t be edited. Save a clip of the moment instead.' };
    if (job) { if (alive(win)) { win.show(); win.focus(); } return { error: 'An edit is still being saved.' }; }
    showing = id; made = null;
    if (alive(win)) { win.webContents.send('ce:open'); win.show(); win.focus(); return { ok: true }; }
    win = new BrowserWindow({ width: 1280, height: 820, minWidth: 900, minHeight: 600, title: 'Clip Editor', backgroundColor: '#0d1013', show: false, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
    const w = win;
    if (process.platform !== 'darwin') w.removeMenu();
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('page-title-updated', (e) => e.preventDefault());
    w.on('closed', () => { if (win === w) { win = null; showing = null; if (job) job.cancel(); } });
    w.once('ready-to-show', () => { if (!process.env.MMC_HIDDEN) w.show(); });
    w.loadFile(path.join(__dirname, 'editor.html')).catch((e) => log('clip editor: ' + e.message));
    return { ok: true };
  }

  // The clip's part of the match, unpacked (in a worker), or null
  async function matchOf(l, c) {
    if (!c.match) return null;
    try { return Buffer.from((await work({ read: lib.dataOf(l, c.id) })).data); } catch (e) { log('clip editor match data: ' + e.message); return null; }
  }
  // The same moments without any mods in the picture, if the clip has them: { file, url, offMs }
  function cleanOf(l, c) {
    const x = c.clean, file = path.join(lib.dir(l), c.id + '.clean.mp4');
    return x && Number.isFinite(x.offMs) && fs.existsSync(file) ? { file, offMs: x.offMs, url: urlOf(l, c.id).replace(/\.mp4$/, '.clean.mp4') } : null;
  }
  const wasOf = (c) => c.match.mods || ED.modsOf(cfg());      // the mods in the recording (clips from before 1.0.70 don't say)
  // The colours in the recording. Clips from before themes don't say: those were
  // made with your own look, which is kept aside while a theme is on.
  const lookOf = (c) => looks.pick(c.match.look || (cfg().look ? cfg().lookBackup : null));
  const stageLoad = (data, plan, c) => ({ was: ED.settingsOf(wasOf(c), cfg()), over: plan.over, from: c.match.fromMs, to: c.match.toMs, data, sets: textures() || {}, cfg: { ...cfg(), ...lookOf(c), ...plan.set } });

  // ---- the finished video ----
  const hidden = (more, partition) => new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, focusable: false, transparent: true, backgroundColor: '#00000000', title: 'Killclipper', ...more,
    webPreferences: { session: session.fromPartition(partition), backgroundThrottling: false, nodeIntegration: true, contextIsolation: false, sandbox: false, spellcheck: false, ...(more && more.webPreferences) } });

  // A window nobody sees that draws the match again. -> { frame(ms) -> { data, width, height }, close() }
  async function camera(c, data, plan, from, to, view, W, H, turns) {
    // No window can be larger than the screen, so it is a small one with 2 to 4 pixels to each of its points.
    let k = 1; while (k < 4 && (W / k > 1000 || H / k > 600)) k++;
    const w = hidden({ width: Math.ceil(W / k), height: Math.ceil((H + STRIP) / k), useContentSize: true, frame: false, webPreferences: { offscreen: { deviceScaleFactor: k } } }, 'clip-editor-shoot');
    const wc = w.webContents;
    let n = 0, want = null, tell = {};
    let gaps = null;        // what to fill in the recording, of the newest frame
    const on = (e, what, x) => { if (w.isDestroyed() || e.sender !== wc) return; if (what === 'holes') { gaps = x; if (want && want.shot) want.shot(); } else if (tell[what]) tell[what](); };
    const heard = (what, ms = 30000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('the match could not be drawn (' + what + ')')), ms); tell[what] = () => { clearTimeout(t); res(); }; });
    const close = () => { ipcMain.removeListener('ce:shoot', on); if (!w.isDestroyed()) w.destroy(); };
    ipcMain.on('ce:shoot', on);
    wc.on('paint', (_e, _dirty, image) => {
      if (!want) return;
      const { width, height } = image.getSize();
      if (width < W || height < H + STRIP) { want.size = `${width}x${height}`; return; }
      const b = image.toBitmap(), stride = b.length / height, row = (H + STRIP / 2 + 1) * stride;
      let got = 0; for (let i = 0; i < 16; i++) if (b[row + Math.floor((i + 0.5) * W / 16) * 4 + 1] > 127) got |= 1 << i;
      if (got !== want.n) return;
      const r = want, data = Buffer.from(b.subarray(0, stride * H));
      r.shot = () => { if (!gaps || gaps.n !== r.n || want !== r) return; want = null; clearTimeout(r.timer); clearInterval(r.poke); r.res({ data, width: W, height: H, stride, holes: gaps.holes }); };
      r.shot();
    });
    try {
      const ready = heard('ready');
      wc.setFrameRate(240);
      await w.loadFile(path.join(__dirname, 'shoot.html')); await ready;
      wc.setZoomFactor(Math.max(0.25, W / view.w / k));
      await new Promise((r) => setTimeout(r, 150));        // (the page lays itself out at the new size)
      const loaded = heard('loaded'); wc.send('ce:load', { strip: STRIP, w: W, h: H, stage: { ...stageLoad(data, plan, c), turns } }); await loaded;
      const times = []; for (let t = from; t < to + 500; t += 500) times.push(Math.min(t, to));
      const warm = heard('warm', 60000); wc.send('ce:warm', times.slice(0, 200)); await warm;
    } catch (e) { close(); throw e; }
    let chain = Promise.resolve();
    const frame = (ms) => new Promise((res, rej) => {
      n = n % 65535 + 1; let waited = 0;      // (a busy graphics card can lose one: it is asked for again)
      want = { n, res, timer: setTimeout(() => { const s = want && want.size; clearInterval(want && want.poke); want = null; rej(new Error('a picture did not arrive' + (s ? ' (' + s + ')' : ''))); }, 45000), poke: setInterval(() => { if (w.isDestroyed()) return; wc.invalidate(); if (++waited % 12 === 0 && want) wc.send('ce:shoot', want.n, ms); }, 250) };
      wc.send('ce:shoot', n, ms);
    });
    return { frame: (ms) => { const p = chain.then(() => frame(ms)); chain = p.catch(() => {}); return p; }, close };
  }

  async function save(e, raw) {
    const at = clip(); if (!at) return { error: 'That clip is gone.' };
    if (job) return { error: 'An edit is already being saved.' };
    if (inMatch()) return { error: 'Leave your match first. Saving an edit uses the graphics card.' };
    const { l, c } = at, edit = ED.clean(raw, c.durMs);
    if (!edit) return { error: 'There is nothing left in this edit.' };
    const src = lib.fileOf(l, c.id), to = path.join(lib.dir('killclipper'), `edit-${Date.now()}.mp4`);
    let cam = null, w = null, listen = null;
    job = { cancelled: false, cancel() { this.cancelled = true; if (alive(w)) w.webContents.send('ce:cancel'); } };
    const ses = session.fromPartition('clip-editor-export');
    ses.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !/^(file|devtools|blob|data):/.test(r.url) }));
    try {
      const W = even(c.w), H = even(c.h);
      const plan = edit.redraw && c.match ? ED.plan(edit.mods, wasOf(c), cfg(), !!cleanOf(l, c)) : null;
      if (plan && plan.how === 'video') edit.redraw = false;
      if (edit.redraw) {
        const data = await matchOf(l, c); if (!data) return { error: 'This clip has no match data, so its mods can\'t be changed.' };
        const used = edit.pieces;
        const view = await viewOf(data, c);
        cam = await camera(c, data, plan, Math.max(0, c.match.fromMs + Math.min(...used.map((p) => p.from))), Math.max(0, c.match.fromMs + Math.max(...used.map((p) => p.to))), view, W, H, TURNS.clean(raw.turns));
      }
      if (job.cancelled) return { cancelled: true };
      const fps = edit.redraw ? REDRAW_FPS : Math.min(VIDEO_FPS, Math.max(15, Math.round(c.fps) || 60));
      const r = await new Promise((resolve, reject) => {
        w = hidden({}, 'clip-editor-export');
        let timer = 0; const tick = () => { clearTimeout(timer); timer = setTimeout(() => reject(new Error('saving got stuck')), 60000); };
        listen = (ev, what, x) => {
          if (!alive(w) || ev.sender !== w.webContents) return;
          tick();
          if (what === 'ready') w.webContents.send('ce:export', { from: src, to, edit, over: !!(plan && plan.over), clean: plan && plan.how === 'clean' ? cleanOf(l, c) : null, width: W, height: H, fps, ways: process.env.MMC_KC_WAYS ? process.env.MMC_KC_WAYS.split(',') : undefined });
          else if (what === 'progress') { w.webContents.send('ce:hold', !!inMatch()); if (alive(win)) win.webContents.send('ce:progress', x); }
          else { clearTimeout(timer); if (what === 'done') resolve(x); else reject(new Error(x)); }
        };
        ipcMain.on('ce:export', listen); tick();
        job.frame = (ev, ms) => (cam && alive(w) && ev.sender === w.webContents ? cam.frame(c.match.fromMs + ms - ED.LAG) : null);
        w.webContents.on('render-process-gone', () => reject(new Error('saving stopped')));
        w.loadFile(path.join(__dirname, 'export.html')).catch(reject);
      });
      const main = ED.total(edit) / 2;
      const n = await lib.add({ ...c, title: (c.title.replace(/ \(edited\)$/, '').slice(0, 70)) + ' (edited)', at: Date.now(), durMs: r.durMs, atMs: main, events: [], w: r.width, h: r.height, fps: r.fps, codec: r.codec, dropped: 0 }, to, r.bytes);
      log(`clip editor saved ${edit.redraw ? (plan.how === 'clean' ? 'mods over clean video' : plan.over ? 'mods over video' : 'redrawn') : 'video'} ${r.width}x${r.height} ${r.fps}fps ${(r.durMs / 1000).toFixed(1)}s in ${(r.took / 1000).toFixed(1)}s by ${r.by} ms a frame: ${r.spent}${r.why.length ? ' (' + r.why.join('; ') + ')' : ''}`);
      const named = await lib.rename('killclipper', n.id, n.title).catch(() => null) || n;
      if (l === 'saved') await lib.move('killclipper', n.id);       // an edit of a kept clip is kept too
      else await enforce(n.id);
      made = n.id; changedClips();
      return { ok: true, title: named.title, bytes: r.bytes, saved: l === 'saved' };
    } catch (err) {
      await fs.promises.rm(to, { force: true }).catch(() => {});
      if (job.cancelled) return { cancelled: true };
      log('clip editor failed: ' + err.message);
      return { error: err.code === 'ENOSPC' || /ENOSPC/.test(err.message) ? 'The disk is full.' : 'The video could not be made (' + err.message + ').' };
    } finally { if (listen) ipcMain.removeListener('ce:export', listen); if (alive(w)) w.destroy(); if (cam) cam.close(); job = null; }
  }
  // The game window's size when the clip was recorded (the mods place themselves by it)
  async function viewOf(data, c) {
    const { parse, OP, LEN, EACH } = require('../replay/engine'); let v = null;
    for (const p of parse(data)) for (let i = 0, x = p.data; i + 1 < x.length;) { const op = x[i], n = EACH[op] ? x[i + 2] * EACH[op] + 1 : LEN[op]; if (!(n >= 0)) break; if (op === OP.VIEW && (!v || x[i + 1] <= Math.max(0, c.match.fromMs) + 500) && x[i + 2] > 0 && x[i + 3] > 0) v = { w: x[i + 2], h: x[i + 3] }; i += 2 + n; }
    return v || { w: c.w, h: c.h };
  }

  ipcMain.handle('ce:frame', (e, ms) => (job && job.frame && Number.isFinite(ms) ? job.frame(e, ms) : null));
  ipcMain.handle('ce', async (e, action, x) => {
    if (!alive(win) || e.sender !== win.webContents) return null;
    try {
      if (action === 'load') {
        const at = clip(); if (!at) return { error: 'That clip is gone.' };
        const { l, c } = at, data = await matchOf(l, c);
        win.setTitle(c.title + ' · Clip Editor');
        return { clip: { id: c.id, title: c.title, durMs: c.durMs, w: c.w, h: c.h, fps: c.fps, atMs: c.atMs, match: data ? c.match : null, clean: data ? cleanOf(l, c) : null, view: data ? await viewOf(data, c) : null }, url: urlOf(l, c.id), mods: data ? wasOf(c) : ED.modsOf(cfg()), cfg: cfg(), stage: data ? stageLoad(data, { set: ED.settingsOf(wasOf(c), cfg()), over: null }, c) : null, theme: { on: cfg().themeOn !== false, accent: cfg().themeAccent } };
      }
      if (action === 'export') return await save(e, x);
      if (action === 'cancel') { if (job) job.cancel(); return { ok: true }; }
      if (action === 'show') { const l = made && ['killclipper', 'saved'].find((n) => lib.get(n, made)); if (l) d.reveal(lib.fileOf(l, made)); return { ok: !!l }; }
    } catch (err) { log('clip editor ' + action + ': ' + err.message); return { error: 'That didn\'t work: ' + err.message }; }
    return null;
  });
  return { open, win: () => win, busy: () => !!job, close() { if (alive(win)) win.close(); } };
};
