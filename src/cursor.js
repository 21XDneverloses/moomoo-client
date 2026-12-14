'use strict';

// Custom Mouse Pointer (1.0.37), run in the game page. Live setting, off by
// default. Only CSS: the pointer picture is drawn once on a small canvas,
// turned into a PNG and used as the CSS cursor of the game's canvas (and of
// the page around it). Nothing is sent, no input is made or changed, and the
// game's own mouse handling is not touched.
//
// Styles: crosshair (4 lines with a gap), cross (+), dot, ring, ring + dot,
// arrow, or your own picture (cursorImage, a PNG data: URL the settings
// panel has already shrunk to 64 px). In a match (body.hud) it is on the
// game's canvas; with "Also On Menus" it is on the whole page. Buttons and
// links keep their own hand pointer.

module.exports = function cursorPage(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.cursor');
  if (window[KEY]) return;
  window[KEY] = true;
  const cfg = Object.assign({}, initial);
  const KEYS = ['cursorOn', 'cursorStyle', 'cursorColor', 'cursorSize', 'cursorOutline', 'cursorMenus', 'cursorImage', 'cursorHotspot'];
  const style = document.createElement('style');
  style.id = 'mmc-cursor';
  let lastKey = null;

  // draw one style at `px` device pixels; returns a PNG data: URL
  function drawStyle(kind, color, size, outline, dpr) {
    const px = Math.max(8, Math.min(128, Math.round(size * dpr)));
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    if (!g) return null;
    const m = px / 2, lw = Math.max(1.5, px / 14), ow = lw + Math.max(1.5, px / 16);
    const strokeBoth = (path) => {
      g.lineCap = 'round'; g.lineJoin = 'round';
      if (outline) { g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = ow; path(); g.stroke(); }
      g.strokeStyle = color; g.lineWidth = lw; path(); g.stroke();
    };
    const dot = (r) => {
      g.beginPath(); g.arc(m, m, r, 0, Math.PI * 2);
      if (outline) { g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = ow - lw; g.stroke(); }
      g.fillStyle = color; g.fill();
    };
    const edge = ow / 2 + 0.5;
    if (kind === 'crosshair' || kind === 'cross') {
      const gap = kind === 'crosshair' ? px * 0.16 : 0;
      strokeBoth(() => {
        g.beginPath();
        g.moveTo(m, edge); g.lineTo(m, m - gap); g.moveTo(m, m + gap); g.lineTo(m, px - edge);
        g.moveTo(edge, m); g.lineTo(m - gap, m); g.moveTo(m + gap, m); g.lineTo(px - edge, m);
      });
      if (kind === 'crosshair') dot(Math.max(1, lw * 0.6));
    } else if (kind === 'dot') {
      dot(Math.max(1.5, px * 0.22));
    } else if (kind === 'ring' || kind === 'ringdot') {
      strokeBoth(() => { g.beginPath(); g.arc(m, m, m - edge, 0, Math.PI * 2); });
      if (kind === 'ringdot') dot(Math.max(1, px * 0.09));
    } else if (kind === 'arrow') {
      const s = px - edge * 2, o = edge;
      const shape = () => {
        g.beginPath();
        g.moveTo(o, o); g.lineTo(o, o + s * 0.9); g.lineTo(o + s * 0.27, o + s * 0.66);
        g.lineTo(o + s * 0.45, o + s); g.lineTo(o + s * 0.6, o + s * 0.93); g.lineTo(o + s * 0.43, o + s * 0.6);
        g.lineTo(o + s * 0.75, o + s * 0.6); g.closePath();
      };
      g.lineJoin = 'round';
      if (outline) { g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = Math.max(2, px / 12); shape(); g.stroke(); }
      g.fillStyle = color; shape(); g.fill();
    } else return null;
    try { return { url: c.toDataURL('image/png'), px }; } catch (e) { return null; }
  }

  const SAFE_IMG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
  // the CSS cursor value (or '' for the normal pointer)
  function cursorValue() {
    if (!cfg.cursorOn) return '';
    const dpr = Math.min(2, Math.max(1, Math.round((window.devicePixelRatio || 1) * 2) / 2));
    const size = Math.max(8, Math.min(64, Number(cfg.cursorSize) || 24));
    const color = /^#[0-9a-f]{6}$/i.test(cfg.cursorColor || '') ? cfg.cursorColor : '#ffffff';
    if (cfg.cursorStyle === 'image') {
      if (!SAFE_IMG.test(cfg.cursorImage || '')) return '';
      // the stored picture is 64 px; scaled to the chosen size in imageCursor()
      return { image: cfg.cursorImage, size, tip: cfg.cursorHotspot === 'tip' };
    }
    const d = drawStyle(cfg.cursorStyle || 'crosshair', color, size, cfg.cursorOutline !== false, dpr);
    if (!d) return '';
    const url = d.url, hot = cfg.cursorStyle === 'arrow' ? 1 : Math.floor(size / 2);
    // image-set: sharp on Retina / high-DPI screens; the hotspot is in CSS px
    return '-webkit-image-set(url("' + url + '") ' + dpr + 'x) ' + hot + ' ' + hot + ', url("' + url + '") ' + hot + ' ' + hot + ', crosshair';
  }

  // your own picture: scaled to the chosen size here (the CSS cursor can't scale)
  let imgJob = 0;
  function imageCursor(v, done) {
    const job = ++imgJob;
    const im = new Image();
    im.onload = () => {
      if (job !== imgJob) return;
      const dpr = Math.min(2, Math.max(1, Math.round((window.devicePixelRatio || 1) * 2) / 2));
      const px = Math.max(8, Math.min(128, Math.round(v.size * dpr)));
      const c = document.createElement('canvas');
      const k = px / Math.max(im.naturalWidth, im.naturalHeight, 1);
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d');
      if (!g) return done('');
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, 0, 0, c.width, c.height);
      let url;
      try { url = c.toDataURL('image/png'); } catch (e) { return done(''); }
      const hx = v.tip ? 0 : Math.floor(c.width / dpr / 2), hy = v.tip ? 0 : Math.floor(c.height / dpr / 2);
      done('-webkit-image-set(url("' + url + '") ' + dpr + 'x) ' + hx + ' ' + hy + ', url("' + url + '") ' + hx + ' ' + hy + ', auto');
    };
    im.onerror = () => { if (job === imgJob) done(''); };
    im.src = v.image;
  }

  function write(value) {
    if (!value) { style.textContent = ''; return; }
    const scope = cfg.cursorMenus ? 'body' : 'body.hud';
    // the page and the game's canvas (and the full-screen touch layer some
    // versions put over it); buttons / links / text boxes keep their own
    style.textContent = scope + ',' + scope + ' canvas,' + scope + ' #touch-controls-fullscreen,' + scope + ' #gameUI{cursor:' + value + ' !important}';
  }

  function apply() {
    const key = KEYS.map((k) => (k === 'cursorImage' ? String(cfg[k] || '').length + ':' + String(cfg[k] || '').slice(-24) : cfg[k])).join('|') + '|' + (window.devicePixelRatio || 1);
    if (key === lastKey) return;
    lastKey = key;
    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
    const v = cursorValue();
    if (v && typeof v === 'object') imageCursor(v, write);
    else { imgJob++; write(v); }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !KEYS.includes(e.data.key)) return;
    cfg[e.data.key] = e.data.value;
    apply();
  });
  // a window moved to a screen with another pixel ratio: redraw sharp
  const watchDpr = () => {
    try { matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)').addEventListener('change', () => { apply(); watchDpr(); }, { once: true }); } catch (e) { /* */ }
  };
  watchDpr();
  if (document.head) apply(); else document.addEventListener('DOMContentLoaded', apply, { once: true });
  // exposed for the tests
  window[Symbol.for('mmc.cursorValue')] = () => style.textContent;
};
