'use strict';
// Every card of the mod menu, in the whole client with a stand-in game:
//   xvfb-run -a npx electron --no-sandbox test/menu-sweep-app.js [out-dir]
// For each card: its bar flips it and flips it back; its options open; every
// switch, list, slider and colour in them is changed, must be saved exactly as
// picked, and is put back; no text is cut off; nothing throws.
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')) || path.join(data, 'shots');
fs.mkdirSync(out, { recursive: true });
process.env.MMC_USER_DATA = data;
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: 60, bgCap: 0, hiddenCap: 0 }));
const extra = require('./replay/handlers') + "\nrun('spawn', ['a', 5, '21xd', 7000, 6300, 0, 100, 100, 35, 2], true); run('spawn', ['b', 7, 'bob', 7330, 6180, 0, 100, 100, 35, 5], false);run('move',[5,7000,6300,0],[5,-1,4,3,'MOO',0,0,0,0,0],[]);";
const page = path.join(data, 'index.html');
fs.writeFileSync(page, require('./lighting/game').html({ extra }));
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.on('window-all-closed', () => {});
require('../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) return null; await sleep(80); } };
const game = () => BrowserWindow.getAllWindows().find((w) => /sweep-app-.*index\.html/.test(w.webContents.getURL()));
const settings = () => { const e = {}; ipcMain.emit('mmc:settings', e); return JSON.parse(JSON.stringify(e.returnValue)); };
const shot = async (name) => { await sleep(150); fs.writeFileSync(path.join(out, name + '.png'), (await game().webContents.capturePage()).toPNG()); };
const errors = [];
setTimeout(() => { console.log('FAIL time limit'); app.exit(1); }, 280000);
const cdp = (m, p) => { const d = game().webContents.debugger; if (!d.isAttached()) d.attach('1.3'); return d.sendCommand(m, p); };
let root = null;
// run fn(shadowRoot, ...args) in the menu's closed shadow root
async function inMenu(fn, ...args) {
  const r = await cdp('Runtime.callFunctionOn', { objectId: root, functionDeclaration: `function(...a){return (${fn})(this,...a)}`, arguments: args.map((value) => ({ value })), returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result.value;
}
async function findRoot() {
  const { root: doc } = await cdp('DOM.getDocument', { depth: -1, pierce: true });
  let id = 0;
  (function walk(n) { for (const s of n.shadowRoots || []) if ((n.attributes || []).includes('mmc-settings-host')) id = s.nodeId; for (const c of n.children || []) walk(c); })(doc);
  root = (await cdp('DOM.resolveNode', { nodeId: id })).object.objectId;
}
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]) && !/^(window|bounds|profiles|activeProfile)/i.test(k));

const CARDS = (r) => [...r.querySelectorAll('.card')].map((c) => ({ name: (c.querySelector('b') || c.querySelector('.name') || c).textContent.trim(), bar: !!c.querySelector('button.bar'), val: !!c.querySelector('button.bar.val') }));
const cut = (r, sel) => [...r.querySelectorAll(sel)].filter((n) => { if (!n.getClientRects().length) return false; const cs = getComputedStyle(n); return (n.scrollWidth > n.clientWidth + 1 && cs.overflowX !== 'visible' && cs.display !== 'inline') || (n.scrollHeight > n.clientHeight + 2 && cs.overflowY === 'hidden'); }).map((n) => n.className + ':' + n.textContent.slice(0, 50));
const OUTSIDE = (r) => { const p = r.querySelector('.ohead').parentNode.getBoundingClientRect(); return [...r.querySelectorAll('.ohead ~ .scroll *')].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.right > p.right + 1 || b.left < p.left - 1); }).map((n) => n.tagName + '.' + n.className + ':' + n.textContent.slice(0, 40)).slice(0, 4); };

async function main() {
  await until(() => game() && !game().webContents.isLoading(), 15000);
  game().webContents.on('console-message', (e) => { if ((e.level === 'error' || e.level === 'warning') && !/ERR_|Failed to load|Autofill|Content-Security|Electron Security/i.test(e.message)) errors.push(e.message); });
  game().setContentSize(1280, 720); await sleep(1500);
  game().webContents.send('mmc:toggle-settings'); await sleep(500);
  await findRoot();
  const cards = await inMenu(CARDS);
  ok(cards.length > 40, cards.length + ' cards');
  await shot('00-cards');
  const cutCards = await inMenu(`(r)=>(${cut})(r,'.card *')`); ok(!cutCards.length, 'no cut text on the cards ' + JSON.stringify(cutCards.slice(0, 8)));
  const only = process.env.SWEEP_ONLY && new RegExp(process.env.SWEEP_ONLY, 'i');
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i]; if (only && !only.test(c.name)) continue;
    const s0 = settings(), bad = [];
    // the bar on the card
    if (c.bar && !c.val) {
      const before = await inMenu((r, i) => r.querySelectorAll('.card')[i].className + r.querySelectorAll('.card')[i].querySelector('.bar').textContent, i);
      await inMenu((r, i) => r.querySelectorAll('.card')[i].querySelector('.bar').click(), i); await sleep(40);
      const s1 = settings(), mid = await inMenu((r, i) => r.querySelectorAll('.card')[i].className + r.querySelectorAll('.card')[i].querySelector('.bar').textContent, i);
      if (!diff(s0, s1).length) bad.push('bar changes nothing'); else if (mid === before) bad.push('bar looks the same after a click (' + diff(s0, s1) + ')');
      await inMenu((r, i) => r.querySelectorAll('.card')[i].querySelector('.bar').click(), i); await sleep(40);
      const d = diff(s0, settings()); if (d.length) bad.push('bar twice leaves ' + d);
    }
    await inMenu((r, i) => r.querySelectorAll('.card')[i].querySelector('.opt').click(), i); await sleep(80);
    const open = await inMenu((r) => { const h = r.querySelector('.ohead'); return !!h && h.getClientRects().length > 0; });
    if (!open) { console.log('     ' + c.name + ': opens elsewhere'); await inMenu((r) => { const b = r.querySelector('button[data-t="mods"]'); b && b.click(); }); await sleep(60); if (bad.length) ok(false, c.name + ': ' + bad.join(' | ')); continue; }
    const sNow = settings();
    await shot(String(i + 1).padStart(2, '0') + '-' + c.name.replace(/\W+/g, '-').toLowerCase());
    const cu = await inMenu(`(r)=>(${cut})(r,'.ohead *, .ohead ~ .scroll *')`); if (cu.length) bad.push('cut: ' + JSON.stringify(cu.slice(0, 3)));
    const o = await inMenu(OUTSIDE); if (o.length) bad.push('outside: ' + JSON.stringify(o));
    // every control
    const list = await inMenu((r) => [...r.querySelectorAll('.ohead ~ .scroll .row')].flatMap((w, j) => [...w.querySelectorAll('select, input[type=range], input[type=color], button.tog:not(.keybind)')].map((n, k) => ({ j, k, name: (w.querySelector('.name') || {}).textContent, type: n.tagName === 'SELECT' ? 'select' : n.type === 'range' ? 'range' : n.type === 'color' ? 'color' : 'tog', text: n.textContent, n: n.options ? n.options.length : 0 }))));
    const act = (j, k, f, v) => inMenu(`(r,j,k,v)=>{const n=r.querySelectorAll('.ohead ~ .scroll .row')[j].querySelectorAll('select, input[type=range], input[type=color], button.tog:not(.keybind)')[k];return (${f})(n,v)}`, j, k, v);
    for (const q of list) {
      if (q.type === 'tog') {
        if (!/^(ON|OFF)$/.test(q.text)) continue;
        await act(q.j, q.k, (n) => n.click()); await sleep(15);
        const d = diff(sNow, settings()), t = await act(q.j, q.k, (n) => n.textContent);
        if (!d.length || t === q.text) bad.push(q.name + ': switch does nothing');
        await act(q.j, q.k, (n) => n.click()); await sleep(15);
      } else if (q.type === 'select') {
        const was = await act(q.j, q.k, (n) => n.value); if (was === '') continue;   // a preset list: sets other rows
        for (let x = 0; x < q.n; x++) {
          const v = await act(q.j, q.k, `(n,x)=>{const v=n.options[x].value;n.value=v;n.dispatchEvent(new Event('change'));return v}`, x); await sleep(15);
          const s = settings(), d = diff(sNow, s);
          if (v !== was && v !== '' && !d.some((key) => String(s[key]) === v) && !/^(Preset|Theme)/.test(q.name || '')) bad.push(q.name + ': "' + v + '" not saved (' + d.map((key) => key + '=' + s[key]) + ')');
        }
        await act(q.j, q.k, `(n,v)=>{n.value=v;n.dispatchEvent(new Event('change'))}`, was); await sleep(15);
      } else {
        const was = await act(q.j, q.k, (n) => n.value);
        for (const v of q.type === 'color' ? ['#123456'] : await act(q.j, q.k, (n) => [n.min, n.max])) {
          await act(q.j, q.k, `(n,v)=>{n.value=v;n.dispatchEvent(new Event('input'))}`, v); await sleep(15);
          const s = settings(), d = diff(sNow, s);
          if (v !== was && !d.some((key) => String(s[key]) === String(v))) bad.push(q.name + ': ' + v + ' not saved (' + d.map((key) => key + '=' + s[key]) + ')');
        }
        await act(q.j, q.k, `(n,v)=>{n.value=v;n.dispatchEvent(new Event('input'))}`, was); await sleep(15);
      }
    }
    const left = diff(sNow, settings()); if (left.length) bad.push('left changed: ' + left);
    for (const k of diff(s0, settings())) ipcMain.emit('mmc:set', { sender: game().webContents }, k, s0[k]);
    await inMenu((r) => { const b = r.querySelector('.ohead .back'); b && b.click(); }); await sleep(40);
    if (errors.length) bad.push('errors: ' + errors.splice(0).join(' / '));
    ok(!bad.length, c.name + ' (' + list.length + ' controls)' + (bad.length ? ': ' + bad.join(' | ') : ''));
  }

  // a Menu Key press without a key code (keyboard software on Windows) can be picked as the Menu Key
  const key = async (code, k, vk, location) => { for (const type of ['rawKeyDown', 'keyUp']) { await cdp('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk, location }); await sleep(60); } await sleep(200); };
  await inMenu((r) => r.querySelector('button[data-t="settings"]').click()); await sleep(100);
  const binder = (r) => [...r.querySelectorAll('.row')].find((w) => (w.querySelector('.name') || {}).textContent === 'Menu Key').querySelector('.keybind');
  ipcMain.emit('mmc:set', { sender: game().webContents }, 'menuKey', 'ShiftRight');
  await inMenu(`(r)=>(${binder})(r).click()`); await key('F4', 'F4', 115, 0); const k1 = await inMenu(`(r)=>(${binder})(r).textContent`);
  await inMenu(`(r)=>(${binder})(r).click()`); await key('', 'Shift', 16, 2); const k2 = await inMenu(`(r)=>(${binder})(r).textContent`);
  ok(k1 === 'F4' && k2 === 'RIGHT SHIFT', 'Menu Key: Right Shift without a key code can be picked (' + k1 + ', ' + k2 + ')');
  await key('', 'Shift', 16, 2);   // closes the menu

  // F1 hides every visual, with all of them on at once
  const set = (o) => { for (const k in o) ipcMain.emit('mmc:set', { sender: game().webContents }, k, o[k]); };
  const ON = ['hitRange', 'hrEnemy', 'hitboxes', 'hbEnemy', 'hbAi', 'ownRings', 'turretDots', 'turretHatBar', 'reloadDots', 'damageNumbers', 'weaponXp', 'buildCounts', 'mapDetail', 'hbarOn', 'aimLine', 'autohitLabel', 'riverReflections', 'keystrokes', 'hurtFlash', 'lightOn', 'glowOn', 'weatherOn', 'fxKill', 'fxSwing', 'fxBreak', 'fxPlace'];
  set(Object.fromEntries(ON.map((k) => [k, true]))); set({ hpMode: 'percent', vignette: 60, lightTime: 'night', weatherType: 'snow', mapExpand: true, mapKeyMode: 'toggle', ownFilter: 'all' });
  await key('KeyM', 'm', 77, 0); await sleep(900); await shot('90-all-on-map'); await key('KeyM', 'm', 77, 0); await sleep(300); await shot('91-all-on');
  await key('F1', 'F1', 112, 0); await sleep(600); await shot('92-all-on-f1');
  const seen = await game().webContents.executeJavaScript(`[...document.querySelectorAll('body *')].filter((n) => /^(mmc?|MMC)/i.test(n.id || '') && n.id !== 'mmc-settings-host' && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden' && getComputedStyle(n).display !== 'none').map((n) => n.id)`, true);
  console.log('     still on the page with F1: ' + seen);
  await key('F1', 'F1', 112, 0); await sleep(400); await shot('93-f1-again');
  ok(!errors.length, 'everything on at once: no errors ' + errors.join(' / '));
}
app.whenReady().then(main).catch((e) => { console.log('FAIL ' + e.stack); fails++; }).finally(() => { console.log(fails ? fails + ' failed' : 'all passed', out); app.exit(fails ? 1 : 0); });
