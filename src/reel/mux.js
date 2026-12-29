'use strict';
// Highlight reel: the start of an MP4 file with a video and a sound track, in the
// file's own order (sound and picture of the same moment lie side by side).
const { parts: { u8, u16, u32, str, box, full, runs, MATRIX, ftyp }, timing, SCALE } = require('../killclipper/mp4');

const desc = (tag, ...p) => { const b = Buffer.concat(p); return Buffer.concat([u8(tag, 0x80, 0x80, 0x80, b.length), b]); };
function audioEntry(a) {
  const head = [Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(a.channels), u16(16), u16(0), u16(0), u32(a.rate * 65536)];
  if (a.codec === 'opus') {
    const h = Buffer.from(a.description);        // 'OpusHead': the same fields, the other byte order
    return box('Opus', ...head, box('dOps', u8(0, h[9]), u16(h.readUInt16LE(10)), u32(h.readUInt32LE(12)), u16(h.readUInt16LE(16)), u8(0)));
  }
  return box('mp4a', ...head, full('esds', 0, 0, desc(3, u16(2), u8(0), desc(4, u8(0x40, 0x15, 0, 0, 0), u32(a.bitrate), u32(a.bitrate), desc(5, Buffer.from(a.description))), desc(6, u8(2)))));
}
// Where each run of samples is: the file holds them in the order of `order` ('v' | 'a').
function tables(kind, order, samples, dataAt) {
  const offs = [], per = []; let at = dataAt, was = '', iv = 0, ia = 0;
  for (const o of order) {
    const s = o === 'v' ? samples.v[iv++] : samples.a[ia++];
    if (o === kind) { if (was !== kind) { offs.push(at); per.push(0); } per[per.length - 1]++; }
    was = o; at += s.size;
  }
  const stsc = []; per.forEach((n, i) => { if (!i || n !== per[i - 1]) stsc.push(u32(i + 1), u32(n), u32(1)); });
  if (at > 0xffffffff) throw new Error('the video is larger than 4 GB');
  return [full('stsc', 0, 0, u32(stsc.length / 3), ...stsc), full('stsz', 0, 0, u32(0), u32(samples[kind].length), ...samples[kind].map((s) => u32(s.size))), full('stco', 0, 0, u32(offs.length), ...offs.map(u32))];
}
const trak = (id, ms, sound, size, edit, scale, total, media) => box('trak',
  full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(ms), Buffer.alloc(8), u16(0), u16(sound ? 1 : 0), u16(sound ? 0x100 : 0), u16(0), MATRIX, u32(size[0] * 65536), u32(size[1] * 65536)),
  box('edts', full('elst', 0, 0, u32(1), u32(ms), u32(edit), u32(0x10000))),
  box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(total), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), str(sound ? 'soun' : 'vide'), Buffer.alloc(12), str('Killclipper\0')),
    box('minf', sound ? full('smhd', 0, 0, u32(0)) : full('vmhd', 0, 1, Buffer.alloc(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), box('stbl', ...media))));

// video = { width, height, description, samples: [{ ts µs, size, key }] }
// audio = { codec: 'aac' | 'opus', rate, channels, bitrate, description, late (sound samples before the first real one), samples: [{ size, frames }] }
// ms: the length to show; order: 'v' / 'a' for each sample as they lie in the file.
function header(video, audio, order, ms) {
  const t = timing(video.samples), stts = runs(t.dur), keys = []; video.samples.forEach((s, i) => { if (s.key) keys.push(u32(i + 1)); });
  const entry = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(video.width), u16(video.height), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff), box('avcC', Buffer.from(video.description)), box('colr', str('nclx'), u16(1), u16(1), u16(1), u8(0)));
  const astts = runs(audio.samples.map((s) => s.frames)), all = { v: video.samples, a: audio.samples };
  const moov = (at) => box('moov', full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(3)),
    trak(1, ms, false, [video.width, video.height], t.shift, SCALE, t.total, [full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(stts.count), stts.data), full('stss', 0, 0, u32(keys.length), ...keys), ...(t.cts.some((v) => v) ? [((c) => full('ctts', 1, 0, u32(c.count), c.data))(runs(t.cts))] : []), ...tables('v', order, all, at)]),
    trak(2, ms, true, [0, 0], audio.late, audio.rate, audio.samples.reduce((a, s) => a + s.frames, 0), [full('stsd', 0, 0, u32(1), audioEntry(audio)), full('stts', 0, 0, u32(astts.count), astts.data), ...tables('a', order, all, at)]));
  const head = ftyp('avc1'), len = moov(0).length, size = all.v.concat(all.a).reduce((a, s) => a + s.size, 0);
  return Buffer.concat([head, moov(head.length + len + 8), u32(size + 8), str('mdat')]);
}
module.exports = { header };
