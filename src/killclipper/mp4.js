'use strict';
// A small MP4 writer for one H.264 / H.265 video track. It only packs what the
// graphics card already encoded; nothing is decoded or encoded again.
//
// sample = { ts (microseconds, when it is shown), size (bytes), key (bool) },
// in the order the encoder made them. The frame times are kept exactly as
// they were captured, so a clip plays back at the pace the game was drawn.

const SCALE = 90000;                       // ticks a second for the track
const ticks = (us) => Math.round(us * SCALE / 1e6);

const u8 = (...v) => Buffer.from(v);
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b; };
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
const str = (s) => Buffer.from(s, 'latin1');
function box(type, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), str(type), body]);
}
const full = (type, version, flags, ...parts) => box(type, u32((version << 24) | flags), ...parts);
const MATRIX = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

// run-length table of [count, value]
function runs(values) {
  const out = [];
  let n = 0;
  for (let i = 0; i < values.length; i++) {
    if (n && values[i] === out[out.length - 1]) { n++; out[out.length - 2] = n; } else { out.push(1, values[i]); n = 1; }
  }
  const b = Buffer.alloc(out.length * 4);
  out.forEach((v, i) => b.writeInt32BE(v | 0, i * 4));
  return { count: out.length / 2, data: b };
}

// Decode times, shown-at offsets and lengths, in ticks from the first frame shown.
function timing(samples) {
  const pts = samples.map((s) => ticks(s.ts - samples[0].ts));
  const sorted = pts.slice().sort((a, b) => a - b), t0 = sorted[0];
  let shift = 0;                           // only above 0 when the encoder reorders frames
  for (let i = 0; i < pts.length; i++) shift = Math.max(shift, sorted[i] - pts[i]);
  const dts = sorted.map((v) => v - t0);
  const cts = pts.map((v, i) => v - t0 - dts[i] + shift);
  const dur = dts.map((v, i) => Math.max(1, (i + 1 < dts.length ? dts[i + 1] : v + (i ? v - dts[i - 1] : SCALE / 60)) - v));
  return { dur, cts, shift, total: dur.reduce((a, b) => a + b, 0) };
}

// track = { codec: 'hvc1' | 'avc1', width, height, description (avcC / hvcC bytes) }
function moov(track, samples, dataAt) {
  const t = timing(samples), ms = Math.round(t.total * 1000 / SCALE);
  const entry = box(track.codec, Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(track.width), u16(track.height),
    u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff),
    box(track.codec === 'hvc1' ? 'hvcC' : 'avcC', Buffer.from(track.description)),
    // BT.709, limited range: what the encoder is given
    box('colr', str('nclx'), u16(1), u16(1), u16(1), u8(0)));
  const stts = runs(t.dur), keys = [];
  samples.forEach((s, i) => { if (s.key) keys.push(u32(i + 1)); });
  // one chunk per 100 frames
  const PER = 100, offs = [];
  let at = dataAt;
  samples.forEach((s, i) => { if (i % PER === 0) offs.push(at); at += s.size; });
  const rest = samples.length % PER, whole = Math.floor(samples.length / PER), stsc = [];
  if (whole) stsc.push(u32(1), u32(PER), u32(1));
  if (rest) stsc.push(u32(whole + 1), u32(rest), u32(1));
  const big = at > 0xffffffff;
  const tables = [
    full('stsd', 0, 0, u32(1), entry),
    full('stts', 0, 0, u32(stts.count), stts.data),
    full('stss', 0, 0, u32(keys.length), ...keys),
    full('stsc', 0, 0, u32(stsc.length / 3), ...stsc),
    full('stsz', 0, 0, u32(0), u32(samples.length), ...samples.map((s) => u32(s.size))),
    full(big ? 'co64' : 'stco', 0, 0, u32(offs.length), ...offs.map(big ? u64 : u32)),
  ];
  if (t.cts.some((v) => v)) { const c = runs(t.cts); tables.splice(2, 0, full('ctts', 1, 0, u32(c.count), c.data)); }
  const edts = t.shift ? [box('edts', full('elst', 0, 0, u32(1), u32(ms), u32(t.shift), u32(0x10000)))] : [];
  return box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), Buffer.alloc(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(track.width * 65536), u32(track.height * 65536)),
      ...edts,
      box('mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(SCALE), u32(t.total), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), str('vide'), Buffer.alloc(12), str('Killclipper\0')),
        box('minf', full('vmhd', 0, 1, Buffer.alloc(8)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', ...tables)))));
}

const ftyp = (codec) => box('ftyp', str('isom'), u32(0x200), str('isom'), str('iso2'), str(codec), str('mp41'));

// Everything before the frames of a finished clip (the frames follow as they are).
function clipHeader(track, samples) {
  const head = ftyp(track.codec), size = samples.reduce((a, s) => a + s.size, 0);
  const len = moov(track, samples, 0).length;      // the offsets don't change its length (clips are far below 4 GB)
  return Buffer.concat([head, moov(track, samples, head.length + len + 8), u32(size + 8), str('mdat')]);
}
// A session file: this first, frames appended as they come, sessionEnd() to finish it.
function sessionHeader(track) {
  return Buffer.concat([ftyp(track.codec), u32(1), str('mdat'), u64(16)]);
}
// -> where the data's size field is, its value, and what goes at the end of the file
function sessionEnd(track, samples) {
  const head = ftyp(track.codec).length, size = samples.reduce((a, s) => a + s.size, 0);
  return { sizeAt: head + 8, size: u64(size + 16), endAt: head + 16 + size, tail: moov(track, samples, head + 16) };
}

module.exports = { parts: { u8, u16, u32, str, box, full, runs, MATRIX, ftyp }, clipHeader, sessionHeader, sessionEnd, timing, SCALE };
