// Lighting in the whole client, with a stand-in game that draws with WebGL:
//   xvfb-run -a npx electron --no-sandbox test/lighting/app-test.js [out-dir]
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'light-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')) || path.join(data, 'shots');
fs.mkdirSync(out, { recursive: true });
process.env.MMC_USER_DATA = data;
// settings of an older version: none of the new keys in it
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 5, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsCap: 60, bgCap: 0, hiddenCap: 0, riverReflections: true, vignette: 0, hpMode: 'numbers', aimLine: true, wxpColor: '#123456' }));
const extra = require('../replay/handlers') + "\nrun('spawn', ['a', 5, '21xd', 7000, 6300, 0, 100, 100, 35, 2], true); run('spawn', ['b', 7, 'bob', 7330, 6180, 0, 100, 100, 35, 5], false);run('move',[5,7000,6300,0],[5,-1,4,3,'MOO',0,0,0,0,0],[]);";
const page = path.join(data, 'index.html');
fs.writeFileSync(page, require('./game').html({ extra }));
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.on('window-all-closed', () => {});
require('../../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 80) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const game = () => BrowserWindow.getAllWindows().find((w) => /light-app-.*index\.html/.test(w.webContents.getURL()));
const js = (c) => game().webContents.executeJavaScript(c, true);
const set = async (o, wait = 900) => { for (const k in o) ipcMain.emit('mmc:set', { sender: game().webContents }, k, o[k]); if (wait) await sleep(wait); };
const shot = async (name) => { await sleep(200); fs.writeFileSync(path.join(out, name + '.png'), (await game().webContents.capturePage()).toPNG()); };
const press = async (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) { game().webContents.sendInputEvent({ type, keyCode, modifiers }); await sleep(40); } await sleep(250); };
const click = async (x, y) => { const w = game().webContents; w.sendInputEvent({ type: 'mouseMove', x, y }); await sleep(30); w.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 }); await sleep(30); w.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }); await sleep(220); };
const L = "window[Symbol.for('mmc.lighting')]";
const near = (a, b, d = 3) => a.every((v, i) => Math.abs(v - b[i]) <= d);
const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const errors = [];
setTimeout(() => { console.log('FAIL time limit'); app.exit(1); }, 170000);

async function main() {
  await until(() => game() && !game().webContents.isLoading(), 15000);
  game().webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') errors.push(e.message); });
  game().setContentSize(1280, 720); await sleep(1200);
  ok(await js('frames > 5'), 'the stand-in game runs');
  await js('checkGl = true; 0');
  // grass between the trees, far from every player and near none
  const all = '[[0.03,0.5],[0.97,0.6],[0.5,0.03]]', open = () => js('avg(0.3,0.02,0.4,0.1)'), whole = () => js('avg(0,0,1,1)');
  const base = await open(), base0 = await whole();
  ok(!await js(L + '.busy') && await js(L + '.stats.frames') === 0, 'old settings: everything starts off, nothing is drawn');
  await shot('00-off');

  // ---- day and night ----
  await set({ lightTime: 'day', lightOn: true }); const day = await open(); await shot('01-day');
  await set({ lightTime: 'night' }); const night = await open(); const nightName = await js('pick([[0.5,0.436]])'); await shot('02-night');
  await set({ lightTime: 'sunset' }); const sunL = await js('avg(0,0,0.08,1)'), sunR = await js('avg(0.92,0,0.08,1)'); await shot('03-sunset');
  await set({ lightTime: 'sunrise' }); const upL = await js('avg(0,0,0.08,1)'); await shot('04-sunrise');
  ok(lum(day) > lum(base) + 15, `day is brighter than the game (${lum(base).toFixed(0)} -> ${lum(day).toFixed(0)})`);
  ok(lum(night) < lum(base) * 0.72, `night is darker (${lum(night).toFixed(0)})`);
  ok(near(nightName[0], [255, 255, 255], 1), 'names stay white at night: ' + nightName[0]);
  ok(sunR[0] - sunR[2] > sunL[0] - sunL[2] + 15, `sunset light comes from the right (${sunL.map(Math.round)} / ${sunR.map(Math.round)})`);
  ok(upL[0] - upL[2] > sunL[0] - sunL[2] + 10, 'sunrise light from the left');
  await set({ lightTime: 'night', lightDark: 100 }); const darker = await open(); await set({ lightDark: 10 }); const lighter = await open(); await set({ lightDark: 60 });
  ok(lum(darker) < lum(night) - 8 && lum(lighter) > lum(night) + 15, 'Darker Nights slider works live');
  await set({ lightTime: 'day', lightDay: 0 }); ok(near(await open(), base, 2), 'Brighter Days at 0% is the game\'s own look: ' + (await open()).map(Math.round) + ' / ' + base.map(Math.round)); await set({ lightDay: 60 });
  await set({ lightTime: 'cycle', lightCycle: 2 }); ok(await js(L + '.busy'), 'Day And Night runs');

  // ---- glow ----
  await set({ lightTime: 'night', glowOn: true }, 2200); const spots = '[[0.545,0.5],[0.7219,0.389],[0.352,0.6574],[0.1614,0.202]]';
  const lit = await js(`pick(${spots})`); await shot('05-night-glow');
  await set({ glowOn: false }); const unlit = await js(`pick(${spots})`);
  ok([0, 1, 2].every((i) => lum(lit[i]) > lum(unlit[i]) + 12), 'glow lights the ground at you, a tribe mate and an enemy');
  ok(near(lit[3], unlit[3], 2), 'an invisible player does not glow: ' + lit[3] + ' / ' + unlit[3]);
  await set({ glowOn: true, glowEnemy: false }); const some = await js(`pick(${spots})`);
  ok(near(some[1], unlit[1], 4) && lum(some[2]) > lum(unlit[2]) + 12, 'Enemies off: only you and your tribe glow');
  await set({ glowEnemy: true, lightOn: false }); await shot('06-glow-by-day'); const dayGlow = await js(`pick(${spots})`);
  await set({ glowNight: true }, 2500); ok((await js(L + '.stats.lights')) === 0, 'Only At Night: no glow without the night'); await set({ glowNight: false, glowOn: false });
  ok(lum(dayGlow[0]) > 0 && near(await open(), base, 1), 'all off again: exactly the game\'s picture');
  ok(await until(() => js('!' + L + '.busy'), 4000), 'and nothing runs any more');

  // ---- weather ----
  for (const [i, w] of ['rain', 'storm', 'snow', 'fog', 'sand'].entries()) {
    await set({ weatherType: w, weatherOn: true }, 2200); await shot(`1${i}-${w}`);
    const st = await js(`({ ...${L}.stats, w: ${L}.weather, moving: window.__mmcMoving })`), a = await open();
    ok(st.w === w && st.moving && (w === 'fog' || st.parts > 100) && !near(a, base, 2), `${w}: ${st.parts} particles, ground ${a.map(Math.round)}`);
  }
  await set({ weatherAmount: 100, weatherType: 'storm' }, 2500); ok(await js(L + '.stats.parts') <= 700, 'most particles at once: ' + await js(L + '.stats.parts'));
  await js('var top0 = 0; (function f() { top0 = Math.max(top0, ' + L + '.flash); requestAnimationFrame(f); })()');
  ok(await until(() => js('top0 > 0.1'), 12000), 'lightning flashes, softly: ' + (await js('top0')).toFixed(2));
  await set({ weatherAmount: 50, lightOn: true, lightTime: 'night', glowOn: true }, 1500); await shot('15-storm-night-glow');
  await js('me.y = 1500; 0'); await set({ weatherType: 'snow' }, 1500); await shot('16-snow-night'); 
  const refl = await js('(() => { const c = document.getElementById("mmReflect"); if (!c || !c.width) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / (d.length / 4); })()');
  ok(refl >= 0 && refl < 6, 'River Reflections do not take the snow at night for water: ' + refl.toFixed(2));
  await js('me.y = 7200; 0'); await set({ weatherOn: false }, 1500); await shot('17-river-night');
  const river = await js('(() => { const c = document.getElementById("mmReflect"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / (d.length / 4); })()');
  ok(river > 15, 'and still find the river at night: ' + river.toFixed(1));
  await js('me.y = 13200; 0'); await set({ weatherOn: true, weatherType: 'sand', lightTime: 'day' }, 1500); await shot('18-desert-sand'); await js('me.y = 6300; 0');

  // ---- F1, resize, death, a lost graphics card ----
  await set({ weatherType: 'rain', lightTime: 'night' }); await press('F1'); ok(near(await open(), base, 1), 'F1 hides it at once'); await press('F1'); ok(!near(await open(), base, 4), 'F1 brings it back');
  for (const [w, h] of [[700, 900], [1600, 500], [420, 320], [1280, 720]]) { game().setContentSize(w, h); await sleep(350); }
  await js('document.body.classList.remove("hud"); P[0].alive = false; 0'); await sleep(300); await js('document.body.classList.add("hud"); P[0].alive = true; 0');
  await js('window.keepP = P; P = []; 0'); await sleep(150); await js('P = [{}, { visible: true, x: NaN, y: 1 }]; 0').catch(() => {}); await js('P = keepP; 0'); await sleep(200);
  ok(!await js(L + '.dead'), 'resizing, dying and an empty player list are fine');
  await js('window.lose = GL.getExtension("WEBGL_lose_context"); checkGl = false; lose.loseContext(); 0'); await sleep(500); await js('lose.restoreContext(); 0'); await sleep(1200); await js('while (GL.getError()); checkGl = true; 0'); await sleep(500);
  ok(!await js(L + '.dead') && await js(L + '.stats.inits') === 2 && lum(await open()) < lum(base) * 0.75, 'the graphics card is lost and comes back: the lighting too');
  game().minimize(); await sleep(700); game().restore(); game().show(); await sleep(700);

  // ---- everything on and off quickly ----
  const kinds = ['auto', 'rain', 'storm', 'snow', 'fog', 'sand'], times = ['cycle', 'real', 'day', 'sunset', 'night', 'sunrise'];
  for (let i = 0; i < 120; i++) { await set({ lightOn: i % 2 === 0, glowOn: i % 3 === 0, weatherOn: i % 5 < 2, weatherType: kinds[i % 6], lightTime: times[(i * 5) % 6], glowSize: 30 + (i * 37) % 270 }, 0); await sleep(12); }
  await set({ lightOn: false, glowOn: false, weatherOn: false }, 1500);
  ok(await until(() => js('!' + L + '.busy && !window.__mmcMoving'), 4000) && near(await whole(), base0, 1), '120 quick changes, then off: exactly the game\'s picture again');
  const e = await js('glErrors'); ok(!e.length, 'the game\'s WebGL settings are untouched after every frame, no WebGL errors ' + e.join(' '));

  // ---- the menu ----
  await press(',', [process.platform === 'darwin' ? 'cmd' : 'control']); await sleep(600);
  const type = async (t) => { await click(290, 126); await press('a', ['control']); await press('Backspace'); for (const c of t) { game().webContents.sendInputEvent({ type: 'char', keyCode: c }); await sleep(25); } await sleep(350); };
  const cfgOf = () => JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8'));
  for (const [i, [name, key]] of [['Day & Night', 'lightOn'], ['Player Glow', 'glowOn'], ['Weather', 'weatherOn']].entries()) {
    await type(name); await click(596, 304); await sleep(700);
    const on = cfgOf()[key]; await shot(`2${i}-card`);
    await click(490, 304); await sleep(300); await shot(`2${i}-options`);
    game().webContents.sendInputEvent({ type: 'mouseWheel', x: 780, y: 450, deltaX: 0, deltaY: -900 }); await sleep(300); await shot(`2${i}-options-end`);
    await click(1118, 62); await press(',', ['control']); await sleep(400);
    await type(name); await click(596, 304); await sleep(400);
    ok(on === true && cfgOf()[key] === false, name + ': found by search, its switch turns it on and off');
  }
}
main().catch((e) => { fails++; console.log('FAIL ' + e.stack); }).then(() => {
  const log = fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8');
  ok(!/lighting off/.test(log), 'nothing in the log about lighting going off'); 
  ok(!errors.filter((m) => !/willReadFrequently|Electron Security|Autoplay|swiftshader|GPU stall|CONTEXT_LOST/i.test(m)).length, 'no errors or warnings in the window ' + errors.slice(0, 5).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'lighting in the app: all passed', out); app.exit(fails ? 1 : 0);
});
