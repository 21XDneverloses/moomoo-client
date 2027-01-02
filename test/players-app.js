// Sharing a texture pack in the real app, against a local copy of the players' server:
// share, check, approve, install, report, turn down.
//   WRANGLER=<folder with wrangler> NODE_PATH=$(npm root -g) xvfb-run -a node test/players-app.js   (MMC_SHOT_DIR for screenshots)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { _electron } = require('playwright'), { start, KEY } = require('./players-server');
const ROOT = path.join(__dirname, '..'), SHOT = process.env.MMC_SHOT_DIR, ART = path.join(ROOT, 'src/packs/MooMoo Client');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const S = await start(8792), errors = [];
  const list = http.createServer((q, s) => s.end(JSON.stringify({ v: 1, packs: [], players: S.base }))); await new Promise((r) => list.listen(0, '127.0.0.1', r));
  const open = async (packs) => {
    const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-plapp-'));
    for (const [n, files] of Object.entries(packs)) for (const [k, b] of Object.entries(files)) { const f = path.join(DATA, 'texture-packs', n, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }
    fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ texturePacks: true, texturePack: Object.keys(packs)[0] || 'MooMoo Client', showLauncher: true, autoUpdate: false }));
    const app = await _electron.launch({ executablePath: path.join(ROOT, 'node_modules/electron/dist/electron'), args: ['--no-sandbox', ROOT], cwd: ROOT, env: { ...process.env, MMC_USER_DATA: DATA, MMC_GALLERY_URL: `http://127.0.0.1:${list.address().port}/`, MMC_ALLOW_NET: '' } });
    const w = await app.firstWindow(); w.on('pageerror', (e) => errors.push(e.message)); w.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errors.push(m.text()); });
    await w.waitForFunction(() => document.getElementById('sideVer').textContent);
    await w.click('.nav[data-page="textures"]'); await w.click('#texTabs [data-v="gallery"]'); await w.waitForSelector('.gal-top button:has-text("Share a pack"):visible');
    return { app, w, DATA };
  };
  const shot = async (w, n) => { if (SHOT) { await w.waitForTimeout(300); await w.screenshot({ path: path.join(SHOT, n + '.png') }); } };
  const r = (f) => fs.readFileSync(path.join(ART, f));
  const jpg = fs.readFileSync(path.join(ROOT, 'test/fixtures/red.jpg'));
  const A = await open({ 'Night Blades': { 'weapons/great_axe_1.png': r('weapons/great_axe_1.png'), 'weapons/sword_1.png': r('weapons/sword_1.png'), 'hats/hat_7.png': r('hats/hat_7.png'), 'items/spikes.png': r('items/spikes.png'), 'hats/hat_6.png': jpg, 'world/tree.png': r('items/spikes.png') } });
  const B = await open({});
  let w = A.w;
  await w.click('button:has-text("Share a pack")'); await w.waitForSelector('.gal-cover canvas');
  const send = w.locator('.gal-side .btn'), fld = (n) => w.locator('.gal-field', { hasText: n }).locator('input');
  ok(await send.isDisabled(), 'Share waits for a maker name and the tick');
  ok(/5 textures\. Trees/.test(await w.textContent('.gal-side .gal-note')), 'says trees stay out');
  await fld('Maker').fill('BladeFan'); await fld('About').fill('Dark weapons with bright edges.'); await shot(w, '1-share');
  ok(await send.isDisabled(), 'still waits for the tick'); await w.click('.gal-ok input'); await send.click();
  await w.waitForSelector('.gal-mrow'); await shot(w, '2-sent');
  ok(/Waiting to be checked/.test(await w.textContent('.gal-mrow')), 'shared, waiting'); ok(await send.textContent() === 'Share new version', 'the same name again = a new version');
  await w.keyboard.press('Escape'); ok(!(await w.isVisible('.gal-share')), 'Escape closes it');
  // the checker, on B
  w = B.w; await w.click('button:has-text("Share a pack")'); await w.waitForSelector('text=no pack of your own yet'); ok(true, 'no own pack: says what to do');
  await w.click('.gal-checker summary'); await w.fill('.gal-coderow input', 'wrong'); await w.click('.gal-coderow button'); await w.waitForSelector('.gal-checker .gal-note.bad');
  await w.fill('.gal-coderow input', KEY); await w.click('.gal-coderow button'); await w.waitForSelector('.gal-checker .gal-note:not(.bad):not(:empty)'); await shot(w, '3-checker'); await w.keyboard.press('Escape');
  ok(!(await w.isVisible('.gal-card:has-text("Night Blades")')), 'a waiting pack is not among the others');
  await w.click('.kc-chip[data-k="waiting"]'); const card = w.locator('.gal-card', { hasText: 'Night Blades' }); await card.waitFor();
  await w.waitForFunction(() => [...document.querySelectorAll('.gal-pic img:not([hidden])')].some((i) => i.naturalWidth === 640)); await shot(w, '4-to-check');
  await card.locator('.gal-pic').click(); await w.waitForSelector('.gal-tile'); ok(await w.locator('.gal-tile').count() === 5 && await w.evaluate(() => [...document.querySelectorAll('.gal-tile img')].every((i) => i.naturalWidth > 0)), 'every picture is shown before approving (the JPG became a PNG)'); await shot(w, '5-check-preview');
  await w.locator('.gal-vact button', { hasText: 'Approve' }).click(); await w.waitForSelector('text=Nothing to check.'); await w.click('.kc-chip[data-k="players"]'); await card.waitFor(); await shot(w, '6-live');
  ok(await card.locator('button', { hasText: 'Take down' }).isVisible(), 'live; the checker can take it down');
  await card.locator('button', { hasText: 'Install' }).click(); await card.locator('button', { hasText: 'Use' }).click(); await card.locator('.gal-acts button', { hasText: 'In use' }).waitFor(); ok(fs.existsSync(path.join(B.DATA, 'texture-packs/Night Blades/hats/hat_7.png')), 'another player installs and uses it');
  // the maker sees it live (the server keeps its list up to half a minute, on one machine it is cleared at once)
  w = A.w; await w.click('.gal-top button:has-text("Refresh")'); await w.waitForSelector('.gal-card:has-text("Night Blades")'); await w.locator('.gal-card', { hasText: 'Night Blades' }).locator('.gal-pic').click(); await w.waitForSelector('.gal-vact button:has-text("Report")'); ok(true, 'players can report it from the preview'); await w.locator('.gal-vact button', { hasText: 'Report' }).click(); await w.locator('.gal-vact button', { hasText: 'Sure?' }).click(); await w.keyboard.press('Escape'); await w.waitForSelector('text=Reported. Thank you');
  w = B.w; await w.click('.gal-top button:has-text("Refresh")'); await w.waitForSelector('.gal-tag:has-text("1 REPORT")'); await card.locator('button', { hasText: 'Take down' }).click(); await card.locator('.gal-why').fill('Stolen art'); await shot(w, '7-take-down'); await card.locator('.gal-why').press('Enter'); await card.waitFor({ state: 'detached' });
  w = A.w; await w.click('button:has-text("Share a pack")'); await w.waitForSelector('.gal-mrow:has-text("Stolen art")'); ok(true, 'the maker sees it was taken down and why');
  await A.app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0]; b.setMinimumSize(300, 300); b.setSize(720, 560); }); await shot(w, '8-small'); ok(await w.evaluate(() => { const b = document.querySelector('.gal-share .gal-vbody'); return b.scrollWidth <= b.clientWidth; }), 'fits a small window');
  await A.app.close(); await B.app.close(); S.stop(); list.close();
  ok(!errors.length, 'no errors in the windows ' + errors.join('\n')); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
