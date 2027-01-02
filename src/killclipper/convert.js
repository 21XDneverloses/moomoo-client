'use strict';
// Makes an H.264 copy of an H.265 clip for a shared link, because not every
// browser plays H.265. Its own hidden window, only while a clip is being shared.
// The graphics card (built-in ones and Macs too) encodes if it can; if it can't,
// the processor does, which only happens here, never while recording, and rests
// during a match. A fast clip (100 FPS and more) becomes an even 120: recorded pictures come a
// little unevenly, at 138 to 144 a second, and browsers drop many of them. Slower clips keep every picture's time.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const mp4 = require('./mp4');
const { read } = require('./mp4read');
const { codecs, lowerFps } = require('./plan');

let hold = false;               // a match is running: the processor's work waits
ipcRenderer.on('kc:hold', (_e, v) => { hold = v; });
// The encoder setup to use. The frame rate is only a hint to the encoder (the times
// in the file are the clip's own), but many cards refuse one above 120: say less then.
const MOST = 14e6;             // as much as a link plays without waiting
async function pick(src, fps, budget, hw) {
  for (let f = fps; f; f = lowerFps(f)) {
    const bitrate = Math.round(Math.min(MOST, budget) * f / fps);
    for (const codec of codecs('h264', src.width, src.height, f)) {
      const c = { codec, width: src.width, height: src.height, framerate: f, bitrate, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: hw, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* next */ }
    }
  }
  return null;
}
async function convert(job) {
  const why = [];
  for (const hw of job.ways || ['prefer-hardware', 'prefer-software']) {
    try { return { ...await attempt(job, hw), by: hw, why }; } catch (e) { why.push(hw.slice(7) + ': ' + (e && e.message || e)); }
  }
  throw new Error(why.join('; '));
}
async function attempt({ from, to, maxBytes }, hw) {
  const src = await read(from), S = src.samples;
  const secs = Math.max(1, (S[S.length - 1].ts - S[0].ts) / 1e6), own = Math.min(240, Math.max(1, Math.round((S.length - 1) / secs))), even = own >= 100, fps = even ? 120 : own;
  const fh = await fs.promises.open(from, 'r'), out = [];
  let track = null, err = null, dec, enc, drop = null;
  // Encoders can overshoot: aim well under the limit.
  const budget = maxBytes * 8 * 0.55 / secs;
  try {
    const conf = await pick(src, fps, budget, hw);
    if (!conf) throw new Error('no H.264 encoder');
    enc = new VideoEncoder({ error: (e) => { err = e; }, output: (chunk, meta) => {
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      if (d && !track) track = { codec: 'avc1', width: src.width, height: src.height, description: Buffer.from(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)) };
      const data = Buffer.allocUnsafeSlow(chunk.byteLength); chunk.copyTo(data);
      out.push({ ts: chunk.timestamp, size: data.length, key: chunk.type === 'key', data });
    } });
    enc.configure(conf);
    // (over a canvas: a graphics card hands its decoded pictures on slowly when many are held, this takes half the time)
    const cv = even ? new OffscreenCanvas(src.width, src.height) : null, g = cv && cv.getContext('2d', { alpha: false });
    let lastKey = -Infinity, was = null, n = 0, t0 = 0;
    drop = () => { if (was) was.close(); was = null; };
    const put = (f) => { const keyFrame = f.timestamp - lastKey >= 2e6; if (keyFrame) lastKey = f.timestamp; enc.encode(f, { keyFrame }); };
    // even: each place in the new order gets the picture nearest to it
    const fill = (until) => { for (; enc.state === 'configured'; n++) { const t = Math.round(n * 1e6 / fps); if (t > until) return; g.drawImage(was, 0, 0, src.width, src.height); const x = new VideoFrame(cv, { timestamp: t, duration: Math.round(1e6 / fps) }); try { put(x); } finally { x.close(); } } };
    dec = new VideoDecoder({ error: (e) => { err = e; }, output: (f) => {
      try {
        if (enc.state !== 'configured') return; if (!even) return put(f);
        if (was) { fill((was.timestamp + f.timestamp) / 2 - t0); was.close(); } else t0 = f.timestamp; was = f.clone();
      } catch (e) { err = err || e; } finally { f.close(); }
    } });
    dec.configure({ codec: src.string, codedWidth: src.width, codedHeight: src.height, description: src.description, hardwareAcceleration: 'no-preference' });
    for (let i = 0; i < S.length; i++) {
      while (!err && (dec.decodeQueueSize > 8 || enc.encodeQueueSize > 8)) await new Promise((r) => setTimeout(r, 2));
      while (hold && hw === 'prefer-software') { ipcRenderer.send('kc:convert', 'progress', i / S.length); await new Promise((r) => setTimeout(r, 1000)); }
      if (err) throw err;
      const data = Buffer.allocUnsafe(S[i].size); await fh.read(data, 0, S[i].size, S[i].at);
      dec.decode(new EncodedVideoChunk({ type: S[i].key ? 'key' : 'delta', timestamp: S[i].ts, data }));
      if (i % 60 === 0) ipcRenderer.send('kc:convert', 'progress', i / S.length);
    }
    await dec.flush(); if (was) { fill(was.timestamp - t0); was.close(); was = null; } await enc.flush();
    if (err) throw err;
    if (!track || out.length < 2) throw new Error('nothing came out');
    const head = mp4.clipHeader(track, out), w = await fs.promises.open(to, 'w');
    try { await w.write(head); for (let i = 0; i < out.length; i += 500) await w.writev(out.slice(i, i + 500).map((s) => s.data)); } finally { await w.close(); }
    return { frames: out.length, of: S.length, codec: conf.codec, fps };
  } finally {
    if (drop) drop(); await fh.close();
    for (const c of [dec, enc]) try { if (c && c.state !== 'closed') c.close(); } catch { /* closed */ }
  }
}
ipcRenderer.on('kc:convert', (_e, job) => convert(job).then((r) => ipcRenderer.send('kc:convert', 'done', r), (e) => ipcRenderer.send('kc:convert', 'failed', String(e && e.message || e))));
ipcRenderer.send('kc:convert', 'ready');
