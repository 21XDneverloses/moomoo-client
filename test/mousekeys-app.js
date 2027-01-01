'use strict';
// Mouse buttons and Tab as controls, in the whole client with trusted input:
//   xvfb-run -a npx electron --no-sandbox test/mousekeys-app.js [out-dir]
// The page has the game's own key list and input rules (2026-12 live version).
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'mousekeys-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));
process.env.MMC_USER_DATA = data;
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: 60, bgCap: 0, hiddenCap: 0 }));
function GAME() {
  const list = [['moveUp', 87], ['attack', 32], ['autoGather', 69], ['food', 81], ['kind_spikes', 0], ['menu_store', 66]], refused = { 13: 1, 27: 1, 9: 1, 91: 1, 92: 1, 93: 1 };
  const nm = (e) => (e === 0 ? 'None' : e >= 48 && e <= 90 ? String.fromCharCode(e) : e >= 112 && e <= 123 ? 'F' + (e - 111) : 'Key ' + e);
  const saved = JSON.parse(localStorage.getItem('moo_keybinds') || '{}'), B = {}; list.forEach(([id, k]) => { B[id] = typeof saved[id] === 'number' ? saved[id] : k; });
  const box = document.getElementById('keybindHolder'), log = window.__log = []; let wait = null;
  const draw = () => { box.innerHTML = ''; list.forEach(([id]) => { const r = document.createElement('div'); r.className = 'keybindRow'; r.innerHTML = '<span>' + id + '</span>'; const b = document.createElement('div');
    b.className = 'keybindBtn' + (wait === id ? ' capturing' : ''); b.dataset.id = id; b.textContent = wait === id ? 'Press a key' : nm(B[id]); b.onclick = () => { wait = wait === id ? null : id; draw(); }; r.append(b); box.append(r); }); };
  const T = (f) => (e) => { if (e.isTrusted) f(e); else log.push('UNTRUSTED ' + e.type); };
  addEventListener('keydown', T((e) => { if (!wait) return; const t = e.which; e.preventDefault(); e.stopImmediatePropagation(); if (t === 27) wait = null; else if (t && !refused[t]) { for (const k in B) if (B[k] === t) B[k] = 0; B[wait] = t; wait = null; localStorage.setItem('moo_keybinds', JSON.stringify(B)); } draw(); }), true);
  const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName), dn = {}; let A = 0, mouse = false, key = false;
  const att = () => log.push(A ? 'HIT' : 'stop');
  addEventListener('keydown', T((e) => { const t = e.which; if (typing() || dn[t]) return; dn[t] = 1; const a = Object.keys(B).find((k) => B[k] === t); if (a === 'attack') { key = true; A = 1; att(); } else if (a) log.push(a); }));
  addEventListener('keyup', T((e) => { const t = e.which; if (!dn[t]) return; dn[t] = 0; const a = Object.keys(B).find((k) => B[k] === t); if (a === 'attack') { key = false; if (!mouse) { A = 0; att(); } } else if (a) log.push('-' + a); }));
  const g = document.getElementById('touch-controls-fullscreen');
  g.addEventListener('mousedown', T(() => { mouse = true; A = 1; att(); })); g.addEventListener('mouseup', T((e) => { if (!e.buttons) { mouse = false; if (!key && A) { A = 0; att(); } } }));
  draw();
}
const page = path.join(data, 'index.html');
fs.writeFileSync(page, require('./lighting/game').html({}).replace('</body>', `<div id="touch-controls-fullscreen" style="position:fixed;inset:0"></div><input id="chat" style="position:fixed;left:0;top:0;width:60px"><div id="keybindHolder" style="position:fixed;right:0;top:0;width:260px;background:#fff"></div><style>.keybindBtn{display:inline-block;min-width:60px;padding:4px 8px;margin:3px;background:#ccc}</style><script>(${GAME})()</script></body>`));
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.on('window-all-closed', () => {});
require('../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const game = () => BrowserWindow.getAllWindows().find((w) => /mousekeys-app-.*index\.html/.test(w.webContents.getURL()));
const settings = () => { const e = {}; ipcMain.emit('mmc:settings', e); return e.returnValue; };
setTimeout(() => { console.log('FAIL time limit'); app.exit(1); }, 120000);
const cdp = (m, p) => { const d = game().webContents.debugger; if (!d.isAttached()) d.attach('1.3'); return d.sendCommand(m, p); };
let root;
async function inMenu(fn) { const r = await cdp('Runtime.callFunctionOn', { objectId: root, functionDeclaration: `function(){return (${fn})(this)}`, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; }
async function main() {
  for (let i = 0; i < 100 && (!game() || game().webContents.isLoading()); i++) await sleep(100);
  const wc = game().webContents, errors = []; game().setContentSize(1280, 720); await sleep(1500);
  wc.on('console-message', (e) => { if (e.level === 'error' && !/ERR_|Failed to load|Content-Security|Electron Security/i.test(e.message)) errors.push(e.message); });
  const js = (s) => wc.executeJavaScript(s), BITS = { left: 1, right: 2, middle: 4, back: 8, forward: 16 };
  let bits = 0, at = [500, 400];
  const mouse = async (type, b) => { if (type === 'mousePressed') bits |= BITS[b]; else if (b) bits &= ~BITS[b]; await cdp('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: b || 'none', buttons: bits, clickCount: 1 }); await sleep(40); };
  const down = (b) => mouse('mousePressed', b), up = (b) => mouse('mouseReleased', b);
  const go = async (p) => { at = p; await mouse('mouseMoved'); };
  const take = async () => { await sleep(60); return js('__log.splice(0).join(" ")'); };
  const tap = async (k) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); await sleep(40); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); await sleep(60); };
  const btn = async (id) => JSON.parse(await js(`(()=>{const b=document.querySelector('[data-id=${id}]').getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`));
  const text = (id) => js(`document.querySelector('[data-id=${id}]').textContent`);
  const wait = async (id) => { await go(await btn(id)); await down('left'); await up('left'); };
  const GAMEAREA = [500, 400];
  let s;

  await down('back'); await up('back'); s = await take(); ok(s === 'HIT stop', 'not bound: a side button hits, as the game does: ' + s);
  // ---- bind in the game's own list ----
  for (const [id, b, name] of [['food', 'back', 'Mouse Side 1'], ['kind_spikes', 'forward', 'Mouse Side 2'], ['attack', 'right', 'Right Mouse'], ['menu_store', 'middle', 'Middle Mouse']]) {
    await wait(id); const w = await text(id); await down(b); await up(b); await sleep(80); const t = await text(id);
    ok(w === 'Key or mouse' && t === name, `game list: ${id} takes the ${b} button: "${w}" -> "${t}"`);
  }
  await wait('moveUp'); await tap('Tab'); ok(await text('moveUp') === 'Tab', 'Tab can be bound too: ' + await text('moveUp'));
  await wait('autoGather'); await up('left'); await down('left'); await up('left'); ok(await text('autoGather') === 'E', 'a double click does not bind Left Mouse: ' + await text('autoGather'));
  await wait('autoGather'); await go(GAMEAREA); await down('left'); await up('left'); await tap('Escape'); ok(await text('autoGather') === 'E', 'left somewhere else is a normal click, Escape cancels: ' + await text('autoGather'));
  if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'game-list.png'), (await wc.capturePage()).toPNG()); }
  await take();
  // ---- play ----
  await go(GAMEAREA);
  await down('back'); s = await take(); await up('back'); s += ' ' + await take(); ok(s === 'food -food', 'side button = food, no hit: ' + s);
  await down('right'); s = await take(); await up('right'); s += ' ' + await take(); ok(s === 'HIT stop', 'attack on right: held as long as the button: ' + s);
  await tap('Tab'); s = await take(); ok(s === 'moveUp -moveUp', 'Tab plays: ' + s);
  await down('left'); await down('back'); await up('left'); s = await take(); await up('back'); s += ' | ' + await take(); ok(s === 'HIT food stop | -food', 'letting go of left stops hitting while a side button is held: ' + s);
  await down('back'); await down('left'); await up('back'); s = await take(); await up('left'); s += ' | ' + await take(); ok(s === 'food HIT -food | stop', 'and the other way round: ' + s);
  await js('document.getElementById("chat").focus()'); await down('back'); await up('back'); s = await take(); ok(!/food/.test(s), 'typing in chat: no key: ' + s); await js('document.activeElement.blur()');
  await down('back'); await take(); await js('window.dispatchEvent(new Event("blur"))'); s = await take(); ok(s === '-food', 'leaving the window lets go: ' + s); await up('back'); await take();
  const t0 = JSON.parse(await js(`new Promise((res)=>{const a=[];addEventListener('pointerdown',(e)=>{window.__t=performance.now()},{capture:true});addEventListener('keydown',(e)=>{if(e.which===134)a.push(performance.now()-window.__t)},true);window.__a=a;res('1')})`));
  // at a normal frame rate (the software-drawn game alone would be ~7 FPS: a press waits for the frame being drawn)
  const fps = await js('window.__dg=drawGame;drawGame=()=>{};new Promise((r)=>{let n=0;const t=performance.now(),f=()=>{n++;performance.now()-t<1000?requestAnimationFrame(f):r(n)};requestAnimationFrame(f)})');
  for (let i = 0; i < 20; i++) { await down('back'); await up('back'); }
  await js('drawGame=window.__dg;1');
  const a = (await js('window.__a')).sort((x, y) => x - y); await take(); ok(t0 && a.length === 20, `20 clicks = 20 presses; from the click being handled to the key, middle / worst: ${a[10] && a[10].toFixed(1)} / ${a[19] && a[19].toFixed(1)} ms at ${fps} FPS`);

  // ---- the mod menu's keys ----
  wc.send('mmc:toggle-settings'); await sleep(600);
  const { root: doc } = await cdp('DOM.getDocument', { depth: -1, pierce: true }); let id = 0;
  (function walk(n) { for (const x of n.shadowRoots || []) if ((n.attributes || []).includes('mmc-settings-host')) id = x.nodeId; for (const c of n.children || []) walk(c); })(doc);
  root = (await cdp('DOM.resolveNode', { nodeId: id })).object.objectId;
  await js("localStorage.setItem('moo_keybinds', JSON.stringify({...JSON.parse(localStorage.moo_keybinds), menu_store: 66, attack: 32}))");
  const card = (n) => inMenu(`(r)=>{const b=r.querySelector('.ohead .back'); if(b&&b.getClientRects().length)b.click(); const c=[...r.querySelectorAll('.card')].find((c)=>(c.querySelector('b')||c.querySelector('.name')||c).textContent.trim()===${JSON.stringify(n)}); if(!c) throw new Error('no card ${n}'); c.querySelector('.opt').click(); return 1}`);
  const row = (n) => `[...r.querySelectorAll('.row')].find((w)=>w.getClientRects().length&&(w.querySelector('.name')||{}).textContent===${JSON.stringify(n)})`;
  const pick = async (r, sel, b) => { await inMenu(`(r)=>{${row(r)}.querySelector('${sel}').click()}`); await sleep(40); await down(b); await up(b); await sleep(100); return inMenu(`(r)=>${row(r)}.querySelector('${sel}').textContent`); };
  const names = await inMenu("(r)=>[...r.querySelectorAll('.card')].map((c)=>(c.querySelector('b')||c.querySelector('.name')||c).textContent.trim())");
  at = [20, 700];
  const mapCard = names.find((n) => /Expand/i.test(n)), zoomCard = names.find((n) => /^Zoom/i.test(n));
  await card(mapCard); s = await pick('Map Key', '.keybind', 'middle'); ok(s === 'MIDDLE MOUSE' && settings().mapKey === 'Mouse1', 'Map Key takes the middle button: ' + s);
  if (out) fs.writeFileSync(path.join(out, 'mod-menu.png'), (await wc.capturePage()).toPNG());
  s = await pick('Map Key', '.keybind', 'back'); ok(settings().mapKey === 'Mouse1', 'one the game uses is refused: ' + s); await sleep(1600);
  await card(zoomCard); s = await pick('Zoom In Key', '.keybind', 'middle'); ok(settings().zoomInKey === 'Equal', 'one another card uses is refused: ' + s); await sleep(1600);
  await card(mapCard); s = await pick('Toggle Key', '.kb', 'right'); ok(settings().keybinds['card.mapexpand'] === 'Mouse2' || Object.values(settings().keybinds).includes('Mouse2'), 'a Toggle Key takes the right button: ' + s + ' ' + JSON.stringify(settings().keybinds));
  await inMenu('(r)=>r.querySelector(\'button[data-t="settings"]\').click()'); await sleep(100);
  await js("localStorage.setItem('moo_keybinds', JSON.stringify({...JSON.parse(localStorage.moo_keybinds), food: 81}))");
  s = await pick('Menu Key', '.keybind', 'back'); ok(settings().menuKey === 'Mouse3', 'Menu Key takes a side button: ' + s);
  const open = () => js("!!document.querySelector('#mmc-settings-host[data-open]')");
  await down('back'); await up('back'); await sleep(300); const o1 = await open(); await take(); at = GAMEAREA;
  await down('back'); await up('back'); await sleep(300); const o2 = await open(); s = await take(); await down('back'); await up('back'); await sleep(300);
  ok(!o1 && o2 && !(await open()) && !s, `the side button closes, opens and closes the menu, without a hit: ${o1} ${o2} "${s}"`);
  const on0 = settings().mapExpand; await down('right'); await up('right'); await sleep(150); s = await take(); ok(settings().mapExpand !== on0 && !s, 'the right button flips its switch, without a hit: ' + on0 + ' -> ' + settings().mapExpand);
  ipcMain.emit('mmc:set', { sender: wc }, 'mapExpand', true); await sleep(100);
  const big = () => js("(()=>{const c=document.getElementById('mmc-bigmap');return !!c&&getComputedStyle(c).display!=='none'})()");
  const m0 = await big(); await down('middle'); await sleep(400); const m1 = await big(); await up('middle'); await sleep(400); const m2 = await big(); s = await take(); ok(!m0 && m1 && !m2 && !s, `middle held = map open: ${m0} ${m1} ${m2} "${s}"`);
  // the game refuses a button the mod menu uses
  await js("location.reload()"); await sleep(2500);
  await wait('food'); await down('back'); await up('back'); await sleep(100); s = await text('food'); ok(s === 'Key or mouse', 'the game list does not take a button the mod menu uses: ' + s); await tap('Escape');
  ok(await text('kind_spikes') === 'Mouse Side 2', 'the game keeps its buttons after a reload: ' + await text('kind_spikes'));
  s = await take(); ok(!/UNTRUSTED/.test(s), 'the game never gets a made-up event');
  ok(!errors.length, 'no errors ' + errors.join(' / '));
  console.log(fails ? fails + ' FAILED' : 'all passed'); app.exit(fails ? 1 : 0);
}
app.whenReady().then(() => main().catch((e) => { console.log('FAIL ' + (e.stack || e)); app.exit(1); }));
