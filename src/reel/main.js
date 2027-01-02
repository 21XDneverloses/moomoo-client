'use strict';
// Highlight reel, the app's side: its window, the clips and the song it may use,
// remembering the reel, and saving it as a video. Nothing is loaded and nothing
// runs until the window is opened.
const path = require('path'), fs = require('fs');
const { Worker } = require('worker_threads');
const createSongs = require('./songs');
const createLyrics = require('./lyrics'), createAi = require('./ai'), createPre = require('./pre');
const P = require('./plan');
const { read } = require('../killclipper/mp4read');
const LIBS = ['killclipper', 'saved'];

module.exports = function setup(d) {
  const { app, ipcMain, BrowserWindow, session, dialog, shell, clipboard, cfg, log, lib, urlOf, base, inMatch, changedClips } = d;
  const root = path.join(app.getPath('userData'), 'reels'), file = path.join(root, 'reel.json'), songDir = path.join(root, 'songs');
  let win = null, job = null, made = null, songs = null, quitting = false, song = null, known = new Map(), checked = new Map(), writing = Promise.resolve();
  const aims = new Map(); let aiming = null;
  // What was found out about each clip is kept, so only new clips are read when the window opens again.
  const memo = path.join(root, 'clips.json'); let memoed = false;
  function recall() { if (memoed) return; memoed = true; try { const m = JSON.parse(fs.readFileSync(memo, 'utf8')); if (m.v !== 1) return; for (const [k, x] of m.checked) if (Number.isFinite(x.fps)) checked.set(k, x); for (const [k, x] of m.aims) aims.set(k, x); } catch { /* the first time */ } }
  function remind() { const ids = new Set(known.keys()), one = (k) => k.split(':')[0], m = { v: 1, checked: [...checked].filter(([k, x]) => !x.bad && ids.has(one(k))), aims: [...aims].filter(([k]) => ids.has(k)) }; fs.promises.mkdir(root, { recursive: true }).then(() => fs.promises.writeFile(memo, JSON.stringify(m))).catch((e) => log('reel clips.json: ' + e.message)); }
  const lyrics = createLyrics({ dir: path.join(app.getPath('userData'), 'speech'), log, fetch: (u, o) => require('electron').net.fetch(u, o), fork: (f) => require('electron').utilityProcess.fork(f, [], { serviceName: 'MooMoo Client lyrics' }), ...(d.lyrics || {}) });
  const ai = createAi({ log });
  const alive = (w) => !!(w && !w.isDestroyed()), tell = (what, x) => { if (alive(win)) win.webContents.send('reel', what, x); };
  const pre = createPre({ dir: path.join(root, 'pre'), BrowserWindow, session, ipcMain, log, known: (id) => known.has(id) || !!where(id), fileOf: (id, clean) => { const at = where(id); return at && (clean ? lib.cleanOf(at.l, id) : lib.fileOf(at.l, id)); }, hold: () => !!inMatch() || !!job, tell: (w, x) => tell(w, x) });
  const hz = () => { try { return Math.round(require('electron').screen.getDisplayMatching(win.getBounds()).displayFrequency) || 60; } catch { return 60; } };
  const songUrl = (f) => `${base}reel/song/${f}`;
  const where = (id) => { for (const l of LIBS) { const c = lib.get(l, id); if (c) return { l, c }; } return null; };

  function open() {
    if (!cfg().reelOn) return { error: 'Highlight reels are switched off.' };
    if (alive(win)) { win.show(); win.focus(); return { ok: true }; }
    songs = createSongs({ dir: songDir });
    fs.promises.readdir(root).then((l) => { for (const f of l) if (!job && /^part-/.test(f)) fs.promises.rm(path.join(root, f), { force: true }).catch(() => {}); }, () => {});      // left by a crash
    const w = win = new BrowserWindow({ width: 1320, height: 860, minWidth: 980, minHeight: 640, title: 'Highlight Reel', backgroundColor: '#0d1013', show: false, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' } });
    if (process.platform !== 'darwin') w.removeMenu();
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('page-title-updated', (e) => e.preventDefault());
    w.on('close', (e) => { if (job && !job.cancelled && !quitting) { e.preventDefault(); w.show(); tell('closing'); } });       // asks first
    w.on('closed', () => { if (win !== w) return; win = null; if (job) job.cancel(); lyrics.cancel(); ai.end(); pre.end(); if (aiming) aiming.stop(); const s = songs, keep = song && song.file; writing.then(() => { if (!alive(win) && !job) s.sweep(keep); }); known = new Map(); });
    w.once('ready-to-show', () => { if (!process.env.MMC_HIDDEN) w.show(); });
    w.loadFile(path.join(__dirname, 'reel.html')).catch((e) => log('reel: ' + e.message));
    return { ok: true };
  }
  app.on('before-quit', () => { quitting = true; if (job) job.cancel(); lyrics.cancel(); ai.end(); pre.end(); });

  // The clips that can be in a reel. What a file says about itself wins over the list; unreadable ones are left out.
  async function clips() {
    recall(); const out = [], bad = [], all = LIBS.flatMap((l) => lib.list()[l].filter((c) => c.type !== 'reel').map((c) => [l, c])); let next = 0;
    const look = async () => { while (next < all.length) { const [l, c] = all[next++], key = c.id + ':' + c.bytes; let x = checked.get(key); if (x) continue;
        x = { durMs: c.durMs, w: c.w, h: c.h, fps: c.fps || 0 };
        if (c.type !== 'session' || !c.durMs || !c.w) try { const r = await read(lib.fileOf(l, c.id)), S = r.samples; if (S.length < 2) throw new Error('empty'); const ts = S.map((s) => s.ts); x = { durMs: Math.round((ts.reduce((a, b) => Math.max(a, b), 0) - ts[0]) / 1000), w: r.width, h: r.height }; x.fps = Math.round((S.length - 1) * 1000 / Math.max(1, x.durMs)); } catch (e) { x = { bad: true }; log(`reel: "${c.id}" can't be read (${e.message})`); }
        checked.set(key, x);
    } }; await Promise.all([look(), look(), look(), look()]);
    for (const [l, c] of all) {
      const x = checked.get(c.id + ':' + c.bytes);
      if (x.bad || !(x.durMs > 0)) { bad.push(c.title); continue; }
      const kills = c.events && c.events.length ? c.events.filter((e) => e.type === 'kill').map((e) => e.atMs + P.SHOWS_LATE) : c.type === 'kill' && !/\(edited\)$/.test(c.title) ? [c.atMs + P.SHOWS_LATE] : [];
      const ev = (c.events || []).filter((e) => e.type === 'kill'), pure = c.clean && Number.isFinite(c.clean.offMs) && fs.existsSync(lib.cleanOf(l, c.id));
      out.push({ victim: c.victim || '', who: ev.map((e) => ({ at: e.atMs + P.SHOWS_LATE, victim: e.victim || '' })), clean: pure ? { offMs: c.clean.offMs, url: urlOf(l, c.id).replace(/\.mp4$/, '.clean.mp4') } : null, id: c.id, lib: l, title: c.title, type: c.type, at: c.at, method: c.method, streak: c.streak, atMs: c.type === 'manual' ? Math.max(0, x.durMs - 2500) : c.atMs, kills, ...x, url: urlOf(l, c.id), pic: urlOf(l, c.id).replace(/\.mp4$/, '.jpg') });
    }
    known = new Map(out.map((c) => [c.id, c])); return { clips: out, bad };
  }
  // Where the enemies were, from the clips' match data (aim.js), one clip after the other in a thread of its own; the page hears of each.
  function aim(first) {
    if (aiming) return aiming.all; const jobs = [];
    for (const c of known.values()) { const at = where(c.id); if (!at || !at.c.match || !c.kills.length) continue; const key = 'e' + c.kills.join(); const old = aims.get(c.id); if (old && old.key === key) { tell('aim', { id: c.id, aim: old.aim }); continue; } jobs.push({ id: c.id, key, file: lib.dataOf(at.l, c.id), fromMs: Number(at.c.match.fromMs) || 0, kills: c.kills, w: c.w, h: c.h }); }
    if (!jobs.length) { remind(); return Promise.resolve(); } const rank = new Map((Array.isArray(first) ? first : []).map((id, i) => [id, i])); jobs.sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 1e9) - (rank.has(b.id) ? rank.get(b.id) : 1e9) || (known.get(b.id).at || 0) - (known.get(a.id).at || 0));
    const w = new Worker(path.join(__dirname, 'aim.js'), { workerData: { mmcReel: true, jobs } }), t0 = Date.now(); let n = 0;
    const all = new Promise((res) => { w.on('message', (m) => { const j = jobs.find((x) => x.id === m.id); if (m.aim) n++; aims.set(m.id, { key: j.key, aim: m.aim }); tell('aim', m); }); w.on('error', (e) => log('reel match data: ' + e.message)); w.on('exit', () => { aiming = null; if (jobs.every((j) => aims.has(j.id))) remind(); log(`reel match data: ${n} of ${jobs.length} clips in ${Date.now() - t0} ms`); res(); }); });
    aiming = { all, stop: () => w.terminate() }; return all;
  }
  const saved = async () => { try { return JSON.parse(await fs.promises.readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('reel.json unreadable: ' + e.message); return {}; } };
  // The song with its beats, as the page worked them out: only numbers get through.
  function cleanSong(s) {
    if (!s || typeof s.file !== 'string' || !/^[\w-]{1,60}\.song$/.test(s.file) || !s.beat || !Array.isArray(s.beat.beats)) return null;
    const t = (v, n = 160) => String(v == null ? '' : v).slice(0, n), b = s.beat, nums = (a, max) => (Array.isArray(a) ? a : []).slice(0, max).map(Number).filter(Number.isFinite), beats = nums(b.beats, 20000);
    if (beats.length < 4 || beats.some((v, i) => i && v <= beats[i - 1])) return null;
    let words = P.cleanLyrics(s.lyrics); if (words && s.timed !== 2) words = words.map((x) => ({ ...x, t: Math.max(0, x.t - 300), to: Math.max(1, x.to - 200), at: x.at.map((v) => Math.max(0, v - 200)) }));      // written by the first version, which was late
    return { ...(words ? { lyrics: words, timed: 2 } : {}), file: s.file, title: t(s.title), by: t(s.by), licence: t(s.licence, 40), note: t(s.note), page: /^https:\/\//.test(s.page) ? t(s.page, 500) : '', from: t(s.from, 40), beat: { durMs: Number(b.durMs) || beats[beats.length - 1], bpm: Number(b.bpm) || 120, sure: !!b.sure, silent: !!b.silent, strong: Math.min(3, Math.max(0, Math.round(Number(b.strong) || 0))), beats, energy: nums(b.energy, 20000), peaks: nums(b.peaks, 2000) } };
  }
  function keep(x) {
    const s = x && x.song ? cleanSong(x.song) : null; if (x && x.song && !s) return { error: 'That song can\'t be used.' };
    song = s; const text = JSON.stringify({ v: 1, song: s, reel: P.clean(x && x.reel, known, s && s.beat) });
    writing = writing.then(async () => { await fs.promises.mkdir(root, { recursive: true }); await fs.promises.writeFile(file + '.tmp', text); await fs.promises.rename(file + '.tmp', file); }).catch((e) => log('reel not remembered: ' + e.message));
    return { ok: true };
  }
  const credit = (s) => (!s || !s.by ? '' : `Music: "${s.title}" by ${s.by}${s.licence ? ` (${s.licence})` : ''}${s.page ? ' ' + s.page : ''}`);

  // ---- the finished video ----
  async function save(x) {
    if (job) return { error: 'The reel is already being saved.' };
    if (inMatch()) return { error: 'Leave your match first. Saving a reel uses the graphics card.' };
    const s = cleanSong(x && x.song), reel = P.clean(x && x.reel, known, s && s.beat);
    if (!s || !fs.existsSync(path.join(songDir, s.file))) return { error: 'Add a song first.' };
    if (!reel || !reel.shots.length) return { error: 'There are no clips in the reel.' };
    const files = {}, clean = {}, where3 = {}; let w = null, listen = null, size = null, quick = 0;
    for (const q of reel.shots) { const at = where(q.clip); if (!at || !fs.existsSync(lib.fileOf(at.l, q.clip))) return { error: `The clip "${q.title}" is gone. Take it out of the reel and save again.` }; files[q.clip] = lib.fileOf(at.l, q.clip); const c = known.get(q.clip); if (!size || c.w * c.h > size.w * size.h) size = c; quick = Math.max(quick, c.fps || 0); if (c.clean && fs.existsSync(lib.cleanOf(at.l, q.clip))) clean[q.clip] = { file: lib.cleanOf(at.l, q.clip), offMs: c.clean.offMs }; const x = aims.get(q.clip); if (x && x.aim) where3[q.clip] = x.aim; }
    if (reel.shape !== 'wide') { const long = Math.min(reel.shape === 'tall' ? 1920 : 1080, Math.round(size.h * (reel.shape === 'tall' ? 16 / 9 : 1))); size = { w: reel.shape === 'tall' ? Math.round(long * 9 / 16) : long, h: long }; }
    const k = reel.shape === 'wide' ? Math.min(1, 1440 / size.h, 3840 / size.w) : 1, W = Math.max(2, Math.round(size.w * k / 2) * 2), H = Math.max(2, Math.round(size.h * k / 2) * 2), part = path.join(root, `part-${Date.now()}.mp4`);
    job = { cancelled: false, cancel() { this.cancelled = true; if (alive(w)) w.webContents.send('reel:cancel'); } }; const mine = job;
    try {
      await fs.promises.mkdir(root, { recursive: true });
      const ses = session.fromPartition('reel-export'); ses.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !/^(file|devtools|blob|data):/.test(r.url) }));
      const r = await new Promise((resolve, reject) => {
        w = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, focusable: false, title: 'Killclipper', webPreferences: { session: ses, backgroundThrottling: false, nodeIntegration: true, contextIsolation: false, sandbox: false, spellcheck: false } });
        let timer = 0; const tick = () => { clearTimeout(timer); timer = setTimeout(() => reject(new Error('saving got stuck')), 90000); };
        listen = (e, what, v) => {
          if (!alive(w) || e.sender !== w.webContents) return; tick();
          if (what === 'ready') w.webContents.send('reel:export', { reel, song: { ...s.beat, lyrics: s.lyrics }, aims: where3, clean, songFile: path.join(songDir, s.file), files, to: part, width: W, height: H, fps: reel.fps === 60 || quick < 90 ? 60 : reel.fps === 'screen' ? Math.max(60, Math.min(165, hz())) : 120, sharp: reel.sharp === 'high' ? 1.6 : 1, ways: process.env.MMC_KC_WAYS ? process.env.MMC_KC_WAYS.split(',') : undefined });
          else if (what === 'note') log('reel export: ' + String(v).slice(0, 300)); else if (what === 'progress') { const hold = !!inMatch(); w.webContents.send('reel:hold', hold); tell('progress', { p: v, hold }); }
          else { clearTimeout(timer); if (what === 'done') resolve(v); else reject(Object.assign(new Error(v.text), { plain: v.plain })); }
        };
        ipcMain.on('reel:export', listen); tick();
        w.on('closed', () => { clearTimeout(timer); reject(new Error('saving stopped')); });
        w.webContents.on('render-process-gone', () => reject(new Error('saving stopped')));
        w.webContents.on('console-message', (e) => { if (e.level === 'error') log('reel export: ' + e.message); });
        w.loadFile(path.join(__dirname, 'export.html')).catch(reject);
      });
      if (mine.cancelled) throw new Error('cancelled');
      lib.list(); const to = path.join(lib.dir('killclipper'), `reel-${Date.now()}.mp4`); await fs.promises.rename(part, to);
      const n = await lib.add({ type: 'reel', title: 'Highlight reel', at: Date.now(), durMs: r.durMs, atMs: r.durMs / 2, w: r.width, h: r.height, fps: r.fps, codec: 'H.264', kills: P.layout(reel, s.beat).kills.length, events: [] }, to, r.bytes);
      await lib.rename('killclipper', n.id, 'Highlight reel ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })).catch(() => null);
      await lib.setSong('killclipper', n.id, { title: s.title, by: s.by, licence: s.licence, page: s.page, note: s.note });
      await lib.move('killclipper', n.id);              // Saved: the disk limit never deletes it
      made = n.id; changedClips();
      log(`reel saved ${r.width}x${r.height} ${(r.durMs / 1000).toFixed(1)}s ${reel.shots.length} shots in ${(r.took / 1000).toFixed(1)}s by ${r.by}, sound ${r.sound} late=${r.late}${r.made ? `, ${r.made} pictures made in between` : ''}${r.why.length ? ' (' + r.why.join('; ') + ')' : ''}`);
      return { ok: true, bytes: r.bytes, fps: r.fps, credit: credit(s) };
    } catch (e) {
      if (mine.cancelled) return { cancelled: true };
      log('reel failed: ' + e.message);
      return { error: /ENOSPC|no space/i.test(e.message + (e.code || '')) ? 'The disk is full. Make some room and save again.' : e.plain ? e.message : `The video could not be made (${e.message}).` };
    } finally {
      if (listen) ipcMain.removeListener('reel:export', listen); if (alive(w)) w.destroy(); job = null;
      for (const f of [part, part + '.data']) await fs.promises.rm(f, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
    }
  }

  ipcMain.handle('reel', async (e, action, x) => {
    if (!alive(win) || e.sender !== win.webContents) return null;
    try {
      if (action === 'load') {
        const list = await clips(), old = await saved(); let s = cleanSong(old.song), lost = 0; const songGone = !!s && !fs.existsSync(path.join(songDir, s.file)); if (songGone) s = null; song = s;
        const reel = P.clean(old.reel, known, s && s.beat); if (reel) lost = old.reel.shots.length - reel.shots.length;
        return { ...list, hz: hz(), lyrics: { have: lyrics.have(), mb: lyrics.mb }, base, song: s && { ...s, url: songUrl(s.file) }, reel, lost, songGone, theme: { on: cfg().themeOn !== false, accent: cfg().themeAccent }, inMatch: !!inMatch() };
      }
      if (action === 'smooth') return pre.off() ? { have: {}, left: 0 } : await pre.want(x && x.need, x && x.slow, x && x.high);
      if (action === 'gentle') { pre.gentle(x); return { hz: hz(), free: require('electron').app.commandLine.hasSwitch('disable-frame-rate-limit') }; }
      if (action === 'clips') return await clips();
      if (action === 'keep') return keep(x);
      if (action === 'own') {
        const r = await dialog.showOpenDialog(win, { title: 'Add a song', properties: ['openFile'], filters: [{ name: 'Songs', extensions: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'flac', 'webm', 'mp4'] }] });
        if (r.canceled || !r.filePaths[0]) return { cancelled: true }; const s = await songs.own(r.filePaths[0]); return { song: { ...s, url: songUrl(s.file) } };
      }
      if (action === 'badSong') { const f = path.basename(String(x)); if (!song || song.file !== f) await songs.drop(f); return { ok: true }; }
      if (action === 'save') return await save(x);
      if (action === 'thumbSave' || action === 'thumbCopy') {
        const { nativeImage } = require('electron'); if (!(x instanceof Uint8Array) || x.length > 4e7 || Buffer.from(x.slice(0, 8)).toString('hex') !== '89504e470d0a1a0a') return { error: 'That picture can\'t be used.' };
        if (action === 'thumbCopy') { clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(x))); return { ok: true }; }
        const day = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), r = d.thumbTo ? { filePath: d.thumbTo } : await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), `Highlight reel ${day} thumbnail.png`), filters: [{ name: 'Picture', extensions: ['png'] }] });
        if (r.canceled || !r.filePath) return { cancelled: true }; await fs.promises.writeFile(r.filePath, Buffer.from(x)); shell.showItemInFolder(r.filePath); return { ok: true };
      }
      if (action === 'took') { log('reel window: ' + String(x).slice(0, 200)); return { ok: true }; }
      if (action === 'aims') { await aim(x); return { ok: true }; }
      if (action === 'hear') {
        if (inMatch()) return { error: 'Leave your match first. This needs the graphics card.' }; if (!x || !(x.samples instanceof Float32Array) || x.samples.length > 16000 * 60 * 21) return { error: 'That song can\'t be used.' };
        return { lines: P.cleanLyrics(await lyrics.make(x.samples, x.samples.length / 16, (p) => tell('hear', p))) };
      }
      if (action === 'hearStop') { lyrics.cancel(); return { ok: true }; }
      if (action === 'aiAsk') { const y = (x && x.ctx) || {}; return await ai.ask((x && Array.isArray(x.parts) ? x.parts : []).slice(0, 8).map((p) => String(p).slice(0, 200)), { kills: (Array.isArray(y.kills) ? y.kills : []).slice(0, 60).map((k) => String(k).slice(0, 24)), now: Number(y.now) || 0, thumb: !!y.thumb }); }
      if (action === 'cancel') { if (job) job.cancel(); return { ok: true }; }
      if (action === 'show') { const at = made && where(made); if (at) shell.showItemInFolder(lib.fileOf(at.l, made)); return { ok: !!at }; }
      if (action === 'credit') { const t = credit(cleanSong(x)); if (t) await clipboard.writeText(t); return { ok: !!t }; }
      if (action === 'page') { const u = String(x); if (/^https:\/\//.test(u)) shell.openExternal(u); return { ok: true }; }
      if (action === 'close') { if (job) job.cancel(); quitting = false; const w = win; setImmediate(() => { if (alive(w)) w.close(); }); return { ok: true }; }
    } catch (err) { if (err.code === 'cancelled') return { cancelled: true }; log(`reel ${action}: ${err.message}`); return { error: err.plain ? err.message : 'That didn\'t work (' + err.message + ').' }; }
    return null;
  });

  return {
    open, win: () => win, busy: () => !!job,
    inMatch(v) { if (v) { tell('match'); lyrics.cancel(); ai.end(); pre.hold(); } },               // the preview and the speech engine stop, the game needs the graphics card
    changed() { if (!cfg().reelOn && alive(win) && !job) win.close(); },
    // mmcclip://<token>/reel/song/<file> (the reel's song)
    async serve(pathname) { const q = /^\/reel\/pre\/([\w-]+\.pre)$/.exec(pathname); if (q) { const f = pre.file(q[1]); return f && { file: f, type: 'application/octet-stream' }; } const m = /^\/reel\/song\/([\w-]+\.song)$/.exec(pathname); return m && songs ? { file: path.join(songDir, m[1]), type: 'application/octet-stream' } : null; },
  };
};
