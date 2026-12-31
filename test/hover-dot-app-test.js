'use strict';
// Hover Info off and Ownership Rings as a dot, through the whole client:
//   xvfb-run -a npx electron --no-sandbox test/hover-dot-app-test.js
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hover-dot-'));
const cfgFile = path.join(data, 'config.json');
// someone on an older version: the old ring default saved, also in a profile
fs.writeFileSync(cfgFile, JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsUnlock: false, fpsCap: 60,
  shopPagesBack: true, gpuBackend: 'vulkan', ownRings: true, ownStyle: 'ring', ownDotSize: 10, profiles: { Old: { ownStyle: 'ring', ownDotSize: 14 } } }));
const page = path.join(data, 'index.html');
// the game shows its info box by giving it a class and text
fs.writeFileSync(page, `<!doctype html><style>#itemInfoHolder{position:absolute;top:20px;left:20px;display:none}#itemInfoHolder.visible{display:block}</style>
<body class="hud"><canvas id="gameCanvas"></canvas><div id="itemInfoHolder" class="uiElement visible">Bull Helmet</div><div class="actionBarItem">x</div></body>`);
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + page });
const { app, BrowserWindow } = require('electron');
require('../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 100 && !w; i++) { await sleep(100); w = BrowserWindow.getAllWindows().find((x) => /hover-dot-.*index\.html/.test(x.webContents.getURL())); }
  await sleep(2000);
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const box = () => js(`getComputedStyle(document.getElementById('itemInfoHolder')).display`);
  ok(await box() === 'none', 'the info box is hidden from the start');
  await js(`window.postMessage({ __mmc: 'cfg', key: 'hoverInfo', value: true }, '*')`); await sleep(100);
  ok(await box() === 'block', 'Hover Info on: the box is back, live');
  await js(`window.postMessage({ __mmc: 'cfg', key: 'hoverInfo', value: false }, '*')`); await sleep(100);
  ok(await box() === 'none', 'and off again');
  const c = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  ok(c.ownStyle === 'dot' && c.ownDotSize === 6 && c.ownDotNow === true, 'the saved ring default moved to the small dot');
  ok(c.profiles.Old.ownStyle === 'dot' && c.profiles.Old.ownDotSize === 14, 'also in a saved profile; a dot size of your own stays');
  console.log(fails ? fails + ' FAILED' : 'all passed'); app.exit(fails ? 1 : 0);
});
