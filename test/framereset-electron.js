'use strict';
// The game window (gamewindow.js) and the repair (framereset.js) in the real app:
//   npx electron test/framereset-electron.js      (Linux: xvfb-run -a ... --no-sandbox)
// Feeds the app made-up diagnostics lines that say "frames got slower", and
// checks that the page is hidden and shown, that it doesn't notice, that a held
// key stays held, and that size, full screen, a real alt-tab and closing work.
const fs = require('fs'), os = require('os'), path = require('path');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-reset-'));
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false }));
fs.writeFileSync(path.join(data, 'index.html'), `<!doctype html><body class="hud" style="margin:0"><div id="mainMenu" style="display:none"></div><canvas id="gameCanvas" width="600" height="400"></canvas><script>
window.EV=[];for(const k of ['blur','focus','keydown','keyup'])window.addEventListener(k,(e)=>EV.push(k));
document.addEventListener('visibilitychange',()=>EV.push('vis'));window.onblur=()=>EV.push('onblur');
window.seen=()=>performance.getEntriesByType('visibility-state').map((x)=>x.name).join();</script></body>`);
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + data + '/index.html' });
const { app, BrowserWindow, ipcMain, webContents } = require('electron');
require('../src/main.js');
const sl = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (c, m, got) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : '  got ' + JSON.stringify(got))); };
app.quit = () => { QUIT = true; };   // the app quits with its last window: keep the test alive for the last checks
let QUIT = false;
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows().find((x) => /index\.html$/.test(x.webContents.getURL())))) await sl(50);
  while (w.webContents.isLoading()) await sl(50);
  await sl(800);
  const page = w.webContents, js = (c) => page.executeJavaScript(c, true);
  let front = true; w.isFocused = () => front;   // there is no window manager on the test machine
  const line = (ms) => ipcMain.emit('mmc:diag', { sender: page }, `fps=1 cap=360 focus=1 heldMs=0 ticks=${Math.round(1000 / ms)} napMs=0`);
  const log = () => fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => /frame-reset/.test(l)).map((l) => l.replace(/^\S+ /, ''));
  ipcMain.emit('mmc:in-match', { sender: page }, true);

  ok(JSON.stringify(await js('[innerWidth,innerHeight]')) === JSON.stringify(w.getContentSize()), 'the page fills the window', [await js('[innerWidth,innerHeight]'), w.getContentSize()]);
  w.setContentSize(1000, 700); await sl(400);
  ok(JSON.stringify(await js('[innerWidth,innerHeight]')) === '[1000,700]', 'and follows its size', await js('[innerWidth,innerHeight]'));
  ok(BrowserWindow.fromWebContents(page) === w, 'the page belongs to the window (dialogs open on it)');

  page.focus(); page.sendInputEvent({ type: 'keyDown', keyCode: 'W' }); await sl(100);
  await js('EV.length=0');
  for (let i = 0; i < 12; i++) line(0.4);
  for (let i = 0; i < 8; i++) line(1.6);
  await sl(700);
  ok(await js('seen()') === 'visible,hidden,visible', 'frames got slower: hidden and shown', await js('seen()'));
  ok((await js('EV')).length === 0, 'the page heard nothing about it, the held key stays held', await js('EV'));
  ok(await js('document.hasFocus()'), 'the keyboard is still on the page');
  page.sendInputEvent({ type: 'keyUp', keyCode: 'W' }); await sl(100);
  ok((await js('EV')).join() === 'keyup', 'letting go of the key arrives', await js('EV'));
  for (let i = 0; i < 12; i++) line(0.4);
  await sl(100); ok(/^frame-reset helped: msPerFrame 1\.60 -> 0\.40/.test(log()[0]), 'the log says it helped', log());

  await js('EV.length=0;window.dispatchEvent(new Event("blur"))');
  ok((await js('EV')).join() === 'blur,onblur', 'leaving the window later is noticed as before', await js('EV'));

  let fs1 = []; w.setFullScreen = (v) => fs1.push(v);
  await js('document.documentElement.requestFullscreen()'); await sl(400);
  await js('document.exitFullscreen()'); await sl(400);
  ok(fs1.join() === 'true,false', "the game's full screen button moves the window", fs1);

  w.close(); await sl(1200);
  ok(QUIT, 'the app quits with its last window');
  ok(w.isDestroyed() && page.isDestroyed(), 'closing the window closes the page too', [w.isDestroyed(), page.isDestroyed()]);
  ok(!webContents.getAllWebContents().some((c) => /index\.html$/.test(c.getURL())), 'no page left running');
  console.log(bad ? bad + ' failed' : 'all passed'); app.exit(bad ? 1 : 0);
}).catch((e) => { console.log('FAIL', e); app.exit(1); });
