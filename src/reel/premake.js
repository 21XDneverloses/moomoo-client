'use strict';
// Makes the small copies for the preview (pre.js), a few side by side.
// A piece: its header's length (uint32), the header { w, h, codec, desc, samples: [[µs in the clip, size, starts anew]] }, the pictures.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const { read } = require('../killclipper/mp4read'), { codecs, autoMbps } = require('../killclipper/plan');
const EVERY = 18; const WAYS = ['prefer-hardware', 'no-preference', 'prefer-software']; let stop = false, gentle = false, ways = WAYS, proven = false; const known = new Map(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), ticks = [], chan = new MessageChannel(); chan.port1.onmessage = () => { for (const f of ticks.splice(0)) f(); };
// The next turn, sooner than a timer comes
const turn = () => new Promise((r) => { ticks.push(r); if (ticks.length === 1) chan.port2.postMessage(0); });
// Until one of them has room again
const room = (l) => new Promise((r) => { const t = setTimeout(go, 20); function go() { clearTimeout(t); for (const x of l) x.removeEventListener('dequeue', go); r(); } for (const x of l) x.addEventListener('dequeue', go); });
async function index(file) { let r = known.get(file); if (!r) { r = read(file); known.set(file, r); if (known.size > 6) known.delete(known.keys().next().value); } return r; }
async function config(w, h, fps) {
  for (const hw of ways) for (const codec of codecs('h264', w, h, fps)) { const c = { codec, width: w, height: h, framerate: Math.min(120, fps), bitrate: Math.round(Math.max(2.5, autoMbps(w, h, fps, false) * 0.8) * 1e6), bitrateMode: 'variable', latencyMode: 'realtime', hardwareAcceleration: hw, avc: { format: 'avc' } }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) { c.way = hw; return c; } } catch { /* next */ } }
  throw Object.assign(new Error('no H.264 encoder'), { never: true });
}
async function make(job) {
  const src = await index(job.file), S = src.samples, t0 = S[0].ts, from = t0 + job.from * 1000, to = t0 + job.to * 1000;
  let key = 0, first = S[0].ts; for (let i = 0; i < S.length; i++) { if (S[i].ts <= from) { if (S[i].key) key = i; if (S[i].ts > first) first = S[i].ts; } }       // the piece also has the picture that is still shown at its start
  const k = Math.min(1, job.high / src.height, job.high * 7 / 3 / src.width), W = Math.max(2, Math.round(src.width * k / 2) * 2), H = Math.max(2, Math.round(src.height * k / 2) * 2), fps = Math.max(10, Math.min(240, Math.round((S.length - 1) * 1e6 / Math.max(1, S[S.length - 1].ts - t0)))), conf = await config(W, H, fps);
  const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { alpha: false }), out = [], heads = []; let err = null, desc = null, n = 0; g.imageSmoothingQuality = 'medium';
  const enc = new VideoEncoder({ error: (e) => { err = err || e; }, output: (c, meta) => { const d = meta && meta.decoderConfig; if (d && d.description && !desc) desc = Buffer.from(ArrayBuffer.isView(d.description) ? d.description.buffer.slice(d.description.byteOffset, d.description.byteOffset + d.description.byteLength) : d.description.slice(0)); const b = Buffer.allocUnsafeSlow(c.byteLength); c.copyTo(b); out.push(b); heads.push([c.timestamp, b.length, c.type === 'key' ? 1 : 0]); } });
  const dec = new VideoDecoder({ error: (e) => { err = err || e; }, output: (f) => { try { if (!err && f.timestamp >= first && f.timestamp < to) { g.drawImage(f, 0, 0, W, H); const x = new VideoFrame(cv, { timestamp: f.timestamp - t0 }); enc.encode(x, { keyFrame: n++ % EVERY === 0 }); x.close(); } } catch (e) { err = err || e; } finally { f.close(); } } });
  const fh = await fs.promises.open(job.file, 'r');
  try {
    const { way: by, ...c } = conf; enc.configure(c); dec.configure({ codec: src.string, codedWidth: src.width, codedHeight: src.height, description: src.description, hardwareAcceleration: 'no-preference' });
    let past = 0; for (let i = key; i < S.length && past < 4; i++) { if (S[i].ts >= to) past++; if (stop) throw Object.assign(new Error('stopped'), { stopped: true }); if (err) throw err; const b = Buffer.allocUnsafe(S[i].size); await fh.read(b, 0, b.length, S[i].at); dec.decode(new EncodedVideoChunk({ type: S[i].key ? 'key' : 'delta', timestamp: S[i].ts, data: b })); while (!err && !stop && (dec.decodeQueueSize > 12 || enc.encodeQueueSize > 12)) await room([dec, enc]); if (gentle && i % 4 === 0) await wait(6); else if (i % 16 === 0) await turn(); }        // (gentle: the preview is playing)
    await dec.flush(); await enc.flush(); if (err) throw err; if (!out.length) throw new Error('no pictures'); ways = [by]; proven = true;
  } catch (e) { e.way = conf.way; throw e; } finally { for (const x of [enc, dec]) if (x.state !== 'closed') x.close(); await fh.close(); }
  const head = Buffer.from(JSON.stringify({ w: W, h: H, codec: conf.codec, desc: desc ? desc.toString('base64') : '', samples: heads })), len = Buffer.alloc(4); len.writeUInt32LE(head.length); await fs.promises.writeFile(job.out + '.part', Buffer.concat([len, head, ...out])); await fs.promises.rename(job.out + '.part', job.out); return conf.way + ', ' + W + 'x' + H;
}
// An encoder that says it can but can't: the next kind is tried
async function tried(job) { for (;;) try { return await make(job); } catch (e) { const rest = e.way ? ways.slice(ways.indexOf(e.way) + 1) : []; if (e.stopped || proven || !rest.length) { if (!proven) ways = WAYS; throw e; } ways = rest; } }
ipcRenderer.on('reel:pre', async (_e, what, x) => {
  if (what === 'stop') stop = true; else if (what === 'gentle') gentle = !!x; else if (what === 'make') { stop = false; try { const by = await tried(x); ipcRenderer.send('reel:pre', 'done', { name: x.name, by }); } catch (e) { known.delete(x.file); ipcRenderer.send('reel:pre', e.stopped ? 'stopped' : 'fail', { name: x.name, text: e.message, never: !!e.never }); } }
});
ipcRenderer.send('reel:pre', 'ready');
