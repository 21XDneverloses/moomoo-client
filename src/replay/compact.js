'use strict';
// Match Replay: makes a finished recording small. While you play, 2-second
// pieces are written (store.js); when the replay ends they are rewritten once
// as one small file, in a worker, so the game and the client never wait for it.
//
// Like Minecraft's Replay Mod, only the changes are kept: each number is stored
// as the difference from the last one of the same kind (for a player or animal:
// from their own last one), kinds are kept apart, and all of it is compressed
// together. Places are kept to 1 unit (a player is 70 wide), angles to 0.01
// (an animal's direction comes from the game already x100).
//   file: "MMR2" + brotli of [u32 length][json: strings + column lengths][columns]
const fs = require('fs');
const zlib = require('zlib');
const { OP, LEN, EACH, parse, pack } = require('./engine');

const MAGIC = Buffer.from('MMR2');
const MAX_RAW = 512 << 20;
// how finely each value is kept, per kind (1 = whole numbers, 100 = two decimals)
const FINE = {
  [OP.PLAYER]: [1, 1, 1, 1, 100, 10, 10, 10, 1, 1], [OP.MOVES]: [1, 1, 1, 100], [OP.HP]: [1, 10], [OP.ANIMALS]: [1, 1, 1, 1, 1, 10, 1],
  [OP.SHOT]: [1, 1, 1000, 10, 1000, 1, 1], [OP.OBJ]: [1, 10, 10, 100, 10, 1, 1, 1], [OP.TEXT]: [1, 1, 10], [OP.KIND]: [1, 1, 1, 10, 1, 1000, 1], [OP.TURRET]: [1, 100], [OP.VALUE]: [1, 10],
};
const OWN = new Set([OP.PLAYER, OP.MOVES, OP.LOOK, OP.HP, OP.ATTACK, OP.ANIMALS, OP.TURRET]);   // first value = whose it is

class Out {
  constructor() { this.b = Buffer.allocUnsafe(256); this.n = 0; }
  put(v) {               // a whole number, small ones (either sign) in one byte
    v = v < 0 ? -v * 2 - 1 : v * 2;
    if (this.n + 10 > this.b.length) { const b = Buffer.allocUnsafe(this.b.length * 2); this.b.copy(b, 0, 0, this.n); this.b = b; }
    while (v > 127) { this.b[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); }
    this.b[this.n++] = v;
  }
}
class In {
  constructor(b) { this.b = b; this.n = 0; }
  get() {
    let v = 0, m = 1, c;
    do { if (this.n >= this.b.length) throw new Error('replay file is cut off'); c = this.b[this.n++]; v += (c & 127) * m; m *= 128; } while (c & 128);
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
}
// What the next value is measured from. Used the same way to write and to read.
function memory() {
  const own = new Map(), before = new Map(), who = new Map();
  return {
    // the k-th entry of a list usually is the same one as the last time
    whoAt(op, k) { let l = who.get(op); if (!l) who.set(op, l = []); return l[k] || 0; },
    setWho(op, k, sid) { who.get(op)[k] = sid; },
    last(op, sid, size) {
      const m = OWN.has(op) ? own : before, key = OWN.has(op) ? op + ':' + sid : op;
      let l = m.get(key); if (!l) m.set(key, l = new Array(size).fill(0));
      return l;
    },
  };
}

// until: leaves out what came later (a clip's part of a match)
function encode(chunks, until = Infinity) {
  const cols = new Map(), col = (k) => { let c = cols.get(k); if (!c) cols.set(k, c = new Out()); return c; };
  const M = memory(), ops = col('op'), times = col('t'), strings = [];
  let t0 = 0, count = 0;
  for (const c of chunks) {
    for (const s of c.strings) strings.push(s);
    const d = c.data;
    for (let i = 0; i + 1 < d.length;) {
      const op = d[i], t = Math.round(d[i + 1]) || 0, each = EACH[op], size = each || LEN[op];
      if (size === undefined) break;
      const n = each ? d[i + 2] : 1, p = i + (each ? 3 : 2);
      if (!(n >= 0) || p + n * size > d.length) break;
      if (t > until) { i = p + n * size; continue; }
      ops.put(op); times.put(t - t0); t0 = t; count++;
      if (each) col(op + 'n').put(n);
      const fine = FINE[op] || [];
      for (let k = 0; k < n; k++) {
        const at = p + k * size, sid = Math.round(d[at]) || 0;
        const whose = OWN.has(op);
        if (whose) { col(op + '_0').put(sid - M.whoAt(op, k)); M.setWho(op, k, sid); }
        const l = M.last(op, sid, size);
        for (let f = whose ? 1 : 0; f < size; f++) { const v = Math.round(d[at + f] * (fine[f] || 1)) || 0; col(op + '_' + f).put(v - l[f]); l[f] = v; }
      }
      i = p + n * size;
    }
  }
  const names = [...cols.keys()], head = Buffer.from(JSON.stringify({ strings, count, cols: names.map((k) => [k, cols.get(k).n]) }));
  const h = Buffer.alloc(4); h.writeUInt32LE(head.length);
  return Buffer.concat([h, head, ...names.map((k) => cols.get(k).b.subarray(0, cols.get(k).n))]);
}

// -> the same bytes engine.js parse() reads
function decode(buf) {
  const hl = buf.readUInt32LE(0), head = JSON.parse(buf.subarray(4, 4 + hl).toString('utf8')), cols = new Map();
  let at = 4 + hl;
  for (const [k, n] of head.cols) { cols.set(k, new In(buf.subarray(at, at + n))); at += n; }
  const col = (k) => { const c = cols.get(k); if (!c) throw new Error('replay file is damaged'); return c; };
  const M = memory();
  let out = new Float32Array(1 << 16), o = 0, t = 0;
  for (let r = 0; r < head.count; r++) {
    const op = col('op').get(), each = EACH[op], size = each || LEN[op];
    if (size === undefined) throw new Error('replay file is damaged');
    t += col('t').get();
    const n = each ? col(op + 'n').get() : 1, need = o + 3 + n * size;
    if (need > out.length) { if (need * 4 > MAX_RAW) throw new Error('replay file is too big'); const b = new Float32Array(Math.max(need, out.length * 2)); b.set(out.subarray(0, o)); out = b; }
    out[o++] = op; out[o++] = t; if (each) out[o++] = n;
    const fine = FINE[op] || [];
    for (let k = 0; k < n; k++) {
      let sid = 0; const whose = OWN.has(op);
      if (whose) { sid = M.whoAt(op, k) + col(op + '_0').get(); M.setWho(op, k, sid); out[o++] = sid; }
      const l = M.last(op, sid, size);
      for (let f = whose ? 1 : 0; f < size; f++) { l[f] += col(op + '_' + f).get(); out[o++] = l[f] / (fine[f] || 1); }
    }
  }
  return pack(head.strings, out.subarray(0, o));
}

// The 2-second pieces, unpacked. A piece cut off by a crash ends it.
function readPieces(all) {
  const out = [];
  for (let i = 0; i + 4 <= all.length;) {
    const n = all.readUInt32LE(i); i += 4;
    if (i + n > all.length) break;
    try { out.push(zlib.inflateRawSync(all.subarray(i, i + n), { maxOutputLength: 32 << 20 })); } catch { break; }
    i += n;
  }
  return Buffer.concat(out);
}
const isSmall = (all) => all.length > 4 && all.subarray(0, 4).equals(MAGIC);
// any .mmr file -> the bytes engine.js parse() reads
const unpackFile = (all) => (isSmall(all) ? decode(zlib.brotliDecompressSync(all.subarray(4), { maxOutputLength: MAX_RAW })) : readPieces(all));

// Rewrites one file. The old one stays unless the new one reads back complete.
function compactFile(file) {
  const all = fs.readFileSync(file);
  if (isSmall(all)) return all.length;
  const raw = readPieces(all), chunks = parse(raw), floats = chunks.reduce((s, c) => s + c.data.length, 0);
  const body = encode(chunks);
  const small = Buffer.concat([MAGIC, zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } })]);
  if (small.length >= all.length) return all.length;
  if (parse(unpackFile(small)).reduce((s, c) => s + c.data.length, 0) !== floats) throw new Error('the small copy is not complete');
  fs.writeFileSync(file + '.tmp', small); fs.renameSync(file + '.tmp', file);
  return small.length;
}
// A clip's part of a match: everything up to `until`, as one small file.
function sliceFile(from, to, until) {
  const body = encode(parse(unpackFile(fs.readFileSync(from))), until);
  const small = Buffer.concat([MAGIC, zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_LGWIN]: 24 } })]);
  fs.writeFileSync(to + '.tmp', small); fs.renameSync(to + '.tmp', to);
  return small.length;
}
module.exports = { encode, decode, unpackFile, compactFile, sliceFile };

// as a worker: { compact: file } or { read: file }
const { isMainThread, parentPort, workerData } = require('worker_threads');
if (!isMainThread && parentPort && workerData && workerData.mmcReplay) {
  if (workerData.compact) parentPort.postMessage({ bytes: compactFile(workerData.compact) });
  else if (workerData.slice) parentPort.postMessage({ bytes: sliceFile(workerData.slice, workerData.to, workerData.until) });
  else { const u = unpackFile(fs.readFileSync(workerData.read)), b = new Uint8Array(u); parentPort.postMessage({ data: b }, [b.buffer]); }
}
