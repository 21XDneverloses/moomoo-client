'use strict';
// Share link on this computer's own encoders: a 1080p clip at 144 FPS (H.265 from
// the graphics card where there is one, else H.264 from the processor) is copied to
// H.264 by the card, by the processor, during a "match", and with no encoder at all.
// A local stand-in for the file host gets the uploads: nothing leaves the computer.
// The copy has an even 120 FPS.
//   npx electron test/killclipper/convert-test.js
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const { app, BrowserWindow, ipcMain, session } = require('electron');
const src = path.join(__dirname, '..', '..', 'src', 'killclipper');
const createShare = require(path.join(src, 'share')), { read } = require(path.join(src, 'mp4read'));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-convert-'));
app.setPath('userData', data);
app.on('window-all-closed', () => { /* the test goes on */ });
let bad = 0;
const ok = (v, t) => { console.log((v ? 'ok   ' : 'FAIL ') + t); if (!v) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// runs in a page: writes a moving picture as one clip
async function make(file, dir) {
  const mp4 = require(dir + '/mp4'), fs2 = require('fs'), w = 1920, h = 1080, N = 288;
  for (const [codec, hardwareAcceleration] of [['hvc1.1.6.L153.B0', 'prefer-hardware'], ['avc1.64002a', 'prefer-hardware'], ['avc1.64002a', 'prefer-software'], ['avc1.640033', 'prefer-software']]) {
    const fam = codec.slice(0, 4), conf = { codec, width: w, height: h, framerate: 60, bitrate: 8e6, hardwareAcceleration, ...(fam === 'hvc1' ? { hevc: { format: 'hevc' } } : { avc: { format: 'avc' } }) };
    try { if (!(await VideoEncoder.isConfigSupported(conf)).supported) continue; } catch { continue; }
    let track = null, err = null; const out = [];
    const enc = new VideoEncoder({ error: (e) => { err = e; }, output: (c, m) => {
      const d = m && m.decoderConfig && m.decoderConfig.description;
      if (d && !track) track = { codec: fam, width: w, height: h, description: Buffer.from(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)) };
      const b = Buffer.alloc(c.byteLength); c.copyTo(b); out.push({ ts: c.timestamp, size: b.length, key: c.type === 'key', data: b });
    } });
    enc.configure(conf);
    const cv = new OffscreenCanvas(w, h), x = cv.getContext('2d');
    for (let i = 0; i < N && !err; i++) {
      x.fillStyle = '#7a9b4e'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(i * 6 % w, 300, 200, 200); x.font = '120px sans-serif'; x.fillText(String(i), 100, 200);
      const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / 144) }); enc.encode(f, { keyFrame: i % 144 === 0 }); f.close();
      while (enc.encodeQueueSize > 6 && !err) await new Promise((r) => setTimeout(r, 1));
    }
    await enc.flush(); if (err || !track) continue;
    fs2.writeFileSync(file, Buffer.concat([mp4.clipHeader(track, out), ...out.map((s) => s.data)]));
    return { fam, by: hardwareAcceleration, frames: out.length };
  }
  return null;
}
app.whenReady().then(async () => {
  let got = null;
  const host = http.createServer((q, a) => { const p = []; q.on('data', (d) => p.push(d)); q.on('end', () => { const b = Buffer.concat(p), at = b.indexOf('video/mp4\r\n\r\n') + 13; got = b.subarray(at, b.lastIndexOf('\r\n--')); a.end(`http://127.0.0.1:${host.address().port}/abc.mp4`); }); });
  await new Promise((r) => host.listen(0, '127.0.0.1', r));
  const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false } });
  await w.loadFile(path.join(__dirname, 'check.html'));
  const clip = path.join(data, 'clip.mp4');
  const made = await w.webContents.executeJavaScript(`(${make})(${JSON.stringify(clip)}, ${JSON.stringify(src.split(path.sep).join('/'))})`);
  ok(made && made.frames === 288, 'the clip: ' + JSON.stringify(made)); if (!made) throw new Error('no clip');
  const logs = [], share = createShare({ api: `http://127.0.0.1:${host.address().port}/api`, BrowserWindow, session, ipcMain, log: (t) => { logs.push(t); console.log('     ' + t); } });
  const one = async (ways, name) => {
    process.env.MMC_KC_WAYS = ways; if (!ways) delete process.env.MMC_KC_WAYS;
    got = null; const t = Date.now(), r = await share.upload({ codec: 'H.265', durMs: 2000 }, clip, () => {}), s = (Date.now() - t) / 1000;
    const f = path.join(data, 'got.mp4'); fs.writeFileSync(f, got); const v = await read(f), S = v.samples;
    return { r, s, v, S, same: got.equals(fs.readFileSync(clip)), text: `${name}: ${v.codec} ${S.length} frames, ${((S[S.length - 1].ts - S[0].ts) / 1e6).toFixed(2)} s long, ${(got.length / 1e6).toFixed(1)} MB, took ${s.toFixed(1)} s` };
  };
  const full = (x) => x.v.codec === 'avc1' && x.S.length === 240 && x.S.every((s, i) => Math.abs(s.ts - x.S[0].ts - i * 1e6 / 120) < 30) && !x.r.original;
  let x = await one('', 'as shipped'); ok(full(x), x.text);
  x = await one('prefer-software', 'processor only'); ok(full(x), x.text);
  share.hold(true); setTimeout(() => share.hold(false), 5000);
  x = await one('prefer-software', 'processor, a match runs for 5 s'); ok(full(x) && x.s > 4.9, x.text); share.hold(false);
  x = await one('prefer-nothing', 'no encoder at all'); ok(x.same && x.r.original && x.r.url, x.text + ', the clip itself is sent');
  ok(!fs.readdirSync(os.tmpdir()).some((f) => f.startsWith(`kc-share-${process.pid}-`)), 'no temp copies left');
  host.close();
}).catch((e) => { console.log('FAIL ' + (e && e.stack)); bad++; }).then(async () => {
  console.log(bad ? bad + ' failed' : 'all passed'); await sleep(100);
  try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* Windows: in use */ }
  app.exit(bad ? 1 : 0);
});
