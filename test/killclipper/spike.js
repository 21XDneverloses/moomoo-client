'use strict';
// Killclipper feasibility check: does this computer's Electron capture the game
// page from the GPU, and which hardware encoders does it have?
//   npx electron test/killclipper/spike.js        (own temporary data folder)
// Prints JSON lines: encoder support, then off / on runs with frame pacing,
// CPU per process, captured / encoded / dropped frames.
const { app, BrowserWindow, session, ipcMain, screen } = require('electron');
const path = require('path'), os = require('os'), fs = require('fs');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kc-spike-')));
app.commandLine.appendSwitch('disable-frame-rate-limit');
app.commandLine.appendSwitch('disable-gpu-vsync');
for (const s of ['disable-renderer-backgrounding', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(s);
if (process.platform !== 'win32') { app.commandLine.appendSwitch('ignore-gpu-blocklist'); app.commandLine.appendSwitch('enable-zero-copy'); }
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('force_high_performance_gpu');
const out = (o) => console.log('KC ' + JSON.stringify(o));
const { execFile } = require('child_process');
// how busy the graphics card is, % (Mac: ioreg, NVIDIA: nvidia-smi); null = can't tell
const gpuPct = () => new Promise((r) => {
  const mac = process.platform === 'darwin';
  execFile(mac ? 'ioreg' : 'nvidia-smi', mac ? ['-r', '-d', '1', '-c', 'IOAccelerator'] : ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], (e, o) => {
    const m = !e && (mac ? /"Device Utilization %"=(\d+)/ : /(\d+)/).exec(o); r(m ? Number(m[1]) : null); });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const g = new BrowserWindow({ width: 1400, height: 900, webPreferences: { backgroundThrottling: false } });
  await g.loadFile(path.join(__dirname, 'spike-game.html'));
  const s = session.fromPartition('kc-spike');
  s.setDisplayMediaRequestHandler((r, cb) => cb({ video: g.webContents.mainFrame }));
  const r = new BrowserWindow({ show: false, webPreferences: { session: s, backgroundThrottling: false } });
  await r.loadFile(path.join(__dirname, 'spike-rec.html'));
  const info = await app.getGPUInfo('basic').catch(() => ({}));
  out({ platform: process.platform, arch: process.arch, os: os.release(), cpu: os.cpus()[0].model, cores: os.cpus().length, electron: process.versions.electron, chrome: process.versions.chrome,
    display: screen.getPrimaryDisplay().size, scale: screen.getPrimaryDisplay().scaleFactor, hz: screen.getPrimaryDisplay().displayFrequency, gpu: info.gpuDevice, feat: app.getGPUFeatureStatus().video_encode });
  out({ support: await r.webContents.executeJavaScript('support()') });
  const run = async (name, cap, rec) => {
    await g.webContents.executeJavaScript(`setCap(${cap})`);
    if (rec) { const bad = await r.webContents.executeJavaScript(`start(${JSON.stringify(rec)}).then(() => '', (e) => String(e))`, true); if (bad) { out({ run: name, cap, startError: bad }); return; } }
    await wait(2000);
    app.getAppMetrics();
    const c0 = new Map(app.getAppMetrics().map((m) => [m.pid, m.cpu.cumulativeCPUUsage || 0])), t0 = Date.now();
    await g.webContents.executeJavaScript('reset()');
    const gpu = [];
    for (let i = 0; i < 8; i++) { await wait(1000); gpu.push(await gpuPct()); }
    const game = await g.webContents.executeJavaScript('stats()'), dt = (Date.now() - t0) / 1000, cpu = {};
    for (const m of app.getAppMetrics()) { const k = m.pid === g.webContents.getOSProcessId() ? 'game' : m.pid === r.webContents.getOSProcessId() ? 'recorder' : m.type; cpu[k] = +(((cpu[k] || 0) + (m.cpu.cumulativeCPUUsage - (c0.get(m.pid) || 0)) / dt)).toFixed(3); }
    out({ run: name, cap, gpuPct: gpu.every((v) => v == null) ? null : +(gpu.reduce((a, b) => a + b, 0) / gpu.length).toFixed(1), game, cpuCores: cpu, rec: rec ? await r.webContents.executeJavaScript('stop()') : null });
    await wait(500);
  };
  if (process.env.KC_QUICK) {
    const id = process.env.KC_TAB === '1' ? g.webContents.getMediaSourceId(r.webContents) : '';
    await run('off', 120, null);
    for (const codec of ['hvc1.1.6.L156.B0', 'avc1.640034']) await run('on', 120, { codec, fps: 120, h: 1080, bitrate: 12e6, tab: id });
    await run('off', 120, null);
    app.exit(0); return;
  }
  for (const cap of [120, 144, 240]) {
    await run('off', cap, null);
    for (const codec of ['hvc1.1.6.L156.B0', 'avc1.640034']) await run('on', cap, { codec, fps: Math.min(cap, 144), h: 1080, bitrate: 16e6 });
  }
  await run('on', 120, { codec: 'hvc1.1.6.L156.B0', fps: 60, h: 1080, bitrate: 12e6 });
  await run('off', 120, null);
  app.exit(0);
});
