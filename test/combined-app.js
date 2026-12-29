// Everything of 1.0.71 at once, in the whole client with the stand-in game of Lighting:
//   xvfb-run -a npx electron --no-sandbox test/combined-app.js [out-dir]
// All on, all off, quick switching, resizing, a new life; pictures, errors, frames and memory.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'all-app-')), out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')) || path.join(data, 'shots');
fs.mkdirSync(out, { recursive: true }); process.env.MMC_USER_DATA = data;
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: 60, bgCap: 0, hiddenCap: 0, cpuSaver: false, themeAccent: '#ff8800' }));
const page = path.join(data, 'index.html');
fs.writeFileSync(page, require('./lighting/game').html({ effects: true, extra: 'window.run = (function(){' + require('./replay/handlers') + ';return run;})();' + `
// what the stand-in renderer can't draw is counted instead (the real one can)
window.drawn = 0; setTimeout(() => { for (const m of ['save','restore','translate','rotate','scale','beginPath','moveTo','lineTo','arc','closePath','fill','stroke','strokeRect','quadraticCurveTo','ellipse','rect','clip','fillText','strokeText','drawImage','fillRoundRect','setTransform']) if (!R[m]) R[m] = () => { drawn++; };
{ let i = 0, k = 0; const life = () => { run('config', { animals: [] }); run('spawn', ['a', 5, '21xd', 7000, 6300, 0, 100, 100, 35, 2], true); run('spawn', ['b', 7, 'bob', 7330, 6180, 0, 100, 100, 35, 5], false); };
window.life = life; life();
setInterval(() => { i++; run('move', [5, 7000 + i % 9, 6300, 0, 7, 7090, 6300, 314], [5,-1,4,3,'MOO',0,0,0,0,0, 7,-1,5,1,null,0,0,0,0,0], []);
  if (i % 3 === 0) { run('attack', 5, 1, 4); run('attack', 7, 0, 5); run('text', 7090, 6300, 40, 1); }
  if (i % 5 === 0) run('objects', [500 + i, 7000 + (i * 37) % 400, 6100, 0, 50, null, 6, i % 2 ? 5 : 7]); if (i % 5 === 3) run('killObject', 500 + i - 3);
  if (i % 20 === 0) { run('health', 7, 0); run('value', 'kills', ++k, 1); } if (i % 20 === 4) run("health", 7, 100); }, 111); } }, 0);` }));
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
for (const [a, b] of [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader'], ['ignore-gpu-blocklist'], ['js-flags', '--expose-gc']]) app.commandLine.appendSwitch(a, b);
app.on('window-all-closed', () => {}); require('../src/main.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), game = () => BrowserWindow.getAllWindows().find((w) => /all-app-.*index\.html/.test(w.webContents.getURL())), js = (c) => game().webContents.executeJavaScript(c, true);
const set = (o) => { for (const k in o) ipcMain.emit('mmc:set', { sender: game().webContents }, k, o[k]); }, errors = [];
const shot = async (n) => fs.writeFileSync(path.join(out, n + '.png'), (await game().webContents.capturePage()).toPNG());
const ON = ['lightOn', 'glowOn', 'weatherOn', 'fxKill', 'fxSwing', 'fxBreak', 'fxPlace', 'replayOn', 'replayAuto'], all = (v) => Object.fromEntries(ON.map((k) => [k, v]));
const rate = async (ms) => { const a = await js('frames'), t = Date.now(); await sleep(ms); return (await js('frames') - a) / (Date.now() - t) * 1000; }, heap = () => js('window.gc&&gc();gc();performance.memory.usedJSHeapSize/1e6');
setTimeout(() => { console.log('FAIL time limit'); app.exit(1); }, 100000);
async function main() {
  for (let i = 0; i < 100 && !(game() && !game().webContents.isLoading()); i++) await sleep(100);
  game().webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); }); game().setContentSize(1280, 720); await sleep(1500);
  ok(await js(`!!window.__mmcEffects && !!window.__mmcLight && !window[Symbol.for('mmc.lighting')].busy && drawn === 0`), 'off: nothing draws'); const f0 = await rate(4000), h0 = await heap(); await shot('all-off');
  set({ ...all(true), lightTime: 'night', weatherType: 'storm', look: require('../src/looks').THEMES[1].id }); await sleep(2000);
  ok(await js(`drawn > 0 && window[Symbol.for('mmc.lighting')].busy`), 'all on: effects, light and weather draw together'); await shot('all-on'); const f1 = await rate(15000), h1 = await heap();
  console.log(`     frames a second (software drawing): off ${f0.toFixed(1)}, on ${f1.toFixed(1)}; memory ${h0.toFixed(1)} -> ${h1.toFixed(1)} MB`);
  const h2 = await (async () => { await sleep(12000); return heap(); })(); ok(h2 - h1 < 3, `memory does not climb while on (${h1.toFixed(1)} -> ${h2.toFixed(1)} MB)`);
  for (let i = 0; i < 41; i++) { set(all(i % 2 === 1)); if (i % 5 === 0) await sleep(30); } set(all(true)); game().setContentSize(900, 600); await sleep(500); await js(`run('death'); life(); 1`); game().setContentSize(1280, 720); await sleep(1500);
  ok(await js(`window[Symbol.for('mmc.lighting')].busy`), 'quick switching, resizing and a new life: still running');
  set({ ...all(false), look: '' }); await sleep(3500); const d = await js('drawn'); await sleep(800); ok(await js('drawn') === d && !await js(`window[Symbol.for('mmc.lighting')].busy`), 'all off again: nothing draws'); await shot('all-off-again');
  const c = JSON.parse(fs.readFileSync(path.join(data, 'config.json'))); ok(c.themeAccent === '#ff8800' && c.look === '' && !c.fxKill, 'your own look and settings are back');
  ok(!(await js('glErrors.length')), 'no drawing errors'); ok(!errors.length, 'no errors in the window ' + [...new Set(errors)].join(' | ').slice(0, 900));
}
app.whenReady().then(main).catch((e) => ok(false, e.stack)).finally(() => { console.log(fails ? fails + ' FAILED' : 'all passed'); app.exit(fails ? 1 : 0); });
