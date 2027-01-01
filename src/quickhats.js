'use strict';
// QUICK HATS (after 1.0.76): hold a key in a match and your favourite hats show small and
// see-through in a circle around the mouse. Let go and they are gone.
//   left click a hat     puts it on, without hitting
//   hold click + slide   puts on every hat you slide over
//   click the middle     (no hat touched) takes off your accessory, see quickEmpty
//   right click          still hits in the game; a hit you were already holding goes on
// Aim is never touched: the game keeps getting every mouse move. The circle follows when the
// mouse moves away, so the hats are always next to the cursor.
//   quickHats        on / off            quickHatKey   KeyboardEvent.code, or Mouse1 - Mouse4
//   quickHatList     'h7,h40,a11': h = hat id, a = accessory id, in order around the circle
//   quickHatSize     picture size, px    quickHatOpacity  %
//   quickEmpty       what a click in the middle takes off: 'acc' | 'both' | 'none'
// One click or one hat touched = one equip, through the function the game gives its own shop
// (window.storeEquip). Nothing is sent without a real mouse press.
module.exports = function quickHats(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.quickhats');
  if (window[KEY]) return;
  window[KEY] = true;
  const cfg = Object.assign({}, initial);
  const num = (k, lo, hi, def) => { const n = Number(cfg[k]); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
  const size = () => num('quickHatSize', 28, 80, 44);
  const hotkey = () => cfg.quickHatKey || 'KeyF';

  // ---- what you wear and own (your player in the game, see focus.js) ----
  const me = () => window.__mmcMe || null;
  const pending = [null, null];   // what we just asked for, until the server answers: { id, at }
  function worn(kind) {
    const p = me(), now = p ? (kind ? p.tailIndex : p.skinIndex) || 0 : 0, w = pending[kind];
    if (w && (p && now === w.id || performance.now() - w.at > 600)) pending[kind] = null;
    return pending[kind] ? pending[kind].id : now;
  }
  const owned = (it) => { const p = me(), m = p && (it.kind ? p.tails : p.skins); return !m || !!m[it.id]; };
  function equip(kind, id) {
    if (typeof window.storeEquip !== 'function' || worn(kind) === id) return;
    pending[kind] = { id, at: performance.now() };
    window.storeEquip(id, kind);
  }
  function list() {
    const out = [];
    for (const k of String(cfg.quickHatList || '').split(',')) {
      const m = /^([ha])(\d{1,2})$/.exec(k);
      if (m) out.push({ kind: m[1] === 'a' ? 1 : 0, id: +m[2] });
    }
    return out.slice(0, 8);
  }
  const TOP = new Set([11, 14, 53]);   // hats whose shop picture is the "_p" one
  function picture(it) {
    const path = it.kind ? 'accessories/access_' + it.id + '.png' : 'hats/hat_' + it.id + (TOP.has(it.id) ? '_p' : '') + '.png';
    let own = null;
    try { own = window.__mmcTexUrl && window.__mmcTexUrl(path); } catch (e) { /* the game's picture */ }
    return own || './img/' + path;
  }

  // ---- the circle ----
  let root = null, open = false, slots = [], cx = 0, cy = 0, R = 0, mx = 0, my = 0, timer = 0;
  let slide = null;     // the left press we took: { touched }
  let swallow = false;  // its mouse-up must not reach the game either
  const CSS = `#mmc-quickhats{position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000;pointer-events:none}
    #mmc-quickhats div{position:absolute;border-radius:50%;background:rgba(0,0,0,.28);box-sizing:border-box;border:2px solid transparent}
    #mmc-quickhats img{width:100%;height:100%;object-fit:contain;display:block;pointer-events:none}
    #mmc-quickhats .on{border-color:#7ee559}
    #mmc-quickhats .hot{background:rgba(255,255,255,.35)}
    #mmc-quickhats .off{background:none;opacity:.55}
    #mmc-quickhats .off::after{content:"";position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:#ff6b6b;transform:rotate(-45deg)}
    #mmc-quickhats .note{border-radius:8px;padding:6px 10px;background:rgba(0,0,0,.55);color:#fff;font:14px sans-serif;white-space:nowrap;transform:translate(-50%,24px)}`;
  const place = () => { root.style.transform = 'translate(' + cx + 'px,' + cy + 'px)'; };
  function add(cls, x, y, s, src) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.style.cssText = `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px`;
    const img = document.createElement('img');
    img.src = src; d.appendChild(img); root.appendChild(d);
    return d;
  }
  let mid = null, midId = 0;
  function show() {
    const s = size(), all = list().filter(owned);
    root = document.createElement('div');
    root.id = 'mmc-quickhats';
    root.style.opacity = num('quickHatOpacity', 20, 100, 75) / 100;
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    R = Math.max(s * 1.25, all.length * s * 1.15 / (2 * Math.PI));
    slots = all.map((it, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / all.length;
      return Object.assign(it, { a, el: add('', Math.cos(a) * R, Math.sin(a) * R, s, picture(it)) });
    });
    if (!slots.length) {
      const n = document.createElement('div');
      n.className = 'note'; n.textContent = 'You don\'t own any of your quick hats yet';
      root.appendChild(n);
    }
    mid = null; midId = 0;
    cx = mx; cy = my; place();
    (document.body || document.documentElement).appendChild(root);
    open = true;
    paint();
    timer = setInterval(() => { if (!playing() || menuOpen()) hide(); else paint(); }, 100);   // the server's answer, dying, a menu
  }
  function hide() {
    if (!open) return;
    open = false; slide = null;
    clearInterval(timer);
    root.remove(); root = null; slots = []; mid = null;
  }
  // The hat in the mouse's direction; null in the middle. No need to hit a picture exactly.
  function at(x, y) {
    const dx = x - cx, dy = y - cy;
    if (!slots.length || Math.hypot(dx, dy) < R - size() / 2 - 2) return null;
    const a = Math.atan2(dy, dx);
    let best = null, gap = 9;
    for (const s of slots) {
      const d = Math.abs(Math.atan2(Math.sin(a - s.a), Math.cos(a - s.a)));
      if (d < gap) { gap = d; best = s; }
    }
    return best;
  }
  function paint() {
    const hot = at(mx, my);
    for (const s of slots) { s.el.classList.toggle('on', worn(s.kind) === s.id); s.el.classList.toggle('hot', s === hot); }
    // the middle shows the accessory a click there takes off
    const id = cfg.quickEmpty === 'none' ? 0 : worn(1);
    if (id !== midId) {
      midId = id;
      if (mid) { mid.remove(); mid = null; }
      if (id) mid = add('off', 0, 0, Math.round(size() * 0.6), picture({ kind: 1, id }));
    }
  }
  function takeOff() {
    if (cfg.quickEmpty === 'none') return;
    equip(1, 0);
    if (cfg.quickEmpty === 'both') equip(0, 0);
  }

  // ---- input ----
  const textBox = (n) => !!n && (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable ||
    (n.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(n.type || 'text')));
  const playing = () => { const p = me(); return !!document.body && document.body.classList.contains('hud') && !(p && p.alive === false); };
  const menuOpen = () => !!document.querySelector('#mmc-settings-host[data-open]');
  const canOpen = (e) => cfg.quickHats !== false && !open && playing() && !menuOpen() && !textBox(e.target) && !textBox(document.activeElement);
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  let held = '';   // the key / button that opened it: its repeats and its release are ours too

  window.addEventListener('keydown', (e) => {
    if (!e.isTrusted || !e.code) return;
    if (held && e.code === held) return stop(e);
    if (e.code !== hotkey() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !canOpen(e)) return;
    stop(e); held = e.code; show();
  }, true);
  window.addEventListener('keyup', (e) => { if (held && e.code === held) { stop(e); held = ''; hide(); } }, true);
  window.addEventListener('blur', () => { held = ''; swallow = false; hide(); });

  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted) return;
    mx = e.clientX; my = e.clientY;
    if (e.button !== 0) {
      const code = 'Mouse' + e.button;
      if (code === hotkey() && canOpen(e)) { stop(e); held = code; show(); }
      return;
    }
    swallow = false;
    if (!open) return;
    stop(e);
    swallow = true;
    const s = at(mx, my);
    slide = { touched: !!s };
    if (s) equip(s.kind, s.id);
    paint();
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!e.isTrusted) return;
    mx = e.clientX; my = e.clientY;
    if (!open) return;
    if (slide && !(e.buttons & 1)) slide = null;   // let go outside the window
    // moved away: the circle comes along
    const d = Math.hypot(mx - cx, my - cy), leash = R + size() / 2 + 14;
    if (d > leash) { cx = mx - (mx - cx) * leash / d; cy = my - (my - cy) * leash / d; place(); }
    const s = at(mx, my);
    if (slide && s) { slide.touched = true; equip(s.kind, s.id); }
    paint();
  }, true);
  window.addEventListener('mouseup', (e) => {
    if (!e.isTrusted) return;
    if (held && 'Mouse' + e.button === held) { stop(e); held = ''; hide(); return; }
    if (e.button !== 0) return;
    if (!swallow) {
      // A hit started before the hats opened: the game stops it only when no button is down, and the held one isn't a hit.
      const bit = { Mouse1: 4, Mouse2: 2, Mouse3: 8, Mouse4: 16 }[held];
      if (bit && e.buttons & bit) Object.defineProperty(e, 'buttons', { value: e.buttons & ~bit, configurable: true });
      return;
    }
    stop(e);
    if (open && slide && !slide.touched && !at(e.clientX, e.clientY)) takeOff();
    slide = null;
    if (open) paint();
  }, true);
  window.addEventListener('click', (e) => { if (swallow && e.button === 0) { swallow = false; stop(e); } }, true);

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !/^quick/.test(e.data.key)) return;
    cfg[e.data.key] = e.data.value;
    if (e.data.key === 'quickHats' && !e.data.value) hide();
  });
};
