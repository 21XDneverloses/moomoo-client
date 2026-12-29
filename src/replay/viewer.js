'use strict';
/* global rp, ReplayEngine, ReplayMoments, ReplayDraw */
// Match Replay viewer: playback, the camera (zoom, drag, follow), the player
// list, markers (yours, and the automatic ones of moments.js) and the timeline.
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const put = (n, text) => { if (n.textContent !== text) n.textContent = text; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), p = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
const map = $('map'), line = $('line'), lg = line.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let info = null, R = null, D = null, colors = ['#f0c94b'], marks = [];
let t = 0, playing = false, speed = 1, follow = null, dirty = true, last = 0, loop = 0, sideAt = 0;
const cam = { x: 7200, y: 7200, z: 1, zTo: 1, ax: null, ay: null };       // z 1 = the game's own zoom; ax, ay = the point on screen that stays put
const base = () => Math.max(map.clientWidth / 1920, map.clientHeight / 1080);
const minZ = () => Math.min(map.clientWidth, map.clientHeight) / (ReplayDraw.MAP * 1.06) / base();
const spot = { x: 0, y: 0, d: 0 };

// ---- drawing: only while something changes, about 120 times a second at most ----
// (the client's own window flags make requestAnimationFrame run without a limit)
function wake() { dirty = true; if (!loop && R) loop = setTimeout(() => requestAnimationFrame(frame), 6); }
function frame() {
  const now = performance.now(), dt = last ? Math.min(100, now - last) : 0;
  loop = 0; last = now; dirty = false;
  let more = false;
  if (playing) { t += dt * speed; if (t >= R.duration) { t = R.duration; setPlaying(false); } else more = true; }
  if (Math.abs(cam.zTo - cam.z) > cam.z * 0.002) {
    const k0 = base() * cam.z;
    cam.z = calm.matches ? cam.zTo : cam.z + (cam.zTo - cam.z) * (1 - Math.exp(-dt / 60));
    if (!follow && cam.ax != null) { const k1 = base() * cam.z, dx = cam.ax - map.clientWidth / 2, dy = cam.ay - map.clientHeight / 2; cam.x += dx / k0 - dx / k1; cam.y += dy / k0 - dy / k1; }
    more = true;
  } else cam.z = cam.zTo;
  if (follow) {
    follow.track.at(t, spot);
    const f = calm.matches || cam.snap ? 1 : 1 - Math.exp(-dt * Math.max(1, speed) / 90), dx = spot.x - cam.x, dy = spot.y - cam.y;
    cam.x += dx * f; cam.y += dy * f; cam.snap = false;
    if (Math.hypot(dx, dy) > 0.5) more = true;
  }
  cam.x = clamp(cam.x, 0, ReplayDraw.MAP); cam.y = clamp(cam.y, 0, ReplayDraw.MAP);
  D.draw(t, { x: cam.x, y: cam.y, scale: base() * cam.z, follow, trail: $('oTrail').checked, screen: $('oScreen').checked, names: $('oNames').checked, marks });
  drawLine();
  put($('time'), `${mmss(t)} / ${mmss(R.duration)}`); put($('zoom'), Math.round(cam.z * 100) + '%');
  if (now - sideAt > 200 || !playing) { sideAt = now; paintSide(); }
  if (more || dirty) wake(); else last = 0;
}
function setPlaying(v) { playing = v; if (v && t >= R.duration) t = 0; put($('play'), v ? '❚❚' : '▶'); $('play').setAttribute('aria-label', v ? 'Pause' : 'Play'); last = 0; wake(); }
function seek(v) { const old = t; t = clamp(v, 0, R.duration); if (Math.abs(t - old) > 1500) cam.snap = true; wake(); }

// ---- camera ----
function zoomTo(z, x, y) { cam.zTo = clamp(z, minZ(), 5); cam.ax = x; cam.ay = y; wake(); }
function setFollow(q) { const other = follow !== q; follow = q; if (other && R && auto.on && auto.who === 'follow') buildMarks(); for (const r of rows) r.n.classList.toggle('on', r.q === q); for (const r of rows) r.n.setAttribute('aria-pressed', String(r.q === q)); wake(); }
map.addEventListener('wheel', (e) => { e.preventDefault(); if (R) zoomTo(cam.zTo * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * 0.0022), e.offsetX, e.offsetY); }, { passive: false });
let drag = null;
map.addEventListener('pointerdown', (e) => { if (!R || e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, moved: false }; map.setPointerCapture(e.pointerId); });
map.addEventListener('pointermove', (e) => {
  if (!R) return;
  if (!drag) { map.classList.toggle('hit', !!D.hit(e.offsetX, e.offsetY)); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved) { drag.moved = true; setFollow(null); map.classList.add('drag'); }
  const k = base() * cam.z; cam.x -= dx / k; cam.y -= dy / k; drag.x = e.clientX; drag.y = e.clientY; wake();
});
const drop = (e) => { if (!drag) return; const d = drag; drag = null; map.classList.remove('drag'); if (!d.moved && e.type === 'pointerup') { const q = D.hit(e.offsetX, e.offsetY); if (q) setFollow(q); } };
map.addEventListener('pointerup', drop); map.addEventListener('pointercancel', drop);
map.addEventListener('contextmenu', (e) => { e.preventDefault(); if (R) addMark(D.toWorld(e.offsetX, e.offsetY)); });

// ---- players ----
let rows = [];
function buildPlayers() {
  $('players').textContent = '';
  rows = R.players.map((q) => {
    const n = el('button', 'p'), i = el('i'), d = el('div'), s = el('div', 's');
    i.style.backgroundColor = ReplayDraw.SKINS[q.skin] || ReplayDraw.SKINS[0];
    d.append(el('div', 'n', (q.name || 'unknown') + (q.me ? ' (you)' : '')), s); n.append(i, d); n.setAttribute('aria-pressed', 'false');
    n.onclick = () => setFollow(follow === q ? null : q);
    $('players').append(n);
    return { q, n, s };
  });
  if (rows.length < 2) $('players').append(el('div', 'none', 'Nobody else was on your screen in this match.'));
}
const seenNow = (q) => q.track.seenAt(t) && q.hp.at(t) > 0;
function paintSide() {
  for (const { q, n, s } of rows) {
    const here = seenNow(q);
    n.classList.toggle('away', !here);
    put(s, here ? `${Math.round(q.hp.at(t))} HP · ${ReplayDraw.weaponName(q.look.at(t))}` : `Not on screen · seen for ${mmss(q.onScreen)}`);
  }
  for (const r of markRows) r.n.classList.toggle('now', Math.abs(r.t - t) < 1500);
  const f = follow; let text = '', to = -1;
  if (f) {
    text = 'Following ' + (f.name || 'unknown');
    if (!seenNow(f)) { to = f.track.nextSeen(t); text += to < 0 ? ', not seen again after this' : ', off your screen'; }
  }
  put($('follow'), text); $('jump').hidden = to < 0;
  if (to >= 0) { put($('jump'), 'Skip to ' + mmss(to)); $('jump').onclick = () => seek(to); }
}

// ---- markers ----
let markRows = [], saving = Promise.resolve();
const TYPE = new Map(ReplayMoments.TYPES.map((x) => [x.id, x]));
const WHO = ['all', 'me', 'follow'];
let auto = { on: false, who: 'all', hide: new Set() };
const readAuto = (x) => ({ on: !!(x && x.on), who: WHO.includes(x && x.who) ? x.who : 'all', hide: new Set(String((x && x.hide) || '').split(',').filter((k) => TYPE.has(k))) });
const sent = () => ({ on: auto.on, who: auto.who, hide: [...auto.hide].join() });
// looked for once, when first wanted; then whose they are
let foundFor = null, foundList = [];
function found() {
  const l = R.auto || (R.auto = ReplayMoments.find(R)), key = auto.who === 'follow' ? follow : auto.who;
  if (foundFor && foundFor[0] === l && foundFor[1] === key) return foundList;
  foundFor = [l, key]; return (foundList = auto.who === 'follow' && !follow ? [] : ReplayMoments.about(l, auto.who === 'all' ? null : auto.who === 'me' ? R.me : follow));
}
// in the list of everyone, a line begins with who it is about
const whose = (m) => (auto.on && auto.who === 'all' && m.who ? (m.who === R.me ? 'You' : m.who.name || 'unknown') : '');
const label = (m) => (whose(m) ? whose(m) + ' · ' : '') + m.text;
// what isn't yours: the kills and your death, or all the automatic ones you didn't filter out
const theirs = () => (auto.on ? found().filter((m) => !auto.hide.has(m.type)) : R.events);
const colorOf = (m) => m.color || (TYPE.get(m.type) || TYPE.get('kill')).color;
let all = null;
const moments = () => all || (all = [...theirs(), ...marks].sort((a, b) => a.t - b.t));
function setAuto(x, tell) {
  auto = readAuto(x);
  if (tell) rp.setAuto(sent()).catch(() => {});
  if (R) { buildMarks(); wake(); }
}
function buildTypes() {
  $('autoOn').setAttribute('aria-checked', String(auto.on)); const box = $('types'); box.hidden = $('who').hidden = !auto.on; if (!auto.on) return;
  for (const b of $('who').children) b.setAttribute('aria-pressed', String(b.dataset.who === auto.who));
  const n = new Map(); for (const m of found()) n.set(m.type, (n.get(m.type) || 0) + 1);
  const flip = (hide) => setAuto({ ...sent(), hide: [...hide].join() }, true);
  if (!box.childElementCount) {
    for (const x of ReplayMoments.TYPES) {
      const b = el('button', 'ty'), i = el('i'); i.style.backgroundColor = x.color; b.dataset.type = x.id; b.append(i, el('span', '', x.name), el('b'));
      b.onclick = () => { const h = new Set(auto.hide); if (!h.delete(x.id)) h.add(x.id); flip(h); };
      box.append(b);
    }
    const every = el('button', 'ty every'); every.onclick = () => flip(auto.hide.size ? [] : TYPE.keys()); box.append(every);
  }
  for (const b of box.children) {
    if (!b.dataset.type) { put(b, auto.hide.size ? 'Show all' : 'Hide all'); continue; }
    b.setAttribute('aria-pressed', String(!auto.hide.has(b.dataset.type))); put(b.lastChild, String(n.get(b.dataset.type) || 0)); b.classList.toggle('zero', !n.get(b.dataset.type));
  }
}
$('autoOn').onclick = () => { if (R) setAuto({ ...sent(), on: !auto.on }, true); };
for (const b of $('who').children) b.onclick = () => { if (R) setAuto({ ...sent(), who: b.dataset.who }, true); };
rp.onAuto((x) => { if (JSON.stringify(readAuto(x).on) + x.who + x.hide !== auto.on + sent().who + sent().hide) setAuto(x, false); });
function save() {
  const id = info.id, copy = marks.map((m) => ({ ...m }));
  saving = saving.then(() => rp.saveMarks(id, copy)).then((r) => { if (r && r.error) put($('title'), r.error); }, () => {});
}
function addMark(at) {
  let p = at;
  if (!p) { if (follow) { follow.track.at(t, spot); p = { x: spot.x, y: spot.y }; } else p = { x: cam.x, y: cam.y }; }
  marks.push({ id: Math.random().toString(36).slice(2, 10).padEnd(8, '0'), t: Math.round(t), x: Math.round(p.x), y: Math.round(p.y), text: 'Marker ' + (marks.length + 1), color: colors[0] });
  marks.sort((a, b) => a.t - b.t); all = null;
  save(); tab('marks'); buildMarks(); wake();
}
function goMoment(m) { if (auto.on && m.auto && m.who && follow !== m.who) { setFollow(m.who); cam.snap = true; } if (m.color) { setFollow(null); cam.x = m.x; cam.y = m.y; } seek(m.color ? m.t : m.t - 3000); }
function buildMarks() {
  all = null; buildTypes();
  const box = $('marks'), top = box.scrollTop; box.textContent = ''; markRows = [];
  const groups = auto.on ? [['Your markers', marks], ['Automatic', theirs()]] : [['', moments()]];
  for (const [title, list] of groups) {
  if (title) box.append(el('div', 'gr', `${title} · ${list.length}`));
  if (title && !list.length) box.append(el('div', 'none', list === marks ? 'Press M to mark this moment, or right-click a spot on the map.' : auto.who === 'follow' && !follow ? 'Follow a player to see theirs: click one on the map or in Players.' : found().length ? 'All of them are filtered out.' : auto.who === 'follow' ? 'Nothing stood out for this player.' : 'Nothing stood out in this match.'));
  for (const m of list) {
    const n = el('div', 'm'), at = el('button', 'at', mmss(m.t)); at.title = 'Go there'; at.onclick = () => goMoment(m);
    n.append(at);
    if (m.color) {
      const dot = el('button', 'dot'); dot.style.backgroundColor = m.color; dot.title = 'Change colour'; dot.setAttribute('aria-label', 'Change colour');
      dot.onclick = () => { m.color = colors[(colors.indexOf(m.color) + 1) % colors.length]; dot.style.backgroundColor = m.color; save(); wake(); };
      const i = el('input'); i.value = m.text; i.maxLength = 80; i.spellcheck = false; i.setAttribute('aria-label', 'Marker name');
      i.onchange = () => { m.text = i.value.trim() || 'Marker'; i.value = m.text; save(); wake(); };
      i.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') i.blur(); };
      const x = el('button', 'x', '✕'); x.title = 'Delete'; x.setAttribute('aria-label', 'Delete marker'); x.onclick = () => { marks.splice(marks.indexOf(m), 1); save(); buildMarks(); wake(); };
      n.append(dot, i, x);
    } else { const dot = el('span', 'dot'); dot.style.backgroundColor = colorOf(m); const ev = el('span', 'ev'), w = whose(m); if (w) ev.append(el('em', '', w), ' '); ev.append(m.text); ev.title = label(m); n.append(dot, ev); }
    markRows.push({ t: m.t, n }); box.append(n);
  }
  }
  box.scrollTop = top;
  if (!markRows.length && !auto.on) box.append(el('div', 'none', 'No markers yet. Press M to mark this moment, or right-click a spot on the map.'));
}
function step(dir) {
  const list = moments().map((m) => ({ m, at: m.color ? m.t : Math.max(0, m.t - 3000) })).sort((a, b) => a.at - b.at);
  const x = dir > 0 ? list.find((a) => a.at > t + 50) : list.filter((a) => a.at < t - (playing ? 1200 : 50)).pop();
  if (x) goMoment(x.m);
}
function tab(name) { for (const b of document.querySelectorAll('.tabs button')) { b.setAttribute('aria-selected', String(b.dataset.tab === name)); $(b.dataset.tab).hidden = b.dataset.tab !== name; } $('auto').hidden = name !== 'marks'; }
for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => tab(b.dataset.tab);

// ---- timeline ----
const PAD = 8;
const atX = (x) => clamp((x - PAD) / (line.clientWidth - PAD * 2), 0, 1) * R.duration;
function drawLine() {
  const W = line.clientWidth, H = line.clientHeight, dpr = devicePixelRatio || 1, w = Math.round(W * dpr), h = Math.round(H * dpr);
  if (line.width !== w || line.height !== h) { line.width = w; line.height = h; }
  lg.setTransform(dpr, 0, 0, dpr, 0, 0); lg.clearRect(0, 0, W, H);
  const X = (v) => PAD + (v / Math.max(1, R.duration)) * (W - PAD * 2), y = 24;
  lg.fillStyle = 'rgba(255,255,255,.13)'; lg.fillRect(PAD, y, W - PAD * 2, 8);
  // when the player you follow was on screen
  if (follow) { lg.fillStyle = 'rgba(126,229,89,.45)'; const s = follow.track.seen; for (let i = 0; i < s.length; i += 2) lg.fillRect(X(s[i]), y, Math.max(1.5, X(Math.min(s[i + 1], R.duration)) - X(s[i])), 8); }
  // (the automatic ones have their own row, under the line: your pins stay on top)
  for (const m of theirs()) { lg.fillStyle = colorOf(m); if (auto.on) lg.fillRect(X(m.t) - 1.5, y + 10, 3, 6); else lg.fillRect(X(m.t) - 1, y - 6, 2, 18); }
  for (const m of marks) { const x = X(m.t); lg.fillStyle = m.color; lg.beginPath(); lg.moveTo(x, y - 2); lg.lineTo(x - 5, y - 10); lg.arc(x, y - 14, 5.4, Math.PI * 0.85, Math.PI * 0.15); lg.lineTo(x, y - 2); lg.fill(); }
  lg.fillStyle = '#fff'; lg.fillRect(X(t) - 1.5, y - 8, 3, 24); lg.beginPath(); lg.arc(X(t), y + 4, 6, 0, Math.PI * 2); lg.fill();
  line.setAttribute('aria-valuemin', '0'); line.setAttribute('aria-valuemax', String(Math.round(R.duration / 1000))); line.setAttribute('aria-valuenow', String(Math.round(t / 1000))); line.setAttribute('aria-valuetext', mmss(t));
}
let scrub = false;
const near = (x, y) => (auto.on && y > 33 ? theirs() : auto.on && y < 21 ? marks : moments()).map((m) => ({ m, d: Math.abs(PAD + (m.t / Math.max(1, R.duration)) * (line.clientWidth - PAD * 2) - x) })).filter((a) => a.d < 6).sort((a, b) => a.d - b.d).map((a) => a.m)[0];
line.addEventListener('pointerdown', (e) => {
  if (!R || e.button !== 0) return;
  const m = (e.offsetY < 21 || auto.on && e.offsetY > 33) && near(e.offsetX, e.offsetY);
  if (m) { goMoment(m); return; }
  scrub = playing ? 'play' : 'stay'; if (playing) setPlaying(false); line.setPointerCapture(e.pointerId); seek(atX(e.offsetX));
});
line.addEventListener('pointermove', (e) => {
  if (!R) return;
  if (scrub) seek(atX(e.offsetX));
  const m = near(e.offsetX, e.offsetY), tip = $('tip'), r = line.getBoundingClientRect();
  tip.hidden = false; put(tip, mmss(m ? m.t : atX(e.offsetX)) + (m ? ' · ' + label(m) : ''));
  tip.style.left = clamp(e.clientX, 60, innerWidth - 60) + 'px'; tip.style.top = r.top - 4 + 'px';
});
const lift = () => { if (scrub === 'play' && t < R.duration) setPlaying(true); scrub = false; };
line.addEventListener('pointerup', lift); line.addEventListener('pointercancel', lift);
line.addEventListener('pointerleave', () => { $('tip').hidden = true; });

// ---- buttons and keys ----
const me = () => { if (R.me) { cam.zTo = Math.max(cam.zTo, 0.5); setFollow(R.me); } };
const whole = () => { setFollow(null); cam.x = cam.y = ReplayDraw.MAP / 2; zoomTo(minZ(), null, null); };
const ACT = { play: () => setPlaying(!playing), back: () => seek(t - 5000), fwd: () => seek(t + 5000), prev: () => step(-1), next: () => step(1), mark: () => addMark(null),
  zIn: () => zoomTo(cam.zTo * 1.35, null, null), zOut: () => zoomTo(cam.zTo / 1.35, null, null), zMap: whole, zMe: me };
for (const id in ACT) $(id).onclick = () => { if (R) ACT[id](); };
$('speed').onchange = (e) => { speed = Number(e.target.value); e.target.blur(); };
for (const id of ['oTrail', 'oScreen', 'oNames']) $(id).onchange = wake;
const KEYS = { ' ': 'play', k: 'play', arrowleft: 'back', arrowright: 'fwd', '[': 'prev', ']': 'next', m: 'mark', '+': 'zIn', '=': 'zIn', '-': 'zOut', _: 'zOut', 0: 'zMap', f: 'zMe' };
document.addEventListener('keydown', (e) => {
  if (!R || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  if (e.key === ' ' && /^(BUTTON|INPUT)$/.test(e.target.tagName) && e.target.id !== 'play' && e.target.matches(':focus-visible')) return;   // the focused control's own key
  const a = KEYS[e.key.toLowerCase()];
  if (e.key === ',' || e.key === '.') { setPlaying(false); seek(t + (e.key === '.' ? 1 : -1) * 1000 / 30); e.preventDefault(); return; }
  if (!a) return;
  e.preventDefault(); if (e.repeat && (a === 'play' || a === 'mark')) return;
  ACT[a]();
});
document.addEventListener('keyup', (e) => { if (e.key === ' ' && e.target.tagName === 'BUTTON' && !e.target.matches(':focus-visible')) e.preventDefault(); });
new ResizeObserver(() => { if (R) { cam.zTo = Math.max(cam.zTo, minZ()); wake(); } }).observe(map);

// ---- open ----
let sets = null, opening = 0;
async function open() {
  const n = ++opening, load = $('load');
  load.hidden = false; put(load, 'Loading the replay…'); playing = false; R = null; clearTimeout(loop); loop = 0;
  try {
    const [r, s] = await Promise.all([rp.load(), sets || rp.textures().catch(() => null)]);
    if (n !== opening) return;
    sets = s || {};
    if (!r || r.error) { put(load, (r && r.error) || 'This replay can\'t be opened.'); return; }
    const x = ReplayEngine.build(ReplayEngine.parse(r.data));
    if (!x.me || !x.players.length) { put(load, 'This replay has nothing in it. The match ended before anything was recorded.'); return; }
    auto = readAuto(r.auto); all = null;
    info = r.replay; marks = r.replay.marks.map((m) => ({ ...m })); colors = r.colors;
    if (r.theme && r.theme.on && /^#[0-9a-f]{6}$/i.test(r.theme.accent || '')) document.documentElement.style.setProperty('--accent', r.theme.accent);
    R = x; D = ReplayDraw(map, R, sets, wake);
    put($('title'), info.title + (x.damaged ? ' (part of it is damaged)' : ''));
    t = 0; cam.z = cam.zTo = 1; cam.snap = true;
    buildPlayers(); buildMarks(); tab('players'); setFollow(R.me);
    load.hidden = true; setPlaying(true);
  } catch (e) { put(load, 'This replay can\'t be opened: ' + e.message); }
}
rp.onOpen(open);
if (document.fonts) document.fonts.addEventListener('loadingdone', () => wake());
open();
