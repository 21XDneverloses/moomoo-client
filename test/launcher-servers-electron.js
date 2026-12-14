// Launcher server picker in a real Electron window (mocked app side and
// server list): pick from the Server dropdown, press PLAY, check the link the
// launcher hands the app. A pasted link still wins. Saves a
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
const cfg = { fpsCap: 0, lobbyCap: 60, hpMode: 'percent', pickServer: '' };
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
  const pick = (v) => js(`var s = document.getElementById('pickServer'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change'))`).then(() => wait(100));
  const opts = await js(`[...document.querySelectorAll('#pickServer option')].map(o => (o.parentElement.label ? o.parentElement.label + ' > ' : '') + o.value + '|' + o.textContent + (o.disabled ? '|off' : ''))`);
  console.log(JSON.stringify(opts, null, 1));
  ok(opts[0] === '|Auto (the game picks)', 'Auto first');
  ok(opts[1] === 'Miami · 83 playing > us-east:|Best in Miami', 'region group with Best in region');
  ok(opts.some((o) => /us-east:2\|Miami 2 · 40\/40 · full\|off$/.test(o)), 'full server greyed out');
  ok(opts.some((o) => /us-east:3\|.* · sign-in$/.test(o)), 'sign-in server marked');
  ok(!opts.some((o) => /us-west/.test(o)), 'no sandbox servers in the PLAY list');
  ok((await js(`document.querySelectorAll('#pickSite, #pickRefresh, #pickRegion, #pickName, #pickNote').length`)) === 0, 'old extra controls gone');
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === null && plays.at(-1)[1] === 'normal', 'Auto: PLAY sends no link (as before)');

  await pick('us-east:');
  ok(cfg.pickServer === 'us-east:', 'region saved: ' + cfg.pickServer);
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=us-east%3A', 'best in region: ' + plays.at(-1)[0]);

  await pick('us-east:1');
  ok(cfg.pickServer === 'us-east:1', 'server saved: ' + cfg.pickServer);
  await js(`document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=us-east%3A1', 'PLAY joins the picked server: ' + plays.at(-1)[0]);
  ok(/Starting on Miami 1/.test(await js(`document.getElementById('status').textContent`)), 'status names the server');
  if (process.env.MMC_SHOT_DIR) fs.writeFileSync(path.join(process.env.MMC_SHOT_DIR, 'picker-play.png'), (await win.webContents.capturePage()).toPNG());

  await js(`document.getElementById('sandbox').click()`);
  ok(plays.at(-1)[0] === null && plays.at(-1)[1] === 'sandbox', 'SANDBOX unchanged (game picks)');
  await js(`document.getElementById('serverLink').value = 'https://moomoo.io/?server=eu-west:1'; document.getElementById('play').click()`);
  ok(plays.at(-1)[0] === 'https://moomoo.io/?server=eu-west:1', 'a pasted link still wins');
  await js(`document.getElementById('serverLink').value = ''`);

  await pick('');
  ok(cfg.pickServer === '', 'Auto clears the pick');
  console.log(fails ? fails + ' failed' : 'all passed');
  app.exit(fails ? 1 : 0);
});
