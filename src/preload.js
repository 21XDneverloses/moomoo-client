'use strict';

// Runs before the game's own scripts. It hands the game-page tweaks to the
// page itself (the "main world"), and relays the FPS cap and FPS counter
// between the page and the app.

const { contextBridge, ipcRenderer } = require('electron');

const config = ipcRenderer.sendSync('mmc:config');

// The app is about to hide and show the page in the same instant (framereset.js).
// The page would see that as leaving the window and coming back, and the game
// lets go of the keys then. So for a moment nobody hears about it. First in
// line on purpose: must stay above everything else that listens.
{
  let until = 0;
  const quiet = (e) => { if (e.isTrusted && performance.now() < until) e.stopImmediatePropagation(); };
  for (const k of ['blur', 'focus', 'focusin', 'focusout', 'visibilitychange']) window.addEventListener(k, quiet, true);
  ipcRenderer.on('mmc:blink', () => {
    until = performance.now() + 300;
    // Really left in that moment (alt-tab): say so afterwards.
    setTimeout(() => { if (!document.hasFocus()) window.dispatchEvent(new Event('blur')); }, 320);
    ipcRenderer.send('mmc:blink-ready');
  });
}

// Electron has no window.prompt(), which the game uses to ask for a private
// lobby's password. Always installed, whatever the other settings say.
require('./prompt/page')(contextBridge, ipcRenderer);

// Logs moomoo's "Checking you're human" box (open, text, how long) to
// diagnostics.log. Watches only; always on.
require('./humancheck')(ipcRenderer);

function pageTweaks(cfg, napSync) {
  'use strict';

  // Settings changed in the panel arrive here and apply live.
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg') {
      cfg[e.data.key] = e.data.value;
      // The game reads its grid setting only when the page loads.
      if (e.data.key === 'hideGrid') {
        try { localStorage.setItem('show_grid', e.data.value ? 'false' : 'true'); } catch (err) { /* ignore */ }
      }
    }
  });

  // ---- Mouse input: one shared record, and batching of held-button moves ----
  // All of the client's own overlays read the pointer from this one record
  // (written by a single passive listener) when they draw, instead of each
  // doing work per mouse event.
  const INPUT = window[Symbol.for('mmc.input')] = { x: innerWidth / 2, y: innerHeight / 2, buttons: 0, moves: 0 };
  let lastMoveAt = 0;
  const inputStats = { heldMovesTotal: 0, heldMoves: 0, moves: 0, downs: 0, keys: 0, wheel: 0, coalesced: 0, heldMs: 0, heldAt: 0 };
  const held = (b) => {
    const now = performance.now();
    if (INPUT.buttons && inputStats.heldAt) inputStats.heldMs += now - inputStats.heldAt;
    INPUT.buttons = b; inputStats.heldAt = b ? now : 0;
  };
  // Mouse batching (automatic, see "Strict auto" below): while a mouse button
  // is held over the game, the game gets at most one mouse move per drawn game
  // frame (the first one after the frame); the rest of that frame's moves are
  // not passed on to it. The game
  // only stores the pointer position from a move (it reads it when it draws
  // and on its own aim timer), so this changes nothing it sends: the position
  // it reads is at most one frame older (~1-3 ms at the usual frame rates, and
  // never more than 8 ms). Clicks, presses and releases are never touched;
  // moves without a button held, and moves over menus, are never touched.
  let moveGivenThisFrame = false, moveGivenAt = 0;

  // ---- Strict auto: input and network before extra frames ----
  // Always automatic (no settings). Two levels, each 0-3:
  //   yield level : the empty engine frames of the FPS unlock hand the main
  //                 thread to waiting tasks (network messages, timers) at
  //                 least every 8 / 4 / 2 ms, and from level 1 also once after
  //                 every drawn game frame (a guaranteed slice per frame).
  //                 Never below level 1.
  //   batch level : while a button is held over the game, the game gets one
  //                 mouse move per drawn frame, and moves at least 0 / 2 / 4 ms
  //                 apart (never more than 8 ms apart).
  // Strict = raised at the first sign of trouble, lowered slowly:
  //   - any task that waited >= 20 ms, or any long task (> 50 ms)  -> +1 now
  //   - held-button moves arriving faster than game frames (and > 100/s)
  //                                                       -> at least level 1
  //   - lowered one step only after 5 calm seconds in a row
  //     (calm = task wait < 10 ms, no long task, no frame gap > 40 ms,
  //      held moves not above the frame rate)
  // Clicks and keys also go first: when Chromium reports one waiting
  // (isInputPending, discrete input), the loop yields at once where that
  // can't delay a game frame.
  const AUTO = { yieldLvl: 1, batchLvl: 0, calm: 0, raisedAt: 0, why: '' };
  const yieldLevel = () => AUTO.yieldLvl;
  const batchLevel = () => AUTO.batchLvl;
  const YIELD_MS = [Infinity, 8, 4, 2], BATCH_GAP = [0, 0, 2, 4];
  function autoRaise(why, yieldTo, batchTo) {
    const now = performance.now();
    if (now - AUTO.raisedAt < 250) { AUTO.calm = 0; return; }   // one step per burst
    const step = (cur, to) => Math.min(3, to === '+' ? Math.max(1, cur + 1) : Math.max(cur, to || 0));
    const y = Math.max(1, step(AUTO.yieldLvl, yieldTo)), b = step(AUTO.batchLvl, batchTo);
    AUTO.calm = 0;
    if (y === AUTO.yieldLvl && b === AUTO.batchLvl) return;
    AUTO.yieldLvl = y; AUTO.batchLvl = b; AUTO.raisedAt = now; AUTO.why = why;
  }
  function onTaskWait(ms) { if (ms >= 30) lastBlockedAt = performance.now() - ms; if (ms >= 20) autoRaise('stall', '+', INPUT.buttons ? '+' : 0); }
  function onLongTask() { autoRaise('longtask', '+', INPUT.buttons ? '+' : 0); }
  // Quick check every 250 ms: held moves outrunning the game's frames.
  let qAt = 0, qMoves = 0, qFrames = 0, gameFrames = 0;
  function quickInputCheck(now) {
    if (now - qAt < 250) return;
    const m = inputStats.heldMovesTotal - qMoves, f = gameFrames - qFrames;
    qAt = now; qMoves = inputStats.heldMovesTotal; qFrames = gameFrames;
    if (m > 25 && m > f) autoRaise('input', 1, 1);
  }
  function autoSecond(sec) {
    const flood = sec.heldMoves > 100 && sec.heldMoves > sec.frames;
    if (flood) autoRaise('input', 1, 1);
    const calm = sec.taskMax < 10 && sec.longN === 0 && sec.gapMax < 40 && !flood;
    AUTO.calm = calm ? AUTO.calm + 1 : 0;
    if (AUTO.calm >= 5 && (AUTO.yieldLvl > 1 || AUTO.batchLvl)) {
      AUTO.calm = 0;
      if (AUTO.yieldLvl > 1) AUTO.yieldLvl--;
      if (AUTO.batchLvl) AUTO.batchLvl--;
      if (AUTO.yieldLvl <= 1 && !AUTO.batchLvl) AUTO.why = '';
    }
  }
  const autoText = () => `yield=${yieldLevel()} batch=${batchLevel()}${AUTO.why ? ' autoWhy=' + AUTO.why : ''} ipYields=${diag.ipYields}`;
  const gameArea = (t) => !!t && (t.id === 'touch-controls-fullscreen' || t.id === 'gameCanvas');
  window.addEventListener('mousemove', (e) => {
    INPUT.x = e.clientX; INPUT.y = e.clientY; INPUT.moves++; lastMoveAt = performance.now();
    inputStats.moves++;
    if (e.buttons !== INPUT.buttons) held(e.buttons);
    if (!e.buttons || !gameArea(e.target)) return;
    inputStats.heldMoves++; inputStats.heldMovesTotal++;
    const lvl = batchLevel();
    if (!lvl) return;
    const now = performance.now(), since = now - moveGivenAt;
    if ((moveGivenThisFrame || since < BATCH_GAP[lvl]) && since < 8) { e.stopImmediatePropagation(); inputStats.coalesced++; return; }
    moveGivenThisFrame = true; moveGivenAt = now;
  }, { capture: true, passive: true });
  // Input delay meter (diagnostics only): for every click and key press,
  // how long until the page handles it (dispatch) and until the end of the
  // first game frame drawn after it (input -> frame). Display latency is on top.
  const inLat = { n: 0, dispatchMax: 0, frameMax: 0, frameSum: 0, frameN: 0, pending: [], keyMax: 0, clickMax: 0, waits: [], movedRecently: 0 };
  const noteInput = (e) => {
    const now = performance.now();
    inLat.n++;
    const w = now - e.timeStamp;
    inLat.dispatchMax = Math.max(inLat.dispatchMax, w);
    if (e.type === 'keydown') inLat.keyMax = Math.max(inLat.keyMax, w); else inLat.clickMax = Math.max(inLat.clickMax, w);
    if (inLat.waits.length < 200) inLat.waits.push(w);
    if (now - lastMoveAt < 20) inLat.movedRecently++;
    if (inLat.pending.length < 32) inLat.pending.push(e.timeStamp);
  };
  window.addEventListener('mousedown', (e) => { inputStats.downs++; held(e.buttons); noteInput(e); }, { capture: true, passive: true });
  window.addEventListener('mouseup', (e) => held(e.buttons), { capture: true, passive: true });
  window.addEventListener('blur', () => held(0));
  // Window focus, for diagnostics: the game drops new projectiles while its
  // window is blurred (until it sees a focus event again).
  const winFocus = { blurs: 0, focuses: 0 };
  window.addEventListener('blur', (e) => { if (e.target === window) winFocus.blurs++; });
  window.addEventListener('focus', (e) => { if (e.target === window) winFocus.focuses++; });
  window.addEventListener('keydown', (e) => { inputStats.keys++; if (!e.repeat) noteInput(e); }, { capture: true, passive: true });
  window.addEventListener('wheel', () => { inputStats.wheel++; }, { capture: true, passive: true });

  // ---- Lower render resolution ----
  // The game sizes its canvases from devicePixelRatio when "native resolution" is on.
  // With page zoom the browser's own devicePixelRatio already includes the
  // zoom; the override keeps the same pixels-per-screen-pixel at any zoom.
  // Render Scaling and Zoom apply live: the game reads devicePixelRatio only
  // when it sets its resolution option, so after a change the client asks the
  // game to set it again (window.__mmcNative, bundle-patch.js 'native'). Below
  // 100 % the value is the screen's scale x Render Scaling x zoom; at 100 %
  // the browser's own value.
  {
    const own = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') || Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio');
    const native = () => (own && own.get ? own.get.call(window) : 1) || 1;
    const pct = () => Number(cfg.renderPct) || 100;
    if (cfg.screenScale > 0 && own && own.get) {
      Object.defineProperty(window, 'devicePixelRatio', {
        configurable: true,
        get: () => (pct() < 100 ? cfg.screenScale * pct() / 100 * ((Number(cfg.zoom) || 100) / 100) : native()),
      });
    } else if (cfg.renderScale > 0) {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => cfg.renderScale * ((Number(cfg.zoom) || 100) / 100) });
    }
    let resTimer = 0, scaled = false;
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (e.source !== window || !d || d.__mmc !== 'cfg' || (d.key !== 'renderPct' && d.key !== 'zoom')) return;
      // after the zoom has been applied (the window resizes first) and once a slider stops
      // Render Scaling needs the game's Native Resolution, so moving that slider
      // turns it on; a zoom change leaves the player's own choice alone.
      if (d.key === 'renderPct') { scaled = pct() < 100; if (scaled) { try { localStorage.setItem('native_resolution', 'true'); } catch (err) { /* storage blocked */ } } }
      clearTimeout(resTimer);
      resTimer = setTimeout(() => {
        const on = scaled; scaled = false;
        try { if (typeof window.__mmcNative === 'function') window.__mmcNative(on); } catch (err) { /* the game's own setting stays */ }
      }, 120);
    });
  }

  // "Start with 100 resources" (the user's script): the game's own
  // follow-unlock flag (localStorage moofoll, normally set by the game's
  // "follow us" link). Set before the game's scripts read it; off removes it.
  const applyStartRes = () => {
    try {
      if (cfg.startRes !== false) localStorage.setItem('moofoll', 'true');
      else localStorage.removeItem('moofoll');
    } catch (e) { /* storage blocked */ }
  };
  applyStartRes();
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg' && e.data.key === 'startRes') {
      applyStartRes();
      // The game reads the flag when the page loads; its own follow function
      // sets it for this session too, so the next spawn already has it.
      if (cfg.startRes !== false && typeof window.follmoo === 'function') { try { window.follmoo(); } catch (err) { /* ignore */ } }
    }
  });

  try {
    // Only the starting values: after that the player's own choice in the
    // game's settings stays (it used to be switched back on at every load).
    if (!localStorage.getItem('mmc_gamedefs')) {
      localStorage.setItem('mmc_gamedefs', '1');
      localStorage.setItem('show_fps', 'true');
      if (cfg.renderScale > 0) localStorage.setItem('native_resolution', 'true');
    }
    if (cfg.hideGrid) localStorage.setItem('show_grid', 'false');
  } catch (e) { /* storage blocked: the game keeps its defaults */ }

  // ---- Game loop with an optional FPS cap ----
  // Uncapping itself comes from the app's engine switches, so the game's normal
  // requestAnimationFrame is already unlimited. This wrapper only adds a cap
  // and an FPS counter, and it always waits for a real browser frame, so input
  // and drawing never get starved.
  const nativeRAF = window.requestAnimationFrame.bind(window);
  let cap = cfg.activeCap || 0;
  let lastFrame = 0;
  let lastMs = 0;
  let frames = 0;
  let lastReport = performance.now();

  function count(now) {
    frames++;
    if (now - lastReport >= 1000) {
      window.postMessage({ __mmc: 'fps', fps: (frames * 1000) / (now - lastReport) }, '*');
      frames = 0;
      lastReport = now;
    }
  }

  // In capped mode the game skips some browser frames. A skipped frame draws
  // nothing, and Chromium then idles its frame clock back to ~60 FPS. Changing
  // one nearly invisible pixel on those frames keeps the uncapped clock going.
  let poke = null;
  let pokeOn = false;
  function keepClockRunning() {
    if (!poke) {
      if (!document.body) return;
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      c.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;z-index:2147483647';
      document.body.appendChild(c);
      poke = c.getContext('2d');
    }
    pokeOn = !pokeOn;
    poke.clearRect(0, 0, 1, 1);
    poke.fillStyle = pokeOn ? 'rgba(0,0,0,0.01)' : 'rgba(0,0,0,0.02)';
    poke.fillRect(0, 0, 1, 1);
  }

  // ---- "Unlimited" that never outruns the graphics card ----
  // When the game asks for more frames than the GPU can finish, finished
  // frames pile up and the browser stops for 200-300 ms at a time to let the
  // GPU catch up (measured on an M5 at ~800 FPS). So "Unlimited" works like
  // this (2026-12-06):
  //   - In a match it starts at 2x the screen's refresh rate and climbs 10%
  //     a second up to 85% (GPU Budget setting) of the GPU limit it has measured. It never tries
  //     anything higher during a match. With no limit measured yet it stays
  //     at 2x refresh.
  //   - The limit is measured in the lobby (main menu / death screen): 1 s
  //     after arriving, at most every 10 minutes, it climbs 50% every 250 ms
  //     until frames stop keeping up or pile up (about 2-3 s in all), and
  //     stores that rate. Pressing Play keeps what it reached so far. A hitch in the lobby
  //     costs nothing. Going into a match ends the test at once.
  //   - If frames still pile up in a match (a busy fight costs more than the
  //     menu), the pace drops to what the graphics card really finished. Late
  //     frames that cost no frames overall (Windows, another program) never
  //     lower it for long: see onGpuStall. The lower limit climbs back 5%
  //     after every 2 calm minutes, and with every lobby test.
  //   - The limit survives updates; it is forgotten only when the graphics
  //     backend, GPU choice or render % changes (cfg.pacerTag).
  // Fixed caps above 120 (Stall Guard) keep their own per-session pacing.
  const AUTO_MAX = Number(cfg.autoMax) || 2000;   // lower on Windows 10
  // Never pace below the screen's refresh rate (or 120): yielding only trims
  // the frames above it.
  const REFRESH = Number(cfg.refreshHz) || 60;
  const AUTO_MIN = Math.max(120, REFRESH);
  // No Limit range (2026-12-07): never below 200 FPS and never above 600-700
  // FPS, the top scaled by the screen: 60 Hz -> 600, 165 Hz and faster -> 700
  // (in 10s between). Lower if the platform's own maximum (autoMax) is lower.
  // Probing, learned limits and the GPU Budget all stay inside it.
  const UNL_MAX = Math.min(AUTO_MAX,
    Math.round((600 + Math.min(100, Math.max(0, REFRESH - 60) * 100 / 105)) / 10) * 10);
  const UNL_MIN = Math.min(200, UNL_MAX);
  const unlClamp = (v) => Math.min(UNL_MAX, Math.max(UNL_MIN, Math.round(v)));
  const START_FPS = unlClamp(2 * REFRESH);
  try { localStorage.setItem('mmc_unlrange', JSON.stringify({ min: UNL_MIN, max: UNL_MAX, start: START_FPS })); } catch (e) { /* ignore */ }
  // GPU Budget setting: the share of the measured limit Unlimited runs at.
  const budget = () => Math.min(0.95, Math.max(0.5, (Number(cfg.gpuBudget) || 85) / 100));
  const STALL_MS = 40;
  const PROBE_EVERY = 10 * 60000, PROBE_DELAY = 1000, PROBE_MAX_MS = 25000;
  let autoFps = START_FPS;
  let lastTick = 0;
  let calmSince = performance.now();
  let lastStall = 0;
  let ceiling = AUTO_MAX;        // the most the pacer may run at right now
  let ceilingCalmSince = performance.now();
  let recentFrames = [];
  let inMatch = cfg.inMatch !== false, altCap = !!cfg.altInUse;
  // The game window is in the background (another app focused, minimized):
  // the app lowers the cap then (Unfocused / Minimized Cap), the lobby GPU
  // test waits, and No Limit picks up where it was when you come back.
  let background = !!cfg.bgLimited, resumeAuto = 0;
  function setBackground(bg) {
    if (bg && !background && pacerMode === 'auto') resumeAuto = autoFps;
    // Back in front: lateness seen in the background doesn't count.
    if (!bg && background && NAP.off !== 'error') { NAP.off = ''; NAP.pauses = 0; NAP.late = 0; NAP.pauseUntil = -1e9; }
    // Switching windows makes a hitch of its own (Windows, the other app's
    // drawing). That is not the graphics card's limit: a stall waiting for its
    // verdict is dropped, and the next 1.5 s don't count (lastTick = 0).
    if (bg !== background) { pendingStall = null; lastTick = 0; recentFrames = []; calmSince = performance.now(); }
    // Stall Guard starts again from the full cap.
    if (!bg && background && pacerMode.startsWith('guard')) pacerMode = '';
    background = bg;
  }

  const TAG = String(cfg.pacerTag || '');
  const LEARN_KEY = 'mmc_gpu3';   // 3 (1.0.64): limits learned before could come from any hitch, each one 15% lower than the last
  let learned = null;   // { limit, matchLimit?, probedAt?, tag }
  try {
    for (const k of ['mmc_auto3', 'mmc_auto4', 'mmc_auto5', 'mmc_gpu1', 'mmc_gpu2']) localStorage.removeItem(k);
    const s = JSON.parse(localStorage.getItem(LEARN_KEY) || 'null');
    if (s && s.tag === TAG && s.limit >= AUTO_MIN) {
      // Older versions tested up to 2000; anything above the top just means
      // the GPU had room to spare at the top.
      if (s.limit > UNL_MAX) s.limit = UNL_MAX;
      if (s.matchLimit > UNL_MAX) s.matchLimit = UNL_MAX;
      learned = s;
    }
  } catch (e) { learned = null; }
  // Where No Limit may run right now. If the lobby test reached the top of
  // the range without trouble (and no match ever stalled), run at the top;
  // otherwise GPU Budget % of the measured limit, kept inside 200..top.
  const safeCeiling = () => {
    if (!learned) return START_FPS;
    if (learned.limit >= UNL_MAX && !learned.matchLimit) return UNL_MAX;
    return unlClamp(Math.min(learned.limit, learned.matchLimit || Infinity) * budget());
  };
  function saveLearned() { try { localStorage.setItem(LEARN_KEY, JSON.stringify(learned)); } catch (e) { /* ignore */ } }

  let pacerMode = '';
  function resetPacer(mode) {
    pacerMode = mode;
    pendingStall = null; calmSince = ceilingCalmSince = matchCalmSince = performance.now();
    cut = AUTO_MAX; prevStall = null; cuts = cutRate = 0; piledUp = false; ignoreUntil = -1e9;
    if (mode === 'auto') { ceiling = safeCeiling(); autoFps = Math.min(Math.max(START_FPS, resumeAuto), ceiling); resumeAuto = 0; }
    else { ceiling = AUTO_MAX; autoFps = Math.min(AUTO_MAX, Math.max(AUTO_MIN, cap)); }
  }

  // ---- Lobby test of the GPU limit ----
  let probing = false, probeStart = 0, probeBest = 0, probeSlow = 0, lobbySince = 0, probeRetryAt = 0;
  let probeNote = '';
  const probeAllowed = () => !inMatch && !altCap && !background && !(Number(cfg.fpsCap) > 0) && !document.hidden;
  const probeDue = () => performance.now() >= probeRetryAt &&
    (!learned || !learned.probedAt || Date.now() - learned.probedAt >= PROBE_EVERY);
  function lobbyProbe(t) {
    if (!probeAllowed()) { lobbySince = 0; if (probing) endProbe(probeBest, 'partial', true); return; }
    if (probing) return;
    if (!lobbySince) { lobbySince = t; return; }
    if (t - lobbySince < PROBE_DELAY || !probeDue()) return;
    probing = true; pacerMode = 'probe';
    probeStart = t; probeBest = 0; probeSlow = 0;
    pendingStall = null; lastTick = 0; lastStall = 0; recentFrames = [];
    autoFps = learned ? Math.max(START_FPS, safeCeiling()) : START_FPS;
    ceiling = UNL_MAX; calmSince = t;
  }
  // partial: the test was cut short (Play pressed); the rate it reached
  // without trouble is still kept as a lower bound, and the next lobby
  // visit carries on from there.
  function endProbe(rate, why, partial) {
    probing = false; pacerMode = ''; pendingStall = null; lastTick = 0;
    if (partial && learned && rate <= learned.limit) rate = 0;   // nothing new learned
    if (!(rate >= AUTO_MIN)) {
      probeRetryAt = performance.now() + 60000;   // try again in a minute
      probeNote = why;
      return;
    }
    const limit = Math.min(UNL_MAX, Math.round(rate));
    let matchLimit = learned && learned.matchLimit;
    // A match already showed a lower limit: raise it by at most 5% per test.
    if (matchLimit) { matchLimit = Math.round(matchLimit * 1.05); if (matchLimit >= limit) matchLimit = 0; }
    learned = { limit, matchLimit: matchLimit || undefined, probedAt: partial ? (learned && learned.probedAt) : Date.now(), tag: TAG };
    if (partial) probeRetryAt = 0;
    saveLearned();
    probeNote = why + '@' + Math.round(rate);
  }
  // A late frame that no script caused, `p`: when it began (from), the frame
  // rate just before it (rate), and up to then the game frames drawn (frames)
  // and the time that was not spent in late frames (busyMs).
  // One alone says nothing about the graphics card (Windows, another program,
  // a stray GC), so only a second one within 20 s counts. The time lost from
  // one to the next tells what to do:
  //   - 8% or more: frames pile up faster than the card can finish them. The
  //     pace goes just under what it did finish, waiting included.
  //   - less: probably not the pace. It drops 10%.
  // If late frames keep coming at three lower paces in a row, the pace is not
  // the cause: it goes back to full, and for 2 minutes only heavy pile-ups (10%
  // of the time lost) count. (Until
  // 1.0.63 every one lowered it again, down to the screen's refresh rate: "FPS
  // keeps dropping as I play".) After a drop, half a minute of calm brings
  // the full pace back.
  function onGpuStall(p, t) {
    if (probing) { endProbe(p.rate, 'stall'); return; }
    calmSince = matchCalmSince = t;
    const prev = prevStall, auto = pacerMode === 'auto';
    prevStall = p;
    if (!prev || p.from - prev.from > 20000) { cuts = cutRate = 0; piledUp = false; return; }
    const took = p.from - prev.from, lost = 1 - (p.busyMs - prev.busyMs) / took;
    if (t < ignoreUntil && lost < 0.1) return;
    // Late again near the pace that was late before: that can be the limit.
    cuts = p.rate < cutRate * 0.95 ? cuts + 1 : 1;
    if (cuts > 3) {
      // a limit learned just now was wrong; one from before stays
      if (auto && piledUp && learned && learned.matchLimit) { learned.matchLimit = undefined; saveLearned(); }
      cuts = cutRate = 0; piledUp = false; prevStall = null; ignoreUntil = t + 120000;
      cut = AUTO_MAX; ceiling = topPace(); autoFps = Math.min(ceiling, fullPace());
      probeNote = 'not-gpu';
      return;
    }
    let to = p.rate * 0.9;
    if (lost > 0.08) {
      const finished = (p.frames - prev.frames) * 1000 / took;
      to = finished * 0.92;
      if (!piledUp) { piledUp = true; cutRate = finished; }
      if (auto) {
        const limit = Math.min(UNL_MAX, Math.max(AUTO_MIN, Math.round(finished)));
        learned = { limit: learned ? learned.limit : START_FPS, matchLimit: limit, probedAt: learned && learned.probedAt, tag: TAG };
        saveLearned();
        probeNote = 'match-stall@' + limit;
      }
    } else cutRate = Math.max(cutRate, p.rate);
    autoFps = Math.max(AUTO_MIN, Math.min(autoFps, Math.round(to)));
    cut = Math.round(autoFps * 1.05);
    ceiling = Math.min(topPace(), cut);
    ceilingCalmSince = t;
  }
  // The most the pacer may ever ask for, and the pace it starts from.
  const topPace = () => (pacerMode === 'auto' ? safeCeiling() : AUTO_MAX);
  const fullPace = () => (pacerMode === 'auto' ? safeCeiling() : Math.max(AUTO_MIN, cap));

  let autoSince = 0;
  let pendingStall = null, lastBlockedAt = -1e9, stallsIgnored = 0;
  let cut = AUTO_MAX;            // temporary ceiling after a stall, grows back
  let prevStall = null, cuts = 0, cutRate = 0, piledUp = false, busyMs = 0, ignoreUntil = -1e9, matchCalmSince = 0;   // see onGpuStall
  let lastInputBurst = 0, inputWindowStart = 0, inputWindowMoves = 0;
  // Checked once per frame from the shared move counter (no listener of its own).
  function checkInputBurst(now) {
    if (now - inputWindowStart < 100) return;
    if (INPUT.moves - inputWindowMoves > 30) lastInputBurst = now;   // > ~300 moves a second
    inputWindowStart = now; inputWindowMoves = INPUT.moves;
  }
  function watchForStalls(t) {
    if (!lastTick) autoSince = t;   // just switched mode (e.g. a match started)
    const gap = lastTick ? t - lastTick : 0;
    lastTick = t;
    // Behind another window, late frames come from the other program (Windows
    // draws it first): nothing to learn about this game's own limit.
    if (document.hidden || background) { calmSince = t; return; }
    // The first moments after the switch include a one-off hitch while the
    // game swaps screens. That is not the GPU limit, so don't learn from it.
    if (t - autoSince < (probing ? 300 : 1500)) { calmSince = t; return; }
    // A burst of mouse input (held click + fast drag) can make one frame late
    // without the GPU being at its limit; don't lower the rate for that.
    checkInputBurst(performance.now());
    const inputBusy = performance.now() - lastInputBurst < 250;
    // A late frame is only the GPU's limit if the page itself was free: a
    // long script task makes frames late too. So a late frame is judged
    // 300 ms later, once the long-task and task-delay reports have arrived.
    if (pendingStall && performance.now() - pendingStall.at >= 300) {
      const p = pendingStall; pendingStall = null;
      if (lastBlockedAt >= p.from - 5) stallsIgnored++;
      else { onGpuStall(p, t); return; }
    }
    if (gap > STALL_MS && t - lastStall > 2000 && !inputBusy) {
      lastStall = t;
      const before = t - gap;
      // The rate between stalls: the last second's frames, without the waits
      // that are stalls themselves (this one, or others just before it).
      let n = 0, ms = 0;
      for (let i = recentFrames.length - 1; i > 0 && recentFrames[i] > before - 1000; i--) {
        const d = recentFrames[i] - recentFrames[i - 1];
        if (d <= STALL_MS) { n++; ms += d; }
      }
      const achieved = ms > 0 ? n * 1000 / ms : autoFps;
      pendingStall = { at: performance.now(), from: before, rate: Math.min(autoFps, achieved), frames: gameFrames, busyMs };
      calmSince = t;
      return;
    }
    if (pendingStall) return;   // wait for the verdict before going higher
    const step = probing ? 250 : pacerMode === 'auto' ? 1000 : 2000;
    if (t - calmSince < step) return;
    calmSince = t;
    const reachedRate = recentFrames.filter((f) => f > t - step).length * 1000 / step;
    if (probing) {
      probeBest = Math.max(probeBest, reachedRate);
      // Frames land about 10% under the pace even when the GPU keeps up
      // (whole-ms frame skipping and tick jitter, measured), so 80% counts.
      if (reachedRate >= autoFps * 0.8) {
        probeSlow = 0;
        if (autoFps >= UNL_MAX) { endProbe(UNL_MAX, 'max'); return; }
        autoFps = Math.min(UNL_MAX, Math.round(autoFps * 1.5));
      } else if (++probeSlow >= 3) { endProbe(probeBest, 'flat'); return; }   // no faster than this
      if (t - probeStart > PROBE_MAX_MS) endProbe(probeBest, 'time');
      return;
    }
    // After a stall: every 5 s without another one allow 10% more.
    if (cut < AUTO_MAX && t - ceilingCalmSince >= 5000) { cut = Math.min(AUTO_MAX, Math.round(cut * 1.1)); ceilingCalmSince = t; }
    if (pacerMode === 'auto' && learned && learned.matchLimit && t - matchCalmSince >= 120000) {
      // One heavy fight doesn't set the limit for good.
      matchCalmSince = t;
      const up = Math.round(learned.matchLimit * 1.05);
      learned.matchLimit = up < learned.limit ? up : undefined;
      saveLearned();
    }
    // No Limit climbs to the GPU Budget share (85% by default) of the measured
    // limit, 10% a second, and never tests above it in a match (the budget
    // applies live). Stall Guard (fixed caps) climbs 5% every 2 s to the cap.
    ceiling = Math.min(topPace(), cut); if (autoFps > ceiling) autoFps = ceiling;
    if (reachedRate >= autoFps * 0.8) autoFps = Math.min(ceiling, Math.round(autoFps * (pacerMode === 'auto' ? 1.1 : 1.05)));
  }

  const AFTER_FRAME = Symbol.for('mmc.afterFrame');
  // Sleep on a timer only when the next frame is far away (caps of ~60 and
  // lower: lobby, menus). Measured: sleeping before faster frames lets the
  // browser's frame clock fall back to 60 FPS, so faster caps keep spinning.
  const SLEEP_OVER_MS = 10, WAKE_MS = 6;
  const FRAME_HOOKS = Symbol.for('mmc.frameHooks');
  // Task Yield: with FPS unlock the engine runs thousands of empty frames a
  // second between game frames. While mouse input keeps arriving, Chromium
  // runs input and frames ahead of ordinary tasks (timers, messages, the
  // game's network messages), and those could wait 100-500 ms: the "freeze"
  // and the jumping ping while you hold a button and move. So the empty-frame
  // loop hands the main thread to waiting tasks every 2-8 ms (Auto picks the
  // level, see above): its next frame request goes to the back of the
  // ordinary task queue first.
  const yieldPort = new MessageChannel();
  let yieldCb = null, lastYield = 0;
  // How long a turn takes to come back (fast up, slow down), so a turn is
  // only taken when it will be back before the next game frame is due.
  // Capped at HOP_MAX and fading while no turn is taken: one slow turn (a
  // stall, the page loading) used to leave the estimate so high that no turn
  // was ever taken again, so the estimate never came down either. In a log
  // from a 144 Hz PC, 95% of match seconds had no turns at all, and server
  // messages waited 100-500 ms behind the empty frames (2026-12-21).
  const HOP_MAX = 3;
  // The longest the frame loop may go without giving waiting tasks a turn,
  // whatever the estimate and the frame timing say.
  const HOLD_MAX = 12;
  let hopAt = 0, hopEst = 1;
  yieldPort.port1.onmessage = () => {
    const took = performance.now() - hopAt;
    hopEst = Math.min(HOP_MAX, took > hopEst ? took : hopEst * 0.95 + took * 0.05);
    const cb = yieldCb; yieldCb = null; if (cb) nativeRAF(cb);
  };
  const sched = navigator.scheduling;
  // Discrete input only (clicks, keys): measured, also counting mouse moves
  // made the loop yield into a flood of moves and cost frames (cap 144 fell
  // to 132 at 8000 held moves/s); moves are batched instead.
  const ipOpts = { includeContinuous: false };

  // ---- CPU Saver: rest between game frames instead of spinning ----
  // With FPS unlock the engine draws empty frames as fast as it can between
  // two game frames (each one repaints the 1-pixel poke above): at a 120 cap
  // that was ~1,500 (slow PC) to ~10,000 (fast PC) empty frames a second,
  // keeping a CPU core and the GPU process busy the whole time. A timer
  // can't replace them (measured: the frame clock falls back to 60 FPS), so
  // the loop now rests *inside* an empty frame: the page waits in the app
  // (blocked, using no CPU) for 1-2 ms at a time, at most 4 ms per empty
  // frame, stopping early when a click or key press is waiting and always
  // ~1 ms before the next game frame is due. Measured on a mock game at cap
  // 120 (2026-12-19): empty frames ~1,700/s -> ~280/s, page CPU 48% -> 18%,
  // FPS 105-115 -> 119-120. When rests come back late (the app busy for a
  // moment, or a coarse timer: Windows can round timers to ~16 ms on
  // battery), it stops resting for 2 s, then 4, 8, 16, 32 s, and if rests are still
  // late after that, until restart; 10 calm seconds start the count over.
  const NAP_MARGIN = 0.8, NAP_STEP = 2, NAP_TICK_MAX = 4;
  const NAP = { over: 0, late: 0, naps: 0, ms: 0, off: '', pauseUntil: -1e9, pauses: 0, lateN: 0 };
  // A flood of mouse moves (over ~3,000 a second, e.g. an 8,000 Hz mouse
  // spinning) also keeps the app itself busy, so rests would come back late:
  // the loop doesn't rest during one.
  let napMovesAt = 0, napMovesN = 0, napFlood = false;
  const napOn = () => {
    // Not in the background: the background cap sleeps on a timer anyway,
    // and Windows 11 doesn't honour the app's 1 ms timer for a window that
    // isn't in front, so rests there came back late and used up the
    // late-rest allowance (owner's 1.0.44 log: after a few alt-tabs CPU
    // Saver switched itself off for the whole session).
    if (typeof napSync !== 'function' || cfg.cpuSaver === false || NAP.off || background) return false;
    const now = performance.now();
    if (now < NAP.pauseUntil) return false;
    if (now - napMovesAt >= 100) { napFlood = INPUT.moves - napMovesN > 300; napMovesAt = now; napMovesN = INPUT.moves; }
    return !napFlood;
  };
  function napLate(now) {
    // 10 calm seconds since the last pause: it was one busy moment in the app
    // (a coarse timer is late again at once), so start small again.
    if (now - NAP.pauseUntil > 10000) NAP.pauses = 0;
    NAP.pauseUntil = now + 2000 * 2 ** NAP.pauses;
    NAP.late = 0; NAP.over = 0;
    // Still late after 2+4+8+16+32 s of pauses: this computer's timer is
    // too coarse for it. Off until the next restart.
    if (++NAP.pauses >= 6) NAP.off = 'late';
  }
  function nap(wait, step = NAP_STEP) {
    const start = performance.now();
    const end = start + Math.min(NAP_TICK_MAX, wait - NAP_MARGIN - NAP.over);
    for (;;) {
      const now = performance.now(), left = end - now;
      if (left < 1) break;
      if (sched && sched.isInputPending && sched.isInputPending(ipOpts)) break;   // a click / key goes first
      const ms = Math.min(step, Math.floor(left));
      try { napSync(ms); } catch (e) { NAP.off = 'error'; break; }
      const back = performance.now(), extra = back - now - ms;
      NAP.naps++;
      NAP.over = Math.min(3, Math.max(0, NAP.over * 0.9 + extra * 0.1));
      // One very late rest, or a few late ones close together: pause resting.
      if (extra > 3) { NAP.lateN++; if (extra > 8 || ++NAP.late >= 3) { napLate(back); break; } } else if (NAP.late) NAP.late--;
    }
    NAP.ms += performance.now() - start;
  }
  // While Killclipper records: no empty frames at all. The capture takes screen
  // updates, whichever they are, so an empty frame could take the place of the
  // game frame after it (measured on an M5: 8% of game frames missing from
  // clips). So the page waits for the next game frame inside the frame before
  // it (resting, or spinning when rests are off), after one turn for waiting
  // tasks. A click or key press ends the wait at once.
  const HOLD_WAIT_MAX = 17;      // caps of ~60 and up; slower ones sleep on a timer
  let holdRoom = 0;              // ms that were left to wait in the last frame: is there room for a turn?
  const holding = () => cfg.kcRec === true && !background && !probing;
  function holdUntil(due) {
    for (;;) {
      const left = due - performance.now();
      if (left <= 0.1) return;
      if (sched && sched.isInputPending && sched.isInputPending(ipOpts)) return;
      if (left >= NAP_MARGIN + 1 + NAP.over && napOn()) nap(left, 1);
    }
  }
  let sliceDue = false;   // a game frame was drawn: give waiting tasks one turn
  // `slack` = ms until the next game frame is due. A turn for waiting tasks
  // is taken only where it can't delay a game frame (slack > 1 ms), except
  // after a real stall (level 2+), when network and input go first, but never
  // while the game is already at or below the screen's refresh rate.
  const roomyFor = (slack) => slack > Math.max(1, hopEst * 1.5 + 0.5);
  // A mouse move makes the engine draw a frame of its own. When that falls into
  // a turn, no frame of ours is waiting, so it came out empty, and one empty
  // frame drops the frame clock to 60 FPS: a ~17 ms gap (found 2026-12-22; an
  // M5 at cap 120 fell to 110 with the mouse moving). So that frame gets the
  // poke too. The turn itself goes on.
  // The same goes for a frame loop asleep on its timer (caps of 60 to 100).
  let asleep = false;
  const fillFrame = () => { if (yieldCb || asleep) keepClockRunning(); };
  for (const k of ['mousemove', 'mousedown', 'mouseup', 'keydown', 'keyup', 'wheel']) window.addEventListener(k, fillFrame, { capture: true, passive: true });
  function takeTurn(tick, now) {
    sliceDue = false; lastYield = now; hopAt = now; yieldCb = tick;
    yieldPort.port2.postMessage(0); diag.yields++;
  }
  function nextFrame(tick, slack) {
    if (yieldCb) { nativeRAF(tick); return; }
    const now = performance.now(), lvl = yieldLevel();
    if (now - lastYield >= HOLD_MAX) { takeTurn(tick, now); return; }
    const roomy = roomyFor(slack);
    if (!roomy) hopEst *= 0.98;
    const strict = lvl >= 2 && !(STATS.fps && STATS.fps < REFRESH * 1.1);
    // Above 2x refresh there is never 1 ms to spare between frames, so the
    // turns above stopped entirely at 700+ FPS. At high rates network
    // messages and timers always get a turn at least every 4 ms.
    const fast = paceNow > 2 * REFRESH + 1;
    let why = 0;
    if (sliceDue && (roomy || strict)) why = 1;
    else if (now - lastYield >= (fast ? Math.min(4, YIELD_MS[lvl]) : YIELD_MS[lvl]) && (roomy || strict || fast)) why = 2;
    else if (roomy && sched && sched.isInputPending && sched.isInputPending(ipOpts)) { why = 3; diag.ipYields++; }
    if (why) takeTurn(tick, now);
    else nativeRAF(tick);
  }


  // A fixed match cap above what this computer can draw used to freeze the
  // same way "No Limit" did before it learned its limit. Stall Guard lets the
  // No Limit pacer also watch fixed caps above 120: the cap stays the maximum,
  // and the pacer only steps in below it when frames pile up.
  const guarded = () => cap > AUTO_MIN;
  let paceNow = 0;
  function schedule(callback) {
    const tick = (t) => {
      diag.ticks++;
      // Read the cap on every tick: it changes between lobby and match while
      // a frame is already waiting (deciding once froze the game at cap 0).
      lobbyProbe(t);
      const auto = probing || !(cap > 0);
      const paced = auto || guarded();
      const mode = probing ? 'probe' : auto ? 'auto' : paced ? 'guard' + cap : '';
      if (paced && !probing && mode !== pacerMode) resetPacer(mode);
      if (diag.lastRaf) diag.gapMax = Math.max(diag.gapMax, t - diag.lastRaf);
      diag.lastRaf = t;
      // Gaps from capped play (e.g. 60 FPS in the lobby) are not freezes.
      if (paced) watchForStalls(t); else lastTick = 0;
      paceNow = auto ? autoFps : paced ? Math.min(cap, autoFps) : cap;
      const interval = 1000 / paceNow;
      let wait = lastFrame + interval - t;
      holdRoom = wait;
      if (wait > 0.2 && wait <= HOLD_WAIT_MAX && holding()) {
        holdUntil(lastFrame + interval);
        t = performance.now(); wait = lastFrame + interval - t;
      }
      // The game times everything with Date.now(), which only counts whole
      // milliseconds: a second frame inside the same millisecond would redraw
      // the exact same picture, so it is skipped too.
      if (wait <= 0.2 && Date.now() !== lastMs) {
        lastMs = Date.now();
        moveGivenThisFrame = false;   // the game may take one more mouse move
        gameFrames++; sliceDue = true;
        quickInputCheck(t);
        if (diag.lastFrameAt && t - diag.lastFrameAt <= STALL_MS) busyMs += t - diag.lastFrameAt;
        if (diag.lastFrameAt) { diag.frameMsSum += t - diag.lastFrameAt; diag.frameN++; }
        diag.lastFrameAt = t;
        if (paced) {
          recentFrames.push(t);
          if (recentFrames.length > 6000 || t - recentFrames[0] > 3000) {
            // Longer than the 2 s Stall Guard counts over: with 1.5 s kept, it
            // never saw more than 75% of its pace and so never climbed back.
            recentFrames = recentFrames.filter((f) => t - f <= 2200);
          }
        }
        // Keep the timing steady instead of drifting a little late every frame.
        lastFrame = wait < -interval ? t : lastFrame + interval;
        count(t);
        const t0 = performance.now();
        callback(t);
        if (inLat.pending.length) {
          const done = performance.now();
          for (const ts of inLat.pending) { const d = done - ts; inLat.frameMax = Math.max(inLat.frameMax, d); inLat.frameSum += d; inLat.frameN++; }
          inLat.pending.length = 0;
        }
        const t1 = performance.now();
        diag.frameMax = Math.max(diag.frameMax, t1 - t0);
        diag.drawSum += t1 - t0;
        const after = window[AFTER_FRAME];
        if (after) { try { after(t); } catch (e) { /* visuals must never break the game loop */ } }
        // Overlays that draw once per game frame (not on every engine tick, which
        // runs thousands of times a second with FPS unlock).
        const hooks = window[FRAME_HOOKS];
        if (hooks) for (const h of hooks) { try { h(t); } catch (e) { /* never break the game loop */ } }
        diag.hookSum += performance.now() - t1;
        diag.frames++;
      } else if (!auto && wait > SLEEP_OVER_MS && !(wait <= HOLD_WAIT_MAX && holding())) {
        // Capped and the next frame is far away (60 FPS lobby / menus): sleep on
        // a timer instead of spinning through ~10,000 empty browser frames a
        // second, each repainting the 1-pixel "poke" (measured). Wake a few ms
        // early and spin again so the frame clock is awake and on time.
        asleep = true;
        setTimeout(() => { asleep = false; keepClockRunning(); nativeRAF(tick); }, wait - WAKE_MS);
      } else {
        // CPU Saver: rest here (no CPU) until the next game frame is close.
        let slack = wait;
        // Waiting tasks (server messages) get their turn before the rest, not
        // after it: a rest always ends too close to the next frame for one.
        if (!(sliceDue && roomyFor(wait)) && wait >= NAP_MARGIN + 1 && napOn()) { nap(wait); slack = lastFrame + interval - performance.now(); }
        keepClockRunning();
        nextFrame(tick, slack);
      }
    };
    // When every engine frame is a game frame (the computer can't reach the
    // cap) the empty-frame loop above never runs, so the turn is given here.
    const now = performance.now();
    if (!yieldCb && (now - lastYield >= HOLD_MAX || (sliceDue && holding() && roomyFor(holdRoom - 1)))) { takeTurn(tick, now); return 0; }
    return nativeRAF(tick);
  }

  // ---- Diagnostics: one line per second, saved to diagnostics.log ----
  // Tells apart "the app was too busy" from "the network or server was slow"
  // when the game's ping (ms) jumps.
  const diag = { inputs: 0, total: 0, frames: 0, lastRaf: 0, gapMax: 0, frameMax: 0, taskMax: 0, msgs: 0, lastMsg: 0, msgGapMax: 0,
    yields: 0, ipYields: 0, ticks: 0, lastFrameAt: 0, frameMsSum: 0, frameN: 0, drawSum: 0, hookSum: 0, longMax: 0, longN: 0, loaf: null };
  // Shared with the Stats box (read 2-4 times a second).
  const STATS = window[Symbol.for('mmc.stats')] = { fps: 0, cap: 0, pace: 0, auto: false, frameMs: 0, taskMax: 0, longMax: 0, longSrc: '',
    moves: 0, coalesced: 0, held: false, heldMs: 0, ping: null, ups: 0, sys: null };
  {
    // How late a task posted to the page's own queue runs (the page being busy).
    const mc = new MessageChannel();
    let sentAt = 0;
    mc.port1.onmessage = () => { const w = performance.now() - sentAt; diag.taskMax = Math.max(diag.taskMax, w); onTaskWait(w); };
    setInterval(() => { sentAt = performance.now(); mc.port2.postMessage(0); }, 50);

    // When messages from the game server arrive (the server sends ~9 updates a
    // second). Counted by the app itself, outside the page: the page's own
    // WebSocket is left completely untouched (the game checks for changes).
    window.addEventListener('message', (e) => {
      if (e.source !== window || !e.data || e.data.__mmc !== 'net') return;
      const now = performance.now();
      const n = Number(e.data.count) || 0;
      if (n > 0) {
        // Gap between server messages, as seen by the app (ms ago -> local time).
        const at = now - (Number(e.data.ago) || 0);
        if (diag.lastMsg) diag.msgGapMax = Math.max(diag.msgGapMax, Number(e.data.maxGap) || 0);
        diag.lastMsg = at;
        diag.msgs += n;
        diag.total += n;
      } else if (diag.lastMsg && e.data.ago != null) {
        diag.lastMsg = now - Number(e.data.ago);
      }
    });

    // Long tasks (anything over 50 ms on the page's main thread), and for the
    // longest frame of each second, which script ran longest in it
    // (Long Animation Frames: invoker, file and function, where Chromium knows).
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { diag.longN++; diag.longMax = Math.max(diag.longMax, e.duration); lastBlockedAt = Math.max(lastBlockedAt, e.startTime + e.duration); onLongTask(); } })
        .observe({ type: 'longtask', buffered: false });
    } catch (e) { /* not available */ }
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          if (diag.loaf && diag.loaf.ms >= e.duration) continue;
          let top = null;
          for (const x of e.scripts || []) if (!top || x.duration > top.duration) top = x;
          const where = top ? (String(top.invoker || top.invokerType || '?') + (top.sourceFunctionName ? ' ' + top.sourceFunctionName : '') +
            ' ' + String(top.sourceURL || '').split('/').pop().split('?')[0] + (top.sourceCharPosition > 0 ? ':' + top.sourceCharPosition : '') +
            ' ' + Math.round(top.duration) + 'ms') : 'no-script';
          const layout = e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0;
          diag.loaf = { ms: Math.round(e.duration), src: where.replace(/\s+/g, '_') + (layout ? '+layout' + layout + 'ms' : '') };
        }
      }).observe({ type: 'long-animation-frame', buffered: false });
    } catch (e) { /* not available */ }

    // Page errors go to the diagnostics log too.
    window.addEventListener('error', (e) => {
      window.postMessage({ __mmc: 'diag', line: 'page-error ' + String(e.message || e.error || '').slice(0, 200) +
        ' @ ' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0) }, '*');
    });
    window.addEventListener('unhandledrejection', (e) => {
      window.postMessage({ __mmc: 'diag', line: 'page-rejection ' + String(e.reason && (e.reason.message || e.reason)).slice(0, 200) }, '*');
    });

    setInterval(() => {
      const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1;
      const r = (x) => Math.round(x);
      const now = performance.now();
      if (INPUT.buttons && inputStats.heldAt) { inputStats.heldMs += now - inputStats.heldAt; inputStats.heldAt = now; }
      const auto = probing || !(cap > 0), paced = auto || guarded();
      // cap = the cap in use (0 = No Limit); pace = the rate the pacer allows
      // right now ("-" when it is not running, e.g. the 60 FPS lobby cap).
      const capText = `cap=${cap} pace=${paced ? (auto ? autoFps : Math.min(cap, autoFps)) : '-'} auto=${auto ? autoFps : 'off'} ceil=${ceiling} limit=${learned ? learned.limit : '-'} probe=${probing ? 1 : 0}${probeNote ? ' probeEnd=' + probeNote : ''} hitchesIgnored=${stallsIgnored}`;
      probeNote = '';
      autoSecond({ heldMoves: inputStats.heldMoves, frames: diag.frames, taskMax: diag.taskMax, longN: diag.longN, gapMax: paced ? diag.gapMax : 0 });
      // What a frame costs, and what could make it cost more as time goes on:
      // drawAvg = the game's own drawing, hookAvg = the client's overlays (ms
      // per frame; the rest of the frame is the browser's), els / frames / cvs =
      // page elements, iframes, canvases, known = objects / players / animals.
      const gd = window[Symbol.for('mmc.gameData')], tags = (n) => document.getElementsByTagName(n).length, per = (v) => (v / Math.max(1, diag.frames)).toFixed(2);
      const cost = ` drawAvg=${per(diag.drawSum)} hookAvg=${per(diag.hookSum)} els=${tags('*')} frames=${tags('iframe')} cvs=${tags('canvas')}` +
        (gd ? ` known=${gd.objects.size}/${gd.players.size}/${gd.animals.size}` : '') + ` win=${innerWidth}x${innerHeight}`;
      const loaf = diag.loaf ? ` longFrame=${diag.loaf.ms}ms@${diag.loaf.src}` : '';
      window.postMessage({ __mmc: 'diag', line:
        `fps=${diag.frames} ${capText} gapMax=${r(diag.gapMax)} frameMax=${r(diag.frameMax)}` +
        ` taskMax=${r(diag.taskMax)} longTasks=${diag.longN} longMax=${r(diag.longMax)} srvMsgs=${diag.msgs} srvGapMax=${r(diag.msgGapMax)}` +
        ` ping=${window.pingTime ?? '-'} heapMB=${mem} hidden=${document.hidden ? 1 : 0} focus=${document.hasFocus() ? 1 : 0}${winFocus.blurs || winFocus.focuses ? ' winBlur=' + winFocus.blurs + ' winFocus=' + winFocus.focuses : ''}` +
        ` moves=${inputStats.moves} downs=${inputStats.downs} keys=${inputStats.keys} wheel=${inputStats.wheel} heldMs=${r(inputStats.heldMs)}` +
        ` batched=${inputStats.coalesced} yields=${diag.yields} ${autoText()}${cost}${loaf}` +
        ` ticks=${diag.ticks} naps=${NAP.naps} napMs=${r(NAP.ms)}${NAP.lateN ? ' napLate=' + NAP.lateN : ''}${now < NAP.pauseUntil ? ' napPaused=' + NAP.pauses : ''}${NAP.off ? ' napOff=' + NAP.off : ''}${background ? ' bg=1' : ''}` +
        (inLat.n ? ` inN=${inLat.n} inWaitMed=${inLat.waits.slice().sort((a, b) => a - b)[Math.floor((inLat.waits.length - 1) / 2)].toFixed(1)} inWaitAvg=${(inLat.waits.reduce((x, y) => x + y, 0) / Math.max(1, inLat.waits.length)).toFixed(1)} inSlow=${inLat.waits.filter((x) => x > 8).length} inKeyMax=${inLat.keyMax.toFixed(1)} inClickMax=${inLat.clickMax.toFixed(1)} inAfterMove=${inLat.movedRecently} inDispatchMax=${inLat.dispatchMax.toFixed(1)} inFrameAvg=${(inLat.frameSum / Math.max(1, inLat.frameN)).toFixed(1)} inFrameMax=${inLat.frameMax.toFixed(1)}` : '') }, '*');
      if (inLat.n) Object.assign(STATS, { inAvg: inLat.frameSum / Math.max(1, inLat.frameN), inMax: inLat.frameMax, inQueue: inLat.dispatchMax, inAt: now });
      inLat.n = inLat.dispatchMax = inLat.frameMax = inLat.frameSum = inLat.frameN = inLat.keyMax = inLat.clickMax = inLat.movedRecently = 0; inLat.waits.length = 0;
      Object.assign(STATS, { fps: diag.frames, cap, pace: paced ? (auto ? autoFps : Math.min(cap, autoFps)) : cap, auto, paced,
        frameMs: diag.frameN ? diag.frameMsSum / diag.frameN : 0, taskMax: diag.taskMax, longMax: diag.longMax,
        longSrc: diag.loaf ? diag.loaf.ms + ' ms ' + diag.loaf.src : '', moves: inputStats.moves, coalesced: inputStats.coalesced,
        held: !!INPUT.buttons, heldMs: inputStats.heldMs, ping: window.pingTime ?? null,
        yieldLvl: yieldLevel(), batchLvl: batchLevel(), autoWhy: AUTO.why, refresh: REFRESH, ipYields: diag.ipYields });
      inputStats.heldMoves = inputStats.moves = inputStats.downs = inputStats.keys = inputStats.wheel = inputStats.coalesced = inputStats.heldMs = 0;
      diag.gapMax = diag.frameMax = diag.taskMax = diag.msgGapMax = 0;
      NAP.naps = NAP.ms = NAP.lateN = diag.ticks = 0;
      diag.msgs = diag.frames = diag.yields = diag.ipYields = diag.longN = diag.longMax = diag.frameMsSum = diag.frameN = diag.drawSum = diag.hookSum = 0;
      diag.loaf = null;
    }, 1000);
  }

  // ---- Network readout: ping, server updates, and a warning when the server stalls ----
  // Shown only during a match. "Server stalled" means no update from the game
  // server for a moment while your connection to it is still open: that is the
  // server (or the network) lagging, not this app.
  {
    let box = null;
    const build = () => {
      box = document.createElement('div');
      box.id = 'mmc-net-hud';
      box.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483640;' +
        'pointer-events:none;padding:4px 10px;border-radius:6px;background:rgba(0,0,0,.45);color:#fff;' +
        'font:600 13px/1.3 "Hammersmith One",system-ui,sans-serif;letter-spacing:.02em;white-space:nowrap;display:none';
      document.body.appendChild(box);
      const hud = window[Symbol.for('mmc.hud')];
      if (hud) hud.register({ id: 'net', label: 'Network Readout', el: box });
    };
    let ups = 0;
    let upsCount = 0;
    let upsAt = performance.now();
    let lastMsgs = 0, lastText = '';
    setInterval(() => {
      if (!document.body) return;
      if (!box) build();
      const menu = document.getElementById('mainMenu');
      const inMatch = menu && getComputedStyle(menu).display === 'none';
      const now = performance.now();
      // Server updates per second, from the diagnostics message counter.
      upsCount += diag.total - lastMsgs;
      lastMsgs = diag.total;
      if (now - upsAt >= 1000) { ups = Math.round(upsCount * 1000 / (now - upsAt)); upsCount = 0; upsAt = now; STATS.ups = ups; }
      STATS.inMatch = !!inMatch;
      // HUD editor: show it (with sample numbers when there are none) so it can be placed.
      if (cfg.netHud && window[Symbol.for('mmc.hudEdit')] && !(inMatch && diag.lastMsg)) {
        const t = '<span style="color:#8fe08f">PING ' + (window.pingTime ?? 75) + ' ms</span>  ·  9 upd/s';
        if (t !== lastText) { lastText = t; box.innerHTML = t; }
        if (box.style.display !== 'block') box.style.display = 'block';
        return;
      }
      if (!cfg.netHud || !inMatch || !diag.lastMsg) { if (box.style.display !== 'none') box.style.display = 'none'; return; }
      const silent = now - diag.lastMsg;
      const ping = window.pingTime;
      const pingColor = ping == null ? '#fff' : ping < 100 ? '#8fe08f' : ping < 180 ? '#ffd166' : '#ff6b6b';
      let text = `<span style="color:${pingColor}">PING ${ping ?? '–'} ms</span>  ·  ${ups} upd/s`;
      if (silent > 400) text += `  ·  <span style="color:#ff6b6b">SERVER STALLED ${(silent / 1000).toFixed(1)} s</span>`;
      if (text !== lastText) { lastText = text; box.innerHTML = text; }
      if (box.style.display !== 'block') box.style.display = 'block';
    }, 100);
  }

  // The game assigns window.requestAnimFrame for its main loop only.
  // Ignoring that assignment leaves every other animation on the page alone.
  // (Troubleshooting: "Frame Pacing" off leaves the game's own timer alone.)
  if (!cfg.groups || cfg.groups.rafOverride) {
    Object.defineProperty(window, 'requestAnimFrame', {
      configurable: true,
      get: () => schedule,
      set: () => {},
    });
  }

  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cap') {
      cap = Number(e.data.cap) || 0;
      if ('match' in e.data) {
        // Stall Guard starts every match from the full cap.
        if (e.data.match && !inMatch && pacerMode.startsWith('guard')) pacerMode = '';
        inMatch = !!e.data.match;
      }
      if ('alt' in e.data) altCap = !!e.data.alt;
      if ('bg' in e.data) setBackground(!!e.data.bg);
      lastFrame = 0;
      lastTick = 0;
    }
  });

  // ---- Lighter UI and ad hiding: style sheets switched on/off live ----
  const lightStyle = document.createElement('style');
  lightStyle.textContent = `
    *, *::before, *::after {
      animation: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      box-shadow: none !important;
      text-shadow: none !important;
      transition: none !important;
    }
  `;
  const adStyle = document.createElement('style');
  adStyle.textContent = 'ins.adsbygoogle,iframe[src*="doubleclick"],iframe[src*="googlesyndication"],' +
    '[id^="google_ads"],#adCard,#promoImgHolder{display:none!important}';
  // Hide Leaderboard (live): the game's own leaderboard box, CSS only.
  const boardStyle = document.createElement('style');
  boardStyle.textContent = '#leaderboard{display:none!important}';
  // Hover Info off (live): no info box, top left, for hats and items under the
  // mouse (shop, item bar, upgrades). Only the box: hovering and clicks are as before.
  const infoStyle = document.createElement('style');
  infoStyle.textContent = '#itemInfoHolder{display:none!important}';
  const applyStyles = () => {
    lightStyle.disabled = !cfg.lightUI;
    adStyle.disabled = !cfg.blockAds;
    boardStyle.disabled = !cfg.hideLeaderboard;
    infoStyle.disabled = !!cfg.hoverInfo;
  };
  const addStyles = () => {
    const parent = document.head || document.documentElement;
    parent.appendChild(lightStyle);
    parent.appendChild(adStyle);
    parent.appendChild(boardStyle);
    parent.appendChild(infoStyle);
    applyStyles();
  };
  if (document.documentElement) addStyles();
  else document.addEventListener('DOMContentLoaded', addStyles, { once: true });
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg' && (e.data.key === 'lightUI' || e.data.key === 'blockAds' || e.data.key === 'hideLeaderboard' || e.data.key === 'hoverInfo')) applyStyles();
  });
}

// Plain Mode: nothing at all is added to the game page.
const G = config.groups || {};
// HUD layout / editor first: the overlays below register with it.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./hud'), args: [config] });
// CPU Saver: the frame loop's rest between game frames (see nap() above).
// A synchronous message to the app, answered after `ms` (1-4) milliseconds.
const napSync = (ms) => ipcRenderer.sendSync('mmc:nap', ms);
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: pageTweaks, args: [config, napSync] });
// Stats box (off by default; F3). Reads the client's own numbers only.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./stats'), args: [config] });
// Dark theme (CSS only, live): the game's page HUD and the client's overlays.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./theme'), args: [config] });
// Focus Mode (live): hides the HUD parts and names picked in its settings.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./focus'), args: [config] });
// Custom Mouse Pointer (CSS only, live).
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./cursor'), args: [config] });
// The client's logo for the restyled main menu (our own artwork).
try { config.logoSvg = require('fs').readFileSync(require('path').join(__dirname, 'launcher', 'logo.svg'), 'utf8'); } catch (e) { /* no logo */ }
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./visuals'), args: [config] });
// Lighting (lighting.js): day and night, player glow and weather, drawn in the game's own frame.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./lighting'), args: [config] });
// Keystrokes overlay (passive input listeners only); every part is a live setting.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./keystrokes'), args: [config] });
// Quick Hats (hold a key: favourite hats around the mouse). Before the shop: its clicks come first.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./quickhats'), args: [config] });
// SHOP modules (the user's Invisible Hat Shop script), each a live setting.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./shop'), args: [config] });
// The user's game-data reader (see gamedata.js). It has to be there from page
// load, so HP = Numbers, Reload Dots and Damage Numbers can be switched on and
// off live; with all three off it only passes calls through. Plain Mode (and
// Visuals off) leave it out entirely.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./gamedata'), args: [config] });
// Killclipper: finds kills and deaths in what gamedata.js reads (nothing runs while it is off).
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./killclipper/detect'), args: [config] });
// Match Replay: writes the match down as data (nothing runs while it is off).
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./replay/record'), args: [config] });
// HUD modules (1.0.26: Weapon XP, Building Slots, Ownership Rings, Hitboxes,
// Turret Reload, Detailed / Expanded Map). They only draw what gamedata.js
// reads; every one is a live setting, all off by default.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./hudmods'), args: [config] });
// Kill / swing / break / place effects (1.0.71): only draw, each its own live setting, all off by default.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./effects'), args: [config] });

// Texture Packs (texpage.js): the active pack from page start; every change after that live.
if (G.pageTweaks) {
  let texInit = { files: {} };
  try { texInit = ipcRenderer.sendSync('mmc:tex-init') || texInit; } catch (e) { /* app without texture packs */ }
  contextBridge.executeInMainWorld({ func: require('./texpage'), args: [texInit] });
  ipcRenderer.on('mmc:tex-files', (_e, files, all) => window.postMessage({ __mmc: 'tex', files, all: !!all }, '*'));
  // keep a copy of the game's own textures for the launcher, Export Default Pack and the replay viewer (once, while packs or replays are on)
  window.addEventListener('load', () => setTimeout(() => {
    try { const s = ipcRenderer.sendSync('mmc:settings'); if (s.texturePacks || s.replayOn) require('./texsync')(ipcRenderer).catch(() => {}); } catch (e) { /* ignore */ }
  }, 12000));
}

// A setting changed in the panel: hand it to the page so it applies live.
ipcRenderer.on('mmc:cfg', (_e, key, value) => {
  window.postMessage({ __mmc: 'cfg', key, value }, '*');
});

// Killclipper is recording: the frame loop waits differently then (holdUntil above).
const kcRec = (s) => window.postMessage({ __mmc: 'cfg', key: 'kcRec', value: !!s && s.state === 'recording' }, '*');
ipcRenderer.on('mmc:kc-state', (_e, s) => kcRec(s));
if (config.killclipper) { try { config.kcRec = ipcRenderer.sendSync('kc:state').state === 'recording'; } catch (e) { /* starts with the next state */ } }

ipcRenderer.on('mmc:net', (_e, net) => {
  window.postMessage({ __mmc: 'net', count: net.count, ago: net.ago, maxGap: net.maxGap }, '*');
});

// CPU / memory / power from the app, for the Stats box.
ipcRenderer.on('mmc:sys', (_e, sys) => {
  window.postMessage({ __mmc: 'sys', sys }, '*');
});

ipcRenderer.on('mmc:cap', (_e, cap, match, alt, bg) => {
  window.postMessage({ __mmc: 'cap', cap, match: match !== false, alt: !!alt, bg: !!bg }, '*');
});

const PAGE_KEYS = { statsBox: 'boolean', hudLayout: 'object', hudSnap: 'boolean' };
window.addEventListener('message', (e) => {
  if (e.source === window && e.data && e.data.__mmc === 'fps') {
    ipcRenderer.send('mmc:fps', e.data.fps);
  } else if (e.source === window && e.data && e.data.__mmc === 'diag') {
    ipcRenderer.send('mmc:diag', String(e.data.line));
  } else if (e.source === window && e.data && e.data.__mmc === 'kc') {
    ipcRenderer.send('mmc:kc', e.data.ev);
  } else if (e.source === window && e.data && e.data.__mmc === 'set' && PAGE_KEYS[e.data.key] && typeof e.data.value === PAGE_KEYS[e.data.key]) {
    // The only settings the page itself may change: F3 (Stats box) and the
    // HUD editor's layout / snap (checked again by the app).
    ipcRenderer.send('mmc:set', e.data.key, e.data.value);
  }
});

// Killclipper: the save hotkey and the small "Clip saved" message.
require('./killclipper/page')(ipcRenderer, config);
// Killclipper's second, clean video for the clip editor (only while it records).
if (G.visuals) require('./killclipper/clean')(ipcRenderer, contextBridge);

// Match Replay: the recording's way to the app, and the marker key.
require('./replay/page')(ipcRenderer, config);

// Mouse buttons and Tab as controls (mousekeys.js), after every overlay that reads the mouse itself.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./mousekeys'), args: [{}, (n, down) => ipcRenderer.send('mmc:game-key', n, down)] });

// In-game settings panel (Cmd/Ctrl + , or the Escape menu during a match).
require('./settings-ui')(ipcRenderer, config);
