'use strict';
// Dev-only mod-menu test: HIDDEN window, its own data folder (MMC_USER_DATA).
// MMC_MENU_TEST=<steps.json> runs a list of steps against the game page, then
// quits. Steps: {shot:name} {click:[x,y], button?} {key:code, mods?} {type:text}
// {clickSel:selector} {wait:ms} {js:code, as?:name} {send:channel, args?} {move:[x,y]}
// Screenshots go to MMC_MENU_SHOTS (default test/shots), results to results.json there.
const fs = require('fs');
const path = require('path');

module.exports = function menuTest(getWin, app) {
  const steps = JSON.parse(fs.readFileSync(process.env.MMC_MENU_TEST, 'utf8'));
  const dir = process.env.MMC_MENU_SHOTS || path.join(__dirname, 'shots');
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = {};
  (async () => {
    await wait(Number(process.env.MMC_MENU_WAIT) || 9000);
    const win = getWin(), wc = win.webContents;
    // page errors (console errors and uncaught exceptions) for the whole run
    res.pageErrors = [];
    wc.on('console-message', (e) => { const lvl = e.level; if (lvl === 'error' || lvl === 3) res.pageErrors.push(String(e.message).slice(0, 300)); });
    for (const st of steps) {
      try {
        if (st.wait) await wait(st.wait);
        if (st.js) { const v = await wc.executeJavaScript(st.js); if (st.as) res[st.as] = v; }
        if (st.send) wc.send(st.send, ...(st.args || []));
        if (st.set) { for (const [k, v] of st.set) { require('electron').ipcMain.emit('mmc:set', { sender: wc }, k, v); await wait(st.gap || 60); } }
        if (st.move) wc.sendInputEvent({ type: 'mouseMove', x: st.move[0], y: st.move[1] });
        if (st.clickSel) {   // click the middle of the first element matching a selector
          const r = await wc.executeJavaScript(`(() => { const n = document.querySelector(${JSON.stringify(st.clickSel)}); if (!n) return null; const b = n.getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]; })()`);
          if (!r) throw new Error('no element ' + st.clickSel);
          st.click = r;
        }
        if (st.click) {
          const [x, y] = st.click, button = st.button || 'left';
          wc.sendInputEvent({ type: 'mouseMove', x, y }); await wait(30);
          wc.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1 }); await wait(40);
          wc.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1 }); await wait(250);
        }
        if (st.key) { wc.sendInputEvent({ type: 'keyDown', keyCode: st.key, modifiers: st.mods || [] }); await wait(30); wc.sendInputEvent({ type: 'keyUp', keyCode: st.key, modifiers: st.mods || [] }); await wait(250); }
        if (st.cdpKey) {   // a real key with an exact code (e.g. ShiftRight), through the DevTools protocol
          const d = wc.debugger; if (!d.isAttached()) d.attach('1.3');
          const k = st.cdpKey; const base = { code: k.code, key: k.key || k.code, windowsVirtualKeyCode: k.vk || 0, location: k.location || 0, modifiers: k.modifiers || 0 };
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, base)); await wait(30);
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base)); await wait(250);
        }
        if (st.cdpSeq) {   // raw key events in order: [type, code, key, vk, location, autoRepeat], with 40 ms between
          const d = wc.debugger; if (!d.isAttached()) d.attach('1.3');
          for (const [type, code, key, vk, location, rep] of st.cdpSeq) {
            await d.sendCommand('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk || 0, location: location || 0, autoRepeat: !!rep, text: type === 'keyDown' && key.length === 1 ? key : undefined });
            await wait(40);
          }
          await wait(200);
        }
        if (st.win) { for (const a of [].concat(st.win)) { if (a === 'size') win.setSize(800, 600); else if (a === 'big') win.setSize(1280, 900); else win[a](); await wait(600); } }
        if (st.ghost) {   // Right Shift down, a second keydown WITHOUT repeat (the Windows ghost), then up
          const d = wc.debugger; if (!d.isAttached()) d.attach('1.3');
          const sh = { code: 'ShiftRight', key: 'Shift', windowsVirtualKeyCode: 16, location: 2 };
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, sh)); await wait(350);
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, sh)); await wait(50);
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, sh)); await wait(250);
        }
        if (st.capsTest) {   // hold Right Shift, type A, release Right Shift
          const d = wc.debugger; if (!d.isAttached()) d.attach('1.3');
          const sh = { code: 'ShiftRight', key: 'Shift', windowsVirtualKeyCode: 16, location: 2, modifiers: 8 };
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, sh)); await wait(30);
          await d.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyA', key: 'A', text: 'A', windowsVirtualKeyCode: 65, modifiers: 8 }); await wait(30);
          await d.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyA', key: 'A', windowsVirtualKeyCode: 65, modifiers: 8 }); await wait(30);
          await d.sendCommand('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, sh, { modifiers: 0 })); await wait(250);
        }
        if (st.type) { for (const ch of st.type) { wc.sendInputEvent({ type: 'char', keyCode: ch }); await wait(30); } await wait(200); }
        if (st.shot) { await wait(250); fs.writeFileSync(path.join(dir, st.shot + '.png'), (await wc.capturePage()).toPNG()); }
      } catch (e) { res['error_' + Object.keys(st)[0]] = String(e && e.message || e); }
    }
    res.size = win.getContentSize();
    fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(res, null, 2));
    app.exit(0);
  })();
};
