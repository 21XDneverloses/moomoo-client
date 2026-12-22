'use strict';
// A live recording that was cut off (crash, power cut): the frames are on disk
// and <file>.idx lists them, so the end of the MP4 can still be written.
const fs = require('fs');
const path = require('path');
const mp4 = require('./mp4');

async function recover(dir, log = () => {}) {
  const done = [];
  let names = [];
  try { names = await fs.promises.readdir(dir); } catch { return done; }
  for (const f of names.filter((n) => n.endsWith('.part'))) await fs.promises.rm(path.join(dir, f), { force: true }).catch(() => {});
  for (const f of names.filter((n) => n.endsWith('.mp4.idx'))) {
    const idx = path.join(dir, f), file = idx.slice(0, -4);
    try {
      const lines = (await fs.promises.readFile(idx, 'utf8')).split('\n');
      const track = JSON.parse(lines[0]);
      track.description = Buffer.from(track.description, 'base64');
      const st = await fs.promises.stat(file);
      let left = st.size - mp4.sessionHeader(track).length;
      const samples = [];
      for (const l of lines.slice(1, -1)) {      // the last line may be cut short
        const [ts, size, key] = l.split(' ').map(Number);
        if (!(size > 0) || size > left) break;
        left -= size; samples.push({ ts, size, key: key === 1 });
      }
      if (samples.length < 2) { await fs.promises.rm(file, { force: true }); await fs.promises.rm(idx, { force: true }); continue; }
      const end = mp4.sessionEnd(track, samples), fh = await fs.promises.open(file, 'r+');
      try { await fh.truncate(end.endAt); await fh.write(end.tail, 0, end.tail.length, end.endAt); await fh.write(end.size, 0, 8, end.sizeAt); } finally { await fh.close(); }
      await fs.promises.rm(idx, { force: true });
      const n = samples.length, us = samples[n - 1].ts - samples[0].ts;
      done.push({ file, bytes: end.endAt + end.tail.length, info: { type: 'session', at: st.mtimeMs, w: track.width, h: track.height, codec: track.codec === 'hvc1' ? 'H.265' : 'H.264', durMs: Math.round(us / 1000), fps: Math.round((n - 1) / us * 1e6), events: [] } });
      log(`killclipper recovered ${path.basename(file)} (${n} frames)`);
    } catch (e) { log(`killclipper could not recover ${f}: ${e.message}`); }
  }
  return done;
}
module.exports = { recover };
