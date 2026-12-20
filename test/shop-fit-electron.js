// Real-page check of the hat shop's No Cut-Off Hats / Hats Shown and the
// scroll bar (1.0.55), with the game's own shop CSS and real (trusted) mouse
// input from Electron:
//   npx electron test/shop-fit-electron.js [out-dir]
// Checks: at every Scroll Speed (1-7), Hats Shown and Shop Size, after every
// wheel step no hat is cut by the list's edges; the scroll bar is hidden only
// with Transparent Shop; with Right-Click Through / Click-Through the bar can
// be dragged (and the drag never reaches the game), and the list settles on
// a row when it is let go.
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.disableHardwareAcceleration();
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));

// The game's CSS for the shop (moomoo.io index, 2026-12-20).
const HTML = `<!doctype html><html><head><style>
body{margin:0;background:#b6db66;font-family:sans-serif;height:900px;overflow:hidden}
#touch-controls-fullscreen{position:absolute;inset:0}
#storeMenu { display: none; width: 100%; position: absolute; text-align: center; top: 50%; transform: translateY(-50%); }
#storeHolder { pointer-events: all; width: 400px; display: inline-block; background-color: rgba(0, 0, 0, 0.25); border-radius: 4px; color: rgb(255, 255, 255); padding: 10px; height: 200px; max-height: calc(-200px + 100vh); overflow-y: scroll; }
.storeItem { color: rgb(255, 255, 255); padding: 5px; font-size: 24px; text-align: left; cursor: pointer; }
#storeHolder, #allianceHolder { overflow-y: auto; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, 0.45) transparent; }
#storeHolder, #allianceHolder { border-radius: 10px; padding: 12px; }
.storeItem, .allianceItem { border-radius: 6px; }
.hatPreview{width:45px;height:45px;display:inline-block;vertical-align:middle;background:#7a4e2d;border-radius:50%}
.joinAlBtn{float:right;margin-top:5px;font-size:20px;color:#80eefc}
</style></head><body class="hud"><div id="touch-controls-fullscreen"></div><div id="storeMenu" style="display:block"><div id="storeHolder"></div></div></body></html>`;

const ITEMS = `(() => {
  const h = document.getElementById('storeHolder');
  window.__hits = 0; window.__wn = [];
  addEventListener('wheel', (e) => window.__wn.push(Math.sign(e.deltaY)), { capture: true, passive: true });
  document.getElementById('touch-controls-fullscreen').addEventListener('mousedown', () => window.__hits++);
  for (let i = 0; i < 24; i++) {
    const d = document.createElement('div'); d.className = 'storeItem';
    d.innerHTML = '<span class="hatPreview"></span><span> Hat ' + i + '</span><div class="itemPrice joinAlBtn">' + (i === 2 ? 'Unequip' : i < 5 ? 'Equip' : 'Buy') + '</div>';
    h.appendChild(d);
  }
})()`;

// every shown hat is fully inside the list or fully outside it
const CHECK = `(() => {
  const h = document.getElementById('storeHolder'), r = h.getBoundingClientRect();
  const k = r.height / h.offsetHeight, top = r.top + h.clientTop * k, bottom = top + h.clientHeight * k;
  let whole = 0, cut = 0;
  for (const it of h.querySelectorAll('.storeItem')) {
    if (it.classList.contains('mm-cut')) continue;
    const b = it.getBoundingClientRect();
    if (b.bottom <= top + 1 || b.top >= bottom - 1) continue;
    if (b.top < top - 1 || b.bottom > bottom + 1) cut++; else whole++;
  }
  const all = [...h.querySelectorAll('.storeItem')], lb = all[all.length - 1].getBoundingClientRect();
  const lastIn = lb.top >= top - 1 && lb.bottom <= bottom + 1;
  return { whole, cut, lastIn, top: h.scrollTop, max: h.scrollHeight - h.clientHeight, bar: h.offsetWidth - h.clientWidth, hot: h.classList.contains('mm-bar-hot'), hits: window.__hits, wn: window.__wn.join('') };
})()`;

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function page(cfg) {
  const w = new BrowserWindow({ width: 900, height: 900, show: true, webPreferences: { contextIsolation: false, nodeIntegration: false, backgroundThrottling: false } });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));
  w.focus(); w.webContents.focus();
  await w.webContents.executeJavaScript(ITEMS);
  const src = fs.readFileSync(path.join(__dirname, '../src/shop.js'), 'utf8').replace(/^'use strict';/, '').replace('module.exports = function shopModules', 'window.__shop = function shopModules');
  await w.webContents.executeJavaScript(src + ';window.__shop(' + JSON.stringify(cfg) + ');1');
  await wait(120);
  return w;
}
const state = (w) => w.webContents.executeJavaScript(CHECK);
let wheelN = 0;
async function wheel(w, dy) {
  // Chromium drops repeated identical wheel input; a move in between makes each one a new notch
  wheelN = (wheelN + 1) % 2;
  w.webContents.sendInputEvent({ type: 'mouseMove', x: 450 + wheelN, y: 450 });
  await wait(15);
  w.webContents.sendInputEvent({ type: 'mouseWheel', x: 450 + wheelN, y: 450, deltaX: 0, deltaY: -dy, wheelTicksY: -Math.sign(dy), canScroll: true });
  await wait(60);
}
async function shot(w, name) {
  if (!out) return;
  fs.mkdirSync(out, { recursive: true });
  const img = await w.webContents.capturePage();
  fs.writeFileSync(path.join(out, name + '.png'), img.toPNG());
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const base = { shopMods: true, shopScrollAnywhere: true, shopNoCut: true, shopRightThrough: true, shopRows: '0', shopScrollLines: 4 };
  // 1) every Scroll Speed, Hats Shown and Shop Size: never a cut hat
  for (const [rows, zoom] of (process.env.QUICK ? [['0', 100]] : [['0', 100], ['4', 100], ['3', 150], ['2', 75], ['5', 100]])) {
    for (const lines of [1, 2, 3, 4, 7]) {
      const w = await page(Object.assign({}, base, { shopRows: rows, shopScrollLines: lines, shopZoom: zoom }));
      let s = await state(w), bad = s.cut, minWhole = s.whole, maxWhole = s.whole;
      const first = s.whole, top0 = s.top;
      for (let i = 0; i < 26; i++) { await wheel(w, 100); s = await state(w); bad += s.cut; minWhole = Math.min(minWhole, s.whole); maxWhole = Math.max(maxWhole, s.whole); }
      const bottom = s.lastIn;
      for (let i = 0; i < 26; i++) { await wheel(w, -100); s = await state(w); bad += s.cut; minWhole = Math.min(minWhole, s.whole); }
      const label = 'Hats Shown ' + (rows === '0' ? 'Auto' : rows) + ', Shop Size ' + zoom + '%, Scroll Speed ' + lines;
      ok(bad === 0 && s.wn.length > 20 && bottom && s.top === top0, label + ': no cut hat after any step, reaches the bottom and back (cut ' + bad + ', last hat shown ' + bottom + ', top ' + s.top + '/' + top0 + ')');
      if (rows !== '0') ok(minWhole === +rows && maxWhole === +rows, label + ': always ' + rows + ' whole hats (' + minWhole + '-' + maxWhole + ')');
      else ok(first >= 2 && minWhole === first, label + ': the game box holds ' + first + ' whole hats, every step');
      if (lines === 4 && rows === '4') await shot(w, 'fit-4-rows');
      if (lines === 1 && rows === '0') await shot(w, 'fit-auto');
      w.destroy();
    }
  }
  // 2) off: the game's own height (hats cut)
  {
    const w = await page(Object.assign({}, base, { shopNoCut: false }));
    const s = await state(w);
    ok(s.cut > 0, 'No Cut-Off Hats off: the game\'s own box (a hat is cut: ' + s.cut + ')');
    w.destroy();
  }
  // 3) scroll bar: shown (and usable) except with Transparent Shop
  for (const extra of [{ shopRightThrough: true }, { shopRightThrough: false, shopClickThrough: true }, { shopRightThrough: false }]) {
    const name = JSON.stringify(extra);
    const w = await page(Object.assign({}, base, extra));
    let s = await state(w);
    ok(s.bar > 0, name + ': scroll bar shown (' + s.bar + ' px)');
    const r = await w.webContents.executeJavaScript('(() => { const b = document.getElementById("storeHolder").getBoundingClientRect(); return { x: b.right, y: b.top, h: b.height }; })()');
    const x = Math.round(r.x - 4), y0 = Math.round(r.y + 30);
    w.webContents.sendInputEvent({ type: 'mouseMove', x: x - 200, y: y0 });
    await wait(30);
    w.webContents.sendInputEvent({ type: 'mouseMove', x, y: y0 });
    await wait(60);
    s = await state(w);
    ok(s.hot || !extra.shopRightThrough && !extra.shopClickThrough, name + ': the list takes the mouse on the bar');
    w.webContents.sendInputEvent({ type: 'mouseDown', x, y: y0, button: 'left', clickCount: 1 });
    await wait(40);
    for (let i = 1; i <= 6; i++) { w.webContents.sendInputEvent({ type: 'mouseMove', x, y: y0 + i * 10, button: 'left', modifiers: ['leftButtonDown'] }); await wait(30); }
    const mid = await state(w);
    w.webContents.sendInputEvent({ type: 'mouseUp', x, y: y0 + 60, button: 'left', clickCount: 1 });
    await wait(400);
    s = await state(w);
    ok(mid.top > 0, name + ': dragging the bar scrolls (' + mid.top + ' px)');
    ok(s.cut === 0, name + ': let go, the list settles on a row (cut ' + s.cut + ', top ' + s.top + ')');
    ok(s.hits === 0, name + ': the bar press never reached the game');
    if (extra.shopRightThrough) await shot(w, 'bar-right-through');
    // away from the bar: the list is see-through again
    w.webContents.sendInputEvent({ type: 'mouseMove', x: x - 200, y: y0 });
    await wait(60);
    s = await state(w);
    ok(!s.hot, name + ': off the bar the list is see-through again');
    w.destroy();
  }
  {
    const w = await page(Object.assign({}, base, { shopClear: true, shopRightThrough: true }));
    const s = await state(w);
    ok(s.bar === 0, 'Transparent Shop: no scroll bar (' + s.bar + ' px)');
    await shot(w, 'transparent');
    w.destroy();
  }
  {
    const w = await page(Object.assign({}, base, { shopMods: false }));
    const s = await state(w);
    ok(s.cut > 0 && s.bar > 0, 'Shop card off: the game\'s own shop');
    w.destroy();
  }
  console.log(fails ? fails + ' FAILED' : 'shop fit: all passed');
  app.exit(fails ? 1 : 0);
});
