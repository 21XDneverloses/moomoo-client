'use strict';
// Killclipper's recorder: a hidden window with its own process. The game page
// does nothing for it. The engine hands over the game window's finished frames
// from the graphics card, the card's own video encoder packs them, and only
// the encoded frames are kept in memory (or written to disk in live mode).
const { ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');
const mp4 = require('./mp4');
const { autoMbps, codecs, bestFormats, roomFps, lowerFps, evenFps, grabFps, evenPicker } = require('./plan');

const KEY_US = 1e6;             // a full picture every second: where a clip can start
const OVER = 1.25;              // encoders keep up with a bit more than the rate they claim (M5: 144 at "120"); dropBad below steps down if not
const QUEUE_MAX = 12;           // frames waiting for the encoder; past this a frame is skipped, not piled up
const PART_US = 10 * 60 * 1e6;  // live mode: a new file every 10 minutes
const send = (what, data) => ipcRenderer.send('kc:rec', what, data);

let clean = null;               // the clean video coming from the game page (clean.js): { port, ring, track, newest }
let job = null;                 // the running recording
let setup = null;               // what the app asked for
let gen = 0;

// ---- encoders ----
let refused = '';                // the last reason an encoder question failed with
async function supported(codec, w, h, fps, bitrate) {
  const base = { codec, width: w, height: h, framerate: fps, bitrate, bitrateMode: 'variable', latencyMode: 'quality',
    // Hardware or nothing: 'prefer-hardware' is refused when the graphics card has no encoder for it.
    hardwareAcceleration: setup && setup.testSoftware ? 'no-preference' : 'prefer-hardware',
    ...(codec.startsWith('avc') ? { avc: { format: 'avc' } } : { hevc: { format: 'hevc' } }) };
  for (const latencyMode of ['quality', 'realtime']) {
    try { const r = await VideoEncoder.isConfigSupported({ ...base, latencyMode }); if (r.supported) return { ...base, latencyMode }; } catch (e) { refused = String(e && e.message || e); }
  }
  return null;
}
// The automatic format: what the test below found best on this graphics card goes first.
const inOrder = (list) => {
  const o = setup.codec === 'auto' && setup.order || [], at = (c) => { const i = o.indexOf(c.slice(0, 4)); return i < 0 ? 9 : i; };
  return list.map((c, i) => [c, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]);
};
// What a driver says it can do and what it does are two things, so each format the
// card offers encodes a short moving test picture at the clip's size. -> frames a second
const TEST_FRAMES = 48, TEST_WARM = 12, TEST_MS = 3000;
async function speedOf(conf) {
  const w = conf.width, h = conf.height, pics = [];
  for (let n = 0; n < 4; n++) {
    const b = new Uint8Array(w * h * 3 / 2);
    for (let y = 0; y < h; y++) b.fill(40 + ((y + n * 12) >> 4) % 12 * 14, y * w, (y + 1) * w);
    for (let i = 0; i < w * h; i += 97) b[(i + n * 1531) % (w * h)] = i & 255;
    b.fill(128, w * h);
    pics.push(b);
  }
  let out = 0, bytes = 0, from = 0, to = 0, bad = null, key = false;
  const enc = new VideoEncoder({ error: (e) => { bad = e; }, output: (c, m) => {
    if (++out === TEST_WARM) from = performance.now(); to = performance.now(); bytes += c.byteLength;
    if (m && m.decoderConfig && m.decoderConfig.description) key = true;
  } });
  const limit = performance.now() + TEST_MS;
  try {
    enc.configure(conf);
    for (let i = 0; i < TEST_FRAMES && !bad && performance.now() < limit; i++) {
      while (enc.encodeQueueSize > 4 && !bad && performance.now() < limit) await new Promise((r) => setTimeout(r, 1));
      const f = new VideoFrame(pics[i % 4], { format: 'I420', codedWidth: w, codedHeight: h, timestamp: Math.round(i * 1e6 / conf.framerate) });
      enc.encode(f, { keyFrame: !i }); f.close();
    }
    await Promise.race([enc.flush(), new Promise((r) => setTimeout(r, Math.max(100, limit - performance.now())))]);
  } catch (e) { bad = bad || e; }
  try { enc.close(); } catch (e) { /* closed by its error */ }
  if (bad || !key || !bytes || out <= TEST_WARM) return { speed: 0, why: bad ? String(bad.message || bad) : 'too slow' };
  return { speed: Math.round((out - TEST_WARM) * 1000 / Math.max(1, to - from)) };
}
async function testFormats(s) {
  const tests = [], n = gen;
  for (const family of ['hvc1', 'avc1']) {
    const skip = new Set(['hvc1', 'avc1'].filter((x) => x !== family));
    const c = await pickEncoder(s.width, s.height, s.fps, skip);
    if (!c) continue;
    if (n !== gen) break;                       // a recording started: it needs the encoder now
    tests.push({ family, fps: c.framerate, ...(await speedOf(c)) });
  }
  return tests;
}
async function pickEncoder(w, h, fps, skip) {
  for (let f = fps; f; f = lowerFps(f)) {
    for (const codec of inOrder(codecs(setup.codec, w, h, f))) {
      if (skip.has(codec.slice(0, 4))) continue;
      const mbps = setup.mbps > 0 ? setup.mbps : autoMbps(w, h, f, codec.startsWith('hvc1'));
      const c = await supported(codec, w, h, f, Math.round(mbps * 1e6));
      if (c) return c;
    }
  }
  return null;
}

// ---- recording ----
async function start() {
  const me = ++gen, cfg = setup;
  const j = job = { me, cfg, ring: [], pend: [], newest: 0, track: null, enc: null, live: null, fails: new Set(), lastKey: -Infinity,
    stat: { cap: 0, enc: 0, drop: 0, bytes: 0, qMax: 0, gapMax: 0, at: performance.now() }, dropBad: 0 };
  // The encoder's own top rate decides how many frames are asked for.
  const first = await pickEncoder(cfg.width, cfg.height, cfg.fps, j.fails);
  if (me !== gen) return;
  let fps = evenFps(cfg.fps, cfg.cap, cfg.below);
  if (first && fps > first.framerate * OVER) fps = evenFps(first.framerate, cfg.cap, true);
  if (first && cfg.speeds) fps = roomFps(fps, cfg.cap, cfg.speeds[first.codec.slice(0, 4)]);
  j.fps = fps;
  j.pick = cfg.cap > 0 && fps >= cfg.cap ? null : evenPicker(fps);   // null: every frame
  const grab = grabFps(fps, cfg.cap);
  // More than one round only after a short rest (letGo): the same recording goes on.
  while (await film(j, grab) && me === gen) { await j.rest; j.rest = null; if (me !== gen) return; j.back = true; }
}
// Takes the game's picture until it stops. Returns true when it only rests.
async function film(j, grab) {
  const { me, cfg } = j;
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: {
      width: { max: cfg.width }, height: { max: cfg.height }, frameRate: { ideal: grab, max: grab }, cursor: 'always' } });
  } catch (e) { if (me === gen) { job = null; send('failed', { why: 'capture', text: String(e && e.message || e) }); } return false; }
  if (me !== gen) { stream.getTracks().forEach((t) => t.stop()); return false; }
  j.stream = stream;
  const track = stream.getVideoTracks()[0];
  track.addEventListener('ended', () => { if (me === gen) { stop(); send('failed', { why: 'ended', text: 'the capture ended' }); } });
  const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 8 }).readable.getReader();
  j.reader = reader;
  for (;;) {
    let r; try { r = await reader.read(); } catch (e) { break; }
    if (r.done || me !== gen || j.rest) { if (r.value) r.value.close(); break; }
    let f = r.value;
    // After a rest the picture's clock starts again: carry on where the recording was.
    if (j.back) { j.back = false; if (j.lastTs) j.shift = Math.round(j.lastTs + (performance.now() - j.lastAt) * 1000 - f.timestamp); }
    if (j.shift) { const g = new VideoFrame(f, { timestamp: f.timestamp + j.shift }); f.close(); f = g; }
    try { await onFrame(j, f); } catch (e) { console.error(e); } finally { f.close(); }
    if (me !== gen) break;
  }
  return me === gen && !!j.rest;
}
// The game page can only be refreshed (framereset.js) while nobody films it:
// let go of its picture for a moment. The recording and its buffer stay.
function letGo() {
  const j = job;
  if (j && j.stream && !j.rest) {
    j.rest = new Promise((r) => { const t = setTimeout(r, 3000); j.go = () => { clearTimeout(t); r(); }; });
    j.stream.getTracks().forEach((t) => t.stop());
    j.stream = null;
  }
  send('released');
}

async function onFrame(j, f) {
  const w = f.displayWidth & ~1, h = f.displayHeight & ~1;
  if (!j.enc || j.w !== w || j.h !== h) {
    if (j.dead) return;
    if (!(await openEncoder(j, w, h))) return;
  }
  if (j.pick && !j.pick(f.timestamp)) return;
  const s = j.stat;
  if (j.lastTs) s.gapMax = Math.max(s.gapMax, f.timestamp - j.lastTs);
  j.lastTs = f.timestamp; j.lastAt = performance.now(); s.cap++;
  if (j.enc.state !== 'configured') return;
  s.qMax = Math.max(s.qMax, j.enc.encodeQueueSize);
  if (j.enc.encodeQueueSize > QUEUE_MAX) { s.drop++; return; }
  const keyFrame = f.timestamp - j.lastKey >= KEY_US;
  if (keyFrame) j.lastKey = f.timestamp;
  j.enc.encode(f, { keyFrame });
}

async function openEncoder(j, w, h) {
  // A new size means a new video: what was recorded so far is finished first.
  if (j.enc) { try { await j.enc.flush(); } catch (e) { /* it reports itself */ } closeEncoder(j); finishAll(j); }
  const c = await pickEncoder(w, h, Math.min(j.cfg.fps, Math.round(j.fps)), j.fails);
  if (j.me !== gen) return false;
  if (!c) {
    j.dead = true;
    stop();
    send('failed', { why: 'encoder', tried: [...j.fails], text: 'no hardware video encoder' });
    return false;
  }
  j.w = w; j.h = h; j.conf = c; j.ask = c.bitrate; j.rate = { bytes: 0, secs: 0 }; j.lastGot = 0; j.noHelp = 0; j.rateDone = false; j.track = null; j.lastKey = -Infinity; j.ring = []; j.newest = 0;
  const enc = j.enc = new VideoEncoder({
    output: (chunk, meta) => { if (j.enc === enc) onChunk(j, chunk, meta); },
    error: (e) => {
      if (j.enc !== enc) return;
      send('log', `encoder error ${c.codec} ${e && e.message}`);
      j.fails.add(c.codec.slice(0, 4));      // the next frame opens the next codec
      j.enc = null; finishAll(j);
    } });
  enc.configure(c);
  send('started', { codec: c.codec, w, h, fps: Math.round(j.fps), mbps: c.bitrate / 1e6, latency: c.latencyMode });
  return true;
}
// Hardware encoders treat the bitrate as a rough hint (an M5 makes about twice as
// much as asked), so they are asked for less until the result fits.
function fitRate(j, bytes, secs) {
  const want = j.conf.bitrate, got = bytes * 8 / secs, off = got / want;
  // Asked for less and nothing changed: this encoder already packs the picture as
  // tightly as it can (a very busy scene), so it gets the real number back.
  if (j.ask < want && j.lastGot && got > j.lastGot * 0.9 && off > 1.2) {
    if (++j.noHelp >= 2) { j.rateDone = true; j.ask = want; try { j.enc.configure(j.conf); } catch (e) { /* stays as it is */ } send('log', `bitrate can't go lower here: ${(got / 1e6).toFixed(1)} Mbps for ${(want / 1e6).toFixed(1)} wanted`); return; }
  }
  j.lastGot = got;
  if (off < 1.2 && !(off < 0.75 && j.ask < want)) return;
  const ask = Math.round(Math.max(want * 0.25, Math.min(want, j.ask / off)));
  if (Math.abs(ask - j.ask) < want * 0.1) return;
  j.ask = ask;
  try { j.enc.configure({ ...j.conf, bitrate: ask }); } catch (e) { send('log', 'bitrate change refused: ' + (e && e.message)); return; }
  send('log', `bitrate ${(got / 1e6).toFixed(1)} Mbps for ${(want / 1e6).toFixed(1)} wanted, now asking for ${(ask / 1e6).toFixed(1)}`);
}
function closeEncoder(j) { const e = j.enc; j.enc = null; try { if (e && e.state !== 'closed') e.close(); } catch (err) { /* closed */ } }

function onChunk(j, chunk, meta) {
  if (meta && meta.decoderConfig && meta.decoderConfig.description) {
    let d = meta.decoderConfig.description;
    d = Buffer.from(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
    // Other decoder settings (possible after a bitrate change) can't share a file with the old ones.
    if (j.track && !j.track.description.equals(d)) { finishAll(j); j.track = null; j.ring = []; }
    if (!j.track) j.track = { codec: meta.decoderConfig.codec.slice(0, 4) === 'avc1' ? 'avc1' : 'hvc1', width: j.w, height: j.h,
      description: d };
  }
  const data = Buffer.allocUnsafeSlow(chunk.byteLength);
  chunk.copyTo(data);
  const s = { ts: chunk.timestamp, size: data.length, key: chunk.type === 'key', data };
  j.stat.enc++; j.stat.bytes += s.size;
  j.newest = Math.max(j.newest, s.ts);
  j.ring.push(s);
  if (j.cfg.mode === 'live') liveAdd(j, s);
  for (const p of j.pend.slice()) if (j.newest >= p.end) finish(j, p);
  trim(j);
}
// Drop whole seconds that no clip can need any more.
function trim(j) {
  let from = j.newest - j.cfg.len * 1e6;
  for (const p of j.pend) from = Math.min(from, p.start);
  let cut = 0;
  for (let i = 1; i < j.ring.length && j.ring[i].ts <= from; i++) if (j.ring[i].key) cut = i;
  if (cut) j.ring.splice(0, cut);
}

// ---- the clean video ----
// The same seconds without names, bars and mods, packed in the game page; kept
// in memory the same way, in wall time (microseconds).
const CLEAN_WAIT = 400, CLEAN_LATE = 1.5e6;     // ms to wait for its last frames; how late it may start in a clip
ipcRenderer.on('kc:clean', (e) => {
  const port = e.ports[0], c = { port, ring: [], track: null, newest: 0, on: true };
  if (clean) cleanStop();
  clean = c;
  port.onmessage = (m) => {
    const x = m.data;
    if (x.log) { send('log', 'clean video ' + x.log); return; }
    if (x.track) {
      const track = { ...x.track, description: Buffer.from(x.track.description) }, o = c.track;
      if (!o || o.codec !== track.codec || o.width !== track.width || o.height !== track.height || !o.description.equals(track.description)) { c.ring = []; c.track = track; }
      return;
    }
    if (!c.track || (!c.ring.length && !x.key)) return;
    c.ring.push({ ts: x.ts, size: x.data.byteLength, key: x.key, data: Buffer.from(x.data) });
    c.newest = x.ts;
    if (x.key) cleanTrim(c);
  };
  port.start();
});
function cleanStop() { if (clean && clean.on) { clean.on = false; clean.port.postMessage('stop'); } }
ipcRenderer.on('kc:clean-stop', cleanStop);
function cleanTrim(c) {
  const j = job;
  let from = c.newest - ((setup ? setup.len + setup.post : 30) + 4) * 1e6;
  for (const p of [...(j ? j.pend : []), ...cleanWants]) if (p.wall0) from = Math.min(from, p.wall0);
  let cut = 0;
  for (let i = 1; i < c.ring.length && c.ring[i].ts <= from; i++) if (c.ring[i].key) cut = i;
  if (cut) c.ring.splice(0, cut);
}
const cleanWants = new Set();
// The part of the clean video from wall time `a` to `b`, or null if it doesn't cover the clip.
async function cleanPart(c, want, a, b) {
  if (!c) return null;
  cleanWants.add(want);
  try {
    for (const t = performance.now(); c.newest < b && performance.now() - t < CLEAN_WAIT;) await new Promise((r) => setTimeout(r, 20));
    const ring = c.ring;
    let i = 0;
    for (let k = 0; k < ring.length && ring[k].ts <= a; k++) if (ring[k].key) i = k;
    let e = ring.length;
    while (e > i + 1 && ring[e - 1].ts > b + 5e4) e--;
    const part = ring.slice(i, e);
    if (!c.track || part.length < 2 || part[0].ts > a + CLEAN_LATE || part[part.length - 1].ts < b - CLEAN_LATE) return null;
    return { track: c.track, part };
  } finally { cleanWants.delete(want); }
}
async function writeClean(c, want, a, b, file) {
  const got = await cleanPart(c, want, a, b);
  if (!got) return null;
  const { track, part } = got, tmp = file + '.clean.part', head = mp4.clipHeader(track, part);
  try {
    const fh = await fs.promises.open(tmp, 'w');
    try { await writeAll(fh, [head, ...part.map((s) => s.data)]); } finally { await fh.close(); }
  } catch (e) { fs.promises.rm(tmp, { force: true }).catch(() => {}); throw e; }
  return { file: tmp, offMs: Math.round((part[0].ts - a) / 100) / 10, w: track.width, h: track.height,
    fps: Math.round((part.length - 1) / Math.max(1, part[part.length - 1].ts - part[0].ts) * 1e6), bytes: head.length + part.reduce((n, s) => n + s.size, 0) };
}

// ---- clips ----
// ev = { type, ago, ... }: a kill, a death or the hotkey, `ago` ms before now.
function clip(ev) {
  const j = job;
  if (!j || !j.ring.length) { send('log', `clip skipped (${ev.type}): nothing recorded yet`); if (ev.type === 'manual') send('missed', {}); return; }
  const at = j.newest - Math.max(0, Math.min(3000, ev.ago || 0)) * 1000;
  if (j.live) j.live.events.push({ ...ev, ts: at });
  const post = ev.type === 'manual' ? 0 : j.cfg.post * 1e6;
  // Something that happens before the last clip is finished goes into that clip.
  const open = ev.type === 'manual' ? null : j.pend.find((p) => p.auto && at - p.first < 60e6);
  if (open) { open.end = Math.max(open.end, at + post); open.events.push({ ...ev, ts: at }); arm(j, open); return; }
  const p = { auto: ev.type !== 'manual', first: at, start: at - j.cfg.len * 1e6, end: at + post, events: [{ ...ev, ts: at }] };
  if (Number.isFinite(ev.wall)) p.wall0 = ev.wall * 1000 - (at - p.start) - KEY_US;     // the clean video needed from here
  j.pend.push(p); arm(j, p);
  if (j.newest >= p.end) finish(j, p);
}
// If frames stop coming (window closed, screen off) the clip is still saved.
function arm(j, p) { clearTimeout(p.timer); p.timer = setTimeout(() => finish(j, p), (p.end - j.newest) / 1000 + 2000); }
function finishAll(j) { for (const p of j.pend.slice()) finish(j, p); liveEnd(j); }

function finish(j, p) {
  const i = j.pend.indexOf(p);
  if (i < 0) return;
  j.pend.splice(i, 1); clearTimeout(p.timer);
  let a = 0;
  for (let k = 0; k < j.ring.length && j.ring[k].ts <= p.start; k++) if (j.ring[k].key) a = k;
  while (a < j.ring.length && !j.ring[a].key) a++;
  let b = j.ring.length;
  while (b > a + 1 && j.ring[b - 1].ts > p.end + 5e5) b--;
  const part = j.ring.slice(a, b);
  if (part.length < 2 || !j.track) { send('log', 'clip skipped: no full picture yet'); return; }
  writeClip(j, p, part).catch((e) => send('writeFailed', { text: String(e && e.message || e), code: e && e.code }));
}
const stamp = (d) => { const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; };
const meta = (j, samples, events, more) => {
  const t0 = samples[0].ts, last = samples[samples.length - 1].ts;
  const gaps = samples.slice(1).map((s, k) => s.ts - samples[k].ts);
  return { w: j.track.width, h: j.track.height, codec: j.track.codec === 'hvc1' ? 'H.265' : 'H.264',
    durMs: Math.round((last - t0) / 1000), fps: Math.round((samples.length - 1) / Math.max(1, last - t0) * 1e6),
    gapMaxMs: Math.round(gaps.reduce((a, g) => Math.max(a, g), 0) / 1000),
    events: events.map((e) => ({ ...e, atMs: Math.max(0, Math.round((e.ts - t0) / 1000)) })), ...more };
};
async function writeAll(fh, bufs) {
  for (let i = 0; i < bufs.length; i += 500) await fh.writev(bufs.slice(i, i + 500));
}
let names = 0;
async function writeClip(j, p, part) {
  const main = p.events.find((e) => e.type === 'kill') || p.events[0];
  const file = path.join(j.cfg.dir, `${main.type} ${stamp(new Date())} ${(++names).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}.mp4`);
  const tmp = file + '.part', head = mp4.clipHeader(j.track, part);
  const info = meta(j, part, p.events, { type: main.type });
  // The clip's start on the wall clock, exactly as the match data gets it (main.js, addMatch)
  const timed = info.events.find((e) => Number.isFinite(e.wall)), a = timed ? (timed.wall - timed.atMs) * 1000 : 0;
  const extra = timed ? writeClean(clean, { wall0: a }, a, a + info.durMs * 1000, file).catch((e) => { send('log', 'clean video not saved: ' + (e && e.message)); return null; }) : null;
  const fh = await fs.promises.open(tmp, 'w');
  try { await writeAll(fh, [head, ...part.map((s) => s.data)]); } catch (e) { await fh.close(); fs.promises.rm(tmp, { force: true }).catch(() => {}); throw e; }
  await fh.close();
  await fs.promises.rename(tmp, file);
  send('clip', { file, clean: await extra, bytes: head.length + part.reduce((n, s) => n + s.size, 0), info });
}

// ---- live recording: the whole session to disk, in 10-minute files ----
// Beside each file while it is being written: <file>.idx, one line per frame,
// so a session is still readable after a crash or power cut (recover.js).
function liveAdd(j, s) {
  if (j.live && s.key && s.ts - j.live.first >= PART_US) liveEnd(j);
  if (!j.live) {
    if (!s.key || !j.track) return;
    const file = path.join(j.cfg.dir, `session ${stamp(new Date())} ${(++names).toString(36)}.mp4`);
    j.live = { file, first: s.ts, samples: [], events: [], out: [], bytes: 0, chain: Promise.resolve(), fh: null, idx: null, track: j.track, began: Date.now() };
    const L = j.live;
    L.chain = (async () => {
      L.fh = await fs.promises.open(file, 'w'); L.idx = await fs.promises.open(file + '.idx', 'w');
      await L.fh.write(mp4.sessionHeader(L.track));
      await L.idx.write(JSON.stringify({ ...L.track, description: L.track.description.toString('base64') }) + '\n');
    })().catch((e) => liveFail(j, L, e));
  }
  const L = j.live;
  L.samples.push({ ts: s.ts, size: s.size, key: s.key }); L.out.push(s); L.bytes += s.size;
  if (s.key && L.out.length > 1) liveFlush(j, L);
}
function liveFlush(j, L) {
  const out = L.out; L.out = [];
  L.chain = L.chain.then(async () => {
    if (L.failed) return;
    await writeAll(L.fh, out.map((s) => s.data));
    await L.idx.write(out.map((s) => `${s.ts} ${s.size} ${s.key ? 1 : 0}\n`).join(''));
    send('liveBytes', L.bytes);
  }).catch((e) => liveFail(j, L, e));
}
function liveFail(j, L, e) {
  if (L.failed) return;
  L.failed = true;
  send('writeFailed', { text: String(e && e.message || e), code: e && e.code, live: true });
}
function liveEnd(j) {
  const L = j.live;
  if (!L) return;
  j.live = null;
  liveFlush(j, L);
  L.chain = L.chain.then(async () => {
    if (!L.fh) return;
    if (!L.failed && L.samples.length > 1) {
      const end = mp4.sessionEnd(L.track, L.samples);
      await L.fh.write(end.tail, 0, end.tail.length, end.endAt);
      await L.fh.write(end.size, 0, 8, end.sizeAt);
    }
    await L.fh.close(); await L.idx.close();
    if (L.failed || L.samples.length < 2) return;       // left for recover.js / nothing in it
    await fs.promises.rm(L.file + '.idx', { force: true });
    const kills = L.events.filter((e) => e.type === 'kill').length;
    send('clip', { file: L.file, bytes: (await fs.promises.stat(L.file)).size, info: meta({ track: L.track }, L.samples, L.events, { type: 'session', kills, at: L.began }) });
  }).catch((e) => liveFail(j, L, e));
  busy = Promise.all([busy, L.chain]);
}
let busy = Promise.resolve();

async function stop() {
  const j = job;
  gen++; job = null;
  if (!j) return;
  if (j.stream) j.stream.getTracks().forEach((t) => t.stop());
  if (j.enc) { try { await j.enc.flush(); } catch (e) { /* closed */ } }
  finishAll(j);
  closeEncoder(j);
}

// ---- once a second: how it is going ----
setInterval(() => {
  const j = job;
  if (!j || !j.enc) return;
  const s = j.stat, now = performance.now(), dt = (now - s.at) / 1000;
  const ringBytes = j.ring.reduce((a, x) => a + x.size, 0);
  send('stats', { fps: s.cap / dt, enc: s.enc / dt, drop: s.drop, qMax: s.qMax, gapMaxMs: s.gapMax / 1000, mbps: s.bytes * 8 / 1e6 / dt, ringMB: ringBytes / 1048576, ringS: j.ring.length ? (j.newest - j.ring[0].ts) / 1e6 : 0,
    cleanMB: clean ? clean.ring.reduce((a, x) => a + x.size, 0) / 1048576 : 0 });
  if (j.enc.state === 'configured' && s.enc) { const r = j.rate; r.bytes += s.bytes; r.secs += dt; if (r.secs >= 4 && !j.rateDone) { fitRate(j, r.bytes, r.secs); r.bytes = r.secs = 0; } }
  // The encoder can't keep this rate: fewer, evenly spaced frames look better than holes.
  j.dropBad = s.drop > s.cap * 0.02 || s.qMax >= 8 ? j.dropBad + 1 : 0;
  Object.assign(s, { cap: 0, enc: 0, drop: 0, bytes: 0, qMax: 0, gapMax: 0, at: now });
  // Two videos may be too much for this encoder: the clip itself comes first.
  if (j.dropBad >= 3 && clean && clean.on) { j.dropBad = 0; cleanStop(); send('log', 'clean video off: the encoder can\'t keep up with both'); return; }
  if (j.dropBad >= 3 && lowerFps(j.fps)) {
    j.dropBad = 0;
    const fps = lowerFps(j.fps);
    send('log', `encoder can't keep up at ${Math.round(j.fps)} FPS, now ${fps}`);
    setup = { ...setup, fps, below: true };
    stop().then(start);
  }
}, 1000);

ipcRenderer.on('kc:check', async (_e, s) => {
  setup = { ...s, codec: 'auto', order: null };
  const tests = await testFormats(s), order = bestFormats(tests);
  setup = { ...s, order };
  // A format that failed the test is still tried last if nothing passed.
  const failed = new Set(order.length ? tests.filter((t) => !t.speed).map((t) => t.family) : []);
  const c = await pickEncoder(s.width, s.height, s.fps, failed) || await pickEncoder(s.width, s.height, s.fps, new Set());
  if (!c) {
    // For diagnostics.log: is it this size and rate, or the encoder as a whole?
    const why = refused; refused = '';
    const plain = await supported('avc1.64002a', 1920, 1080, 60, 1e7);
    send('log', `no encoder for ${s.width}x${s.height}@${s.fps}${why ? ' (' + why + ')' : ''}; H.264 1920x1080@60 ${plain ? 'works' : 'refused too' + (refused ? ' (' + refused + ')' : '')}`);
  }
  send('checked', c && { codec: c.codec, fps: c.framerate, mbps: c.bitrate / 1e6, tests, order });
});
window.kcStart = (s) => { setup = s; return stop().then(() => { start(); }); };
ipcRenderer.on('kc:let-go', letGo);
ipcRenderer.on('kc:film', () => { if (job && job.go) job.go(); });
ipcRenderer.on('kc:clip', (_e, ev) => clip(ev));
// Length and seconds after apply to the running recording.
ipcRenderer.on('kc:tune', (_e, t) => { if (setup) Object.assign(setup, t); if (job) Object.assign(job.cfg, t); });
ipcRenderer.on('kc:stop', async (_e, last) => { await stop(); await busy; await new Promise((r) => setTimeout(r, 50)); await settle(); if (last) send('closed'); });
const writing = new Set();
const settle = () => Promise.all([...writing]);
{ const w = writeClip; writeClip = (...a) => { const p = w(...a); writing.add(p); const off = () => writing.delete(p); p.then(off, off); return p; }; }   // eslint-disable-line no-func-assign
send('ready');
