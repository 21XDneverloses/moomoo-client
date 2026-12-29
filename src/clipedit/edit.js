'use strict';
// The clip editor's shared rules, for the window (editor.js), the export
// (export.js) and the app (main.js): what an edit is, which moment of the clip
// is shown when, which part of the picture, and how text is drawn.
//   edit = { pieces: [{ from, to, speed, zoom, x, y }], texts: [{ text, from, to, x, y, size, color }], redraw, mods }
// from/to of a piece: ms in the clip. from/to of a text: ms in the finished video.
(function (root) {
  const MIN_PIECE = 100, SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4], MAX_ZOOM = 4, MAX_PIECES = 200, MAX_TEXTS = 40;
  const COLORS = ['#ffffff', '#f0c94b', '#7ee559', '#5aa7ff', '#ff6b6b', '#c58bff', '#111111'];
  // The video shows a moment this much after the match data has it: the game
  // draws it, the screen shows it, then it is recorded. Measured on real clips.
  const LAG = 38;
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // The overlay mods that can be switched per clip. keys: the settings they are.
  const MODS = [
    { id: 'names', name: 'Player names', keys: ['clipNames'] },
    { id: 'bars', name: 'Health bars', keys: ['clipBars'] },
    { id: 'hp', name: 'Health numbers', keys: ['hpMode'] },
    { id: 'dmg', name: 'Damage Numbers', keys: ['damageNumbers'] },
    { id: 'dots', name: 'Reload Dots', keys: ['reloadDots'] },
    { id: 'ks', name: 'Keystrokes', keys: ['keystrokes'] },
    { id: 'hb', name: 'Hitboxes', keys: ['hitboxes'] },
    { id: 'place', name: 'Placement Check', keys: ['hbPlace'] },
    { id: 'range', name: 'Weapon Hit Range', keys: ['hitRange'] },
    { id: 'rings', name: 'Ownership Rings', keys: ['ownRings'] },
    { id: 'turret', name: 'Turret Reload', keys: ['turretDots', 'turretHatBar'] },
    { id: 'xp', name: 'Weapon XP', keys: ['weaponXp'] },
    { id: 'slots', name: 'Building Slots', keys: ['buildCounts'] },
    { id: 'hurt', name: 'Hurt Flash', keys: ['hurtFlash'] },
  ];
  // How the mods were set in the client -> { id: on }
  const modsOf = (cfg) => Object.fromEntries(MODS.map((m) => [m.id, m.id === 'names' || m.id === 'bars' ? true : m.id === 'hp' ? cfg.hpMode !== 'none' : m.keys.some((k) => cfg[k] !== undefined && !!cfg[k])]));
  // { id: on } -> the settings to give the stage. A mod keeps its own look; one
  // that has two switches gets back the ones that were on, or both.
  function settingsOf(mods, cfg) {
    const out = {};
    for (const m of MODS) {
      const on = !!mods[m.id];
      if (m.id === 'hp') out.hpMode = on ? (cfg.hpMode === 'percent' ? 'percent' : 'numbers') : 'none';
      else for (const k of m.keys) out[k] = on && (m.keys.length === 1 || !!cfg[k] || !m.keys.some((x) => cfg[x]));
    }
    return out;
  }

  // How a choice of mods is made. The recording stays the picture: mods that were
  // off are drawn over it, and where one was that is now off, just those spots are
  // drawn again. Only the Hurt Flash is all over the picture: without it the whole
  // clip is drawn again.
  //   mods, was: { id: on } now / while recording   cfg: the client's settings
  //   -> { how: 'video' | 'over' | 'full' | 'clean', set: the stage's settings, over: null | { gone: [ids], kept, added, names, hp } }
  // kept and added are settings again: of what is in the recording and stays, and of what is new.
  // clean: the clip has a second video, of the game without any mods. When a mod goes, that is the picture ('clean') and
  // all mods that are on, the names and the bars are drawn over it: nothing has to be mended.
  function plan(mods, was, cfg, clean) {
    const pick = (f) => Object.fromEntries(MODS.map((m) => [m.id, !!f(m.id)]));
    const gone = MODS.filter((m) => !mods[m.id] && was[m.id]).map((m) => m.id), added = pick((id) => mods[id] && !was[id]), kept = pick((id) => mods[id] && was[id]);
    if (clean && gone.length) return { how: 'clean', set: settingsOf(mods, cfg), over: { clean: true, names: !!mods.names, bars: !!mods.bars } };
    if (gone.includes('hurt')) return { how: 'full', set: settingsOf(mods, cfg), over: null };
    const how = gone.length || Object.values(added).some(Boolean) ? 'over' : 'video';
    // a health number that stays is only drawn where its bar is drawn again
    const label = kept.hp && ['dots', 'bars', 'names'].some((id) => gone.includes(id));
    return { how, set: settingsOf({ ...added, hp: added.hp || label }, cfg), over: { gone, kept: settingsOf(kept, cfg), added: settingsOf(added, cfg), was: settingsOf(was, cfg), names: kept.names, bars: kept.bars, label } };
  }
  // Building Slots on the game's own item bar: putting them on needs to know where its slots are, taking them
  // off also what is behind them (the clean video). bar: the clip knows its slots (from the stage)
  const fixed = (id, was, cfg, clean, bar) => id === 'slots' && cfg.bcLayout === 'hotbar' && !(bar && (clean || !was.slots));

  const lenOf = (p) => (p.to - p.from) / p.speed;
  const total = (e) => e.pieces.reduce((s, p) => s + lenOf(p), 0);
  const startOf = (e, i) => e.pieces.slice(0, i).reduce((s, p) => s + lenOf(p), 0);
  // the moment T of the finished video -> { i, piece, src: ms in the clip }
  function locate(e, T) {
    let at = 0;
    for (let i = 0; i < e.pieces.length; i++) {
      const p = e.pieces[i], n = lenOf(p);
      if (T < at + n || i === e.pieces.length - 1) return { i, piece: p, src: clamp(p.from + (T - at) * p.speed, p.from, p.to) };
      at += n;
    }
    return null;
  }
  // The part of the picture a piece shows, as shares of its size.
  function crop(p) {
    const w = 1 / clamp(num(p.zoom, 1), 1, MAX_ZOOM);
    return { x: clamp(num(p.x, 0.5) - w / 2, 0, 1 - w), y: clamp(num(p.y, 0.5) - w / 2, 0, 1 - w), w };
  }
  // (a font that every Windows PC and Mac has: the exporting window goes nowhere near the internet)
  const FONT = '"Arial Black", "Segoe UI Black", "Arial", sans-serif';
  function textBox(g, x, W, H) {
    const size = Math.max(8, x.size * H); g.font = `900 ${size}px ${FONT}`;
    const lines = x.text.split('\n'), w = Math.max(...lines.map((l) => g.measureText(l).width)), h = lines.length * size * 1.15;
    return { size, lines, w, h, left: x.x * W - w / 2, top: x.y * H - h / 2 };
  }
  function drawTexts(g, e, T, W, H, all) {
    for (const x of e.texts) {
      if (!x.text.trim() || (!all && (T < x.from || T >= x.to))) continue;
      const b = textBox(g, x, W, H);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = b.size * 0.18; g.strokeStyle = x.color === '#111111' ? '#ffffff' : '#111111'; g.fillStyle = x.color;
      b.lines.forEach((l, i) => { const y = b.top + (i + 0.5) * b.size * 1.15; g.strokeText(l, x.x * W, y); g.fillText(l, x.x * W, y); });
    }
  }
  // The clean video with the game's own boxes ([[x, y, w, h]], as shares of the picture) from the recording.
  // c: the part of the picture that is shown (crop())
  function compose(g, clean, rec, boxes, W, H, c = { x: 0, y: 0, w: 1 }) {
    const put = (p) => { const w = p.displayWidth || p.videoWidth, h = p.displayHeight || p.videoHeight; g.drawImage(p, c.x * w, c.y * h, c.w * w, c.w * h, 0, 0, W, H); };
    put(clean); if (!rec || !boxes || !boxes.length) return;
    g.save(); g.beginPath(); for (const [x, y, w, h] of boxes) { const a = Math.round((x - c.x) / c.w * W), b = Math.round((y - c.y) / c.w * H); g.rect(a, b, Math.round((x + w - c.x) / c.w * W) - a, Math.round((y + h - c.y) / c.w * H) - b); }
    g.clip(); put(rec); g.restore();
  }
  const whole = (durMs) => ({ pieces: [{ from: 0, to: durMs, speed: 1, zoom: 1, x: 0.5, y: 0.5 }], texts: [], redraw: false, mods: {} });
  // Only an edit that makes sense gets through (it comes from a page). null = nothing left to make.
  function clean(e, durMs) {
    if (!e || !Array.isArray(e.pieces)) return null;
    const pieces = e.pieces.slice(0, MAX_PIECES).map((p) => ({ from: clamp(num(p.from, 0), 0, durMs), to: clamp(num(p.to, durMs), 0, durMs), speed: clamp(num(p.speed, 1), 0.25, 4), zoom: clamp(num(p.zoom, 1), 1, MAX_ZOOM), x: clamp(num(p.x, 0.5), 0, 1), y: clamp(num(p.y, 0.5), 0, 1) }))
      .filter((p) => p.to - p.from >= MIN_PIECE / 2);
    if (!pieces.length) return null;
    const texts = (Array.isArray(e.texts) ? e.texts : []).slice(0, MAX_TEXTS).map((x) => ({ text: String(x.text || '').slice(0, 200), from: Math.max(0, num(x.from, 0)), to: Math.max(0, num(x.to, 0)), x: clamp(num(x.x, 0.5), 0, 1), y: clamp(num(x.y, 0.5), 0, 1), size: clamp(num(x.size, 0.07), 0.02, 0.4), color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#ffffff' }));
    return { pieces, texts, redraw: !!e.redraw, mods: Object.fromEntries(MODS.map((m) => [m.id, !!(e.mods && e.mods[m.id])])) };
  }
  const api = { LAG, MIN_PIECE, SPEEDS, MAX_ZOOM, COLORS, MODS, modsOf, settingsOf, plan, fixed, lenOf, total, startOf, locate, crop, textBox, drawTexts, compose, whole, clean, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ClipEdit = api;
})(typeof window !== 'undefined' ? window : globalThis);
