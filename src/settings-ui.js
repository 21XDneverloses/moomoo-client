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

  // MooMoo Client look (same as the launcher and the restyled main menu):
  // Hammersmith One, the grass field, white cards, chunky buttons with a
  // darker bottom edge.
  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Hammersmith One", "Segoe UI", system-ui, sans-serif; font-weight: 400; }
    .backdrop { position: fixed; inset: 0; background: rgba(28, 38, 20, .5); z-index: 2147483646;
      display: none; align-items: center; justify-content: center; }
    .backdrop.open { display: flex; }
    .panel { width: min(780px, 94vw); max-height: 90vh; display: flex; flex-direction: column; background: #768f5a;
      border-radius: 14px; box-shadow: 0 8px 0 rgba(0,0,0,.25), 0 20px 50px rgba(0,0,0,.35); overflow: hidden;
      background-image: linear-gradient(rgba(0,0,0,.05) 2px, transparent 2px), linear-gradient(90deg, rgba(0,0,0,.05) 2px, transparent 2px);
      background-size: 40px 40px; }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px 10px; color: #fff; }
    .top h1 { margin: 0; font-size: 30px; letter-spacing: .02em; text-shadow: 0 4px 0 rgba(0,0,0,.22); }
    .x { width: 40px; height: 40px; border: 0; border-radius: 10px; background: rgba(0,0,0,.2); color: #fff; font-size: 26px;
      line-height: 1; cursor: pointer; }
    .x:hover { background: #d36060; }
    .tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 18px 12px; }
    .tab { height: 32px; padding: 0 12px; border: 0; border-radius: 8px; background: rgba(0,0,0,.18); color: #fff; font-size: 14px; cursor: pointer; }
    .tab:hover { background: rgba(255,255,255,.22); }
    .tab.on { background: #fff; color: #4a4a4a; box-shadow: 0 3px 0 rgba(0,0,0,.18); }
    .body { overflow: auto; padding: 0 14px 6px; }
    .section { margin: 6px 0 14px; background: #fff; border-radius: 12px; padding: 12px 12px 6px; box-shadow: 0 5px 0 rgba(0,0,0,.18); }
    .section h2 { margin: 0 4px 8px; font-size: 21px; color: #4a4a4a; display: flex; align-items: center; gap: 8px; }
    .section h2::before { content: ""; width: 10px; height: 10px; border-radius: 3px; background: #7ee559; box-shadow: 0 2px 0 #5fbd44; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 56px;
      padding: 8px 12px; margin: 0 0 6px; background: #f3f3f3; border-radius: 9px; color: #4a4a4a; font-size: 17px;
      box-shadow: inset 0 -3px 0 #e4e4e4; }
    .row:hover { background: #f8fbf4; }
    .row .sub { display: block; font-size: 12.5px; color: #8b8b8b; margin-top: 2px; line-height: 1.3; }
    .row .sub.warn { color: #b27a2e; }
    .ctl { flex: 0 0 auto; width: 300px; display: flex; justify-content: flex-end; align-items: center; gap: 6px; }
    select { appearance: none; width: 100%; height: 40px; padding: 0 36px 0 12px; border: 0; border-radius: 8px;
      background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9'%3E%3Cpath d='M0 0h14L7 9z' fill='%234a4a4a'/%3E%3C/svg%3E") no-repeat right 12px center;
      color: #4a4a4a; font-size: 16px; cursor: pointer; box-shadow: inset 0 -4px 0 #e2e2e2, 0 0 0 2px #e4e4e4; }
    select:focus, input:focus { outline: 3px solid rgba(126,229,89,.7); }
    .num { min-width: 56px; height: 40px; padding: 0 6px; display: flex; align-items: center; justify-content: center; border-radius: 8px;
      background: #fff; color: #4a4a4a; font-size: 16px; box-shadow: inset 0 -4px 0 #e2e2e2, 0 0 0 2px #e4e4e4; }
    input.num { width: 72px; border: 0; text-align: center; font-family: inherit; }
    .step { width: 34px; height: 40px; border: 0; border-radius: 8px; background: #9a9a9a; color: #fff; cursor: pointer; font-size: 13px;
      box-shadow: inset 0 -4px 0 rgba(0,0,0,.18); }
    .step:active, .toggle:active, .btn:active, .mini:active { transform: translateY(2px); box-shadow: inset 0 -2px 0 rgba(0,0,0,.18); }
    input[type=range] { -webkit-appearance: none; width: 120px; height: 10px; border-radius: 5px; background: #dcdcdc; outline: none;
      box-shadow: inset 0 2px 0 rgba(0,0,0,.1); }
    input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 26px; border-radius: 6px; background: #7ee559;
      box-shadow: inset 0 -4px 0 #5fbd44; cursor: pointer; }
    .toggle { width: 100%; height: 40px; border: 0; border-radius: 8px; background: #b8b8b8; color: #fff; font-size: 17px; cursor: pointer;
      text-align: center; box-shadow: inset 0 -4px 0 rgba(0,0,0,.16); text-shadow: 0 2px 0 rgba(0,0,0,.12); }
    .toggle.on { background: #7ee559; box-shadow: inset 0 -4px 0 #5fbd44; }
    .mini { height: 40px; padding: 0 14px; border: 0; border-radius: 8px; background: #58a6e2; color: #fff; font-size: 15px; cursor: pointer;
      box-shadow: inset 0 -4px 0 #3f87c2; white-space: nowrap; }
    .mini[hidden] { display: none; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
    .chip { height: 30px; padding: 0 8px; border: 0; border-radius: 7px; background: #e9e9e9; color: #4a4a4a; font-size: 13px; cursor: pointer;
      box-shadow: inset 0 -3px 0 #d6d6d6; }
    .chip.on { background: #7ee559; color: #fff; box-shadow: inset 0 -3px 0 #5fbd44; }
    .info { font-size: 13px; color: #4a4a4a; background: #eef6e2; border-radius: 8px; padding: 8px 10px; margin: 0 0 6px; line-height: 1.35; }
    .foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 18px 14px; color: #f4f9ee; font-size: 13px;
      text-shadow: 0 1px 0 rgba(0,0,0,.2); }
    .btn { height: 44px; padding: 0 22px; border: 0; border-radius: 10px; background: #9a9a9a; color: #fff; font-size: 18px; letter-spacing: .02em;
      cursor: pointer; box-shadow: inset 0 -5px 0 rgba(0,0,0,.18); text-shadow: 0 2px 0 rgba(0,0,0,.12); }
    .btn:hover { filter: brightness(1.06); }
    .btn.primary { background: #7ee559; box-shadow: inset 0 -5px 0 #5fbd44; }
    .btn.blue { background: #58a6e2; box-shadow: inset 0 -5px 0 #3f87c2; }
    .btn.red { background: #d36060; box-shadow: inset 0 -5px 0 #b04848; }
    .btn.wood { background: #a8834f; box-shadow: inset 0 -5px 0 #8a6a3c; }
    .gear { position: fixed; left: 12px; bottom: 12px; z-index: 2147483645; width: 46px; height: 46px; border-radius: 12px;
      border: 0; background: #fff; color: #4a4a4a; font-size: 24px; cursor: pointer; display: none; box-shadow: 0 4px 0 rgba(0,0,0,.25); }
    .gear.show { display: block; }
    .gear:hover { background: #7ee559; color: #fff; }
    /* Escape menu */
    .esc { width: min(380px, 92vw); background: #768f5a; border-radius: 14px; box-shadow: 0 8px 0 rgba(0,0,0,.25), 0 20px 50px rgba(0,0,0,.35); overflow: hidden;
      background-image: linear-gradient(rgba(0,0,0,.05) 2px, transparent 2px), linear-gradient(90deg, rgba(0,0,0,.05) 2px, transparent 2px);
      background-size: 40px 40px; }
    .esc .list { display: flex; flex-direction: column; gap: 9px; padding: 4px 16px 12px; }
    .esc .list .btn { width: 100%; height: 50px; font-size: 20px; }
    .esc .split { display: flex; gap: 9px; }
    .esc .split .btn { flex: 1; font-size: 17px; }
    .esc .confirm { display: none; padding: 4px 16px 12px; }
    .esc .confirm p { margin: 0 0 12px; padding: 12px 14px; background: #fff; border-radius: 10px; color: #4a4a4a; font-size: 17px; line-height: 1.35;
      box-shadow: 0 4px 0 rgba(0,0,0,.18); }
    .esc.asking .list { display: none; }
    .esc.asking .confirm { display: block; }
    .esc .hint { padding: 0 16px 14px; color: #f4f9ee; font-size: 13px; text-shadow: 0 1px 0 rgba(0,0,0,.2); }
    /* Update toast */
    .toast { position: fixed; right: 14px; bottom: 14px; z-index: 2147483645; display: none; align-items: center; gap: 12px;
      padding: 10px 12px 10px 16px; background: #fff; color: #4a4a4a; font-size: 15px; border-radius: 10px;
      box-shadow: 0 5px 0 rgba(0,0,0,.25); }
    .toast.show { display: flex; }
    .toast .btn { height: 36px; padding: 0 14px; font-size: 15px; }
    .toast .x { width: 32px; height: 32px; font-size: 20px; background: #e9e9e9; color: #4a4a4a; }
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

  // Zoom: presets plus any number from 25 to 300 %.
  const ZOOMS = [67, 80, 90, 100, 110, 125, 150];
  let zoomCtl = null;
  function zoomControl() {
    const input = el('input', { class: 'num', type: 'number', min: '25', max: '300', step: '1', title: 'Any zoom from 25 to 300 %' });
    const chips = el('div', { class: 'chips' });
    const paint = () => {
      input.value = String(state.zoom || 100);
      for (const c of chips.children) c.classList.toggle('on', Number(c.dataset.v) === Number(state.zoom || 100));
    };
    const apply = (v) => {
      v = Math.max(25, Math.min(300, Math.round(Number(v))));
      if (!Number.isFinite(v)) { paint(); return; }
      set('zoom', v); paint();
    };
    for (const z of ZOOMS) chips.append(el('button', { class: 'chip', 'data-v': String(z), onclick: () => apply(z) }, z + '%'));
    input.addEventListener('change', () => apply(input.value));
    zoomCtl = { paint };
    paint();
    return el('div', { style: 'display:flex;flex-direction:column;align-items:flex-end;gap:6px;width:100%' },
      chips, el('div', { style: 'display:flex;align-items:center;gap:6px' }, input, el('span', {}, '%')));
  }

  function gpuText() {
    let g = null;
    try { g = ipcRenderer.sendSync('mmc:gpu-info'); } catch (e) { /* unknown */ }
    if (!g || !g.name) return 'Graphics card: still starting, open this again in a moment.';
    return 'In use now: ' + g.name + ' · ' + g.backend + (g.highPerf ? ' · dedicated GPU requested' : '') +
      '. The game draws with WebGL on the graphics card; this picks which card and which driver path.';
  }

  function build() {
    const rsBtn = reloadButton();
    const rs = { wrap: el('div', { style: 'display:flex;gap:6px;align-items:center' },
      slider('renderPct', 25, 100, 5, String, () => { rsBtn.hidden = false; }), rsBtn) };
    const gridBtn = reloadButton();
    const grid = { wrap: el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' },
      toggle('hideGrid', 'Hidden', 'Shown', () => { gridBtn.hidden = false; }), gridBtn) };
    const pct = (v) => Math.round(v * 100) + '%';
    const isWin = /Win/i.test(navigator.platform), isMac = /Mac/i.test(navigator.platform);
    const backends = isWin ? [['auto', 'Auto (Direct3D 11)'], ['vulkan', 'Vulkan (experimental)'], ['gl', 'OpenGL']]
      : isMac ? [['auto', 'Auto (Metal)']] : [['auto', 'Auto'], ['gl', 'OpenGL'], ['vulkan', 'Vulkan (experimental)']];
    const gpuInfo = el('div', { class: 'info' }, gpuText());

    const sections = [];
    const section = (id, title, ...rows) => { const n = el('div', { class: 'section', 'data-id': id }, el('h2', {}, title), ...rows); sections.push([id, title, n]); return n; };
    const note = (name, sub) => el('div', { class: 'row' }, el('div', {}, el('span', { class: 'name' }, name), el('span', { class: 'sub' }, sub)));

    const body = el('div', { class: 'body' },
      section('display', 'Display',
        row('Zoom', 'Makes the game\'s menus, chat, store, leaderboard and the client\'s overlays bigger or smaller, like the browser\'s zoom. You still see the same part of the map. Cmd/Ctrl + / − / 0 work too. For the sharpest picture after a change, reload.', zoomControl()),
        row('Render Scaling', '100 = your screen\'s full resolution. Applies after reload (the game sets it when the page loads).', rs.wrap, true),
        row('Match FPS Cap', 'While you are playing. No Limit finds your computer\'s smooth maximum.', capSelect('fpsCap')),
        row('Lobby FPS Cap', 'On the main menu and death screen.', capSelect('lobbyCap')),
        row('F8 FPS Cap', 'F8 switches to this cap and back.', capSelect('altCap', false)),
        row('Grid', 'Applies after reload (the game reads it when the page loads).', grid.wrap, true),
        row('Lighter UI', 'Removes animations, shadows, blur and transitions from the menus.', toggle('lightUI')),
        row('Show FPS in Title Bar', '', toggle('showFps')),
        row('Start With 100 Resources', 'Spawn with 100 wood, food, stone and gold. Sets the game\'s own follow-unlock flag (the one its "follow us" link sets); the game reports it when you spawn. Off removes it (fully after a reload).', toggle('startRes'))),

      section('hud', 'HUD',
        row('Edit HUD Layout', 'Move and resize the Stats box, the Network readout and every Keystrokes part. Snaps to the edges, the centre and each other.',
          el('button', { class: 'mini', style: 'width:100%', onclick: () => { closeAll(); window.postMessage({ __mmc: 'hud-edit', on: true }, '*'); } }, 'Edit HUD Layout')),
        row('Snap While Editing', 'Edges, centre lines and other modules pull the module into line (hold Alt to place freely).', toggle('hudSnap')),
        row('Reset HUD Layout', 'Puts every module back where it starts.',
          el('button', { class: 'mini', style: 'width:100%;background:#d36060;box-shadow:inset 0 -4px 0 #b04848', onclick: () => set('hudLayout', {}) }, 'Reset')),
        row('Hide Leaderboard', 'Hides the game\'s leaderboard (top right). Applies right away.', toggle('hideLeaderboard', 'Hidden', 'Shown')),
        row('Network Readout', 'Ping, server updates, and a warning when the server stalls.', toggle('netHud'))),

      section('graphics', 'Graphics',
        gpuInfo,
        (() => { const b = restartButton(); return row('Dedicated GPU', 'On laptops with two graphics chips (e.g. Intel + NVIDIA), ask for the fast one. Restart to apply. On Windows, if it still uses the Intel chip: Settings > System > Display > Graphics > MooMoo Client > High performance.', withButton(toggle('gpuHighPerf', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
        (() => { const b = restartButton(); return row('Graphics Backend', 'How the browser engine talks to the graphics card. Auto is the safest and usually the fastest; try Vulkan or OpenGL only if the game stutters. Restart to apply.', withButton(choice('gpuBackend', backends, () => { b.hidden = false; }), b), true); })()),

      section('shop', 'Shop',
        row('Transparent Shop', 'No background or borders on the hat / accessory shop.', toggle('shopClear')),
        row('Hide Hat Names', 'Only the pictures, prices and buttons.', toggle('shopNoNames')),
        row('4-Hat Pages', 'The shop shows 4 hats at a time; each mouse-wheel notch turns one page.', toggle('shopPages')),
        row('Click-Through Shop', 'Clicks on the shop\'s empty space (and on your equipped hat) go to the game.', toggle('shopClickThrough')),
        row('Lock Aim Over Shop', 'While the mouse is over the shop list, you keep aiming where you were.', toggle('shopAimLock')),
        row('Middle-Click Unequip', 'Middle-click your equipped hat to take it off (presses the game\'s own Unequip button).', toggle('shopMiddleUnequip'))),

      section('stats', 'Stats',
        row('Stats Box', 'A small box with FPS, frame time, input, ping, CPU, memory and graphics card. Drag it anywhere. F3 shows / hides it.', toggle('statsBox')),
        row('Frames', 'FPS, cap, frame time, longest main-thread task.', toggle('statsFrame')),
        row('Input', 'Mouse moves a second, button held, moves batched.', toggle('statsInput')),
        row('Network', 'Ping and server updates a second.', toggle('statsNet')),
        row('CPU', 'Client, page and GPU process CPU (in cores) and the whole computer\'s CPU.', toggle('statsCpu')),
        row('Memory', 'Client memory and the computer\'s free memory.', toggle('statsMem')),
        row('Power', 'Battery or plugged in.', toggle('statsPower')),
        row('Graphics Card', 'Which graphics card and backend draw the game.', toggle('statsGpu'))),

      section('visuals', 'Visuals',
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
        note('F1', 'Hides / shows all of the visuals above while you play.')),

      section('keystrokes', 'Keystrokes',
        row('Key Grid', 'Number and letter keys, lit while held.', toggle('ksKeys')),
        row('Modifier Keys', 'Tab, Shift, Alt and Space.', toggle('ksMods')),
        row('Mouse Buttons', 'Left, middle, right and side buttons.', toggle('ksMouse')),
        row('FPS / CPS', 'Frames per second, clicks per second and your best CPS.', toggle('ksStats')),
        row('Scroll Counter', 'Mouse wheel up / down count.', toggle('ksScroll')),
        row('Aim Dial', 'Direction and distance of your mouse from your player.', toggle('ksDial')),
        row('Input History', 'Your last keys and clicks, newest on top.', toggle('ksHistory')),
        note('F2', 'Hides / shows the keystrokes alone (F1 hides them with the other visuals). Only shown in a match. Each part can be moved with Edit HUD Layout.')),

      section('other', 'Other',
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
        (() => { const b = restartButton(); return row('Plain Mode', 'Plays exactly like the browser: no FPS unlock, no frame pacing, no resolution change, no visuals, no lighter UI, no ad blocker, no network monitor, no Escape menu. Use it to check whether the client causes a problem. Restart to apply.', withButton(toggle('plainMode', 'On', 'Off', () => { b.hidden = false; }), b), true); })()),

      section('trouble', 'Troubleshooting',
        el('div', { class: 'info' }, 'Turn these off one at a time to find what causes a problem. Plain Mode overrides all of them.'),
        (() => { const b = restartButton(); return row('FPS Unlock', 'Lifts the browser engine\'s 60 Hz / screen-refresh limit. Off = normal browser frame rate. Restart to apply.', withButton(toggle('fpsUnlock', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
        (() => { const b = reloadButton(); return row('Visuals', 'All of the VISUALS layers at once. Reload to apply.', withButton(toggle('visualsOn', 'On', 'Off', () => { b.hidden = false; }), b), true); })(),
        row('Network Monitor', 'Counts server messages for the Network Readout and the log (from outside the page). Applies right away.', toggle('netMonitor'))),
    );

    const tabs = el('div', { class: 'tabs' });
    for (const [id, title, node] of sections) {
      tabs.append(el('button', { class: 'tab', 'data-id': id, onclick: () => { body.scrollTo({ top: node.offsetTop - body.offsetTop - 4 }); } }, title));
    }
    const paintTabs = () => {
      let cur = sections[0][0];
      for (const [id, , node] of sections) if (node.offsetTop - body.offsetTop - 30 <= body.scrollTop) cur = id;
      for (const t of tabs.children) t.classList.toggle('on', t.dataset.id === cur);
    };
    body.addEventListener('scroll', paintTabs, { passive: true });

    const panel = el('div', { class: 'panel', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'top' },
        el('h1', {}, 'Client Settings'),
        el('button', { class: 'x', title: 'Close', onclick: closeAll }, '×')),
      tabs, body,
      el('div', { class: 'foot' },
        el('span', {}, 'Everything applies right away unless it says otherwise. Cmd/Ctrl + , opens this; Escape in a match opens the quick menu.'),
        el('button', { class: 'btn primary', onclick: closeAll }, 'Done')));

    const backdrop = el('div', { class: 'backdrop', onclick: closeAll }, panel);

    // Escape menu
    const escNote = el('div', { class: 'hint' }, 'Esc closes this menu.');
    const askText = el('p', {}, '');
    const askYes = el('button', { class: 'btn red' }, 'Leave');
    let askAction = null;
    askYes.addEventListener('click', () => { const a = askAction; closeAll(); if (a) a(); });
    const ask = (text, yes, action) => { askText.textContent = text; askYes.textContent = yes; askAction = action; esc.classList.add('asking'); };
    const esc = el('div', { class: 'esc', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'top' }, el('h1', {}, 'Menu'), el('button', { class: 'x', title: 'Resume', onclick: closeAll }, '×')),
      el('div', { class: 'list' },
        el('button', { class: 'btn primary', onclick: closeAll }, 'Resume'),
        el('button', { class: 'btn blue', onclick: () => { closeAll(); window.postMessage({ __mmc: 'hud-edit', on: true }, '*'); } }, 'Edit HUD Layout'),
        el('div', { class: 'split' },
          el('button', { class: 'btn wood', onclick: openGameSettings }, 'Game Settings'),
          el('button', { class: 'btn wood', onclick: () => { closeEsc(); showPanel(); } }, 'Client Settings')),
        el('div', { class: 'split' },
          el('button', { class: 'btn red', onclick: () => ask('Leave this match and go back to the main menu? You lose this life\'s progress.', 'Leave Match', () => ipcRenderer.send('mmc:quit-match')) }, 'Quit Match'),
          el('button', { class: 'btn', onclick: () => ask('Close MooMoo Client?', 'Quit to Desktop', () => ipcRenderer.send('mmc:quit-app')) }, 'Quit to Desktop'))),
      el('div', { class: 'confirm' }, askText,
        el('div', { class: 'split', style: 'display:flex;gap:9px' }, askYes,
          el('button', { class: 'btn', style: 'flex:1', onclick: () => esc.classList.remove('asking') }, 'Cancel'))),
      escNote);
    askYes.style.flex = '1';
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
    return { backdrop, escBackdrop, esc, paintTabs, gear, escNote, toast, toastText, toastBtn, gpuInfo };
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
    closeEsc();
    ui.gpuInfo.textContent = gpuText();
    if (zoomCtl) zoomCtl.paint();
    closeGameSettings();
    panelOpen = true;
    ui.backdrop.classList.add('open');
    if (ui.paintTabs) requestAnimationFrame(ui.paintTabs);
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
    if (ui) { ui.escBackdrop.classList.remove('open'); ui.esc.classList.remove('asking'); }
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

  // Settings changed elsewhere (zoom shortcuts, F3, the HUD editor).
  ipcRenderer.on('mmc:cfg', (_e, key, value) => {
    if (!state) return;
    state[key] = value;
    if (key === 'zoom' && zoomCtl) zoomCtl.paint();
  });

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
        // Escape steps back: a Quit question -> the menu; anything else -> close all
        if (escOpen && ui && ui.esc.classList.contains('asking')) { ui.esc.classList.remove('asking'); return; }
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
