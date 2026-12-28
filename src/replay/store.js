'use strict';
// Match Replay's library on disk. No Electron in here.
//   <root>/<id>.mmr    the recording. While it runs: [u32 length][deflated piece] ...
//                      Once finished it is rewritten much smaller (compact.js).
//   <root>/<id>.json   what the list shows, and the markers
// Pieces are added every 2 seconds, so a crash loses 2 seconds at most.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const { Worker } = require('worker_threads');
const deflate = promisify(zlib.deflateRaw);
const { pack } = require('./engine');

// Reading and shrinking a file happens in a worker (compact.js), never on the client's own thread.
const work = (job) => new Promise((res, rej) => {
  const w = new Worker(path.join(__dirname, 'compact.js'), { workerData: { mmcReplay: true, ...job } });
  w.once('message', res); w.once('error', rej); w.once('exit', (c) => rej(new Error('worker ended (' + c + ')')));
});

const ID = /^[a-z0-9]{8,24}$/;
const COLORS = ['#f0c94b', '#5aa7ff', '#7ee559', '#ff6b6b', '#c58bff'];
const MAX_MARKS = 500, MAX_PIECE = 4 << 20;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const cleanMark = (m) => ({ id: ID.test(m && m.id) ? m.id : Math.random().toString(36).slice(2, 10).padEnd(8, '0'), t: Math.max(0, Math.round(num(m && m.t))), x: Math.round(num(m && m.x)), y: Math.round(num(m && m.y)),
  text: clean(m && m.text, 80), color: COLORS.includes(m && m.color) ? m.color : COLORS[0] });

function createStore(root, log = () => {}) {
  const file = (id, ext) => path.join(root, id + ext);
  let list = null, live = null;              // live: the replay being written
  let chain = Promise.resolve();             // file work runs one at a time
  const queue = (fn) => { const p = chain.then(fn); chain = p.catch((e) => log('replay file: ' + e.message)); return p; };

  function load() {
    if (list) return list;
    fs.mkdirSync(root, { recursive: true });
    list = [];
    for (const f of fs.readdirSync(root)) {
      if (f.endsWith('.mmr.tmp')) { fs.rmSync(path.join(root, f), { force: true }); continue; }
      const m = /^([a-z0-9]{8,24})\.json$/.exec(f);
      if (!m) continue;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
        const st = fs.statSync(file(m[1], '.mmr'));
        // still marked as recording: the client was closed in the middle. What was written is kept.
        const r = { id: m[1], title: clean(j.title, 80), at: num(j.at), durMs: num(j.durMs), kills: num(j.kills), died: !!j.died, name: clean(j.name, 40), map: clean(j.map, 40), server: clean(j.server, 60), saved: !!j.saved, bytes: st.size,
          marks: (Array.isArray(j.marks) ? j.marks : []).slice(0, MAX_MARKS).map(cleanMark) };
        list.push(r);
        if (j.live) save(r);
        if (!small(file(r.id, '.mmr'))) shrink(r);          // closed before it was made small
      } catch (e) { log('replay ' + m[1] + ' unreadable: ' + e.message); }
    }
    return list;
  }
  function save(r, isLive) {
    const text = JSON.stringify({ version: 1, ...r, live: isLive ? true : undefined }), p = file(r.id, '.json');
    return queue(async () => { await fs.promises.writeFile(p + '.tmp', text); await fs.promises.rename(p + '.tmp', p); });
  }
  const small = (p) => { const b = Buffer.alloc(4), f = fs.openSync(p, 'r'); try { fs.readSync(f, b, 0, 4, 0); } finally { fs.closeSync(f); } return b.toString('latin1') === 'MMR2'; };
  const shrink = (r) => queue(async () => { r.bytes = (await work({ compact: file(r.id, '.mmr') })).bytes; }).catch(() => {});   // on failure the first file stays
  const get = (id) => (ID.test(id) ? load().find((r) => r.id === id) || null : null);

  return {
    root, get, COLORS,
    list: () => load().slice(), live: () => live,
    idle: () => chain,
    start(id, info) {
      if (!ID.test(id) || live || get(id)) return false;
      live = { id, title: clean(info.title, 80), at: Date.now(), durMs: 0, kills: 0, died: false, name: clean(info.name, 40), map: clean(info.map, 40), server: clean(info.server, 60), saved: false, bytes: 0, marks: [], savedAt: Date.now() };
      const r = live;
      save(r, true).catch(() => {});
      return true;
    },
    // strings: new names; buf: ArrayBuffer of floats; t: ms since the start
    add(id, strings, buf, t) {
      const r = live;
      if (!r || r.id !== id || !(buf instanceof ArrayBuffer || ArrayBuffer.isView(buf)) || buf.byteLength > MAX_PIECE || buf.byteLength % 4) return false;
      const ab = buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      r.durMs = Math.max(r.durMs, num(t));
      const raw = pack((Array.isArray(strings) ? strings : []).slice(0, 5000).map((s) => clean(s, 4000)), new Float32Array(ab));
      queue(async () => {
        const z = await deflate(raw), h = Buffer.alloc(4);
        h.writeUInt32LE(z.length);
        await fs.promises.appendFile(file(id, '.mmr'), Buffer.concat([h, z]));
        r.bytes += z.length + 4;
      }).catch((e) => { r.failed = e; });
      if (Date.now() - r.savedAt > 15000) { r.savedAt = Date.now(); save({ ...r, savedAt: undefined }, true).catch(() => {}); }
      return true;
    },
    event(id, ev) { if (live && live.id === id) { if (ev === 'kill') live.kills++; else if (ev === 'death') live.died = true; } },
    mark(id, m) {
      if (!live || live.id !== id || live.marks.length >= MAX_MARKS) return null;
      const k = cleanMark({ ...m, id: null, text: m.text || 'Marker ' + (live.marks.length + 1) });
      live.marks.push(k);
      save({ ...live, savedAt: undefined }, true).catch(() => {});
      return k;
    },
    // -> the finished replay, or null (too short to keep)
    async end(id, t, minMs = 0) {
      const r = live;
      if (!r || r.id !== id) return null;
      live = null;
      r.durMs = Math.max(r.durMs, num(t)); delete r.savedAt;
      await chain;
      if (!r.bytes || (r.durMs < minMs && !r.marks.length && !r.kills)) { await queue(async () => { for (const e of ['.mmr', '.json']) await fs.promises.rm(file(id, e), { force: true }); }); return null; }
      load(); if (!get(id)) list.push(r);
      await save(r); await shrink(r);
      return r;
    },
    async read(id) {
      const r = get(id);
      if (!r) return null;
      return Buffer.from((await work({ read: file(id, '.mmr') })).data);
    },
    // A clip's part of a match (the running one too), written to `to`.
    slice: (id, to, until) => queue(() => work({ slice: file(id, '.mmr'), to, until })),
    async change(id, x) {
      const r = get(id);
      if (!r) return null;
      if (typeof x.title === 'string' && clean(x.title, 80)) r.title = clean(x.title, 80);
      if (typeof x.saved === 'boolean') r.saved = x.saved;
      if (Array.isArray(x.marks)) r.marks = x.marks.slice(0, MAX_MARKS).map(cleanMark).sort((a, b) => a.t - b.t);
      await save(r);
      return r;
    },
    async remove(id) {
      const r = get(id);
      if (!r) return false;
      await queue(async () => { for (const e of ['.mmr', '.json']) await fs.promises.rm(file(id, e), { force: true }); });
      list = list.filter((x) => x !== r);
      return true;
    },
    // Oldest first until the ones not kept fit; `keep` = the one just recorded.
    async enforce(limitBytes, keep) {
      const gone = [], some = load().filter((r) => !r.saved).sort((a, b) => a.at - b.at);
      let total = some.reduce((s, r) => s + r.bytes, 0);
      for (const r of some) { if (total <= limitBytes) break; if (r.id === keep) continue; total -= r.bytes; if (await this.remove(r.id)) gone.push(r.id); }
      return gone;
    },
  };
}
module.exports = { createStore, COLORS, work };
