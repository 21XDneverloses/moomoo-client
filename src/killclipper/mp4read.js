'use strict';
// Reads the frame list of a clip mp4.js wrote (one video track, moov first or last).
const fs = require('fs');

function* boxes(b, from = 0, to = b.length) {
  for (let p = from; p + 8 <= to;) {
    let size = b.readUInt32BE(p), head = 8;
    if (size === 1) { size = Number(b.readBigUInt64BE(p + 8)); head = 16; }
    if (size < head || p + size > to) return;
    yield { type: b.toString('latin1', p + 4, p + 8), from: p + head, to: p + size };
    p += size;
  }
}
const inside = (b, box, path, skip = 0) => {
  const [first, ...rest] = path;
  for (const x of boxes(b, box.from + skip, box.to)) if (x.type === first) return rest.length ? inside(b, x, rest) : x;
  return null;
};
async function findMoov(fh, size) {
  const h = Buffer.alloc(16);
  for (let p = 0; p + 8 <= size;) {
    await fh.read(h, 0, 16, p);
    let n = h.readUInt32BE(0);
    if (n === 1) n = Number(h.readBigUInt64BE(8));
    if (h.toString('latin1', 4, 8) === 'moov' && n < 200e6) { const b = Buffer.alloc(n); await fh.read(b, 0, n, p); return b; }
    if (n < 8) break;
    p += n;
  }
  throw new Error('not a finished clip');
}
// -> { width, height, codec, string (for WebCodecs), description, samples: [{ ts µs, at, size, key }] }
async function read(file) {
  const fh = await fs.promises.open(file, 'r');
  let b; try { b = await findMoov(fh, (await fh.stat()).size); } finally { await fh.close(); }
  const root = { from: 8, to: b.length };
  const stbl = inside(b, root, ['trak', 'mdia', 'minf', 'stbl']), mdhd = inside(b, root, ['trak', 'mdia', 'mdhd']);
  const scale = b.readUInt32BE(mdhd.from + 12);
  const t = (type) => { const x = inside(b, stbl, [type]); return x && { n: b.readUInt32BE(x.from + 4), at: x.from + 8 }; };
  const stsd = inside(b, stbl, ['stsd']), entry = [...boxes(b, stsd.from + 8, stsd.to)][0];
  const width = b.readUInt16BE(entry.from + 24), height = b.readUInt16BE(entry.from + 26);
  const conf = [...boxes(b, entry.from + 78, entry.to)].find((x) => x.type === 'avcC' || x.type === 'hvcC');
  const description = Buffer.from(b.subarray(conf.from, conf.to));
  const string = entry.type === 'hvc1' ? hevcString(description) : 'avc1.' + description.toString('hex', 1, 4);
  const sz = inside(b, stbl, ['stsz']), count = b.readUInt32BE(sz.from + 8), sizes = [];
  for (let i = 0; i < count; i++) sizes.push(b.readUInt32BE(sz.from + 12 + i * 4));
  const run = (x) => { const out = []; if (x) for (let i = 0; i < x.n; i++) { const n = b.readUInt32BE(x.at + i * 8), v = b.readInt32BE(x.at + i * 8 + 4); for (let k = 0; k < n; k++) out.push(v); } return out; };
  const dur = run(t('stts')), cts = run(t('ctts')), key = new Set(), ss = t('stss');
  for (let i = 0; i < ss.n; i++) key.add(b.readUInt32BE(ss.at + i * 4) - 1);
  const co = t('stco') || t('co64'), big = !t('stco'), sc = t('stsc'), per = [];
  for (let i = 0; i < sc.n; i++) per.push([b.readUInt32BE(sc.at + i * 12) - 1, b.readUInt32BE(sc.at + i * 12 + 4)]);
  const samples = []; let dts = 0, k = 0;
  for (let c = 0; c < co.n; c++) {
    let at = big ? Number(b.readBigUInt64BE(co.at + c * 8)) : b.readUInt32BE(co.at + c * 4);
    const n = per.filter((p) => p[0] <= c).pop()[1];
    for (let j = 0; j < n && k < count; j++, k++) { samples.push({ ts: Math.round((dts + (cts[k] || 0)) * 1e6 / scale), at, size: sizes[k], key: key.has(k) }); at += sizes[k]; dts += dur[k]; }
  }
  return { width, height, codec: entry.type, string, description, samples };
}
function hevcString(d) {
  const p = d[1], compat = d.readUInt32BE(2);
  let rev = 0; for (let i = 0; i < 32; i++) if (compat & (1 << i)) rev |= 1 << (31 - i);
  const cons = [...d.subarray(6, 12)]; while (cons.length && !cons[cons.length - 1]) cons.pop();
  return `hvc1.${['', 'A', 'B', 'C'][p >> 6]}${p & 31}.${(rev >>> 0).toString(16).toUpperCase()}.${p & 32 ? 'H' : 'L'}${d[12]}${cons.map((c) => '.' + c.toString(16).toUpperCase()).join('')}`;
}
module.exports = { read };
