'use strict';

// Visual options, ported from the "MooMoo.io Performance + Visuals (merged) v3"
// userscript (extras/user-perf-visuals-v3.user.js). This function runs in the
// page itself (it is serialized into the main world, so it must not use anything
// from outside its own body).
//
// Everything here only looks at the picture on screen (and your own mouse and
// keys) and draws on its own see-through layers. It never sends anything and
// never replaces any of the browser's or the game's functions: the game checks
// those and reports changes to its server, which then stops sending you
// updates (you freeze and disappear). Every option is read at use time, so
// changes apply live.

module.exports = function visualsPage(initial) {
  'use strict';

  const cfg = Object.assign({}, initial);
  const listeners = [];   // called after every cfg change
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg') {
      cfg[e.data.key] = e.data.value;
      for (const fn of listeners) { try { fn(e.data.key); } catch (err) { /* ignore */ } }
    }
  });
  const onCfg = (fn) => listeners.push(fn);
  let shown = true;   // F1 hides/shows every overlay

  const whenGame = (fn) => {
    const go = () => {
      const g = document.getElementById('gameCanvas');
      if (g && g.parentNode) fn(g); else setTimeout(go, 500);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
    else go();
  };

  // ---------- Vignette (always mounted; strength updates live) ----------
  whenGame((game) => {
    const v = document.createElement('div');
    v.id = 'mmVignette';
    v.style.cssText = 'position:fixed;inset:0;pointer-events:none;';
    v.style.zIndex = String(parseInt(getComputedStyle(game).zIndex, 10) || 0);
    v.style.visibility = shown ? '' : 'hidden';
    game.parentNode.insertBefore(v, game.nextSibling);
    const apply = () => {
      const s = Math.max(0, Math.min(1, Number(cfg.vignette) || 0));
      v.style.display = s > 0 ? '' : 'none';
      v.style.background = `radial-gradient(ellipse at center,rgba(0,0,0,0) 45%,rgba(0,0,0,${s}) 100%)`;
    };
    apply();
    onCfg((k) => { if (k === 'vignette') apply(); });
  });

  // ---------- Motion blur ----------
  // A copy of the last game frames laid right over the game's canvas: each
  // game frame is blended into it as a fading average (time constant =
  // strength x 80 ms, the same at any frame rate), so moving things leave a
  // short trail. The copy stays on the graphics card (drawImage, no pixel
  // read-back), runs from the once-per-game-frame hook at most 250 times a
  // second, and only during a match.
  // Stacking: the game's canvas is not positioned (it paints under every
  // positioned element), and the game's own HUD (#gameUI, #netStats with its
  // FPS / CPS / ping) is positioned with no z-index. So the copy is a
  // positioned layer with no z-index placed FIRST in <body>: it paints above
  // the canvas and under all of that HUD, and under the client's own layers
  // (reflections, HP labels, vignette), which have a z-index.
  whenGame((game) => {
    let c = null, ctx = null, last = 0, fresh = true, rect = '';
    const off = () => { if (c && c.style.display !== 'none') c.style.display = 'none'; fresh = true; };
    const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
    hooks.add(() => {
      const s = Math.max(0, Math.min(1, Number(cfg.motionBlurStrength) || 0));
      if (!cfg.motionBlur || !s || !shown || document.hidden || !game.width || !game.parentNode ||
          !document.body.classList.contains('hud')) { off(); return; }
      const now = performance.now(), dt = now - last;
      if (dt < 4) return;
      last = now;
      if (!c) {
        c = document.createElement('canvas');
        c.id = 'mmBlur';
        c.style.cssText = 'position:fixed;pointer-events:none;display:none;';
        ctx = c.getContext('2d', { alpha: false });
      }
      if (document.body.firstChild !== c) document.body.prepend(c);
      const r = game.getBoundingClientRect(), rs = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
      if (rs !== rect) { rect = rs; Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
      if (c.width !== game.width || c.height !== game.height) { c.width = game.width; c.height = game.height; fresh = true; }
      ctx.globalAlpha = fresh ? 1 : 1 - Math.exp(-Math.min(dt, 100) / (s * 80));
      try { ctx.drawImage(game, 0, 0); } catch (e) { off(); return; }
      fresh = false;
      if (c.style.display === 'none') c.style.display = '';
    });
  });

  // ---------- River reflections + screen-scan HP labels ----------
  // These read pixels from the game's WebGL canvas, which only holds a picture
  // right after the game has drawn, so the work runs from the app's
  // "after a game frame" hook - and at most 60 times a second, not at the
  // game's 600+ FPS.
  whenGame((game) => {
    const isWater = (r, g, b) => b > 95 && b > r + 28 && b > g + 12;
    const isGreen = (r, g, b) => g > 165 && r > 95 && r < 185 && b < 130 && g > r + 35 && g > b + 70;
    const isRed = (r, g, b) => r > 170 && g < 125 && b < 125 && r > g + 70 && Math.abs(g - b) < 35;
    const isDark = (r, g, b) => { const mx = Math.max(r, g, b); return mx < 95 && mx - Math.min(r, g, b) < 15; };

    const makeClouds = (n) => {
      const c = document.createElement('canvas'); c.width = c.height = n;
      const x = c.getContext('2d'); const img = x.createImageData(n, n);
      const grid = (g) => { const a = []; for (let i = 0; i < g * g; i++) a.push(Math.random()); return a; };
      const oct = [[4, 0.5], [8, 0.25], [16, 0.15], [32, 0.1]].map((o) => [o[0], o[1], grid(o[0])]);
      const sm = (t) => t * t * (3 - 2 * t);
      for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
        let v = 0;
        for (const [g, w, gr] of oct) {
          const fx = px / n * g, fy = py / n * g, ix = Math.floor(fx), iy = Math.floor(fy);
          const tx = sm(fx - ix), ty = sm(fy - iy);
          const at = (a, b) => gr[((b % g + g) % g) * g + ((a % g + g) % g)];
          const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx;
          const bot = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx;
          v += (top * (1 - ty) + bot * ty) * w;
        }
        const al = Math.max(0, Math.min(1, (v - 0.45) * 2.2));
        const i = (py * n + px) * 4;
        img.data[i] = 225; img.data[i + 1] = 235; img.data[i + 2] = 255; img.data[i + 3] = al * 255;
      }
      x.putImageData(img, 0, 0); return c;
    };

    // ---- HP % on bars ----
    // How the game draws a health bar (in game units): a dark rounded box
    // 109 wide (2 x 50 + 2 x 4.5) and 17 tall; inside it the green (you/team)
    // or red fill starts 4.5 units in and is 100 x health units wide.
    // So: percent = fill length / (box width x 100/109).
    const BAR_OUT = 109, BAR_PAD = 4.5, BAR_IN = 100, BAR_H = 17;
    const colOf = (d, i) => (isGreen(d[i], d[i + 1], d[i + 2]) ? 1 : isRed(d[i], d[i + 1], d[i + 2]) ? 2 : 0);

    // Coarse pass on a reduced copy: find green/red fill runs (any length, <= 6 rows tall).
    const coarse = (d, W, H) => {
      const comps = [];
      let open = [];
      for (let y = 0; y < H; y++) {
        const next = [];
        let x = 0;
        while (x < W) {
          const col = colOf(d, (y * W + x) * 4);
          if (!col) { x++; continue; }
          let x2 = x;
          while (x2 + 1 < W && colOf(d, (y * W + x2 + 1) * 4) === col) x2++;
          let c = null;
          for (const o of open) if (o.col === col && x <= o.x1 + 1 && x2 >= o.x0 - 1) { c = o; break; }
          if (!c) { c = { col, x0: x, x1: x2, y0: y, y1: y }; comps.push(c); }
          else { c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x2); c.y1 = y; }
          if (next.indexOf(c) < 0) next.push(c);
          x = x2 + 1;
        }
        open = next;
      }
      return comps.filter((c) => c.y1 - c.y0 + 1 <= 6);
    };

    // Game units -> canvas pixels (same zoom formula the game uses), refined by
    // measuring clean bars.
    let unitFix = 1;
    const unitPx = () => {
      const w = innerWidth, h = innerHeight;
      const scale = Math.max(w / 1920, h / (1080 * 1.15), Math.sqrt(w * h / (1920 * 1080)));
      return scale * (game.width / w) * unitFix;
    };

    // Precise pass: find and measure one bar in a full-resolution strip.
    // Only something shaped like a real health bar counts: a green/red fill
    // about 8 units tall with the dark box above, below and to its left.
    // Red or green things that are not bars (hats, weapons, apples, spikes,
    // heal numbers) used to be read as bars and got stuck labels - that was
    // the "wrong HP %" during spike kills. Of the real bars in the strip, the
    // one nearest where the bar was last time wins.
    const measure = (d, W, oy, sh, col, u, wantX) => {
      const at = (x, y) => ((oy + y) * W + x) * 4;
      const is = (x, y) => x >= 0 && x < W && y >= 0 && y < sh && colOf(d, at(x, y)) === col;
      const dk = (x, y) => { if (x < 0 || x >= W || y < 0 || y >= sh) return false; const i = at(x, y); return isDark(d[i], d[i + 1], d[i + 2]); };
      const pad = Math.ceil(BAR_PAD * u) + 2;
      const fillH = (BAR_H - 2 * BAR_PAD) * u;
      const runEnd = (x, y) => { let e = x; while (is(e + 1, y) || (is(e + 2, y) && e + 2 < W)) e += is(e + 1, y) ? 1 : 2; return e; };
      const darkNear = (x, y, dx, dy, n) => { for (let k = 1; k <= n; k++) if (dk(x + dx * k, y + dy * k)) return true; return false; };
      let best = null, bestDist = Infinity;
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < W; x++) {
          if (!is(x, y)) continue;
          const e = runEnd(x, y);
          const xm = x + Math.min(2, (e - x) >> 1), xc = (x + e) >> 1;
          // vertical extent of the fill
          let top = y, bot = y;
          while (is(xm, top - 1)) top--;
          while (is(xm, bot + 1)) bot++;
          const h = bot - top + 1;
          const mid = (top + bot) >> 1;
          let ok = Math.abs(h - fillH) <= Math.max(2, fillH * 0.3) &&
            e - x + 1 <= BAR_IN * u + 3 &&
            darkNear(xm, top, 0, -1, pad) && darkNear(xm, bot, 0, 1, pad) &&
            darkNear(xc, top, 0, -1, pad) && darkNear(xc, bot, 0, 1, pad) &&
            darkNear(x, mid, -1, 0, pad);
          if (ok) {
            // The box is always 109 units wide whatever the HP, so the empty
            // part right of the fill, and the strips above and below the
            // fill, must be dark all the way across.
            const boxR = Math.min(W - 1, Math.round(x - BAR_PAD * u + BAR_OUT * u) - 3);
            const frac = (y0, x0, x1) => { let n = 0, k = 0; for (let xx = x0; xx <= x1; xx += 1) { n++; if (dk(xx, y0)) k++; } return n ? k / n : 1; };
            const band = (y0, dir) => { let b = 0; for (let k = 1; k <= pad; k++) b = Math.max(b, frac(y0 + dir * k, x + 2, boxR - 2)); return b; };
            ok = (boxR - (e + 2) < 4 || frac(mid, e + 2, boxR - 1) >= 0.8) && band(top, -1) >= 0.85 && band(bot, 1) >= 0.85;
          }
          if (ok) {
            const dist = Math.abs(x - wantX);
            if (dist < bestDist) { bestDist = dist; best = { row: mid, xm }; }
          }
          x = e;
        }
      }
      if (!best) return null;
      // measure on the fill's middle row (the rounded ends are full width there)
      const row = best.row;
      if (!is(best.xm, row)) return null;
      let gL = best.xm;
      while (is(gL - 1, row) || is(gL - 2, row)) gL -= is(gL - 1, row) ? 1 : 2;
      const gR = runEnd(gL, row);
      const edge = gL === 0 || gR >= W - 1;           // cut off by the strip: re-centre first
      const dark = (x) => dk(x, row);
      let L = gL;
      for (let x = gL - 1; x >= 0 && gL - x <= pad + 1; x--) { if (dark(x)) L = x; else if (L !== gL && x < L - 1) break; }
      let R = gR, gap = 0;
      for (let x = gR + 1; x < W && x - gR <= BAR_IN * u + 4; x++) { if (dark(x)) { R = x; gap = 0; } else if (++gap > 2) break; }
      const outerExp = BAR_OUT * u;
      const outer = R - L + 1;
      const rightClean = !edge && R < W - 1 && Math.abs(outer - outerExp) < outerExp * 0.08;
      if (rightClean) unitFix = unitFix * 0.95 + (unitFix * outer / outerExp) * 0.05;
      const inner = (rightClean ? outer : outerExp) * BAR_IN / BAR_OUT;
      const ratio = Math.max(0, Math.min(1, (gR - gL + 1 + 0.6) / inner));
      return { ratio, gL, row: oy + row, covered: edge, cx: gL + (BAR_OUT / 2 - BAR_PAD) * u };
    };

    // Layers are made the first time they are needed and hidden when off.
    let refl = null, rctx = null, hpLayer = null, hctx = null;
    const mk = (id, extra) => {
      const c = document.createElement('canvas');
      c.id = id;
      const cz = parseInt(getComputedStyle(game).zIndex, 10) || 0;
      c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' + cz + ';' + (extra || '');
      c.style.visibility = shown ? '' : 'hidden';
      const after = document.getElementById('mmHp') || document.getElementById('mmReflect') || game;
      game.parentNode.insertBefore(c, after.nextSibling);
      return c;
    };
    const sample = document.createElement('canvas');
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    const mask = document.createElement('canvas');
    const mctx = mask.getContext('2d');
    const wsample = document.createElement('canvas');
    const wctx = wsample.getContext('2d', { willReadFrequently: true });
    let clouds = null, pattern = null, maskImg = null, wet = null, soft = null;
    let lastTick = 0, lastMask = 0, lastRefl = 0;

    // Bars being followed (canvas pixel coordinates).
    let tracked = [];   // { col, gL, row, cx, shown, cand, misses }
    let lastCoarse = 0;
    const atlas = document.createElement('canvas');
    const actx = atlas.getContext('2d', { willReadFrequently: true });

    const updateHp = (now) => {
      const u = unitPx();
      // 1. Coarse pass now and then: pick up new bars.
      const every = Math.max(1, Math.min(10, Number(cfg.hpScanEvery) | 0 || 1));
      if (now - lastCoarse >= every * 33) {
        lastCoarse = now;
        const SW = Math.max(160, Math.min(700, Math.round(game.width / 3)));
        const SH = Math.max(1, Math.round(SW * game.height / game.width));
        if (sample.width !== SW || sample.height !== SH) { sample.width = SW; sample.height = SH; }
        let d = null;
        try { sctx.drawImage(game, 0, 0, SW, SH); d = sctx.getImageData(0, 0, SW, SH).data; } catch (e) { d = null; }
        if (d) {
          const k = game.width / SW;
          for (const c of coarse(d, SW, SH)) {
            const gL = c.x0 * k, row = (c.y0 + c.y1 + 1) / 2 * k;
            let t = null;
            for (const o of tracked) if (o.col === c.col && Math.abs(o.gL - gL) < 40 * u && Math.abs(o.row - row) < 14 * u) { t = o; break; }
            if (!t) tracked.push({ col: c.col, gL, row, cx: gL + 50 * u, shown: null, cand: null, misses: 0 });
          }
          if (tracked.length > 16) tracked = tracked.slice(-16);
        }
      }
      if (!tracked.length) { if (hctx) hctx.clearRect(0, 0, hpLayer.width, hpLayer.height); return; }

      // 2. Precise pass every tick: one strip per bar, all in one read-back.
      const mx = Math.ceil(40 * u), sw = Math.ceil(BAR_OUT * u + 2 * mx), sh = Math.ceil(BAR_H * u + 2 * mx);
      if (atlas.width !== sw || atlas.height < sh * tracked.length) { atlas.width = sw; atlas.height = sh * tracked.length; }
      actx.clearRect(0, 0, atlas.width, atlas.height);
      tracked.forEach((t, i) => {
        const sx = Math.round(t.gL - BAR_PAD * u - mx), sy = Math.round(t.row - sh / 2);
        t.sx = sx; t.sy = sy;
        try { actx.drawImage(game, sx, sy, sw, sh, 0, i * sh, sw, sh); } catch (e) { /* off screen */ }
      });
      let d = null;
      try { d = actx.getImageData(0, 0, sw, sh * tracked.length).data; } catch (e) { d = null; }
      if (!d) return;
      const keep = [];
      tracked.forEach((t, i) => {
        const m = measure(d, sw, i * sh, sh, t.col, u, t.gL - t.sx);
        // no bar here (any more): hide the label at once, forget it soon after
        if (!m) { if (++t.misses <= 2) keep.push(t); return; }
        t.misses = 0;
        t.gL = t.sx + m.gL; t.row = t.sy + (m.row - i * sh); t.cx = t.sx + m.cx;
        const pct = Math.round(m.ratio * 100);
        if (m.covered) {
          // bar cut off at the strip's edge (moving fast): keep the old value,
          // the strip is re-centred on it for the next read
        } else if (t.shown == null || Math.abs(pct - t.shown) >= 4) {
          t.shown = pct;   // a real hit or heal: show it on this read
          t.cand = pct;
        } else {
          // small wobble: change once two readings in a row agree (no flicker)
          if (pct === t.cand) t.shown = pct;
          t.cand = pct;
        }
        // two labels on the same bar: keep one
        if (!keep.some((o) => o.col === t.col && Math.abs(o.gL - t.gL) < 6 && Math.abs(o.row - t.row) < 6)) keep.push(t);
      });
      tracked = keep;
      window[Symbol.for('mmc.hpLabels')] = tracked.map((t) => ({ vis: !t.misses, shown: t.shown, cx: Math.round(t.cx), row: Math.round(t.row), col: t.col }));

      // 3. Draw the labels at the bars' current positions.
      const r = game.getBoundingClientRect();
      const kx = r.width / game.width, ky = r.height / game.height;
      const dpr = window.devicePixelRatio || 1;
      const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
      if (hpLayer.width !== W || hpLayer.height !== H) { hpLayer.width = W; hpLayer.height = H; }
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, innerWidth, innerHeight);
      hctx.font = 'bold 12px "Hammersmith One", Arial, sans-serif';
      hctx.textAlign = 'center';
      hctx.textBaseline = 'middle';
      hctx.lineJoin = 'round';
      hctx.lineWidth = 3;
      hctx.strokeStyle = '#3d3f42';
      hctx.fillStyle = '#fff';
      for (const t of tracked) {
        if (t.misses || t.shown == null) continue;
        const x = r.left + t.cx * kx, y = r.top + t.row * ky + 0.5 + (Number(cfg.hpLabelOffset) || 0);
        const txt = t.shown + '%';
        hctx.strokeText(txt, x, y);
        hctx.fillText(txt, x, y);
      }
    };

    const afterFrame = (t) => {
      const now = performance.now();
      if (now - lastTick < 8) return;       // at most ~120 times a second
      lastTick = now;
      const wantRefl = !!cfg.riverReflections;
      // HP: % is read off the screen here; Numbers comes from gamedata.js.
      // % comes from the game data (exact HP / max HP, drawn by gamedata.js);
      // this screen reader is only the fallback when that data isn't there.
      const gd = window[Symbol.for('moomoo.standalone.visuals.v1')];
      const wantHp = cfg.hpMode === 'percent' && !(cfg.hpInCanvas && window.__mmcHpHooked) && !(gd && gd.status && gd.status.hasPlayer);
      if (refl) refl.style.display = wantRefl ? '' : 'none';
      if (hpLayer) hpLayer.style.display = wantHp ? '' : 'none';
      if ((!wantRefl && !wantHp) || document.hidden || !game.width) return;

      if (wantRefl && now - lastRefl >= 16) {   // reflections: ~60 a second is plenty
        lastRefl = now;
        if (!refl) { refl = mk('mmReflect', 'mix-blend-mode:screen;'); rctx = refl.getContext('2d'); }
        if (!clouds) clouds = makeClouds(256);
        refl.style.opacity = String(Math.max(0, Math.min(1, Number(cfg.reflectionStrength) || 0)));
        // Water mask: refreshed ~30 times a second, faded so edges don't flicker.
        if (now - lastMask >= 33) {
          lastMask = now;
          const WW = 160, WH = Math.max(1, Math.round(WW * game.height / game.width));
          if (wsample.width !== WW || wsample.height !== WH) {
            wsample.width = mask.width = WW; wsample.height = mask.height = WH;
            maskImg = mctx.createImageData(WW, WH);
          }
          try {
            wctx.drawImage(game, 0, 0, WW, WH);
            const wd = wctx.getImageData(0, 0, WW, WH).data, m = maskImg.data, N = WW * WH;
            if (!wet || wet.length !== N) { wet = new Uint8Array(N); soft = new Float32Array(N); }
            for (let k = 0; k < N; k++) wet[k] = isWater(wd[k * 4], wd[k * 4 + 1], wd[k * 4 + 2]) ? 1 : 0;
            for (let y = 0; y < WH; y++) for (let x = 0; x < WW; x++) {
              const k = y * WW + x;
              let v = wet[k];
              if (!v && ((x > 0 && x < WW - 1 && wet[k - 1] && wet[k + 1]) || (y > 0 && y < WH - 1 && wet[k - WW] && wet[k + WW]))) v = 1;
              soft[k] = soft[k] * 0.5 + v * 0.5;
              m[k * 4 + 3] = soft[k] * 255;
            }
            mctx.putImageData(maskImg, 0, 0);
          } catch (e) { /* ignore */ }
        }
        const W = Math.max(1, Math.round(window.innerWidth / 4));
        const H = Math.max(1, Math.round(window.innerHeight / 4));
        if (refl.width !== W || refl.height !== H) { refl.width = W; refl.height = H; pattern = null; }
        if (!pattern) pattern = rctx.createPattern(clouds, 'repeat');
        const off = (now / 1000) * 12 * (Number(cfg.reflectionSpeed) || 0);
        rctx.globalCompositeOperation = 'source-over';
        rctx.clearRect(0, 0, W, H);
        rctx.save();
        rctx.translate(off % 256, (off * 0.4) % 256);
        rctx.fillStyle = pattern;
        rctx.fillRect(-256, -256, W + 512, H + 512);
        rctx.restore();
        rctx.globalCompositeOperation = 'destination-in';
        rctx.imageSmoothingEnabled = true;
        if (mask.width) rctx.drawImage(mask, 0, 0, W, H);
      }

      if (wantHp) {
        if (!hpLayer) { hpLayer = mk('mmHp'); hctx = hpLayer.getContext('2d'); }
        try { updateHp(now); } catch (e) { /* never break the game loop */ }
      }
    };
    window[Symbol.for('mmc.afterFrame')] = afterFrame;
  });

  // ---------- Custom main menu (CSS only) ----------
  // Restyles the game's own main menu: same name box, server pickers and
  // buttons, just a darker MooMoo Client look. Only styles; nothing in the
  // game's behaviour or traffic changes. Live on/off with "Custom main menu".
  {
    const logo = initial.logoSvg ? 'url("data:image/svg+xml;base64,' + btoa(initial.logoSvg) + '")' : 'none';
    const css = `
    html.mmc-menu #gameName { color: #fff !important; text-shadow: 0 6px 0 rgba(0,0,0,.25) !important; display: flex; align-items: center; justify-content: center; gap: .15em; }
    html.mmc-menu #gameName::before { content: ""; width: 1.05em; height: 1.05em; flex: none; background: ${logo} no-repeat center / contain;
      filter: drop-shadow(0 6px 0 rgba(0,0,0,.22)); margin-right: .1em; }
    html.mmc-menu #gameName span { color: inherit !important; }
    html.mmc-menu .menuCard { border-radius: 14px !important; box-shadow: 0 7px 0 rgba(0,0,0,.2) !important; }
    html.mmc-menu #menuDialog { position: relative; }
    html.mmc-menu #menuDialog::after { content: "MooMoo Client"; position: absolute; left: 50%; top: -14px; transform: translateX(-50%);
      background: #7ee559; color: #fff; font-size: 14px; padding: 2px 12px 4px; border-radius: 8px; box-shadow: inset 0 -3px 0 #5fbd44, 0 3px 0 rgba(0,0,0,.15);
      text-shadow: 0 1px 0 rgba(0,0,0,.15); white-space: nowrap; pointer-events: none; }
    html.mmc-menu #nameInput { border-radius: 10px !important; box-shadow: inset 0 -4px 0 rgba(0,0,0,.08) !important; }
    html.mmc-menu #skinButton { border-radius: 10px !important; }
    html.mmc-menu .menuButton { border-radius: 10px !important; box-shadow: inset 0 -5px 0 rgba(0,0,0,.16), 0 4px 0 rgba(0,0,0,.12) !important; transition: transform .06s, filter .1s; }
    html.mmc-menu .menuButton:hover { filter: brightness(1.05); }
    html.mmc-menu .menuButton:active { transform: translateY(2px); }
    html.mmc-menu .dropdown { border-radius: 10px !important; box-shadow: inset 0 -3px 0 rgba(0,0,0,.08) !important; }
    html.mmc-menu .ytLink, html.mmc-menu #topSpot { text-shadow: 0 2px 0 rgba(0,0,0,.25); }
    html.mmc-menu #linksContainer2 { border-top-left-radius: 12px; }
    `;
    const style = document.createElement('style');
    style.id = 'mmcMenuStyle';
    style.textContent = css;
    const mount = () => { (document.head || document.documentElement).appendChild(style); };
    if (document.documentElement) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
    const apply = () => { if (document.documentElement) document.documentElement.classList.toggle('mmc-menu', cfg.customMenu !== false); };
    apply();
    document.addEventListener('DOMContentLoaded', apply, { once: true });
    onCfg((k) => { if (k === 'customMenu') apply(); });
  }

  // ---------- F1: show / hide all visual overlays ----------
  const overlays = () => document.querySelectorAll('#mmVignette, #mmReflect, #mmHp, #mmAim, #mmGameData, #mmBlur');
  const applyShown = () => { for (const n of overlays()) n.style.visibility = shown ? '' : 'hidden'; };
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F1' && e.code !== 'F1') return;
    if (e.target && e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]')) return;
    e.preventDefault();
    if (!e.repeat) { shown = !shown; window[Symbol.for('mmc.visualsShown')] = shown; applyShown(); }
  });

  // ---------- Aim line + Autohit label (no game data needed) ----------
  // Your player is always drawn at the centre of the screen, so the aim line
  // goes from the centre towards the mouse. The Autohit label follows the
  // game's own auto-gather key (from your key bindings, E by default) and the
  // on-screen button, and resets when you die.
  {
    let canvas = null, ctx = null, lastDraw = 0, autoHit = false, wasHud = false;
    // Pointer: just two numbers per mouse event (no work, no allocation).
    // Read when drawing from the client's shared input record (one passive
    // listener for the whole client), so there is no work per mouse event.
    let px = innerWidth / 2, py = innerHeight / 2;
    const INPUT = window[Symbol.for('mmc.input')];
    if (!INPUT) document.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; }, { passive: true, capture: true });
    let lastKey = '';
    const autoGatherKey = () => {
      try { const v = JSON.parse(localStorage.getItem('moo_keybinds') || '{}').autoGather; if (typeof v === 'number') return v; } catch (e) { /* default */ }
      return 69;
    };
    const inHud = () => !!(document.body && document.body.classList.contains('hud'));
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]')) return;
      if (inHud() && (e.which || e.keyCode) === autoGatherKey()) autoHit = !autoHit;
    }, true);
    document.addEventListener('click', (e) => {
      if (inHud() && e.target && e.target.closest && e.target.closest('#autoGatherButton')) autoHit = !autoHit;
    }, true);
    // Drawn once per game frame from the client's frame loop (max ~120/s),
    // and only when something changed.
    const draw = () => {
      const now = performance.now();
      if (now - lastDraw < 8) return;   // ~120 a second is plenty
      lastDraw = now;
      if (INPUT) { px = INPUT.x; py = INPUT.y; }
      const hud = inHud();
      if (!hud && wasHud) autoHit = false;   // died / left the match
      wasHud = hud;
      const want = hud && (cfg.aimLine || cfg.autohitLabel);
      if (!want) { if (canvas) canvas.style.display = 'none'; return; }
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'mmAim';
        canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100;';
        (document.body || document.documentElement).appendChild(canvas);
        ctx = canvas.getContext('2d');
        applyShown();
      }
      canvas.style.display = '';
      const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
      // the Turret Gear reload bar (hudmods.js) sits where the label was: move the label down under it
      const tBar = performance.now() - (window[Symbol.for('mmc.turretBarAt')] || -1e9) < 300;
      const key = (cfg.aimLine ? Math.round(Math.atan2(py - h / 2, px - w / 2) * 100) : '') + '|' + (cfg.autohitLabel ? +autoHit : '') + '|' + w + 'x' + h + '|' + tBar;
      if (key === lastKey) return;
      lastKey = key;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const scale = Math.max(w / 1920, h / (1080 * 1.15), Math.sqrt(w * h / (1920 * 1080)));
      const cx = w / 2, cy = h / 2;
      if (cfg.aimLine) {
        const angle = Math.atan2(py - cy, px - cx);
        const ex = cx + Math.cos(angle) * 12 * scale, ey = cy + Math.sin(angle) * 12 * scale;
        ctx.strokeStyle = '#000'; ctx.lineWidth = 2 * scale;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath(); ctx.arc(ex, ey, 2 * scale, 0, Math.PI * 2); ctx.stroke();
      }
      if (cfg.autohitLabel) {
        ctx.font = (16 * scale) + "px 'Hammersmith One', sans-serif";
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = autoHit ? '#ff0000' : '#000';
        ctx.fillText('Autohit', cx, cy + (tBar ? 114 : 100) * scale);
      }
    };
    const hooks = window[Symbol.for('mmc.frameHooks')] || (window[Symbol.for('mmc.frameHooks')] = new Set());
    hooks.add(draw);
    let lastHookAt = 0;
    hooks.add(() => { lastHookAt = performance.now(); });
    setInterval(() => { if (performance.now() - lastHookAt > 100) draw(); }, 16);   // no client frame loop: ~60/s
  }

  // ---------- Hat names in the store + "MooMoo Client" title (page text only) ----------
  {
    const names = { 6: 'Soldier', 9: 'Miner', 13: 'Medic', 14: 'Windmill', 20: 'Samurai', 21: 'Plague', 23: 'Anti', 26: 'Barbarian', 27: 'Scavenger', 32: 'Musketeer', 45: 'Shame!', 46: 'Bull', 55: 'Bloodthirst', 56: 'Assassin' };
    const colors = { 6: '#ffdf00', 7: '#a86f3d', 53: '#b56aff', 40: '#86f7ff' };
    const saved = new Map();   // node -> original text / colour / font size
    let title = null, originalTitle = null;
    const keep = (node) => {
      if (!saved.has(node)) saved.set(node, { text: node.textContent, color: node.style.color, font: node.style.fontSize });
      return saved.get(node);
    };
    const update = () => {
      if (!title) { title = document.getElementById('gameName'); if (title) originalTitle = title.textContent; }
      if (title) {
        const want = 'MooMoo Client';   // always
        if (title.textContent !== want) title.textContent = want;
      }
      for (const row of document.querySelectorAll('.storeItem')) {
        const img = row.querySelector('img.hatPreview');
        const m = img && img.getAttribute('src') && img.getAttribute('src').match(/\/hats\/hat_(\d+)(?:_p)?\.png/);
        const label = Array.from(row.children).find((n) => n.tagName === 'SPAN' && !n.classList.contains('itemPrice'));
        if (label && m) {
          const old = keep(label), id = Number(m[1]);
          const hn = cfg.hatNames && cfg.shopMods !== false;   // Shop card's master switch
          const text = hn ? names[id] || old.text : old.text;
          const color = hn ? colors[id] || old.color : old.color;
          if (label.textContent !== text) label.textContent = text;
          if (label.style.color !== color) label.style.color = color;
        }
        for (const b of row.querySelectorAll('.joinAlBtn')) {
          if (!/^(?:Equip|Unequip)$/.test(b.textContent.trim())) continue;
          const old = keep(b), size = cfg.hatNames && cfg.shopMods !== false ? '24px' : old.font;
          if (b.style.fontSize !== size) b.style.fontSize = size;
        }
      }
      for (const n of saved.keys()) if (!n.isConnected) saved.delete(n);
    };
    let pending = false;
    const start = () => {
      new MutationObserver(() => {
        if (pending) return;
        pending = true;
        queueMicrotask(() => { pending = false; try { update(); } catch (e) { /* ignore */ } });
      }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
      update();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
    onCfg((k) => { if (k === 'hatNames' || k === 'shopMods' || k === 'titleRename') { try { update(); } catch (e) { /* ignore */ } } });
  }
};
