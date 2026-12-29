'use strict';
// Makes the finished video of an edit, in its own hidden window. The pictures come
// from the clip (decoded here) or, for a redrawn clip, from the stage (main.js
// 'ce:frame'). Each output frame is composed on a canvas (part of the picture,
// text) and encoded by the graphics card, or by the processor if the card can't.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const mp4 = require('../killclipper/mp4');
const { read } = require('../killclipper/mp4read');
const { codecs, lowerFps, autoMbps } = require('../killclipper/plan');
const { ClipFill } = window;
const ED = window.ClipEdit || module.exports;        // (a page with Node: edit.js may have taken either way out)
let cancelled = false, hold = false;        // hold: a match is running, so this waits
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function encoderFor(w, h, fps, hw) {
  for (let f = fps; f; f = lowerFps(f)) for (const codec of codecs('h264', w, h, f)) {
    const c = { codec, width: w, height: h, framerate: f, bitrate: autoMbps(w, h, fps, false) * 1e6, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: hw, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* next */ }
  }
  return null;
}
// Frames of the clip, forwards from anywhere: at(ms) -> the frame shown then (still owned here).
class Clip {
  constructor(src, fh) { this.src = src; this.fh = fh; this.S = src.samples; this.t0 = src.samples[0].ts; this.ready = []; this.cur = null; this.next = 0; this.err = null; this.start(0); }
  start(i) {
    this.stop();
    this.dec = new VideoDecoder({ error: (e) => { this.err = e; }, output: (f) => { this.ready.push(f); } });
    this.dec.configure({ codec: this.src.string, codedWidth: this.src.width, codedHeight: this.src.height, description: this.src.description, hardwareAcceleration: 'no-preference' });
    this.next = i; this.flushed = false;
  }
  stop() { if (this.dec && this.dec.state !== 'closed') this.dec.close(); for (const f of this.ready) f.close(); this.ready = []; if (this.cur) this.cur.close(); this.cur = null; }
  async at(ms) {
    const ts = this.t0 + ms * 1000 + 500;       // (half a millisecond of rounding)
    let key = 0; for (let i = 0; i < this.S.length && this.S[i].ts <= ts; i++) if (this.S[i].key) key = i;
    if ((this.cur && this.cur.timestamp > ts) || key > this.next) this.start(key);      // back, or far ahead
    for (;;) {
      while (this.ready.length && (this.ready[0].timestamp <= ts || !this.cur)) { if (this.cur) this.cur.close(); this.cur = this.ready.shift(); }
      if (this.err) throw this.err;
      if (this.ready.length) return this.cur;
      if (this.next < this.S.length) {
        if (this.dec.decodeQueueSize > 8) { await wait(1); continue; }
        const s = this.S[this.next++], data = Buffer.allocUnsafe(s.size); await this.fh.read(data, 0, s.size, s.at);
        this.dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.ts, data }));
      } else if (!this.flushed) { this.flushed = true; await this.dec.flush(); }
      else if (this.dec.decodeQueueSize === 0 && !this.ready.length) { if (!this.cur) throw new Error('the clip has no pictures'); return this.cur; }
      await wait(0);
    }
  }
}

// The stage's see-through picture (its colours come multiplied by how solid they
// are, which a VideoFrame can't say) as something a canvas draws rightly.
class Glass {
  constructor(W, H) {
    this.canvas = new OffscreenCanvas(W, H);
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL');
    const p = gl.createProgram(), sh = (type, s) => { const x = gl.createShader(type); gl.shaderSource(x, '#version 300 es\n' + s); gl.compileShader(x); gl.attachShader(p, x); };
    sh(gl.VERTEX_SHADER, 'void main(){vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(v,0,1);}');
    sh(gl.FRAGMENT_SHADER, 'precision highp float;uniform highp sampler2D t;out vec4 o;void main(){ivec2 s=textureSize(t,0),q=ivec2(gl_FragCoord.xy);o=texelFetch(t,ivec2(q.x,s.y-1-q.y),0).bgra;}');
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('WebGL: ' + gl.getProgramInfoLog(p));
    gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.viewport(0, 0, W, H);
  }
  put(p) {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, p.stride / 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, p.width, p.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.byteLength));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
  end() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
}

async function attempt(job, hw) {
  const { edit, width: W, height: H, fps } = job, conf = await encoderFor(W, H, fps, hw);
  if (!conf) throw new Error('no H.264 encoder');
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { alpha: false, desynchronized: false });
  g.imageSmoothingQuality = 'high';
  const frames = Math.max(2, Math.round(ED.total(edit) / 1000 * fps)), out = [];
  let track = null, err = null, clip = null, fh = null, shot = { ms: -1, f: null }, glass = null, fill = null, holes = null, pos = 0, pure = null, ph = null;
  const spent = { picture: 0, compose: 0, encode: 0 }; let was = performance.now(); const lap = (k) => { const n = performance.now(); spent[k] += n - was; was = n; };
  const part = job.to + '.data', w = await fs.promises.open(part, 'w'); let chain = Promise.resolve();
  const enc = new VideoEncoder({ error: (e) => { err = e; }, output: (chunk, meta) => {
    const d = meta && meta.decoderConfig && meta.decoderConfig.description;
    if (d && !track) track = { codec: 'avc1', width: W, height: H, description: Buffer.from(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)) };
    const data = Buffer.allocUnsafeSlow(chunk.byteLength); chunk.copyTo(data);
    out.push({ ts: chunk.timestamp, size: data.length, key: chunk.type === 'key' }); pos += data.length;
    chain = chain.then(() => w.write(data)).catch((e) => { err = err || e; });
  } });
  try {
    enc.configure(conf);
    if (job.over) { glass = new Glass(W, H); fill = new ClipFill(new OffscreenCanvas(W, H)); }
    if (!edit.redraw || job.over) { fh = await fs.promises.open(job.from, 'r'); clip = new Clip(await read(job.from), fh); }
    if (job.clean) { ph = await fs.promises.open(job.clean.file, 'r'); pure = new Clip(await read(job.clean.file), ph); }
    const ask = (ms) => ipcRenderer.invoke('ce:frame', ms);
    // the moment of picture i; with the clean video, the one its own frame shows
    const cleanMs = (src) => Math.max(0, src - ED.LAG - job.clean.offMs);
    const msAt = (i) => { const src = ED.locate(edit, i * 1000 / fps).src; if (!pure) return Math.round(src * 10) / 10; const ts = pure.t0 + cleanMs(src) * 1000 + 500; let at = pure.t0; for (const s of pure.S) { if (s.ts > ts) break; at = s.ts; } return job.clean.offMs + (at - pure.t0) / 1000 + ED.LAG; };
    let ahead = null;                                   // the next picture is made while this one is encoded
    for (let i = 0; i < frames; i++) {
      if (cancelled) throw new Error('cancelled');
      if (err) throw err;
      while (hold && !cancelled) { ipcRenderer.send('ce:export', 'progress', i / frames); await wait(1000); }
      const T = i * 1000 / fps, { piece, src } = ED.locate(edit, T), c = ED.crop(piece);
      let img, iw, ih;
      if (clip) { img = await clip.at(src); iw = img.displayWidth; ih = img.displayHeight; }
      if (edit.redraw) {
        const ms = msAt(i);
        if (shot.ms !== ms) {
          const p = ahead && ahead.ms === ms ? await ahead.p : await ask(ms);
          if (!p) throw new Error('the picture could not be drawn');
          if (shot.f) shot.f.close();
          shot = glass ? { ms, f: null } : { ms, f: new VideoFrame(p.data, { format: 'BGRX', codedWidth: p.width, codedHeight: p.height, layout: [{ offset: 0, stride: p.stride }], timestamp: 0 }) };
          if (glass) { glass.put(p); holes = p.holes; }
          ahead = null;
          for (let k = i + 1; k < Math.min(frames, i + 3); k++) { const m = msAt(k); if (m !== ms) { ahead = { ms: m, p: ask(m) }; ahead.p.catch(() => {}); break; } }
        }
        if (!glass) { img = shot.f; iw = img.displayWidth; ih = img.displayHeight; }
      }
      lap('picture');
      if (pure) ED.compose(g, await pure.at(cleanMs(src)), img, holes && holes.boxes, W, H, c); else g.drawImage(img, c.x * iw, c.y * ih, c.w * iw, c.w * ih, 0, 0, W, H);
      if (glass && holes && !pure) { fill.draw(img, holes); g.drawImage(fill.canvas, c.x * W, c.y * H, c.w * W, c.w * H, 0, 0, W, H); }
      if (glass) g.drawImage(glass.canvas, c.x * W, c.y * H, c.w * W, c.w * H, 0, 0, W, H);
      ED.drawTexts(g, edit, T, W, H);
      lap('compose');
      const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      try { enc.encode(f, { keyFrame: i % Math.round(fps * 2) === 0 }); } finally { f.close(); }
      while (!err && enc.encodeQueueSize > 6) await wait(1);
      lap('encode');
      if (i % 10 === 0) ipcRenderer.send('ce:export', 'progress', i / frames);
    }
    await enc.flush(); await chain;
    if (err) throw err;
    if (!track || out.length < 2) throw new Error('nothing came out');
    await w.close();
    await fs.promises.writeFile(job.to, mp4.clipHeader(track, out));
    await new Promise((r, j) => fs.createReadStream(part).on('error', j).pipe(fs.createWriteStream(job.to, { flags: 'a' })).on('error', j).on('finish', r));
    return { frames: out.length, bytes: (await fs.promises.stat(job.to)).size, durMs: Math.round(frames * 1000 / fps), fps, width: W, height: H, codec: 'H.264', spent: Object.entries(spent).map(([k, v]) => k + '=' + (v / frames).toFixed(1)).join(' ') };
  } finally {
    if (enc.state !== 'closed') enc.close();
    if (pure) pure.stop(); if (ph) await ph.close(); if (clip) clip.stop(); if (glass) glass.end(); if (fill) fill.end(); if (shot.f) shot.f.close(); if (fh) await fh.close();
    await w.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {});
  }
}
async function make(job) {
  const why = [];
  for (const hw of job.ways || ['prefer-hardware', 'prefer-software']) {
    try { const t = performance.now(), r = await attempt(job, hw); return { ...r, by: hw.slice(7), took: Math.round(performance.now() - t), why }; } catch (e) { if (cancelled) throw e; why.push(hw.slice(7) + ': ' + (e && e.message || e)); }
  }
  throw new Error(why.join('; '));
}
ipcRenderer.on('ce:hold', (_e, v) => { hold = v; });
ipcRenderer.on('ce:cancel', () => { cancelled = true; });
ipcRenderer.on('ce:export', (_e, job) => make(job).then((r) => ipcRenderer.send('ce:export', 'done', r), (e) => ipcRenderer.send('ce:export', 'failed', String(e && e.message || e))));
ipcRenderer.send('ce:export', 'ready');
