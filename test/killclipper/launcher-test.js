// The Clips page with the real app behind it (src/main.js): two libraries on
// disk, thumbnails, sort, filters, play, rename, move, delete.
//   xvfb-run -a npx electron --no-sandbox test/killclipper/launcher-test.js [shot-dir]      (needs ffmpeg)
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync, spawn } = require('child_process');
const { createLibrary } = require('../../src/killclipper/library');
let fails = 0;
const SEED = process.argv[2] === '--seed';            // the clips are made by plain node, before the app loads
const data = SEED ? process.argv[3] : fs.mkdtempSync(path.join(os.tmpdir(), 'kc-ui-'));
const shots = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));
process.env.MMC_USER_DATA = data;
const CONVERT = process.env.KC_CONVERT === '1';    // only the H.265 -> H.264 copy (software encoder)
if (CONVERT) process.env.MMC_KC_SOFTWARE_TEST = '1';
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) return null; await sleep(80); } };

async function seed() {
  const lib = createLibrary(path.join(data, 'clips')); lib.list();
  const now = Date.now(), D = lib.dir('killclipper');
  const list = [
    { type: 'kill', method: 'Insta', weapon: 'Katana + Musket', victim: 'bob', streak: 4, kills: 1, title: 'Insta on bob', at: now - 6e5, matchMs: 754000 },
    { type: 'kill', method: 'Boost Spike', weapon: 'Spinning Spikes', victim: '<img src=x onerror=alert(1)>', streak: 2, kills: 1, title: 'Boost Spike on <img src=x onerror=alert(1)>', at: now - 5e5, matchMs: 91000 },
    { type: 'kill', method: 'Bow', weapon: 'Hunting Bow', victim: 'ann', streak: 7, kills: 3, title: '3 kills', at: now - 4e5, matchMs: 1500000, events: [{ type: 'kill', atMs: 900, method: 'Bow', weapon: 'Hunting Bow' }, { type: 'kill', atMs: 1200, method: 'Trap', weapon: 'Polearm' }] },
    { type: 'death', method: 'Melee', weapon: 'Polearm', killer: 'zed', title: 'Killed by zed', at: now - 3e5, matchMs: 60000 },
    { type: 'manual', title: 'Saved clip', at: now - 2e5, matchMs: 300000 },
    { type: 'session', title: 'Session Dec 22, 4:10 AM', kills: 5, at: now - 9e5 },
  ];
  for (const [i, c] of list.entries()) {
    const f = path.join(D, `c${i}.mp4`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=640x360:r=30:d=2,hue=h=${i * 60}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', f]);
    await lib.add({ map: 'moomoo.io · Grassland', durMs: 2000, atMs: 1500, w: 640, h: 360, fps: 30, codec: i === 3 ? 'H.265' : 'H.264', events: [], ...c }, f, fs.statSync(f).size);
  }
  await sleep(300);
}
function run() {
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ showLauncher: true, autoUpdate: false, blockAds: false, discordPresence: false, showOnlineCount: false, fpsUnlock: false }));
execFileSync('node', [__filename, '--seed', data], { stdio: 'inherit' });
const hostLog = path.join(data, 'host.txt');
const host = spawn('node', [path.join(__dirname, 'share-host.js'), data], { stdio: 'inherit' });     // stands in for catbox.moe: nothing leaves this computer
while (!fs.existsSync(hostLog) || !fs.readFileSync(hostLog, 'utf8')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
process.env.MMC_SHARE_URL = fs.readFileSync(hostLog, 'utf8');
process.on('exit', () => host.kill());
const { app, BrowserWindow, shell, ipcMain, clipboard } = require('electron');
require('../../src/main.js');
app.whenReady().then(async () => {
  const win = await until(() => { const w = BrowserWindow.getAllWindows().find((x) => /launcher\/index\.html/.test(x.webContents.getURL())); return w && !w.webContents.isLoading() && w; }, 15000);
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_d, cb) => cb({ cancel: true }));
  win.webContents.on('console-message', (_e, l, m) => { if (!/ERR_BLOCKED|Failed to load resource/.test(m)) console.log('page:', m); });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, name + '.png'), (await win.webContents.capturePage()).toPNG()); } };
  const titles = () => js(`[...document.querySelectorAll('.kc-tile .kc-title')].map((t) => t.textContent)`);
  const chip = (label) => js(`[...document.querySelectorAll('.kc-chip')].find((c) => c.firstChild.textContent === ${JSON.stringify(label)}).click()`);
  const press = (title, label) => js(`[...[...document.querySelectorAll('.kc-tile')].find((t) => t.querySelector('.kc-title').textContent === ${JSON.stringify(title)}).querySelectorAll('.kc-acts button')].find((b) => b.textContent === ${JSON.stringify(label)}).click()`);
  let shown = ''; shell.showItemInFolder = (f) => { shown = f; };
  await js(`document.querySelector('.nav[data-page="clips"]').click()`);
  ok(await until(async () => (await titles()).length === 6, 5000), 'six clips listed: ' + JSON.stringify(await titles()));
  ok((await titles())[0] === 'Saved clip' && (await titles())[5].startsWith('Session'), 'newest first');
  ok(!(await js(`document.querySelectorAll('.kc-tile img[src="x"]').length`)), 'a player name with HTML in it is only text');
  ok(await until(() => js(`[...document.querySelectorAll('.kc-pic img')].every((i) => !i.hidden && i.naturalWidth > 100)`), 20000), 'every clip has a thumbnail');
  ok(fs.readdirSync(path.join(data, 'clips', 'killclipper')).filter((f) => /\.jpg$/.test(f)).length === 6, 'thumbnails are kept on disk');
  await shot('clips-grid');
  await js(`kcSort.value = 'streak'; kcSort.onchange({ target: kcSort })`); ok((await titles())[0] === '3 kills' && (await titles())[1] === 'Insta on bob', 'sort: longest kill streak');
  await js(`kcSort.value = 'weapon'; kcSort.onchange({ target: kcSort })`); ok((await titles())[0] === '3 kills' && (await titles())[1] === 'Insta on bob' && /Killed by zed/.test((await titles())[2]), 'sort: weapon: ' + JSON.stringify(await titles()));
  await chip('Polearm'); ok((await titles()).sort().join() === '3 kills,Killed by zed', 'filter Polearm (also a second kill inside a clip)');
  await chip('Deaths'); ok((await titles()).join() === 'Killed by zed', 'filters combine: Deaths + Polearm');
  await chip('All'); ok((await titles()).length === 6, 'All clears the filters');
  // play
  await js(`[...document.querySelectorAll('.kc-pic')][0].click()`);
  ok(await until(() => js(`(() => { const v = document.querySelector('#kcPlayer video'); return !document.getElementById('kcPlayer').hidden && v.currentTime > 0.3 && v.videoWidth === 640; })()`), 6000), 'plays in the launcher');
  ok(await js(`new Promise((r) => { const v = document.querySelector('#kcPlayer video'); v.pause(); v.addEventListener('seeked', () => r(Math.abs(v.currentTime - 1.2) < 0.05), { once: true }); v.currentTime = 1.2; })`), 'seeking works');
  await shot('clips-player');
  await js(`document.querySelector('.kc-next').click()`); ok(await js(`document.querySelector('.kc-pt').textContent`) === (await titles())[1], 'Next plays the next one');
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await sleep(200); ok(await js(`document.getElementById('kcPlayer').hidden`), 'Escape closes the player');
  // rename with real keys, move, show, delete
  await press('Insta on bob', 'Rename'); await win.webContents.insertText('Best insta: "ever"'); win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); await sleep(400);
  ok((await titles()).includes('Best insta: "ever"') && fs.readdirSync(path.join(data, 'clips', 'killclipper')).some((f) => /^Best insta/.test(f)), 'rename changes the title and the file');
  await press('Best insta: "ever"', 'Keep in Saved'); await sleep(500);
  ok(!(await titles()).includes('Best insta: "ever"'), 'moved away from Killclipper');
  await js(`document.querySelector('#kcLib [data-v=saved]').click()`); ok((await titles()).join() === 'Best insta: "ever"', 'it is in Saved');
  ok(await until(() => js(`(() => { const i = document.querySelector('.kc-pic img'); return !i.hidden && i.naturalWidth > 100; })()`), 5000), 'with its thumbnail'); await shot('clips-saved');
  await press('Best insta: "ever"', 'Show file'); await sleep(150); ok(/saved.*Best insta/.test(shown), 'show file: ' + shown);
  await press('Best insta: "ever"', 'To Killclipper'); await sleep(400); await js(`document.querySelector('#kcLib [data-v=killclipper]').click()`); ok((await titles()).length === 6, 'and back');
  await press('Saved clip', 'Delete'); ok((await titles()).length === 6, 'delete asks first'); await press('Saved clip', 'Delete it?'); await sleep(400); ok((await titles()).length === 5, 'then deletes');
  // share
  const shareOne = async (title) => { clipboard.writeText('-'); await press(title, 'Share link'); await sleep(300); ok(!fs.existsSync(path.join(data, 'got.json')) && /can't be taken back/.test(await js(`kcMsg.textContent`)), 'share asks first, nothing sent yet'); await press(title, 'Upload it?'); await until(async () => /^http.*\.mp4$/.test(await clipboard.readText()), 25000); return clipboard.readText(); };
  if (CONVERT) {
    const u2 = await shareOne('Killed by zed');
    if (ok(u2 !== '-', 'an H.265 clip is shared as an H.264 copy: ' + u2)) {
      const f = path.join(data, 'got.mp4'); fs.writeFileSync(f, Buffer.from(await (await fetch(u2)).arrayBuffer()));
      const pr = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,nb_read_frames,duration', '-of', 'csv=p=0', f]).toString().trim(); ok(/^h264,2\.0\d+,60$/.test(pr), 'the copy has every frame and the same length: ' + pr);
    }
    return;
  }
  const u = await shareOne('3 kills');
  if (ok(u !== '-', 'share: link copied ' + u)) {
    const got = JSON.parse(fs.readFileSync(path.join(data, 'got.json'), 'utf8')), sent = Buffer.from(await (await fetch(u)).arrayBuffer());
    const file = fs.readdirSync(path.join(data, 'clips', 'killclipper')).find((f) => /^c2/.test(f));
    ok(sent.equals(fs.readFileSync(path.join(data, 'clips', 'killclipper', file))), 'the uploaded video is the clip, byte for byte');
    ok(got.fields.join() === 'reqtype=fileupload,fileToUpload=clip.mp4' && !/kills|ann|Bow/.test(JSON.stringify(got)), 'only the video is sent, no names: ' + JSON.stringify(got));
    await until(() => js(`[...document.querySelectorAll('.kc-acts button')].some((b) => b.textContent === 'Copy link')`), 3000); await shot('clips-shared');
    clipboard.writeText('-'); await press('3 kills', 'Copy link'); await until(async () => (await clipboard.readText()) === u, 3000); ok((await clipboard.readText()) === u && JSON.parse(fs.readFileSync(path.join(data, 'got.json'))).n === 1, 'Copy link copies it again without a second upload (' + await clipboard.readText() + ', ' + await js('kcMsg.textContent') + ')');
  }
  // settings
  await js(`kcMore.click()`); await js(`(() => { const s = document.querySelector('[data-kc=kcLength]'); s.value = '60'; s.onchange(); const r = document.querySelector('[data-kc=kcRes]'); r.value = '720'; r.onchange(); })()`); await sleep(500);
  const c = JSON.parse(fs.readFileSync(path.join(data, 'config.json'))); ok(c.kcLength === 60 && c.kcRes === '720', 'settings are saved'); await shot('clips-settings');
  await js(`kcOn.click()`);
  ok(await until(() => js(`/No hardware video encoder/.test(kcStatus.textContent) && !kcOn.classList.contains('on')`), 15000), 'no encoder here: switches itself off and says why');
  await shot('clips-unsupported');
  await js(`document.querySelector('.nav[data-page="home"]').click()`); ipcMain.emit('kc:open-library', { sender: win.webContents }); await sleep(300);
  ok(await js(`document.getElementById('page-clips').classList.contains('active')`), 'Open Library in the game opens this page');
}).catch((e) => { console.log('FAIL ' + e.stack); fails++; }).then(() => { console.log(fails ? fails + ' FAILED' : 'all passed'); fs.rmSync(data, { recursive: true, force: true }); app.exit(fails ? 1 : 0); });
}
if (SEED) seed(); else run();
