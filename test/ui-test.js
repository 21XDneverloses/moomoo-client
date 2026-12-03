'use strict';
// Dev-only UI test (scripts/ui-test.sh): HIDDEN window, its own data folder.
// Opens the game's main menu, fakes "in a match" with CSS only (no server
// join, nothing sent), then checks / screenshots: zoom, hide leaderboard,
// client settings, Escape menu + quit confirm, HUD editor (drag + resize),
// GPU info, and FPS for MMC_UI_FPS_SECS seconds.
const fs = require('fs');
const path = require('path');

module.exports = function uiTest(getWin, app, ipcMain) {
  const dir = process.env.MMC_UI_TEST;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = {};
  (async () => {
    await wait(Number(process.env.MMC_UI_TEST_WAIT) || 9000);
    const win = getWin(), wc = win.webContents;
    const js = (code) => wc.executeJavaScript(code);
    const shot = async (name) => { if (dir) fs.writeFileSync(path.join(dir, name + '.png'), (await wc.capturePage()).toPNG()); };
    const key = async (keyCode) => { wc.sendInputEvent({ type: 'keyDown', keyCode }); await wait(30); wc.sendInputEvent({ type: 'keyUp', keyCode }); await wait(250); };
    const mouse = async (type, x, y) => { wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] }); await wait(40); };

    // MMC_UI_SEED_PIN=1: plant an old learned limit (144) the way 1.0.11 left
    // it, reload, and check the new version forgets it.
    if (process.env.MMC_UI_SEED_PIN) {
      await js(`(() => { const v = JSON.stringify({ ceiling: 144, autoFps: 144 }); localStorage.setItem('mmc_auto3', v); localStorage.setItem('mmc_auto4', v);
        localStorage.setItem('mmc_auto5', JSON.stringify({ ceiling: 144, autoFps: 144, tag: '1.0.11|vulkan|1' })); return 1; })()`);
      wc.reload();
      await wait(Number(process.env.MMC_UI_TEST_WAIT) || 9000);
    }
    res.pacerKeys = await js(`Object.keys(localStorage).filter((k) => /^mmc_auto/.test(k)).map((k) => k + '=' + localStorage.getItem(k))`);
    res.configBackend = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8')).gpuBackend;
    res.zoom = { factor: wc.getZoomFactor(), innerWidth: await js('innerWidth'), dpr: await js('devicePixelRatio') };
    res.moofoll = await js(`localStorage.getItem('moofoll')`);
    res.shop = await js(`(() => { const h = document.getElementById('storeHolder'); return { holder: !!h, css: [...document.querySelectorAll('style')].some(s => s.textContent.includes('mm-other-page')) }; })()`);
    res.leaderboard = await js(`(() => { const l = document.getElementById('leaderboard'); return l ? getComputedStyle(l).display : 'missing'; })()`);
    // Fake a match (CSS only) so the client's in-match overlays show.
    await js(`(() => { const s = document.createElement('style'); s.textContent = '#mainMenu{display:none!important}'; document.head.appendChild(s); document.body.classList.add('hud'); return 1; })()`);
    await wait(1500);
    res.modules = await js(`[...document.querySelectorAll('#mmc-stats,#mmc-net-hud,.mmks-w')].map(e => ({ id: e.id || e.className, shown: e.getClientRects().length > 0 }))`);
    await shot('1-match');

    // Escape menu, then the Quit Match question (cancelled).
    await key('Escape');
    await shot('2-esc');
    res.escOpen = true;
    wc.send('mmc:toggle-settings');
    await wait(600);
    await shot('3-settings');
    wc.send('mmc:toggle-settings');
    await wait(300);

    // HUD editor: drag the Key Grid part, resize the Stats box.
    await js(`window.postMessage({ __mmc: 'hud-edit', on: true }, '*'); 1`);
    await wait(500);
    await shot('4-hud-editor');
    const r = await js(`(() => { const f = (id) => { const e = document.querySelector('#mmc-hud-editor .fr[data-id="' + id + '"]'); return e && e.style.display !== 'none' ? e.getBoundingClientRect() : { left: 900, top: 600, width: 0, height: 0, right: 900, bottom: 600 }; }; const b = f('ks-keys'), s = f('stats');
      return { kx: b.left + b.width / 2, ky: b.top + b.height / 2, sx: s.right - 4, sy: s.bottom - 4 }; })()`);
    const z = wc.getZoomFactor();
    await mouse('mouseMove', r.kx * z, r.ky * z);
    await mouse('mouseDown', r.kx * z, r.ky * z);
    for (let i = 1; i <= 10; i++) await mouse('mouseMove', (r.kx + i * 40) * z, (r.ky + i * 25) * z);
    await mouse('mouseUp', (r.kx + 400) * z, (r.ky + 250) * z);
    await mouse('mouseMove', r.sx * z, r.sy * z);
    await mouse('mouseDown', r.sx * z, r.sy * z);
    for (let i = 1; i <= 6; i++) await mouse('mouseMove', (r.sx + i * 15) * z, (r.sy + i * 10) * z);
    await mouse('mouseUp', (r.sx + 90) * z, (r.sy + 60) * z);
    await wait(600);
    await shot('5-hud-dragged');
    await key('Escape');
    await wait(400);
    res.editingAfterEsc = await js(`!!window[Symbol.for('mmc.hudEdit')]`);
    res.layout = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8')).hudLayout;
    await shot('6-after-edit');

    // FPS in the fake match (cap from the config).
    const secs = Number(process.env.MMC_UI_FPS_SECS) || 0;
    if (secs) {
      const fps = [];
      const on = (_e, v) => fps.push(Math.round(Number(v) || 0));
      ipcMain.on('mmc:fps', on);
      await wait(secs * 1000);
      ipcMain.removeListener('mmc:fps', on);
      const steady = fps.slice(2);
      res.pacerKeysAfter = await js(`Object.keys(localStorage).filter((k) => /^mmc_auto/.test(k)).map((k) => k + '=' + localStorage.getItem(k))`);
      res.fps = { samples: fps, avg: Math.round(steady.reduce((a, b) => a + b, 0) / (steady.length || 1)), min: Math.min(...steady) };
      const m = app.getAppMetrics();
      res.cpu = m.map((x) => ({ type: x.type, cpu: Math.round(x.cpu.percentCPUUsage) }));
    }
    res.gpuLog = fs.readFileSync(path.join(app.getPath('userData'), 'diagnostics.log'), 'utf8').split('\n').filter((l) => /gpu\(|graphics /.test(l));
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(res, null, 2));
    console.log(JSON.stringify(res));
    app.quit();
  })().catch((e) => { console.error(e); if (dir) fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ error: String(e && e.stack || e) })); app.quit(); });
};
