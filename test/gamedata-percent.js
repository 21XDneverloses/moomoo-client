'use strict';
// HP "%" from game data: exact health / max health (players and animals).
//   npx electron test/gamedata-percent.js
const { app, BrowserWindow } = require('electron');
const gd = require('../src/gamedata.js');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<body class=hud><canvas id=gameCanvas></canvas></body>');
  const r = await win.webContents.executeJavaScript(`(async () => {
    const texts = []; const ft = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { if (this.canvas.id === 'mmGameData') texts.push(String(t)); return ft.call(this, t, x, y); };
    (${gd.toString()})({ hpMode: 'percent' });
    const q = { setKinds(){}, setData(){}, spawn(){} };
    (function (e) { q.setKinds(e); }).apply(undefined, [{ animals: [{ id: 3, health: 500, scale: 40 }] }]);
    const sp = function (a, b) { q.setData(a); q.spawn(); };
    sp.apply(undefined, [[1, 7, 'me', 1000, 1000, 0, 100, 100, 35, 0], true]);
    sp.apply(undefined, [[2, 8, 'foe', 1100, 1000, 0, 100, 100, 35, 0], false]);
    (function (a, b) { let p = {}; p.weaponIndex = 1; p.x2 = 2; }).apply(undefined, [[7, 1000, 1000, 0, 8, 1100, 1000, 0], [7, -1, 0, 0, 0, 0, 0, 0, 0, 0]]);
    (function (a, b) { let p = {}; p.health = b; }).apply(undefined, [8, 73]);
    (function (a, b) { let p = {}; if (p.isBoss) {}; p.x2 = 1; p.health = 2; }).apply(undefined, [[50, 3, 900, 1000, 0, 320, 0, 0], []]);
    await new Promise((r) => setTimeout(r, 400));
    const pct = [...new Set(texts)].sort();
    texts.length = 0; window.postMessage({ __mmc: 'cfg', key: 'hpMode', value: 'numbers' }, '*');
    await new Promise((r) => setTimeout(r, 300));
    return JSON.stringify({ percentMode: pct, numbersMode: [...new Set(texts)].sort() });
  })()`);
  const out = JSON.parse(r);
  const ok = ['100%', '64%', '73%'].every((t) => out.percentMode.includes(t)) && ['100', '320', '73'].every((t) => out.numbersMode.includes(t));
  console.log(JSON.stringify(out), ok ? 'PASS' : 'FAIL');
  app.exit(ok ? 0 : 1);
});
