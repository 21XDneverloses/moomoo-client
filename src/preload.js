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

  // ---- Lower render resolution ----
  // The game sizes its canvases from devicePixelRatio when "native resolution" is on.
  if (cfg.renderScale > 0) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: () => cfg.renderScale,
    });
  }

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
  const AUTO_MIN = 120;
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
  try {
    const saved = JSON.parse(localStorage.getItem('mmc_auto3') || 'null');
    if (saved && saved.ceiling >= AUTO_MIN && saved.ceiling <= AUTO_MAX) {
      ceiling = saved.ceiling;
      autoFps = Math.min(ceiling, Math.max(AUTO_MIN, saved.autoFps || ceiling));
    }
  } catch (e) { /* storage blocked: learn again */ }
  let lastSaved = 0;
  function saveAuto(t, force) {
    if (!force && t - lastSaved < 10000) return;
    lastSaved = t;
    try { localStorage.setItem('mmc_auto3', JSON.stringify({ ceiling, autoFps })); } catch (e) { /* ignore */ }
  }

  let autoSince = 0;
  let lastInputBurst = 0, inputWindowStart = 0, inputWindowCount = 0;
  window.addEventListener('pointermove', () => {
    const now = performance.now();
    if (now - inputWindowStart > 100) { inputWindowStart = now; inputWindowCount = 0; }
    if (++inputWindowCount > 30) lastInputBurst = now;   // > ~300 events a second
  }, { capture: true, passive: true });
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
    const inputBusy = performance.now() - lastInputBurst < 250;
    if (gap > STALL_MS && t - lastStall > 2000 && !inputBusy) {
      lastStall = t;
      // Rate actually achieved over the last second, ignoring the stall itself.
      const before = t - gap;
      const achieved = recentFrames.filter((f) => f > before - 1000).length || autoFps;
      const rate = Math.min(autoFps, achieved);
      autoFps = Math.max(AUTO_MIN, Math.round(rate * 0.75));
      ceiling = Math.max(AUTO_MIN, Math.round(rate * 0.85));
      calmSince = t;
      ceilingCalmSince = t;
      saveAuto(t, true);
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
  function schedule(callback) {
    const tick = (t) => {
      // Read the cap on every tick: it changes between lobby and match while
      // a frame is already waiting (deciding once froze the game at cap 0).
      const auto = !(cap > 0);
      if (diag.lastRaf) diag.gapMax = Math.max(diag.gapMax, t - diag.lastRaf);
      diag.lastRaf = t;
      // Gaps from capped play (e.g. 60 FPS in the lobby) are not freezes.
      if (auto) watchForStalls(t); else lastTick = 0;
      const interval = 1000 / (auto ? autoFps : cap);
      const wait = lastFrame + interval - t;
      // The game times everything with Date.now(), which only counts whole
      // milliseconds: a second frame inside the same millisecond would redraw
      // the exact same picture, so it is skipped too.
      if (wait <= 0.2 && Date.now() !== lastMs) {
        lastMs = Date.now();
        if (auto) {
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
        nativeRAF(tick);
      }
    };
    return nativeRAF(tick);
  }

  // ---- Diagnostics: one line per second, saved to diagnostics.log ----
  // Tells apart "the app was too busy" from "the network or server was slow"
  // when the game's ping (ms) jumps.
  const diag = { inputs: 0, total: 0, frames: 0, lastRaf: 0, gapMax: 0, frameMax: 0, taskMax: 0, msgs: 0, lastMsg: 0, msgGapMax: 0 };
  {
    // How late a task posted to the page's own queue runs (the page being busy).
    const mc = new MessageChannel();
    let sentAt = 0;
    mc.port1.onmessage = () => { diag.taskMax = Math.max(diag.taskMax, performance.now() - sentAt); };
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

    // How many mouse/pointer/key events arrive per second (a gaming mouse can send 1000/s).
    for (const type of ['pointermove', 'mousemove', 'pointerdown', 'pointerup', 'keydown', 'wheel']) {
      window.addEventListener(type, () => { diag.inputs++; }, { capture: true, passive: true });
    }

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
      window.postMessage({ __mmc: 'diag', line:
        `fps=${diag.frames} auto=${cap > 0 ? 'off' : autoFps} gapMax=${r(diag.gapMax)} frameMax=${r(diag.frameMax)}` +
        ` taskMax=${r(diag.taskMax)} srvMsgs=${diag.msgs} srvGapMax=${r(diag.msgGapMax)}` +
        ` ping=${window.pingTime ?? '-'} heapMB=${mem} hidden=${document.hidden ? 1 : 0} inputs=${diag.inputs}` }, '*');
      diag.inputs = 0;
      diag.gapMax = diag.frameMax = diag.taskMax = diag.msgGapMax = 0;
      diag.msgs = diag.frames = 0;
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
    };
    let ups = 0;
    let upsCount = 0;
    let upsAt = performance.now();
    let lastMsgs = 0;
    setInterval(() => {
      if (!document.body) return;
      if (!box) build();
      const menu = document.getElementById('mainMenu');
      const inMatch = menu && getComputedStyle(menu).display === 'none';
      if (!cfg.netHud || !inMatch || !diag.lastMsg) { box.style.display = 'none'; return; }
      const now = performance.now();
      // Server updates per second, from the diagnostics message counter.
      upsCount += diag.total - lastMsgs;
      lastMsgs = diag.total;
      if (now - upsAt >= 1000) { ups = Math.round(upsCount * 1000 / (now - upsAt)); upsCount = 0; upsAt = now; }
      const silent = now - diag.lastMsg;
      const ping = window.pingTime;
      const pingColor = ping == null ? '#fff' : ping < 100 ? '#8fe08f' : ping < 180 ? '#ffd166' : '#ff6b6b';
      let text = `<span style="color:${pingColor}">PING ${ping ?? '–'} ms</span>  ·  ${ups} upd/s`;
      if (silent > 400) text += `  ·  <span style="color:#ff6b6b">SERVER STALLED ${(silent / 1000).toFixed(1)} s</span>`;
      box.innerHTML = text;
      box.style.display = 'block';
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
  const applyStyles = () => {
    lightStyle.disabled = !cfg.lightUI;
    adStyle.disabled = !cfg.blockAds;
  };
  const addStyles = () => {
    const parent = document.head || document.documentElement;
    parent.appendChild(lightStyle);
    parent.appendChild(adStyle);
    applyStyles();
  };
  if (document.documentElement) addStyles();
  else document.addEventListener('DOMContentLoaded', addStyles, { once: true });
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg' && (e.data.key === 'lightUI' || e.data.key === 'blockAds')) applyStyles();
  });
}

// Plain Mode: nothing at all is added to the game page.
const G = config.groups || {};
if (G.pageTweaks) contextBridge.executeInMainWorld({ func: pageTweaks, args: [config] });
// The client's logo for the restyled main menu (our own artwork).
try { config.logoSvg = require('fs').readFileSync(require('path').join(__dirname, 'launcher', 'logo.svg'), 'utf8'); } catch (e) { /* no logo */ }
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./visuals'), args: [config] });
// Keystrokes overlay (passive input listeners only); every part is a live setting.
if (G.visuals) contextBridge.executeInMainWorld({ func: require('./keystrokes'), args: [config] });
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

ipcRenderer.on('mmc:cap', (_e, cap) => {
  window.postMessage({ __mmc: 'cap', cap }, '*');
});

window.addEventListener('message', (e) => {
  if (e.source === window && e.data && e.data.__mmc === 'fps') {
    ipcRenderer.send('mmc:fps', e.data.fps);
  } else if (e.source === window && e.data && e.data.__mmc === 'diag') {
    ipcRenderer.send('mmc:diag', String(e.data.line));
  }
});

// In-game settings panel (Cmd/Ctrl + , or the Escape menu during a match).
require('./settings-ui')(ipcRenderer, config);
