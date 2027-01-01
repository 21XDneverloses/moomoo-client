// "Click Empty Space To Take Off" with real (trusted) input from Electron:
//   xvfb-run -a npx electron --no-sandbox test/shop-empty-electron.js
// A mock page with the game's shop markup, its storeEquip and its input layer.
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
app.disableHardwareAcceleration();
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const HTML = `<!doctype html><style>body{margin:0;background:#b6db66;height:700px;overflow:hidden;font-family:sans-serif}
#touch-controls-fullscreen{position:absolute;inset:0}
#storeMenu{display:none;width:100%;position:absolute;text-align:center;top:50%;transform:translateY(-50%)}
#storeHolder{pointer-events:all;width:400px;display:inline-block;background:rgba(0,0,0,.25);padding:12px;height:300px;overflow-y:auto}
.storeItem{color:#fff;padding:5px;margin-bottom:14px;text-align:left;height:45px}.hatPreview{width:45px;height:45px}.joinAlBtn{float:right}</style>
<body class="hud"><input id="chat" style="position:absolute;left:0;top:0"><div id="touch-controls-fullscreen"></div><div id="storeMenu"><div id="storeHolder"></div></div>`;
const GAME = `(() => {
  const k = window.__mmcMe = { alive: true, skinIndex: 7, tailIndex: 11, skins: { 6: 1, 7: 1, 40: 1, 12: 1 }, tails: { 11: 1, 13: 1 } };
  window.__eq = []; window.__in = []; window.__aim = 0; window.__keys = [];
  window.storeEquip = (id, kind) => { __eq.push((kind ? 'a' : 'h') + id); setTimeout(() => { if (kind) k.tailIndex = id; else k.skinIndex = id; draw(); }, 40); };
  const g = document.getElementById('touch-controls-fullscreen');
  g.addEventListener('mousedown', (e) => __in.push('down' + e.button)); g.addEventListener('mouseup', (e) => __in.push('up' + e.button));
  g.addEventListener('mousemove', () => __aim++);
  addEventListener('keydown', (e) => __keys.push(e.code)); addEventListener('keyup', (e) => __keys.push('-' + e.code));
  window.__tab = 1;
  window.draw = () => { const h = document.getElementById('storeHolder'); h.textContent = '';
    for (const id of (__tab ? [11, 13, 1] : [6, 7])) { const own = __tab ? k.tails[id] : k.skins[id], w = (__tab ? k.tailIndex : k.skinIndex) === id, d = document.createElement('div'); d.className = 'storeItem';
      d.innerHTML = '<img class="hatPreview" src="./img/' + (__tab ? 'accessories/access_' : 'hats/hat_') + id + '.png"><span>Item</span><div class="joinAlBtn">' + (w ? 'Unequip' : own ? 'Equip' : 'Buy') + '</div>';
      const kind = __tab; d.lastChild.onclick = () => storeEquip(w ? 0 : id, kind); h.appendChild(d); } };
  draw();
})()`;
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const mod = (f, n, name) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8').replace(/^'use strict';/, '').replace('module.exports = function ' + n, 'window.' + name + ' = function ' + n);
  async function page(cfg) {
    const w = new BrowserWindow({ width: 1000, height: 700, show: true, webPreferences: { contextIsolation: false, backgroundThrottling: false } });
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML)); w.focus(); w.webContents.focus();
    const js = (s) => w.webContents.executeJavaScript(s), c = JSON.stringify(Object.assign({ shopMods: true, shopEmptyOff: 'acc', shopRightThrough: true, shopNoCut: true }, cfg));
    await js(GAME); await js(mod('shop.js', 'shopModules', '__sh') + ';__sh(' + c + ');1'); await wait(80);
    const ev = async (type, x, y, o) => { w.webContents.sendInputEvent(Object.assign({ type, x: Math.round(x), y: Math.round(y) }, o)); await wait(25); };
    const P = { w, js, move: (x, y, held) => ev('mouseMove', x, y, held ? { button: 'left', modifiers: ['leftButtonDown'] } : {}),
      down: (x, y, b = 'left') => ev('mouseDown', x, y, { button: b, clickCount: 1 }), up: (x, y, b = 'left') => ev('mouseUp', x, y, { button: b, clickCount: 1 }),
      key: async (type) => { w.webContents.sendInputEvent({ type, keyCode: 'F' }); await wait(40); },
      take: () => js('(() => { const r = { eq: __eq.join(), game: __in.join(), keys: __keys.join(), aim: __aim }; __eq.length = __in.length = __keys.length = 0; __aim = 0; return r; })()') };
    P.click = async (x, y, b) => { await P.move(x, y); await P.down(x, y, b); await P.up(x, y, b); await wait(80); return P.take(); };
    return P;
  }
  for (const mode of [{}, { shopRightThrough: false }, { shopClickThrough: true }]) {
    const name = 'shop ' + JSON.stringify(mode) + ': ';
    const p = await page(mode);
    const open = async (tab) => { await p.js('__tab=' + tab + ';__mmcMe.tailIndex=11;__mmcMe.skinIndex=7;draw();document.getElementById("storeMenu").style.display="block"'); await wait(100); await p.take(); };
    const pos = (i) => p.js('(() => { const a = document.querySelectorAll(".storeItem")[' + i + '], r = a.getBoundingClientRect(), b = a.querySelector(".joinAlBtn").getBoundingClientRect(); return { x: r.left + 150, y: r.top + 25, gap: r.bottom + 7, bx: b.left + 8, by: b.top + 8 }; })()');
    await open(1); let q = await pos(0), s = await p.click(q.x, q.y); ok(s.eq === 'a0' && !s.game, name + 'click the worn accessory\'s card: off: ' + s.eq + ' ' + s.game);
    await open(1); s = await p.click(q.x, q.gap); ok(s.eq === 'a0' && !s.game, name + 'click between cards: off: ' + s.eq + ' ' + s.game);
    await p.js('__mmcMe.tailIndex=0;draw()'); await wait(80); s = await p.click(q.x, q.gap); ok(!s.eq, name + 'nothing worn: nothing sent');
    await open(0); q = await pos(1); s = await p.click(q.x, q.y); ok(!s.eq, name + 'the worn HAT stays on: ' + s.eq); s = await p.click(q.x, q.gap); ok(!s.eq, name + 'space in the hats list: hat stays');
    if (!mode.shopClickThrough) { await open(1); q = await pos(0); s = await p.click(q.bx, q.by); ok(s.eq === 'a0', name + 'Unequip button once: ' + s.eq); }
    p.w.destroy();
  }
  console.log(fails ? fails + ' FAILED' : 'shop empty space: all passed');
  app.exit(fails ? 1 : 0);
});
