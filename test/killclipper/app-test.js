// Killclipper through the whole client, on a machine without a graphics card:
//   xvfb-run -a npx electron --no-sandbox test/killclipper/app-test.js [out-dir]
// The real app (src/main.js) opens a stand-in game page that draws a picture
// that changes every frame and calls game-shaped message handlers. Everything
// is the shipped code except the encoder: MMC_KC_SOFTWARE_TEST allows a software
// one here (never in the app). Checks the clips with ffprobe / ffmpeg.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const HARD = !!process.env.KC_HARDWARE;             // on a real graphics card: the shipped encoder rules
const NOENC = !!process.env.KC_NO_ENCODER;          // expect the "no hardware encoder" path
const WORKED = process.env.KC_NO_ENCODER === 'worked'; // ...on a computer where the encoder worked before
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));
process.env.MMC_USER_DATA = data;
if (!HARD && !NOENC) process.env.MMC_KC_SOFTWARE_TEST = '1';
const dir = path.join(data, 'clips', 'killclipper');
fs.mkdirSync(dir, { recursive: true });
const CFG = { showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsUnlock: false, killclipper: true, kcLength: 5, kcAfter: 1, kcRes: '480', kcFps: 30, fpsCap: 60, kcCodec: 'auto', pickServer: false };
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify(CFG));
if (WORKED) fs.writeFileSync(path.join(data, 'killclipper-card.txt'), '');
const page = path.join(data, 'index.html');
fs.writeFileSync(page, `<!doctype html><body class="hud"><div id="mainMenu" style="position:fixed;left:0;top:0">menu</div><canvas id="gameCanvas" width="960" height="600" style="width:100vw;height:100vh;display:block"></canvas><script>
const x = document.getElementById('gameCanvas').getContext('2d'); let n = 0;
(function f() { requestAnimFrame(f); n++; x.fillStyle = '#7a9b4e'; x.fillRect(0, 0, 960, 600); x.fillStyle = '#fff'; x.fillRect((n * 7) % 900, 200, 60, 60); x.font = '80px sans-serif'; x.fillText(String(n), 60, 130); })();
var y, p, Z, Ta = {}, N = { list: [] }, H2 = () => null, i1 = function () { this.spawn = this.setData = () => {}; }, fo = () => ({ startAnim() {} }), Bf = { showText() {} }, yt = { setKinds() {} }, Vu = () => {};
const H = { config: function (e){try{yt.setKinds(e.animals)}catch(x){}}, spawn: function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)},
  move: function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])},
  attack: function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)}, value: function G2(e,t,n){y&&(y[e]=t,n&&Vu())},
  text: function T2(e,t,n,o){Bf.showText(e,t,50,.18,500,Math.abs(n),n>=0?"#fff":"#8ecc51")},
  death: function c2(){Z=!1,document.body.classList.toggle("inGame",Z),document.body.classList.remove("hud")} };
const run = (k, ...a) => { try { H[k].apply(undefined, a); } catch (e) {} };
let kills = 0;
window.join = () => { kills = 0; document.body.classList.add("inGame"); mainMenu.style.display = "none"; run('config', { animals: [] });
  run('spawn', [1, 5, 'me', 1000, 3000, 0, 100, 100, 35, 0], true); run('spawn', [2, 7, 'bob', 1080, 3000, 0, 100, 100, 35, 0], false);
  run('move', [5, 1000, 3000, 0, 7, 1080, 3000, 0], [5, -1, 4, 0, null, 0, 0, 0, 0, 0, 7, -1, 5, 0, null, 0, 0, 0, 0, 0], []); };
window.kill = () => { run('move', [5, 1000, 3000, 0, 7, 1080, 3000, 0], [], []); run('attack', 5, 1, 4); run('text', 1080, 3000, 40, 1); run('value', 'kills', ++kills, 1); };
window.die = () => { run('attack', 7, 1, 5); run('death'); document.body.classList.remove("inGame"); mainMenu.style.display = "block"; };
</script></body>`);
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
app.on('window-all-closed', (e) => e.preventDefault && e.preventDefault());
require('../../src/main.js');

console.log('start ' + data);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 100) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const game = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('file://' + data));
const recs = () => BrowserWindow.getAllWindows().filter((w) => /recorder\.html/.test(w.webContents.getURL()));
const js = (code) => game().webContents.executeJavaScript(code, true);
const state = () => { const e = { sender: game().webContents }; ipcMain.emit('kc:state', e); return e.returnValue; };
const set = (k, v) => ipcMain.emit('mmc:set', { sender: game().webContents }, k, v);
const log = () => { try { return fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => /killclipper/.test(l)); } catch { return []; } };
const index = (d = dir) => { try { const j = JSON.parse(fs.readFileSync(path.join(d, 'index.json'), 'utf8')); return j.clips || j; } catch { return []; } };
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-show_entries', 'packet=pts_time,flags', '-of', 'json', f]));
function check(name, c) {
  const f = path.join(dir, c.file);
  let p; try { p = probe(f); } catch (e) { return ok(false, name + ': ffprobe ' + e.message.slice(0, 200)); }
  const v = p.streams[0], t = p.packets.map((x) => +x.pts_time), gaps = t.slice(1).map((a, i) => a - t[i]);
  let err = 'x'; try { err = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); } catch (e) { err = String(e.stderr || e); }
  ok(err === '' && p.packets[0].flags.startsWith('K') && Math.abs(t[0]) < 0.05 && gaps.every((g) => g > 0), `${name}: plays from the first frame, no decode errors (${v.codec_name} ${v.width}x${v.height}, ${t.length} frames, ${(+p.format.duration).toFixed(2)} s, longest gap ${(Math.max(...gaps) * 1000).toFixed(0)} ms, index says ${c.fps} fps)${err && ' ' + err.slice(0, 200)}`);
  if (out) { fs.mkdirSync(out, { recursive: true }); fs.copyFileSync(f, path.join(out, c.file)); }
  return p;
}

async function main() {
  if (process.env.KC_LOG) setInterval(() => { if (game()) js('n').then((n) => console.log('page frames', n), () => {}); }, 5000);
  await until(() => game() && !game().webContents.isLoading(), 15000);
  if (!HARD) game().setContentSize(640, 400);
  await sleep(500);
  if (WORKED) {
    ok(await until(() => state().state === 'waiting', 25000), 'the encoder worked before: waiting, not off: ' + JSON.stringify(state()));
    ok(JSON.parse(fs.readFileSync(path.join(data, 'config.json'))).killclipper !== false, 'the feature stays on');
    ok(await until(() => log().filter((l) => /no encoder for/.test(l)).length > 4, 25000), 'it asks again, and the log says why: ' + log().filter((l) => /no encoder for/.test(l)).pop());
    return;
  }
  if (NOENC) {
    ok(await until(() => state().state === 'unsupported', 20000), 'no hardware encoder: ' + JSON.stringify(state()));
    await sleep(500);
    ok(JSON.parse(fs.readFileSync(path.join(data, 'config.json'))).killclipper === false && !recs().length, 'the feature switched itself off and the recorder is gone');
    ok(await js(`(document.getElementById('mmc-kc-toast')||{}).textContent`).then((t) => /hardware/.test(t || '')), 'the game shows the message');
    // the card in the game's menu
    game().setContentSize(1200, 760); game().webContents.send('mmc:toggle-settings'); await sleep(900);
    // (the menu's shadow root is closed: reached through the debugger)
    const dbg = game().webContents.debugger; if (!dbg.isAttached()) dbg.attach();
    const { root } = await dbg.sendCommand('DOM.getDocument', { depth: -1, pierce: true });
    const find = (n) => ((n.attributes || []).includes('mmc-settings-host') ? n : (n.children || []).map(find).find(Boolean));
    const { object } = await dbg.sendCommand('DOM.resolveNode', { nodeId: find(root).shadowRoots[0].nodeId });
    const inMenu = async (body) => (await dbg.sendCommand('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: `function () { ${body} }`, returnByValue: true })).result.value;
    const open = await inMenu(`const c = [...this.querySelectorAll('*')].filter((n) => n.childElementCount === 0 && n.textContent.trim().toUpperCase() === 'KILLCLIPPER').map((n) => n.closest('.mod, .card') || n.parentElement)[0]; if (!c) return 'no card'; const o = [...c.querySelectorAll('button')].find((b) => /OPTIONS/i.test(b.textContent)); (o || c).click(); return o ? 'options' : c.className;`);
    await sleep(600);
    const names = await inMenu(`return [...this.querySelectorAll('.row .name')].map((n) => n.textContent)`);
    ok(['Mode', 'Save Clips Of', 'Save Key', 'Resolution', 'Frame Rate', 'Bitrate', 'Disk Limit'].every((n) => names.includes(n)), 'the card has every setting (' + open + ')');
    ok(await inMenu(`return /No hardware video encoder/.test((this.querySelector('.info') || {}).textContent)`), 'the card says why it is off');
    await inMenu(`const r = [...this.querySelectorAll('.row')].find((n) => n.querySelector('.name') && n.querySelector('.name').textContent === 'Seconds Before'); const x = r.querySelector('select'); x.value = '60'; x.dispatchEvent(new Event('change'));`); await sleep(500);
    ok(JSON.parse(fs.readFileSync(path.join(data, 'config.json'))).kcLength === 60, 'a change in the card is saved');
    if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'card.png'), (await game().webContents.capturePage()).toPNG()); }
    return;
  }
  ok(await until(() => state().state === 'ready', 15000), 'encoder found: ' + JSON.stringify(state()));
  await js('join()');
  ok(await until(() => state().state === 'recording' && state().stats, 15000), 'recording in a match: ' + JSON.stringify(state()));
  await sleep(6500);
  await js('kill()');
  const k = await until(() => index()[0], 8000);
  if (ok(k, 'a kill makes a clip: ' + JSON.stringify(k))) {
    ok(k.type === 'kill' && k.method === 'Melee' && k.weapon === 'Katana' && k.victim === 'bob' && k.streak === 1 && /Grassland/.test(k.map), 'weapon, victim, map and match time are in the index');
    ok(k.durMs > 5500 && k.durMs < 7600, `length ${k.durMs} ms for 5 s before + 1 s after`);
    ok(Math.abs(k.durMs - 1000 - k.atMs) < 500, `the kill is at ${k.atMs} ms, 1 s before the end`);
    check('kill clip', k);
  }
  // Frames got slower while filming (framereset.js): the drawing side of the page
  // really is hidden and shown, and the next clip runs right through it.
  {
    const w = game(), wc = w.webContents, dbg = wc.debugger, real = w.isFocused, evs = [];
    w.isFocused = () => true;
    if (!dbg.isAttached()) dbg.attach('1.3');
    let done; const end = new Promise((r) => { done = r; });
    const on = (_e, m, q) => { if (m === 'Tracing.dataCollected') evs.push(...q.value); if (m === 'Tracing.tracingComplete') done(); };
    dbg.on('message', on);
    await dbg.sendCommand('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordUntilFull', includedCategories: ['cc'] } });
    const before = log().filter((l) => /recording h/.test(l)).length;
    for (let i = 0; i < 22; i++) ipcMain.emit('mmc:diag', { sender: wc }, `fps=1 cap=360 focus=1 heldMs=0 ticks=${i < 12 ? 2500 : 600} napMs=0`);
    await sleep(1200);
    const had = index().map((x) => x.id); await js('kill()');   // the repair is about a second back now
    await dbg.sendCommand('Tracing.end'); await end; dbg.removeListener('message', on); w.isFocused = real;
    const vis = evs.filter((e) => e.name === 'ProxyMain::SetVisible').map((e) => e.args.visible);
    ok(vis.join() === 'false,true', 'a repair while filming reaches the drawing side: ' + vis.join());
    const c = await until(() => index().find((x) => !had.includes(x.id)), 8000);
    if (ok(c, 'and the next clip is saved')) {
      const t = probe(path.join(dir, c.file)).packets.map((x) => +x.pts_time).sort((x, y) => x - y);
      const gap = Math.max(...t.slice(1).map((x, i) => x - t[i]));
      ok(c.durMs > 5000 && gap > 0.09 && gap < 1.2, `it runs through the repair: ${c.durMs} ms, longest still ${Math.round(gap * 1000)} ms`);
    }
    ok(log().filter((l) => /recording h|recording a/.test(l)).length <= Math.max(1, before + 1) && state().state === 'recording', 'the same recording goes on');
    await sleep(3000);
  }
  await js('kill()'); await sleep(400); await js('kill()');
  const two = await until(() => index().find((c) => c.kills === 2), 8000);
  ok(two && two.title === '2 kills' && two.streak === 4, 'two quick kills make one clip: ' + (two && two.title));
  // F9 as a real key press
  let n = index().length;
  game().webContents.focus(); game().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F9' }); game().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F9' });
  const m = await until(() => index().find((c) => c.type === 'manual'), 6000);
  if (ok(m, 'F9 saves the last seconds')) check('F9 clip', m);
  await js('die()');
  const d = await until(() => index().find((c) => c.type === 'death'), 8000);
  ok(d && d.method === 'Melee' && d.weapon === 'Polearm' && d.killer === 'bob', 'a death makes a clip, also when the match is over: ' + (d && d.title));
  if (d) check('death clip', d);
  // filters
  await js('join()'); set('kcClips', 'manual'); await sleep(300); n = index().length; await js('kill()'); await sleep(2500);
  ok(index().length === n, 'manual only: a kill saves nothing');
  // a resize restarts the recording with the new size
  set('kcClips', 'both'); const w0 = state().w; game().setContentSize(1100, 440); await sleep(4500);
  ok(state().state === 'recording' && state().w !== w0, `resized: records ${state().w}x${state().h} (was ${w0} wide)`);
  // minimized (alt-tab): Windows reports a few pixels then; the recording keeps its size
  { const g = game(), size = state().w, starts = () => log().filter((l) => / start \d/.test(l)), b0 = g.getContentBounds, m0 = g.isMinimized, s0 = starts().length;
    g.getContentBounds = () => ({ x: -32000, y: -32000, width: 160, height: 28 }); g.isMinimized = () => true; g.emit('resize'); await sleep(2000);
    ok(starts().length === s0 && state().state === 'recording', 'minimized: the recording goes on');
    set('killclipper', false); await until(() => !recs().length, 5000); set('killclipper', true);
    ok(await until(() => state().state === 'recording' && state().stats, 15000) && state().w === size, `switched on while minimized: records ${state().w} wide (was ${size})`);
    g.getContentBounds = b0; g.isMinimized = m0; }
  // live mode
  set('kcMode', 'live'); await sleep(5500); await js('kill()'); await sleep(2500);
  ok(fs.readdirSync(dir).some((f) => /^session.*\.idx$/.test(f)), 'live mode: the session file is being written');
  // a crash of the recorder: a new recording starts, the cut session is finished at the next start
  await js('join()'); recs()[0].webContents.forcefullyCrashRenderer();
  ok(await until(() => recs().length && state().state === 'recording' && state().stats, 15000), 'the recorder crashed: recording again');
  const cut = fs.readdirSync(dir).filter((f) => /\.idx$/.test(f));
  await sleep(3000);
  const rec = require('../../src/killclipper/recover');
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-cut-'));
  for (const f of [cut[0], cut[0].replace(/\.idx$/, '')]) fs.copyFileSync(path.join(dir, f), path.join(copy, f));
  const got = await rec.recover(copy, console.log);
  if (ok(got.length === 1, 'the cut-off session is recovered')) { const r = probe(got[0].file); ok(r.packets.length > 30, `recovered: ${r.packets.length} frames, ${(+r.format.duration).toFixed(1)} s`); }
  // reload of the page keeps recording
  game().webContents.reload(); await until(() => !game().webContents.isLoading(), 8000); await sleep(500); await js('join()');
  ok(await until(() => state().state === 'recording' && state().stats, 12000), 'page reloaded: recording'); await sleep(3000);
  set('killclipper', false);
  const s = await until(() => index().find((c) => c.type === 'session'), 8000);
  if (ok(s, 'switched off: the live session is in the library')) check('live session', s);
  ok(await until(() => !recs().length, 5000) && state().state === 'off', 'switched off: the recorder process is gone');
  set('kcMode', 'buffer'); set('killclipper', true); await until(() => state().state === 'recording' && state().stats, 15000); await sleep(3500);
  // closing the game right after a kill still saves it
  n = index().length; await js('kill()'); await sleep(500); game().close();
  ok(await until(() => index().length > n, 9000), 'game closed right after a kill: the clip is saved');
  ok(!fs.readdirSync(dir).some((f) => /\.part$/.test(f)), 'no half files left');
}
app.whenReady().then(() => main()).catch((e) => { console.log('FAIL ' + (e && e.stack)); fails++; }).then(() => {
  if (fails || process.env.KC_LOG) console.log(log().join('\n'));
  console.log(fails ? fails + ' FAILED' : 'all passed');
  fs.rmSync(data, { recursive: true, force: true }); app.exit(fails ? 1 : 0);
});
