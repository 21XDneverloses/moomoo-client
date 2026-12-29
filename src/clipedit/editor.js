'use strict';
// The clip editor's window: preview, timeline and tools. What an edit means is in
// edit.js; the finished video is made by the app (main.js, export.js) from the
// same rules, so the preview and the file agree.
/* global ClipEdit, ClipFill, ce */
const ED = ClipEdit, $ = (id) => document.getElementById(id), video = $('video'), stage = $('stage'), shot = $('shot'), room = $('room');
let info = null, edit = null, T = 0, sel = 0, txt = -1, playing = false, loop = 0, lastAt = 0, stageState = '', past = [], future = [], cfg = {}, seekTo = -1, nowPiece = -1, opening = 0, stageData = null;
const mm = (ms) => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 60)}:${(Math.floor(s * 10 % 600) / 10).toFixed(1).padStart(4, '0')}`; };
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// ---- undo: a copy of the edit before each change ----
const copy = () => JSON.stringify(edit);
function mark(before) { if (before === copy()) return; past.push(before); if (past.length > 100) past.shift(); future = []; }
function change(fn) { const b = copy(); fn(); mark(b); paint(); }
function step(from, to) { if (!from.length) return; stop(); to.push(copy()); const old = edit.mods; edit = JSON.parse(from.pop()); sel = Math.min(sel, edit.pieces.length - 1); txt = Math.min(txt, edit.texts.length - 1); if (JSON.stringify(old) !== JSON.stringify(edit.mods)) sendMods(); paint(); }

// ---- the picture ----
// how the picture is made right now (edit.js 'plan'): the recording, mods over the recording, or all drawn again
let was = {};
const plan = () => (edit.redraw ? ED.plan(edit.mods, was, cfg, !!info.clean) : { how: 'video', over: null }), drawn = () => plan().how === 'full', staged = () => plan().how !== 'video', bare = () => plan().how === 'clean';
function fit() {
  if (!info) return;
  const k = Math.min((room.clientWidth - 24) / info.w, (room.clientHeight - 24) / info.h), w = Math.max(80, info.w * k), h = Math.max(50, info.h * k);
  shot.style.cssText = `width:${w}px;height:${h}px;left:${(room.clientWidth - w) / 2}px;top:${(room.clientHeight - h) / 2}px`;
  const c = $('words'); c.width = Math.round(w * devicePixelRatio); c.height = Math.round(h * devicePixelRatio);
  if (info.view) { stage.style.width = info.view.w + 'px'; stage.style.height = info.view.h + 'px'; stage.style.transform = `scale(${w / info.view.w},${h / info.view.h})`; }
  show();
}
// One picture at a time: the next is asked for when the last one is drawn, always for the newest moment.
let asked = 0, wish = -1;
function ask(ms) {
  const now = performance.now();
  if (asked && now - asked < 2000) { wish = ms; return; }
  asked = now; wish = -1;
  const zoom = Math.max(1, ED.locate(edit, T).piece.zoom), soft = playing && !drawn() ? 0.7 : 1, px = soft * Math.min(devicePixelRatio, Math.round(shot.clientWidth * zoom * devicePixelRatio / info.view.w * 20) / 20);
  stage.contentWindow.postMessage({ t: ms, px }, '*');
}
// where a mod was taken out of the recording: filled from the picture around it (fill.js)
// While playing, the frame the mods were drawn for is shown with them, so nothing trails behind.
let filler = null, held = null;
const hold = (f) => { if (held) held.close(); held = f; };
function mend(holes) {
  if (bare()) { $('fill').hidden = true; return mix(holes); } $('mix').hidden = true;
  const c = $('fill'); c.hidden = !staged() || drawn() || (!holes && !held) || video.readyState < 2; if (c.hidden) return hold(null);
  const w = Math.min(info.w, Math.round(shot.clientWidth * devicePixelRatio * Math.max(1, ED.locate(edit, T).piece.zoom))), h = Math.round(w * info.h / info.w);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  try { filler = filler || new ClipFill(c); filler.draw(held || video, holes, true); } catch (e) { c.hidden = true; console.error('fill: ' + e.message); }
  hold(null);
}
// ---- the clean video: the game without any mods (killclipper), once a mod is taken out ----
// It is the picture; the stage draws the mods over it, and the game's own boxes (item bar, map, lists) come from the recording.
const pure = $('pure'); let pureAt = -1, pureTo = -1;
const pureMs = (at) => info.match.fromMs + info.clean.offMs + at * 1000;                  // its time -> the match's
const pureFor = (src) => ED.clamp((src - ED.LAG - info.clean.offMs) / 1000, 0, Math.max(0, (pure.duration || 1e9) - 0.001));
function mix(holes) {
  const c = $('mix'), pic = held || (pure.readyState >= 2 && !pure.seeking ? pure : null); if (!pic || !holes) return hold(null);
  const w = Math.min(info.w, Math.round(shot.clientWidth * devicePixelRatio * Math.max(1, ED.locate(edit, T).piece.zoom))), h = Math.round(w * info.h / info.w);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  ED.compose(c.getContext('2d', { alpha: false }), pic, video.readyState >= 2 ? video : null, holes.boxes, w, h); c.hidden = false; hold(null);
}
function seekPure(src) { const s = pureFor(src); if (pure.seeking) { pureTo = src; return; } pureTo = -1; if (Math.abs(pure.currentTime - s) > 0.004) pure.currentTime = s; }
pure.addEventListener('seeked', () => { if (pureTo >= 0 && !playing) { const s = pureTo; pureTo = -1; seekPure(s); } else if (!playing && edit && info.clean && bare()) show(); });
// It follows the recording, which is the clock.
function follow() {
  const p = edit.pieces[nowPiece]; if (!info.clean || !p) return;
  if (!bare()) { if (!pure.paused) pure.pause(); return; }
  if (pure.seeking) return;
  const off = pure.currentTime - pureFor(video.currentTime * 1000), speed = p.speed * (Math.abs(off) < 0.04 ? 1 : off > 0 ? 0.94 : 1.06);
  if (Math.abs(off) > 0.25) pure.currentTime = pureFor(video.currentTime * 1000);
  if (pure.playbackRate !== speed) pure.playbackRate = speed;
  if (pure.paused && !pure.ended) pure.play().catch(() => {});
}
pure.requestVideoFrameCallback(function next(now, f) {
  pure.requestVideoFrameCallback(next); pureAt = f.mediaTime;
  if (!edit || !info.clean || !bare() || stageState !== 'loaded') return;
  if (!playing) { ask(pureMs(pureAt)); return; }
  if (now - frameAt < gap || (asked && performance.now() - asked < 2000)) return;
  frameAt = now; try { hold(new VideoFrame(pure, { timestamp: 0 })); } catch (e) { hold(null); }
  ask(pureMs(pureAt));
});
// While the recording plays, the mods follow the frames it shows, 60 a second at most: the video comes first.
// If the video still falls behind the clock, they follow half as often, then a third, until it keeps up again.
let frameAt = 0, gap = 15, clock0 = 0, video0 = 0, good = 0;
function pace(now, ms, speed) {
  if (clock0 && now - clock0 < 1500 && ms >= video0) return;
  if (clock0 && ms > video0) {
    if ((now - clock0) - (ms - video0) / speed > 30) { gap = Math.min(46, gap + 16); good = 0; }
    else if (++good >= 3) { gap = Math.max(15, gap - 16); good = 0; }
  }
  clock0 = now; video0 = ms;
}
video.requestVideoFrameCallback(function next(now, f) {
  video.requestVideoFrameCallback(next);
  if (playing && edit && !drawn() && edit.pieces[nowPiece]) pace(now, f.mediaTime * 1000, edit.pieces[nowPiece].speed); else clock0 = 0;
  if (!playing || !edit || !staged() || drawn() || bare() || stageState !== 'loaded' || now - frameAt < gap || (asked && performance.now() - asked < 2000)) return;
  frameAt = now; try { hold(new VideoFrame(video, { timestamp: 0 })); } catch (e) { hold(null); }
  ask(matchMs(f.mediaTime * 1000));
});
const matchMs = (src) => info.match.fromMs + src - ED.LAG;
function show() {
  if (!edit) return;
  const L = ED.locate(edit, T), c = ED.crop(L.piece), W = shot.clientWidth, H = shot.clientHeight;
  $('view').style.transform = `scale(${1 / c.w}) translate(${-c.x * W}px,${-c.y * H}px)`;
  shot.classList.toggle('pan', L.piece.zoom > 1);
  if (!drawn() && !playing) seek(L.src);
  if (bare() && !playing) { seekPure(L.src); if (stageState === 'loaded' && pureAt >= 0 && !pure.seeking) ask(pureMs(pureAt)); }
  else if (staged() && stageState === 'loaded' && (drawn() || !playing)) ask(matchMs(L.src));
  const g = $('words').getContext('2d'); g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  ED.drawTexts(g, edit, T, g.canvas.width, g.canvas.height);
  if (txt >= 0 && edit.texts[txt]) { const b = ED.textBox(g, edit.texts[txt], g.canvas.width, g.canvas.height); if (T >= edit.texts[txt].from && T < edit.texts[txt].to) { g.strokeStyle = '#f0c94b'; g.lineWidth = 1.5 * devicePixelRatio; g.strokeRect(b.left - 6, b.top - 2, b.w + 12, b.h + 4); } }
  const len = ED.total(edit);
  $('head').style.left = T / len * 100 + '%'; $('time').textContent = `${mm(T)} / ${mm(len)}`;
  $('track').setAttribute('aria-valuetext', mm(T));
}
// The video jumps to one place at a time; the newest wish wins.
function seek(ms) { if (video.seeking) { seekTo = ms; return; } seekTo = -1; const s = Math.min(ms / 1000, (video.duration || 1e9) - 0.001); if (Math.abs(video.currentTime - s) > 0.004) video.currentTime = s; }
video.addEventListener('seeked', () => { if (seekTo >= 0) { const s = seekTo; seekTo = -1; if (!playing) seek(s); } else if (!playing && staged()) show(); });

function go(ms) { T = ED.clamp(ms, 0, ED.total(edit) - 1); nowPiece = -1; if (playing && !drawn()) startPiece(); show(); }
function startPiece() { const L = ED.locate(edit, T); nowPiece = L.i; video.currentTime = L.src / 1000; video.playbackRate = L.piece.speed; video.play().catch(() => {}); }
function start() {
  if (!edit || playing) return;
  if (T >= ED.total(edit) - 40) T = 0;
  playing = true; $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', 'Pause'); lastAt = performance.now();
  if (!drawn()) startPiece();
  loop = setTimeout(tick, 16);
}
function stop() { if (!playing) return; playing = false; hold(null); asked = 0; clearTimeout(loop); video.pause(); pure.pause(); pureAt = pure.currentTime; $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play'); show(); }
// (a timer: with FPS Unlock an animation frame comes hundreds of times a second and starves the video)
function tick() {
  const now = performance.now();
  if (!playing) return;
  loop = setTimeout(tick, 16);
  const len = ED.total(edit);
  if (drawn()) { T += Math.min(100, now - lastAt); } else if (!video.seeking) {
    follow();
    // the video is the clock; at the end of a piece it goes on to the next one
    const p = edit.pieces[nowPiece], src = video.currentTime * 1000;
    if (!p) { startPiece(); return; }
    T = ED.startOf(edit, nowPiece) + ED.clamp(src - p.from, 0, p.to - p.from) / p.speed;
    if (src >= p.to - 4 || video.ended) {
      const next = edit.pieces[nowPiece + 1]; T = ED.startOf(edit, nowPiece + 1);
      if (next) { if (Math.abs(next.from - p.to) < 2 && !video.ended) { nowPiece++; video.playbackRate = next.speed; } else startPiece(); }
    }
  }
  lastAt = now;
  if (T >= len - 2) { T = len - 1; stop(); return; }
  show();
}

// ---- mods ----
let stageBar = false;      // the clip knows the slots of the item bar
const forStage = () => { const p = ED.plan(edit.mods, was, cfg, !!info.clean); return { mods: p.set, over: p.over }; };
function sendMods() { if (stageState === 'loaded') { stage.contentWindow.postMessage(forStage(), '*'); show(); learn(); } }
window.addEventListener('message', (e) => {
  if (e.source !== stage.contentWindow || !e.data) return;
  if (e.data.stage === 'ready') { stageState = 'ready'; stage.contentWindow.postMessage({ load: { ...stageData, over: forStage().over, cfg: { ...stageData.cfg, ...forStage().mods } } }, '*'); }
  else if (e.data.stage === 'drawn') { asked = 0; if (edit) mend(staged() && !drawn() ? e.data.holes : null); if (wish >= 0 && edit && staged()) ask(wish); }
  else if (e.data.stage === 'learned') { if (heard && e.data.n === opening) { heard(e.data); heard = null; } }
  else if (e.data.stage === 'loaded') { asked = 0; wish = -1; stageState = 'loaded'; stageBar = !!e.data.bar; paint(); learn(); }
});
// ---- how trees and spinning things are turned: read from the clip (stage.js 'learn') ----
// A second, hidden video looks at a picture every half second or so while nothing plays; the nearest ones first.
let turns = null, scan = null, heard = null;
const moments = (len, at) => { const step = Math.max(400, len / 60), all = []; for (let t = 20; t < len - 20; t += step) all.push(t); return all.sort((a, b) => Math.abs(a - at) - Math.abs(b - at)); };
function learn() {
  if (scan || !info.match || stageState !== 'loaded' || (info.clean && plan().how !== 'over')) return scan;
  const n = opening, old = () => n !== opening;      // (another clip was opened meanwhile)
  return scan = (async () => {
    const v = document.createElement('video'), rest = (ms) => new Promise((r) => setTimeout(r, ms)); v.muted = true; v.crossOrigin = 'anonymous'; v.preload = 'auto'; v.src = video.src;
    let again = [];
    try {
      await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('the clip can\'t be read twice')); });
      for (const ms of moments(info.durMs, ED.locate(edit, T).src)) for (let tries = 0; tries < 20; tries++) {
        while (playing && !old()) await rest(100);
        if (old()) return;
        await new Promise((r) => { v.onseeked = r; v.currentTime = ms / 1000; });
        if (old()) return;
        const f = new VideoFrame(v, { timestamp: 0 }), pic = await createImageBitmap(f, { resizeWidth: info.view.w, resizeHeight: info.view.h }); f.close();
        if (old()) { pic.close(); return; }
        const got = await new Promise((r) => { heard = r; stage.contentWindow.postMessage({ learn: { t: matchMs(ms), pic, n } }, '*', [pic]); });
        if (old()) return;
        if (got.ok) { turns = got.turns; again = got.again; break; }
        await rest(150);
      }
      // where the shop opens, closes or changes: looked at more closely
      for (let i = 0, next = turns && again[0]; i < 80 && next !== undefined && next !== null; i++) {
        while (playing && !old()) await rest(100);
        if (old()) return;
        const ms = next - matchMs(0); await new Promise((r) => { v.onseeked = r; v.currentTime = ms / 1000; }); if (old()) return;
        const f = new VideoFrame(v, { timestamp: 0 }), pic = await createImageBitmap(f, { resizeWidth: info.view.w, resizeHeight: info.view.h }); f.close(); if (old()) { pic.close(); return; }
        const got = await new Promise((r) => { heard = r; stage.contentWindow.postMessage({ learn: { t: next, pic, n, quick: true } }, '*', [pic]); });
        if (old()) return; turns = got.turns; next = got.again[0];
      }
      if (!playing) show();
    } catch (e) { if (!old()) console.error('turns: ' + e.message); } finally { v.removeAttribute('src'); v.load(); }
  })();
}
function useStage() { if (edit.redraw && !stageState && stageData) { stageState = 'opening'; stage.src = 'stage.html'; } }
$('source').onclick = (e) => { const v = e.target.dataset.v; if (!v || !edit) return; stop(); change(() => { edit.redraw = v === 'redraw' && !!stageData; }); };

// ---- tools ----
function paint() {
  if (!edit) return;
  useStage();
  const len = ED.total(edit); T = ED.clamp(T, 0, Math.max(0, len - 1)); sel = ED.clamp(sel, 0, edit.pieces.length - 1);
  video.hidden = drawn(); if (!staged() || drawn() || bare()) $('fill').hidden = true; if (!bare()) $('mix').hidden = true; stage.style.visibility = staged() && stageState === 'loaded' ? '' : 'hidden'; stage.hidden = !edit.redraw;
  for (const b of $('source').children) { b.classList.toggle('on', (b.dataset.v === 'redraw') === edit.redraw); b.setAttribute('aria-pressed', String((b.dataset.v === 'redraw') === edit.redraw)); if (b.dataset.v === 'redraw') b.disabled = !stageData; }
  $('srcNote').textContent = !stageData ? 'This clip has no match data, so the mods in it can\'t be changed. Clips recorded from 1.0.68 on have it (Killclipper settings: Mod Choices in Clips).'
    : edit.redraw && info.clean ? 'Your recording. This clip was also recorded without mods, so they can be switched off completely.'
    : edit.redraw && !drawn() ? 'Your recording. Mods you switch on are drawn over it, and where one was that you switch off, just that spot is drawn again.'
    : edit.redraw ? 'The Hurt Flash covers the whole picture. Without it the clip is drawn again from the match, so it looks a little different from the recording, and the game\'s own item bar, map and leaderboard are not in it.' + (info.match.fromMs < -300 ? ` The match began ${mm(-info.match.fromMs)} into this clip; the picture stands still until then.` : '')
      : 'The recording, with the mods you had on. To switch mods, pick "Choose mods" or tick one.';
  const m = $('mods'); m.hidden = !stageData; m.classList.toggle('off', !edit.redraw); if (!m.children.length) for (const x of ED.MODS) { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.dataset.id = x.id; i.onchange = () => { stop(); change(() => { edit.redraw = true; edit.mods[x.id] = i.checked; }); sendMods(); }; l.append(i, x.name); m.append(l); }
  for (const i of m.querySelectorAll('input')) { i.checked = !!edit.mods[i.dataset.id]; i.disabled = ED.fixed(i.dataset.id, was, cfg, !!info.clean, stageState === 'loaded' && stageBar); i.parentNode.title = i.disabled && stageState !== 'loaded' ? 'Pick "Choose mods" first.' : i.disabled ? 'It is on the game\'s own item bar, and this clip doesn\'t know enough about that bar to change it. Newer clips do.' : ''; }
  // pieces
  const P = $('pieces'); P.textContent = ''; let at = 0;
  edit.pieces.forEach((p, i) => {
    const n = el('div', 'piece' + (i === sel && txt < 0 ? ' on' : '')), w = ED.lenOf(p); n.dataset.i = i; n.style.left = at / len * 100 + '%'; n.style.width = w / len * 100 + '%'; at += w;
    const a = el('i'), b = el('i'); a.dataset.side = 'from'; b.dataset.side = 'to'; a.title = b.title = 'Drag to trim';
    n.append(a, el('span', '', [mm(w), p.speed !== 1 ? p.speed + 'x' : '', p.zoom > 1 ? 'zoom ' + p.zoom.toFixed(1) : ''].filter(Boolean).join(' · ')), b); P.append(n);
  });
  const X = $('texts'); X.textContent = '';
  edit.texts.forEach((x, i) => { const n = el('div', 'txt' + (i === txt ? ' on' : ''), x.text || 'Text'); n.dataset.i = i; const a = ED.clamp(x.from, 0, len), b = ED.clamp(x.to, 0, len); n.style.left = a / len * 100 + '%'; n.style.width = Math.max(0.6, (b - a) / len * 100) + '%'; const l = el('i'), r = el('i'); l.dataset.side = 'from'; r.dataset.side = 'to'; n.append(l, r); X.append(n); });
  const p = edit.pieces[sel], x = edit.texts[txt];
  $('pieceBox').hidden = !!x; $('textBox').hidden = !x;
  $('pieceName').textContent = edit.pieces.length > 1 ? `Piece ${sel + 1} of ${edit.pieces.length}` : 'Speed and zoom';
  $('speed').value = String(p.speed); $('zoom').value = p.zoom; $('zoomOut').textContent = p.zoom.toFixed(1) + 'x'; $('zoomNote').hidden = p.zoom <= 1;
  if (x) { if ($('tText').value !== x.text) $('tText').value = x.text; $('tSize').value = x.size; for (const b of $('tColors').children) { b.classList.toggle('on', b.dataset.c === x.color); b.setAttribute('aria-pressed', String(b.dataset.c === x.color)); } }
  $('del').disabled = edit.pieces.length < 2; $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  $('save').disabled = !changed(); $('len').textContent = `${info.w}x${info.h}`;
  show();
}
const changed = () => JSON.stringify({ ...ED.clean({ ...edit, redraw: staged() }, info.durMs), mods: 0 }) !== JSON.stringify({ ...ED.clean(ED.whole(info.durMs), info.durMs), mods: 0 });
for (const s of ED.SPEEDS) $('speed').append(new Option(s + 'x', String(s)));
for (const c of ED.COLORS) { const b = el('button'); b.style.background = c; b.dataset.c = c; b.setAttribute('aria-label', 'Colour ' + c); b.onclick = () => change(() => { edit.texts[txt].color = c; }); $('tColors').append(b); }
$('speed').onchange = (e) => { stop(); change(() => { const p = edit.pieces[sel], L = ED.locate(edit, T); p.speed = Number(e.target.value); T = L.i === sel ? ED.startOf(edit, sel) + (L.src - p.from) / p.speed : T; }); };
// a slider or a text field is one change for undo, from the first move to the last
function slide(node, fn) { let before = null; node.oninput = () => { if (before === null) before = copy(); fn(node.value); paint(); }; node.onchange = () => { if (before !== null) { const b = before; before = null; mark(b); paint(); } }; }
slide($('zoom'), (v) => { const p = edit.pieces[sel]; p.zoom = Number(v); inPiece(); });
slide($('tSize'), (v) => { edit.texts[txt].size = Number(v); });
slide($('tText'), (v) => { edit.texts[txt].text = v; });
function inPiece() { if (ED.locate(edit, T).i !== sel) { stop(); T = ED.startOf(edit, sel) + 1; } }
function split() {
  const L = ED.locate(edit, T), p = L.piece;
  if (L.src - p.from < ED.MIN_PIECE || p.to - L.src < ED.MIN_PIECE) return;
  change(() => { const cut = Math.round(L.src); edit.pieces.splice(L.i, 1, { ...p, to: cut }, { ...p, from: cut }); sel = L.i + 1; txt = -1; T = ED.startOf(edit, sel) + 1; }); if (playing) nowPiece = -1;
}
function remove() { if (txt >= 0) { change(() => { edit.texts.splice(txt, 1); txt = -1; }); return; } if (edit.pieces.length < 2) return; stop(); change(() => { const at = ED.startOf(edit, sel); edit.pieces.splice(sel, 1); sel = Math.min(sel, edit.pieces.length - 1); T = Math.min(at, ED.total(edit) - 1); }); }
function addText() { stop(); change(() => { const len = ED.total(edit), from = Math.min(T, Math.max(0, len - 500)); edit.texts.push({ text: 'Text', from, to: Math.min(len, from + 2500), x: 0.5, y: 0.2, size: 0.08, color: '#ffffff' }); txt = edit.texts.length - 1; }); $('tText').focus(); $('tText').select(); }
$('split').onclick = split; $('del').onclick = () => { txt = -1; remove(); }; $('addText').onclick = addText; $('tDel').onclick = remove;
$('undo').onclick = () => step(past, future); $('redo').onclick = () => step(future, past);
$('tFrom').onclick = () => change(() => { const x = edit.texts[txt]; x.from = T; if (x.to <= T + 100) x.to = T + 1000; });
$('tTo').onclick = () => change(() => { const x = edit.texts[txt]; if (T > x.from + 50) x.to = T; });
$('play').onclick = () => (playing ? stop() : start());

// ---- dragging: timeline ----
$('track').addEventListener('pointerdown', (e) => {
  if (!edit || e.button) return;
  const box = $('track').getBoundingClientRect(), len = ED.total(edit), at = (x) => ED.clamp((x - box.left) / box.width, 0, 1) * len;
  const n = e.target.closest('.piece, .txt'), side = e.target.dataset.side, before = copy(); let moved = false, end = null;
  $('track').setPointerCapture(e.pointerId); $('track').focus({ preventScroll: true });
  let move = (x) => go(at(x));
  if (n && n.classList.contains('txt')) {
    txt = Number(n.dataset.i); const x0 = { ...edit.texts[txt] }, from = at(e.clientX);
    move = (x) => { const d = at(x) - from, t = edit.texts[txt]; if (!moved && Math.abs(d) < len / 300) return; moved = true;
      if (side === 'from') t.from = ED.clamp(x0.from + d, 0, t.to - 100); else if (side === 'to') t.to = ED.clamp(x0.to + d, t.from + 100, len); else { const w = x0.to - x0.from; t.from = ED.clamp(x0.from + d, 0, Math.max(0, len - w)); t.to = t.from + w; } paint(); };
    paint();
  } else if (n && side) {
    stop(); sel = Number(n.dataset.i); txt = -1; const p = edit.pieces[sel], p0 = { ...p }, ms = len / box.width, x0 = e.clientX;      // (the scale of when the drag began)
    move = (x) => { moved = true; const d = (x - x0) * ms * p.speed; if (side === 'from') p.from = Math.round(ED.clamp(p0.from + d, 0, p.to - ED.MIN_PIECE)); else p.to = Math.round(ED.clamp(p0.to + d, p.from + ED.MIN_PIECE, info.durMs)); T = side === 'from' ? ED.startOf(edit, sel) : ED.startOf(edit, sel) + ED.lenOf(p) - 1; paint(); };
  } else { if (n) sel = Number(n.dataset.i); txt = -1; move(e.clientX); paint(); }
  const mv = (x) => move(x.clientX), up = () => { $('track').removeEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel']) $('track').removeEventListener(k, up); if (moved) mark(before); else if (n && n.classList.contains('txt') && !side) go(at(e.clientX)); paint(); if (end) end(); };
  $('track').addEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel']) $('track').addEventListener(k, up);
});
// ---- dragging: text and zoomed picture ----
shot.addEventListener('pointerdown', (e) => {
  if (!edit || e.button) return;
  const box = shot.getBoundingClientRect(), W = box.width, H = box.height, x = e.clientX - box.left, y = e.clientY - box.top, g = $('words').getContext('2d'), before = copy();
  let hit = -1; edit.texts.forEach((q, i) => { if (T < q.from || T >= q.to) return; g.save(); const b = ED.textBox(g, q, W, H); g.restore(); if (x > b.left - 8 && x < b.left + b.w + 8 && y > b.top - 4 && y < b.top + b.h + 4) hit = i; });
  const L = ED.locate(edit, T), p = L.piece; let move = null, moved = false;
  if (hit >= 0) { stop(); txt = hit; const q = edit.texts[hit], q0 = { ...q }; move = (dx, dy) => { q.x = ED.clamp(q0.x + dx / W, 0, 1); q.y = ED.clamp(q0.y + dy / H, 0, 1); if (Math.abs(q.x - 0.5) < 0.012) q.x = 0.5; if (Math.abs(q.y - 0.5) < 0.012) q.y = 0.5; }; }
  else { txt = -1; sel = L.i; if (p.zoom > 1) { stop(); const c = ED.crop(p), cx = c.x + c.w / 2, cy = c.y + c.w / 2; move = (dx, dy) => { p.x = ED.clamp(cx - dx / W * c.w, c.w / 2, 1 - c.w / 2); p.y = ED.clamp(cy - dy / H * c.w, c.w / 2, 1 - c.w / 2); }; } }
  paint(); if (!move) return;
  shot.setPointerCapture(e.pointerId); shot.classList.add('held');
  const mv = (q) => { moved = true; move(q.clientX - e.clientX, q.clientY - e.clientY); show(); }, up = () => { shot.classList.remove('held'); shot.removeEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel']) shot.removeEventListener(k, up); if (moved) mark(before); paint(); };
  shot.addEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel']) shot.addEventListener(k, up);
});
let wheelBefore = null, wheelTimer = 0;
shot.addEventListener('wheel', (e) => { if (!edit) return; e.preventDefault(); const L = ED.locate(edit, T); sel = L.i; txt = -1; if (wheelBefore === null) wheelBefore = copy();
  const p = L.piece, c = ED.crop(p), b = shot.getBoundingClientRect(), fx = (e.clientX - b.left) / b.width, fy = (e.clientY - b.top) / b.height, mx = c.x + fx * c.w, my = c.y + fy * c.w;
  p.zoom = ED.clamp(p.zoom * Math.exp(-e.deltaY / 700), 1, ED.MAX_ZOOM); if (p.zoom < 1.02) p.zoom = 1; const w = 1 / p.zoom; p.x = ED.clamp(mx - fx * w + w / 2, w / 2, 1 - w / 2); p.y = ED.clamp(my - fy * w + w / 2, w / 2, 1 - w / 2);       // what is under the pointer stays there
  clearTimeout(wheelTimer); wheelTimer = setTimeout(() => { const x = wheelBefore; wheelBefore = null; mark(x); paint(); }, 400); paint(); }, { passive: false });

document.addEventListener('keydown', (e) => {
  if (!edit || !$('over').hidden) return;
  const k = e.key.toLowerCase(), typing = e.target.tagName === 'TEXTAREA';
  if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.ctrlKey || e.metaKey) { if (k === 'z') { e.preventDefault(); if (e.shiftKey) step(future, past); else step(past, future); } else if (k === 'y') { e.preventDefault(); step(future, past); } return; }
  const frame = 1000 / Math.min(60, info.fps || 60);
  if (e.key === ' ') { if (e.target.tagName === 'BUTTON' || e.target.type === 'checkbox') e.target.blur(); e.preventDefault(); if (playing) stop(); else start(); }
  else if (e.target.type === 'range' || e.target.tagName === 'SELECT') return;
  else if (k === 's') split(); else if (k === 't') { e.preventDefault(); addText(); } else if (k === 'delete' || k === 'backspace') remove();
  else if (k === 'arrowleft') { stop(); go(T - (e.shiftKey ? 1000 : frame)); } else if (k === 'arrowright') { stop(); go(T + (e.shiftKey ? 1000 : frame)); } else if (k === 'home') { stop(); go(0); } else if (k === 'end') { stop(); go(1e9); }
});

// ---- saving ----
let saving = false, enough = null;
$('save').onclick = async () => {
  stop(); saving = true; $('over').hidden = false; $('oText').textContent = 'Saving your clip…'; $('oBar').hidden = false; $('oBar').firstChild.style.width = '0'; $('oShow').hidden = true; $('oClose').textContent = 'Cancel'; $('oClose').focus();
  if (scan && staged()) { await Promise.race([scan, new Promise((r) => { enough = r; setTimeout(r, 30000); })]); enough = null; if (!saving) { $('over').hidden = true; return; } }      // (so the saved picture knows what the preview knows)
  const r = await ce.save({ ...edit, turns }); saving = false; $('oBar').hidden = true; $('oClose').textContent = 'Close';
  if (r && r.cancelled) { $('over').hidden = true; return; }
  if (!r || r.error) { $('oText').textContent = (r && r.error) || 'That didn\'t work.'; return; }
  $('oText').textContent = `Saved as "${r.title}" in ${r.saved ? 'Saved' : 'your Killclipper clips'}. The original is unchanged.`; $('oShow').hidden = false;
};
$('oClose').onclick = () => { if (saving && enough) { saving = false; enough(); } else if (saving) { ce.cancel(); $('oText').textContent = 'Stopping…'; } else $('over').hidden = true; };
$('oShow').onclick = () => ce.show();
ce.onProgress((p) => { if (saving) { $('oBar').firstChild.style.width = p * 100 + '%'; $('oText').textContent = `Saving your clip… ${Math.round(p * 100)}%`; } });

async function open() {
  const n = ++opening; stop(); if (heard) heard({}); if (enough) { saving = false; enough(); } scan = turns = heard = enough = null; edit = info = stageData = null; stageState = ''; stage.removeAttribute('src'); past = []; future = []; T = sel = 0; txt = -1; $('load').hidden = false; $('load').textContent = 'Opening the clip…'; $('over').hidden = true;
  const r = await ce.load(); if (n !== opening) return;
  if (!r || r.error) { $('load').textContent = (r && r.error) || 'This clip can\'t be opened.'; return; }
  if (r.theme && r.theme.on && /^#[0-9a-f]{6}$/i.test(r.theme.accent || '')) document.documentElement.style.setProperty('--accent', r.theme.accent);
  info = r.clip; cfg = r.cfg; stageData = r.stage; edit = ED.whole(info.durMs); edit.mods = { ...r.mods }; was = r.mods;
  pureAt = pureTo = -1; if (info.clean) pure.src = info.clean.url; else { pure.removeAttribute('src'); pure.load(); }
  video.src = r.url; fit(); paint(); $('load').hidden = true;
}
video.addEventListener('error', () => { if (info && video.getAttribute('src')) { $('load').hidden = false; $('load').textContent = 'This clip can\'t be played here.'; } });
video.addEventListener('loadedmetadata', () => show());
new ResizeObserver(fit).observe(room);
ce.onOpen(open); open();
