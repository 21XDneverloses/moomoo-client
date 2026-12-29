'use strict';
// Texture pack Gallery (main process): the list of packs, their pictures, and
// installing / updating / removing them. Nothing is fetched until the launcher's
// Gallery is opened, and nothing here talks to the game or its servers.
//
// Packs come from two places with the same layout (docs/gallery.md):
//   src/gallery/                      a few packs that come with the client (work offline)
//   <releases repo>/gallery/          the online list, so packs can be added without an update
//     index.json, packs/<id>.zip, covers/<id>.png
// The last good online list is kept in texture-packs/.gallery/.
//
// An installed pack is a normal pack folder plus gallery.json (which pack, which
// version, what each picture was), so it can be edited, renamed and deleted like any other.
// No Electron here (fetch is passed in), so it can be tested with plain node.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cat = require('./launcher/texcatalog');
const { readZip, imageType, dataUrl } = require('./texpacks');

const MAX_INDEX = 512 * 1024, MAX_COVER = 1024 * 1024, MAX_PACK = 40 * 1024 * 1024;
const MAX_UNPACKED = 80 * 1024 * 1024, MAX_FILES = 400, MAX_SIDE = 2048, MAX_PACKS = 300;
const STALL_MS = 20000;
const MARK = 'gallery.json', DIR = '.gallery', TMP = '.gallery-tmp-';
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const FILE = /^(packs|covers)\/[a-z0-9][a-z0-9.-]{0,79}$/;
const SHA = /^[0-9a-f]{64}$/;
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const text = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
// Trees, bushes and rocks stay the game's own: they decide who you can see.
const allowed = (key) => cat.validKey(key) && !key.startsWith('world/');

// The list, with everything that isn't right left out. null = not a gallery list at all.
function parseIndex(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.packs)) return null;
  const out = [], seen = new Set();
  for (const p of raw.packs.slice(0, MAX_PACKS)) {
    if (!p || typeof p !== 'object') continue;
    const name = text(p.name, 34), author = text(p.author, 40);
    if (!ID.test(p.id) || seen.has(p.id) || !name || !author) continue;
    if (!Number.isInteger(p.version) || p.version < 1 || !SHA.test(p.sha256) || !SHA.test(p.coverSha256)) continue;
    if (!FILE.test(p.file) || !/^packs\/.*\.zip$/.test(p.file) || !FILE.test(p.cover) || !/^covers\/.*\.png$/.test(p.cover)) continue;
    if (!Number.isInteger(p.bytes) || p.bytes < 1 || p.bytes > MAX_PACK) continue;
    seen.add(p.id);
    const counts = {};
    for (const c of cat.CATEGORIES) { const n = p.counts && p.counts[c.id]; if (c.id !== 'world' && Number.isInteger(n) && n > 0) counts[c.id] = Math.min(n, 999); }
    out.push({ id: p.id, name, author, license: text(p.license, 80), about: text(p.about, 240), version: p.version,
      date: /^\d{4}-\d\d-\d\d$/.test(p.date) ? p.date : '', file: p.file, bytes: p.bytes, sha256: p.sha256, cover: p.cover, coverSha256: p.coverSha256, counts });
  }
  return out;
}

const pngSize = (b) => (b.length >= 24 && b.toString('latin1', 12, 16) === 'IHDR' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null);

// A downloaded pack -> Map key -> Buffer. Only PNGs of the game's textures, within the limits.
function unpack(zip) {
  let entries;
  try { entries = readZip(zip); } catch { throw new Error('This pack\'s file is broken.'); }
  if (entries.length > MAX_FILES) throw new Error('This pack has too many files.');
  const out = new Map();
  let total = 0;
  for (const e of entries) {
    if (!allowed(e.name)) continue;
    let b;
    try { b = e.data(); } catch { throw new Error('This pack\'s file is broken.'); }
    const s = imageType(b) === 'image/png' && pngSize(b);
    if (!s || !s[0] || !s[1] || s[0] > MAX_SIDE || s[1] > MAX_SIDE) throw new Error('This pack has a picture the game can\'t use (' + cat.label(e.name) + ').');
    total += b.length;
    if (total > MAX_UNPACKED) throw new Error('This pack is too big.');
    out.set(e.name, b);
  }
  if (!out.size) throw new Error('This pack has no textures of the game\'s in it.');
  return out;
}

// Error -> one plain sentence.
function plain(e) {
  if (e && e.name === 'AbortError') return 'Cancelled.';
  const c = (e && e.code) || '';
  if (c === 'ENOSPC') return 'Your disk is full. Free some space and try again.';
  if (c === 'EACCES' || c === 'EPERM' || c === 'EBUSY' || c === 'ENOTEMPTY') return 'Another program is using that pack\'s folder. Close it and try again.';
  if (c === 'EROFS') return 'The texture pack folder can\'t be written to.';
  if (e && e.net) return 'Couldn\'t download it. Check your internet and try again.';
  return (e && !c && e.message) || 'That didn\'t work.';
}
const netError = (m) => Object.assign(new Error(m), { net: true });

function gallery({ store, bundled, base, fetch, onJob, onInstalled, stallMs, log }) {
  const root = store.root, cacheDir = path.join(root, DIR), stall = stallMs || STALL_MS;
  const say = log || (() => {});
  // leftovers of an install the client was closed in the middle of
  try {
    for (const f of fs.readdirSync(root)) {
      if (!f.startsWith(TMP)) continue;
      const p = path.join(root, f), m = /^\.gallery-tmp-old-[0-9a-f]+-(.+)$/.exec(f);
      // stopped between the two renames of an update: put the pack back
      if (m && !fs.existsSync(path.join(root, m[1])) && fs.existsSync(path.join(p, MARK))) fs.renameSync(p, path.join(root, m[1]));
      else fs.rmSync(p, { recursive: true, force: true });
    }
  } catch { /* next start */ }
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const own = parseIndex(readJson(path.join(bundled, 'index.json'))) || [];
  let online = parseIndex(readJson(path.join(cacheDir, 'index.json'))) || [];
  let net = 'unknown';        // unknown | ok | closed (no online list yet) | bad | offline
  let refreshing = null;
  const jobs = new Map();     // id -> { stage, got, total, ctl, promise }
  let peek = null;            // the last pack looked at: { sha256, files }, so Install doesn't download it again

  const isOwn = (p) => own.some((o) => o.id === p.id && o.sha256 === p.sha256);
  // bundled packs, then the online ones; a newer online version replaces the bundled one
  function packs() {
    const m = new Map(own.map((p) => [p.id, p]));
    for (const p of online) { const o = m.get(p.id); if (!o || p.version > o.version) m.set(p.id, p); }
    return [...m.values()];
  }
  const find = (id) => { const p = packs().find((x) => x.id === id); if (!p) throw new Error('That pack isn\'t in the gallery any more.'); return p; };

  // which installed pack folder came from which gallery pack
  function installed() {
    const m = new Map();
    for (const p of store.list()) {
      if (p.builtin) continue;
      const k = readJson(path.join(store.dirOf(p.name), MARK));
      if (k && ID.test(k.id) && Number.isInteger(k.version) && !m.has(k.id)) m.set(k.id, { name: p.name, version: k.version, files: k.files && typeof k.files === 'object' ? k.files : {} });
    }
    return m;
  }
  function list() {
    const inst = installed();
    return { net, refreshing: !!refreshing, packs: packs().map((p) => {
      const i = inst.get(p.id), j = jobs.get(p.id);
      return { id: p.id, name: p.name, author: p.author, license: p.license, about: p.about, version: p.version, date: p.date, bytes: p.bytes, counts: p.counts, own: isOwn(p),
        installed: i ? i.name : '', update: !!(i && i.version < p.version), job: j ? { stage: j.stage, got: j.got, total: j.total } : null };
    }) };
  }

  // GET with a size limit; gives up when nothing arrives for a while (a slow download is fine)
  async function get(rel, max, signal, onBytes) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', stop); }
    let timer = 0, late = false;
    const tick = () => { clearTimeout(timer); timer = setTimeout(() => { late = true; ctl.abort(); }, stall); };
    const cancelled = () => Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
    // whatever fetch does with the signal, this settles when it is aborted
    const dead = new Promise((_r, no) => { const f = () => no(late ? netError('timed out') : cancelled()); if (ctl.signal.aborted) f(); else ctl.signal.addEventListener('abort', f); });
    dead.catch(() => {});
    let reader = null;
    try {
      tick();
      const r = await Promise.race([fetch(base + rel, { signal: ctl.signal, credentials: 'omit', cache: 'no-cache' }), dead]);
      if (!r.ok) throw Object.assign(netError('HTTP ' + r.status), { status: r.status });
      const parts = [];
      let got = 0;
      reader = r.body.getReader();
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), dead]);
        if (done) break;
        tick();
        got += value.length;
        if (got > max) throw new Error('This pack is bigger than the gallery says.');
        parts.push(Buffer.from(value));
        if (onBytes) onBytes(got);
      }
      return Buffer.concat(parts);
    } catch (e) {
      ctl.abort();
      if (reader) try { reader.cancel().catch(() => {}); } catch { /* closed */ }
      if (signal && signal.aborted) throw cancelled();
      if (late) throw netError('timed out');
      if (e && (e.net || /bigger than/.test(e.message))) throw e;
      throw netError((e && e.message) || 'failed');
    } finally { clearTimeout(timer); if (signal) signal.removeEventListener('abort', stop); }
  }
  function keep(file, buf) {   // the cache is only a convenience: a full disk is no reason to fail
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.part', buf); fs.renameSync(file + '.part', file); } catch { try { fs.unlinkSync(file + '.part'); } catch { /* none */ } }
  }

  // read the online list again; never throws, the list shown stays when it fails
  function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const buf = await get('index.json', MAX_INDEX);
        let l = null;
        try { l = parseIndex(JSON.parse(buf.toString('utf8'))); } catch { /* not json */ }
        if (!l) net = 'bad';
        else { online = l; net = 'ok'; keep(path.join(cacheDir, 'index.json'), buf); tidyCovers(); }
      } catch (e) { net = e.status === 404 ? 'closed' : e.net ? 'offline' : 'bad'; say('gallery list: ' + e.message); }
    })().finally(() => { refreshing = null; });
    return refreshing.then(list);
  }
  function tidyCovers() {
    const want = new Set(online.map((p) => p.coverSha256 + '.png'));
    try { for (const f of fs.readdirSync(path.join(cacheDir, 'covers'))) if (!want.has(f)) fs.unlinkSync(path.join(cacheDir, 'covers', f)); } catch { /* none yet */ }
  }
  async function cover(id) {
    const p = find(id);
    if (isOwn(p)) return dataUrl(fs.readFileSync(path.join(bundled, p.cover)));
    const f = path.join(cacheDir, 'covers', p.coverSha256 + '.png');
    try { const b = fs.readFileSync(f); if (sha256(b) === p.coverSha256) return dataUrl(b); } catch { /* not kept yet */ }
    const b = await get(p.cover, MAX_COVER);
    const s = imageType(b) === 'image/png' && pngSize(b);
    if (sha256(b) !== p.coverSha256 || !s || s[0] > MAX_SIDE || s[1] > MAX_SIDE) throw new Error('broken cover');
    keep(f, b);
    return dataUrl(b);
  }
  // a pack's textures, checked against the list
  async function files(p, signal, onBytes) {
    if (peek && peek.sha256 === p.sha256) return peek.files;
    const zip = isOwn(p) ? fs.readFileSync(path.join(bundled, p.file)) : await get(p.file, Math.min(p.bytes, MAX_PACK), signal, onBytes);
    if (sha256(zip) !== p.sha256) throw new Error('The download came out broken. Try again.');
    return unpack(zip);
  }
  // one job per pack: asking twice joins the running one
  function job(id, stage, work) {
    const old = jobs.get(id);
    if (old) return old.promise;
    const p = find(id), j = { stage, got: 0, total: p.bytes, ctl: new AbortController() };
    const tell = () => { if (onJob) onJob(id, jobs.has(id) ? { stage: j.stage, got: j.got, total: j.total } : null); };
    jobs.set(id, j);
    let at = 0;
    j.promise = (async () => {
      await null;   // so a second click always finds the job
      tell();
      return work(p, j, (got) => { j.got = got; if (Date.now() - at > 100) { at = Date.now(); tell(); } });
    })().finally(() => { jobs.delete(id); tell(); });
    return j.promise;
  }
  async function preview(id) {
    const running = jobs.get(id);
    if (running && running.stage === 'install') { running.look = true; try { await running.promise; } catch { /* preview tries itself */ } }
    return job(id, 'preview', async (p, j, onBytes) => {
      const f = await files(p, j.ctl.signal, onBytes);
      peek = { sha256: p.sha256, files: f };
      const o = {};
      for (const [k, b] of f) o[k] = dataUrl(b);
      return o;
    });
  }
  const closePreview = () => { peek = null; };

  async function install(id) {
    const running = jobs.get(id);
    if (running && running.stage === 'preview') { try { await running.promise; } catch { /* install tries itself */ } }
    return job(id, 'install', async (p, j, onBytes) => {
      const f = await files(p, j.ctl.signal, onBytes);
      if (j.look) peek = { sha256: p.sha256, files: f };
      if (j.ctl.signal.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
      return put(p, f);
    });
  }
  // Written to a folder of its own first, then renamed: a full disk or a crash never
  // leaves half a pack. An update keeps every picture you changed or took out yourself.
  function put(p, f) {
    const had = installed().get(p.id);
    const tag = crypto.randomBytes(4).toString('hex'), tmp = path.join(root, TMP + 'new-' + tag);
    const mark = { id: p.id, version: p.version, name: p.name, author: p.author, license: p.license, files: {} };
    let kept = 0;
    try {
      const write = (k, b) => { const t = path.join(tmp, ...k.split('/')); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, b); };
      const mine = had ? store.read(had.name) : new Map();
      for (const [k, b] of f) {
        mark.files[k] = sha256(b);
        const was = had && had.files[k];
        if (had && mine.has(k) && sha256(mine.get(k)) !== was) continue;   // yours, below
        if (was && !mine.has(k)) { kept++; continue; }                      // you put the game's back
        write(k, b);
      }
      for (const [k, b] of mine) if (sha256(b) !== had.files[k]) { write(k, b); kept++; }
      fs.mkdirSync(tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, MARK), JSON.stringify(mark));
      let name;
      if (had) {
        name = had.name;
        const old = path.join(root, TMP + 'old-' + tag + '-' + name);
        fs.renameSync(store.dirOf(name), old);
        try { fs.renameSync(tmp, store.dirOf(name)); } catch (e) { fs.renameSync(old, store.dirOf(name)); throw e; }
        try { fs.rmSync(old, { recursive: true, force: true }); } catch { /* next start */ }
      } else {
        name = store.freeName(p.name);
        fs.renameSync(tmp, store.dirOf(name));
      }
      if (onInstalled) onInstalled(name, !!had);
      return { name, updated: !!had, kept };
    } catch (e) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* next start */ } throw e; }
  }
  function cancel(id) { const j = jobs.get(id); if (j) j.ctl.abort(); return !!j; }

  return { list, refresh, cover, preview, closePreview, install, cancel, installed };
}

module.exports = { gallery, parseIndex, unpack, plain, allowed, sha256, pngSize, LIMITS: { MAX_PACK, MAX_COVER, MAX_FILES, MAX_SIDE }, ID, MARK };
