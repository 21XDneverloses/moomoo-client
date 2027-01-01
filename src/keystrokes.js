'use strict';

// Keystrokes overlay, from the user's "MooMoo.io Keystrokes" userscript.
// Only passive input listeners and its own DOM: no game data, no hooks,
// nothing sent. The whole overlay has one master switch (keystrokes) and every
// part is its own client setting (KEYSTROKES section), applied live. With the
// master switch off (or every part off) nothing is built, drawn or updated:
//   keystrokes master switch
//   ksKeys     number + letter rows      ksMods    Tab / Shift / Alt / Space
//   ksMouse    mouse buttons             ksStats   FPS / CPS counter
//   ksScroll   scroll counter            ksDial    aim dial
//   ksHistory  input history
// Panels collapse when their parts are off; with everything off nothing is
// shown. F2 shows / hides the keystrokes alone, the client's F1 hides it with
// the other visuals, and it only shows while in a match.

module.exports = function keystrokesPage(initial) {
  'use strict';
  const KEY = Symbol.for('moomoo.standalone.keystrokes.v1');
  if (globalThis[KEY]) return;
  const cfg = Object.assign({}, initial);
  let gameFps = null;   // the game's real frame rate, from the client (once a second)
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.__mmc === 'cfg') cfg[e.data.key] = e.data.value;
    else if (e.data.__mmc === 'fps') gameFps = Math.round(Number(e.data.fps) || 0);
  });

  // ---- layout -------------------------------------------------------------
  const ROWS = [
    [['Digit1', '1'], ['Digit2', '2'], ['Digit3', '3'], ['Digit4', '4'], ['Digit5', '5'], ['Digit6', '6'], ['Digit7', '7'], ['Digit8', '8'], ['Digit9', '9'], ['Digit0', '0']],
    [['KeyQ', 'Q'], ['KeyW', 'W'], ['KeyE', 'E'], ['KeyR', 'R'], ['KeyT', 'T'], ['KeyY', 'Y'], ['KeyU', 'U'], ['KeyI', 'I'], ['KeyO', 'O'], ['KeyP', 'P']],
    [['KeyA', 'A'], ['KeyS', 'S'], ['KeyD', 'D'], ['KeyF', 'F'], ['KeyG', 'G'], ['KeyH', 'H'], ['KeyJ', 'J'], ['KeyK', 'K'], ['KeyL', 'L'], ['Semicolon', ';']],
    [['KeyZ', 'Z'], ['KeyX', 'X'], ['KeyC', 'C'], ['KeyV', 'V'], ['KeyB', 'B'], ['KeyN', 'N'], ['KeyM', 'M'], ['Comma', ','], ['Period', '.'], ['Slash', '/']],
  ];
  const MODS = [['Tab', 'TAB'], ['Shift', 'SHIFT'], ['Alt', 'ALT'], ['Space', '␣']];
  const MOUSE = [['M0', 'LB'], ['M1', 'MB'], ['M2', 'RB'], ['M3', 'MB4'], ['M4', 'MB5']];
  const LABELS = {};
  for (const row of ROWS) for (const [c, l] of row) LABELS[c] = l;
  for (const [c, l] of [...MODS, ...MOUSE]) LABELS[c] = l;
  const normalize = (code) => /^(Shift|Alt)(Left|Right)$/.test(code) ? code.replace(/(Left|Right)$/, '') : code;

  // Some keyboard software on Windows sends keys with no code (Right Shift
  // often): read which key it was from the rest of the event.
  const codeOf = (e) => {
    if (e.code) return normalize(e.code);
    if (e.key === 'Shift' || e.key === 'Alt' || e.key === 'Tab') return e.key;
    if (e.key === ' ') return 'Space';
    const n = e.keyCode;
    return n >= 65 && n <= 90 ? 'Key' + String.fromCharCode(n) : n >= 48 && n <= 57 ? 'Digit' + (n - 48) : '';
  };

  // ---- styles -------------------------------------------------------------
  const css = `
  #mmks{position:fixed;left:8px;top:90px;z-index:101;pointer-events:none;user-select:none;
    font-family:'Hammersmith One',sans-serif;color:rgba(255,255,255,.82);display:flex;gap:6px;align-items:flex-start;
    transform-origin:0 0;}
  #mmks.off,.mmks .gone,.mmks-w.gone{display:none!important}
  .mmks .col{display:flex;flex-direction:column;gap:6px}
  .mmks .panel{background:rgba(0,0,0,.22);border-radius:7px}
  .mmks .keys{padding:6px 6px 4px;display:flex;flex-direction:column;gap:2px}
  .mmks .row{display:flex;justify-content:space-between}
  .mmks .k{min-width:24px;height:22px;line-height:22px;text-align:center;font-size:12px;border-radius:4px;
    transition:color .08s,text-shadow .08s,background .08s}
  .mmks .wide .k{min-width:44px}
  .mmks .k.on{color:#fff;background:rgba(255,255,255,.12);
    text-shadow:0 0 4px #fff,0 0 9px rgba(220,255,200,.9),0 0 16px rgba(200,255,180,.6)}
  .mmks .stats{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;height:48px}
  .mmks .nums,.mmks-w.nums{font-size:10px;line-height:12px;color:#a8d86a;min-width:70px}
  .mmks .wheel,.mmks-w.wheel{display:flex;flex-direction:column;gap:3px;position:relative}
  .mmks .wheel div,.mmks-w.wheel div{display:flex;align-items:center;gap:4px;font-size:8px;color:rgba(255,255,255,.45)}
  .mmks .wheel b,.mmks-w.wheel b{display:inline-block;width:15px;height:15px;line-height:13px;text-align:center;font-size:10px;
    border:1px solid rgba(255,255,255,.25);border-radius:3px;color:rgba(255,255,255,.6);font-weight:normal}
  .mmks .wheel div.on b,.mmks-w.wheel div.on b{color:#fff;border-color:rgba(255,255,255,.7);box-shadow:0 0 6px rgba(255,255,255,.5)}
  .mmks .wheel div.on,.mmks-w.wheel div.on{color:#fff}
  .mmks .dial{width:40px;height:40px;border:1.5px dashed rgba(255,255,255,.55);border-radius:50%;position:relative}
  .mmks .dial span{position:absolute;left:50%;top:50%;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;
    background:#e8ffd8;box-shadow:0 0 5px rgba(220,255,200,.9)}
  .mmks .hist,.mmks-w.hist{width:26px;padding:6px 0;display:flex;flex-direction:column;align-items:center;gap:2px;overflow:hidden}
  .mmks .hist div,.mmks-w.hist div{font-size:9px;height:13px;line-height:13px;color:#fff;
    text-shadow:0 0 4px rgba(220,255,200,.9),0 0 8px rgba(200,255,180,.5)}
  .mmks-w.float{z-index:101;pointer-events:none;user-select:none;font-family:'Hammersmith One',sans-serif;color:rgba(255,255,255,.82);
    background:rgba(0,0,0,.22);border-radius:7px;padding:6px}
  .mmks-w.float.wheel,.mmks-w.float.nums{padding:6px 10px}
  .mmks-w.float.hist{padding:6px 0}
  `;

  // ---- state --------------------------------------------------------------
  const held = new Set();
  const clicks = [];            // timestamps of mouse clicks (last 1s)
  let peakCps = 0;
  const history = [];           // {label, at}
  const wheel = { up: { n: 0, at: 0 }, down: { n: 0, at: 0 } };
  let mx = 0, my = 0, hasMouse = false;   // last mouse position (numbers only)
  let fps = 0;
  let selfEnabled = true;
  try { selfEnabled = localStorage.getItem('standalone_keystrokes_enabled') !== '0'; } catch { /* ignore */ }

  const els = {};
  const keyEls = new Map();
  let root = null;

  function build() {
    if (root || !document.body) return;
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);

    // Each part sits in its own wrapper ("mmks-w"), so the HUD editor can
    // take any part out of the group and place it on its own.
    root = document.createElement('div');
    root.id = 'mmks';
    root.className = 'mmks';
    const left = div('col');
    els.hist = div('mmks-w mmks panel hist');
    els.keys = div('panel keys');
    els.letterRows = ROWS.map((row) => makeRow(row));
    els.modRow = makeRow(MODS, 'wide');
    els.mouseRow = makeRow(MOUSE, 'wide');
    els.grid = div('mmks-w mmks'); els.grid.style.cssText = 'display:flex;flex-direction:column;gap:2px';
    els.grid.append(...els.letterRows);
    els.mods = div('mmks-w mmks'); els.mods.append(els.modRow);
    els.mouse = div('mmks-w mmks'); els.mouse.append(els.mouseRow);
    els.keys.append(els.grid, els.mods, els.mouse);

    els.stats = div('panel stats');
    els.nums = div('mmks-w mmks nums');
    els.wheel = div('mmks-w mmks wheel');
    els.up = div(''); els.up.innerHTML = '<b>↑</b><span>x0</span>';
    els.down = div(''); els.down.innerHTML = '<b>↓</b><span>x0</span>';
    els.wheel.append(els.up, els.down);
    els.dialW = div('mmks-w mmks');
    els.dial = div('dial');
    els.dot = document.createElement('span');
    els.dial.appendChild(els.dot);
    els.dialW.append(els.dial);
    els.stats.append(els.nums, els.wheel, els.dialW);

    left.append(els.keys, els.stats);
    root.append(left, els.hist);
    document.body.appendChild(root);

    PARTS = [['ks-keys', 'Key Grid', els.grid, 'ksKeys', els.keys], ['ks-mods', 'Modifier Keys', els.mods, 'ksMods', els.keys],
      ['ks-mouse', 'Mouse Buttons', els.mouse, 'ksMouse', els.keys], ['ks-stats', 'FPS / CPS', els.nums, 'ksStats', els.stats],
      ['ks-scroll', 'Scroll Counter', els.wheel, 'ksScroll', els.stats], ['ks-dial', 'Aim Dial', els.dialW, 'ksDial', els.stats],
      ['ks-history', 'Input History', els.hist, 'ksHistory', root]];
    const hud = window[Symbol.for('mmc.hud')];
    if (hud) for (const [id, label, el] of PARTS) hud.register({ id, label, el, home: true, baseScale: () => uiScale, z: 101 });
  }
  let PARTS = [];
  let uiScale = 1;
  function div(cls) { const d = document.createElement('div'); if (cls) d.className = cls; return d; }
  function makeRow(items, extra) {
    const row = div('row' + (extra ? ' ' + extra : ''));
    for (const [code, label] of items) {
      const k = div('k'); k.textContent = label; row.appendChild(k);
      keyEls.set(code, k);
    }
    return row;
  }

  // ---- input (passive listeners only) -----------------------------------
  function press(code, now) {
    if (!code || held.has(code)) return;
    held.add(code);
    const k = keyEls.get(code); if (k) k.classList.add('on');
    const label = LABELS[code];
    if (label) { history.unshift({ label, at: now }); if (history.length > 14) history.length = 14; }
  }
  function release(code) { held.delete(code); const k = keyEls.get(code); if (k) k.classList.remove('on'); }
  function releaseAll() { for (const c of [...held]) release(c); }
  // Mouse buttons still reported held by the browser (bit per button).
  const BUTTON_BIT = { M0: 1, M1: 4, M2: 2, M3: 8, M4: 16 };

  const opts = { capture: true, passive: true };
  const editing = () => !!window[Symbol.for('mmc.hudEdit')];
  // a box that takes text (the game's rule: not a checkbox, slider, button, colour or file input)
  const typing = (n) => !!n && !!n.tagName && (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable || (n.tagName === 'INPUT' && !{ checkbox: 1, radio: 1, button: 1, submit: 1, reset: 1, range: 1, color: 1, file: 1, image: 1 }[(n.type || 'text').toLowerCase()]));
  // The browser can lose a key release (Cmd+key on a Mac never sends the
  // letter's keyup; Alt-Tab, menus and the context menu swallow others), which
  // left keys lit forever. Every event carries the real modifier state, so a
  // modifier that is not down is released here; Meta releases the other keys.
  function syncMods(e) {
    if (!e.shiftKey) release('Shift');
    if (!e.altKey) release('Alt');
  }
  addEventListener('keydown', (e) => {
    // F2 is brightness on a Mac laptop (needs Fn), so Cmd/Ctrl+Shift+K works too.
    if ((e.code === 'F2' || (e.code === 'KeyK' && e.shiftKey && (e.metaKey || e.ctrlKey))) && !e.repeat && !typing(e.target)) { setSelf(!selfEnabled); return; }
    syncMods(e);
    if (e.repeat || typing(e.target) || editing()) return;
    press(codeOf(e), performance.now());
  }, opts);
  addEventListener('keyup', (e) => {
    release(codeOf(e));
    syncMods(e);
    if (e.key === 'Meta' || e.code === 'MetaLeft' || e.code === 'MetaRight') { for (const c of [...held]) if (c[0] !== 'M' || c.length > 2) release(c); }
  }, opts);
  // Mouse buttons: count a click only on the game itself (not on menus, the
  // settings panel or the HUD editor).
  const onGame = (t) => !!t && (t.id === 'gameCanvas' || t.id === 'touch-controls-fullscreen');
  addEventListener('mousedown', (e) => {
    if (editing()) return;
    const now = performance.now();
    press('M' + e.button, now);
    if ((e.button === 0 || e.button === 2) && onGame(e.target)) clicks.push(now);
  }, opts);
  addEventListener('mouseup', (e) => release('M' + e.button), opts);
  addEventListener('contextmenu', () => release('M2'), opts);
  addEventListener('dragend', () => { release('M0'); release('M2'); }, opts);
  addEventListener('wheel', (e) => {
    if (!e.deltaY) return;
    const w = e.deltaY < 0 ? wheel.up : wheel.down, now = performance.now();
    if (now - w.at > 1000) w.n = 0;
    w.n++; w.at = now;
  }, opts);
  // The pointer comes from the client's shared input record when it draws
  // (one passive listener for the whole client); only without it, its own.
  const INPUT = window[Symbol.for('mmc.input')];
  if (!INPUT) addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; hasMouse = true; }, opts);
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  function setSelf(v) {
    selfEnabled = !!v;
    try { localStorage.setItem('standalone_keystrokes_enabled', selfEnabled ? '1' : '0'); } catch { /* ignore */ }
  }

  // ---- render loop --------------------------------------------------------
  const set = (el, prop, v) => { if (el[prop] !== v) el[prop] = v; };
  const gone = (el, off) => el.classList.toggle('gone', off);
  let lastHist = '';
  // Updated once per real game frame, at most 60 times a second (a
  // requestAnimationFrame loop of its own runs thousands of times a second
  // with FPS unlock: that was the 3k "FPS" and the lag). The readout shows the
  // game's real FPS from the client.
  function frame() {
    const now = performance.now();
    fps = gameFps != null ? gameFps : fps;
    const master = cfg.keystrokes !== false;
    const any = master && (cfg.ksKeys || cfg.ksMods || cfg.ksMouse || cfg.ksStats || cfg.ksScroll || cfg.ksDial || cfg.ksHistory);
    if (!any && !root) return;
    if (any) build();
    if (!root) return;
    // a mouse button the browser no longer reports as held is released
    if (INPUT && typeof INPUT.buttons === 'number') for (const code of ['M0', 'M1', 'M2', 'M3', 'M4']) if (held.has(code) && !(INPUT.buttons & BUTTON_BIT[code])) release(code);

    // visibility: any part on + F2 + the client's F1 + only while in game
    // (the HUD editor shows every part that is switched on)
    const editing = !!window[Symbol.for('mmc.hudEdit')];
    const show = any && (editing || (selfEnabled && window[Symbol.for('mmc.visualsShown')] !== false && document.body.classList.contains('hud')));
    root.classList.toggle('off', !show);
    // which parts (a part placed on its own lives outside the group)
    for (const [, , el, key] of PARTS) gone(el, !show || !cfg[key]);
    const inGroup = (group) => PARTS.some(([, , el, key, home]) => home === group && el.parentNode === group && cfg[key]);
    gone(els.keys, !inGroup(els.keys));
    gone(els.stats, !inGroup(els.stats));
    if (!show) return;

    // scale with the window like the game UI does
    uiScale = Math.max(0.75, Math.min(1.6, Math.sqrt(innerWidth * innerHeight / (1920 * 1080))));
    set(root.style, 'transform', 'scale(' + uiScale.toFixed(3) + ')');

    // CPS
    while (clicks.length && now - clicks[0] > 1000) clicks.shift();
    peakCps = Math.max(peakCps, clicks.length);
    if (cfg.ksStats) set(els.nums, 'innerHTML', fps + ' FPS<br>' + clicks.length + ' CPS<br>' + peakCps + ' MCPS');

    // wheel
    for (const [dir, el] of [['up', els.up], ['down', els.down]]) {
      const w = wheel[dir];
      if (now - w.at > 1000) w.n = 0;
      el.classList.toggle('on', now - w.at < 300);
      set(el.lastChild, 'textContent', 'x' + w.n);
    }

    // aim dial (direction + distance of cursor from screen centre)
    let dx = 0, dy = 0;
    if (INPUT && INPUT.moves) { mx = INPUT.x; my = INPUT.y; hasMouse = true; }
    if (hasMouse) {
      const vx = mx - innerWidth / 2, vy = my - innerHeight / 2;
      const d = Math.hypot(vx, vy), r = Math.min(innerWidth, innerHeight) / 2;
      if (d > 0) { const t = Math.min(1, d / r) * 14; dx = vx / d * t; dy = vy / d * t; }
    }
    set(els.dot.style, 'transform', 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)');

    // input history (newest on top, fades after 2.5s)
    while (history.length && now - history[history.length - 1].at > 4000) history.pop();
    const key = history.map((h) => h.label + h.at).join('|');
    if (key !== lastHist) {
      lastHist = key;
      els.hist.replaceChildren(...history.map((h) => { const d = div(''); d.textContent = h.label; return d; }));
    }
    history.forEach((h, i) => {
      const age = now - h.at;
      const o = age < 2500 ? 1 : Math.max(0, 1 - (age - 2500) / 1500);
      const el = els.hist.children[i];
      if (el) set(el.style, 'opacity', String(o));
    });
  }
  const FRAME_HOOKS = Symbol.for('mmc.frameHooks');
  let lastRun = 0, lastHook = 0;
  const run = () => { const n = performance.now(); if (n - lastRun < 16) return; lastRun = n; frame(); };
  const hooks = window[FRAME_HOOKS] || (window[FRAME_HOOKS] = new Set());
  hooks.add(() => { lastHook = performance.now(); run(); });
  // fallback while the game loop is not running (e.g. a hidden window)
  setInterval(() => { if (performance.now() - lastHook > 250) run(); }, 100);

  globalThis[KEY] = {
    get enabled() { return selfEnabled; },
    set enabled(v) { setSelf(v); },
    resetPeak() { peakCps = 0; },
  };
};
