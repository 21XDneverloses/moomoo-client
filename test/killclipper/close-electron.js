// Closing the last window ends the client, also with Killclipper's hidden recorder:
//   xvfb-run -a npx electron --no-sandbox test/killclipper/close-electron.js
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), { app, BrowserWindow } = require('electron');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-close-')), page = path.join(data, 'index.html');
fs.writeFileSync(page, '<!doctype html><title>game</title><canvas id="gameCanvas"></canvas>');
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + page, MMC_KC_SOFTWARE_TEST: '1' });
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsUnlock: false, cpuSaver: false, pickServer: false, killclipper: true }));
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
require('../../src/main.js');
const all = () => BrowserWindow.getAllWindows(), recorder = () => all().find((w) => /killclipper/i.test(w.webContents.getURL())), game = () => all().find((w) => w.webContents.getURL().endsWith('index.html') && !/killclipper/i.test(w.webContents.getURL()));
let quitting = false; app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { ok(quitting, 'then it ends by itself'); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exitCode = bad ? 1 : 0; });
app.whenReady().then(async () => {
  for (let i = 0; i < 100 && !(recorder() && game()); i++) await sleep(150);
  ok(recorder() && game(), 'the game and the hidden recorder are open'); await sleep(1500);
  const saving = new BrowserWindow({ show: false });        // stands for a clip that is still being saved
  game().close(); await sleep(1800); ok(!game() && !quitting, 'the game is closed; a video in the making is waited for');
  saving.destroy(); await sleep(8000); console.log('FAIL still running'); app.exit(1);
});
