'use strict';
// Alt-tab: the real client with a stand-in page. The window's focus is played by
// this test, with events that come early, late or not at all, the way Windows does it.
//   npx electron test/alttab-electron.js
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'alttab-'));
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: 144, lobbyCap: 144, bgCap: 60 }));
fs.writeFileSync(path.join(data, 'index.html'), '<body><div id="mainMenu" style="display:none"></div><canvas id=c width=9 height=9></canvas><canvas id=h width=900 height=700></canvas><script>const g=h.getContext("webgl");const sh=(t,q)=>{const o=g.createShader(t);g.shaderSource(o,q);g.compileShader(o);return o};const p=g.createProgram();g.attachShader(p,sh(35633,"attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}"));g.attachShader(p,sh(35632,"precision highp float;void main(){float v=gl_FragCoord.x;for(int i=0;i<60;i++)v=sin(v+float(i));gl_FragColor=vec4(v);}"));g.linkProgram(p);g.useProgram(p);g.bindBuffer(34962,g.createBuffer());g.bufferData(34962,new Float32Array([-1,-1,3,-1,-1,3]),35044);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,5126,false,0,0);window.hitch=n=>{for(let i=0;i<n;i++)g.drawArrays(4,0,3);g.flush()};window.caps=[];addEventListener("message",e=>{if(e.data&&e.data.__mmc==="cap")caps.push(e.data.cap)});const x=c.getContext("2d");let n=0;function f(){x.fillStyle=n++&1?"#000":"#111";x.fillRect(0,0,9,9);requestAnimFrame(f)}requestAnimFrame(f)</script>');
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + path.join(data, 'index.html') });
const { app, BrowserWindow, ipcMain } = require('electron');
require('../src/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (v, t) => { console.log((v ? 'ok   ' : 'FAIL ') + t); if (!v) bad++; };
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 150 && !(w = BrowserWindow.getAllWindows().find((x) => /index\.html$/.test(x.webContents.getURL()))); i++) await sleep(100);
  await sleep(2500);
  let front = true; w.isFocused = () => front; w.isVisible = () => true; w.isMinimized = () => false;
  const js = (c) => w.webContents.executeJavaScript(c, true), cap = () => js('caps[caps.length-1]');
  const page = () => js('({fps:localStorage.getItem("show_fps"),nat:localStorage.getItem("native_resolution")})');
  w.emit('focus'); await sleep(300);
  ok(await cap() === 144, 'in front: 144');
  front = false; w.emit('blur'); await sleep(50); ok(await cap() === 60, 'behind: 60');
  front = true; w.emit('focus'); await sleep(50); ok(await cap() === 144, 'back: 144');
  // the event comes before the state changes
  w.emit('blur'); front = false; await sleep(250); ok(await cap() === 60, 'blur reported early: 60');
  w.emit('focus'); front = true; await sleep(250); ok(await cap() === 144, 'focus reported early: 144');
  // a cap change in the background, sent by another route, then back
  w.emit('blur'); front = false; ipcMain.emit('mmc:in-match', { sender: w.webContents }, false); ipcMain.emit('mmc:in-match', { sender: w.webContents }, true);
  front = true; w.emit('focus'); await sleep(250); ok(await cap() === 144, 'match change while behind, then back: 144');
  front = false; await sleep(700); front = true; await sleep(700); ok(await cap() === 144, 'no events at all: 144 within a second');
  for (let i = 0; i < 60; i++) { front = !front; if (i % 3) w.emit(front ? 'focus' : 'blur'); await sleep(i % 7 * 9); }
  front = true; w.emit('focus'); await sleep(250); ok(await cap() === 144, '60 quick alt-tabs: 144');
  // Stall Guard: two hitches lower the pace a little, and it must climb back by itself
  ipcMain.emit('mmc:set', { sender: w.webContents }, 'fpsCap', 200); await sleep(2500);
  const pace = () => js('window[Symbol.for("mmc.stats")].pace'), fps = () => js('window[Symbol.for("mmc.stats")].fps');
  // the page waits for a frame while its own thread is free: what a busy graphics card looks like
  const hitch = () => js('hitch(' + load + ');0');
  let load = 6; const before = await fps(); let low = 999;
  for (let i = 0; i < 7 && low >= 195; i++) { await hitch(); load += 4; for (let k = 0; k < 11; k++) { await sleep(200); low = Math.min(low, await pace() || 999); } }
  let up = 0; for (let k = 0; k < 40 && up < 200; k++) { await sleep(500); up = await pace() || 200; }
  console.log(`     fps ${before} at cap 200, pace after hitches ${low}, later ${up}`);
  ok(low < 195, 'hitches lowered the pace (test works)'); ok(up >= 200, 'the pace climbs back to the cap');
  // behind another program (no Unfocused Cap) the same hitches teach nothing
  ipcMain.emit('mmc:set', { sender: w.webContents }, 'bgCap', 0); front = false; w.emit('blur'); await sleep(2500);
  let behind = 999; for (let i = 0; i < 3; i++) { await hitch(); for (let k = 0; k < 11; k++) { await sleep(200); behind = Math.min(behind, await pace() || 999); } }
  ok(behind >= 195, 'hitches behind another program keep the pace: ' + behind); front = true; w.emit('focus'); await sleep(300);
  // the game's own switches keep the player's choice
  ok((await page()).fps === 'true', 'game FPS counter starts on');
  await js('localStorage.setItem("show_fps","false");localStorage.setItem("native_resolution","false")');
  w.webContents.reload(); await sleep(2500);
  const p = await page(); ok(p.fps === 'false' && p.nat === 'false', 'FPS counter and native resolution stay off after a reload');
  console.log(bad ? bad + ' failed' : 'all passed'); fs.rmSync(data, { recursive: true, force: true }); app.exit(bad ? 1 : 0);
}).catch((e) => { console.log('FAIL ' + e.stack); app.exit(1); });
