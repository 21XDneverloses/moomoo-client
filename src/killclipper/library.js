'use strict';
// Killclipper's two clip libraries on disk. No Electron in here.
//   <root>/killclipper/   what Killclipper records; the disk limit applies, oldest deleted first
//   <root>/saved/         clips moved there; never deleted by the app
// Beside a clip: <id>.jpg, its picture, and <id>.mmr, its part of the match as
// data (replay/), from which the clip editor draws it again with other mods,
// and <id>.clean.mp4, the same seconds without any mods, names or bars.
// Each folder has an index.json with one entry per clip.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LIBS = ['killclipper', 'saved'];
const TYPES = ['kill', 'death', 'manual', 'session', 'reel'];       // reel: a highlight reel (src/reel/)
const EXTRA = ['.jpg', '.mmr', '.clean.mp4'], CLEAN = /^[a-z0-9]{16}\.clean\.mp4$/;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const size = (c) => num(c.bytes) + num(c.clean && c.clean.bytes);      // (never NaN: the limit would then delete everything)
const fileSafe = (s) => clean(s, 60).replace(/[<>:"/\\|?*]/g, '').replace(/[. ]+$/, '').trim();

function createLibrary(root, log = () => {}) {
  const dir = (lib) => path.join(root, lib);
  const lists = {};
  let chain = Promise.resolve();       // file work runs one at a time
  const queue = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };

  function load(lib) {
    if (lists[lib]) return lists[lib];
    fs.mkdirSync(dir(lib), { recursive: true });
    let list = [];
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir(lib), 'index.json'), 'utf8'));
      if (Array.isArray(j.clips)) list = j.clips.filter((c) => c && /^[a-z0-9]{8,32}$/.test(c.id) && typeof c.file === 'string' && c.file === path.basename(c.file));
    } catch (e) {
      // Unreadable (not just missing): keep it aside instead of writing over it.
      if (e.code !== 'ENOENT') { log('killclipper index unreadable: ' + e.message); try { fs.renameSync(path.join(dir(lib), 'index.json'), path.join(dir(lib), 'index.broken-' + Date.now() + '.json')); } catch { /* gone */ } }
    }
    const known = new Set(list.map((c) => c.file));
    list = list.filter((c) => fs.existsSync(path.join(dir(lib), c.file)));
    // Videos with no entry (the index was lost): list them again.
    for (const f of fs.readdirSync(dir(lib))) {
      if (!/\.mp4$/i.test(f) || CLEAN.test(f) || known.has(f) || fs.existsSync(path.join(dir(lib), f + '.idx'))) continue;
      const st = fs.statSync(path.join(dir(lib), f));
      list.push(entry({ title: f.replace(/\.mp4$/i, ''), type: 'manual', at: st.mtimeMs }, f, st.size));
    }
    return (lists[lib] = list);
  }
  function save(lib) {
    const p = path.join(dir(lib), 'index.json'), tmp = p + '.tmp';
    const text = JSON.stringify({ version: 1, clips: lists[lib] }, null, 1);
    return queue(async () => { await fs.promises.writeFile(tmp, text); await fs.promises.rename(tmp, p); })
      .catch((e) => log('killclipper index not saved: ' + e.message));
  }
  function entry(m, file, bytes) {
    return {
      id: crypto.randomBytes(8).toString('hex'), file, bytes: num(bytes),
      title: clean(m.title, 80), type: TYPES.includes(m.type) ? m.type : 'manual',
      at: num(m.at) || Date.now(),              // when it happened (ms since 1970)
      matchMs: Math.max(0, num(m.matchMs)),     // how long that life had lasted
      map: clean(m.map, 60), server: clean(m.server, 60),
      method: clean(m.method, 24), weapon: clean(m.weapon, 40), victim: clean(m.victim, 40), killer: clean(m.killer, 40),
      streak: Math.max(0, Math.floor(num(m.streak))), kills: Math.max(0, Math.floor(num(m.kills))),
      durMs: Math.max(0, num(m.durMs)), atMs: Math.max(0, num(m.atMs)),   // length, and where in it the moment is
      w: num(m.w), h: num(m.h), fps: num(m.fps), codec: clean(m.codec, 8), dropped: Math.max(0, num(m.dropped)),
      events: (Array.isArray(m.events) ? m.events : []).slice(0, 500).map((e) => ({ type: TYPES.includes(e.type) ? e.type : 'manual', atMs: Math.max(0, num(e.atMs)), method: clean(e.method, 24), weapon: clean(e.weapon, 40), victim: clean(e.victim, 40) })),
    };
  }
  const get = (lib, id) => (LIBS.includes(lib) ? load(lib).find((c) => c.id === id) : null) || null;
  const fileOf = (lib, id) => { const c = get(lib, id); return c ? path.join(dir(lib), c.file) : null; };
  const thumbOf = (lib, id) => (get(lib, id) ? path.join(dir(lib), id + '.jpg') : null);
  const cleanOf = (lib, id) => (get(lib, id) ? path.join(dir(lib), id + '.clean.mp4') : null);
  const dataOf = (lib, id) => (get(lib, id) ? path.join(dir(lib), id + '.mmr') : null);
  function freeName(lib, base, except) {
    const taken = (f) => f !== except && fs.existsSync(path.join(dir(lib), f));
    let f = base + '.mp4';
    for (let i = 2; taken(f); i++) f = `${base} (${i}).mp4`;
    return f;
  }
  async function drop(lib, c) {
    // Out of the index only once the video is really gone (Windows can hold a file that is playing).
    await fs.promises.rm(path.join(dir(lib), c.file), { force: true });
    for (const x of EXTRA) await fs.promises.rm(path.join(dir(lib), c.id + x), { force: true }).catch(() => {});
    lists[lib] = load(lib).filter((x) => x !== c);
  }

  return {
    dir, get, fileOf, thumbOf, dataOf, cleanOf, LIBS,
    list: () => Object.fromEntries(LIBS.map((l) => [l, load(l).slice()])),
    bytes: (lib) => load(lib).reduce((a, c) => a + size(c), 0),
    async add(meta, file, bytes) {
      const c = entry(meta, path.basename(file), bytes);
      load('killclipper');
      lists.killclipper = lists.killclipper.filter((x) => x.file !== c.file);
      lists.killclipper.push(c);
      await save('killclipper');
      return c;
    },
    async remove(lib, id) {
      const c = get(lib, id);
      if (!c) return false;
      await drop(lib, c); await save(lib);
      return true;
    },
    // New title; the file is renamed to match when the name can be used in a file name.
    async rename(lib, id, title) {
      const c = get(lib, id), t = clean(title, 80);
      if (!c || !t) return null;
      const base = fileSafe(t);
      if (base) {
        const to = freeName(lib, base, c.file);
        if (to !== c.file) { await fs.promises.rename(path.join(dir(lib), c.file), path.join(dir(lib), to)); c.file = to; }
      }
      c.title = t; await save(lib);
      return c;
    },
    // The link of a shared clip ({ url }), or null.
    async setShare(lib, id, share) {
      const c = get(lib, id);
      if (c) { if (share) c.share = share; else delete c.share; await save(lib); }
      return c;
    },
    // The clip has its match data: { fromMs, toMs } = where the clip is in it.
    async setMatch(lib, id, match) { const c = get(lib, id); if (c) { c.match = match; await save(lib); } return c; },
    // Its clean video, already on disk as cleanOf(): { offMs, w, h, fps, bytes }, offMs = the clip time of its first frame.
    async setClean(lib, id, x) { const c = get(lib, id); if (c) { c.clean = { offMs: num(x.offMs), w: num(x.w), h: num(x.h), fps: num(x.fps), bytes: num(x.bytes) }; await save(lib); } return c; },
    // The song of a highlight reel, and who made it.
    async setSong(lib, id, s) { const c = get(lib, id); if (c) { c.song = { title: clean(s.title, 160), by: clean(s.by, 160), licence: clean(s.licence, 40), page: clean(s.page, 500), note: clean(s.note, 160) }; await save(lib); } return c; },
    async move(lib, id) {
      const c = get(lib, id), to = lib === 'saved' ? 'killclipper' : 'saved';
      if (!c) return null;
      load(to);
      const name = freeName(to, c.file.replace(/\.mp4$/i, ''));
      await fs.promises.rename(path.join(dir(lib), c.file), path.join(dir(to), name));
      for (const x of EXTRA) await fs.promises.rename(path.join(dir(lib), c.id + x), path.join(dir(to), c.id + x)).catch(() => {});
      if (c.clean && !fs.existsSync(path.join(dir(to), c.id + '.clean.mp4'))) delete c.clean;      // open somewhere: it stayed behind
      lists[lib] = lists[lib].filter((x) => x !== c);
      c.file = name; lists[to].push(c);
      await save(to); await save(lib);
      return c;
    },
    // Oldest first, until the Killclipper library fits. `extra` = bytes of a
    // session still being written; `keep` = the clip just made.
    async enforce(limitBytes, { extra = 0, keep = null } = {}) {
      const gone = [];
      let total = extra + load('killclipper').reduce((a, c) => a + size(c), 0);
      for (const c of load('killclipper').slice().sort((a, b) => a.at - b.at)) {
        if (total <= limitBytes) break;
        if (c.id === keep) continue;
        try { await drop('killclipper', c); total -= size(c); gone.push(c); } catch (e) { log('killclipper could not delete ' + c.id + ': ' + e.message); }
      }
      if (gone.length) await save('killclipper');
      return gone;
    },
  };
}

module.exports = { createLibrary, LIBS, TYPES };
