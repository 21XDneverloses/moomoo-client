// Launcher server picker in a real Electron window (mocked app side and
// server list): pick a region and a server, press PLAY / SANDBOX, check the
// link the launcher hands the app. A pasted link still wins. Saves a
// screenshot to MMC_SHOT_DIR when set.
//   npx electron test/launcher-servers-electron.js
'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const servers = require('../src/servers');
app.disableHardwareAcceleration();

const LIST = {
  normal: [
    { region: 'us-east', name: '1', playerCount: 31, playerCapacity: 40 },
    { region: 'us-east', name: '2', playerCount: 40, playerCapacity: 40 },
    { region: 'us-east', name: '3', playerCount: 12, playerCapacity: 40, auth: true },
    { region: 'eu-west', name: '1', playerCount: 22, playerCapacity: 40 },
    { region: 'sg', name: '1', playerCount: 7, playerCapacity: 40, restartAt: 1 },
  ],
  sandbox: [{ region: 'us-west', name: '5', playerCount: 3, playerCapacity: 40 }],
};
const cfg = { fpsCap: 0, lobbyCap: 60, hpMode: 'percent', pickServer: '', pickSandboxServer: '' };
const plays = [];
let win;
ipcMain.on('launcher:info', (e) => { e.returnValue = { version: '1.0.37', platform: process.platform, config: { ...cfg }, update: { state: 'none', version: '1.0.37' } }; });
ipcMain.on('mmc:online-get', (e) => { e.returnValue = null; });
ipcMain.handle('mmc:versions', async () => ({ ok: true, list: [], current: '1.0.37' }));
ipcMain.handle('launcher:servers', (_e, mode) => servers.fetchServers(async () => ({ ok: true, status: 200, json: async () => LIST[mode] }), mode));
ipcMain.on('mmc:set', (_e, k, v) => { cfg[k] = v; win.webContents.send('mmc:cfg', k, v); });
ipcMain.on('launcher:play', (_e, link, mode) => plays.push([link, mode]));

const LOG = process.env.MMC_TEST_LOG; const _log = console.log; console.log = (...a) => { _log(...a); if (LOG) fs.appendFileSync(LOG, a.join(' ') + '\n'); };
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  // no network in tests: the web font is skipped
  require('electron').session.defaultSession.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_d, cb) => cb({ cancel: true }));
  win = new BrowserWindow({ width: 1080, height: 660, show: true, webPreferences: { preload: path.join(__dirname, '../src/launcher/preload.js'), contextIsolation: true, sandbox: true } });
  console.log('loading');
  win.webContents.on('console-message', (_e, l, m) => console.log('page:', m));
  await win.loadFile(path.join(__dirname, '../src/launcher/index.html'));
  console.log('loaded');
  const js = (code) => win.webContents.executeJavaScript(code);
  await wait(500);
  const regions = await js(`[...document.querySelectorAll('#pickRegion option')].map(o => o.value + '|' + o.textContent)`);
  ok(regions.length === 4 && regions[0].startsWith('|Auto') && regions[1] === 'us-east|Miami · 83 playing', 'regions listed: ' + JSON.stringify(regions));
  ok(await js(`document.getElementById('pickName').disabled`), 'server box waits for a region');
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === null && plays.at(-1)[1] === 'normal', 'Auto: PLAY sends no link (as before)');

  await js(`var r = document.getElementById('pickRegion'); r.value = 'us-east'; r.dispatchEvent(new Event('change'))`);
  await wait(100);
  ok(cfg.pickServer === 'us-east:', 'region saved: ' + cfg.pickServer);
  const names = await js(`[...document.querySelectorAll('#pickName option')].map(o => o.value + '|' + o.textContent + (o.disabled ? '|off' : ''))`);
  ok(names.length === 4 && names[2].endsWith('|off') && /signed-in only/.test(names[3]), 'servers listed, full one disabled: ' + JSON.stringify(names));
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=us-east%3A', 'region only: ' + plays.at(-1)[0]);

  await js(`var n = document.getElementById('pickName'); n.value = '1'; n.dispatchEvent(new Event('change'))`);
  await wait(100);
  ok(cfg.pickServer === 'us-east:1', 'server saved: ' + cfg.pickServer);
  ok(/PLAY joins Miami 1/.test(await js(`document.getElementById('pickNote').textContent`)), 'note says where PLAY goes');
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=us-east%3A1', 'PLAY joins the picked server: ' + plays.at(-1)[0]);
  ok(/Starting on Miami 1/.test(await js(`document.getElementById('status').textContent`)), 'status names the server');
  if (process.env.MMC_SHOT_DIR) fs.writeFileSync(path.join(process.env.MMC_SHOT_DIR, 'picker-play.png'), (await win.webContents.capturePage()).toPNG());

  await js(`document.getElementById('serverLink').value = 'https://moomoo.io/?server=eu-west:1'; document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=eu-west:1', 'a pasted link still wins');
  await js(`document.getElementById('serverLink').value = ''`);

  await js(`document.querySelector('#pickSite [data-site="sandbox"]').click()`);
  await wait(300);
  ok((await js(`document.getElementById('pickRegion').value`)) === '', 'sandbox has its own pick (Auto)');
  await js(`document.getElementById('sandbox').click()`);
  ok(plays.at(-1)[0] === null && plays.at(-1)[1] === 'sandbox', 'SANDBOX on Auto sends no link');
  await js(`var r = document.getElementById('pickRegion'); r.value = 'us-west'; r.dispatchEvent(new Event('change'))`);
  await wait(100);
  await js(`var n = document.getElementById('pickName'); n.value = '5'; n.dispatchEvent(new Event('change'))`);
  await wait(100);
  await js(`document.getElementById('sandbox').click()`);
  ok(/Starting the sandbox on Silicon Valley 5/.test(await js(`document.getElementById('status').textContent`)), 'sandbox status names the server');
  ok(plays.at(-1)[0] === 'https://sandbox.moomoo.io/?server=us-west%3A5' && cfg.pickServer === 'us-east:1', 'SANDBOX joins its pick, PLAY pick kept');
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=us-east%3A1', 'PLAY still uses its own pick');
  if (process.env.MMC_SHOT_DIR) fs.writeFileSync(path.join(process.env.MMC_SHOT_DIR, 'picker-sandbox.png'), (await win.webContents.capturePage()).toPNG());

  // back to Auto clears the server
  await js(`document.querySelector('#pickSite [data-site="normal"]').click(); var r = document.getElementById('pickRegion'); r.value = ''; r.dispatchEvent(new Event('change'))`);
  await wait(100);
  ok(cfg.pickServer === '', 'Auto clears the pick');
  console.log(fails ? fails + ' failed' : 'all passed');
  app.exit(fails ? 1 : 0);
});
