'use strict';
// Highlight reel: small copies of the parts of the clips that are in the reel, for a
// smooth preview. The recordings are large and have few pictures to start from, so no
// player gets through fast cuts and changing speeds in time. A copy is up to 1080 lines
// high (720 in a reel with very much in it) with every picture of the clip, in pieces of 1 s (a shot is short, and only what is seen is made), several side by side, made once in a hidden window.
// The video file is always made from the recordings themselves.
const fs = require('fs'), path = require('path');
const PIECE = 1000, LIMIT = 400e6, SIDE = 3, FULL = 2.3e6;       // (a piece with 1080 lines takes about that much)
module.exports = function createPre({ dir, BrowserWindow, session, ipcMain, log, fileOf, known, hold, tell }) {
  let win = null, ready = false, list = [], gentle = false, idle = 0, guard = 0, size = 2e6, made = 0, took = 0, began = 0, off = false; const now = new Map(), sizes = new Map(), bad = new Set(), alive = () => !!(win && !win.isDestroyed());
  const NAME = /^([a-z0-9]{1,32})-([nc])-([a-z0-9]+)-(\d+)-s(1080|720)\.pre$/, fileFor = (name) => path.join(dir, name);
  async function files() { const out = new Map(); for (const f of await fs.promises.readdir(dir).catch(() => [])) { if (!NAME.test(f)) { if (![...now.keys()].some((n) => f.startsWith(n))) fs.promises.rm(fileFor(f), { force: true }).catch(() => {}); continue; } const s = await fs.promises.stat(fileFor(f)).catch(() => null); if (s && s.size) out.set(f, s); } return out; }
  // What the page needs, the nearest first: [[clip, clean?, piece], ...] -> { have: { 'clip|c|piece': file }, left }
  async function want(need, slow, most) {
    gentle = !!slow; const have = {}, todo = [], mine = want.turn = (want.turn || 0) + 1, on = await files(), day = new Date(), high = (Array.isArray(need) ? need.length : 0) * FULL > LIMIT || most === 720 ? 720 : 1080; let used = 0;
    for (const q of (Array.isArray(need) ? need : []).slice(0, 2000)) {
      const id = String(q[0]), clean = !!q[1], n = Number(q[2]), file = known(id) && Number.isInteger(n) && n >= 0 && fileOf(id, clean); if (!file) continue; let size = sizes.get(file); if (size === undefined) { size = (await fs.promises.stat(file).catch(() => ({ size: 0 }))).size; sizes.set(file, size); } if (!size) continue;
      const base = `${id}-${clean ? 'c' : 'n'}-${size.toString(36)}-${n}-s`, name = base + high + '.pre', s = on.get(name); if (s) { have[id + '|' + (clean ? 1 : 0) + '|' + n] = name; used += s.size; on.delete(name); if (day - s.mtime > 36e5) fs.promises.utimes(fileFor(name), day, day).catch(() => {}); } else if (!bad.has(name)) todo.push({ name, key: id + '|' + (clean ? 1 : 0) + '|' + n, file, high, from: n * PIECE, to: (n + 1) * PIECE, out: fileFor(name) });
    }
    if (mine !== want.turn) return { have, left: todo.length };
    // the copies of other reels go when there are too many, the longest unused first; those of clips that are gone always
    if (used && Object.keys(have).length) size = used / Object.keys(have).length; const old = [...on].sort((a, b) => a[1].mtimeMs - b[1].mtimeMs); let all = used + old.reduce((p, [, s]) => p + s.size, 0) + todo.length * size; for (const [f, s] of old) if (!known(NAME.exec(f)[1]) || all > LIMIT) { all -= s.size; fs.promises.rm(fileFor(f), { force: true }).catch(() => {}); }
    const room = Math.max(0, Math.floor((LIMIT - used) / size)); list = todo.slice(0, room).filter((x) => !now.has(x.name)); next(); return { have, left: off ? 0 : list.length + now.size };
  }
  function next() {
    if (off || !list.length || now.size >= (gentle ? 1 : SIDE)) return; clearTimeout(idle); if (!alive()) return open(); if (!ready) return; if (hold()) { idle = setTimeout(next, 3000); return; }
    const it = list.shift(); if (!now.size) began = Date.now(); now.set(it.name, it); watch(); win.webContents.send('reel:pre', 'gentle', gentle); win.webContents.send('reel:pre', 'make', it); next();
  }
  function watch() { clearTimeout(guard); guard = setTimeout(() => { if (now.size && hold()) return watch(); for (const n of now.keys()) { log(`reel preview: "${n}" got stuck`); bad.add(n); } end(true); }, 45000); }
  function open() {
    ready = false; fs.mkdirSync(dir, { recursive: true }); const ses = session.fromPartition('reel-export'); ses.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !/^(file|devtools|blob|data):/.test(r.url) }));
    const w = win = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, focusable: false, title: 'Killclipper', webPreferences: { session: ses, backgroundThrottling: false, nodeIntegration: true, contextIsolation: false, sandbox: false, spellcheck: false } });
    w.on('closed', () => { if (win === w) { win = null; ready = false; now.clear(); } }); w.webContents.on('render-process-gone', () => { if (win === w) { for (const n of now.keys()) bad.add(n); end(true); } });
    w.webContents.on('console-message', (e) => { if (e.level === 'error') log('reel preview: ' + e.message); }); w.loadFile(path.join(__dirname, 'pre.html')).catch((e) => { log('reel preview: ' + e.message); off = true; });
  }
  const listen = (e, what, x) => {
    if (!alive() || e.sender !== win.webContents) return;
    if (what === 'ready') { ready = true; next(); return; } if (!x || !now.has(x.name)) return; const it = now.get(x.name); now.delete(x.name); clearTimeout(guard); if (now.size) watch(); else { took += Date.now() - began; }
    if (what === 'done') { made++; tell('smooth', { key: it.key, name: it.name, left: list.length + now.size }); } else if (what === 'fail' && !it.again && !x.never) { it.again = true; list.push(it); } else if (what === 'fail') { bad.add(it.name); log(`reel preview: ${it.name}: ${x.text}`); if (x.never) { off = true; list = []; } tell('smooth', { key: it.key, name: '', left: list.length + now.size }); } else if (what === 'stopped' && !list.some((y) => y.name === it.name)) list.unshift(it);
    if (list.length) next(); else if (!now.size) { if (made) log(`reel preview: ${made} pieces in ${took} ms (${x.by || ''})`); made = took = 0; clearTimeout(idle); idle = setTimeout(() => end(), 15000); }
  };
  ipcMain.on('reel:pre', listen);
  // again: go on with the rest in a new window
  function end(again) { clearTimeout(idle); clearTimeout(guard); const w = win, its = [...now.values()]; win = null; ready = false; now.clear(); if (w && !w.isDestroyed()) w.destroy(); if (its.length) setTimeout(() => { for (const it of its) fs.promises.rm(it.out + '.part', { force: true }).catch(() => {}); }, 500); if (again) { if (list.length) setTimeout(next, 200); } else list = []; }
  return {
    want, end, PIECE, off: () => off,
    hold() { if (now.size && alive()) win.webContents.send('reel:pre', 'stop'); clearTimeout(idle); idle = setTimeout(next, 3000); },       // a match starts: the game gets the graphics card
    gentle(v) { gentle = !!v; if (alive()) win.webContents.send('reel:pre', 'gentle', gentle); if (!gentle) next(); },
    file: (name) => (NAME.test(name) ? fileFor(name) : null), forget() { sizes.clear(); },
  };
};
