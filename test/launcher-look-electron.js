// Launcher look: opens the real launcher page with a mocked app side, checks
// that it follows the client's theme (Dark Theme + Accent) live, and saves a
// screenshot of every page to MMC_SHOT_DIR when set.
//   npx electron test/launcher-look-electron.js   (MMC_TEST_LOG=<file> under xvfb)
'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const servers = require('../src/servers');
app.disableHardwareAcceleration();

const LIST = [
  { region: 'us-east', name: '1', playerCount: 31, playerCapacity: 40 },
  { region: 'us-east', name: '2', playerCount: 40, playerCapacity: 40 },
  { region: 'eu-west', name: '1', playerCount: 22, playerCapacity: 40 },
];
const NOTES = '- **Server picker**: choose the server PLAY joins.\n- Hat shop scroll speed and size settings.';
const VERS = [
  { version: '1.0.37', tag: 'v1.0.37', beta: true, date: '2026-12-14', notes: NOTES },
  { version: '1.0.36', tag: 'v1.0.36', beta: false, date: '2026-12-13', notes: '- Turret reload bar.\n- Fixes for the private lobby prompt.' },
  { version: '1.0.35', tag: 'v1.0.35', beta: false, date: '2026-12-11', notes: '- Motion blur rewrite.' },
];
const cfg = { fpsCap: 0, lobbyCap: 60, hpMode: 'percent', pickServer: 'us-east:1', reloadDots: true, damageNumbers: false, ksKeys: true,
  showLauncher: true, autoUpdate: true, showOnlineCount: true, discordPresence: true, netHud: false, blockAds: true,
  themeOn: true, themeAccent: '#7ee559', themePanel: '#141418' };
let win;
ipcMain.on('launcher:info', (e) => { e.returnValue = { version: '1.0.37', platform: process.env.MMC_PLATFORM || process.platform, config: { ...cfg }, update: { state: 'none', version: '1.0.37' } }; });
ipcMain.on('mmc:online-get', (e) => { e.returnValue = 128; });
ipcMain.handle('mmc:versions', async () => ({ ok: true, list: VERS, current: '1.0.37' }));
ipcMain.handle('launcher:servers', (_e, mode) => servers.fetchServers(async () => ({ ok: true, status: 200, json: async () => (mode === 'normal' ? LIST : []) }), mode));
ipcMain.on('mmc:set', (_e, k, v) => { cfg[k] = v; win.webContents.send('mmc:cfg', k, v); });
ipcMain.on('launcher:play', () => {});

const LOG = process.env.MMC_TEST_LOG; const _log = console.log; console.log = (...a) => { _log(...a); if (LOG) fs.appendFileSync(LOG, a.join(' ') + '\n'); };
const SHOT = process.env.MMC_SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  if (!process.env.MMC_ALLOW_NET) require('electron').session.defaultSession.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_d, cb) => cb({ cancel: true }));
  win = new BrowserWindow({ width: 1080, height: 660, frame: false, show: true, backgroundColor: '#0d1013', webPreferences: { preload: path.join(__dirname, '../src/launcher/preload.js'), contextIsolation: true, sandbox: true, spellcheck: false } });
  win.webContents.on('console-message', (_e, l, m) => console.log('page:', m));
  await win.loadFile(path.join(__dirname, '../src/launcher/index.html'));
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { if (SHOT) fs.writeFileSync(path.join(SHOT, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  await wait(1200);
  for (const page of ['home', 'clips', 'settings', 'versions', 'about']) {
    await js(`document.querySelector('.nav[data-page="${page}"]').click()`); await wait(400); await shot('launcher-' + page);
  }
  await js(`document.querySelector('.nav[data-page="home"]').click()`); await wait(300);
  if (process.env.MMC_LOOK_ONLY) { app.exit(0); return; }

  const accent = () => js(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`);
  ok((await accent()).toLowerCase() === '#7ee559', 'accent comes from Theme Accent');
  ok(await js(`!document.documentElement.classList.contains('light')`), 'dark when Dark Theme is on');
  win.webContents.send('mmc:cfg', 'themeAccent', '#5aa7ff'); await wait(200);
  ok((await accent()).toLowerCase() === '#5aa7ff', 'accent follows a live change');
  ok(await js(`getComputedStyle(document.getElementById('play')).backgroundColor`) === 'rgb(90, 167, 255)', 'PLAY uses the accent');
  await shot('launcher-home-blue');
  win.webContents.send('mmc:cfg', 'themeAccent', '#ffe066'); await wait(200);
  ok(await js(`getComputedStyle(document.getElementById('play')).color`) !== 'rgb(255, 255, 255)', 'light accent gets dark text on PLAY');
  win.webContents.send('mmc:cfg', 'themeOn', false); await wait(200);
  ok((await accent()).toLowerCase() === '#7ee559', 'Dark Theme off: default green accent');
  ok(await js(`document.documentElement.classList.contains('light')`), 'Dark Theme off: light launcher');
  await shot('launcher-home-light');
  win.webContents.send('mmc:cfg', 'themeOn', true); await wait(200);
  // every control is still there and wired
  for (const id of ['play', 'sandbox', 'pickServer', 'serverLink', 'qCap', 'qHp', 'qKs', 'news', 'allNotes', 'updCheck', 'online', 'status', 'wMin', 'wClose'])
    ok(await js(`!!document.getElementById('${id}')`), '#' + id + ' present');
  ok(await js(`document.getElementById('pickServer').value`) === 'us-east:1', 'server pick shown');
  console.log(fails ? `${fails} FAILED` : 'all passed');
  app.exit(fails ? 1 : 0);
});
