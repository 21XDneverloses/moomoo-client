'use strict';
// HUD layout + HUD editor (like a "HUD editor" in PC game clients), run in the
// game page before the client's overlays. Every client overlay (Stats box,
// Network readout, each part of the Keystrokes) registers here as a module.
//
//  - Without a saved place a module keeps its own default spot.
//  - A saved place is { x, y, s }: x / y = 0-1 of the free space left and
//    right / above and below the module (0 = left / top edge, 1 = right /
//    bottom edge), s = its size. So a module stays in the same spot at any
//    window size and any zoom.
//  - "Edit HUD Layout" (Escape menu or Client Settings) shows every module that
//    is switched on with a frame: drag to move (snaps to the screen edges, the
//    centre lines and the other modules; hold Alt to place freely), drag the
//    corner or scroll to resize, double-click to put one back, Reset All.
//
// Only the client's own elements are moved. Nothing reaches the game while
// editing (all mouse / key events stop at the editor), nothing is sent.
module.exports = function hudLayout(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.hud');
  if (window[KEY]) return;
  const cfg = { hudLayout: Object.assign({}, initial.hudLayout || {}), hudSnap: initial.hudSnap !== false };
  const mods = new Map();
  let editing = false;
  const MARGIN = 6, SNAP = 10, GAP = 6;

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.__mmc === 'cfg') {
      if (e.data.key === 'hudLayout') { cfg.hudLayout = Object.assign({}, e.data.value || {}); applyAll(); }
      else if (e.data.key === 'hudSnap') { cfg.hudSnap = !!e.data.value; paintBar(); }
      else applySoon();   // a part switched on / off changes its size
    } else if (e.data.__mmc === 'hud-edit') setEdit(e.data.on !== false);
  });

  const save = () => window.postMessage({ __mmc: 'set', key: 'hudLayout', value: cfg.hudLayout }, '*');
  const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;

  // m: { id, label, el, home (true: lives in a parent group until placed), baseScale(), z, dragAnytime }
  function register(m) {
    const st = m.el.style;
    m.orig = { position: st.position, left: st.left, top: st.top, right: st.right, bottom: st.bottom, transform: st.transform, transformOrigin: st.transformOrigin, zIndex: st.zIndex };
    m.w = 0; m.h = 0;
    mods.set(m.id, m);
    if (m.dragAnytime) m.el.addEventListener('pointerdown', (e) => { if (!editing && e.button === 0) startDrag(m, e, m.el); });
    place(m);
    return m;
  }

  function dock(m) {
    if (!m.home || !m.ph) return;
    m.ph.replaceWith(m.el);
    m.ph = null;
    m.el.classList.remove('float');
  }
  function undock(m) {
    if (!m.home || m.ph || !m.el.parentNode) return;
    m.ph = document.createComment('mmc-hud ' + m.id);
    m.el.replaceWith(m.ph);
    m.el.classList.add('float');
    document.body.appendChild(m.el);
  }
  function restore(m) {
    dock(m);
    Object.assign(m.el.style, m.orig);
  }
  const scaleOf = (m, p) => (m.baseScale ? m.baseScale() : 1) * ((p && p.s) || 1);

  function place(m) {
    const p = cfg.hudLayout[m.id];
    if (!p) { restore(m); return; }
    if (!document.body) return;
    undock(m);
    const el = m.el, s = scaleOf(m, p);
    el.style.position = 'fixed';
    el.style.right = el.style.bottom = 'auto';
    el.style.transformOrigin = '0 0';
    if (m.z) el.style.zIndex = String(m.z);
    const tf = 'scale(' + s.toFixed(3) + ')';
    if (el.style.transform !== tf) el.style.transform = tf;
    if (el.offsetWidth) { m.w = el.offsetWidth * s; m.h = el.offsetHeight * s; }
    const left = Math.round(p.x * Math.max(0, innerWidth - m.w)), top = Math.round(p.y * Math.max(0, innerHeight - m.h));
    if (el.style.left !== left + 'px') el.style.left = left + 'px';
    if (el.style.top !== top + 'px') el.style.top = top + 'px';
  }
  function applyAll() { for (const m of mods.values()) place(m); }
  // Sizes change when parts are switched on / off and with the window, so the
  // places are re-applied after a setting changes and on resize, plus once a
  // second as a safety net (each pass reads sizes, so it is not run more).
  let applyTimer = 0;
  const applySoon = () => { if (!applyTimer) applyTimer = setTimeout(() => { applyTimer = 0; applyAll(); }, 60); };
  setInterval(applyAll, 1000);
  window.addEventListener('resize', applySoon);

  // ---- dragging (editor frames, or the module itself for dragAnytime) ----
  let guides = null;
  function startDrag(m, e, handleEl, resize) {
    e.preventDefault(); e.stopPropagation();
    const r = m.el.getBoundingClientRect();
    const p = cfg.hudLayout[m.id] || { x: 0, y: 0, s: 1 };
    const start = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height, s: p.s || 1 };
    // Take it out of its group at the same spot before moving it.
    const pos = (l, t, s) => {
      const w = start.w * (s / start.s), h = start.h * (s / start.s);
      cfg.hudLayout[m.id] = { x: innerWidth - w > 0 ? Math.max(0, Math.min(1, l / (innerWidth - w))) : 0,
        y: innerHeight - h > 0 ? Math.max(0, Math.min(1, t / (innerHeight - h))) : 0, s };
      place(m);
    };
    pos(start.l, start.t, start.s);
    try { handleEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const others = [...mods.values()].filter((o) => o !== m && shown(o.el)).map((o) => o.el.getBoundingClientRect());
    // Snap targets (screen pixels). Flush: the screen edges and centre lines,
    // and the edges and centres of the other modules. Spaced: a small gap
    // beside another module (my right edge GAP left of its left edge, my left
    // edge GAP right of its right edge), so modules line up with an even gap.
    const xs = [{ p: MARGIN }, { p: innerWidth / 2 }, { p: innerWidth - MARGIN }];
    const ys = [{ p: MARGIN }, { p: innerHeight / 2 }, { p: innerHeight - MARGIN }];
    for (const o of others) {
      xs.push({ p: o.left }, { p: o.left + o.width / 2 }, { p: o.right }, { p: o.right + GAP, k: 'a' }, { p: o.left - GAP, k: 'b' });
      ys.push({ p: o.top }, { p: o.top + o.height / 2 }, { p: o.bottom }, { p: o.bottom + GAP, k: 'a' }, { p: o.top - GAP, k: 'b' });
    }
    // The nearest target for the module's near edge, centre or far edge. Once
    // snapped to a line it holds that line until the pointer is clearly away.
    const snapAxis = (v, size, targets, held) => {
      let best = null;
      for (const [edge, off, kind] of [[v, 0, 'a'], [v + size / 2, size / 2, 'c'], [v + size, size, 'b']]) {
        for (const t of targets) {
          if (t.k && t.k !== kind) continue;
          const d = Math.abs(edge - t.p), lim = held === t.p ? SNAP * 2 : SNAP;
          if (d < lim && (!best || d < best.d)) best = { d, v: t.p - off, line: t.p };
        }
      }
      return best;
    };
    const stick = { x: null, y: null };
    const mv = (ev) => {
      ev.stopPropagation();
      const free = cfg.hudSnap && !ev.altKey;
      if (resize) {
        let k = Math.max((start.w + ev.clientX - start.x) / start.w, (start.h + ev.clientY - start.y) / start.h);
        const lines = [];
        if (free) {
          // the far edges snap too (right / bottom edge to a target line)
          const right = start.l + start.w * k, bottom = start.t + start.h * k;
          const fx = snapAxis(right, 0, xs.filter((t) => !t.k || t.k === 'b'), stick.x), fy = snapAxis(bottom, 0, ys.filter((t) => !t.k || t.k === 'b'), stick.y);
          const kx = fx ? (fx.line - start.l) / start.w : null, ky = fy ? (fy.line - start.t) / start.h : null;
          if (fx && (!fy || fx.d <= fy.d) && kx > 0) { k = kx; lines.push(['x', fx.line]); stick.x = fx.line; stick.y = null; }
          else if (fy && ky > 0) { k = ky; lines.push(['y', fy.line]); stick.y = fy.line; stick.x = null; }
          else { stick.x = stick.y = null; }
        }
        pos(start.l, start.t, Math.max(0.4, Math.min(3, start.s * k)));
        showGuides(lines);
        return;
      }
      let l = start.l + ev.clientX - start.x, t = start.t + ev.clientY - start.y;
      const lines = [];
      // keep it on screen first, so a snap never pulls it off the edge
      l = Math.max(0, Math.min(innerWidth - start.w, l)); t = Math.max(0, Math.min(innerHeight - start.h, t));
      if (free) {
        const bx = snapAxis(l, start.w, xs, stick.x), by = snapAxis(t, start.h, ys, stick.y);
        stick.x = bx ? bx.line : null; stick.y = by ? by.line : null;
        if (bx) { l = bx.v; lines.push(['x', bx.line]); }
        if (by) { t = by.v; lines.push(['y', by.line]); }
        l = Math.max(0, Math.min(innerWidth - start.w, l)); t = Math.max(0, Math.min(innerHeight - start.h, t));
      }
      pos(l, t, start.s);
      showGuides(lines);
    };
    const up = (ev) => {
      if (ev) ev.stopPropagation();
      if (done) return;
      done = true;
      handleEl.removeEventListener('pointermove', mv); handleEl.removeEventListener('pointerup', up); handleEl.removeEventListener('pointercancel', up);
      handleEl.removeEventListener('lostpointercapture', up);
      handleEl.classList.remove('act');
      showGuides([]);
      save();
    };
    let done = false;
    handleEl.addEventListener('pointermove', mv); handleEl.addEventListener('pointerup', up); handleEl.addEventListener('pointercancel', up);
    handleEl.addEventListener('lostpointercapture', up);
  }
  function showGuides(lines) {
    if (!ed) return;
    if (!guides) guides = [];
    while (guides.length < lines.length) { const g = document.createElement('div'); g.className = 'guide'; ed.root.appendChild(g); guides.push(g); }
    guides.forEach((g, i) => {
      const l = lines[i];
      if (!l) { g.style.display = 'none'; return; }
      g.style.display = 'block';
      g.style.cssText = l[0] === 'x' ? `display:block;left:${l[1]}px;top:0;width:2px;height:100%` : `display:block;top:${l[1]}px;left:0;height:2px;width:100%`;
    });
  }

  // ---- the editor ----
  let ed = null, edTimer = 0;
  const CSS = `
    #mmc-hud-editor{position:fixed;inset:0;z-index:2147483647;cursor:default;font-family:"Hammersmith One","Segoe UI",system-ui,sans-serif;
      background:rgba(20,28,14,.38) linear-gradient(rgba(255,255,255,.06) 1px,transparent 1px) 0 0/40px 40px;user-select:none}
    #mmc-hud-editor::before{content:"";position:absolute;inset:0;pointer-events:none;
      background:linear-gradient(90deg,rgba(255,255,255,.06) 1px,transparent 1px) 0 0/40px 40px}
    #mmc-hud-editor .bar{position:absolute;left:50%;top:14px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;
      width:max-content;max-width:94vw;flex-wrap:wrap;justify-content:center;
      padding:10px 12px 10px 18px;background:#fff;color:#4a4a4a;border-radius:10px;box-shadow:0 5px 0 rgba(0,0,0,.25);z-index:5000}
    #mmc-hud-editor .bar b{font-weight:400;font-size:20px;white-space:nowrap}
    #mmc-hud-editor .bar span{font-size:13px;color:#8b8b8b;width:340px;line-height:1.25}
    #mmc-hud-editor button{font:inherit;font-size:16px;height:38px;padding:0 16px;border:0;border-radius:8px;cursor:pointer;color:#fff;
      background:#9a9a9a;box-shadow:inset 0 -4px 0 rgba(0,0,0,.18)}
    #mmc-hud-editor button:active{transform:translateY(2px);box-shadow:inset 0 -2px 0 rgba(0,0,0,.18)}
    #mmc-hud-editor button.go{background:#7ee559}
    #mmc-hud-editor button.on{background:#58a6e2}
    #mmc-hud-editor button.red{background:#d36060}
    #mmc-hud-editor .fr{position:absolute;border:2px dashed rgba(255,255,255,.85);border-radius:6px;cursor:move;background:rgba(126,229,89,.08);z-index:1}
    #mmc-hud-editor .fr:hover,#mmc-hud-editor .fr.act{border-style:solid;border-color:#7ee559;background:rgba(126,229,89,.16)}
    #mmc-hud-editor .fr i{position:absolute;left:-2px;bottom:100%;margin-bottom:3px;font-style:normal;font-size:12px;line-height:18px;padding:0 7px;
      background:#4a4a4a;color:#fff;border-radius:5px;white-space:nowrap;pointer-events:none}
    #mmc-hud-editor .fr u{position:absolute;right:-7px;bottom:-7px;width:14px;height:14px;border-radius:3px;background:#7ee559;
      border:2px solid #fff;cursor:nwse-resize;text-decoration:none}
    #mmc-hud-editor .guide{position:absolute;background:#ffd166;pointer-events:none;z-index:4000;box-shadow:0 0 4px rgba(0,0,0,.4)}
    html.mmc-hud-edit #mmks.off{display:flex!important}
  `;
  function paintBar() { if (ed) { ed.snap.textContent = 'Snap: ' + (cfg.hudSnap ? 'On' : 'Off'); ed.snap.classList.toggle('on', cfg.hudSnap); } }
  function buildEditor() {
    const root = document.createElement('div');
    root.id = 'mmc-hud-editor';
    const style = document.createElement('style'); style.textContent = CSS;
    const bar = document.createElement('div'); bar.className = 'bar';
    const title = document.createElement('b'); title.textContent = 'EDIT HUD LAYOUT';
    const tip = document.createElement('span');
    tip.textContent = 'Drag to move, drag the corner or scroll to resize, double-click to put one back. Hold Alt to place freely. Modules switched off in Client Settings are not shown.';
    const snap = document.createElement('button');
    snap.addEventListener('click', () => { cfg.hudSnap = !cfg.hudSnap; paintBar(); window.postMessage({ __mmc: 'set', key: 'hudSnap', value: cfg.hudSnap }, '*'); });
    const reset = document.createElement('button'); reset.className = 'red'; reset.textContent = 'Reset All';
    reset.addEventListener('click', () => { cfg.hudLayout = {}; applyAll(); save(); });
    const done = document.createElement('button'); done.className = 'go'; done.textContent = 'Done';
    done.addEventListener('click', () => setEdit(false));
    bar.append(title, tip, snap, reset, done);
    root.append(style, bar);
    // Nothing on the editor reaches the game.
    for (const t of ['mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu', 'wheel', 'pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove']) {
      root.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
    }
    ed = { root, bar, snap, frames: new Map() };
    paintBar();
    return ed;
  }
  function frameFor(m) {
    let f = ed.frames.get(m.id);
    if (f) return f;
    f = document.createElement('div'); f.className = 'fr'; f.dataset.id = m.id;
    const label = document.createElement('i'); label.textContent = m.label;
    const handle = document.createElement('u'); handle.title = 'Resize';
    f.append(label, handle);
    f.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; f.classList.add('act'); startDrag(m, e, f, e.target === handle); });
    f.addEventListener('pointerup', () => f.classList.remove('act'));
    f.addEventListener('dblclick', () => { delete cfg.hudLayout[m.id]; place(m); save(); });
    f.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = m.el.getBoundingClientRect(), p = cfg.hudLayout[m.id] || { s: 1 };
      const s = Math.max(0.4, Math.min(3, (p.s || 1) * (e.deltaY < 0 ? 1.06 : 1 / 1.06)));
      const w = r.width * s / (p.s || 1), h = r.height * s / (p.s || 1);
      cfg.hudLayout[m.id] = { x: innerWidth - w > 0 ? Math.max(0, Math.min(1, r.left / (innerWidth - w))) : 0,
        y: innerHeight - h > 0 ? Math.max(0, Math.min(1, r.top / (innerHeight - h))) : 0, s };
      place(m);
      clearTimeout(f.__save); f.__save = setTimeout(save, 400);
    }, { passive: false });
    ed.frames.set(m.id, f);
    ed.root.appendChild(f);
    return f;
  }
  function paintFrames() {
    if (!ed) return;
    for (const m of mods.values()) {
      const f = frameFor(m);
      if (!shown(m.el)) { if (f.style.display !== 'none') f.style.display = 'none'; continue; }
      const r = m.el.getBoundingClientRect();
      f.style.display = 'block';
      f.style.left = (r.left - 3) + 'px'; f.style.top = (r.top - 3) + 'px';
      f.style.width = (r.width + 6) + 'px'; f.style.height = (r.height + 6) + 'px';
      // Smaller modules on top, so one under a big one can still be grabbed.
      f.style.zIndex = String(Math.max(1, 3000 - Math.round(Math.sqrt(r.width * r.height))));
    }
  }
  function setEdit(on) {
    on = !!on;
    if (on === editing) return;
    editing = on;
    window[Symbol.for('mmc.hudEdit')] = on;
    document.documentElement.classList.toggle('mmc-hud-edit', on);
    if (on) {
      if (!document.body) { editing = false; return; }
      if (document.pointerLockElement) document.exitPointerLock();
      if (!ed) buildEditor();
      document.body.appendChild(ed.root);
      applyAll(); paintFrames();
      edTimer = setInterval(paintFrames, 33);
    } else {
      clearInterval(edTimer); edTimer = 0;
      if (ed) ed.root.remove();
    }
  }
  // Escape / Enter leave the editor; no key reaches the game while editing.
  window.addEventListener('keydown', (e) => {
    if (!editing) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); setEdit(false); }
  }, true);
  window.addEventListener('keyup', (e) => { if (editing) e.stopImmediatePropagation(); }, true);

  window[KEY] = { register, get parts() { return [...mods.values()]; }, place: (id) => { const m = mods.get(id); if (m) place(m); }, get editing() { return editing; }, setEdit };
};
