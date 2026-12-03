'use strict';

// Runs before the game's own scripts. It hands the game-page tweaks to the
// page itself (the "main world"), and relays the FPS cap and FPS counter
// between the page and the app.

const { contextBridge, ipcRenderer } = require('electron');

const config = ipcRenderer.sendSync('mmc:config');

function pageTweaks(cfg) {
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
    INPUT.x = e.clientX; INPUT.y = e.clientY; INPUT.moves++;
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
  window.addEventListener('mousedown', (e) => { inputStats.downs++; held(e.buttons); }, { capture: true, passive: true });
  window.addEventListener('mouseup', (e) => held(e.buttons), { capture: true, passive: true });
  window.addEventListener('blur', () => held(0));
  window.addEventListener('keydown', () => { inputStats.keys++; }, { capture: true, passive: true });
  window.addEventListener('wheel', () => { inputStats.wheel++; }, { capture: true, passive: true });

  // ---- Lower render resolution ----
  // The game sizes its canvases from devicePixelRatio when "native resolution" is on.
  // With page zoom the browser's own devicePixelRatio already includes the
  // zoom; the override keeps the same pixels-per-screen-pixel at any zoom.
  if (cfg.renderScale > 0) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: () => cfg.renderScale * ((Number(cfg.zoom) || 100) / 100),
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
    if (cfg.renderScale > 0) localStorage.setItem('native_resolution', 'true');
    localStorage.setItem('show_fps', 'true');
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
  // Measured on an M5 Mac at native resolution: when the game asks for more
  // frames than the GPU can finish (~650 FPS there), finished frames pile up and
  // the browser stops for 200-330 ms at a time to let the GPU catch up. That is
  // the freeze. Any cap just below the GPU's limit has no freezes at all.
  // So "Unlimited" paces itself: it starts high, and whenever a freeze shows up
  // it drops to 75% of the rate it was managing, then creeps back up 3% every
  // 2 seconds, but only to 85% of the rate that froze. Every 2 minutes without
  // a freeze it tries 2% higher. Different GPUs and window sizes find
  // their own limit this way.
  const AUTO_MAX = Number(cfg.autoMax) || 2000;   // lower on Windows 10
  // Never pace below the screen's refresh rate (or 120): yielding only trims
  // the frames above it.
  const REFRESH = Number(cfg.refreshHz) || 60;
  const AUTO_MIN = Math.max(120, REFRESH);
  const STALL_MS = 40;
  let autoFps = 1000;
  let lastTick = 0;
  let calmSince = performance.now();
  let lastStall = 0;
  let ceiling = AUTO_MAX;        // just below the last rate that froze
  let ceilingCalmSince = performance.now();
  let recentFrames = [];

  // Remember what this computer can do, so a reload or the next launch starts
  // just under the limit instead of finding it again with a couple of freezes.
  // What is remembered is only used while the match cap is No Limit (the auto
  // pacer), never below the screen's refresh rate, and it is forgotten on every
  // new version and whenever the graphics backend / GPU choice changes
  // (cfg.pacerTag): an old learned limit kept No Limit and high caps pinned at
  // 120-144. A fixed cap (Stall Guard) always starts at the cap itself and
  // only learns for the current session.
  const TAG = String(cfg.pacerTag || '');
  let remembered = null;   // { ceiling, autoFps } for No Limit
  try {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('mmc_auto5') || 'null'); } catch (e) { saved = null; }
    if (!saved || saved.tag !== TAG) {
      // New version or backend: drop every learned limit (old keys included).
      for (const k of ['mmc_auto3', 'mmc_auto4', 'mmc_auto5']) localStorage.removeItem(k);
      saved = null;
    }
    if (saved && saved.ceiling >= AUTO_MIN && saved.ceiling <= AUTO_MAX) {
      remembered = { ceiling: saved.ceiling, autoFps: Math.min(saved.ceiling, Math.max(AUTO_MIN, saved.autoFps || saved.ceiling)) };
    }
  } catch (e) { /* storage blocked: learn again */ }
  // Start the pacer for the mode in use: No Limit picks up what it remembers,
  // a fixed cap starts at the cap with nothing learned.
  let pacerMode = '';
  function resetPacer(mode) {
    pacerMode = mode;
    pendingStall = null; calmSince = ceilingCalmSince = performance.now();
    if (mode === 'auto' && remembered) { ceiling = remembered.ceiling; autoFps = remembered.autoFps; }
    else { ceiling = AUTO_MAX; autoFps = mode === 'auto' ? 1000 : Math.min(AUTO_MAX, Math.max(AUTO_MIN, cap)); }
  }
  let lastSaved = 0;
  function saveAuto(t, force) {
    if (pacerMode !== 'auto') return;   // only No Limit's limit is remembered
    if (!force && t - lastSaved < 10000) return;
    lastSaved = t;
    remembered = { ceiling, autoFps };
    try { localStorage.setItem('mmc_auto5', JSON.stringify({ ceiling, autoFps, tag: TAG })); } catch (e) { /* ignore */ }
  }

  let autoSince = 0;
  let pendingStall = null, lastBlockedAt = -1e9, stallsIgnored = 0;
  let lastInputBurst = 0, inputWindowStart = 0, inputWindowMoves = 0;
  // Checked once per frame from the shared move counter (no listener of its own).
  function checkInputBurst(now) {
    if (now - inputWindowStart < 100) return;
    if (INPUT.moves - inputWindowMoves > 30) lastInputBurst = now;   // > ~300 moves a second
    inputWindowStart = now; inputWindowMoves = INPUT.moves;
  }
  function watchForStalls(t) {
    if (!lastTick) autoSince = t;   // just switched to No Limit (e.g. a match started)
    const gap = lastTick ? t - lastTick : 0;
    lastTick = t;
    if (document.hidden) { calmSince = t; return; }
    // The first moments after the switch include a one-off hitch while the
    // game swaps screens. That is not the GPU limit, so don't learn from it.
    if (t - autoSince < 1500) { calmSince = t; return; }
    // After a freeze the GPU needs a moment to drain; a second hitch inside
    // that window is the same freeze, so don't lower the rate twice for it.
    // A burst of mouse input (held click + fast drag) can make one frame late
    // without the GPU being at its limit; don't lower the rate for that.
    checkInputBurst(performance.now());
    const inputBusy = performance.now() - lastInputBurst < 250;
    // A late frame is only the GPU's limit if the page itself was free: a
    // long script task (the game loading, garbage collection, a busy timer)
    // makes frames late too, and learning from that kept "No Limit" stuck
    // low. So a late frame is judged 300 ms later, once the long-task and
    // task-delay reports for that moment have arrived.
    if (pendingStall && performance.now() - pendingStall.at >= 300) {
      const p = pendingStall; pendingStall = null;
      if (lastBlockedAt >= p.from - 5) { stallsIgnored++; }
      else {
        autoFps = Math.max(AUTO_MIN, Math.round(p.rate * 0.75));
        ceiling = Math.max(AUTO_MIN, Math.round(p.rate * 0.85));
        calmSince = t;
        ceilingCalmSince = t;
        saveAuto(t, true);
      }
    }
    if (gap > STALL_MS && t - lastStall > 2000 && !inputBusy) {
      lastStall = t;
      // Rate actually achieved over the last second, ignoring the stall itself.
      const before = t - gap;
      const achieved = recentFrames.filter((f) => f > before - 1000).length || autoFps;
      pendingStall = { at: performance.now(), from: before, rate: Math.min(autoFps, achieved) };
      calmSince = t;
    } else if (t - calmSince >= 2000) {
      saveAuto(t, false);
      // Only step up if the current rate is actually being reached; if not,
      // the GPU is already at its limit and more would just queue up.
      const reached = recentFrames.filter((f) => f > t - 1000).length;
      if (reached >= autoFps * 0.95) autoFps = Math.min(ceiling, Math.round(autoFps * 1.03));
      calmSince = t;
      // After 2 minutes with no freeze, allow trying a little higher again.
      // (Measured in play: probing up every 30 s caused a 100 ms hitch each time.)
      if (t - ceilingCalmSince >= 120000) {
        ceiling = Math.min(AUTO_MAX, Math.round(ceiling * 1.02));
        ceilingCalmSince = t;
      }
    }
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
  let hopAt = 0, hopEst = 1;
  yieldPort.port1.onmessage = () => {
    const took = performance.now() - hopAt;
    hopEst = took > hopEst ? took : hopEst * 0.95 + took * 0.05;
    const cb = yieldCb; yieldCb = null; if (cb) nativeRAF(cb);
  };
  const sched = navigator.scheduling;
  // Discrete input only (clicks, keys): measured, also counting mouse moves
  // made the loop yield into a flood of moves and cost frames (cap 144 fell
  // to 132 at 8000 held moves/s); moves are batched instead.
  const ipOpts = { includeContinuous: false };
  let sliceDue = false;   // a game frame was drawn: give waiting tasks one turn
  // `slack` = ms until the next game frame is due. A turn for waiting tasks
  // is taken only where it can't delay a game frame (slack > 1 ms), except
  // after a real stall (level 2+), when network and input go first, but never
  // while the game is already at or below the screen's refresh rate.
  function nextFrame(tick, slack) {
    if (yieldCb) { nativeRAF(tick); return; }
    const now = performance.now(), lvl = yieldLevel();
    const roomy = slack > Math.max(1, hopEst * 1.5 + 0.5);
    const strict = lvl >= 2 && !(STATS.fps && STATS.fps < REFRESH * 1.1);
    let why = 0;
    if (sliceDue && (roomy || strict)) why = 1;
    else if (now - lastYield >= YIELD_MS[lvl] && (roomy || strict)) why = 2;
    else if (roomy && sched && sched.isInputPending && sched.isInputPending(ipOpts)) { why = 3; diag.ipYields++; }
    if (why) { sliceDue = false; lastYield = now; hopAt = now; yieldCb = tick; yieldPort.port2.postMessage(0); diag.yields++; }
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
      // Read the cap on every tick: it changes between lobby and match while
      // a frame is already waiting (deciding once froze the game at cap 0).
      const auto = !(cap > 0);
      const paced = auto || guarded();
      const mode = auto ? 'auto' : paced ? 'guard' + cap : '';
      if (paced && mode !== pacerMode) resetPacer(mode);
      if (diag.lastRaf) diag.gapMax = Math.max(diag.gapMax, t - diag.lastRaf);
      diag.lastRaf = t;
      // Gaps from capped play (e.g. 60 FPS in the lobby) are not freezes.
      if (paced) watchForStalls(t); else lastTick = 0;
      paceNow = auto ? autoFps : paced ? Math.min(cap, autoFps) : cap;
      const interval = 1000 / paceNow;
      const wait = lastFrame + interval - t;
      // The game times everything with Date.now(), which only counts whole
      // milliseconds: a second frame inside the same millisecond would redraw
      // the exact same picture, so it is skipped too.
      if (wait <= 0.2 && Date.now() !== lastMs) {
        lastMs = Date.now();
        moveGivenThisFrame = false;   // the game may take one more mouse move
        gameFrames++; sliceDue = true;
        quickInputCheck(t);
        if (diag.lastFrameAt) { diag.frameMsSum += t - diag.lastFrameAt; diag.frameN++; }
        diag.lastFrameAt = t;
        if (paced) {
          recentFrames.push(t);
          if (recentFrames.length > 4000 || t - recentFrames[0] > 1500) {
            recentFrames = recentFrames.filter((f) => t - f <= 1500);
          }
        }
        // Keep the timing steady instead of drifting a little late every frame.
        lastFrame = wait < -interval ? t : lastFrame + interval;
        count(t);
        const t0 = performance.now();
        callback(t);
        diag.frameMax = Math.max(diag.frameMax, performance.now() - t0);
        const after = window[AFTER_FRAME];
        if (after) { try { after(t); } catch (e) { /* visuals must never break the game loop */ } }
        // Overlays that draw once per game frame (not on every engine tick, which
        // runs thousands of times a second with FPS unlock).
        const hooks = window[FRAME_HOOKS];
        if (hooks) for (const h of hooks) { try { h(t); } catch (e) { /* never break the game loop */ } }
        diag.frames++;
      } else if (!auto && wait > SLEEP_OVER_MS) {
        // Capped and the next frame is far away (60 FPS lobby / menus): sleep on
        // a timer instead of spinning through ~10,000 empty browser frames a
        // second, each repainting the 1-pixel "poke" (measured). Wake a few ms
        // early and spin again so the frame clock is awake and on time.
        setTimeout(() => { keepClockRunning(); nativeRAF(tick); }, wait - WAKE_MS);
      } else {
        keepClockRunning();
        nextFrame(tick, wait);
      }
    };
    return nativeRAF(tick);
  }

  // ---- Diagnostics: one line per second, saved to diagnostics.log ----
  // Tells apart "the app was too busy" from "the network or server was slow"
  // when the game's ping (ms) jumps.
  const diag = { inputs: 0, total: 0, frames: 0, lastRaf: 0, gapMax: 0, frameMax: 0, taskMax: 0, msgs: 0, lastMsg: 0, msgGapMax: 0,
    yields: 0, ipYields: 0, lastFrameAt: 0, frameMsSum: 0, frameN: 0, longMax: 0, longN: 0, loaf: null };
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
      const auto = !(cap > 0), paced = auto || guarded();
      // cap = the cap in use (0 = No Limit); pace = the rate the pacer allows
      // right now ("-" when it is not running, e.g. the 60 FPS lobby cap).
      const capText = `cap=${cap} pace=${paced ? (auto ? autoFps : Math.min(cap, autoFps)) : '-'} auto=${auto ? autoFps : 'off'} ceil=${ceiling} hitchesIgnored=${stallsIgnored}`;
      autoSecond({ heldMoves: inputStats.heldMoves, frames: diag.frames, taskMax: diag.taskMax, longN: diag.longN, gapMax: paced ? diag.gapMax : 0 });
      const loaf = diag.loaf ? ` longFrame=${diag.loaf.ms}ms@${diag.loaf.src}` : '';
      window.postMessage({ __mmc: 'diag', line:
        `fps=${diag.frames} ${capText} gapMax=${r(diag.gapMax)} frameMax=${r(diag.frameMax)}` +
        ` taskMax=${r(diag.taskMax)} longTasks=${diag.longN} longMax=${r(diag.longMax)} srvMsgs=${diag.msgs} srvGapMax=${r(diag.msgGapMax)}` +
        ` ping=${window.pingTime ?? '-'} heapMB=${mem} hidden=${document.hidden ? 1 : 0}` +
        ` moves=${inputStats.moves} downs=${inputStats.downs} keys=${inputStats.keys} wheel=${inputStats.wheel} heldMs=${r(inputStats.heldMs)}` +
        ` batched=${inputStats.coalesced} yields=${diag.yields} ${autoText()}${loaf}` }, '*');
      Object.assign(STATS, { fps: diag.frames, cap, pace: paced ? (auto ? autoFps : Math.min(cap, autoFps)) : cap, auto, paced,
        frameMs: diag.frameN ? diag.frameMsSum / diag.frameN : 0, taskMax: diag.taskMax, longMax: diag.longMax,
        longSrc: diag.loaf ? diag.loaf.ms + ' ms ' + diag.loaf.src : '', moves: inputStats.moves, coalesced: inputStats.coalesced,
        held: !!INPUT.buttons, heldMs: inputStats.heldMs, ping: window.pingTime ?? null,
        yieldLvl: yieldLevel(), batchLvl: batchLevel(), autoWhy: AUTO.why, refresh: REFRESH, ipYields: diag.ipYields });
      inputStats.heldMoves = inputStats.moves = inputStats.downs = inputStats.keys = inputStats.wheel = inputStats.coalesced = inputStats.heldMs = 0;
      diag.gapMax = diag.frameMax = diag.taskMax = diag.msgGapMax = 0;
      diag.msgs = diag.frames = diag.yields = diag.ipYields = diag.longN = diag.longMax = diag.frameMsSum = diag.frameN = 0;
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
  const applyStyles = () => {
    lightStyle.disabled = !cfg.lightUI;
    adStyle.disabled = !cfg.blockAds;
    boardStyle.disabled = !cfg.hideLeaderboard;
  };
  const addStyles = () => {
    const parent = document.head || document.documentElement;
    parent.appendChild(lightStyle);
    parent.appendChild(adStyle);
    parent.appendChild(boardStyle);
    applyStyles();
  };
  if (document.documentElement) addStyles();
  else document.addEventListener('DOMContentLoaded', addStyles, { once: true });
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg' && (e.data.key === 'lightUI' || e.data.key === 'blockAds' || e.data.key === 'hideLeaderboard')) applyStyles();
  });
}

// Plain Mode: nothing at all is added to the game page.
const G = config.groups || {};
// HUD layout / editor first: the overlays below register with it.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./hud'), args: [config] });
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: pageTweaks, args: [config] });
// Stats box (off by default; F3). Reads the client's own numbers only.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./stats'), args: [config] });
// The client's logo for the restyled main menu (our own artwork).
try { config.logoSvg = require('fs').readFileSync(require('path').join(__dirname, 'launcher', 'logo.svg'), 'utf8'); } catch (e) { /* no logo */ }
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./visuals'), args: [config] });
// Keystrokes overlay (passive input listeners only); every part is a live setting.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./keystrokes'), args: [config] });
// SHOP modules (the user's Invisible Hat Shop script), each a live setting.
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: require('./shop'), args: [config] });
// The user's game-data reader (see gamedata.js). It has to be there from page
// load, so HP = Numbers, Reload Dots and Damage Numbers can be switched on and
// off live; with all three off it only passes calls through. Plain Mode (and
// Visuals off) leave it out entirely.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./gamedata'), args: [config] });

// A setting changed in the panel: hand it to the page so it applies live.
ipcRenderer.on('mmc:cfg', (_e, key, value) => {
  window.postMessage({ __mmc: 'cfg', key, value }, '*');
});

ipcRenderer.on('mmc:net', (_e, net) => {
  window.postMessage({ __mmc: 'net', count: net.count, ago: net.ago, maxGap: net.maxGap }, '*');
});

// CPU / memory / power from the app, for the Stats box.
ipcRenderer.on('mmc:sys', (_e, sys) => {
  window.postMessage({ __mmc: 'sys', sys }, '*');
});

ipcRenderer.on('mmc:cap', (_e, cap) => {
  window.postMessage({ __mmc: 'cap', cap }, '*');
});

const PAGE_KEYS = { statsBox: 'boolean', hudLayout: 'object', hudSnap: 'boolean' };
window.addEventListener('message', (e) => {
  if (e.source === window && e.data && e.data.__mmc === 'fps') {
    ipcRenderer.send('mmc:fps', e.data.fps);
  } else if (e.source === window && e.data && e.data.__mmc === 'diag') {
    ipcRenderer.send('mmc:diag', String(e.data.line));
  } else if (e.source === window && e.data && e.data.__mmc === 'set' && PAGE_KEYS[e.data.key] && typeof e.data.value === PAGE_KEYS[e.data.key]) {
    // The only settings the page itself may change: F3 (Stats box) and the
    // HUD editor's layout / snap (checked again by the app).
    ipcRenderer.send('mmc:set', e.data.key, e.data.value);
  }
});

// In-game settings panel (Cmd/Ctrl + , or the Escape menu during a match).
require('./settings-ui')(ipcRenderer, config);
