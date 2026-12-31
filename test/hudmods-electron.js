// Real-page check of the 1.0.26 HUD modules (Chromium, no game):
//   npx electron test/hudmods-electron.js [out-dir]
// Loads hud.js + gamedata.js + hudmods.js in a stand-in page, feeds game-
// shaped messages, and checks: no console errors, the canvas state is left
// clean (every save has its restore), cards register with Edit HUD Layout,
// pointer-events none everywhere, the map opens on its key. Screenshots go
// to out-dir when given.
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.disableHardwareAcceleration();
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));

const HTML = `<!doctype html><html><head><style>
body{margin:0;background:#b6db66;overflow:hidden;font-family:sans-serif}
#mapDisplay{position:absolute;left:20px;bottom:20px;width:150px;height:150px;background-color:rgba(0,0,0,.25);border-radius:4px}
.wall{position:absolute;border-radius:50%;background:#8a6b45}
</style></head><body class="hud"><canvas id="mapDisplay" width="300" height="300"></canvas></body></html>`;

const CFG = {
  hudLayout: {}, hudSnap: true, hpMode: 'none', reloadDots: true, damageNumbers: false,
  weaponXp: true, wxpMode: 'both', wxpColor: '#8bc34a', buildCounts: true, bcFormat: 'max', bcHide: 'blockers,teleporters,spawn',
  ownRings: true, ownStyle: 'ring', ownFilter: 'all', ownSelfColor: '#8bc34a', ownTribeColor: '#5a9fd4', ownEnemyColor: '#eb4d3d', ownOpacity: 70,
  hitboxes: true, hbSelf: true, hbTribe: true, hbEnemy: true, hbBuild: true, hbRes: true, hbAi: true,
  turretHatBar: true, turretDots: true, turretColor: '#f0932b',
  hurtFlash: true, hurtStyle: 'edges', hurtColor: '#ff0000', hurtStrength: 60, hurtSize: 25, hurtDuration: 2, hurtScale: true, hurtMin: 0, hurtLow: false, hurtLowPct: 30,
  mapDetail: true, mapBosses: true, mapGold: true, mapTrees: true, mapRocks: true, mapBushes: true, mapCacti: true, mapExpand: true, mapKey: 'KeyM', mapKeyMode: 'toggle', mapSize: 60, mapBuild: true, mapBuildHide: '',
};

const FEED = `
const run = (fn, args) => { try { fn.apply(undefined, args); } catch (e) {} };
const H = {
  config: function setKinds(e){try{yt.setKinds(e.animals)}catch(x){}},
  spawn: function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)},
  move: function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])},
  animals: function O2(e,t){for(var i=0;i<e.length;i+=8)p=il(e[i]),p&&(p.x2=e[i+2],p.health=e[i+5],p.isBoss=!!yt.kind(p.index).boss)},
  value: function G2(e,t,n){y&&(y[e]=t,n&&Vu())},
  attack: function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)},
  objects: function C2(e){for(let t=0;t<e.length;)We.add(e[t],e[t+1],e[t+2],e[t+3],e[t+4],e[t+5],N.list[e[t+6]],!0,e[t+7]>=0?{sid:e[t+7]}:null),t+=8},
  itemCount: function N2(e,t){y&&(y.itemCounts[e]=t)},
  turret: function I2(e,t){p=$u(e),p&&(p.dir=t,p.xWiggle+=E.gatherWiggle*Math.cos(t+Math.PI))},
  projectile: function P2(e,t,n,o,i,s,a,c){yl&&(Mf.addProjectile(e,t,n,o,i,s,null,null,a).sid=c)},
  team: function Ig(e,t){y&&(y.team=e,y.isOwner=t)},
  alliance: function Pg(e){pn=e,ft.style.display=="block"&&wi()},
};
run(H.config, [{ animals: [{ id: 0, name: 'Cow', scale: 72 }, { id: 1, name: 'MOOSTAFA', boss: true, scale: 90 }] }]);
run(H.spawn, [[1, 5, 'me', 7000, 3000, 0, 100, 100, 35, 0], true]);
run(H.spawn, [[2, 7, 'mate', 7180, 3000, 0, 100, 100, 35, 0], false]);
run(H.spawn, [[3, 9, 'enemy', 6780, 2900, 0, 100, 100, 35, 0], false]);
run(H.team, ['ABC', 1]); run(H.alliance, [[5, 'me', 7, 'mate']]);
run(H.value, ['weapons', [1, 9]]);
const upd = () => run(H.move, [[5, 7000, 3000, 0, 7, 7180, 3000, 0, 9, 6780, 2900, 0], [5, -1, 1, 1, 'ABC', 1, 53, 0, 0, 0, 7, -1, 0, 0, 'ABC', 0, 0, 0, 0, 0, 9, -1, 5, 0, null, 0, 0, 0, 0, 0], []]);
upd();
// my walls, spikes, mills, a turret; a tribe wall; an enemy turret; trees, stone, gold
const objs = [100, 7100, 2850, 0, 50, 0, 4, 5, 101, 6900, 2850, 0, 49, 0, 6, 5, 102, 7250, 3150, 0, 47, 0, 11, 5, 103, 6880, 3160, 0, 43, 0, 17, 5,
  104, 7300, 2900, 0, 50, 0, 3, 7, 105, 6650, 3050, 0, 43, 0, 17, 9, 106, 6750, 3250, 0, 150, 0, -1, -1, 107, 7400, 3200, 0, 90, 2, -1, -1,
  108, 6600, 2750, 0, 80, 3, -1, -1, 109, 3000, 9000, 0, 80, 3, -1, -1, 110, 11000, 12800, 0, 80, 3, -1, -1,
  111, 2000, 2000, 0, 50, 0, 4, 5, 112, 2100, 2050, 0, 47, 0, 11, 5, 113, 12500, 6000, 0, 45, 0, 16, 5];
run(H.objects, [objs]);
for (const [g, n] of [[1, 12], [2, 3], [3, 2], [7, 1], [4, 0]]) run(H.itemCount, [g, n]);
run(H.animals, [[50, 1, 6950, 3250, 0, 300, 0, 0, 51, 1, 10500, 7000, 0, 3000, 0, 0], []]);
run(H.attack, [5, 1, 1]); run(H.value, ['wood', 100]); run(H.attack, [5, 1, 1]); run(H.value, ['wood', 1400]);
run(H.turret, [105, 1]);
run(H.projectile, [7040, 3000, 0, 700, 1.5, 1, 1, 9]);
setInterval(upd, 111);
'fed';`;

app.whenReady().then(async () => {
  let fails = 0;
  const check = (name, ok, got) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  (got ' + JSON.stringify(got) + ')')); };
  const win = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: true } });
  const errors = [];
  win.webContents.on('console-message', (e) => { const lv = e.level != null ? e.level : e; const msg = e.message || ''; if (lv === 'error' || lv === 3) errors.push(msg); });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));
  const js = (c) => win.webContents.executeJavaScript(c);
  await js(`window.addEventListener('error', (e) => console.error('page error: ' + e.message)); 1`);
  // the client's frame loop: run every frame hook on each animation frame
  await js(`window[Symbol.for('mmc.frameHooks')] = new Set(); (function loop(){ for (const h of window[Symbol.for('mmc.frameHooks')]) h(); requestAnimationFrame(loop); })(); 1`);
  // count save / restore on every 2D canvas
  await js(`(() => { const P = CanvasRenderingContext2D.prototype; window.__sr = { s: 0, r: 0 }; const s = P.save, r = P.restore; P.save = function () { __sr.s++; return s.call(this); }; P.restore = function () { __sr.r++; return r.call(this); }; })(); 1`);
  for (const f of ['hud', 'gamedata', 'hudmods']) await js(`(${require('../src/' + f + '.js').toString()})(${JSON.stringify(CFG)}); 1`);
  check('fed game-shaped messages', (await js(FEED)) === 'fed');
  await new Promise((r) => setTimeout(r, 600));
  const st = await js(`(() => { const G = window[Symbol.for('mmc.gameData')]; return { objects: G.objects.size, tribe: [...G.tribe], xp: G.wxp.xp[1], bosses: [...G.bosses.keys()], counts: G.itemCounts }; })()`);
  check('state read', st.objects === 14 && st.tribe.includes(7) && st.bosses.includes('MOOSTAFA'), st);
  check('weapon XP: anchored to gold, plus what was gathered', st.xp >= 3000, st.xp);
  const pe = await js(`['mmHudWorld','mmc-minimap','mmc-wxp','mmc-builds'].map((id) => { const e = document.getElementById(id); return e ? getComputedStyle(e).pointerEvents : 'missing'; })`);
  check('every layer and card is pointer-events:none', pe.every((v) => v === 'none'), pe);
  const card = await js(`[getComputedStyle(document.getElementById('mmc-wxp')).display, document.getElementById('mmc-wxp').textContent, document.getElementById('mmc-builds').textContent]`);
  check('Weapon XP card shown with hand axe', card[0] !== 'none' && /Hand Axe/.test(card[1]) && /Gold/.test(card[1]), card);
  check('Building Slots: walls 12 / 30, 3 groups hidden', /Walls12 \/ 30/.test(card[2]) && !/Blockers/.test(card[2]), card[2]);
  if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, '1-world-minimap.png'), (await win.webContents.capturePage()).toPNG()); }
  // expanded map (toggle mode) by its key
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', key: 'm' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyM', key: 'm' })); 1`);
  await new Promise((r) => setTimeout(r, 300));
  check('expanded map open on M (toggle)', (await js(`getComputedStyle(document.getElementById('mmc-bigmap')).display`)) === 'block');
  check('expanded map is pointer-events:none', (await js(`getComputedStyle(document.getElementById('mmc-bigmap')).pointerEvents`)) === 'none');
  if (out) fs.writeFileSync(path.join(out, '2-expanded-map.png'), (await win.webContents.capturePage()).toPNG());
  // 1.0.58: real building pictures (the game's sprite function, stood in for
  // here), zoom around you, tribe / enemy buildings, legend, grid labels, minimap buildings
  await js(`(() => {
    const COL = ['#a0784a','#a0784a','#a0784a','#c9a26b','#9aa0a6','#6b5a4a','#eb4d3d','#eb4d3d','#eb4d3d','#eb4d3d','#f0932b','#f0932b','#f0932b','#9aa0a6','#6cc24a','#8d6e63','#5a9fd4','#b0bec5'];
    const list = COL.map((c, id) => ({ id, name: 'item' + id, scale: 50 }));
    const cache = {};
    window.__mmcTexFns = () => ({ list, item: (it, icon) => { if (cache[it.id]) return cache[it.id]; const c = document.createElement('canvas'); c.width = c.height = 135; const g = c.getContext('2d');
      g.translate(67.5, 67.5); g.fillStyle = COL[it.id]; g.strokeStyle = '#3d3f42'; g.lineWidth = 6; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 30 : 55, a = i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); return (cache[it.id] = c); } });
  })(); 1`);
  for (const [k, v] of [['mapZoom', '4'], ['mapBuildTribe', true], ['mapBuildEnemy', true], ['mapLegend', true], ['mapGridLabels', true], ['mapViewBox', true], ['miniBuild', true]])
    await js(`window.postMessage({ __mmc: 'cfg', key: '${k}', value: ${JSON.stringify(v)} }, '*'); 1`);
  await new Promise((r) => setTimeout(r, 400));
  const bigPx = await js(`(() => { const c = document.getElementById('mmc-bigmap'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let red = 0, blue = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 200 && d[i+1] < 100 && d[i+2] < 90) red++; if (d[i] < 120 && d[i+1] > 140 && d[i+2] > 190) blue++; } return { red, blue }; })()`);
  check('zoomed map: building pictures drawn (spikes red) with tribe / enemy rings', bigPx.red > 50 && bigPx.blue > 5, bigPx);
  if (out) fs.writeFileSync(path.join(out, '2b-expanded-map-zoom4.png'), (await win.webContents.capturePage()).toPNG());
  await js(`window.postMessage({ __mmc: 'cfg', key: 'mapZoom', value: '1' }, '*'); 1`);
  await new Promise((r) => setTimeout(r, 300));
  if (out) fs.writeFileSync(path.join(out, '2c-expanded-map-whole.png'), (await win.webContents.capturePage()).toPNG());
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', key: 'm' })); 1`);
  // Edit HUD Layout: both cards are modules
  await js(`window.postMessage({ __mmc: 'hud-edit', on: true }, '*'); 1`);
  await new Promise((r) => setTimeout(r, 300));
  const frames = await js(`document.body.innerText`);
  check('Edit HUD Layout lists Weapon XP and Building Slots', /Weapon XP/.test(frames) && /Building Slots/.test(frames), frames.slice(0, 200));
  if (out) fs.writeFileSync(path.join(out, '3-edit-hud.png'), (await win.webContents.capturePage()).toPNG());
  await js(`window.postMessage({ __mmc: 'hud-edit', on: false }, '*'); 1`);
  // Hurt Flash: your health drops by 40
  await js(`{ const hp = function ck(e,t){p=fo(e),p&&(p.health=t)}; run(hp, [5, 100]); run(hp, [5, 60]); } 1`);
  await new Promise((r) => setTimeout(r, 150));
  const hurt = await js(`(() => { const e = document.getElementById('mmc-hurt'); return e ? [getComputedStyle(e).display, +getComputedStyle(e).opacity, getComputedStyle(e).pointerEvents] : null; })()`);
  check('Hurt Flash: a 40 damage hit flashes the edges (pointer-events none)', hurt && hurt[0] === 'block' && hurt[1] > 0.3 && hurt[2] === 'none', hurt);
  if (out) fs.writeFileSync(path.join(out, '5-hurt-flash.png'), (await win.webContents.capturePage()).toPNG());
  await js(`window.postMessage({ __mmc: 'cfg', key: 'hurtFlash', value: false }, '*'); 1`);
  // in the game's own canvas: a stand-in game frame calls __mmcWorldDraw with
  // the game's camera and its own objects (as the 'world' patch does)
  await js(`(() => {
    const c = document.createElement('canvas'); c.id = 'gameCanvas'; c.width = 1280; c.height = 720;
    c.style.cssText = 'position:fixed;inset:0;z-index:1'; document.body.appendChild(c);
    const M = c.getContext('2d');
    const me = { sid: 5, x: 7000, y: 3000, scale: 35, visible: true, health: 100, team: 'ABC', skinIndex: 53 };
    const en = { sid: 9, x: 6780, y: 2900, scale: 35, visible: true, health: 100, team: null, skinIndex: 0 };
    window.__sceneMe = me;
    const o = (sid, x, y, scale, id, colDiv, owner, type) => ({ sid, active: true, x, y, xWiggle: 0, yWiggle: 0, scale, id, isItem: id != null, colDiv: colDiv || 1, type, owner: owner != null ? { sid: owner } : null });
    const layers = { '-1': [o(200, 7060, 3090, 50, 15, 0.2, 5), o(201, 6900, 3100, 45, 16, 0.7, 5)], 0: [o(100, 7100, 2850, 50, 4, 1, 5), o(101, 6900, 2850, 49, 6, 1, 5), o(106, 6750, 3250, 150, undefined, 1, null, 0), o(107, 7400, 3200, 90, undefined, 1, null, 2)], 1: [o(103, 6880, 3160, 43, 17, 1, 5)] };
    const draw = () => {
      const cx = me.x - 640, cy = me.y - 360;
      M.setTransform(1, 0, 0, 1, 0, 0); M.fillStyle = '#b6db66'; M.fillRect(0, 0, 1280, 720);
      M.fillStyle = '#8a6b45'; for (const k in layers) for (const b of layers[k]) { M.beginPath(); M.arc(b.x - cx, b.y - cy, b.scale * 0.9, 0, 7); M.fill(); }
      M.fillStyle = '#ffd5a0'; for (const p of [me, en]) { M.beginPath(); M.arc(p.x - cx, p.y - cy, 35, 0, 7); M.fill(); }
      M.fillStyle = '#3d3f42'; M.fillRect(me.x - cx - 54.5, me.y - cy + 35 + 34, 109, 17);
      window.__mmcWorldDraw && window.__mmcWorldDraw(M, cx, cy, [me, en], [], layers);
      requestAnimationFrame(draw);
    };
    draw();
  })(); 1`);
  await new Promise((r) => setTimeout(r, 400));
  const inCanvas = await js(`(() => { const c = document.getElementById('mmHudWorld'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()`);
  check('in-canvas: the overlay layer is empty while the game draws them', inCanvas === 0, inCanvas);
  const gpx = await js(`(() => { const d = document.getElementById('gameCanvas').getContext('2d').getImageData(640 + 60 + 45 - 1, 360 + 90 - 2, 3, 4).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 100 && d[i + 1] < 180) n++; return n; })()`);
  check('in-canvas: the trap\'s trigger circle (radius 45) is drawn in the game canvas', gpx > 0, gpx);
  if (out) fs.writeFileSync(path.join(out, '4-in-canvas.png'), (await win.webContents.capturePage()).toPNG());
  // 1.0.59: ownership Ring + Dot, Placement Check with held spikes (aim up):
  // free spot = green circle of the spikes' size 49 at 35 + 49 - 5 = 79 in front
  await js(`for (const [k, v] of [['ownStyle', 'both'], ['ownDotSize', 9], ['hbHeld', true], ['hbPlace', true]]) window.postMessage({ __mmc: 'cfg', key: k, value: v }, '*');
    Object.assign(window.__sceneMe, { buildIndex: 6, dir: -Math.PI / 2, x2: 7000, y2: 3000 }); 1`);
  await new Promise((r) => setTimeout(r, 300));
  const px = (x, y) => js(`(() => { const d = document.getElementById('gameCanvas').getContext('2d').getImageData(${x} - 2, ${y} - 2, 5, 5).data; let g = 0, r = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 1] > 150 && d[i] < 140 && d[i + 2] < 140) g++; if (d[i] > 200 && d[i + 1] < 110) r++; } return { g, r }; })()`);
  let c = await px(640, 360 - 79 - 49);
  check('Placement Check: free spot in front = green circle (spikes size 49, 79 ahead)', c.g > 0 && c.r === 0, c);
  if (out) fs.writeFileSync(path.join(out, '6-place-ok-own-dots.png'), (await win.webContents.capturePage()).toPNG());
  // up against my stone wall (7100, 2850): the spot is 60 from it (< 49 + 50) = red
  await js(`Object.assign(window.__sceneMe, { x: 7100, y: 3010, x2: 7100, y2: 3010 }); 1`);
  await new Promise((r) => setTimeout(r, 300));
  c = await px(640, 360 - 79 - 49);
  check('Placement Check: blocked by the wall = red circle', c.r > 0 && c.g === 0, c);
  if (out) fs.writeFileSync(path.join(out, '7-place-blocked.png'), (await win.webContents.capturePage()).toPNG());
  await js(`Object.assign(window.__sceneMe, { x: 7000, y: 3000, x2: 7000, y2: 3000, buildIndex: -1 }); 1`);
  await js(`document.getElementById('gameCanvas').remove(); 1`);
  // everything off: nothing drawn
  for (const k of ['ownRings', 'hitboxes', 'turretHatBar', 'turretDots', 'mapDetail', 'weaponXp', 'buildCounts']) await js(`window.postMessage({ __mmc: 'cfg', key: '${k}', value: false }, '*'); 1`);
  await new Promise((r) => setTimeout(r, 300));
  const blank = await js(`(() => { const c = document.getElementById('mmHudWorld'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()`);
  check('all off: the world layer is empty', blank === 0, blank);
  check('all off: minimap biomes class removed', (await js(`document.documentElement.classList.contains('mmc-mmdetail')`)) === false);
  const sr = await js(`window.__sr`);
  check('canvas save / restore balanced', sr.s === sr.r && sr.s > 0, sr);
  check('no console errors', errors.length === 0, errors.slice(0, 5));
  console.log(fails ? fails + ' FAILED' : 'all passed');
  app.exit(fails ? 1 : 0);
});
