// The effects in the real client with a stand-in game (no internet):
//   xvfb-run -a npx electron --no-sandbox test/effects/app-test.js [out-dir]
//   ... FX_SOAK=60 app-test.js : FPS and memory over so many seconds of busy fights, everything off, then on
// The page's frame is shaped like the game's and goes through the real
// bundle-patch.js; its renderer has line() and pictures but no canvas paths.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')); if (out) fs.mkdirSync(out, { recursive: true });
const SOAK = Number(process.env.FX_SOAK) || 0;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fx-app-'));
// a config like an older version left it: none of the new settings in it
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, hpMode: 'percent', hurtColor: '#00ff00', fpsCap: SOAK ? 0 : 60, lobbyCap: 60, bgCap: 0, hiddenCap: 0 }));
const frame = `/*healthBarWidth*/function frame(){const now=performance.now();dt=now-was;was=now;me&&me.alive&&(cx=me.x,cy=me.y);const l=cx-W/2,t=cy-H/2;scene(l,t);
A.globalAlpha=1,A.fillStyle="rgba(0, 0, 70, 0.35)",A.fillRect(0,0,NW,H);let r=null,m=null;for(var i=0;i<ps.length+as.length;++i)if(p=ps[i]||as[i-ps.length],p.visible&&p.isBoss)r=p;
drawn++;fl.update(dt,A,l,t);for(var i=0;i<ps.length;++i)if(p=ps[i],p.visible&&p.chatCountdown>0)r=p;requestAnimFrame(frame)}`;
const { patchBundle } = require('../../src/bundle-patch');
const patched = patchBundle(frame, { clean: true, effects: true });
const page = `<!doctype html><body style="margin:0;background:#8ecc51"><div id="mainMenu">menu</div><canvas id="gameCanvas" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><script>
let W = 1920, H = 1080, cx = 5000, cy = 5000, dt = 0, was = 0, NW = 0, drawn = 0, p, me = null, ps = [], as = [], objs = new Map(), fl = { update() {} };
const cv = document.getElementById('gameCanvas'), c = cv.getContext('2d');
const A = { set fillStyle(v) { c.fillStyle = v; }, set strokeStyle(v) { c.strokeStyle = v; }, get strokeStyle() { return c.strokeStyle; }, set lineWidth(v) { c.lineWidth = v; }, get lineWidth() { return c.lineWidth; }, set globalAlpha(v) { c.globalAlpha = v; }, get globalAlpha() { return c.globalAlpha; },
  save() { c.save(); }, restore() { c.restore(); }, translate(x, y) { c.translate(x, y); }, rotate(a) { c.rotate(a); }, fillRect(...a) { c.fillRect(...a); }, line(a, b, d, e) { lines++; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); }, circle(x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } };
let lines = 0; const SZ = [[-3, 18], [3, 24], [-8, 25], [-8, 46], [-8, 59], [-8, 53]];
const disc = (x, y, r, f) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = f; c.fill(); c.lineWidth = 5.5; c.strokeStyle = '#35354e'; c.stroke(); };
function scene(l, t) {
  const w = innerWidth, h = innerHeight; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const k = Math.max(w / 1920, h / 1242, Math.sqrt(w * h / (1920 * 1080))); W = w / k; H = h / k; c.setTransform(k, 0, 0, k, 0, 0);
  c.globalAlpha = 1; c.fillStyle = '#b6db66'; c.fillRect(0, 0, W, H); c.lineCap = 'butt';
  for (const o of objs.values()) { const x = o.x - l, y = o.y - t; disc(x, y, o.s * 0.9, o.id < 0 ? '#7fa84b' : o.id === 6 ? '#a3a7ad' : '#a5743f'); }
  const now = performance.now();
  for (const q of ps) { if (!q.visible) continue; const e = (now - q.hitAt) / q.ms; let d = 0; if (e < 0.25) d = q.far * e * 4; else if (e < 1) d = q.far * (1 - (e - 0.25) / 0.75);
    c.save(); c.translate(q.x - l, q.y - t); c.rotate(q.dir + d); c.fillStyle = '#6f4e30'; c.fillRect(22, -35, 10, 95); c.fillStyle = ['#c9ced6', '#ffd23f', '#7ad7f0', '#ff4d5e'][q.tier || 0]; c.fillRect(20, 60, 14, 88); disc(25, 25, 14, q.c); disc(25, -25, 14, q.c); disc(0, 0, 35, q.c); c.restore(); }
}
addEventListener('message', (e) => { if (e.data && e.data.__mmc === 'mousex') 0; });
</script><script>${patched.text.replace(/<\/script/g, '<\\/script')}</script><script>
// the game's message handlers, as gamedata.js knows them
var y, Z, Ta = {}, N = { list: [] }, H2 = () => null, i1 = function () { this.spawn = this.setData = () => {}; }, fo = () => ({ startAnim() {} }), Bf = { showText() {} }, yt = { setKinds() {} }, Vu = () => {}, We = { add() {}, disableBySid() {}, removeAllItems() {} };
const M = { config: function (e){try{yt.setKinds(e.animals)}catch(x){}}, spawn: function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)},
  move: function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])},
  attack: function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)}, value: function G2(e,t,n){y&&(y[e]=t,n&&Vu())}, text: function T2(e,t,n,o){Bf.showText(e,t,50,.18,500,Math.abs(n),n>=0?"#fff":"#8ecc51")},
  objects: function C2(e){for(let t=0;t<e.length;)We.add(e[t],e[t+1],e[t+2],e[t+3],e[t+4],e[t+5],N.list[e[t+6]],!0,e[t+7]>=0?{sid:e[t+7]}:null),t+=8}, killObject: function l2(e){We.disableBySid(e)},
  death: function c2(){Z=!1,document.body.classList.toggle("inGame",Z),document.body.classList.remove("hud")} };
const run = (k, ...a) => { M[k].apply(undefined, a); };
let kills = 0, oid = 0; const by = (sid) => ps.find((q) => q.sid === sid);
const tick = () => run('move', ps.flatMap((q) => [q.sid, q.x, q.y, 0]), ps.flatMap((q) => [q.sid, -1, 4, q.tier || 0, null, 0, 0, 0, 0, 0]), []);
window.join = (n = 3) => { kills = 0; objs.clear(); run('config', { animals: [] }); document.body.classList.add('hud', 'inGame'); mainMenu.style.display = 'none'; ps = [];
  for (let i = 0; i < n; i++) { const q = { sid: 5 + i, x: 5000 + (i ? Math.cos(i * 2.4) * (170 + i * 14) : 0), y: 5000 + (i ? Math.sin(i * 2.4) * (170 + i * 14) : 0), dir: i ? i * 2.4 + Math.PI : 0, scale: 35, visible: true, isPlayer: true, alive: true, c: i ? '#d98b8b' : '#bf8f54', tier: i % 4, hitAt: -1e9, ms: 300, far: 0 };
    ps.push(q); run('spawn', ['p' + i, q.sid, 'p' + i, q.x, q.y, 0, 100, 100, 35, 0], !i); } me = ps[0]; tick(); };
window.swing = (sid, hit) => { const q = by(sid); q.hitAt = performance.now(); q.far = hit ? -Math.PI / 2 : -Math.PI; run('attack', sid, hit ? 1 : 0, 4); };
window.kill = (sid) => { const q = by(sid); run('text', q.x, q.y, 45, 1); run('value', 'kills', ++kills, 1); };
window.build = (x, y, id, owner = 5) => { objs.set(++oid, { x, y, s: 50, id }); run('objects', [oid, x, y, 0, 50, 0, id, owner]); return oid; };
window.smash = (i) => { objs.delete(i); run('killObject', i); };
window.die = () => { run('death'); document.body.classList.remove('inGame'); me = null; mainMenu.style.display = 'block'; };
window.busy = () => { let i = 0; tick(); return window.bt = setInterval(() => { i++; tick(); for (const q of ps) if ((i + q.sid) % 3 === 0) swing(q.sid, i % 2); if (i % 4 === 0) kill(6 + i % (ps.length - 1)); const o = build(5000 + (i * 97 % 900) - 450, 5000 + (i * 61 % 700) - 350, 3 + i % 4, 6); setTimeout(smash, 400, o); }, 111); };
requestAnimFrame(frame);
</script></body>`;
const file = path.join(data, 'index.html'); fs.writeFileSync(file, page);
Object.assign(process.env, { MMC_USER_DATA: data, MMC_URL: 'file://' + file });
const { app, BrowserWindow, ipcMain } = require('electron');
require('../../src/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const errors = []; const ok = (v, t, x) => { console.log((v ? 'ok   ' : 'FAIL ') + t + (x !== undefined ? ' [' + JSON.stringify(x) + ']' : '')); if (!v) bad++; };
const FOUR = ['fxKill', 'fxSwing', 'fxBreak', 'fxPlace'];
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 150 && !(w = BrowserWindow.getAllWindows().find((x) => /index\.html$/.test(x.webContents.getURL()))); i++) await sleep(100);
  w.setContentSize(1280, 800); w.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); }); w.webContents.on('render-process-gone', (_e, d) => errors.push('page gone ' + d.reason));
  await sleep(2000);
  const js = (code) => w.webContents.executeJavaScript(code, true), set = (k, v) => ipcMain.emit('mmc:set', { sender: w.webContents }, k, v);
  const shot = async (name) => { if (out) fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const count = () => js(`window[Symbol.for('mmc.effects')].count()`), sum = async () => (await count()).reduce((a, b) => a + b, 0);
  ok(patched.applied.effects && patched.applied.clean, 'the game\'s frame takes the hook'); await js('join()'); await sleep(1300);
  if (SOAK) {
    const measure = async (on) => {
      for (const k of FOUR) set(k, on); await sleep(1500); await js('join(20)'); await sleep(1300); await js('busy()'); await sleep(2000);
      const mem = async () => { await w.webContents.debugger.sendCommand('HeapProfiler.collectGarbage').catch(() => {}); return js('performance.memory.usedJSHeapSize / 1e6'); };
      const fps = []; const m0 = await mem(), a = Date.now(); let n = await js('drawn'), t = Date.now();
      const ms = []; while (Date.now() - a < SOAK * 1000) { await sleep(2000); const x = await js('[drawn, window.fxMs || 0]'), now = Date.now(); fps.push((x[0] - n) * 1000 / (now - t)); n = x[0]; t = now; void ms; }
      const half = fps.length >> 1, avg = (l) => l.reduce((p, q) => p + q, 0) / l.length; await js('clearInterval(bt)'); await sleep(1500); const m1 = await mem();
      console.log(`     ${on ? 'on ' : 'off'}: FPS ${avg(fps).toFixed(0)} (first half ${avg(fps.slice(0, half)).toFixed(0)}, second ${avg(fps.slice(half)).toFixed(0)}, lowest 2 s ${Math.min(...fps).toFixed(0)}), memory ${m0.toFixed(1)} -> ${m1.toFixed(1)} MB`); return { fps: avg(fps), late: avg(fps.slice(half)), early: avg(fps.slice(0, half)), grew: m1 - m0 };
    };
    // what the effects' own code costs in each frame
    await js(`{ const f = window.__mmcEffects; window.fxT = 0; window.fxN = 0; window.fxMax = 0; window.__mmcEffects = (...a) => { const t = performance.now(); f(...a); const d = performance.now() - t; fxT += d; fxN++; if (d > fxMax) fxMax = d; }; } 1`);
    const off = await measure(false); await js('fxT = fxN = fxMax = lines = 0'); const on = await measure(true); const cost = await js('({ avgMs: fxT / fxN, maxMs: fxMax, linesPerFrame: lines / fxN })'); console.log('     effects code per frame: ' + JSON.stringify(cost));
    ok(cost.avgMs < 0.6, 'under 0.6 ms a frame in a fight of 20 (software drawing)'); ok(on.late > on.early * 0.93, 'FPS doesn\'t sink over time'); ok(on.grew < off.grew + 1, 'memory doesn\'t grow'); ok(!errors.length, 'no errors', errors.slice(0, 5));
  } else {
    await js(`swing(5, 0); kill(6); smash(build(5080, 5060, 3)); 1`); await sleep(100); ok(await sum() === 0, 'an older config: all four are off, nothing drawn'); ok(await js('lines') === 0, 'no extra drawing at all');
    for (const k of FOUR) set(k, true); await sleep(300);
    for (const s of ['burst', 'shockwave', 'lightning', 'confetti', 'stars']) { set('fxKillStyle', s); await sleep(80); await js('kill(6)'); await sleep(130); ok((await count())[0] > 5, 'kill: ' + s); await shot('kill-' + s); await sleep(1300); } ok(await sum() === 0, 'all gone after');
    await js('swing(5, 0)'); await sleep(55); await shot('swing-miss-mid'); await sleep(40); ok((await count())[3] === 1, 'swing trail'); await shot('swing-miss'); await sleep(500);
    await js('swing(5, 1)'); await sleep(70); await shot('swing-hit'); await sleep(500); set('fxSwingMode', 'tier'); await sleep(80); await js('ps.forEach((q) => swing(q.sid, 0))'); await sleep(70); await shot('swing-material'); await sleep(500);
    for (const [i, name] of [[3, 'wood'], [6, 'spikes']]) { await js(`window.o = build(5150, 5090, ${i})`); await sleep(500); await js('smash(o)'); await sleep(120); ok((await count())[0] === 9, 'break: ' + name); await shot('break-' + name); await sleep(900); }
    for (const s of ['ring', 'dust', 'sparks']) { set('fxPlaceStyle', s); await sleep(80); await js(`window.o = build(5150, 5090, 3)`); await sleep(110); ok(await sum() > 0, 'place: ' + s); await shot('place-' + s); await sleep(500); await js('smash(o)'); await sleep(900); }
    // ---- in game: die, respawn, another server, sizes, focus, quick switching ----
    await js('kill(6); swing(5, 0); die()'); await sleep(200); await js('join()'); await sleep(100); ok(await sum() === 0, 'died and joined again: a clean start'); await sleep(1200); await js('kill(6)'); await sleep(60); ok(await sum() > 5, 'effects work in the new life');
    for (const [a, b] of [[800, 600], [1500, 700], [1280, 800]]) { w.setContentSize(a, b); await js('kill(6); swing(5, 1)'); await sleep(250); } ok(await sum() > 0, 'resizing in the middle of it');
    w.minimize(); await js('kill(6)'); await sleep(1500); w.restore(); w.showInactive(); await sleep(600); await js('kill(6)'); await sleep(80); ok(await sum() > 5, 'minimized and back');
    for (let i = 0; i < 120; i++) { set(FOUR[i % 4], i % 3 !== 0); if (i % 5 === 0) await js('kill(6); swing(5, 0); smash(build(5150, 5090, 3)); 1'); await sleep(4); } for (const k of FOUR) set(k, false); await sleep(300); ok(await sum() === 0 && await js(`window[Symbol.for('mmc.fxTap')] === null`), '120 quick switches, then off: nothing left');
    // ---- the cards: every control ----
    w.webContents.send('mmc:toggle-settings'); await sleep(700); await js(`window.postMessage({ __mmc: 'fx-test', what: 'kill' }, '*')`); await sleep(60); ok(await js(`!!document.getElementById('mmcEffectsPreview')`), 'Preview plays over the menu'); await shot('preview'); await sleep(1500); ok(await js(`!document.getElementById('mmcEffectsPreview')`), 'and removes itself');
    // (the menu's shadow root is closed: found through the debugger, clicked with real clicks)
    const dbg = w.webContents.debugger, send = (m, a) => dbg.sendCommand(m, a); if (!dbg.isAttached()) dbg.attach('1.3');
    const find = async (cls, text) => { const { root } = await send('DOM.getDocument', { depth: -1, pierce: true }), hits = []; const words = (n) => n.nodeType === 3 ? n.nodeValue : (n.children || []).map(words).join(' ');
      const go = (n) => { const a = n.attributes || [], c = a[a.indexOf('class') + 1] || ''; if (a.includes('class') && c.split(' ').includes(cls) && words(n).includes(text)) hits.push(n); for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) go(k); }; go(root); return hits; };
    const click = async (n) => { await send('DOM.scrollIntoViewIfNeeded', { nodeId: n.nodeId }); await sleep(80); const { model: { content: q } } = await send('DOM.getBoxModel', { nodeId: n.nodeId }), x = Math.round((q[0] + q[4]) / 2), y = Math.round((q[1] + q[5]) / 2); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(250); };
    const saved = () => JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8'));
    const inside = (n, cls) => { const l = []; const go = (k) => { const a = k.attributes || [], c = a[a.indexOf('class') + 1] || ''; if (a.includes('class') && c.split(' ').includes(cls)) l.push(k); for (const z of k.children || []) go(z); }; go(n); return l; };
    for (const [name, key, extra] of [['Kill Effects', 'fxKill', 'fxKillAnimals'], ['Swing Trails', 'fxSwing', null], ['Break Effects', 'fxBreak', 'fxBreakAuto'], ['Place Effects', 'fxPlace', null]]) {
      const card = (await find('card', name))[0]; if (!card) { ok(false, name + ': card found'); continue; }
      await click(inside(card, 'opt')[0]);
      const view = async (cls) => { const h = (await find('ohead', name))[0]; return cls === 'bar' || cls === 'back' ? inside(h, cls)[0] : null; };
      await click(await view('bar')); ok(saved()[key] === true, name + ': the switch turns it on'); await shot('card-' + key);
      const mine = (await find('row', '')).filter((r) => !r.gone), was = extra && saved()[extra];
      if (extra) { const label = extra === 'fxKillAnimals' ? 'Animals Too' : 'Building Colours', r = mine.find((n) => JSON.stringify(n).includes(label)); await click(inside(r, 'tog')[0]); ok(saved()[extra] === !was, name + ': ' + label + ' works'); }
      await click((await find('btn', 'Play')).at(-1)); ok(await js(`!!document.getElementById('mmcEffectsPreview')`), name + ': Preview button'); if (key !== 'fxKill') await shot('playing-' + key); await sleep(1300);
      await click(await view('back'));
    }
    ok(!errors.length, 'no errors in the page', errors.slice(0, 5));
    const cfg = JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')); ok(cfg.hurtColor === '#00ff00' && cfg.hpMode === 'percent' && cfg.fxPlaceStyle === 'sparks', 'older settings kept, new ones saved');
  }
  console.log(bad ? bad + ' FAILED' : 'all passed'); app.exit(bad ? 1 : 0);
}).catch((e) => { console.log('FAIL ' + e.stack); app.exit(1); });
