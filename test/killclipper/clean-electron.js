// The clean video from end to end (needs a hardware encoder, or MMC_KC_SOFTWARE_TEST=1):
//   npx electron test/killclipper/clean-electron.js          and again with KC_PART=2: resized, minimized, switched off, no hook
// The real client with a stand-in game: numbered frames, then window.__mmcClean, then
// a red bar where names would be. Records, saves two clips, and compares both videos.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-clean-'));
process.env.MMC_USER_DATA = data;
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: 120, kcFps: 60, kcLength: 5, kcAfter: 1, kcToast: false, bgCap: 0, hiddenCap: 0, killclipper: true, kcMods: true }));
const html = fs.readFileSync(path.join(__dirname, 'spike-game.html'), 'utf8')
  .replace('<canvas id="c"', '<div id="mainMenu" style="display:none"></div><canvas id="gameCanvas"').replace("const gl = c.", "const c = document.getElementById('gameCanvas'); const gl = c.")
  .replace('let cap = 120', 'let cap = 1e9')
  .replace('gl.drawArrays(4, 0, N * 6);', `gl.drawArrays(4, 0, N * 6); window.fn = (window.fn || 0) + 1; gl.enable(gl.SCISSOR_TEST);
    const box = (x, y, w, h, r, g, b) => { gl.scissor(x, y, w, h); gl.clearColor(r, g, b, 1); gl.clear(16384); };
    for (let i = 0; i < 14; i++) { const v = (fn >> i) & 1; box(600 + i * 32, 300, 32, 32, v, v, v); }
    box(600, 400, 100, 60, 0.46, 0.57, 0.36); window.flushed = 0; window.hooks = (window.hooks || 0) + (window.__mmcClean ? 1 : 0); if (window.__mmcClean) window.__mmcClean({ endFrame() { flushed++; } });
    box(200, 200, 300, 60, 1, 0, 0); gl.disable(gl.SCISSOR_TEST);`)
  .split('requestAnimationFrame(').join('requestAnimFrame(');
fs.writeFileSync(path.join(data, 'index.html'), html);
process.env.MMC_URL = 'file://' + path.join(data, 'index.html');
const { app, BrowserWindow, ipcMain } = require('electron');
require('../../src/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch { /* not yet */ } await sleep(100); } return false; };
const game = () => BrowserWindow.getAllWindows().find((w) => /index\.html$/.test(w.webContents.getURL()));
const ev = () => ({ sender: game().webContents });
const state = () => { const e = ev(); ipcMain.emit('kc:state', e); return e.returnValue; };
const dir = path.join(data, 'clips', 'killclipper');
const clips = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).clips; } catch { return []; } };
let bad = 0; const ok = (v, t) => { console.log((v ? 'ok   ' : 'FAIL ') + t); if (!v) bad++; };
setTimeout(() => { console.log('FAIL time limit'); app.exit(1); }, 75000);

// Every frame of a video: its time, the number painted in it, and whether the red bar is there.
const reader = `async (file, sizeW) => { const { read } = require(${JSON.stringify(path.join(__dirname, '../../src/killclipper/mp4read.js'))}), fs = require('fs');
  const m = await read(file), all = new Uint8Array(fs.readFileSync(file)), k = Object.assign(document.createElement('canvas'), { width: 16, height: 1 }), x = k.getContext('2d', { willReadFrequently: true }), out = []; let err = null;
  const dec = new VideoDecoder({ error: (e) => { err = e; }, output: (f) => { const s = f.displayWidth / sizeW, H = f.displayHeight;
    for (let i = 0; i < 14; i++) x.drawImage(f, (610 + i * 32) * s, H - 322 * s, 12 * s, 12 * s, i, 0, 1, 1);
    x.drawImage(f, 340 * s, H - 236 * s, 12 * s, 12 * s, 14, 0, 1, 1);
    x.drawImage(f, 640 * s, H - 440 * s, 20 * s, 20 * s, 15, 0, 1, 1); const d = x.getImageData(0, 0, 16, 1).data; const cs = JSON.stringify(f.colorSpace); let n = 0; for (let i = 0; i < 14; i++) if (d[i * 4 + 1] > 127) n |= 1 << i;
    out.push({ n, ms: f.timestamp / 1000, red: d[56] > 200 && d[57] < 60 && d[58] < 60, rgb: [d[60], d[61], d[62]], cs }); f.close(); } });
  dec.configure({ codec: m.string, description: m.description, codedWidth: m.width, codedHeight: m.height });
  for (const s of m.samples) { while (!err && dec.decodeQueueSize > 8) await new Promise((r) => setTimeout(r, 2)); if (err) throw err; dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.ts, data: Buffer.from(all.subarray(s.at, s.at + s.size)) })); }
  await dec.flush(); dec.close(); return { w: m.width, h: m.height, dur: out[out.length - 1].ms / 1000, out }; }`;
app.whenReady().then(async () => {
  await until(() => game() && !game().webContents.isLoading(), 15000);
  game().setAlwaysOnTop(true); game().showInactive();
  ok(await until(() => state().state === 'recording' && state().stats, 20000), 'recording');
  await sleep(6000);
  const js = (c) => game().webContents.executeJavaScript(c, true), size = await js('({ w: gameCanvas.width, h: gameCanvas.height, hooks })');
  ok(size.hooks > 60, 'the game page copies while recording');
  const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false } });
  w.webContents.on('render-process-gone', (_e, x) => console.log('reader gone: ' + JSON.stringify(x)));
  await w.loadFile(path.join(__dirname, 'check.html'));
  const check = async (what) => {
    const n = clips().length;
    ipcMain.emit('mmc:kc-save', ev());
    ok(await until(() => clips().length > n && clips()[n].clean, 6000), what + ': saved with a clean video');
    const c = clips()[n]; if (!c || !c.clean) return;
    const q = c.clean, f = path.join(dir, c.id + '.clean.mp4');
    ok(fs.existsSync(f) && fs.statSync(f).size === q.bytes, `file beside the clip, ${JSON.stringify(q)}`);
    const go = (p) => w.webContents.executeJavaScript(`(${reader})(${JSON.stringify(p)}, ${size.w})`);
    const a = await go(path.join(dir, c.file)), b = await go(f);
    if (process.env.KC_SHOW) for (const v of [a, b]) console.log(v.w, v.h, v.out.length, 'red', v.out.filter((x) => x.red).length, v.out.slice(100, 130).map((x) => x.n + '@' + x.ms.toFixed(0)).join(' '));
    ok(a.out.every((x) => x.red) && b.out.filter((x) => x.red).length < b.out.length / 10, 'the names\' red bar is in the clip and not in the clean video');
    // The same painted number in both: how much earlier is it in the clean video?
    const at = new Map(a.out.map((x) => [x.n, x.ms])), late = b.out.filter((x) => at.has(x.n)).map((x) => at.get(x.n) - x.ms - q.offMs).sort((x, y) => x - y), L = (p) => late[Math.floor(p * (late.length - 1))];
    ok(late.length > 40 && L(0.02) > -20 && L(0.98) < 90 && L(0.98) - L(0.02) < 25, `same moments: clean is ${[0, 0.02, 0.5, 0.98, 1].map((p) => (late.length ? L(p) : NaN).toFixed(0)).join(' / ')} ms ahead of the clip (${late.length} frames in both)`);
    ok(q.offMs <= 0 && q.offMs > -1100 && q.offMs / 1000 + b.dur > c.durMs / 1000 - 0.15, `covers the whole clip (${q.offMs} ms, ${b.dur.toFixed(2)} s for ${c.durMs / 1000} s)`);
    ok(q.fps > 50 && q.fps < 66, q.fps + ' pictures a second');
    const col = (v) => v.out[v.out.length >> 1];
    ok([0, 1, 2].every((i) => Math.abs(col(a).rgb[i] - col(b).rgb[i]) <= 8) && col(a).cs === col(b).cs, `same colours: ${col(a).rgb} ${col(a).cs} / ${col(b).rgb} ${col(b).cs}`);
    ok(b.w === q.w && b.h === q.h, 'its size is in the list');
  };
  if (process.env.KC_PART === '2') {
    const g = game(), going = async () => { const h = await js('hooks'); await sleep(500); return await js('hooks') > h; };
    g.setContentSize(1000, 640); await sleep(1500); ok(await until(() => state().state === 'recording' && state().stats, 8000), 'resized: recording again'); await sleep(6000);
    Object.assign(size, await js('({ w: gameCanvas.width, h: gameCanvas.height })')); await check('after a resize');
    g.minimize(); await sleep(2500); g.restore(); g.showInactive(); await sleep(500);
    ok(await until(() => state().state === 'recording', 8000) && await going(), 'minimized and back: still copying');
    ipcMain.emit('mmc:set', ev(), 'killclipper', false); await sleep(800); ok(!await going(), 'Killclipper off in a match: no copies');
    await js('window.realHook = Object.getOwnPropertyDescriptor(window, "__mmcClean"); Object.defineProperty(window, "__mmcClean", { configurable: true, get: () => null, set() {} }); 0');
    ipcMain.emit('mmc:set', ev(), 'killclipper', true); ok(await until(() => state().state === 'recording' && state().stats, 15000), 'on again, now the game never calls');
    await sleep(10500); const n = clips().length; ipcMain.emit('mmc:kc-save', ev()); ok(await until(() => clips().length > n, 5000) && !clips()[n].clean, 'the clip is saved without a clean video');
    ok(/clean video off: the game never asked/.test(fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8')), 'and the log says why'); w.destroy(); return;
  }
  await check('clip 1');
  // The page loads again while recording: it asks for a new channel
  game().webContents.reload(); await sleep(500); await until(() => state().state === 'recording' && state().stats, 15000); await sleep(6000);
  await check('after a reload');
  // Switched off: nothing is copied any more, and clips come without it
  ipcMain.emit('mmc:set', ev(), 'kcMods', false); await sleep(500);
  const h = await js('hooks'); await sleep(500);
  ok(await js('hooks') === h, 'Mod Choices off: no copies'); w.destroy();
}).catch((e) => { bad++; console.log('FAIL ' + e.stack); }).then(() => {
  console.log(fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => /clean/.test(l) && !/ page file/.test(l)).join('\n'));
  console.log(bad ? bad + ' failed' : 'all passed'); app.exit(bad ? 1 : 0);
});
