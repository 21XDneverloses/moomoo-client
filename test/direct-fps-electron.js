'use strict';
// Direct to Screen must keep the FPS cap. Needs a real graphics card:
//   npx electron test/direct-fps-electron.js [cap] [off]
// The real app with its own empty data folder and a stand-in page whose canvas
// is desynchronized like the patched game's. Prints the median FPS with
// Killclipper's "recording" switch off and on (then there are no empty frames
// between game frames). `off` = the same without Direct to Screen. SRC=<folder>
// runs another copy of the client.
const fs = require('fs'), os = require('os'), path = require('path');
const off = process.argv.includes('off'), cap = Number(process.argv.find((a) => /^\d+$/.test(a))) || 144;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-direct-'));
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false,
  blockAds: false, fpsCap: cap, lobbyCap: cap, cpuSaver: true, directToScreen: !off }));
fs.writeFileSync(path.join(data, 'index.html'), `<!doctype html><body class="hud" style="margin:0;overflow:hidden"><div id="mainMenu" style="display:none"></div><canvas id="gameCanvas" style="width:100vw;height:100vh"></canvas><script>
const g=gameCanvas.getContext('webgl',{desynchronized:${!off},alpha:false,antialias:false});let n=0;(function f(){n++;g.enable(3089);g.scissor(0,0,9999,9999);g.clearColor(.4,.6,.3,1);g.clear(16384);g.scissor(n*7%250,60,40,40);g.clearColor(1,1,1,1);g.clear(16384);window.requestAnimFrame(f)})();</script></body>`);
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + data.replace(/\\/g, '/') + '/index.html' });
const { app, BrowserWindow } = require('electron');
require(path.join(path.resolve(process.env.SRC || path.join(__dirname, '..')), 'src/main.js'));
const sl = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows().find((x) => /index\.html$/.test(x.webContents.getURL())))) await sl(50);
  w.focus(); await sl(4000);
  const lines = () => fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => / ticks=/.test(l));
  const med = (l, k) => l.map((x) => +(x.match(new RegExp('\\b' + k + '=(\\d+)')) || [])[1]).sort((a, b) => a - b)[l.length >> 1];
  for (const rec of [false, true]) {
    await w.webContents.executeJavaScript(`window.postMessage({__mmc:'cfg',key:'kcRec',value:${rec}},'*');0`);
    await sl(1500); const from = lines().length; await sl(8000); const l = lines().slice(from);
    console.log(`direct=${off ? 'off' : 'on'} cap=${cap} recording=${rec} fps=${med(l, 'fps')} ticks=${med(l, 'ticks')} gapMax=${med(l, 'gapMax')} focus=${med(l, 'focus')}`);
  }
  app.exit(0);
}).catch((e) => { console.log('FAIL', e); app.exit(1); });
