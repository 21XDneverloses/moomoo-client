// The Gallery in the real app (src/main.js with its own data folder), driven
// like a person: every button, slow / broken / missing downloads, closing the
// launcher halfway, using a pack while the game runs. moomoo.io itself is a
// small stand-in page, so no real server is touched.
//   NODE_PATH=$(npm root -g) xvfb-run -a node test/gallery-app.js
//   MMC_SHOT_DIR=<folder> for screenshots
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const { _electron } = require('playwright');
const ROOT = path.join(__dirname, '..'), B = path.join(ROOT, 'src/gallery'), SHOT = process.env.MMC_SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-galapp-'));

// the online gallery: the bundled packs under other names, some of them trouble
const own = JSON.parse(fs.readFileSync(path.join(B, 'index.json'), 'utf8')).packs;
const frost = own.find((p) => p.id === 'frost'), zip = fs.readFileSync(path.join(B, frost.file)), cov = fs.readFileSync(path.join(B, frost.cover));
const site = {}; let listMode = 'ok';
const add = (id, name, handler, over) => { const e = { ...frost, id, name, author: 'Some Player', license: 'CC BY 4.0', about: 'A test pack.', file: `packs/${id}-1.zip`, cover: `covers/${id}-1.png`, ...over }; site[e.file] = handler || zip; site[e.cover] = cov; return e; };
const slowly = (every, step) => (_q, s) => { s.writeHead(200, { 'content-length': zip.length }); let i = 0; const t = setInterval(() => { s.write(zip.subarray(i, i + step)); i += step; if (i >= zip.length) { clearInterval(t); s.end(); } }, every); s.on('close', () => clearInterval(t)); };
const online = [add('glacier', 'Glacier'), add('slow-pack', 'Slow Pack', slowly(100, 25000)), add('broken-pack', 'Broken Pack', Buffer.from('nope')),
  add('long-one', 'A Very Long Name For A Pack Yes It', null, { author: 'Somebody With A Really Long Name', about: 'Words '.repeat(40).trim() + ' <img src=x onerror=alert(1)>' }),
  add('no-cover', 'No Cover')];
delete site['covers/no-cover-1.png'];
const srv = http.createServer((q, s) => {
  const p = q.url.slice(1);
  if (p === 'index.json') { if (listMode === 'off') return q.socket.destroy(); return s.end(JSON.stringify({ v: 1, packs: online })); }
  const x = site[p]; if (typeof x === 'function') return x(q, s); if (!x) { s.statusCode = 404; return s.end(); } s.end(x);
});

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ texturePacks: true, texturePack: 'MooMoo Client', showLauncher: true, fpsCap: 144, autoUpdate: false }));   // settings from an older version
  const app = await _electron.launch({ executablePath: path.join(ROOT, 'node_modules/electron/dist/electron'), args: ['--no-sandbox', '--js-flags=--expose-gc', ROOT], cwd: ROOT,
    env: { ...process.env, MMC_USER_DATA: DATA, MMC_GALLERY_URL: `http://127.0.0.1:${srv.address().port}/`, MMC_ALLOW_NET: '' } });
  const errors = [];
  const watch = (w) => { w.on('pageerror', (e) => errors.push(w.url() + ' ' + e.message)); w.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(w.url() + ' ' + m.text()); }); };
  app.on('window', watch);
  let win = await app.firstWindow(); watch(win);
  await win.waitForFunction(() => document.getElementById('sideVer').textContent);
  const shot = async (n, w) => { if (SHOT) await (w || win).screenshot({ path: path.join(SHOT, n + '.png') }); };
  const cfg = () => win.evaluate(() => mmc.settings());
  const card = (id) => win.locator(`.gal-card[data-id="${id}"]`);
  const b = (id, t) => card(id).locator('.gal-acts button', { hasText: t });
  const open = async () => { await win.click('.nav[data-page="textures"]'); await win.click('#texTabs [data-v="gallery"]'); await win.waitForSelector('.gal-card'); };

  await win.click('.nav[data-page="textures"]'); await win.waitForSelector('.tx-tile');
  await shot('1-my-packs');
  ok(!(await win.isVisible('#texGallery')) && (await win.isVisible('#texMgr')), 'Textures opens on My packs, as before');
  await open(); await win.waitForSelector('.gal-card[data-id="glacier"]');
  await wait(700); await shot('2-gallery');
  ok(await win.locator('.gal-card').count() === own.length + online.length, 'bundled and online packs are listed');
  ok(await win.evaluate(() => [...document.querySelectorAll('.gal-pic img:not([hidden])')].every((i) => i.naturalWidth > 100)), 'covers are drawn');
  ok((await cfg()).texturePack === 'MooMoo Client', 'opening the gallery changes no setting');
  // long text stays inside its card, nothing scrolls sideways, markup is text
  ok(await win.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth && !document.querySelector('.gal-text img') && [...document.querySelectorAll('.gal-card')].every((c) => c.scrollWidth <= c.clientWidth); }), 'long names fit; text from the list is never markup');
  // chips and search
  for (const k of ['hats', 'weapons', 'items', 'accessories', 'all']) { await win.click(`.gal .kc-chip[data-k="${k}"]`); await wait(60); }
  await win.click('.gal .kc-chip[data-k="hats"]');
  ok(await win.locator('.gal-card').count() === 1, 'the Hats filter');
  await win.click('.gal .kc-chip[data-k="all"]');
  await win.fill('.gal-find', 'EMBER'); ok(await win.locator('.gal-card').count() === 1, 'search by name');
  await win.fill('.gal-find', 'zzz'); ok(/No packs match/.test(await win.textContent('.gal-grid')), 'nothing found says so'); await shot('3-no-match');
  await win.fill('.gal-find', '');
  // preview
  await card('ember').locator('.gal-pic').click(); await win.waitForSelector('.gal-tile'); await wait(300); await shot('4-preview');
  ok(await win.locator('.gal-tile').count() === 105 && await win.evaluate(() => [...document.querySelectorAll('.gal-tile img')].every((i) => i.complete && i.naturalWidth > 0)), 'preview shows every texture');
  await win.keyboard.press('Escape'); ok(!(await win.isVisible('.gal-view')), 'Escape closes it');
  await card('ember').locator('.gal-pic').click(); await win.waitForSelector('.gal-tile'); await win.locator('.gal-view:not([hidden]) .gal-vhead button', { hasText: 'Close' }).click();
  ok(await win.locator('.gal-tile').count() === 0, 'Close takes the pictures out of memory');
  await card('broken-pack').locator('.gal-pic').click(); await win.waitForSelector('.gal-wait .bad'); await shot('5-preview-broken');
  await win.click('.gal-wait button'); await wait(300);
  ok(/came out broken/.test(await win.textContent('.gal-wait')), 'a broken pack: said in the preview, Try again works'); await win.mouse.click(5, 300);
  ok(!(await win.isVisible('.gal-view')), 'a click beside it closes it');
  await card('slow-pack').locator('.gal-pic').click(); await wait(400); await win.keyboard.press('Escape'); await wait(300);
  ok(await b('slow-pack', 'Install').isEnabled(), 'closing a preview that is still loading stops it');
  // install from the preview
  await card('ember').locator('.gal-pic').click(); await win.waitForSelector('.gal-tile'); await win.locator('.gal-vact button', { hasText: 'Install' }).click();
  await win.waitForSelector('.gal-vact button:has-text("Use")'); await shot('6-preview-installed'); await win.keyboard.press('Escape');
  ok((await cfg()).texturePack === 'MooMoo Client', 'installing doesn\'t change the game\'s look');
  // install, progress, cancel, broken
  await b('glacier', 'Install').click(); await b('glacier', 'Use').waitFor();
  await b('slow-pack', 'Install').click(); await win.waitForFunction(() => /Installing [1-9]/.test(document.querySelector('.gal-card[data-id="slow-pack"] .gal-acts').textContent));
  await b('slow-pack', 'Installing').scrollIntoViewIfNeeded(); await shot('7-installing');
  await b('slow-pack', 'Cancel').click(); await b('slow-pack', 'Install').waitFor(); await wait(300);
  ok(!fs.existsSync(path.join(DATA, 'texture-packs/Slow Pack')), 'Cancel stops it, nothing is installed');
  await b('broken-pack', 'Install').click(); await card('broken-pack').locator('.gal-note.bad').waitFor(); await shot('8-install-failed');
  ok(/came out broken/.test(await card('broken-pack').locator('.gal-note').textContent()), 'a failed install says why on its card');

  // the game: a stand-in page
  await app.evaluate(({ session }) => { session.defaultSession.protocol.handle('https', (req) => {
    const u = new URL(req.url);
    if (/(^|\.)moomoo\.io$/.test(u.hostname) && u.pathname === '/') return new Response('<!doctype html><title>game</title><body style="background:#768f5a"><div id="mainMenu"></div><canvas id="gameCanvas"></canvas>', { headers: { 'content-type': 'text/html' } });
    return new Response('', { status: 404 });
  }); });
  const gameP = app.waitForEvent('window', { timeout: 20000 });
  await win.click('.nav[data-page="home"]'); await win.click('#play');
  const game = await gameP; await game.waitForLoadState('domcontentloaded'); await wait(1500);
  const launchers = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL(), w.isVisible()]));
  console.log('     windows ' + JSON.stringify(await launchers()));
  await game.evaluate(() => { window.__tex = []; addEventListener('message', (e) => { if (e.data && e.data.__mmc === 'tex') window.__tex.push([Object.keys(e.data.files || {}).length, !!e.data.all]); }); window.__same = 1; });
  // the launcher closes when the game starts; open it again like the in-game "Open library" button does
  const next = app.waitForEvent('window');
  await app.evaluate(({ ipcMain, BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; ipcMain.emit('rp:library', { sender: w.webContents }); });
  win = await next; await win.waitForFunction(() => document.getElementById('sideVer').textContent);
  await open();
  await b('ember', 'Use').click(); await b('ember', 'In use').waitFor(); await wait(300); await shot('9-in-use');
  ok(JSON.stringify(await game.evaluate(() => window.__tex)) === '[[105,true]]' && await game.evaluate(() => window.__same) === 1, 'Use: the running game gets the whole pack, no reload');
  ok((await cfg()).texturePack === 'Ember' && await b('ember', 'In use').isDisabled(), 'In use');
  // quick switching
  for (let i = 0; i < 12; i++) { await b(i % 2 ? 'ember' : 'glacier', 'Use').click(); await b(i % 2 ? 'ember' : 'glacier', 'In use').waitFor(); }
  const last = await game.evaluate(() => window.__tex);
  ok(last.length === 13 && (await cfg()).texturePack === 'Ember', 'switching back and forth quickly ends on the last one');
  ok(!/Using/.test(await card('glacier').textContent()), 'only the pack in use says so');
  // My packs knows it; removing the one in use
  await win.click('#texTabs [data-v="mine"]'); await wait(400); await shot('10-my-packs-after');
  ok(await win.evaluate(() => document.querySelector('.tx-top select').value) === 'Ember', 'it is picked in My packs too');
  await win.selectOption('.tx-top select', 'MooMoo Client'); await wait(400); await win.click('#texTabs [data-v="gallery"]');
  await b('ember', 'Use').waitFor(); ok(true, 'picking another pack in My packs shows in the gallery'); await b('ember', 'Use').click(); await b('ember', 'In use').waitFor();
  await b('ember', 'Remove').click(); ok(await b('ember', 'Sure?').isVisible(), 'Remove asks first');
  await wait(3300); ok(await b('ember', 'Remove').isVisible() && fs.existsSync(path.join(DATA, 'texture-packs/Ember')), 'and forgets it after 3 s');
  await b('ember', 'Remove').click(); await b('ember', 'Sure?').click(); await b('ember', 'Install').waitFor(); await wait(200);
  ok(!fs.existsSync(path.join(DATA, 'texture-packs/Ember')) && (await cfg()).texturePack === '' && (await game.evaluate(() => window.__tex.pop()))[0] === 0, 'removed: the game goes back to its own textures, live');
  await win.click('.gal .kc-chip[data-k="installed"]'); await wait(200); ok(await win.locator('.gal-card').count() === 1, 'the Installed filter'); await shot('11-installed'); await win.click('.gal .kc-chip[data-k="all"]');
  // launcher hidden / closed while something downloads
  await b('slow-pack', 'Install').click(); await wait(300);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => /launcher\/index\.html/.test(x.webContents.getURL())); w.destroy(); });
  for (let i = 0; i < 80 && !fs.existsSync(path.join(DATA, 'texture-packs/Slow Pack')); i++) await wait(100);
  ok(fs.existsSync(path.join(DATA, 'texture-packs/Slow Pack/gallery.json')), 'closing the launcher halfway: the install finishes');
  ok(await game.evaluate(() => window.__same) === 1 && !fs.readdirSync(path.join(DATA, 'texture-packs')).some((f) => f.startsWith('.gallery-tmp')), 'the game kept running, nothing left over');
  await app.close();

  // ---- next start, no internet, light theme, small window ----
  listMode = 'off';
  fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')), themeOn: false }));
  const app2 = await _electron.launch({ executablePath: path.join(ROOT, 'node_modules/electron/dist/electron'), args: ['--no-sandbox', '--js-flags=--expose-gc', ROOT], cwd: ROOT, env: { ...process.env, MMC_USER_DATA: DATA, MMC_GALLERY_URL: `http://127.0.0.1:${srv.address().port}/` } });
  app2.on('window', watch); win = await app2.firstWindow(); watch(win);
  await win.waitForFunction(() => document.getElementById('sideVer').textContent); await open(); await win.waitForSelector('.gal-net:not([hidden])'); await wait(500); await shot('12-offline-light');
  ok(/Couldn't reach/.test(await win.textContent('.gal-net')) && await card('glacier').isVisible() && await b('slow-pack', 'Use').isVisible(), 'without internet: said so, the last list and the installed packs are there');
  await b('no-cover', 'Install').click(); await wait(500);
  listMode = 'ok'; await win.locator('.gal-top button', { hasText: 'Refresh' }).click(); await win.waitForSelector('.gal-net', { state: 'hidden' }); ok(true, 'Refresh when it is back clears the note');
  await app2.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setMinimumSize(300, 300); w.setSize(720, 560); }); await wait(500); await shot('13-small-window');
  ok(await win.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth; }), 'a small window still fits');
  await card('frost').locator('.gal-pic').click(); await win.waitForSelector('.gal-tile'); await wait(300); await shot('14-small-preview');
  await win.keyboard.press('Escape');
  // memory: 40 previews leave nothing behind
  const heap = async () => { await win.evaluate(() => 0); return app2.evaluate(() => { global.gc(); global.gc(); const m = process.memoryUsage(); return m.external + m.heapUsed; }); };   // what is left after a clean-up
  const nodes = () => win.evaluate(() => document.querySelectorAll('*').length);
  const h0 = await heap(), n0 = await nodes();
  for (let i = 0; i < 40; i++) { await card('frost').locator('.gal-pic').click(); await win.waitForSelector('.gal-tile'); await win.keyboard.press('Escape'); await win.waitForSelector('.gal-tile', { state: 'detached' }); }
  await wait(1500);
  const h1 = await heap(), n1 = await nodes();
  ok(n1 === n0 && h1 - h0 < 40e6, `40 previews: page the same size (${n0} -> ${n1}), main process ${(h0 / 1e6).toFixed(0)} -> ${(h1 / 1e6).toFixed(0)} MB`);
  await app2.close();
  ok(!errors.length, 'no errors in any window' + (errors.length ? '\n     ' + errors.join('\n     ') : ''));
  srv.closeAllConnections(); srv.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
