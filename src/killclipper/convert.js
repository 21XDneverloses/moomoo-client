'use strict';
// Makes an H.264 copy of an H.265 clip for a shared link, because not every
// browser plays H.265. Its own hidden window, only while a clip is being shared;
// the graphics card decodes and encodes. Every frame keeps its time.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const mp4 = require('./mp4');
const { read } = require('./mp4read');
const { codecs } = require('./plan');

async function convert({ from, to, maxBytes, testSoftware }) {
  const hw = testSoftware ? 'no-preference' : 'prefer-hardware';
  const src = await read(from), S = src.samples;
  const secs = Math.max(1, (S[S.length - 1].ts - S[0].ts) / 1e6), fps = Math.min(240, Math.max(1, Math.round(S.length / secs)));
  const fh = await fs.promises.open(from, 'r'), out = [];
  let track = null, err = null, dec, enc;
  // Encoders can overshoot: aim well under the limit.
  const bitrate = Math.round(Math.min(12e6, maxBytes * 8 * 0.55 / secs));
  try {
    let conf = null;
    for (const codec of codecs('h264', src.width, src.height, fps)) {
      const c = { codec, width: src.width, height: src.height, framerate: fps, bitrate, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: hw, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(c)).supported) { conf = c; break; } } catch { /* next */ }
    }
    if (!conf) throw new Error('no H.264 encoder');
    enc = new VideoEncoder({ error: (e) => { err = e; }, output: (chunk, meta) => {
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      if (d && !track) track = { codec: 'avc1', width: src.width, height: src.height, description: Buffer.from(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)) };
      const data = Buffer.allocUnsafeSlow(chunk.byteLength); chunk.copyTo(data);
      out.push({ ts: chunk.timestamp, size: data.length, key: chunk.type === 'key', data });
    } });
    enc.configure(conf);
    let lastKey = -Infinity;
    dec = new VideoDecoder({ error: (e) => { err = e; }, output: (f) => {
      try { if (enc.state === 'configured') { const keyFrame = f.timestamp - lastKey >= 2e6; if (keyFrame) lastKey = f.timestamp; enc.encode(f, { keyFrame }); } } finally { f.close(); }
    } });
    dec.configure({ codec: src.string, codedWidth: src.width, codedHeight: src.height, description: src.description, hardwareAcceleration: 'no-preference' });
    for (let i = 0; i < S.length; i++) {
      while (!err && (dec.decodeQueueSize > 8 || enc.encodeQueueSize > 8)) await new Promise((r) => setTimeout(r, 2));
      if (err) throw err;
      const data = Buffer.allocUnsafe(S[i].size); await fh.read(data, 0, S[i].size, S[i].at);
      dec.decode(new EncodedVideoChunk({ type: S[i].key ? 'key' : 'delta', timestamp: S[i].ts, data }));
      if (i % 60 === 0) ipcRenderer.send('kc:convert', 'progress', i / S.length);
    }
    await dec.flush(); await enc.flush();
    if (err) throw err;
    if (!track || out.length < 2) throw new Error('nothing came out');
    const head = mp4.clipHeader(track, out), w = await fs.promises.open(to, 'w');
    try { await w.write(head); for (let i = 0; i < out.length; i += 500) await w.writev(out.slice(i, i + 500).map((s) => s.data)); } finally { await w.close(); }
    return { frames: out.length, of: S.length };
  } finally {
    await fh.close();
    for (const c of [dec, enc]) try { if (c && c.state !== 'closed') c.close(); } catch { /* closed */ }
  }
}
ipcRenderer.on('kc:convert', (_e, job) => convert(job).then((r) => ipcRenderer.send('kc:convert', 'done', r), (e) => ipcRenderer.send('kc:convert', 'failed', String(e && e.message || e))));
ipcRenderer.send('kc:convert', 'ready');
