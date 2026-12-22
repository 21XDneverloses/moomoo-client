// What Killclipper costs: the real client (src/main.js) with a stand-in WebGL
// scene, off / on / off / on at each FPS cap. Needs a hardware encoder; about
// a minute per cap. Prints one KCB line per run, then a table.
//   npx electron test/killclipper/bench.js [caps, e.g. 120,144] [seconds]
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const { spawn } = require('child_process');
const args = process.argv.slice(2).filter((a) => /^[\d,]+$/.test(a));
const caps = (args[0] || '120,144').split(',').map(Number), secs = Number(args[1]) || 10;
// Folders of earlier runs (Windows can't delete one while its own app still runs)
for (const f of fs.readdirSync(os.tmpdir())) if (/^kc-bench-\w{6}$/.test(f)) { try { fs.rmSync(path.join(os.tmpdir(), f), { recursive: true, force: true }); } catch { /* in use */ } }
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-bench-'));
process.env.MMC_USER_DATA = data;
if (process.env.KC_SOFT) process.env.MMC_KC_SOFTWARE_TEST = '1';
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: caps[0], kcLength: 5, kcAfter: 1, kcToast: false, bgCap: 0, hiddenCap: 0, ...JSON.parse(process.env.KC_CFG || '{}') }));
const html = fs.readFileSync(path.join(__dirname, 'spike-game.html'), 'utf8').replace('<canvas id="c"', '<div id="mainMenu" style="display:none"></div><canvas id="c"').replace('let cap = 120', 'let cap = 1e9')
  .replace('iv = 1000 / cap;', 'iv = 1000 / (window.wantFps || 1e9);')
  // the frame's number in 14 squares, bottom left: check.js reads it back from the clip
  .replace('gl.drawArrays(4, 0, N * 6);', 'gl.drawArrays(4, 0, N * 6); window.fn = (window.fn || 0) + 1; gl.enable(gl.SCISSOR_TEST); for (let i = 0; i < 14; i++) { const v = (fn >> i) & 1, q = 16 * devicePixelRatio; gl.scissor(i * q, 0, q, q); gl.clearColor(v, v, v, 1); gl.clear(16384); } gl.disable(gl.SCISSOR_TEST);')
  // the game's own loop call: the client's cap and pacing work on this one, not on requestAnimationFrame
  .split('requestAnimationFrame(').join('requestAnimFrame(');
fs.writeFileSync(path.join(data, 'index.html'), html);
process.env.MMC_URL = 'file://' + path.join(data, 'index.html');
const { app, BrowserWindow, ipcMain } = require('electron');
require('../../src/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const game = () => BrowserWindow.getAllWindows().find((w) => /index\.html$/.test(w.webContents.getURL()));
const js = (c) => game().webContents.executeJavaScript(c, true);
const ev = () => ({ sender: game().webContents });
const set = (k, v) => ipcMain.emit('mmc:set', ev(), k, v);
const state = () => { const e = ev(); ipcMain.emit('kc:state', e); return e.returnValue; };
const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch { /* not yet */ } await sleep(100); } return false; };
// One helper process for the whole run: starting one every second held the app up
// and made CPU Saver's rests late, which the client itself never does.
let gpuNow = null;
const mac = process.platform === 'darwin';
const helper = mac ? spawn('sh', ['-c', 'while :; do ioreg -r -d 1 -c IOAccelerator | grep -o \'"Device Utilization %"=[0-9]*\' | head -1; sleep 1; done'])
  : spawn('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits', '-l', '1']);
helper.on('error', () => { /* no GPU numbers here */ });
helper.stdout.on('data', (d) => { const m = /(\d+)\s*$/.exec(String(d)); if (m) gpuNow = Number(m[1]); });
// CPU seconds each kind of process has used so far
const cpu = () => { const t = {}; for (const p of app.getAppMetrics()) { const k = p.pid === game().webContents.getOSProcessId() ? 'game' : p.type === 'Tab' ? 'recorder' : p.type; t[k] = (t[k] || 0) + (p.cpu.cumulativeCPUUsage || 0); } return t; };
const clips = () => { try { const j = JSON.parse(fs.readFileSync(path.join(data, 'clips', 'killclipper', 'index.json'), 'utf8')); return j.clips || j; } catch { return []; } };

async function run(cap, on) {
  set('fpsCap', cap); set('killclipper', on);
  if (on && !(await until(() => state().state === 'recording' && state().stats, 15000))) return { cap, on, error: state() };
  await sleep(4000);
  await js(`window.wantFps = ${cap || 0}; reset()`); const c0 = cpu(), at = Date.now();
  // KC_INPUT=1: like a fight, the mouse moving with the button held, and keys pressed
  let hands = [];
  if (process.env.KC_INPUT) {
    await js("window.keyLate = []; if (!window.keyOn) { window.keyOn = 1; addEventListener('keydown', (e) => keyLate.push(performance.now() - e.timeStamp)); } 0");
    const wc = game().webContents; let x = 0;
    wc.sendInputEvent({ type: 'mouseDown', x: 300, y: 300, button: 'left', clickCount: 1 });
    const only = process.env.KC_INPUT;      // 'keys' or 'moves': only those
    hands = [setInterval(() => { if (only !== 'keys') for (let i = 0; i < 2; i++) { x += 7; wc.sendInputEvent({ type: 'mouseMove', x: 200 + x % 800, y: 300 + (x >> 3) % 200, movementX: 7, movementY: 0, button: 'left', modifiers: ['leftButtonDown'] }); } }, 4),
      setInterval(() => { if (only !== 'moves') wc.sendInputEvent({ type: 'keyDown', keyCode: 'W' }); if (only !== 'moves') wc.sendInputEvent({ type: 'keyUp', keyCode: 'W' }); }, 73)];
  }
  const g = [], seen = []; const t = setInterval(() => { if (gpuNow != null) g.push(gpuNow); if (on && state().stats) seen.push(state().stats); }, 1000);
  await sleep(secs * 1000);
  const dt = (Date.now() - at) / 1000, c = cpu(), f = await js('stats()'); clearInterval(t); hands.forEach(clearInterval);
  if (hands.length) { game().webContents.sendInputEvent({ type: 'mouseUp', x: 300, y: 300, button: 'left', clickCount: 1 }); const k = (await js('keyLate')).sort((a, b) => a - b); f.keyMs = [0.5, 0.95, 1].map((p) => +(k[Math.floor(p * (k.length - 1))] || 0).toFixed(1)); }
  for (const k in c) c[k] = (c[k] - (c0[k] || 0)) / dt;
  const r = { cap, on, minimized: game().isMinimized(), focus: await js('document.hasFocus()'), ...f, cpuCores: +(Object.values(c).reduce((a, b) => a + b, 0)).toFixed(2), cpuBy: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +v.toFixed(2)])), gpuPct: g.length ? Math.round(g.reduce((a, b) => a + b, 0) / g.length) : null };
  // the client's own once-a-second lines of this run
  const lines = fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => / ticks=\d/.test(l)).slice(-secs), avg = (k) => Math.round(lines.reduce((a, l) => a + Number((new RegExp(' ' + k + '=(\\d+)').exec(l) || [0, 0])[1]), 0) / (lines.length || 1));
  r.loop = { ticks: avg('ticks'), naps: avg('naps'), napMs: avg('napMs'), napLate: avg('napLate'), bgSecs: lines.filter((l) => / bg=1/.test(l)).length, pausedSecs: lines.filter((l) => / nap(Paused|Off)=/.test(l)).length, taskMax: avg('taskMax') };
  if (on) {
    const s = state(), n = clips().length;
    ipcMain.emit('mmc:kc-save', ev()); await until(() => clips().length > n, 5000);
    const k = clips().sort((a, b) => b.at - a.at)[0] || {};
    r.rec = { codec: s.codec, size: s.w + 'x' + s.h, fps: s.fps, askMbps: s.mbps, note: s.note, dropped: seen.reduce((a, x) => a + x.drop, 0), queueMax: Math.max(0, ...seen.map((x) => x.qMax)), gotFps: +(seen.reduce((a, x) => a + x.fps, 0) / (seen.length || 1)).toFixed(1), gapMaxMs: +Math.max(0, ...seen.map((x) => x.gapMaxMs)).toFixed(1), mbps: +(seen.reduce((a, x) => a + x.mbps, 0) / (seen.length || 1)).toFixed(1), bufferMB: seen.length ? Math.round(seen[seen.length - 1].ringMB) : 0 };
    const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false } });
    await w.loadFile(path.join(__dirname, 'check.html')); const h = await js('innerHeight');
    const frames = await w.webContents.executeJavaScript(`window.pageH = ${h}; check(${JSON.stringify(path.join(data, 'clips', 'killclipper', k.file))}).catch((e) => String(e))`); w.destroy();
    r.clip = { frames, s: k.durMs / 1000, fps: k.fps, gapMaxMs: k.gapMaxMs, MB: +(k.bytes / 1e6).toFixed(1) };
  }
  return r;
}
app.whenReady().then(async () => {
  await until(() => game() && !game().webContents.isLoading(), 15000); await sleep(2000);
  // In front, like while playing (a window behind others runs in background mode)
  const gw = game(); gw.setAlwaysOnTop(true); gw.minimize(); await sleep(400); gw.restore(); gw.focus(); await sleep(400);
  console.log('KCB focused ' + gw.isFocused());
  const all = [];
  for (const cap of caps) for (const on of [false, true, false, true]) { const r = await run(cap, on); all.push(r); console.log('KCB ' + JSON.stringify(r)); }
  console.log('KCB cap on   fps   p50  p99  max  late  cpu(cores) gpu%');
  for (const r of all) console.log(r.error ? `KCB ${r.cap} ${r.on} no recording` : `KCB ${r.cap} ${r.on ? 'on ' : 'off'} ${r.fps} ${r.p50} ${r.p99} ${r.max} ${r.late} ${r.cpuCores} ${r.gpuPct}`);
  if (process.env.KC_KEEP) { fs.cpSync(path.join(data, 'clips', 'killclipper'), process.env.KC_KEEP, { recursive: true }); }
}).catch((e) => console.log('KCB failed ' + e.stack)).then(() => { try { console.log(fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => /killclipper/.test(l)).map((l) => 'KCL ' + l).join('\n')); } catch { /* none */ } helper.kill(); try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* Windows: still in use */ } app.exit(0); });
