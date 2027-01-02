'use strict';
// Highlight reel: makes the video file, in its own hidden window. Every picture is
// drawn for its exact moment (plan.js, fx.js), the sound is one piece (sound.js), so
// both stay together to the end however long this takes.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const P = require('./plan'), mux = require('./mux'), Clip = require('../clipedit/clipread');
const { read } = require('../killclipper/mp4read');
const { codecs, lowerFps, autoMbps } = require('../killclipper/plan');
window.ReelPlan = P; const { ReelFx, ReelSound } = window;
let cancelled = false, hold = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (m) => Object.assign(new Error(m), { plain: true });
const bytesOf = (d) => Buffer.from(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));

// ---- sound ----
async function encodeSound(buf) {
  let conf = null, codec = '';
  for (const [name, c] of [['aac', { codec: 'mp4a.40.2', bitrate: 192000, aac: { format: 'aac' } }], ['opus', { codec: 'opus', bitrate: 192000, opus: { format: 'opus' } }]]) { const x = { sampleRate: buf.sampleRate, numberOfChannels: 2, ...c }; try { if ((await AudioEncoder.isConfigSupported(x)).supported) { conf = x; codec = name; break; } } catch { /* next */ } }
  if (!conf) throw plain('This computer can\'t make videos with sound.');
  const out = []; let err = null, description = null, dec = null;
  const enc = new AudioEncoder({ error: (e) => { err = e; }, output: (c, meta) => { const d = meta && meta.decoderConfig; if (d && !dec) { dec = d; if (d.description) description = bytesOf(d.description); } const data = Buffer.allocUnsafeSlow(c.byteLength); c.copyTo(data); out.push({ data, size: data.length, us: c.duration }); } });
  enc.configure(conf); const L = buf.getChannelData(0), R = buf.getChannelData(1), N = 4800;
  const add = (from, n, pick) => { const d = new Float32Array(n * 2); if (pick) { d.set(L.subarray(from, from + n), 0); d.set(R.subarray(from, from + n), n); } const a = new AudioData({ format: 'f32-planar', sampleRate: buf.sampleRate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(from / buf.sampleRate * 1e6), data: d }); enc.encode(a); a.close(); };
  for (let i = 0; i < L.length; i += N) { if (err) throw err; if (cancelled) throw new Error('cancelled'); add(i, Math.min(N, L.length - i), true); while (enc.encodeQueueSize > 50) await wait(1); }
  add(L.length, N, false);                     // so that the encoder's own delay doesn't cut the end off
  await enc.flush(); enc.close(); if (err) throw err;
  if (codec === 'aac' && !description) description = Buffer.from([0x11, 0x90]);         // AAC-LC, 48 kHz, stereo
  if (codec === 'opus' && !description) { description = Buffer.from('4f707573486561640102380180bb0000000000', 'hex'); }
  for (const s of out) s.frames = codec === 'aac' ? 1024 : Math.max(1, Math.round((s.us || 20000) * buf.sampleRate / 1e6));
  // Encoders put some silence before the first sound. How much: players are told, so they skip it.
  const late = codec === 'opus' ? description.readUInt16LE(10) : await lateness(out, { ...dec, codec: conf.codec, sampleRate: buf.sampleRate, numberOfChannels: 2, description }, L).catch(() => 2112);
  return { codec, rate: buf.sampleRate, channels: 2, bitrate: conf.bitrate, description, late, samples: out };
}
async function lateness(out, conf, L) {
  // around the first real sound
  let a = 0; while (a < L.length && Math.abs(L[a]) < 0.02) a++; if (a >= L.length) return 2112; a = Math.max(0, a - 2000);
  const n = Math.min(24000, L.length - a), max = 6000, need = a + n + max, got = new Float32Array(need); let at = 0, err = null;
  const dec = new AudioDecoder({ error: (e) => { err = e; }, output: (d) => { if (at < need) { const t = new Float32Array(d.numberOfFrames); d.copyTo(t, { planeIndex: 0, format: 'f32-planar' }); got.set(t.subarray(0, Math.max(0, need - at)), at); at += d.numberOfFrames; } d.close(); } });
  dec.configure(conf); let ts = 0; for (const s of out) { if (ts > need + 4096) break; dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(ts / conf.sampleRate * 1e6), data: s.data })); ts += s.frames; }
  await dec.flush(); dec.close(); if (err) throw err;
  let best = 0, top = -Infinity; const score = (lag, step) => { let s = 0; for (let i = 0; i < n; i += step) s += L[a + i] * got[a + i + lag]; return s; };
  for (let lag = 0; lag < max; lag++) { const s = score(lag, 1); if (s > top) { top = s; best = lag; } }
  return best;
}

// ---- pictures ----
async function encoderFor(w, h, fps, hw, sharp) {
  for (let f = fps; f; f = lowerFps(f)) for (const codec of codecs('h264', w, h, f)) {
    // (NVIDIA's encoder counts bitrate x pictures in 32 bits when the rate is variable: above that the file came out far too small, and 'constant' was no better)
    const framerate = Math.min(120, f), bitrate = Math.min(80e6, autoMbps(w, h, fps, false) * 1.4e6 * (sharp || 1), 4.2e9 / framerate), c = { codec, width: w, height: h, framerate, bitrate, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: hw, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* next */ }
  }
  return null;
}
async function attempt(job, sound, L, hw) {
  const { reel, width: W, height: H, fps } = job, conf = await encoderFor(W, H, fps, hw, job.sharp);       // (graphics cards say no to more than 120, the file still has every picture)
  if (!conf) throw new Error('no H.264 encoder');
  const frames = Math.max(2, Math.round(L.total / 1000 * fps)), canvas = new OffscreenCanvas(W, H), fx = new ReelFx(canvas, true); fx.scene = (i) => { const a = reel.shots[i] && (job.aims || {})[reel.shots[i].clip]; return a ? a.scene : null; }; await fx.ready();
  const out = [], order = [], part = job.to + '.data', w = await fs.promises.open(part, 'w'), open = new Map();
  let err = null, description = null, chain = Promise.resolve(), ai = 0, at = 0, queued = 0;
  const write = (b) => { queued += b.length; chain = chain.then(() => w.write(b)).then(() => { queued -= b.length; }).catch((e) => { err = err || e; }); };
  const soundTo = (sec) => { while (ai < sound.samples.length && at / sound.rate <= sec) { const s = sound.samples[ai++]; order.push('a'); write(s.data); at += s.frames; } };
  const enc = new VideoEncoder({ error: (e) => { err = err || e; }, output: (c, meta) => {
    const d = meta && meta.decoderConfig && meta.decoderConfig.description; if (d && !description) description = bytesOf(d);
    const data = Buffer.allocUnsafeSlow(c.byteLength); c.copyTo(data); if (out.length % 30 === 0) soundTo(c.timestamp / 1e6 + 0.5);
    out.push({ ts: c.timestamp, size: data.length, key: c.type === 'key' }); order.push('v'); write(data);
  } });
  const shown = [null, null, null], ground = reel.fx.layer || reel.fx.layerKill; let mixed = 0, flow = reel.fx.flow, pair = '', made = 0;
  // the picture of shot i at its moment, into texture `slot`
  async function show(slot, i, src, rate) {
    const s = L.shots[i].shot, pure = reel.fx.clean && job.clean[s.clip], file = pure ? pure.file : job.files[s.clip]; if (pure) src = Math.max(0, src - P.SHOWS_LATE - pure.offMs);
    try {
      let o = open.get(i);
      if (!o) { const fh = await fs.promises.open(file, 'r'); o = { fh, clip: null }; open.set(i, o); const r = await read(file); if (!r.samples.length) throw new Error('empty'); o.clip = new Clip(r, fh); }
      const f = await o.clip.at(src); const id = i + ':' + f.timestamp; if (shown[slot] !== id) { if (!shown[slot] || shown[slot].split(':')[0] !== String(i)) fx.forget(slot); fx.put(slot, f, ground); shown[slot] = id; }
      // Smooth motion: in slow motion one picture melts into the next, in fast motion two are one.
      if (slot === 0) { mixed = 0; const nx = o.clip.ready[0], gap = nx && (nx.timestamp - f.timestamp) / 1000; if ((reel.fx.smooth || flow) && gap > 0 && gap < 60) { const u = (src - (f.timestamp - o.clip.t0) / 1000) / gap, whole = flow && rate < 1.25; mixed = whole ? (u > 0.04 && u < 0.96 ? u : 0) : !reel.fx.smooth ? 0 : rate < 0.75 ? Math.max(0, Math.min(1, u)) : rate > 1.25 ? 0.5 : 0; if (mixed > 0) { const nid = i + ':' + nx.timestamp; if (shown[2] !== nid) { fx.put(2, nx); shown[2] = nid; } if (whole) { if (fx.between(mixed, pair !== id + nid)) { pair = id + nid; mixed = 0; made++; } else { flow = false; ipcRenderer.send('reel:export', 'note', 'no pictures in between: ' + fx.noFlow); } } } } }
    } catch (e) { if (cancelled) throw e; throw plain(e.code === 'ENOENT' ? `The clip "${s.title}" is gone. Take it out of the reel and save again.` : `The clip "${s.title}" can't be read. Take it out of the reel and save again.`); }
  }
  const shut = async (i) => { const o = open.get(i); if (!o) return; open.delete(i); if (o.clip) o.clip.stop(); await o.fh.close().catch(() => {}); };
  try {
    enc.configure(conf);
    for (let n = 0; n < frames; n++) {
      if (cancelled) throw new Error('cancelled'); if (err) throw err;
      while (hold && !cancelled) { ipcRenderer.send('reel:export', 'progress', n / frames); await wait(1000); }
      const T = n * 1000 / fps, k = P.look(L, reel, T);
      for (const i of [...open.keys()]) if (i < k.a) await shut(i);
      await show(0, k.a, k.srcA, (P.srcAt(L.shots[k.a], T + 8, reel.fx) - P.srcAt(L.shots[k.a], T - 8, reel.fx)) / 16); if (k.b >= 0) await show(1, k.b, k.srcB, 1);
      fx.draw(k, reel, mixed);
      const f = new VideoFrame(canvas, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) }); try { enc.encode(f, { keyFrame: n % (fps * 2) === 0 }); } finally { f.close(); }
      while (!err && !cancelled && (enc.encodeQueueSize > 6 || queued > 64e6)) await wait(1);
      if (n % 10 === 0) ipcRenderer.send('reel:export', 'progress', n / frames * 0.98);
    }
    await enc.flush(); soundTo(Infinity); await chain; if (err) throw err; if (!description || out.length < 2) throw new Error('nothing came out');
    await w.close();
    await fs.promises.writeFile(job.to, mux.header({ width: W, height: H, description, samples: out }, sound, order, Math.round(L.total)));
    await new Promise((r, j) => fs.createReadStream(part).on('error', j).pipe(fs.createWriteStream(job.to, { flags: 'a' })).on('error', j).on('finish', r));
    if (cancelled) throw new Error('cancelled');
    return { bytes: (await fs.promises.stat(job.to)).size, durMs: Math.round(L.total), fps, width: W, height: H, sound: sound.codec, late: sound.late, made };
  } finally {
    if (enc.state !== 'closed') enc.close(); for (const i of [...open.keys()]) await shut(i); fx.end(); await chain.catch(() => {});
    await w.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {});
  }
}
async function make(job) {
  const t = performance.now(), L = P.layout(job.reel, job.song, job.aims), why = []; let song;
  const b = await fs.promises.readFile(job.songFile);
  try { song = await ReelSound.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch { throw plain('The song can\'t be read. Pick another one.'); }
  const sound = await encodeSound(await ReelSound.render(song, L, job.reel)); song = null;
  for (const hw of job.ways || ['prefer-hardware', 'prefer-software']) {
    try { return { ...(await attempt(job, sound, L, hw)), by: hw.slice(7), took: Math.round(performance.now() - t), why }; }
    catch (e) { if (cancelled || e.plain || e.code === 'ENOSPC') throw e; why.push(hw.slice(7) + ': ' + (e && e.message || e)); }
  }
  throw new Error(why.join('; '));
}
ipcRenderer.on('reel:hold', (_e, v) => { hold = v; });
ipcRenderer.on('reel:cancel', () => { cancelled = true; });
ipcRenderer.on('reel:export', (_e, job) => make(job).then((r) => ipcRenderer.send('reel:export', 'done', r), (e) => ipcRenderer.send('reel:export', 'failed', { text: String(e && e.message || e), plain: !!(e && e.plain) })));
ipcRenderer.send('reel:export', 'ready');
