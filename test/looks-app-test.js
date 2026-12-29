'use strict';
// One-click themes through the whole client, with a stand-in game page:
//   xvfb-run -a npx electron --no-sandbox test/looks-app-test.js [out-dir]
// Real mouse clicks on every tile and button in the game's menu and the
// launcher; the stand-in draws its ground, names and bars with the client's own hooks.
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')) || path.join(data, 'shots');
fs.mkdirSync(out, { recursive: true });
// settings of someone on an older version (no look keys), with a look of their own and an old profile
const OWN = { configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsUnlock: false, fpsCap: 60, cpuSaver: false,
  themeAccent: '#ff8800', themeOpacity: 40, mapColors: true, mapGrass: '#336633', hbarOn: true, hbarLength: 150, shopPagesBack: true,
  activeProfile: 'Main', profiles: { Old: { fpsCap: 90, themeAccent: '#00aaff' } } };
const cfgFile = path.join(data, 'config.json');
fs.writeFileSync(cfgFile, JSON.stringify(OWN));
const page = path.join(data, 'index.html');
fs.writeFileSync(page, `<!doctype html><style>
body{margin:0;font-family:sans-serif;overflow:hidden;color:#fff}#gameCanvas{position:fixed;inset:0;width:100vw;height:100vh}
#leaderboard,.uiElement,.resourceDisplay,.actionBarItem,#mapDisplay,#ageBar,#chatBox{background-color:#00000040;border-radius:4px;color:#fff;position:fixed;padding:10px}
#leaderboard{right:20px;top:20px;width:200px}#killCounter{right:240px;top:20px}#mapDisplay{left:20px;bottom:20px;width:130px;height:130px;padding:0}#ageBar{left:50%;margin-left:-157px;bottom:96px;width:314px;height:10px;padding:4px;box-sizing:border-box}
#ageBarBody{width:60%;height:100%;background:#fff}#storeButton{right:350px;top:20px}.actionBarItem{bottom:20px;width:46px;height:46px}#chatBox{left:50%;top:60%;border:0}#foodDisplay{right:20px;bottom:20px}
#mainMenu{position:fixed;inset:0;display:none;text-align:center}#gameName{font-size:100px;color:#fff}.menuCard{display:inline-block;background:#fff;padding:18px;width:260px;color:#4a4a4a}#enterGame{background-color:#7ee559;color:#fff;padding:10px}</style>
<body class="hud"><canvas id="gameCanvas" width="1280" height="720"></canvas>
<div id="mainMenu"><div id="gameName">MooMoo.io</div><div id="menuDialog" class="menuCard"><input id="nameInput"><div id="enterGame" class="menuButton"><span>Enter Game</span></div></div></div>
<div id="leaderboard">Leaderboard<div class="leaderboardItem">1. bob</div></div><div id="killCounter" class="resourceDisplay">3</div><div id="foodDisplay" class="resourceDisplay">100</div><div id="storeButton" class="uiElement gameButton">Shop</div>
<canvas id="mapDisplay"></canvas><div id="ageBar"><div id="ageBarBody"></div></div><input id="chatBox" placeholder="Enter Message">
${[0, 1, 2, 3, 4].map((i) => `<div class="actionBarItem" style="left:calc(50% + ${i * 72 - 175}px)"></div>`).join('')}
<script>
const x = document.getElementById('gameCanvas').getContext('2d'); let n = 0; window.gaps = []; let last = 0;
const col = (k, d) => (window.__mmcMapCol && window.__mmcMapCol[k]) || d;
x.fillRoundRect = function (a, b, w, h, r) { this.beginPath(); this.roundRect(a, b, Math.max(0, w), h, r); this.fill(); };
const P = [[420, 260, 'you', 1, 100], [640, 330, 'ally', 0, 80], [860, 240, 'enemy', 0, 35]].map((p, i) => ({ sid: i + 1, isPlayer: true, x: p[0], y: p[1], name: p[2], health: p[4], maxHealth: 100, scale: 35 }));
(function f(t) { (window.requestAnimFrame || requestAnimationFrame)(f); n++; if (last) { gaps.push(t - last); if (gaps.length > 5000) gaps.shift(); } last = t;
  x.fillStyle = col('grass', '#b6db66'); x.fillRect(0, 0, 1280, 720); x.fillStyle = col('snow', '#fff'); x.fillRect(0, 0, 1280, 90); x.fillStyle = col('bank', '#dbc666'); x.fillRect(0, 480, 1280, 150); x.fillStyle = col('river', '#91b2db'); x.fillRect(0, 505, 1280, 100);
  for (const p of P) { x.fillStyle = '#bf8f54'; x.strokeStyle = '#525252'; x.lineWidth = 5; x.beginPath(); x.arc(p.x, p.y, 35, 0, 7); x.fill(); x.stroke();
    x.font = '30px sans-serif'; x.textAlign = 'center'; x.lineWidth = 8; x.strokeStyle = '#3d3f42'; x.strokeText(p.name, p.x, p.y - 60); x.fillStyle = '#fff'; x.fillText(p.name, p.x, p.y - 60);
    x.fillStyle = '#3d3f42'; x.fillRoundRect(p.x - 54, p.y + 69, 109, 17, 8); x.fillStyle = p.sid === 1 ? '#8ecc51' : '#cc5151';
    const E = { healthBarWidth: 50, healthBarPad: 4.5, nameY: 34 }; if (window.__mmcBarRR) window.__mmcBarRR(x, p, E, 1, p.x - 50, p.y + 73.5, 100 * p.health / 100, 8, 7); else x.fillRoundRect(p.x - 50, p.y + 73.5, p.health, 8, 7); }
})(0);
</script></body>`);
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + page });
const { app, BrowserWindow, ipcMain } = require('electron');
app.on('window-all-closed', (e) => e.preventDefault && e.preventDefault());
require('../src/main.js');
const L = require('../src/looks');
let fails = 0;
const ok = (c, m, got) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || got === undefined ? '' : '  ' + JSON.stringify(got))); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 60) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const wins = (re) => BrowserWindow.getAllWindows().find((w) => re.test(w.webContents.getURL()));
const game = () => wins(/looks-app-.*index\.html/), launcher = () => wins(/launcher\/index\.html/);
const js = (w, code) => w.webContents.executeJavaScript(code, true);
const shot = async (w, name) => { await sleep(300); w.webContents.invalidate(); fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
const saved = () => JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
const errors = [];
const watch = (w, name) => w.webContents.on('console-message', (e) => { if (/error/i.test(e.level) && !/ERR_|Failed to load resource|fonts\./i.test(e.message)) errors.push(name + ': ' + e.message); });
const pick = (o) => L.pick(o), same = (a, b) => L.LOOK_KEYS.every((k) => a[k] === b[k]);

// The menu is in a closed shadow root: found and clicked through DevTools, like a hand would.
const cdp = async (w, m, p) => { const d = w.webContents.debugger; if (!d.isAttached()) d.attach('1.3'); return d.sendCommand(m, p); };
async function find(w, test) {
  const { root } = await cdp(w, 'DOM.getDocument', { depth: -1, pierce: true });
  const hits = [];
  const text = (n) => (n.nodeType === 3 ? n.nodeValue : (n.children || []).map(text).join(''));
  (function walk(n) { const a = {}; for (let i = 0; n.attributes && i < n.attributes.length; i += 2) a[n.attributes[i]] = n.attributes[i + 1]; if (n.nodeType === 1 && test(n.nodeName, a, () => text(n))) hits.push({ id: n.nodeId, a, text: text(n) }); for (const c of [...(n.shadowRoots || []), ...(n.children || [])]) walk(c); })(root);
  return hits;
}
async function click(w, test) {
  const hit = (await find(w, test))[0]; if (!hit) return false;
  await cdp(w, 'DOM.scrollIntoViewIfNeeded', { nodeId: hit.id });
  const q = (await cdp(w, 'DOM.getBoxModel', { nodeId: hit.id })).model.border, x = (q[0] + q[4]) / 2, y = (q[1] + q[5]) / 2;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp(w, 'Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  await sleep(120); return true;
}
const tile = (id) => (n, a) => a['data-look'] === id, back = (n, a) => a.class === 'lk-back', tab = (t) => (n, a) => a['data-t'] === t && n === 'BUTTON';
const menuKey = (w) => { w.webContents.send('mmc:toggle-settings'); return sleep(300); };
const css = (w, sel, p) => js(w, `getComputedStyle(document.querySelector('${sel}')).${p}`);
const pixel = (w, x, y) => js(w, `(() => { const c = document.getElementById('gameCanvas'); const d = c.getContext('2d').getImageData(${x}, ${y}, 1, 1).data; return '#' + [0, 1, 2].map((i) => d[i].toString(16).padStart(2, '0')).join(''); })()`);

async function main() {
  await until(() => game() && !game().webContents.isLoading(), 15000); await sleep(1500);
  const G = game(); watch(G, 'game');
  await js(G, `window.addEventListener('error', (e) => console.error('page error ' + e.message)); 1`);
  const own = pick((await (async () => { const e = {}; ipcMain.emit('mmc:settings', e); return e.returnValue; })()));
  ok(own.themeAccent === '#ff8800' && own.mapGrass === '#336633' && !(await js(G, `document.documentElement.classList.contains('mmc-look')`)), 'settings of an older version load, no theme on');
  await shot(G, '0-own-look');
  await menuKey(G);
  ok(await click(G, tab('themes')), 'THEMES tab'); await shot(G, '1-menu-own');
  ok((await find(G, back))[0].a.disabled !== undefined, 'My Old Look waits until a theme is on');
  for (const t of L.THEMES) {
    ok(await click(G, tile(t.id)), 'click ' + t.name);
    const good = await until(async () => (await pixel(G, 100, 300)) === t.map[0] && (await pixel(G, 100, 550)) === t.map[4], 3000);
    const s = saved();
    ok(good && s.look === t.id && s.themeAccent === t.accent && same(s.lookBackup, own), t.name + ': ground, settings and backup right away');
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.panel.slice(i, i + 2), 16));
    ok((await css(G, '#leaderboard', 'backgroundColor')).startsWith(`rgba(${r}, ${g}, ${b}`), t.name + ': panels');
    ok(/on\b/.test((await find(G, tile(t.id)))[0].a.class) && (await find(G, (n, a) => /lk-tile on/.test(a.class || ''))).length === 1, t.name + ': its tile is marked');
    await shot(G, 'menu-' + t.id);
    await menuKey(G); await shot(G, 'game-' + t.id); await menuKey(G);
  }
  for (const [t, name] of [['mods', 'mods'], ['settings', 'settings'], ['profiles', 'profiles'], ['textures', 'textures'], ['game', 'gametab']]) { await click(G, tab(t)); await shot(G, 'tab-' + name); }
  await click(G, tab('settings')); ok(await click(G, (n, a, text) => n === 'BUTTON' && text() === 'Open Themes'), 'Settings > Open Themes');
  ok(await click(G, back), 'My Old Look'); await sleep(300);
  ok(same(saved(), own) && saved().look === '' && !Object.keys(saved().lookBackup).length, 'exactly the old look, saved');
  ok(await pixel(G, 100, 300) === '#336633' && await css(G, '#ageBarBody', 'backgroundColor') === 'rgb(255, 136, 0)', 'and on screen');
  await shot(G, '2-menu-back');

  // small window: every tab still in reach
  const size = G.getSize(); G.setSize(800, 600); await sleep(500); await shot(G, '3-menu-small');
  const nb = await Promise.all((await find(G, (n, a) => n === 'BUTTON' && !!a['data-t'])).map((h) => cdp(G, 'DOM.getBoxModel', { nodeId: h.id }))), xs = nb.map((m) => m.model.border);
  const wide = await js(G, 'innerWidth'); ok(xs.length === 6 && xs.every((q) => q[0] >= 0 && q[2] <= wide - 40), 'all 6 tabs fit at 800 px', xs.map((q) => [q[0], q[2], wide]));
  G.setSize(...size); await sleep(400);

  // fast clicking, ending on none
  for (let i = 0; i < 60; i++) { ipcMain.emit('mmc:set', { sender: G.webContents }, 'look', i % 3 === 2 ? '' : L.THEMES[i % 8].id); if (i % 7 === 0) await sleep(15); }
  ipcMain.emit('mmc:set', { sender: G.webContents }, 'look', ''); const t60 = Date.now(), again = await until(async () => same(saved(), own) && await pixel(G, 100, 300) === '#336633', 5000); console.log('     settled after ' + (Date.now() - t60) + ' ms'); await sleep(1200);
  ok(again && same(saved(), own) && await pixel(G, 100, 300) === '#336633', '60 quick switches end on the old look');
  ok(await js(G, `document.querySelectorAll('#mmc-theme').length === 1 && document.querySelectorAll('#mmc-settings-host').length === 1`), 'one style and one menu in the page');
  // bad values change nothing
  for (const v of ['nope', 5, null, { a: 1 }]) ipcMain.emit('mmc:set', { sender: G.webContents }, 'look', v);
  ipcMain.emit('mmc:set', { sender: G.webContents }, 'lookBackup', { themeAccent: '#000000' }); await sleep(100);
  ok(same(saved(), own) && saved().look === '', 'bad values change nothing');

  // profiles
  const prof = (...a) => { const e = { sender: G.webContents }; ipcMain.emit('mmc:profile', e, ...a); return e.returnValue; };
  ipcMain.emit('mmc:set', { sender: G.webContents }, 'look', 'neon');
  prof('switch', 'Old'); ok(saved().look === '' && saved().themeAccent === '#00aaff' && saved().mapGrass === '#336633', 'an older profile opens without the theme');
  prof('switch', 'Main'); ok(saved().look === 'neon' && same(saved().lookBackup, own), 'back in Main the theme is on again');
  prof('duplicate', 'Main', 'Two'); ok(saved().look === 'neon' && saved().activeProfile === 'Two', 'a copy keeps it');
  ipcMain.emit('mmc:set', { sender: G.webContents }, 'look', ''); ok(same(saved(), own), 'My Old Look in the copy');
  prof('delete', 'Two'); ok(!saved().profiles.Two, 'the copy can be deleted'); prof('switch', 'Main');
  prof('preset', 'Default'); ok(saved().look === '' && saved().themeAccent === '#7ee559' && saved().mapColors === false, 'Client Defaults takes the theme off too');
  for (const [k, v] of Object.entries(own)) ipcMain.emit('mmc:set', { sender: G.webContents }, k, v);

  // a theme survives a page reload (a new server, a new life); dying shows the main menu
  ipcMain.emit('mmc:set', { sender: G.webContents }, 'look', 'gold'); G.webContents.reload(); await sleep(2500);
  ok(await pixel(G, 100, 300) === '#4a4a38' && await js(G, `document.documentElement.classList.contains('mmc-look')`), 'still on after the page loads again');
  await js(G, `document.getElementById('mainMenu').style.display = 'block'; 1`); await sleep(700); await shot(G, '4-main-menu-gold');
  ok(await css(G, '#enterGame', 'backgroundColor') === 'rgb(217, 165, 32)', 'main menu button follows the theme');
  await js(G, `document.getElementById('mainMenu').style.display = 'none'; 1`);

  // the launcher
  ipcMain.emit('rp:library', { sender: G.webContents });
  await until(() => launcher() && !launcher().webContents.isLoading(), 10000);
  const W = launcher(); watch(W, 'launcher'); await sleep(800);
  await js(W, `document.querySelector('.nav[data-page="themes"]').click()`); await sleep(400); await shot(W, 'launcher-gold');
  ok(await js(W, `document.querySelectorAll('.lk-tile').length`) === L.THEMES.length && await js(W, `document.querySelector('.lk-tile.on').dataset.look`) === 'gold', 'launcher: every theme, the one that is on marked');
  for (const t of L.THEMES) {
    await click(W, tile(t.id));
    ok(await until(async () => (await js(W, `getComputedStyle(document.documentElement).getPropertyValue('--accent')`)) === t.accent && (await js(W, `document.querySelector('.lk-tile.on').dataset.look`)) === t.id && (await pixel(G, 100, 300)) === t.map[0], 3000), 'launcher: ' + t.name + ' here and in the running game');
  }
  await shot(W, 'launcher-forest'); await js(W, `document.querySelector('.nav[data-page="home"]').click()`); await shot(W, 'launcher-home-forest'); await js(W, `document.querySelector('.nav[data-page="themes"]').click()`);
  await click(W, back); await until(() => js(W, `!document.querySelector('.lk-tile.on')`), 2000);
  ok(same(saved(), own) && await js(W, `document.querySelector('.lk-back').disabled`), 'launcher: My Old Look'); await shot(W, 'launcher-own');
  // the game's menu, closed all that time, is right when it opens
  await menuKey(G); await click(G, tab('themes')); ok(!(await find(G, (n, a) => /lk-tile on/.test(a.class || ''))).length, 'the game\'s menu knows it too'); await menuKey(G);
  ok(!errors.length, 'no errors in any window', errors);
}
app.whenReady().then(main).catch((e) => { console.log('FAIL ' + e.stack); fails++; }).finally(() => { console.log(fails ? fails + ' failed' : 'all passed', out); app.exit(fails ? 1 : 0); });
