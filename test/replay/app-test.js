// Match Replay through the whole client, with a stand-in game page:
//   xvfb-run -a npx electron --no-sandbox test/replay/app-test.js [out-dir]
// A made-up match is played through game-shaped message handlers at the
// server's real pace; then the launcher lists it and the viewer plays it.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')) || path.join(data, 'shots');
fs.mkdirSync(out, { recursive: true });
process.env.MMC_USER_DATA = data;
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsUnlock: false, fpsCap: 60, replayOn: true, cpuSaver: false }));
const page = path.join(data, 'index.html');
fs.writeFileSync(page, `<!doctype html><body class="hud"><div id="mainMenu" style="position:fixed;left:0;top:0;display:none">menu</div><canvas id="gameCanvas" width="960" height="600" style="width:100vw;height:100vh;display:block"></canvas><script>
const x = document.getElementById('gameCanvas').getContext('2d'); let n = 0;
(function f() { requestAnimFrame(f); n++; x.fillStyle = '#7a9b4e'; x.fillRect(0, 0, 960, 600); x.fillStyle = '#fff'; x.fillRect((n * 7) % 900, 200, 60, 60); })();
${require('./handlers')}
var rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647, L = (sid, w, tier, hat, acc, team, build) => [sid, build == null ? -1 : build, w, tier, team || null, 0, hat, acc, 0, 0];
var ang = (a, b) => Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 100), i = 0, timer = 0;
// you circle around a base; bob chases you, zoe passes by, tim is far away most of the time
var me = () => [5200 + Math.cos(i / 30) * 420, 6300 + Math.sin(i / 30) * 420], bob = () => [5200 + Math.cos(i / 30 - .35) * 430, 6300 + Math.sin(i / 30 - .35) * 430], zoe = () => [4200 + i * 9, 5900 + Math.sin(i / 9) * 60], tim = () => [6100, 6900 - i * 4];
window.play = () => {
  const r = rnd(7), objs = []; let sid = 100;
  for (let k = 0; k < 260; k++) { const type = [0, 0, 1, 2, 2, 3][Math.floor(r() * 6)], X = 1200 + r() * 9000, Y = 1500 + r() * 9000; if (Math.hypot(X - 5200, Y - 6300) < 620 || Math.abs(Y - 7200) < 420 && type !== 2) continue; objs.push(sid++, X, Y, 0, [150, 85, 85, 85][type] + r() * 15, type, null, -1); }
  for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; objs.push(sid++, 5200 + Math.cos(a) * 190, 6300 + Math.sin(a) * 190, a, 52, null, k % 2 ? 9 : 5, 5); }
  objs.push(900, 5200, 6300, 0, 47, null, 12, 5, 901, 5100, 6240, 0, 45, null, 10, 5, 902, 5290, 6370, 1, 43, null, 17, 5, 903, 5630, 6300, 0, 50, null, 15, 5, 904, 5200, 6730, 1.57, 45, null, 16, 5);
  run('config', { animals: [{ id: 0, src: 'cow_1', name: 'Cow', scale: 72, health: 500 }, { id: 3, src: 'bull_1', name: 'Bully', scale: 90, health: 1800 }] });
  run('spawn', ['a', 5, '21xd', ...me(), 0, 100, 100, 35, 2], true); run('spawn', ['b', 7, 'bob', ...bob(), 0, 100, 100, 35, 5], false); run('spawn', ['c', 9, 'zoe', ...zoe(), 0, 100, 100, 35, 8], false); run('spawn', ['d', 11, 'tim', ...tim(), 0, 100, 100, 35, 9], false);
  run('objects', objs);
  i = 0; clearInterval(timer);
  const looks = [...L(5, 4, 3, 7, 18, 'MOO'), ...L(7, 5, 2, 6, 11), ...L(9, 15, 1, 53, 21, 'MOO'), ...L(11, 0, 0, 0, 0, null, 7)];
  timer = setInterval(() => {
    i++; const a = me(), b = bob(), c = zoe(), d = tim(), alive = i < 95;
    run('move', [5, ...a, ang(a, b), ...(alive ? [7, ...b, ang(b, a)] : []), 9, ...c, 0, ...(i > 40 && i < 70 ? [11, ...d, -157] : [])], i === 1 ? looks : [], [...(i === 95 ? [7] : []), ...(i === 70 ? [11] : [])]);
    run('animals', [50, 0, 4700 + i * 2, 6900, 0, 500, null, 0, 51, 3, 5900 - i * 3, 5700, 314, 1500 - i * 5, null, 0], []);
    if (i % 5 === 0) run('attack', 5, 1, 4); if (i % 7 === 0) run('attack', 7, 0, 5);
    if (i % 5 === 0 && alive) { run('text', b[0], b[1], 40, 1); run('health', 7, Math.max(10, 100 - (i % 25) * 4)); }
    if (i % 12 === 0) run('projectile', ...c, 0.3, 1400, 3.6, 5, 1, i);
    if (i === 94) { run('text', b[0], b[1], 47, 1); run('health', 7, 0); run('value', 'kills', 1, 1); }
    if (i === 60) run('killObject', 901);
    if (i === 130) { clearInterval(timer); run('death'); }
  }, 111);
};
</script></body>`);
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
app.on('window-all-closed', (e) => e.preventDefault && e.preventDefault());
require('../../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 100) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const wins = (re) => BrowserWindow.getAllWindows().find((w) => re.test(w.webContents.getURL()));
const game = () => wins(/rp-app-.*index\.html/), viewer = () => wins(/replay\/viewer\.html/), launcher = () => wins(/launcher\/index\.html/);
const js = (w, code) => w.webContents.executeJavaScript(code, true);
const shot = async (w, name) => { await sleep(350); fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
const key = (w, keyCode, modifiers = []) => { w.webContents.focus(); for (const type of ['keyDown', 'char', 'keyUp']) if (type !== 'char' || keyCode.length === 1) w.webContents.sendInputEvent({ type, keyCode, modifiers }); };
const errors = [];

async function main() {
  await until(() => game() && !game().webContents.isLoading(), 15000); await sleep(500);
  game().webContents.on('console-message', (e) => { if (/error/i.test(e.level)) errors.push('game: ' + e.message); });
  await js(game(), 'play()');
  await sleep(4000); key(game(), 'F7');
  ok(await until(() => js(game(), `/Marker 1 added/.test((document.getElementById('mmc-rp-toast')||{}).textContent)`), 3000), 'F7 in the match adds a marker and says so');
  const dir = path.join(data, 'replays');
  ok(fs.readdirSync(dir).some((f) => /\.mmr$/.test(f)), 'the match is written to disk while it runs');
  await sleep(15500);
  ipcMain.emit('rp:library', { sender: game().webContents });
  await until(() => launcher() && !launcher().webContents.isLoading(), 10000);
  const L = launcher(); L.webContents.on('console-message', (e) => { if (/error/i.test(e.level)) errors.push('launcher: ' + e.message); });
  ok(await until(() => js(L, `document.querySelectorAll('.rp-row').length === 1`), 8000), 'the launcher opens on Replays with the match in the list');
  console.log('     ' + await js(L, `document.querySelector('.rp-mid').innerText.replace(/\\n/g, ' | ')`));
  await sleep(1500); L.webContents.invalidate(); await shot(L, 'launcher');
  await js(L, `document.querySelector('.rp-go').click()`);
  await until(() => viewer() && !viewer().webContents.isLoading(), 10000);
  const V = viewer(); V.webContents.on('console-message', (e) => { if (/error/i.test(e.level) && !/ERR_|Failed to load|font/i.test(e.message)) errors.push('viewer: ' + e.message); });
  ok(await until(() => js(V, `document.getElementById('load').hidden`), 10000), 'the viewer opens it');
  const v = (code) => js(V, code), at = (ms) => v(`setPlaying(false); seek(${ms}); 1`);
  ok(await v(`rows.length`) === 4 && await v(`playing && follow === R.me`), 'it plays, following you, with 4 players in the list');
  await sleep(1500);
  const f = await v(`new Promise((r) => { const old = D.draw; let n = 0, ms = 0; D.draw = (...a) => { const s = performance.now(); old(...a); ms += performance.now() - s; n++; }; setTimeout(() => { D.draw = old; r([n / 2, ms / n]); }, 2000); })`);
  console.log(`     viewer: ${f[0].toFixed(0)} pictures a second, ${f[1].toFixed(2)} ms each (software drawing here)`);
  ok(f[0] <= 170, 'the viewer does not redraw without a limit');
  await at(5200); await shot(V, 'viewer-1x');
  const idle = await v(`new Promise((r) => { const old = D.draw; let n = 0; setTimeout(() => { D.draw = (...a) => { n++; old(...a); }; setTimeout(() => { D.draw = old; r(n); }, 700); }, 500); })`);
  ok(idle <= 1, 'paused: nothing is redrawn (' + idle + ')');
  // zoom with the wheel, then the whole map
  const b = await v(`(() => { const r = map.getBoundingClientRect(); return [r.width / 2, r.height / 2, r.width, r.height]; })()`).then((a) => a.map(Math.round));
  V.webContents.sendInputEvent({ type: 'mouseWheel', x: b[0], y: b[1], deltaX: 0, deltaY: -360 }); await sleep(700);
  const zo = await v('cam.z'); ok(zo < 0.8, 'the wheel zooms out (' + zo.toFixed(2) + ')'); await v('zoomTo(0.45); 1'); await sleep(600); await shot(V, 'viewer-out');
  V.webContents.sendInputEvent({ type: 'mouseWheel', x: b[0], y: b[1], deltaX: 0, deltaY: 1200 }); await sleep(800); ok(await v('cam.z') > zo - 0.4, 'and in (' + (await v('cam.z')).toFixed(2) + ')');
  await v('zoomTo(2.4); 1'); await shot(V, 'viewer-in'); key(V, '0'); await sleep(900);
  ok(await v('cam.z < 0.2 && !follow'), 'the whole map fits (0)'); await shot(V, 'viewer-map');
  // follow someone by clicking them
  await v(`setFollow(R.me); cam.zTo = cam.z = .8; 1`); await sleep(500);
  const p = await v(`(() => { const q = R.players.find((x) => x.name === 'bob'), s = q.track.at(t, {}), k = base() * cam.z; return [(s.x - cam.x) * k + map.clientWidth / 2, (s.y - cam.y) * k + map.clientHeight / 2]; })()`).then((a) => a.map(Math.round));
  for (const type of ['mouseDown', 'mouseUp']) V.webContents.sendInputEvent({ type, x: p[0], y: p[1], button: 'left', clickCount: 1 });
  await sleep(700); ok(await v(`follow && follow.name`) === 'bob', 'clicking a player follows them'); await shot(V, 'viewer-follow');
  const nums = await v(`ReplayEngine.numbers(R, follow).map((x) => x.v).join()`); ok(/^(?=.*-)/.test(nums), 'his healing shows as numbers: ' + nums); await v(`seek(ReplayEngine.numbers(R, follow).find((x) => x.v < 0).t + 120); 1`); await shot(V, 'viewer-his-numbers');
  const err = await v(`(() => { const s = follow.track.at(t, {}); return Math.hypot(s.x - cam.x, s.y - cam.y); })()`); ok(err < 2, 'the camera is on them');
  await v(`setFollow(R.players.find((q) => q.name === 'tim')); seek(1000); 1`); await sleep(500);
  ok(/off your screen/.test(await v(`$('follow').textContent`)) && !(await v(`$('jump').hidden`)), 'someone not on your screen: it says so, with a skip to when they are'); await shot(V, 'viewer-away');
  await v(`$('jump').click(); 1`); await sleep(300); ok(await v(`seenNow(follow)`), 'the skip lands on them');
  // markers
  await v(`setFollow(R.me); 1`); key(V, 'm'); await sleep(400);
  V.webContents.sendInputEvent({ type: 'mouseDown', x: b[0] + 200, y: b[1] - 60, button: 'right', clickCount: 1 }); V.webContents.sendInputEvent({ type: 'mouseUp', x: b[0] + 200, y: b[1] - 60, button: 'right', clickCount: 1 }); await sleep(500);
  ok(await v('marks.length') === 3, 'M and right-click add markers');
  await v(`(() => { const i = document.querySelectorAll('#marks input')[1]; i.value = 'good trap'; i.dispatchEvent(new Event('change')); document.querySelectorAll('#marks .m button.dot')[1].click(); })(); 1`); await sleep(500);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f2) => /\.json$/.test(f2)))));
  ok(meta.marks.length === 3 && meta.marks[1].text === 'good trap' && meta.marks[1].color !== meta.marks[0].color, 'names and colours are saved: ' + meta.marks.map((m) => m.text).join(', '));
  await shot(V, 'viewer-marks');
  await v(`setFollow(R.me); seek(0); 1`); key(V, ']'); await sleep(400); ok(await v('Math.abs(t - marks[0].t) < 2'), '] goes to the next moment');
  V.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(b[2] / 2), y: Math.round(b[3] + 36), button: 'left', clickCount: 1 }); V.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(b[2] / 2), y: Math.round(b[3] + 36), button: 'left', clickCount: 1 }); await sleep(300);
  ok(await v('Math.abs(t / R.duration - .5) < .03'), 'clicking the timeline goes there');
  const kill = await v(`R.events.map((x) => x.text).join()`); ok(kill === 'Killed bob,You died', 'moments: ' + kill);
  // the automatic markers: off, then the real switch and every filter
  ok(await v(`!auto.on && !document.querySelector('#types').childElementCount && moments().length === R.events.length + marks.length`), 'automatic markers start off, and the viewer is as before');
  await v(`tab('marks'); 1`); const conf = () => JSON.parse(fs.readFileSync(path.join(data, 'config.json')));
  const tap = async (sel) => { const r = await v(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); for (const type of ['mouseDown', 'mouseUp']) V.webContents.sendInputEvent({ type, x: Math.round(r[0]), y: Math.round(r[1]), button: 'left', clickCount: 1 }); await sleep(250); };
  await tap('#autoOn'); ok(await v(`auto.who === 'all' && theirs().some((m) => m.who && m.who !== R.me)`), 'everyone\'s to begin with, other players too: ' + await v(`theirs().map(label).join(' | ')`)); await shot(V, 'viewer-auto-everyone');
  await tap('[data-who=follow]'); await v(`setFollow(R.players.find((q) => q.name === 'bob')); 1`); await sleep(200); ok(await v(`theirs().length && theirs().every((m) => !m.who || m.who.name === 'bob')`) && conf().replayAutoWho === 'follow', 'the followed player\'s: ' + await v(`theirs().map(label).join(' | ')`));
  await v(`setFollow(null); 1`); ok(await v(`!theirs().length && /Follow a player/.test($('marks').textContent)`), 'following nobody: it says what to do'); await v(`setFollow(R.me); 1`);
  await tap('[data-who=me]'); const got = await v(`theirs().map((m) => m.type + ': ' + m.text)`); console.log('     ' + got.join(' | '));
  ok(await until(() => conf().replayAuto === true, 2000) && got.some((x) => /^kill/.test(x)) && got.some((x) => /^death/.test(x)), 'the switch turns them on right away and is remembered');
  ok(await v(`document.querySelectorAll('#marks input').length === marks.length && [...document.querySelectorAll('.gr')].map((x) => x.textContent).join() === 'Your markers · 3,Automatic · ' + theirs().length`), 'yours have their own list'); await shot(V, 'viewer-auto');
  for (const id of await v(`ReplayMoments.TYPES.map((x) => x.id)`)) { const n = await v(`theirs().length`), k = await v(`found().filter((m) => m.type === '${id}').length`); await tap(`[data-type=${id}]`); const less = await v(`theirs().length`); await tap(`[data-type=${id}]`); if (less !== n - k || await v(`theirs().length`) !== n) ok(false, 'the filter for ' + id); }
  await tap('[data-type=kill]'); ok(await until(() => conf().replayAutoHide === 'kill', 2000) && await v(`!theirs().some((m) => m.type === 'kill')`), 'each kind can be filtered out, and that is remembered'); await tap('.every'); await tap('.every');
  ok(await v(`!theirs().length && marks.length === 3 && document.querySelectorAll('#marks input').length === 3`), 'Hide all leaves your own'); await shot(V, 'viewer-auto-none'); await tap('.every'); ok(await v(`theirs().length === found().length`), 'Show all');
  await v(`document.querySelectorAll('#marks .m')[marks.length].querySelector('.at').click(); 1`); await sleep(200); ok(await v(`Math.abs(t - Math.max(0, theirs()[0].t - 3000)) < 60`), 'a click goes to 3 s before it');
  { const x = await v(`(() => { const r = line.getBoundingClientRect(), m = theirs().find((a) => a.type === 'kill'); return [r.left + PAD + m.t / R.duration * (r.width - PAD * 2), r.top + 37, m.t]; })()`); for (const type of ['mouseDown', 'mouseUp']) V.webContents.sendInputEvent({ type, x: Math.round(x[0]), y: Math.round(x[1]), button: 'left', clickCount: 1 }); await sleep(250); ok(await v(`Math.abs(t - ${x[2] - 3000}) < 400`), 'and so does its mark under the timeline'); }
  ok(JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f2) => /\.json$/.test(f2))))).marks.length === 3, 'nothing automatic is written into the replay');
  await v(`(async () => { for (let i = 0; i < 31; i++) $('autoOn').click(); })(); 1`); await sleep(500); ok(await v(`!auto.on`) && conf().replayAuto === false, 'switched 31 times quickly: ends as it should'); await js(L, `mmc.set('replayAutoWho', 'all'); 1`);
  await js(L, `mmc.set('replayAuto', true); 1`); ok(await until(() => v(`auto.on`), 2000), 'the switch in the menu changes an open viewer');
  V.setContentSize(860, 540); await sleep(400); await shot(V, 'viewer-small'); ok(await v(`document.querySelector('.ctl').scrollWidth <= document.querySelector('.ctl').clientWidth`), 'the controls fit the smallest window');
  // the in-game card
  game().setContentSize(1200, 760); await js(L, `mmc.set('replayMarkKey', 'KeyB'); 1`); await sleep(300); game().focus(); await js(game(), 'play()'); await sleep(800); key(game(), 'b');
  ok(await until(() => js(game(), `/Marker 1 added/.test(document.getElementById('mmc-rp-toast').textContent) && document.getElementById('mmc-rp-toast').style.display === 'block'`), 3000), 'a changed marker key works right away');
  await js(L, `mmc.set('replayOn', false); 1`); await sleep(800);
  ok(await js(game(), `!window[Symbol.for('mmc.replayTap')]`), 'switched off in the middle: recording stops'); ok(!/"live":true/.test(fs.readdirSync(dir).filter((x) => /json$/.test(x)).map((x) => fs.readFileSync(path.join(dir, x))).join()), 'and what was recorded is finished');
  // the card in the game's menu (its shadow root is closed: reached through the debugger)
  game().webContents.send('mmc:toggle-settings'); await sleep(900);
  const dbg = game().webContents.debugger; if (!dbg.isAttached()) dbg.attach();
  const { root } = await dbg.sendCommand('DOM.getDocument', { depth: -1, pierce: true });
  const find = (x) => ((x.attributes || []).includes('mmc-settings-host') ? x : (x.children || []).map(find).find(Boolean));
  const { object } = await dbg.sendCommand('DOM.resolveNode', { nodeId: find(root).shadowRoots[0].nodeId });
  const inMenu = async (body) => (await dbg.sendCommand('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: `function () { ${body} }`, returnByValue: true })).result.value;
  await inMenu(`const c = [...this.querySelectorAll('.card')].find((x) => /Match Replay/.test(x.textContent)); c.querySelector('.opt').click();`); await sleep(500);
  const names = await inMenu(`return [...this.querySelectorAll('.row .name')].map((x) => x.textContent)`) || [];
  ok(['Replays', 'Marker Key', 'Automatic Markers', 'Disk Limit'].every((x) => names.includes(x)), 'the in-game card has its settings: ' + names.join(', ')); await shot(game(), 'card');
  ok(!errors.length, 'no errors in any window ' + errors.join(' | ').slice(0, 600));
}
app.whenReady().then(main).catch((e) => ok(false, e.stack)).finally(() => { console.log(fails ? fails + ' FAILED' : 'all passed'); app.exit(fails ? 1 : 0); });
