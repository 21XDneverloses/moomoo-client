'use strict';

// Client settings panel + the in-match Escape menu.
//
// Client settings: Cmd/Ctrl + , (or the menu bar, or the gear on the main menu,
// or CLIENT SETTINGS in the Escape menu). It lives in a shadow root so the
// game's styles can't touch it, and runs in the preload's own world so the
// game's scripts can't reach it. Changes apply live; the two that the game only
// reads at page load (Render Scaling, Grid) say so and have their own Reload
// button.
//
// Escape menu: during a match, Escape opens RESUME / IN-GAME SETTINGS /
// CLIENT SETTINGS. IN-GAME SETTINGS shows the game's own settings card (it
// normally lives in the main menu, which is hidden during a match) over the
// game until the menu closes, then puts it back.

module.exports = function settingsUI(ipcRenderer, launchCfg) {
  // Plain Mode (as loaded): the Escape menu and the main-menu gear stay out of
  // the page entirely; the panel only appears when you open it (Cmd/Ctrl + ,
  // or the menu bar) and is then one hidden element on the page.
  const PLAIN = !!(launchCfg && launchCfg.groups && launchCfg.groups.plain);
  const CAPS = [0, 1000, 500, 360, 240, 165, 144, 120, 60, 30];
  const capLabel = (v) => (v > 0 ? `${v}` : 'No Limit');

  let state = null;   // settings from the app
  let host = null;
  let root = null;
  let ui = null;
  let panelOpen = false;
  let escOpen = false;

  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Hammersmith One", "Segoe UI", system-ui, sans-serif; }
    .backdrop { position: fixed; inset: 0; background: rgba(18, 22, 48, .55); z-index: 2147483646;
      display: none; align-items: center; justify-content: center; }
    .backdrop.open { display: flex; }
    .panel { width: min(760px, 94vw); max-height: 88vh; overflow: auto; background: #c7cbe6;
      border-radius: 4px; box-shadow: 0 12px 40px rgba(0,0,0,.45); }
    .top { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px;
      background: linear-gradient(90deg, #2a2f5a, #4b5394); color: #fff; position: sticky; top: 0; z-index: 1; }
    .top h1 { margin: 0; font-size: 20px; letter-spacing: .06em; font-weight: 700; }
    .x { background: none; border: 0; color: #fff; font-size: 26px; line-height: 1; cursor: pointer; padding: 0 4px; }
    .section { margin: 14px 0 2px; }
    .section h2 { display: inline-block; margin: 0; padding: 6px 26px 6px 14px; background: #1c1f3a; color: #fff;
      font-size: 18px; letter-spacing: .05em; clip-path: polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%); }
    .bar { height: 4px; background: #a9aed8; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 58px;
      padding: 8px 14px 8px 20px; margin: 0 10px 4px; background: #f1f3fc; color: #2a2d45; font-size: 17px; }
    .row:hover { background: #fff; }
    .row:hover .name { color: #3b5bd9; }
    .row .sub { display: block; font-size: 12.5px; color: #6b6f8a; margin-top: 2px; }
    .row .sub.warn { color: #b0541e; }
    .ctl { flex: 0 0 auto; width: 300px; display: flex; justify-content: flex-end; align-items: center; gap: 6px; }
    select { appearance: none; width: 100%; height: 40px; padding: 0 36px 0 12px; border: 0; border-radius: 0;
      background: #575d82 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9'%3E%3Cpath d='M0 0h14L7 9z' fill='%23fff'/%3E%3C/svg%3E") no-repeat right 12px center;
      color: #fff; font-size: 16px; cursor: pointer; }
    .num { width: 56px; height: 40px; display: flex; align-items: center; justify-content: center;
      background: #c3c8e6; border: 1px solid #8f95bd; font-size: 16px; }
    .step { width: 40px; height: 40px; border: 1px solid #8f95bd; background: #c3c8e6; cursor: pointer; font-size: 14px; color: #2a2d45; }
    input[type=range] { -webkit-appearance: none; width: 130px; height: 8px; background: #3e4466; outline: none; }
    input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 24px; background: #fff;
      border: 1px solid #575d82; cursor: pointer; }
    .toggle { width: 100%; height: 40px; border: 0; background: #575d82; color: #fff; font-size: 16px; cursor: pointer; text-align: left; padding: 0 12px; }
    .toggle.on { background: #3b5bd9; }
    .mini { height: 40px; padding: 0 12px; border: 1px solid #8f95bd; background: #c3c8e6; color: #2a2d45; font-size: 14px; cursor: pointer; }
    .mini[hidden] { display: none; }
    .foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 20px 18px; color: #2a2d45; font-size: 14px; }
    .btn { height: 42px; padding: 0 22px; border: 1px solid #8f95bd; background: #c3c8e6; color: #2a2d45;
      font-size: 17px; letter-spacing: .04em; cursor: pointer; }
    .btn.primary { background: #3b5bd9; color: #fff; border-color: #2f49b0; }
    .gear { position: fixed; left: 12px; bottom: 12px; z-index: 2147483645; width: 42px; height: 42px; border-radius: 50%;
      border: 0; background: rgba(28, 31, 58, .75); color: #fff; font-size: 22px; cursor: pointer; display: none; }
    .gear.show { display: block; }
    .gear:hover { background: #3b5bd9; }
    /* Escape menu */
    .esc { width: min(360px, 90vw); background: #c7cbe6; border-radius: 4px; box-shadow: 0 12px 40px rgba(0,0,0,.45); overflow: hidden; }
    .esc .list { display: flex; flex-direction: column; gap: 8px; padding: 16px; }
    .esc .list .btn { width: 100%; text-align: left; height: 50px; font-size: 18px; }
    .esc .hint { padding: 0 16px 14px; color: #4a4e6e; font-size: 13px; }
    /* Update toast */
    .toast { position: fixed; right: 14px; bottom: 14px; z-index: 2147483645; display: none; align-items: center; gap: 12px;
      padding: 10px 12px 10px 16px; background: rgba(28, 31, 58, .92); color: #fff; font-size: 15px; border-radius: 6px;
      box-shadow: 0 6px 20px rgba(0,0,0,.35); }
    .toast.show { display: flex; }
    .toast .btn { height: 34px; padding: 0 14px; font-size: 15px; }
    .toast .x { font-size: 20px; }
  `;

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null) n.setAttribute(k, v);
    }
    for (const kid of kids) n.append(kid);
    return n;
  }

  function set(key, value) {
    state[key] = value;
    ipcRenderer.send('mmc:set', key, value);
  }

  function row(name, sub, control, warn) {
    return el('div', { class: 'row' },
      el('div', {}, el('span', { class: 'name' }, name), sub ? el('span', { class: 'sub' + (warn ? ' warn' : '') }, sub) : ''),
      el('div', { class: 'ctl' }, control));
  }

  function capSelect(key, includeUnlimited = true) {
    const s = el('select', { onchange: () => set(key, Number(s.value)) });
    for (const c of CAPS) {
      if (!includeUnlimited && c === 0) continue;
      const o = el('option', { value: String(c) }, capLabel(c));
      if (state[key] === c) o.selected = true;
      s.append(o);
    }
    return s;
  }

  // Pick one of a few values (stored as strings), applied live.
  function choice(key, options, after) {
    const s = el('select', { onchange: () => { const from = state[key]; set(key, s.value); if (after) after(from, s.value); } });
    for (const [v, label] of options) {
      const o = el('option', { value: v }, label);
      if (state[key] === v) o.selected = true;
      s.append(o);
    }
    return s;
  }

  function toggle(key, onLabel = 'On', offLabel = 'Off', after) {
    const b = el('button', { class: 'toggle' });
    const paint = () => { b.textContent = state[key] ? onLabel : offLabel; b.classList.toggle('on', !!state[key]); };
    b.addEventListener('click', () => { set(key, !state[key]); paint(); if (after) after(); });
    paint();
    return b;
  }

  // Number slider with − / + steps; sends the value live while dragging.
  function slider(key, min, max, step, fmt = (v) => String(v), after) {
    const num = el('div', { class: 'num' });
    const range = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    const decimals = (String(step).split('.')[1] || '').length;
    const apply = (v, send) => {
      v = Math.max(min, Math.min(max, Math.round(v / step) * step));
      v = Number(v.toFixed(decimals));
      range.value = String(v);
      num.textContent = fmt(v);
      if (send && v !== state[key]) { set(key, v); if (after) after(); }
    };
    apply(Number(state[key]), false);
    range.addEventListener('input', () => apply(Number(range.value), true));
    const minus = el('button', { class: 'step', onclick: () => apply(Number(state[key]) - step, true) }, '◀');
    const plus = el('button', { class: 'step', onclick: () => apply(Number(state[key]) + step, true) }, '▶');
    return el('div', { style: 'display:flex;gap:6px;align-items:center' }, num, minus, range, plus);
  }

  // A small "Restart" button for settings the app reads when it starts.
  function restartButton() {
    return el('button', { class: 'mini', hidden: '', title: 'Restart the app to apply', onclick: () => ipcRenderer.send('mmc:restart') }, 'Restart');
  }
  function withButton(control, btn) {
    return el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' }, control, btn);
  }
  // A small "Reload" button that only appears after a load-time setting changed.
  function reloadButton() {
    return el('button', { class: 'mini', hidden: '', title: 'Reload the game page to apply', onclick: () => ipcRenderer.send('mmc:reload') }, 'Reload');
  }

  // ---- Updates (state comes from the app) ----
  let upd = null, updRow = null, toastDismissed = null;
  function updText(u) {
    const v = 'Version ' + (u ? u.version : '?');
    if (!u) return v;
    switch (u.state) {
      case 'checking': return v + ' · checking…';
      case 'none': return v + ' · up to date';
      case 'downloading': return v + ' · downloading ' + u.latest + (u.progress ? ' (' + Math.round(u.progress * 100) + '%)' : '') + '…';
      case 'ready': return v + ' · ' + u.latest + ' is ready, restart to update';
      case 'available': return v + ' · ' + u.latest + ' is available';
      case 'beta': return v + ' · beta ' + u.latest + ' available';
      case 'pinned': return v + ' · pinned (automatic updates paused, see the launcher\'s Versions)';
      case 'error': return v + ' · couldn\'t check (' + (u.error || 'error') + ')';
      default: return v;
    }
  }
  function paintUpdate() {
    if (updRow) {
      updRow.status.textContent = updText(upd);
      updRow.act.textContent = upd && upd.state === 'ready' ? 'Restart' : upd && upd.state === 'available' ? 'Download' : upd && upd.state === 'beta' ? 'Install beta' : 'Check now';
    }
    if (ui && upd && (upd.state === 'ready' || upd.state === 'available') && toastDismissed !== upd.latest) {
      ui.toastText.textContent = upd.state === 'ready' ? 'MooMoo Client ' + upd.latest + ' is ready.' : 'MooMoo Client ' + upd.latest + ' is available.';
      ui.toastBtn.textContent = upd.state === 'ready' ? 'Restart to update' : 'Download';
      ui.toast.classList.add('show');
    }
  }
  ipcRenderer.on('mmc:update', (_e, u) => {
    upd = u;
    if ((u.state === 'ready' || u.state === 'available') && !ui && document.documentElement) { try { ensure(); } catch (e) { /* page not ready */ } }
    paintUpdate();
  });
  try { upd = ipcRenderer.sendSync('mmc:update-state'); } catch (e) { upd = null; }

  function build() {
    const rsBtn = reloadButton();
    const rs = { wrap: el('div', { style: 'display:flex;gap:6px;align-items:center' },
      slider('renderPct', 25, 100, 5, String, () => { rsBtn.hidden = false; }), rsBtn) };
    const gridBtn = reloadButton();
    const grid = { wrap: el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' },
      toggle('hideGrid', 'Hidden', 'Shown', () => { gridBtn.hidden = false; }), gridBtn) };

    const pct = (v) => Math.round(v * 100) + '%';
    const panel = el('div', { class: 'panel', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'top' },
        el('h1', {}, 'CLIENT SETTINGS'),
        el('button', { class: 'x', title: 'Close', onclick: closeAll }, '×')),

      el('div', { class: 'section' }, el('h2', {}, 'DISPLAY')),
      el('div', { class: 'bar' }),
      row('Render Scaling', '100 = your screen\'s full resolution. Applies after reload (the game sets it when the page loads).', rs.wrap, true),
      row('Match FPS Cap', 'While you are playing. No Limit finds your computer\'s smooth maximum.', capSelect('fpsCap')),
      row('Lobby FPS Cap', 'On the main menu and death screen.', capSelect('lobbyCap')),
      row('F8 FPS Cap', 'F8 switches to this cap and back.', capSelect('altCap', false)),
      row('Grid', 'Applies after reload (the game reads it when the page loads).', grid.wrap, true),
      row('Lighter UI', 'Removes animations, shadows, blur and transitions from the menus.', toggle('lightUI')),
      row('Show FPS in Title Bar', '', toggle('showFps')),
      row('Network Readout', 'Ping, server updates, and a warning when the server stalls.', toggle('netHud')),
      row('Batch Mouse Movement', 'While you hold a mouse button over the game, the game gets at most one mouse move per frame (the position it reads is at most one frame older; clicks are never delayed). Lighter with a 1000 Hz+ mouse. Applies right away.', toggle('batchMouse')),
      row('Task Yield', 'Lets network messages and timers run between the extra frames of the FPS unlock while you move the mouse (fixes freezes / ping jumps while dragging). Applies right away.', toggle('taskYield')),
      row('Stall Guard', 'A fixed Match FPS Cap above 120 also backs off when your computer can\'t keep up, like No Limit does (the cap stays the maximum). Applies right away.', toggle('stallGuard')),

      el('div', { class: 'section' }, el('h2', {}, 'STATS')),
      el('div', { class: 'bar' }),
      row('Stats Box', 'A small box with FPS, frame time, input, ping, CPU and memory. Drag it anywhere. F3 shows / hides it.', toggle('statsBox')),
      row('Frames', 'FPS, cap, frame time, longest main-thread task.', toggle('statsFrame')),
      row('Input', 'Mouse moves a second, button held, moves batched.', toggle('statsInput')),
      row('Network', 'Ping and server updates a second.', toggle('statsNet')),
      row('CPU', 'Client, page and GPU process CPU (in cores) and the whole computer\'s CPU.', toggle('statsCpu')),
      row('Memory', 'Client memory and the computer\'s free memory.', toggle('statsMem')),
      row('Power', 'Battery or plugged in.', toggle('statsPower')),

      el('div', { class: 'section' }, el('h2', {}, 'VISUALS')),
      el('div', { class: 'bar' }),
      row('HP', 'Labels on health bars. Numbers = exact HP (animals too); reads game data, so if the game lags or freezes, switch to %. % = read off the screen, no game data.', choice('hpMode', [['none', 'None'], ['numbers', 'Numbers'], ['percent', '%']])),
      row('Reload Dots', 'Two dots above your bar, dark while that weapon reloads. Reads game data.', toggle('reloadDots')),
      row('Damage Numbers', 'Big floating damage / heal numbers. Reads game data.', toggle('damageNumbers')),
      row('Custom Main Menu', 'The game\'s main menu in the MooMoo Client look (styling only).', toggle('customMenu')),
      row('HP Label Offset', 'How far below the bar the label sits (px).', slider('hpLabelOffset', 0, 40, 1)),
      row('HP Scan Rate', 'Scan for bars every N ticks (~60 ticks a second). Higher = lighter.', slider('hpScanEvery', 1, 10, 1)),
      row('River Reflections', 'Animated cloud reflections over water.', toggle('riverReflections')),
      row('Reflection Strength', '', slider('reflectionStrength', 0, 1, 0.05, pct)),
      row('Reflection Speed', '', slider('reflectionSpeed', 0, 3, 0.1, (v) => v.toFixed(1) + '×')),
      row('Vignette', 'Darker screen edges. 0 = off.', slider('vignette', 0, 1, 0.05, pct)),
      row('Aim Line', 'Short line from your player towards the mouse.', toggle('aimLine')),
      row('Autohit Label', '"Autohit" under your player, red while auto-gather (E) is on.', toggle('autohitLabel')),
      row('Hat Names', 'Short names and colours for hats in the store.', toggle('hatNames')),
      el('div', { class: 'row' }, el('div', {},
        el('span', { class: 'name' }, 'F1'),
        el('span', { class: 'sub' }, 'Hides / shows all of the visuals above while you play.'))),

      el('div', { class: 'section' }, el('h2', {}, 'KEYSTROKES')),
      el('div', { class: 'bar' }),
      row('Key Grid', 'Number and letter keys, lit while held.', toggle('ksKeys')),
      row('Modifier Keys', 'Tab, Shift, Alt and Space.', toggle('ksMods')),
      row('Mouse Buttons', 'Left, middle, right and side buttons.', toggle('ksMouse')),
      row('FPS / CPS', 'Frames per second, clicks per second and your best CPS.', toggle('ksStats')),
      row('Scroll Counter', 'Mouse wheel up / down count.', toggle('ksScroll')),
      row('Aim Dial', 'Direction and distance of your mouse from your player.', toggle('ksDial')),
      row('Input History', 'Your last keys and clicks, newest on top.', toggle('ksHistory')),
      el('div', { class: 'row' }, el('div', {},
        el('span', { class: 'name' }, 'F2'),
        el('span', { class: 'sub' }, 'Hides / shows the keystrokes alone (F1 hides them with the other visuals). Only shown in a match.'))),

      el('div', { class: 'section' }, el('h2', {}, 'OTHER')),
      el('div', { class: 'bar' }),
      row('Open Launcher First', 'Show the launcher (Play, news, versions) when the app starts.', toggle('showLauncher')),
      (() => {
        const status = el('span', { class: 'sub' }, '');
        const act = el('button', { class: 'mini', onclick: () => {
          if (upd && (upd.state === 'ready' || upd.state === 'available' || upd.state === 'beta')) ipcRenderer.send('mmc:update-install');
          else ipcRenderer.send('mmc:update-check');
        } }, 'Check now');
        updRow = { status, act };
        paintUpdate();
        return el('div', { class: 'row' },
          el('div', {}, el('span', { class: 'name' }, 'Auto-update'),
            el('span', { class: 'sub' }, 'Checks for new versions of the client and downloads them in the background.'), status),
          el('div', { class: 'ctl' }, withButton(toggle('autoUpdate'), act)));
      })(),
      row('Ad Blocker', 'Brave-style filter lists (EasyList + EasyPrivacy) plus hiding ad boxes. New ads are blocked right away; ads already on screen go after a reload.', toggle('blockAds')),
      (() => { const b = restartButton(); return row('Plain Mode', 'Plays exactly like the browser: no FPS unlock, no frame pacing, no resolution change, no visuals, no lighter UI, no ad blocker, no network monitor, no Escape menu. Use it to check whether the client causes a problem. Restart to apply.', withButton(toggle('plainMode', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),

      el('div', { class: 'section' }, el('h2', {}, 'TROUBLESHOOTING')),
      el('div', { class: 'bar' }),
      el('div', { class: 'row' }, el('div', {}, el('span', { class: 'sub' }, 'Turn these off one at a time to find what causes a problem. Plain Mode overrides all of them.'))),
      (() => { const b = restartButton(); return row('FPS Unlock', 'Lifts the browser engine\'s 60 Hz / screen-refresh limit. Off = normal browser frame rate. Restart to apply.', withButton(toggle('fpsUnlock', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
      (() => { const b = reloadButton(); return row('Frame Pacing', 'The FPS caps and the smooth "No Limit" (swaps in its own timer for the game\'s frame timer). Off = the game\'s own timer; the FPS caps and the visuals that read the screen stop working. Reload to apply.', withButton(toggle('framePacing', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
      (() => { const b = reloadButton(); return row('Render Scaling Override', 'Lets Render Scaling below 100 work (changes the screen\'s pixel ratio the game sees). Off = always full resolution. Reload to apply.', withButton(toggle('renderOverride', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
      (() => { const b = reloadButton(); return row('Visuals', 'All of the VISUALS layers at once. Reload to apply.', withButton(toggle('visualsOn', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
      row('Network Monitor', 'Counts server messages for the Network Readout and the log (from outside the page). Applies right away.', toggle('netMonitor')),
    );

    panel.append(el('div', { class: 'foot' },
      el('span', {}, 'Everything applies right away unless it says otherwise. Cmd/Ctrl + , opens this; Escape in a match opens the quick menu.'),
      el('button', { class: 'btn', onclick: closeAll }, 'CLOSE')));

    const backdrop = el('div', { class: 'backdrop', onclick: closeAll }, panel);

    // Escape menu
    const escNote = el('div', { class: 'hint' }, 'Esc closes this menu.');
    const esc = el('div', { class: 'esc', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'top' }, el('h1', {}, 'MENU'), el('button', { class: 'x', title: 'Resume', onclick: closeAll }, '×')),
      el('div', { class: 'list' },
        el('button', { class: 'btn primary', onclick: closeAll }, 'RESUME'),
        el('button', { class: 'btn', onclick: openGameSettings }, 'IN-GAME SETTINGS'),
        el('button', { class: 'btn', onclick: () => { closeEsc(); showPanel(); } }, 'CLIENT SETTINGS')),
      escNote);
    const escBackdrop = el('div', { class: 'backdrop', onclick: closeAll }, esc);

    const gear = el('button', { class: 'gear', title: 'Client settings', onclick: () => (panelOpen ? closeAll() : showPanel()) }, '⚙');

    host = el('div', { id: 'mmc-settings-host' });
    root = host.attachShadow({ mode: 'closed' });
    const toastText = el('span', {});
    const toastBtn = el('button', { class: 'btn primary', onclick: () => ipcRenderer.send('mmc:update-install') }, 'Restart');
    const toast = el('div', { class: 'toast' }, toastText, toastBtn,
      el('button', { class: 'x', title: 'Later', onclick: () => { toast.classList.remove('show'); toastDismissed = upd && upd.latest; } }, '×'));
    root.append(el('style', {}, css), backdrop, escBackdrop, gear, toast);
    document.documentElement.append(host);
    return { backdrop, escBackdrop, gear, escNote, toast, toastText, toastBtn };
  }

  function ensure() {
    if (!ui) {
      state = ipcRenderer.sendSync('mmc:settings');
      ui = build();
      paintUpdate();
    }
  }
  function releaseInput() {
    if (document.pointerLockElement) document.exitPointerLock();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
  function showPanel() {
    ensure();
    closeGameSettings();
    panelOpen = true;
    ui.backdrop.classList.add('open');
    releaseInput();
  }
  function showEsc() {
    ensure();
    escOpen = true;
    ui.escBackdrop.classList.add('open');
    releaseInput();
  }
  function closeEsc() {
    escOpen = false;
    if (ui) ui.escBackdrop.classList.remove('open');
  }
  function closeAll() {
    panelOpen = false;
    if (ui) ui.backdrop.classList.remove('open');
    closeEsc();
    closeGameSettings();
  }

  // ---- IN-GAME SETTINGS: show the game's own settings card over the match ----
  // The card's checkboxes only react to real clicks, so the real card is used
  // (moved into an overlay while open, then put back exactly where it was).
  let gs = null;   // { overlay, view, parent, next, display }
  function openGameSettings() {
    const view = document.querySelector('.menuView[data-view="settings"]');
    if (!view) {
      ensure();
      ui.escNote.textContent = 'The game\'s settings aren\'t available right now. Client settings has the client options.';
      return;
    }
    closeEsc();
    const overlay = document.createElement('div');
    overlay.id = 'mmc-game-settings';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;background:rgba(18,22,48,.55)';
    const card = document.createElement('div');
    card.className = 'menuCard';
    card.style.cssText = 'width:min(360px,92vw);position:relative';
    const style = document.createElement('style');
    style.textContent = '#mmc-game-settings .viewBack{display:none}#mmc-game-settings .viewBody{max-height:min(64vh,520px)}';
    const done = document.createElement('button');
    done.textContent = 'Done';
    done.style.cssText = 'margin-top:12px;width:100%;height:40px;border:0;border-radius:8px;background:#7ee559;color:#fff;font:20px "Hammersmith One",sans-serif;cursor:pointer';
    done.addEventListener('click', closeAll);
    card.addEventListener('click', (e) => e.stopPropagation());
    overlay.addEventListener('click', closeAll);
    gs = { overlay, view, parent: view.parentNode, next: view.nextSibling, display: view.style.display };
    card.append(style, view, done);
    view.style.display = '';
    overlay.append(card);
    document.body.append(overlay);
    releaseInput();
  }
  function closeGameSettings() {
    if (!gs) return;
    const { overlay, view, parent, next, display } = gs;
    gs = null;
    if (parent && parent.isConnected) parent.insertBefore(view, next && next.parentNode === parent ? next : null);
    view.style.display = display;
    overlay.remove();
  }

  ipcRenderer.on('mmc:toggle-settings', () => (panelOpen ? closeAll() : showPanel()));

  // ---- Match / lobby detection ----
  // The game hides its #mainMenu while you are playing.
  let inMatch = null;
  const isShown = (id) => {
    const n = document.getElementById(id);
    return !!n && n.style.display !== 'none' && getComputedStyle(n).display !== 'none';
  };
  setInterval(() => {
    const menu = document.getElementById('mainMenu');
    const now = !menu || getComputedStyle(menu).display === 'none';
    if (now !== inMatch) {
      inMatch = now;
      ipcRenderer.send('mmc:in-match', now);
      if (!now && (escOpen || gs)) { closeEsc(); closeGameSettings(); }
    }
    if (ui) ui.gear.classList.toggle('show', !now && !PLAIN);
    else if (!now && document.body && !PLAIN) ensure(); // show the gear on the main menu
  }, 500);

  // Would Escape mean something to the game right now? Then leave it alone.
  function gameWantsEscape(e) {
    const t = e.target;
    if (t && t.closest && t.closest('input,textarea,select,[contenteditable="true"]')) return true;
    const a = document.activeElement;
    if (a && a.closest && a.closest('input,textarea,select,[contenteditable="true"]')) return true;
    return ['chatHolder', 'storeMenu', 'allianceMenu', 'settingsPopup'].some(isShown);
  }

  window.addEventListener('keydown', (e) => {
    const open = panelOpen || escOpen || !!gs;
    if ((e.metaKey || e.ctrlKey) && e.key === ',') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (panelOpen) closeAll(); else showPanel();
      return;
    }
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopImmediatePropagation();
        // Escape steps back: game settings / client settings -> close all
        closeAll();
        return;
      }
      if (!PLAIN && inMatch && !gameWantsEscape(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        showEsc();
      }
      return;
    }
    // Keep keys away from the game while a menu is open
    // (but let the game's own settings card get its clicks/keys).
    if (open && !gs) e.stopImmediatePropagation();
  }, true);
  // Key-up and mouse wheel shouldn't reach the game either while a menu is open.
  window.addEventListener('keyup', (e) => { if (panelOpen || escOpen) e.stopImmediatePropagation(); }, true);
};
