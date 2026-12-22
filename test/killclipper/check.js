'use strict';
// Reads the frame number bench.js's scene paints (14 squares, bottom left) out of
// every frame of a clip: were game frames repeated or skipped?
const { ipcRenderer } = require('electron');
const fs = require('fs');
const { read } = require('../../src/killclipper/mp4read');
window.check = async (file) => {
  const clip = await read(file), fh = await fs.promises.open(file, 'r'), k = document.createElement('canvas'), seen = [];
  k.width = 14; k.height = 1; const x = k.getContext('2d', { willReadFrequently: true });
  let err = null;
  const dec = new VideoDecoder({ error: (e) => { err = e; }, output: (f) => {
    const s = f.displayHeight / window.pageH, sq = 16 * s;      // page pixels -> clip pixels
    for (let i = 0; i < 14; i++) x.drawImage(f, i * sq + sq * 0.3, f.displayHeight - sq * 0.7, sq * 0.4, sq * 0.4, i, 0, 1, 1);
    const d = x.getImageData(0, 0, 14, 1).data; let n = 0; for (let i = 0; i < 14; i++) if (d[i * 4] > 127) n |= 1 << i;
    seen.push({ n, ts: f.timestamp }); f.close();
  } });
  dec.configure({ codec: clip.string, description: clip.description, codedWidth: clip.width, codedHeight: clip.height });
  for (const s of clip.samples) { while (!err && dec.decodeQueueSize > 8) await new Promise((r) => setTimeout(r, 2)); if (err) throw err; const data = Buffer.alloc(s.size); await fh.read(data, 0, s.size, s.at); dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.ts, data })); }
  await dec.flush(); await fh.close();
  const step = {}; let gap = 0; for (let i = 1; i < seen.length; i++) { const d = (seen[i].n - seen[i - 1].n + 16384) % 16384; step[d] = (step[d] || 0) + 1; gap = Math.max(gap, seen[i].ts - seen[i - 1].ts); }
  return { frames: seen.length, step, gapMs: +(gap / 1000).toFixed(1) };       // step: { 1: next game frame, 0: a repeat, 2: one skipped, ... }
};
