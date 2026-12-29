// The clip editor through the whole client, with a stand-in game page:
//   xvfb-run -a npx electron --no-sandbox test/clipedit/app-test.js [out-dir]
// A made-up match with Killclipper on (and Match Replay off) makes a kill clip;
// it is opened from the launcher, edited, and saved as the recording and as a
// redrawn clip with other mods. The files are checked with ffprobe / ffmpeg.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js')) || path.join(data, 'shots');
fs.mkdirSync(out, { recursive: true });
process.env.MMC_USER_DATA = data;
if (!process.env.KC_HARDWARE) process.env.MMC_KC_SOFTWARE_TEST = '1';
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, fpsUnlock: false, fpsCap: 60, cpuSaver: false, pickServer: false,
  killclipper: true, kcLength: 5, kcAfter: 1, kcRes: '480', kcFps: 30, kcCodec: 'auto', keystrokes: true, damageNumbers: true, hitboxes: false, buildCounts: true, bcLayout: 'hotbar' }));
const page = path.join(data, 'index.html');
const t = fs.readFileSync(path.join(__dirname, '../replay/app-test.js'), 'utf8'), html = /fs\.writeFileSync\(page, `([\s\S]*?)`\);\nprocess/.exec(t)[1];
// the game's item bar: two weapons and three buildings, each with its own picture
const bar = `<div id="ageText" style="position:fixed;left:0;right:0;bottom:90px;text-align:center;color:#fff">AGE 1</div><div id="actionBar" style="position:fixed;left:0;right:0;bottom:10px;text-align:center;font-size:0">${[0, 9, 19, 22, 26].map((i) => `<div class="actionBarItem" id="actionBarItem${i}" style="display:inline-block;width:66px;height:66px;margin:0 5px;border-radius:4px;background-color:rgba(0,0,0,.25)"></div>`).join('')}</div><script>
for (const e of document.querySelectorAll('.actionBarItem')) { const c = document.createElement('canvas'); c.width = c.height = 66; const g = c.getContext('2d'); g.fillStyle = '#c0392b'; g.fillRect(8, 8, 50, 50); g.fillStyle = '#f1c40f'; g.fillRect(30, 4, 30, 14); e.style.backgroundImage = 'url(' + c.toDataURL() + ')'; }
</script>`;
fs.writeFileSync(page, html.replace('</body>', () => bar + '</body>').replace("${require('./handlers')}", () => require('../replay/handlers')).replace(/\\\\/g, '\\').replace('window.play = () => {', 'window.play = () => { document.body.classList.add("inGame");'));
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
app.on('window-all-closed', (e) => e.preventDefault && e.preventDefault());
const L0 = require('../../src/killclipper/library'), make0 = L0.createLibrary; let lib = null; L0.createLibrary = (...a) => (lib = make0(...a));
require('../../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(step); } };
const wins = (re) => BrowserWindow.getAllWindows().find((w) => re.test(w.webContents.getURL()));
const game = () => wins(/ce-app-.*index\.html/), launcher = () => wins(/launcher\/index\.html/), editor = () => wins(/clipedit\/editor\.html/);
const js = (w, code) => w.webContents.executeJavaScript(code, true);
const shot = async (w, name) => { await sleep(350); const i = await w.webContents.capturePage(); fs.writeFileSync(path.join(out, name + '.png'), i.toPNG()); return i; };
const dir = path.join(data, 'clips', 'killclipper');
const index = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).clips; } catch { return []; } };
const log = () => { try { return fs.readFileSync(path.join(data, 'diagnostics.log'), 'utf8').split('\n').filter((l) => /killclipper|clip editor/.test(l)); } catch { return []; } };
const errors = [];
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-show_entries', 'packet=pts_time', '-of', 'json', f]));
const still = (f, at, name) => { execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', f, '-frames:v', '1', path.join(out, name + '.png')]); return execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(out, name + '.png'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e8 }); };
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n / (a.length / 3); };

async function main() {
  await until(() => game() && !game().webContents.isLoading(), 15000); game().setContentSize(960, 540); await sleep(500);
  const st = () => { const e = { sender: game().webContents }; ipcMain.emit('kc:state', e); return e.returnValue; };
  ok(await until(() => /ready|recording/.test(st().state), 20000), 'Killclipper is ready');
  await js(game(), 'play()'); await until(() => st().state === 'recording', 15000);
  const mouse = setInterval(() => { if (game()) { const a = Date.now() / 700; game().webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(480 + 150 * Math.cos(a)), y: Math.round(270 + 150 * Math.sin(a)) }); } }, 50);
  for (let i = 0; i < 9; i++) { game().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W' }); await sleep(600); game().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'W' }); await sleep(400); }
  const c = await until(() => index().find((x) => x.type === 'kill' && x.match), 16000); clearInterval(mouse);
  if (!ok(c, 'a kill clip has its part of the match: ' + JSON.stringify(c && c.match) + ' ' + JSON.stringify(index().map((x) => x.type)))) return;
  const mmr = path.join(dir, c.id + '.mmr');
  ok(fs.existsSync(mmr) && fs.statSync(mmr).size < 30000, `the data beside the clip is ${(fs.statSync(mmr).size / 1000).toFixed(1)} KB (the video ${(c.bytes / 1000).toFixed(0)} KB)`);
  ok(!fs.existsSync(path.join(data, 'replays')) || !fs.readdirSync(path.join(data, 'replays')).length, 'Match Replay is off: no replay is kept');
  const E = require('../../src/replay/engine'), R = E.build(E.parse(require('../../src/replay/compact').unpackFile(fs.readFileSync(mmr))));
  ok(Math.abs(R.kills[0].t - c.match.fromMs - c.atMs) < 250, `the kill is at the same place in both: ${Math.round(R.kills[0].t - c.match.fromMs)} and ${c.atMs} ms`);

  // ---- open it from the launcher ----
  ipcMain.emit('kc:open-library', { sender: game().webContents });
  await until(() => launcher() && !launcher().webContents.isLoading(), 10000); const L = launcher();
  await until(() => js(L, `document.querySelectorAll('.kc-tile').length`), 8000); await sleep(1200); await shot(L, 'launcher');
  await js(L, `[...document.querySelector('.kc-tile[data-id="${c.id}"]').querySelectorAll('.kc-acts button')].find((b) => b.textContent === 'Edit').click()`);
  await until(() => editor() && !editor().webContents.isLoading(), 10000); const W = editor(), v = (code) => js(W, code);
  W.webContents.on('console-message', (e) => { if (/error/i.test(e.level) && !/ERR_|Failed to load|font/i.test(e.message)) errors.push('editor: ' + e.message); });
  ok(await until(() => v(`$('load').hidden && video.readyState >= 2`), 10000), 'the editor opens with the recording'); await shot(W, 'editor');
  ok(await v(`document.querySelectorAll('#mods input').length === ED.MODS.length && $('save').disabled`), 'every overlay mod has a switch; nothing to save yet');
  // ---- play, split, cut, speed, zoom, text, undo ----
  await v(`start(); 1`); await sleep(1000); await v(`stop(); 1`); const t1 = await v('T'); ok(t1 > 400 && t1 < 1600, 'it plays: ' + Math.round(t1) + ' ms after a second');
  await v(`go(1000); split(); go(2000); split(); sel = 1; paint(); remove(); 1`);
  ok(await v(`edit.pieces.length === 2 && Math.abs(ED.total(edit) - info.durMs + 1000) < 50`), 'split twice and the middle deleted: a second shorter');
  await v(`sel = 1; $('speed').value = '0.5'; $('speed').onchange({ target: $('speed') }); $('zoom').value = 2; $('zoom').oninput(); $('zoom').onchange(); addText(); $('tText').value = 'NICE KILL'; $('tText').oninput(); $('tText').onchange(); edit.texts[0].from = 1200; edit.texts[0].to = 4000; T = 2000; paint(); 1`);
  await shot(W, 'editor-edited');
  await v(`step(past, future); step(past, future); 1`); ok(await v(`edit.texts.length === 0 && edit.pieces[1].zoom === 2`), 'undo'); await v(`step(future, past); step(future, past); edit.texts[0].from = 1200; edit.texts[0].to = 4000; paint(); 1`); ok(await v(`edit.texts[0].text === 'NICE KILL'`), 'redo');
  // trimming with the pointer
  const h = await v(`(() => { const r = document.querySelector('.piece i').getBoundingClientRect(); return [r.x + 4, r.y + 20, $('track').getBoundingClientRect().width]; })()`), len = await v('ED.total(edit)');
  const px = Math.round(300 / len * h[2]), send = (type, x) => W.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(h[1]), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] });
  send('mouseDown', h[0]); await sleep(60); send('mouseMove', h[0] + px / 2); await sleep(60); send('mouseMove', h[0] + px); await sleep(60); send('mouseUp', h[0] + px); await sleep(150);
  const from = await v('edit.pieces[0].from'); ok(Math.abs(from - 300) < 60, 'dragging an edge trims it: starts at ' + from + ' ms');
  // ---- playback goes over the cut ----
  await v(`go(400); start(); 1`); await sleep(900); const over = await v(`[T, video.currentTime * 1000, video.playbackRate]`); await v('stop(); 1');
  ok(over[1] > 1990 && over[2] === 0.5, 'playing jumps over the cut and changes speed: ' + over.map(Math.round).join());
  // ---- save as video ----
  const r0 = await v(`ce.save(edit)`); ok(r0 && /Leave your match/.test(r0.error), 'not while a match runs'); await js(game(), `document.body.classList.remove('inGame'); document.getElementById('mainMenu').style.display = 'block'; 1`); await sleep(1500);
  const n0 = index().length, want = await v('ED.total(edit)'); let r = await v(`ce.save(edit)`);
  ok(r && r.ok, 'the edit is saved: ' + JSON.stringify(r)); const e1 = index().find((x) => /edited/.test(x.title));
  if (e1) { const f = path.join(dir, e1.file), p = probe(f), s = p.streams[0]; ok(s.codec_name === 'h264' && s.width === c.w && Math.abs(+p.format.duration * 1000 - want) < 80 && index().length === n0 + 1, `H.264 ${s.width}x${s.height}, ${p.packets.length} frames, ${(+p.format.duration).toFixed(2)} s for ${(want / 1000).toFixed(2)} s`);
    ok(execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).length === 0, 'it decodes without errors'); const a = still(f, 0.9, 'video-no-text'), b = still(f, 2, 'video-text'); ok(differ(a, b) > 0.02, 'the text is in it from its start on'); }
  ok(fs.existsSync(path.join(dir, c.file)), 'the original is still there');
  // ---- choose mods ----
  await v(`edit = ED.whole(info.durMs); edit.mods = ED.modsOf(cfg); past = []; T = 3000; txt = -1; $('source').children[1].click(); 1`);
  ok(await until(() => v(`stageState === 'loaded'`), 15000), 'the redrawn clip opens'); await sleep(1500); const base = await shot(W, 'editor-redraw');
  const seen = [];
  for (const id of await v(`ED.MODS.map((m) => m.id)`)) { await v(`document.querySelector('#mods input[data-id="${id}"]').click(); 1`); await sleep(500); const a = (await W.webContents.capturePage()).toBitmap(), k = await v(`(() => { const r = shot.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom, innerWidth].map(Math.round); })()`);
    await v(`document.querySelector('#mods input[data-id="${id}"]').click(); 1`); await sleep(500); const b = (await W.webContents.capturePage()).toBitmap(); let n = 0; for (let y = k[1]; y < k[3]; y++) for (let x = k[0]; x < k[2]; x++) { const i = (y * k[4] + x) * 4; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; } seen.push(id + ' ' + n); }
  console.log('     pixels each switch changes at 3.0 s: ' + seen.join(', '));
  for (const id of ['names', 'bars', 'hp', 'ks', 'hb', 'rings', 'xp']) ok(Number(seen.find((s) => s.startsWith(id + ' ')).split(' ')[1]) > 40, `switching ${id} changes the picture`);
  ok(await v(`document.querySelector('#mods input[data-id="slots"]').disabled && edit.mods.slots`), 'counts on the item bar stay when there is no clean video'); { const a = E.parse(require('../../src/replay/compact').unpackFile(fs.readFileSync(mmr))).flatMap((q) => q.strings), hud = a.filter((q) => q.startsWith('["hud"')).pop(); ok(a.filter((q) => q.startsWith('["barpic"')).length === 5 && /^\["bar",\[(1\d|2\d),/.test(a.filter((q) => q.startsWith('["bar"')).pop()), 'the slots and their pictures are in the data: ' + a.filter((q) => q.startsWith('["bar"')).pop()); ok(JSON.parse(hud)[1].some((q) => q[2] < 100 && q[1] > 420 && q[1] < 460), 'the age text has its own place'); }
  await v(`for (const id of ['hb', 'rings', 'xp']) edit.mods[id] = true; edit.mods.ks = false; edit.pieces[0].to = 4000; sendMods(); paint(); 1`); await sleep(500); await shot(W, 'editor-mods');
  // a mod taken out: the video keeps playing under it
  await v(`edit.mods = { ...was, dmg: false, bars: false }; edit.pieces[0].to = info.durMs; sendMods(); paint(); go(500); window.mended = 0; { const f = mend; mend = (h) => { if (h) mended++; f(h); }; } start(); 1`); await sleep(2000); const ran = await v(`[T, mended, stageState]`); await v(`stop(); 1`); await sleep(300); await shot(W, 'editor-out'); ok(ran[0] > 1500 && ran[1] > 3, 'with mods taken out it plays: ' + ran.join());
  await v(`edit.mods = { ...was, xp: true, dmg: false }; edit.pieces[0].to = 4000; sendMods(); paint(); 1`); await sleep(300);
  r = await v(`ce.save(edit)`); ok(r && r.ok, 'the redrawn clip is saved: ' + JSON.stringify(r));
  const e2 = index().filter((x) => /edited/.test(x.title)).pop();
  if (e2 && e2 !== e1) { const f = path.join(dir, e2.file), p = probe(f); ok(Math.abs(+p.format.duration - 4) < 0.05 && p.packets.length === 240, `${p.packets.length} frames, ${(+p.format.duration).toFixed(2)} s at 60 a second`); const a = still(f, 1, 'redrawn-1s'), b = still(f, 3, 'redrawn-3s'); ok(differ(a, b) > 0.002, 'the picture moves'); }
  // ---- a clip with a clean video: here a plain teal one, so what isn't drawn over it is plain teal ----
  {
    const off = 40, file = path.join(dir, c.id + '.clean.mp4'), before = { ...lib.get('killclipper', c.id) };
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x108080:s=${c.w}x${c.h}:r=60:d=${(c.durMs / 1000).toFixed(2)}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-bf', '0', '-g', '60', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file]);
    lib.get('killclipper', c.id).clean = { offMs: off, w: c.w, h: c.h, fps: 60 };
    W.webContents.send('ce:open'); await until(() => v(`!!(info && info.clean) && $('load').hidden && video.readyState >= 2`), 10000);
    await v(`edit.redraw = true; edit.mods = { ...was, names: false, bars: false, dmg: false, ks: false }; paint(); go(3000); 1`); ok(await until(() => v(`stageState === 'loaded' && !$('mix').hidden`), 15000), 'a clip with a clean video: a mod taken out shows that one'); await sleep(700);
    ok(await v(`scan === null && plan().how === 'clean'`), 'nothing has to be read from it'); await shot(W, 'clean-editor');
    const teal = `(() => { const m = $('mix'), d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 16) + Math.abs(d[i + 1] - 128) + Math.abs(d[i + 2] - 128) < 60) n++; return n / (d.length / 4); })()`, t0 = await v(teal);
    ok(t0 > 0.5 && t0 < 1, `the picture is the clean one (${(t0 * 100).toFixed(0)}%), the game's own boxes are the recording's`);
    // the building counts: only on the item bar, and they come off it
    const slot = JSON.parse(E.parse(require('../../src/replay/compact').unpackFile(fs.readFileSync(mmr))).flatMap((q) => q.strings).filter((q) => q.startsWith('["bar"')).pop())[1][3], vw = game().getContentSize()[0], u = c.w / vw;
    const card = `(() => { const d = stage.contentDocument, q = d.getElementById('mmc-builds'); return !!q && q.getClientRects().length > 0 && getComputedStyle(q).display !== 'none'; })()`; ok(!await v(card), 'no list of buildings on the side');
    ok(!await v(`document.querySelector('#mods input[data-id="slots"]').disabled`), 'the counts can be taken off');
    await v(`edit.mods = { ...was, slots: false }; sendMods(); paint(); 1`); await sleep(700); await shot(W, 'clean-no-counts'); ok(!await v(card), 'and still no list');
    await v(`go(300); start(); 1`); await sleep(1800); const x = await v(`[T, pure.currentTime * 1000 + ${off} + ED.LAG - video.currentTime * 1000, pure.paused]`); await v('stop(); 1'); ok(x[0] > 900 && Math.abs(x[1]) < 150 && !x[2], 'both play together: ' + x.join());
    await v(`edit.mods = { ...was }; sendMods(); paint(); 1`); await sleep(400); ok(await v(`$('mix').hidden && plan().how === 'video'`), 'all mods back: the recording itself');
    await v(`edit.mods = { ...was, names: false, bars: false, dmg: false, ks: false, slots: false }; edit.pieces[0].to = 2500; sendMods(); paint(); 1`); await sleep(300);
    const s = await v(`ce.save(edit)`); ok(s && s.ok, 'it is saved: ' + JSON.stringify(s));
    const e3 = index().filter((q) => /edited/.test(q.title)).pop(), px = still(path.join(dir, e3.file), 1.5, 'clean-saved'); const teal3 = (X, Y) => { const i = (Math.round(Y * c.h) * c.w + Math.round(X * c.w)) * 3; return Math.abs(px[i] - 16) + Math.abs(px[i + 1] - 128) + Math.abs(px[i + 2] - 128) < 60; };
    { // each slot: nothing white (the counts' letters), the yellow of the picture's top reaches the right edge as in the picture
      const at = (x, y) => { const i = (Math.round(y * u) * c.w + Math.round(x * u)) * 3; return [px[i], px[i + 1], px[i + 2]]; }; let white = 0, off = 0;
      for (const [i, x, y] of slot) if (i > 15) { for (let a = 12; a < 64; a++) for (let b = 2; b < 24; b++) { const q = at(x + a, y + b); if (Math.min(...q) > 150) white++; } const q = at(x + 50, y + 11), z = at(x + 20, y + 13); if (Math.abs(q[0] - 241) + Math.abs(q[1] - 196) + Math.abs(q[2] - 15) > 60 || Math.abs(z[0] - 192) + Math.abs(z[1] - 57) + Math.abs(z[2] - 43) > 60) off++; }
      ok(white === 0 && off === 0, `the counts are off the saved clip's item bar (${white} light pixels, ${off} slots with a wrong picture)`); }
    let n = 0, all = 0; for (let y = 0.25; y < 0.7; y += 0.01) for (let x = 0.35; x < 0.65; x += 0.01) { all++; if (teal3(x, y)) n++; }      // (the edges are darker: vignette)
    ok(n / all > 0.93 && !teal3((slot[0][1] + 33) * u / c.w, (slot[0][2] + 50) * u / c.h), `the saved one too: ${(n / all * 100).toFixed(0)}% clean in the middle, the game's boxes over it`);
    fs.rmSync(file, { force: true }); delete lib.get('killclipper', c.id).clean; void before; await lib.remove('killclipper', e3.id); W.webContents.send('ce:open'); await until(() => v(`info && !info.clean && $('load').hidden && video.readyState >= 2`), 10000);
    await v(`edit.redraw = true; edit.mods = { ...was, xp: true, dmg: false }; edit.pieces[0].to = 4000; paint(); 1`); await until(() => v(`stageState === 'loaded'`), 15000);
  }
  // ---- another clip in the same window: nothing of the last one stays ----
  const open = (id) => js(L, `[...document.querySelector('.kc-tile[data-id="${id}"]').querySelectorAll('.kc-acts button')].find((b) => b.textContent === 'Edit').click()`), at = (id) => until(() => v(`info && info.id === '${id}' && $('load').hidden && video.readyState >= 2`), 10000);
  ok(await until(() => v(`!!scan`), 5000) && await v(`scan.then(() => !!turns)`), 'the clip was looked through once');
  if (e1 && await until(() => js(L, `!!document.querySelector('.kc-tile[data-id="${e1.id}"]')`), 6000)) {
    await v(`turns = { late: 7, flow: null, things: [[99999, 1, 5]] }; window.wasScan = scan; 1`); await open(e1.id); ok(await at(e1.id), 'a second clip opens in the same window');
    ok(await v(`turns === null && scan === null && heard === null && enough === null`), 'without what was read from the first');
    await open(c.id); await at(c.id); await v(`edit.redraw = true; edit.mods = { ...was, dmg: false }; paint(); 1`); await until(() => v(`!!scan`), 15000); await open(e1.id); await at(e1.id); await sleep(1500);
    ok(await v(`turns === null && scan === null`), 'a scan that was still running stops');
    await open(c.id); await at(c.id); await v(`edit.redraw = true; edit.mods = { ...was, dmg: false }; paint(); 1`); await until(() => v(`!!scan`), 15000); ok(await v(`scan !== wasScan && scan.then(() => !!turns && !turns.things.some((q) => q[0] === 99999))`), 'the first one again: looked through anew');
    await v(`edit.mods = { ...was, xp: true, dmg: false }; edit.pieces[0].to = 4000; sendMods(); paint(); 1`); await sleep(300);
  }
  // ---- cancel; moving and deleting the clip ----
  setTimeout(() => v(`ce.cancel(); 1`), 2500); r = await v(`ce.save(edit)`); ok(r && r.cancelled && !fs.readdirSync(dir).some((f) => /^edit-/.test(f)), 'cancel leaves nothing behind');
  W.setContentSize(900, 600); await sleep(400); await shot(W, 'editor-small'); ok(await v(`document.querySelector('.ctl').scrollWidth <= document.querySelector('.ctl').clientWidth`), 'the controls fit the smallest window');
  await js(L, `mmc.clips('move', 'killclipper', '${c.id}')`); ok(fs.existsSync(path.join(data, 'clips', 'saved', c.id + '.mmr')), 'moved to Saved: its match data goes along');
  W.close(); await js(L, `mmc.clips('delete', 'saved', '${c.id}')`); ok(!fs.existsSync(path.join(data, 'clips', 'saved', c.id + '.mmr')), 'deleted: its match data too');
  ok(!errors.length, 'no errors ' + errors.join(' | ').slice(0, 800));
}
app.whenReady().then(main).catch((e) => ok(false, e.stack)).finally(() => { console.log(log().filter((l) => /editor|match data|fail/i.test(l)).join('\n')); console.log(fails ? fails + ' FAILED' : 'all passed'); app.exit(fails ? 1 : 0); });
