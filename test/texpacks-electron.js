// Texture Packs in a real Chromium:
//  A) texpage.js against a small game script patched by texpatch.js: image
//     URLs, world / building sprites (biome fallback, quarter turn in the
//     world), live changes (the game's reset + hotbar redraw), putting the
//     game's back, CSS icons, the game's own pictures for Export.
//  B) the launcher's Textures page with the real main-process side
//     (texmain.js, a temporary data folder): make a pack, replace / reset
//     textures, import a zip; screenshots to MMC_SHOT_DIR when set.
//   npx electron test/texpacks-electron.js      (xvfb-run on Linux)
'use strict';
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
app.disableHardwareAcceleration();
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-texe-'));
app.setPath('userData', DATA);

const LOG = process.env.MMC_TEST_LOG; const _log = console.log; console.log = (...a) => { _log(...a); if (LOG) fs.appendFileSync(LOG, a.join(' ') + '\n'); };
const SHOT = process.env.MMC_SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// a small game script with the same shapes as the real one (see texpacks-test.js)
const GAME = `
var C={mapScale:14400,snowBiomeTop:2400,treeScales:[140,150],bushScales:[80],rockScales:[80,90]},di=5.5,Pk=null,y=null,fl={},ul={};
var N={weapons:[{src:'sword_1'}],list:[{id:0,name:'wood wall',scale:50},{id:1,name:'apple',scale:22}]};
window.resetCalls=0;window.barRuns=0;
function o0(){return{int:function(){return 1}}}function lx(){window.resetCalls++}function Ei(){}
function Ee(e){return Pk?Pk.src(e):"./img/"+e}
const oc={};function U2(e){const t=e.y>=C.mapScale-C.snowBiomeTop?2:e.y<=C.snowBiomeTop?1:0,n=e.type+"_"+e.scale+"_"+t;let o=oc[n];if(!o){const s=o0("res:"+n),a=document.createElement("canvas");a.width=a.height=e.scale*2.1+di;const c=a.getContext("2d");c.fillStyle="#00ff00";c.fillRect(0,0,a.width,a.height);o=a,oc[n]=o}return o}
const xl=[];function i0(e,t){let n=xl[e.id];if(!n||t){const l=o0("item:"+e.id),x=document.createElement("canvas");x.width=x.height=e.scale*2.5+di+(N.list[e.id].spritePadding||0);const r=x.getContext("2d");r.fillStyle="#808080";r.fillRect(0,0,x.width,x.height);n=x,t||(xl[e.id]=n)}return n}
function Mp(){[fl,ul].forEach(function(e){Object.keys(e).forEach(function(t){delete e[t]})}),lx(),y&&Ei()}Pk&&0;
for(var t=0;t<N.list.length+N.weapons.length;++t)(function(s){const a=document.createElement("canvas");a.width=a.height=66;window.barRuns++})(t);
`;

app.whenReady().then(async () => {
  require('electron').session.defaultSession.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_d, cb) => cb({ cancel: true }));
  // ---------- A: page script ----------
  const pg = new BrowserWindow({ show: false, width: 600, height: 400, webPreferences: { contextIsolation: true } });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-texp-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head></head><body><div id="actionBarItem0"></div></body></html>');
  await pg.loadFile(path.join(dir, 'index.html'));
  const js = (code) => pg.webContents.executeJavaScript(code);
  // images made in the page: tree = red, wood wall = left half blue / right half yellow, food icon
  await js(`window.mk = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); return new Promise((d) => c.toBlob((b) => b.arrayBuffer().then((a) => d(new Uint8Array(a))))); }; 1`);
  await js(`(async () => {
    window.F = {
      'world/tree.png': await mk(40, 40, (g) => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 40, 40); }),
      'items/wood_wall.png': await mk(40, 40, (g) => { g.fillStyle = '#0000ff'; g.fillRect(0, 0, 20, 40); g.fillStyle = '#ffff00'; g.fillRect(20, 0, 20, 40); }),
      'hats/hat_7.png': await mk(10, 10, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 10, 10); }),
    }; return 1; })()`);
  const texPage = require('../src/texpage').toString();
  await js(`(${texPage})({ files: { 'hats/hat_7.png': F['hats/hat_7.png'], 'world/tree.png': F['world/tree.png'] } }); 1`);
  // the game's script, patched the way the client patches it
  const { texEdits } = require('../src/texpatch');
  const te = texEdits(GAME);
  let game = GAME;
  for (const [i, del, ins] of te.edits.sort((a, b) => b[0] - a[0])) game = game.slice(0, i) + ins + game.slice(i + del);
  ok(Object.keys(te.parts).length === 5, 'hooks found in the small game script ' + JSON.stringify(te.parts));
  await js(`(() => { const s = document.createElement('script'); s.textContent = ${JSON.stringify(game)}; document.head.appendChild(s); return 1; })()`);
  await wait(300);
  const px = (expr, x, y) => js(`(() => { const c = ${expr}; const d = c.getContext('2d').getImageData(${x}, ${y}, 1, 1).data; return [d[0], d[1], d[2], d[3]].join(','); })()`);
  ok(/^blob:/.test(await js(`Ee('hats/hat_7.png')`)), 'replaced image -> blob: URL of your file');
  ok(await js(`Ee('hats/hat_1.png')`) === './img/hats/hat_1.png', 'other images -> the game\'s file');
  ok(await px(`U2({ type: 0, scale: 100, y: 7200 })`, 105, 105) === '255,0,0,255', 'tree drawn from your image');
  ok(await js(`U2({ type: 0, scale: 100, y: 7200 }).width`) === Math.round(100 * 2.1 + 5.5), 'at the game\'s sprite size');
  ok(await px(`U2({ type: 0, scale: 100, y: 100 })`, 105, 105) === '255,0,0,255', 'snow tree falls back to tree.png');
  ok(await px(`U2({ type: 1, scale: 80, y: 14000 })`, 10, 10) === '0,255,0,255', 'cactus (not in the pack) = the game\'s');
  ok(await px(`i0(N.list[0], false)`, 66, 66) === '128,128,128,255', 'wood wall not replaced yet = the game\'s');
  // a pack that drew the bush, then one that leaves it to the game (1.0.50 -> 1.0.51): the game's own bush, nothing of the old one kept
  await js(`(async () => { window.postMessage({ __mmc: 'tex', files: { 'world/bush.png': await mk(8, 8, (g) => { g.fillStyle = '#0000ff'; g.fillRect(0, 0, 8, 8); }) } }, '*'); return 1; })()`);
  await wait(300);
  ok(await px(`U2({ type: 1, scale: 80, y: 7200 })`, 85, 85) === '0,0,255,255', 'bush drawn from the pack');
  await js(`window.postMessage({ __mmc: 'tex', files: { 'world/bush.png': null } }, '*'); 1`);
  await wait(300);
  ok(await px(`U2({ type: 1, scale: 80, y: 7200 })`, 85, 85) === '0,255,0,255' && await px(`U2({ type: 1, scale: 80, y: 100 })`, 85, 85) === '0,255,0,255', 'bush taken out of the pack: the game draws its own again (grass and snow)');
  const resets0 = await js('resetCalls'), bars0 = await js('barRuns');
  await js(`window.postMessage({ __mmc: 'tex', files: { 'items/wood_wall.png': F['items/wood_wall.png'] } }, '*'); 1`);
  await wait(400);
  const S = Math.round(50 * 2.5 + 5.5);
  // the image's left half is blue: on the hotbar it stays left, in the world it is turned a quarter (left -> top)
  ok(await px(`i0(N.list[0], true)`, 10, Math.floor(S / 2)) === '0,0,255,255' && await px(`i0(N.list[0], true)`, S - 10, Math.floor(S / 2)) === '255,255,0,255', 'hotbar icon upright');
  ok(await px(`i0(N.list[0], false)`, Math.floor(S / 2), 10) === '0,0,255,255' && await px(`i0(N.list[0], false)`, Math.floor(S / 2), S - 10) === '255,255,0,255', 'world sprite turned a quarter like the game\'s');
  // the built-in boost pad's arrow and turret's gun point UP in the picture: the client turns world
  // sprites a quarter like the game, so placed they point where the game's own do (1.0.50 had them a quarter off)
  for (const [f, col] of [['boost_pad', '242,226,74'], ['turret', '154,160,168']]) {
    const b64 = fs.readFileSync(path.join(__dirname, '../src/packs/MooMoo Client/items/' + f + '.png')).toString('base64');
    const [ang, narrow, count] = await js(`(async () => { const i = new Image(); i.src = 'data:image/png;base64,${b64}'; await i.decode();
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 256, 256);
      const d = g.getImageData(0, 0, 256, 256).data, [R, G, B] = '${col}'.split(',').map(Number), pts = [];
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const o = (y * 256 + x) * 4; if (Math.abs(d[o] - R) + Math.abs(d[o + 1] - G) + Math.abs(d[o + 2] - B) <= 30) pts.push([x, y]); }
      const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length, cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
      // the tip: the shape's point farthest from the middle of the picture
      let tip = pts[0], best = -1; for (const q of pts) { const dd = (q[0] - 128) ** 2 + (q[1] - 128) ** 2; if (dd > best) { best = dd; tip = q; } }
      // an arrow: narrow at its point, wide at its base (rows near the top vs near the bottom, columns left vs right)
      const ys = pts.map((q) => q[1]), xs = pts.map((q) => q[0]), y0 = Math.min(...ys), y1 = Math.max(...ys), x0 = Math.min(...xs), x1 = Math.max(...xs);
      const rowW = (y) => pts.filter((q) => q[1] === Math.round(y)).length, colH = (x) => pts.filter((q) => q[0] === Math.round(x)).length;
      const narrow = { up: rowW(y0 + (y1 - y0) * 0.2) < rowW(y0 + (y1 - y0) * 0.8) / 2, down: rowW(y1 - (y1 - y0) * 0.2) < rowW(y1 - (y1 - y0) * 0.8) / 2,
        left: colH(x0 + (x1 - x0) * 0.2) < colH(x0 + (x1 - x0) * 0.8) / 2, right: colH(x1 - (x1 - x0) * 0.2) < colH(x1 - (x1 - x0) * 0.8) / 2 };
      return [Math.round(Math.atan2(tip[1] - 128, tip[0] - 128) * 180 / Math.PI), narrow, pts.length]; })()`);
    const up = f === 'turret' ? Math.abs(ang + 90) <= 15 : narrow.up && !narrow.down && !narrow.left && !narrow.right;
    ok(count > 50 && up, 'built-in ' + f + ' points up in the picture (' + JSON.stringify(f === 'turret' ? ang : narrow) + '), so placed it faces like the game\'s');
  }
  ok(await js('resetCalls') > resets0 && await js('barRuns') > bars0, 'live change: the game\'s reset ran and the hotbar was drawn again');
  await js(`window.postMessage({ __mmc: 'tex', files: { 'hats/hat_7.png': null } }, '*'); 1`);
  await wait(200);
  ok(await js(`Ee('hats/hat_7.png')`) === './img/hats/hat_7.png?mmc=1', 'put back: the game\'s file, fresh (not the cached replacement)');
  await js(`(async () => { window.postMessage({ __mmc: 'tex', files: { 'resources/food_ico.png': await mk(8, 8, (g) => g.fillRect(0, 0, 8, 8)) } }, '*'); return 1; })()`);
  await wait(300);
  ok(/#foodDisplay\{background-image:url\("blob:/.test(await js(`(document.getElementById('mmc-tex') || {}).textContent || ''`)), 'food counter icon (game stylesheet) replaced');
  const defs = await js(`new Promise((d) => { addEventListener('message', (e) => { if (e.data && e.data.__mmc === 'tex-defaults') d(Object.keys(e.data.images).sort()); }); postMessage({ __mmc: 'tex-defaults-req', id: 'x' }, '*'); })`);
  ok(defs.includes('world/tree.png') && defs.includes('world/rock_desert.png') && defs.includes('items/wood_wall.png') && defs.includes('items/apple.png'), 'the game\'s own world / building pictures for Export (' + defs.length + ')');
  ok(await px(`U2({ type: 0, scale: 100, y: 7200 })`, 105, 105) === '255,0,0,255', 'still yours after collecting the game\'s');
  // collecting the game's pictures must not leave its own sprite cache changed (a bush
  // drawn from there came out the wrong size and showed cut off in the world)
  await js(`for (const k of Object.keys(oc)) delete oc[k]; xl.length = 0; 1`);
  const ocKeys = await js(`new Promise((d) => { addEventListener('message', (e) => { if (e.data && e.data.__mmc === 'tex-defaults' && e.data.id === 'y') d(Object.keys(oc).length + ':' + Object.keys(xl).length); }); postMessage({ __mmc: 'tex-defaults-req', id: 'y' }, '*'); })`);
  ok(ocKeys === '0:0', 'collecting the game\'s pictures leaves the game\'s sprite cache as it was (' + ocKeys + ')');
  // any size of picture is fitted to the game's own sprite size: whole, centred, shape kept
  for (const [w, h] of [[64, 64], [1024, 1024], [1024, 256]]) {
    await js(`(async () => { window.postMessage({ __mmc: 'tex', files: { 'world/tree.png': await mk(${w}, ${h}, (g) => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, ${w}, ${h}); }) } }, '*'); return 1; })()`);
    await wait(300);
    const sz = await js(`U2({ type: 0, scale: 100, y: 7200 }).width`);
    const mid = await px(`U2({ type: 0, scale: 100, y: 7200 })`, 105, 105);
    const top = await px(`U2({ type: 0, scale: 100, y: 7200 })`, 105, 3);
    ok(sz === Math.round(100 * 2.1 + 5.5) && mid === '255,0,0,255' && (w === h ? top === '255,0,0,255' : top.endsWith(',0')), `${w}x${h} tree picture fits the game's sprite (${sz}px, not cut off${w === h ? '' : ', not stretched'})`);
  }
  // a big picture shrunk a lot (a 256 picture for a small item icon) stays sharp, not a blurred blob
  await js(`(async () => { window.postMessage({ __mmc: 'tex', files: { 'world/tree.png': await mk(256, 256, (g) => { g.fillStyle = '#0000ff'; g.fillRect(0, 0, 128, 256); g.fillStyle = '#ffff00'; g.fillRect(128, 0, 128, 256); }) } }, '*'); return 1; })()`);
  await wait(300);
  ok(await px(`U2({ type: 0, scale: 20, y: 7200 })`, 6, 23) === '0,0,255,255' && await px(`U2({ type: 0, scale: 20, y: 7200 })`, 41, 23) === '255,255,0,255', 'a 256 picture shrunk to a small sprite keeps its detail (no blur)');
  await js(`(async () => { window.postMessage({ __mmc: 'tex', files: { 'world/tree.png': F['world/tree.png'] } }, '*'); return 1; })()`);
  await wait(300);
  await js(`window.postMessage({ __mmc: 'tex', files: {}, all: true }, '*'); 1`);
  await wait(300);
  ok(await px(`U2({ type: 0, scale: 100, y: 7200 })`, 105, 105) === '0,255,0,255' && await px(`i0(N.list[0], false)`, 66, 66) === '128,128,128,255', 'packs off: every texture back to the game\'s');
  pg.hide();   // (destroying the only window would quit the app)

  // ---------- B: launcher + main process ----------
  const cfg = { texturePacks: false, texturePack: '', themeOn: true, themeAccent: '#7ee559', themePanel: '#141418', showLauncher: true, autoUpdate: true };
  let win;
  const set = (k, v) => { cfg[k] = v; if (win && !win.isDestroyed()) win.webContents.send('mmc:cfg', k, v); };
  let nextOpen = null;
  const dialog = {
    showOpenDialog: async () => (nextOpen ? { canceled: false, filePaths: [nextOpen] } : { canceled: true, filePaths: [] }),
    showSaveDialog: async () => ({ canceled: false, filePath: path.join(DATA, 'out.zip') }),
  };
  const sent = [];
  const fakeGame = { isDestroyed: () => false, webContents: { send: (ch, ...a) => sent.push([ch, ...a]) } };
  const tex = require('../src/texmain')({ ipcMain, dialog, shell, app, cfg: () => cfg, set, gameWin: () => fakeGame, launcherWin: () => win, log: () => {} });
  void tex;
  ipcMain.on('launcher:info', (e) => { e.returnValue = { version: '1.0.48', platform: process.platform, config: { ...cfg }, update: { state: 'none', version: '1.0.48' } }; });
  ipcMain.on('mmc:online-get', (e) => { e.returnValue = 0; });
  ipcMain.handle('mmc:versions', async () => ({ ok: true, list: [], current: '1.0.48' }));
  ipcMain.handle('launcher:servers', async () => ({ ok: true, list: [] }));
  ipcMain.on('mmc:set', (_e, k, v) => set(k, v));
  // the game's own textures the app keeps (two real ones from moomoo.io, small)
  const fx = process.env.MMC_TEX_FIXTURE;   // optional: { key: base64 } of a few of the game's images, for nicer screenshots
  if (fx && fs.existsSync(fx)) tex.store.saveDefaults(Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(fx, 'utf8'))).map(([k, v]) => [k, Buffer.from(v, 'base64')])));

  win = new BrowserWindow({ width: 1180, height: 760, frame: false, show: true, backgroundColor: '#0d1013', webPreferences: { preload: path.join(__dirname, '../src/launcher/preload.js'), contextIsolation: true, sandbox: true } });
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) console.log('page:', m); });
  await win.loadFile(path.join(__dirname, '../src/launcher/index.html'));
  const lj = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { if (SHOT) fs.writeFileSync(path.join(SHOT, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  await wait(600);
  await lj(`document.querySelector('.nav[data-page="textures"]').click()`);
  await wait(600);
  ok(await lj(`document.querySelectorAll('#texMgr .tx-tile').length`) > 200, 'launcher Textures page lists every texture');
  ok(await lj(`document.querySelector('#texMgr .tx-sw span').textContent`) === 'Off', 'off by default');
  let s = await lj(`mmc.tex('create', 'Neon Pack')`);
  ok(s.active === 'Neon Pack' && s.enabled && cfg.texturePacks && cfg.texturePack === 'Neon Pack', 'New pack: made, picked, packs on');
  // replace a few textures with pictures made in the page
  await lj(`(async () => {
    const mk = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); return new Promise((d) => c.toBlob((b) => b.arrayBuffer().then((a) => d(new Uint8Array(a))))); };
    const ring = (col) => (g, w, h) => { g.fillStyle = col; g.beginPath(); g.arc(w / 2, h / 2, w * 0.42, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = w * 0.06; g.stroke(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(w * 0.4, h * 0.38, w * 0.14, 0, 7); g.fill(); };
    await mmc.tex('set', 'hats/hat_7.png', await mk(96, 96, ring('#ff4fd8')));
    await mmc.tex('set', 'hats/hat_6.png', await mk(96, 96, ring('#36e0ff')));
    await mmc.tex('set', 'world/tree.png', await mk(128, 128, (g, w) => { for (let i = 0; i < 2; i++) { g.fillStyle = i ? '#b388ff' : '#7c4dff'; g.beginPath(); for (let k = 0; k < 14; k++) { const r = (k % 2 ? 0.7 : 1) * w * (i ? 0.25 : 0.48); const a = k / 14 * 6.283; g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); } g.fill(); } }));
    await mmc.tex('set', 'items/spikes.png', await mk(96, 96, (g, w) => { g.fillStyle = '#00e5a0'; g.beginPath(); for (let k = 0; k < 12; k++) { const r = (k % 2 ? 0.55 : 1) * w * 0.46; const a = k / 12 * 6.283; g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); } g.fill(); g.fillStyle = '#0b3d2e'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.18, 0, 7); g.fill(); }));
    return 1; })()`);
  s = await lj(`mmc.tex('state')`);
  ok(s.replaced.length === 4 && s.packs.find((p) => p.name === 'Neon Pack').count === 4, 'four textures replaced (' + s.replaced.join(', ') + ')');
  const files = sent.filter((x) => x[0] === 'mmc:tex-files');
  ok(files.some((x) => x[2] === false && x[1]['world/tree.png'] instanceof Uint8Array), 'each change sent to the game live');
  ok(fs.existsSync(path.join(DATA, 'texture-packs', 'Neon Pack', 'world', 'tree.png')), 'kept in texture-packs/Neon Pack/world/tree.png');
  await wait(500);
  ok(await lj(`document.querySelectorAll('#texMgr .tx-tile.mine').length`) === 4, 'the launcher shows them as YOURS');
  await lj(`document.querySelector('main').scrollTop = 0`);
  await shot('launcher-textures');
  // Replaced only + World
  await lj(`[...document.querySelectorAll('#texMgr .tx-chip')].find((b) => b.textContent === 'Replaced only').click()`);
  await wait(300);
  await shot('launcher-textures-replaced');
  ok(await lj(`document.querySelectorAll('#texMgr .tx-tile').length`) === 4, 'Replaced only shows just the pack\'s textures');
  await lj(`[...document.querySelectorAll('#texMgr .tx-chip')].find((b) => b.textContent === 'Replaced only').click()`);
  // reset one with its x
  await lj(`document.querySelector('#texMgr .tx-tile.mine[data-key="hats/hat_6.png"] .x').click()`);
  await wait(500);
  s = await lj(`mmc.tex('state')`);
  ok(!s.replaced.includes('hats/hat_6.png') && s.replaced.length === 3, 'x puts the game\'s texture back');
  ok(sent.some((x) => x[0] === 'mmc:tex-files' && x[1]['hats/hat_6.png'] === null), 'the game was told to put it back');
  // export, then import that zip as a new pack (with the file picker answered)
  s = await lj(`mmc.tex('export', 'Neon Pack')`);
  ok(fs.existsSync(path.join(DATA, 'out.zip')) && /Saved/.test(s.msg || ''), 'Export writes a zip');
  nextOpen = path.join(DATA, 'out.zip');
  s = await lj(`mmc.tex('import', false)`);
  ok(s.active === 'out' && s.packs.find((p) => p.name === 'out').count === 3, 'Import .zip -> new pack, picked (' + (s.msg || s.error) + ')');
  s = await lj(`mmc.tex('select', 'Neon Pack')`);
  { const l = sent.filter((x) => x[0] === 'mmc:tex-files').pop();
    ok(s.active === 'Neon Pack' && l[2] === true && Object.keys(l[1]).length === 3, 'switching packs sends the whole new pack to the running game (no reload)'); }
  s = await lj(`mmc.tex('exportDefaults')`);
  ok(/Saved \d+ textures/.test(s.msg || '') || /Open the game once/.test(s.error || ''), 'Export Game Textures (' + (s.msg || s.error) + ')');
  // switch off: the game gets an empty set
  s = await lj(`mmc.tex('enable', false)`);
  const last = sent.filter((x) => x[0] === 'mmc:tex-files').pop();
  ok(!s.enabled && last[2] === true && Object.keys(last[1]).length === 0, 'Off: the game goes back to its own textures');
  await wait(300);
  await shot('launcher-textures-off');
  s = await lj(`mmc.tex('rename', 'out', '../../bad')`);
  ok(s.packs.some((p) => p.name === 'bad') && !fs.existsSync(path.join(DATA, '..', 'bad')), 'rename can\'t leave the packs folder');
  s = await lj(`mmc.tex('set', '../x.png', new Uint8Array([1,2,3]))`);
  ok(/Not a texture|image/.test(s.error || ''), 'bad key refused: ' + s.error);

  // the built-in MooMoo Client pack: pick it, edit a texture -> an editable copy
  s = await lj(`mmc.tex('state')`);
  ok(s.packs[0] && s.packs[0].name === 'MooMoo Client' && s.packs[0].builtin, 'MooMoo Client pack is in the list');
  s = await lj(`mmc.tex('enable', true)`);
  s = await lj(`mmc.tex('select', 'MooMoo Client')`);
  ok(s.active === 'MooMoo Client' && s.replaced.length === require("../src/launcher/texcatalog").ALL.filter((k) => !k.startsWith("world/")).length, 'MooMoo Client pack picked: every texture but the world');
  await wait(400);
  ok(await lj(`document.querySelector('#texMgr .tx-bar button.red').disabled`), 'Delete is off for the built-in pack');
  await shot('launcher-client-pack');
  s = await lj(`mmc.tex('remove', 'MooMoo Client').catch((e) => ({ error: e.message }))`);
  ok(s.error && /comes with the client/.test(s.error), 'built-in pack can\'t be deleted');
  s = await lj(`mmc.tex('set', 'items/apple.png', new Uint8Array(${JSON.stringify([...require('fs').readFileSync(path.join(__dirname, '../src/packs/MooMoo Client/items/spikes.png'))])}))`);
  ok(/^My Pack/.test(s.active) && s.replaced.length === require("../src/launcher/texcatalog").ALL.filter((k) => !k.startsWith("world/")).length, 'editing it makes an editable copy (' + s.active + ')');

  console.log(fails ? fails + ' FAILED' : 'all passed');
  app.exit(fails ? 1 : 0);
});
