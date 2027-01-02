'use strict';
// The highlight reel's window: the song, the timeline and the preview. What a
// reel is and what it shows when is in plan.js, how it looks in fx.js, how it
// sounds in sound.js; the file is made from the same three (export.js).
/* global ReelBeat, ReelPlan, ReelSound, ReelFx, ReelTell, ReelPro, ReelIdeas, ReelThumb, ReelSmooth, app */
const P = ReelPlan, $ = (id) => document.getElementById(id), el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const btn = (text, fn, cls, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) b.title = title; b.onclick = fn; return b; };
let clips = [], song = null, buffer = null, reel = null, L = null, T = 0, sel = -1, tab = 'song', past = [], future = [], playing = false, fx = null, ready = false;
let ctx = null, node = null, sound = null, soundKey = '', startedAt = 0, startedT = 0, loop = 0, picking = false, turn = 0, saving = false, noHint = '', aims = {}, hearing = false, aimed = 0, heard = null, named = false;
const mm = (ms) => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 60)}:${(Math.floor(s * 10 % 600) / 10).toFixed(1).padStart(4, '0')}`; }, clipOf = (id) => clips.find((c) => c.id === id);
const beat = () => (song ? (song.lyrics ? { ...song.beat, lyrics: song.lyrics } : song.beat) : P.NO_SONG), seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
function say(text, bad, ms) { $('msg').textContent = text || ''; $('msg').classList.toggle('bad', !!bad); clearTimeout(say.t); if (text) say.t = setTimeout(() => { $('msg').textContent = ''; }, ms || (bad ? 9000 : 5000)); }
const songSay = (text, bad) => { $('songMsg').textContent = text || ''; $('songMsg').classList.toggle('bad', !!bad); };

// ---- changes, undo and remembering ----
const copy = () => JSON.stringify({ reel, song: song && song.file, lyrics: song && song.lyrics }), songs = new Map(), buffers = new Map();       // songs used while the window is open: for undo
function mark(was) { if (was === copy()) return; past.push(was); if (past.length > 100) past.shift(); future = []; remember(); }
function change(fn) { const was = copy(), t = T, n = past.length; fn(); mark(was); if (past[past.length - 1] === was && past.length >= n) times.set(was, t); if (times.size > 100) times.delete(times.keys().next().value); refresh(); }
const times = new Map();       // where the reel stood before each change
function step(from, to) {
  if (!from.length) return; stop(); const now = copy(), old = from.pop(), x = JSON.parse(old), shape = reel.shape; to.push(now); times.set(now, T); if (times.has(old)) T = times.get(old); reel = x.reel; song = x.song ? { ...songs.get(x.song), lyrics: x.lyrics, timed: 2 } : null; buffer = x.song ? buffers.get(x.song) || null : null;
  sel = Math.min(sel, reel.shots.length - 1); if (song && !buffer) loadBuffer(song); remember(); refresh(); if (reel.shape !== shape) { fit(); still(); }
}
let remT = 0; function remember() { clearTimeout(remT); remT = setTimeout(() => app.call('keep', { reel, song }), 250); }
function refresh() { L = P.layout(reel, beat(), aims); T = Math.min(T, Math.max(0, L.total - 1)); SM.changed(); wantSmooth(); if (playing) resound(); else soundSoon(); paint(); if (!playing) still(); }

// ---- the song ----
async function bufferOf(s) {
  const r = await fetch(s.url); if (!r.ok) throw new Error('gone'); const bytes = await r.arrayBuffer();
  const long = await new Promise((res) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(0); setTimeout(() => res(0), 4000); a.src = s.url; });
  if (Number.isFinite(long) && long > 20 * 60) throw Object.assign(new Error('That song is longer than 20 minutes. Use a shorter one.'), { plain: true });
  return ReelSound.decode(bytes);
}
async function loadBuffer(s) { try { const b = await bufferOf(s); buffers.set(s.file, b); if (song === s) { buffer = b; soundKey = ''; if (playing) resound(); } } catch { if (song === s) songSay('The song can\'t be read any more. Add another one.', true); } }
// A song goes into the reel only once it is known to work.
async function use(s) {
  songSay('Finding the beat…');
  try {
    let b; try { b = await bufferOf(s); } catch (e) { throw e.plain ? e : Object.assign(new Error('That song file is broken or not a sound file. Your reel is unchanged.'), { plain: true }); }
    if (b.duration < 3) throw Object.assign(new Error('That song is shorter than 3 seconds. Your reel is unchanged.'), { plain: true });
    const m = await ReelSound.mono(b), a = await ReelBeat.analyse(m.samples, m.rate, () => new Promise((r) => setTimeout(r)));
    const was = copy(), had = !!song; stop(); song = { ...s, beat: a }; buffer = b; songs.set(s.file, song); buffers.set(s.file, b); for (const k of buffers.keys()) if (buffers.size > 3 && k !== s.file) buffers.delete(k);
    reel = reel.shots.length ? P.refit(reel, a, aims) : auto(); T = 0; sel = -1; mark(was); refresh();
    songSay(a.silent ? 'This song is silent. The cuts use an even pace.' : a.sure ? '' : 'This song has no clear beat, so the cuts use an even pace.');
    say(had ? 'The reel was edited again for this song.' : 'The kills are on the beat of this song.');
    if (reel.fx.lyrics && info.lyrics.have && !a.silent) hear();
  } catch (e) { app.call('badSong', s.file); songSay(e.plain ? e.message : 'That song can\'t be used. Your reel is unchanged.', true); }
}
async function addSong() {
  if (picking) return; picking = true; songSay(''); paintSongs(); const r = await app.call('own');
  if (r && r.song) await use(r.song); else songSay(r && r.error ? r.error + ' Your reel is unchanged.' : '', true); picking = false; paintSongs();
}
$('own').onclick = addSong;
function paintSongs() {
  const now = $('songNow'); now.textContent = '';
  if (song) {
    now.append(el('h2', '', song.title), el('p', '', [song.by && 'by ' + song.by, song.from].filter(Boolean).join(' · ')), el('p', '', [song.licence, song.note].filter(Boolean).join(': ')), el('p', '', `${Math.round(song.beat.bpm)} beats a minute${song.beat.sure ? '' : ' (even pace)'} · ${mm(song.beat.durMs).replace(/\.\d$/, '')}`));
    const row = el('div', 'row'); if (song.by) row.append(btn('Copy credit', async () => { const r = await app.call('credit', song); say(r && r.ok ? 'Credit copied. Paste it under your video.' : 'Nothing to copy.', !(r && r.ok)); })); if (song.page) row.append(btn('Song page', () => app.call('page', song.page))); if (row.children.length) now.append(row);
  } else now.append(el('h2', '', 'Add a song'), el('p', '', 'Add a song file from your computer. The kills land on its beat.'));
  $('own').disabled = !!picking;
}

// ---- the automatic edit ----
const moments = () => clips.flatMap((c) => P.momentsOf(c, false));
function auto(n) { let m = moments(); if (!m.length) m = clips.filter((c) => c.type !== 'death').flatMap((c) => P.momentsOf(c, true)); const r = P.make(m, beat(), { seed: n || seed(), want: reel ? reel.want : 30, fx: reel ? reel.fx : {}, power: reel ? reel.power : 1, look: reel && reel.look, shape: reel && reel.shape, lyric: reel && reel.lyric, late: reel && reel.late, back: reel && reel.back, text: reel && reel.text, taste: reel && reel.taste, dose: reel && reel.dose, pace: reel && reel.pace, sfx: reel ? reel.sfx : 1, name: reel ? reel.name : myName(), aims, thumb: reel && reel.thumb, exact: !!(reel && reel.exact), all: !!(reel && reel.all), ...(reel ? { full: reel.full, grade: reel.grade, mix: reel.mix, fade: reel.fade, sign: reel.sign, over: reel.over, fps: reel.fps, sharp: reel.sharp, seeFps: reel.seeFps, seeHigh: reel.seeHigh } : {}) }); if (r.exact || r.all) { const more = P.unused(r, clips, aims); P.fitTo(r, r.full ? P.goalOf(r, beat()) * P.beatMs(beat()) / 1000 : r.exact ? r.want : Math.max(r.want, (P.length(r) + more.length * 4) * P.beatMs(beat()) / 1000), beat(), aims, more); if (r.all) { P.mix(r.shots, r.seed, r.fx.vary, r.taste.trans, r.dose.trans); if (r.fx.match) P.matchCuts(r.shots, aims, P.beatMs(beat()), r.taste.trans); } } return r; }
const myName = () => { const n = {}; for (const c of clips) { const a = aims[c.id]; if (a && a.name && a.name !== 'unknown') n[a.name] = (n[a.name] || 0) + 1; } return (Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [''])[0].slice(0, 24); };
function toggle(c) {
  change(() => {
    if (reel.shots.some((s) => s.clip === c.id)) { reel.all = false; reel.shots = reel.shots.filter((s) => s.clip !== c.id); sel = -1; return; }
    let pos = P.length(reel) % 4; for (const m of P.momentsOf(c, true).sort((a, b) => b.score - a.score).slice(0, 4)) { if (reel.shots.length >= P.MAX_SHOTS) { say(`A reel has at most ${P.MAX_SHOTS} shots.`, true); break; } const s = P.shotOf(m, P.beatMs(beat()), pos, 'mid', aims[c.id], reel.fx.rush); reel.shots.push(s); pos = (pos + P.beatsOf(s)) % 4; }
  });
}

// ---- preview: a few hidden players, one for each shot near the playhead ----
const pool = new Map(), slotClip = ['', ''];
function player(i) {
  let p = pool.get(i); const s = reel.shots[i], c = clipOf(s.clip), pure = reel.fx.clean && c.clean, url = pure ? pure.url : c.url;
  if (p && p.url !== url) { drop(i); p = null; }
  if (!p) { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = url; p = { v, url, bad: false, late: pure ? P.SHOWS_LATE + pure.offMs : 0 }; v.onerror = () => { p.bad = true; say(`"${s.title}" can't be shown. Take it out of the reel.`, true); }; v.onseeked = v.onloadeddata = () => { if (playing) return; still(); let once = true; const again = () => { if (once && pool.get(i) === p && !playing) still(); once = false; }; if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(again); setTimeout(again, 250); };        // (the new picture can come a moment after "seeked")
    pool.set(i, p); const kick = (n) => setTimeout(() => { if (p.v.src && pool.get(i) === p && !p.bad && !v.readyState) { if (v.networkState !== 2) v.load(); if (n) kick(n - 1); } }, 1200); kick(5); }        // (a video asked for while the window is still opening is sometimes left waiting)
  return p;
}
function drop(i) { const p = pool.get(i); if (!p) return; pool.delete(i); p.v.onerror = p.v.onseeked = p.v.onloadeddata = null; p.v.pause(); p.v.removeAttribute('src'); p.v.load(); }
function near(a, b) { const keep = new Set([a, b, a + 1].filter((i) => i >= 0 && i < reel.shots.length)); for (const i of [...pool.keys()]) if (!keep.has(i)) drop(i); }
function aim(i, src, rate) {
  const { v, bad, late } = player(i); if (bad) return null; const want = Math.max(0, src - late) / 1000, off = want - v.currentTime;
  if (rate <= 0 || !playing) { if (!v.paused) v.pause(); if (Math.abs(off) > 0.004 && !v.seeking && v.readyState >= 1) v.currentTime = want; return v; }
  if (Math.abs(off) > 0.25) { if (!v.seeking && v.readyState >= 1) v.currentTime = want + 0.03 * rate; } else v.playbackRate = Math.max(0.0625, Math.min(8, rate * (1 + Math.max(-0.5, Math.min(0.5, off * 5)))));
  if (v.paused) v.play().catch(() => {}); return v;
}
// The small copies of the clips (pre.js, smooth.js): while it plays they are shown, the players above only until they are made
const pureOf = (s) => { const c = clipOf(s.clip), on = !!(reel.fx.clean && c && c.clean); return { on, late: on ? P.SHOWS_LATE + c.clean.offMs : 0 }; };
const SM = new ReelSmooth({ url: (name) => `${info.base}reel/pre/${name}`, pure: pureOf, fx: () => reel.fx, step: () => pace }); let smT = 0, smKey = '', smLeft = 0, smAll = 0, held = false;
function wantSmooth(now) { clearTimeout(smT); if (!SM.supported) return; smT = setTimeout(async () => { if (!L || !L.shots.length) return; const need = SM.need(L, playing ? Math.min(L.total - 1, T + 700) : T), high = reel.seeHigh === 720 ? 720 : 1080, key = high + JSON.stringify([...need].sort()); if (key === smKey && !now) return; smKey = key; const r = await app.call('smooth', { need, high }); if (r && r.have) { SM.set(r.have); smAll = now ? Math.max(smAll, r.left) : r.left; smLeft = r.left; smSay(); if (!playing) still(); } }, now ? 0 : 500); }
function smoothed(x) { SM.add(x.key, x.name); smLeft = x.left; smAll = Math.max(smAll, smLeft + 1); smSay(); if (!playing && x.name) still(); }
function smSay() { const e = $('smooth'); e.hidden = smLeft < 1; e.textContent = `Making the preview smooth: ${Math.max(0, smAll - smLeft)} of ${smAll}`; }
// The picture of shot i from its copy, into texture `slot`. -> how much of the next one is in it, or -1: there is no copy
function copied(slot, i, src, r) {
  const q = r || SM.at(i, src); if (!q) return SM.playing(i) ? 0 : -1; const id = 's' + i + reel.shots[i].clip; if (slotClip[slot] !== id) { const next = !slot && slotClip[1] === id; slotClip[slot] = id; fx.forget(slot, playing && (next ? 'next' : true)); shownAt[slot] = -1; } const f = q.cur, ground = (reel.fx.layer || reel.fx.layerKill) && (playing || 'now');
  fx.at[slot] = f.timestamp / 1000 + q.late; if (shownAt[slot] !== f.timestamp) { fx.put(slot, f, ground); shownAt[slot] = f.timestamp; stats.pics++; } if (slot || !q.next || !(reel.fx.smooth || reel.fx.flow)) return 0;
  const gap = (q.next.timestamp - f.timestamp) / 1000, u = (src - q.late - f.timestamp / 1000) / gap; if (gap > 60 || rateNow > 0.75 || u < 0.04) return 0; if (shownAt[2] !== q.next.timestamp) { fx.put(2, q.next); shownAt[2] = q.next.timestamp; } return Math.min(1, u);
}
const shownAt = [-1, -1, -1], stats = { ticks: 0, late: 0, pics: 0, video: 0 }; let rateNow = 1;
function render() {
  fx.brisk = playing ? pace : 0;
  const k = L && P.look(L, reel, T); if (!k) { fx.gl.clearColor(0, 0, 0, 1); fx.gl.clear(fx.gl.COLOR_BUFFER_BIT); near(-9, -9); return; }
  const rate = (i) => (P.srcAt(L.shots[i], T + 8, reel.fx) - P.srcAt(L.shots[i], T - 8, reel.fx)) / 16;
  if (playing) {
    SM.keep(L, T); rateNow = rate(k.a); if (SM.playing(k.a) && (k.b < 0 || SM.playing(k.b))) { held = true; const m = copied(0, k.a, k.srcA); if (k.b >= 0) copied(1, k.b, k.srcB); fx.draw(k, reel, Math.max(0, m)); return; } stats.video++; shownAt[2] = -1;
  } else {
    // standing still: the small copy at once, the recording itself as soon as it is there
    const at = (i, src) => { const p = player(i), v = p.v; return p.bad || (v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - Math.max(0, src - p.late) / 1000) < 0.02); };
    near(k.a, k.b); aim(k.a, k.srcA, 0); if (k.b >= 0) aim(k.b, k.srcB, 0);
    if (k.b < 0 && !at(k.a, k.srcA)) { const q = SM.still(L, k.a, T, () => { if (!playing) still(); }); if (q) { copied(0, k.a, k.srcA, q); held = false; fx.draw({ ...k, fade: 1 }, reel); return; } if (SM.can(L, k.a, T)) return; }
    if (held && !at(k.a, k.srcA)) return; held = false; SM.drop(); if (refit) { refit = false; quality = 1; fit(); }
  }
  near(k.a, k.b); const a = aim(k.a, k.srcA, playing ? rate(k.a) : 0); const show = (slot, i, v) => { if (slotClip[slot] !== v.src) { slotClip[slot] = v.src; fx.forget(slot, playing); shownAt[slot] = -1; } fx.at[slot] = v.currentTime * 1000 + player(i).late; fx.put(slot, v, (reel.fx.layer || reel.fx.layerKill) && (playing || 'now'));        // (standing still, a jump may have come from another land)
  };
  if (a && a.readyState >= 2) show(0, k.a, a);
  if (k.b >= 0) { const b = aim(k.b, k.srcB, playing ? rate(k.b) : 0); if (b && b.readyState >= 2) show(1, k.b, b); }
  else if (playing && k.a + 1 < L.shots.length) { const x = L.shots[k.a + 1], p = player(k.a + 1), at = Math.max(0, P.srcAt(x, x.t0 - (L.shots[k.a].over || 0), reel.fx) - p.late) / 1000; if (!p.v.seeking && p.v.readyState >= 1 && Math.abs(p.v.currentTime - at) > 0.02) p.v.currentTime = at; }        // the next one waits at its start
  fx.draw(playing ? k : { ...k, fade: 1 }, reel);          // (standing still at the start is not a black picture)
}
function still() { if (ready && !playing) { render(); head(); } }
// FPS Unlock (free) gives the page's frames in bursts: 2 ms apart, then 18 ms nothing. The preview keeps its own steady clock then; else the screen's frames are followed.
const pulse = new MessageChannel(); let beatOf = 0, free = false; pulse.port1.onmessage = (e) => { if (e.data === beatOf) tick(); };
function noTick() { beatOf++; clearTimeout(loopT); cancelAnimationFrame(loop); }
function nextTick() { noTick(); if (!playing) return; if (!free) { loop = requestAnimationFrame(tick); return; } const n = beatOf, wait = due - performance.now(), go = () => pulse.port2.postMessage(n); if (wait > 3) loopT = setTimeout(go, wait - 2); else go(); }
let loopT = 0;
function tick() {
  if (!playing) return; const now = performance.now(); if (now < due - (free ? 0.3 : 1.5)) return nextTick(); const gap = now - lastTick; due = now - due > pace ? now + pace : due + pace; lastTick = now;
  // The sound's clock moves in steps, the computer's doesn't: that one is followed, and drawn towards the sound
  const heard = startedT + (ctx.currentTime - (ctx.outputLatency || 0) - startedAt) * 1000; { T += Math.min(gap, 250); const off = heard - T; if (Math.abs(off) > 90) T = heard; else T += off * 0.06; }
  if (smLeft > 0 && now - asked > 1500) { asked = now; wantSmooth(true); }        // (the copies ahead of the playhead first)
  if (T >= L.total) { stop(); T = 0; still(); return; } T = Math.max(0, T);
  if (smLeft > 0 && !play.gave && !copiesFor(T, 200)) { stop(); play(true); return; }        // (the next part has no copy yet: a short wait instead of stuttering)
  stats.ticks++; if (gap > pace * 1.6) stats.late++; slowed = slowed * 0.97 + (gap > pace * 1.6 && !document.hidden ? 0.03 : 0); if (slowed > 0.4 && pace < 10) { eased = now; rests = now - back < 15000 ? Math.min(30000, rests * 2) : 3000; pace *= 2; slowed = 0; } else if (eased && slowed < 0.02 && now - eased > rests) { eased = 0; back = now; setPace(); } else if (slowed > 0.3 && pace >= 10 && quality > 0.5) { quality -= 0.25; slowed = 0; fit(); }       // (too much for this computer: half the pictures first, and all of them again after some calm seconds, then smaller ones)
  try { render(); head(); } finally { nextTick(); }
}
const QUALITY = [['seeFps', 'full', String], ['seeHigh', '1080', Number], ['fps', '120', (v) => (v === '60' ? 60 : v)], ['sharp', 'normal', String]];
let eased = 0, back = -1e9, rests = 3000, screenHz = 60; function setPace() { const way = reel && reel.seeFps, full = paceOf(screenHz); pace = way === 'half' ? full * 2 : way === '60' ? (free ? 1000 / 60 : Math.max(full, 1000 / screenHz * Math.max(1, Math.round(screenHz / 60)))) : full; }
let pace = 1000 / 60, due = 0, asked = 0, lastTick = 0, slowed = 0, quality = 1, refit = false; const paceOf = (hz) => { let d = 1; while (hz / d > 170) d++; return 1000 / (hz / d); };
// The reel's sound, made if something changed. What plays goes on until the new one is there. -> is it still wanted
let making = null;       // (asked for twice, made once)
async function soundMade() {
  const mine = ++turn;
  const key = JSON.stringify([song && song.file, L.total, L.from, L.loop, L.drop, !!buffer, reel.sfx, reel.mix, (reel.marks || []).filter((m) => /^(song|muffle|sfx)$/.test(m.kind)), (reel.fx.impact || reel.fx.swings || reel.fx.riser) && [reel.fx, reel.dose, L.peaks, L.shots.map((x) => [x.t0, x.shot.from, x.shot.to, x.kills, x.big, x.over, !!x.aim])]]);
  if (key !== soundKey) { if (!making || making.key !== key) { if (making) making.old = true; const m = making = { key, old: false }; m.sound = L.total > 0 ? ReelSound.render(buffer, L, reel, () => !m.old) : null; } const m = making; let s; try { s = await m.sound; } finally { if (making === m) making = null; } if (mine !== turn) return false; sound = s; soundKey = key; }
  return mine === turn;
}
async function resound() { if (await soundMade() && playing && play.on) { await ctx.resume(); if (playing && play.on) start(); } }
function start() {
  if (node) { try { node.stop(); } catch { /* not started */ } node = null; }
  startedAt = ctx.currentTime + 0.03; startedT = T; if (sound) { node = ctx.createBufferSource(); node.buffer = sound; node.connect(ctx.destination); node.start(startedAt, Math.min(T, L.total) / 1000); }
}
let soundT = 0; function soundSoon() { clearTimeout(soundT); soundT = setTimeout(() => { if (!playing && L && L.total > 0 && ready) soundMade().catch(() => {}); }, 700); }       // made ahead, so it starts at once
// Are the copies there for what is seen from t on, for so long
function copiesFor(t, ms) { for (let i = P.shotAt(L, t), n = i; i < L.shots.length && L.shots[i].t0 - (L.shots[i].over || 0) <= t + ms; i++) if (!SM.can(L, i, i === n ? t : undefined)) return false; return true; }
async function play(more) {
  if (playing) { if (!play.on && performance.now() - play.at < 8000) return; return stop(); } if (!reel.shots.length) return say('Add a clip first.', true); ctx = ctx || new AudioContext({ sampleRate: ReelSound.RATE }); if (T >= L.total - 50) T = 0;
  playing = true; play.at = performance.now(); $('play').textContent = '…'; $('play').setAttribute('aria-label', 'Getting ready'); play.on = false; app.call('gentle', smLeft < 1).then((r) => { if (r) { screenHz = r.hz || screenHz; free = !!r.free; setPace(); } }); Object.assign(stats, { ticks: 0, late: 0, pics: 0, video: 0 }); slowed = 0; eased = 0; back = -1e9; const mine = {}; play.now = mine;
  // Copies still being made: those at the playhead come first, and it starts when they are there
  if (more !== true) play.gave = false; if (smLeft > 0 && !copiesFor(T, more === true ? 5000 : 3000)) {
    wantSmooth(true); const t0 = performance.now(); say('Getting this part ready…', false, 20000); while (playing && play.now === mine && smLeft > 0 && !copiesFor(T, 5000) && performance.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 40));
    if (playing) say(''); if (play.now !== mine || !playing) return; play.gave = smLeft > 0 && !copiesFor(T, 200);       // (nothing comes, a match is on for example: from the recordings then)
  }
  try { const [fine] = await Promise.all([soundMade(), SM.warm(L, T, 700)]); if (!fine && playing && play.now === mine) await soundMade(); await ctx.resume(); } catch (e) { if (playing && play.now === mine) { stop(); say('The sound couldn\'t be made (' + e.message + ').', true); app.call('took', 'play failed: ' + e.message); } return; } noTick(); if (playing && play.now === mine) { play.on = true; $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', 'Pause'); start(); lastTick = due = performance.now(); nextTick(); }        // (at the screen's pace: FPS Unlock runs this far more often, tick() waits for its turn)
}
function stop() { if (!playing) return; playing = false; turn++; noTick(); app.call('gentle', false); SM.rest(); if (stats.ticks > 200) app.call('took', `preview: ${stats.ticks} pictures, ${stats.late} late, ${stats.video} without a copy, size ${quality}, ${Math.round(1000 / pace)} FPS`); refit = quality < 1; if (node) { try { node.stop(); } catch { /* not started */ } node = null; } for (const p of pool.values()) p.v.pause(); if (ctx) ctx.suspend(); $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play'); still(); }
function go(t) { const on = playing; if (on) stop(); T = Math.max(0, Math.min(t, Math.max(0, L.total - 1))); if (on) play(); else still(); }

// ---- the timeline ----
const X = (t) => (L.total ? t / L.total * 100 : 0);
// Long reels are wider than the window: the timeline can be zoomed (Ctrl + wheel) and follows the playhead
let zoom = 0; const box = () => $('trackBox'), autoZoom = () => Math.max(1, Math.min(40, L.shots.length * 46 / Math.max(300, box().clientWidth))), zoomNow = () => zoom || autoZoom();
function sizeTrack() { $('beats').style.left = '0'; $('beats').style.width = '0';        // (or the old place of the lines keeps the timeline scrolled away)
  $('track').style.width = zoomNow() * 100 + '%'; $('zoomIs').textContent = Math.round(zoomNow() * 10) / 10 + 'x'; }
function zoomTo(z, at) { const b = box(), w = b.clientWidth, x = at === undefined ? w / 2 : at, t = (b.scrollLeft + x) / $('track').clientWidth; zoom = Math.max(1, Math.min(40, z)); sizeTrack(); b.scrollLeft = t * $('track').clientWidth - x; paintTrack(); }
function follow() { const b = box(), w = b.clientWidth, x = T / Math.max(1, L.total) * $('track').clientWidth - b.scrollLeft; if (x < 0 || x > w * 0.92) b.scrollLeft += x - w * 0.12; }
function head() { if (playing) follow(); $('head').style.left = X(T) + '%'; $('time').textContent = `${mm(T)} / ${mm(L.total)}`; }
function canvasOf(id) { const c = $(id), r = c.getBoundingClientRect(), k = devicePixelRatio || 1; c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.max(1, Math.round(r.height * k)); const g = c.getContext('2d'); g.scale(k, k); return { g, w: r.width, h: r.height }; }
function paintBeats() {
  const c = $('beats'), b = box(); c.style.left = b.scrollLeft + 'px'; c.style.width = b.clientWidth + 'px'; const { g, w } = canvasOf('beats'), all = $('track').clientWidth, gap = all / Math.max(1, L.beats); if (!L.beats) return;
  for (let k = Math.max(0, Math.floor(b.scrollLeft / gap)); k <= L.beats; k++) { const x = L.at(k) / L.total * all - b.scrollLeft; if (x > w) break; const strong = P.heavy(beat(), reel.start + k); if (gap < 4 && !strong) continue; g.fillStyle = strong ? 'rgba(240,201,75,.9)' : 'rgba(255,255,255,.28)'; g.fillRect(x - 0.5, strong ? 0 : 4, 1.5, strong ? 11 : 7); }
}
function paintTrack() {
  sizeTrack(); paintBeats();
  const box = $('shots'); box.textContent = '';
  L.shots.forEach((x, i) => {
    const c = clipOf(x.shot.clip), d = el('div', 'shot' + (i === sel ? ' on' : '')); d.style.left = X(x.t0) + '%'; d.style.width = X(x.t1 - x.t0) + '%'; if (c) d.style.backgroundImage = `url("${c.pic}")`; d.title = x.shot.title;
    const a = el('i', 'l'), b = el('i', 'r'); a.onpointerdown = (e) => trimDrag(e, i, 'from'); b.onpointerdown = (e) => trimDrag(e, i, 'to'); d.append(el('span', '', x.shot.role ? (x.shot.role === 'intro' ? 'Intro' : 'Replay') : x.shot.title), a, b); d.onpointerdown = (e) => shotDrag(e, i, d); box.append(d);
    x.kills.forEach((q, k) => { const m = btn('', null, 'kill', 'Drag this kill to another beat'); m.setAttribute('aria-label', `Kill ${k + 1} of ${x.shot.title}`); m.style.left = X(q.t) + '%'; m.onpointerdown = (e) => killDrag(e, i, k); m.onkeydown = (e) => { const s = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (s) { e.preventDefault(); e.stopPropagation(); change(() => P.moveKill(reel.shots[i], k, s)); } }; box.append(m); });
  });
  head();
}
box().onscroll = () => { if (ready && L) paintBeats(); }; box().addEventListener('wheel', (e) => { if (!ready || !L) return; e.preventDefault(); if (e.ctrlKey || e.metaKey) zoomTo(zoomNow() * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX - box().getBoundingClientRect().left); else box().scrollLeft += e.deltaY || e.deltaX; }, { passive: false });
$('zoomIn').onclick = () => zoomTo(zoomNow() * 1.5); $('zoomOut').onclick = () => zoomTo(zoomNow() / 1.5); $('zoomFit').onclick = () => zoomTo(1);
// Follows the pointer until it is let go: move(px since the start), then done()
function drag(e, move, done) { if (e.button) return; e.preventDefault(); e.stopPropagation(); const x0 = e.clientX, m = (q) => move(q.clientX - x0, q.clientX), u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); if (done) done(); }; addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u); }
const beatPx = () => $('track').clientWidth / Math.max(1, L.beats);
function beatDrag(e, i, fn) { stop(); select(i, false); const was = copy(), start = JSON.stringify(reel.shots[i]), px = beatPx(); let last = 0; drag(e, (dx) => { const n = Math.round(dx / px); if (n === last) return; last = n; reel.shots[i] = JSON.parse(start); for (let k = 0; k < Math.abs(n); k++) if (fn(reel.shots[i], Math.sign(n)) === false) break; refresh(); }, () => { mark(was); refresh(); }); }
const killDrag = (e, i, k) => beatDrag(e, i, (s, d) => P.moveKill(s, k, d));
const trimDrag = (e, i, side) => beatDrag(e, i, (s, d) => P.trim(s, side, side === 'from' ? -d : d, P.beatMs(beat())));
function shotDrag(e, i, d) {
  stop(); const r = $('track').getBoundingClientRect(), t = (x) => (x - r.left) / r.width * L.total, down = e.clientX; let to = i, moved = false; d.classList.add('drag');
  drag(e, (dx, x) => { if (!moved && Math.abs(dx) < 5) return; moved = true; d.style.transform = `translateX(${dx}px)`; to = P.shotAt(L, Math.max(0, t(x))); }, () => { d.classList.remove('drag'); d.style.transform = ''; if (moved && to !== i) change(() => { const [s] = reel.shots.splice(i, 1); reel.shots.splice(to, 0, s); sel = to; }); else if (!moved) { select(i); go(t(down)); } });
}
$('track').onpointerdown = (e) => { const r = $('track').getBoundingClientRect(), f = (x) => go((x - r.left) / r.width * L.total); f(e.clientX); drag(e, (_d, x) => f(x)); };
function select(i, show = true) { sel = i; if (show) tab = 'shot'; paint(); }

// ---- the part of the song ----
function paintWave() {
  const { g, w, h } = canvasOf('waveC'), b = beat(), p = song ? b.peaks : [], t = (i) => (i < b.beats.length ? b.beats[i] : b.durMs) / b.durMs * 100; g.fillStyle = 'rgba(243,245,241,.5)'; p.forEach((v, i) => { const y = Math.max(1, v * (h - 8)); g.fillRect(i / p.length * w, (h - y) / 2, Math.max(1, w / p.length - 0.4), y); });
  $('part').hidden = !song; if (!song) return; $('part').style.left = t(reel.start) + '%'; $('part').style.width = t(reel.end) - t(reel.start) + '%';
}
function partDrag(e, which) {
  if (!song) return; stop(); const was = copy(), b = song.beat.beats, a0 = reel.start, z0 = reel.end, w = $('wave').clientWidth, find = (ms) => { let i = 0; while (i < b.length - 1 && b[i + 1] <= ms) i++; return i < b.length - 1 && ms - b[i] > b[i + 1] - ms ? i + 1 : i; };
  drag(e, (dx) => { const d = dx / w * song.beat.durMs, end = (i) => (i < b.length ? b[i] : song.beat.durMs); if (which === 'to') reel.end = Math.max(reel.start + 4, end(z0) + d >= song.beat.durMs - 1 ? b.length : find(end(z0) + d)); else { const s = Math.max(0, find(b[a0] + d)); if (which === 'from') reel.start = Math.min(s, reel.end - 4); else { const n = z0 - a0; reel.start = Math.min(s, b.length - n); reel.end = reel.start + n; } } reel.hand = true; refresh(); }, () => { mark(was); refresh(); if (L.repeats) say(`The song part is shorter than the reel, so it plays ${L.repeats + 1} times.`); });
}
$('pFrom').onpointerdown = (e) => partDrag(e, 'from'); $('pTo').onpointerdown = (e) => partDrag(e, 'to'); $('part').onpointerdown = (e) => partDrag(e, 'both');

// ---- the side panel ----
function paintClips() {
  const box = $('clips'); box.textContent = ''; $('clipNote').textContent = clips.length ? `${reel.shots.length} shot${reel.shots.length === 1 ? '' : 's'} in the reel. Click a clip to add it or take it out.` : 'No clips yet. Switch Killclipper on and play: your kills are saved as clips.';
  for (const c of clips) { const on = reel.shots.some((s) => s.clip === c.id), b = btn('', () => toggle(c), 'clip' + (on ? ' on' : ''), c.title), p = el('span', 'pic'); p.style.backgroundImage = `url("${c.pic}")`; b.setAttribute('aria-pressed', String(on)); b.append(p, el('span', '', c.title), el('small', '', `${mm(c.durMs)} · ${c.kills.length ? c.kills.length + (c.kills.length === 1 ? ' kill' : ' kills') : 'no kill known'}`)); box.append(b); }
}
function paintShot() {
  const box = $('shot'), s = reel.shots[sel]; box.textContent = ''; if (!s) { box.append(el('p', 'note', 'Click a shot on the timeline to change it.')); return; }
  const line = (name, ...more) => { const d = el('div', 'line'); d.append(el('span', '', name), ...more); box.append(d); return d; }, bm = P.beatMs(beat()), nudge = (name, get, less, more) => line(name, btn('−', () => change(less), '', name + ': less'), el('output', '', get), btn('+', () => change(more), '', name + ': more'));
  box.append(el('h2', '', (s.role === 'intro' ? 'Intro: ' : s.role === 'replay' ? 'Replay: ' : '') + s.title), el('p', 'note', `Shot ${sel + 1} of ${reel.shots.length}, ${P.beatsOf(s)} beats long${s.why ? '. Picked for: ' + s.why.toLowerCase() : ''}`));
  if (sel > 0) { const before = reel.shots[sel - 1], o = el('select'); o.id = 'trans'; for (const [k, n] of P.TRANS) { const x = el('option', '', n); x.value = k; o.append(x); } o.value = before.trans; o.disabled = !reel.fx.trans; o.onchange = () => { change(() => { before.trans = o.value; }); go(L.shots[sel].t0 - 400); play(); }; line('Transition into it', o); }
  const n = (v) => `${v} beat${v === 1 ? '' : 's'}`; nudge('Before the kill', n(s.lead), () => P.trim(s, 'from', -1, bm), () => { if (!P.trim(s, 'from', 1, bm)) say('The clip has no more before this.', true); }); nudge('After the kill', n(s.tail), () => P.trim(s, 'to', -1, bm), () => { if (!P.trim(s, 'to', 1, bm)) say('The clip has no more after this.', true); });
  s.kills.forEach((_k, i) => line(s.kills.length > 1 ? `Kill ${i + 1} to another beat` : 'Kill to another beat', btn('◀', () => change(() => P.moveKill(s, i, -1)), '', 'One beat earlier'), btn('▶', () => change(() => P.moveKill(s, i, 1)), '', 'One beat later')));
  { const o = el('select'); o.id = 'big'; for (const [k, n] of [[0, 'Small'], [1, 'Medium'], [2, 'Full']]) { const x = el('option', '', n); x.value = k; o.append(x); } o.value = String(s.big); o.disabled = !reel.fx.scale; o.onchange = () => { change(() => { s.big = Number(o.value); }); go(L.shots[sel].kills[0].t - 700); play(); }; line('Effects on this kill', o); }
  if (!s.role && !s.none) s.kills.forEach((_k, i) => { const inp = el('input'), a = P.killText({ shot: s, big: s.big }, i, reel, true); inp.maxLength = 60; inp.spellcheck = false; inp.value = (s.says && s.says[i]) || ''; inp.placeholder = a ? a.text : 'Nothing'; inp.disabled = !reel.fx.text; inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); }; inp.onchange = () => { stop(); change(() => { const l = s.kills.map((_q, j) => (s.says && s.says[j]) || ''); l[i] = inp.value.trim(); if (l.some(Boolean)) s.says = l; else delete s.says; }); go(L.shots[sel].kills[i].t + 380); }; line(s.kills.length > 1 ? `Text on kill ${i + 1}` : 'Text on this kill', inp).classList.add('own'); });
  const swap = (d) => change(() => { const [x] = reel.shots.splice(sel, 1); sel += d; reel.shots.splice(sel, 0, x); }), a = btn('◀', () => swap(-1), '', 'Earlier in the reel'), b = btn('▶', () => swap(1), '', 'Later in the reel'); a.disabled = sel === 0; b.disabled = sel === reel.shots.length - 1; line('Place in the reel', a, b);
  box.append(btn('Take out of the reel', () => change(() => { reel.all = false; reel.shots.splice(sel, 1); sel = Math.min(sel, reel.shots.length - 1); }), 'wide warn'));
}
// Every switch, in its group. Intro, replay and ending are shots, so they come and go with their switch.
{
  let group = ''; const put = (to, [k, name, , , note]) => { const l = el('label'), i = el('input'), t = el('span', '', name); i.type = 'checkbox'; i.dataset.fx = k; i.onchange = () => { stop(); change(() => { P.setStory(reel, { ...reel.fx, [k]: i.checked, ...(P.isBack(k) ? { backAuto: false, ...(i.checked ? { layer: true } : {}) } : {}) }); sel = Math.min(sel, reel.shots.length - 1); }); }; if (note) t.append(el('small', '', note)); l.append(i, t); to.append(l); };
  for (const f of P.FX) { if (f[2] === 'Lyrics' || f[0] === 'layer') { put($('lyFx'), f); continue; } if (f[0] === 'backAuto') continue; if (f[2] === 'Over') { put($('overFx'), f); continue; } if (f[2] === 'Ink') { put($('inkFx'), f); continue; } if (P.isBack(f[0])) { put($('backFx'), f); continue; } if (f[2] !== group) { group = f[2]; $('fx').append(el('h3', '', group)); } put($('fx'), f); }
  for (const [id, list] of [['look', P.LOOKS], ['shape', P.SHAPES], ['lyric', P.LYRICS]]) { for (const [k, n] of list) { const x = el('option', '', n); x.value = k; $(id).append(x); } $(id).onchange = (e) => { change(() => { reel[id] = e.target.value; }); if (id === 'shape') { fit(); still(); } }; }
  // FPS and quality: what is usual isn't written down
  for (const [id, usual, as] of QUALITY) $(id).onchange = (e) => { const v = e.target.value; change(() => { if (v === usual) delete reel[id]; else reel[id] = as(v); }); if (id === 'seeFps') setPace(); };
  for (const [k, name] of P.STYLES) { const b = btn(name, () => { stop(); change(() => { P.styled(reel, k); sel = Math.min(sel, reel.shots.length - 1); }); say(name + ' is on. Every switch below can still be changed.'); }); b.dataset.style = k; $('styles').append(b); }
  for (const k of ['end', 'intro', 'text', 'count', 'replay']) put($('textFx'), [k, P.FX.find((f) => f[0] === k)[1]]);
  // how the words behind the players look
  for (const [k, n] of P.FILLS) { const x = el('option', '', n); x.value = k; $('fill').append(x); } const setBack = (fn) => { change(() => { fn(); reel.back = P.cleanBack(reel.back); reel.fx.layer = true; }); showText('lyric'); };
  { const b = btn('Automatic', () => setBack(() => { reel.fx.backAuto = true; }), '', 'The look changes with the song: calm parts simple, loud parts big'); b.id = 'backAuto'; $('backs').append(b); }
  for (const [k] of P.BACKS) { const b = btn(k, () => setBack(() => P.backed(reel, k))); b.dataset.back = k; $('backs').append(b); }
  for (const [k] of P.BACKS) { const b = btn(k, () => { const off = P.never(reel.taste && reel.taste.back, k); if (!off && P.BACKS.filter(([n]) => !P.never(reel.taste && reel.taste.back, n)).length < 2) return say('Automatic needs at least one look.'); change(() => { P.leaveOut(reel, 'back', k, !off); }); say(off ? `"${k}" can be used again.` : `Automatic never uses "${k}" now.`); }); b.dataset.use = k; $('uses').append(b); }
  $('fill').onchange = (e) => setBack(() => { reel.fx.backAuto = false; reel.back = { ...reel.back, fill: e.target.value }; });
  for (const [id, k] of [['backSize', 'size'], ['backY', 'y'], ['backAlpha', 'alpha'], ['backShow', 'show']]) { $(id).oninput = (e) => { e.target.nextElementSibling.textContent = backText(k, Number(e.target.value)); }; $(id).onchange = (e) => setBack(() => { if (k === 'y') reel.fx.roam = false; reel.back = { ...reel.back, [k]: Number(e.target.value) }; }); }
  $('name').onchange = (e) => change(() => { named = true; reel.name = e.target.value.trim(); }); $('name').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
}
// ---- what is written, and its colours ----
// Goes to where a text of that kind is seen, so a change shows at once.
function showText(kind) { stop(); const has = (t) => { const k = P.look(L, reel, t); return k && k.fade > 0.9 && k.words.some((w) => w.kind === kind && w.age > 350 && w.left > 100); }; if (has(T)) { still(); return; } for (let t = 0; t < L.total; t += 60) if (has(t)) { go(t); return; } still(); }
const textOf = () => (reel.text = reel.text || P.cleanText(null)), setText = (fn, kind) => { change(() => { fn(textOf()); reel.text = P.cleanText(reel.text); }); showText(kind); };
{
  for (const [k, name, d, kind] of P.TEXTS) { const l = el('label'), i = el('input'), b = btn('↺', (e) => { e.preventDefault(); setText((t) => { delete t.say[k]; }, kind); }, '', 'Back to: ' + d); i.dataset.say = k; i.maxLength = 60; i.spellcheck = false; i.onchange = () => setText((t) => { t.say[k] = i.value.trim(); }, kind); i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; l.append(el('span', '', name), i, b); $('says').append(l); }
  for (const [k, name, , kind] of P.INKS) { const l = el('label'), i = el('input'); i.type = 'color'; i.dataset.ink = k; i.onchange = () => setText((t) => { t.ink[k] = i.value; reel.fx.inkAuto = false; }, kind); l.append(i, el('span', '', name)); $('inks').append(l); }
  for (const [name, bright, , edge] of P.SETS) { const b = btn(name, () => setText(() => { reel.text = P.inkSet(reel.text, name); reel.fx.inkAuto = false; }, 'end')); b.style.color = bright; b.style.background = edge; b.dataset.set = name; $('sets').append(b); }
  for (const [k, n] of P.FONTS) { const x = el('option', '', n); x.value = k; $('font').append(x); } $('font').onchange = (e) => setText((t) => { t.font = e.target.value; }, 'end');
  $('size').oninput = (e) => { $('sizeIs').textContent = Math.round(e.target.value * 100) + '%'; }; $('size').onchange = (e) => setText((t) => { t.size = Number(e.target.value); }, 'end'); $('textBack').onclick = () => setText(() => { reel.text = P.cleanText(null); }, 'end');
}
const backText = (k, v) => (k === 'y' ? (Math.abs(v) < 0.005 ? 'Normal' : Math.round(Math.abs(v) * 100) + '% ' + (v < 0 ? 'higher' : 'lower')) : Math.round(v * 100) + '%');
function paintBack() {
  const b = P.cleanBack(reel.back); $('fill').value = b.fill; for (const [id, k] of [['backSize', 'size'], ['backY', 'y'], ['backAlpha', 'alpha'], ['backShow', 'show']]) { $(id).value = String(b[k]); $(id).nextElementSibling.textContent = backText(k, b[k]); }
  document.querySelectorAll('[data-use]').forEach((x) => x.setAttribute('aria-pressed', String(!P.never(reel.taste && reel.taste.back, x.dataset.use)))); $('backUse').hidden = !(reel.fx.backAuto && reel.fx.layer);
  $('backAuto').classList.toggle('on', reel.fx.backAuto && reel.fx.layer);
  document.querySelectorAll('[data-back]').forEach((x) => { const want = P.backed({ fx: { ...reel.fx }, back: b }, x.dataset.back); x.classList.toggle('on', P.FX.every(([k]) => want.fx[k] === reel.fx[k]) && JSON.stringify(want.back) === JSON.stringify(b)); });
}
function paintText() {
  const t = textOf(), now = JSON.stringify(t.ink); document.querySelectorAll('[data-say]').forEach((i) => { const k = i.dataset.say; if (document.activeElement !== i) i.value = P.sayOf(reel, k); i.nextSibling.disabled = !(k in t.say); }); document.querySelectorAll('[data-ink]').forEach((i) => { i.value = t.ink[i.dataset.ink] || P.INKS.find((x) => x[0] === i.dataset.ink)[2]; });
  document.querySelectorAll('[data-set]').forEach((b) => b.classList.toggle('on', JSON.stringify(P.inkSet(t, b.dataset.set).ink) === now)); $('font').value = t.font; $('size').value = String(t.size); $('sizeIs').textContent = Math.round(t.size * 100) + '%';
}
// ---- lyrics: written from the song on this computer ----
const lySay = (p) => { heard = p; const n = Math.round((p.p || 0) * 100); $('lyBar').hidden = false; $('lyBar').firstElementChild.style.width = n + '%'; $('lyNote').textContent = p.step === 'download' ? `Downloading the speech model… ${n}%` : `Listening to the song… ${n}%`; };
async function hear() {
  if (hearing) { app.call('hearStop'); return; } if (!song || !buffer) return; const s = song; hearing = true; lySay({ step: info.lyrics.have ? 'listen' : 'download', p: 0 }); paintLyrics();
  let r = null; try { r = await app.call('hear', { samples: await ReelSound.voice(buffer) }); } catch { /* below */ } hearing = false; if (r && (r.lines || r.cancelled)) info.lyrics.have = info.lyrics.have || !!r.lines;
  if (r && r.lines && song && song.file === s.file) { change(() => { song = { ...song, lyrics: r.lines, timed: 2 }; reel.fx.lyrics = true; P.sing(reel, beat()); }); songs.set(s.file, song); say(r.lines.length ? 'The lyrics are in. Click a line to fix a word.' : 'No singing was found in this song.'); } else if (r && r.lines) { const o = songs.get(s.file); if (o) songs.set(s.file, { ...o, lyrics: r.lines, timed: 2 }); } else if (!r || !r.cancelled) say((r && r.error) || 'The lyrics couldn\'t be written.', true);
  paintLyrics();
}
$('lyMake').onclick = hear;
const lateText = (n) => (n ? `${Math.abs(n / 1000).toFixed(2)} s ${n < 0 ? 'earlier' : 'later'}` : 'As sung');
$('late').oninput = (e) => { $('lateIs').textContent = lateText(Number(e.target.value)); }; $('late').onchange = (e) => change(() => { reel.late = Number(e.target.value); }); $('late').ondblclick = () => change(() => { reel.late = 0; });
function paintLyrics() {
  const l = (song && song.lyrics) || null, b = $('lyMake'); $('lyBar').hidden = !hearing; b.disabled = !hearing && (!song || !buffer); b.classList.toggle('save', !l && !hearing); b.textContent = hearing ? 'Stop' : l ? 'Write them again' : info.lyrics.have ? 'Write the lyrics' : `Download (${info.lyrics.mb} MB) and write the lyrics`;
  if (hearing && heard) lySay(heard); else $('lyNote').textContent = !song ? 'Add a song first. Its lyrics are then written by themselves.' : l ? (l.length ? 'Some words may be misheard. Click a line to fix it, empty it to take it out.' : 'No singing was found in this song.') : info.lyrics.have ? 'The words are written from the song, in time with it.' : 'The words are written from the song on this computer. The song isn\'t sent anywhere. The speech model is downloaded once.';
  const box = $('lines'); if (box.contains(document.activeElement)) return; box.textContent = ''; if (!l || hearing) return; const from = L.from, to = L.from + Math.min(L.loop, L.total);
  l.forEach((x, i) => { const d = el('div', 'lyl'), inp = el('input'), here = x.to > from && x.t < to; inp.value = x.text; inp.setAttribute('aria-label', 'Lyrics at ' + mm(x.t)); inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); }; inp.onchange = () => { inp.blur(); change(() => { const y = P.reword(x, inp.value), n = song.lyrics.slice(); if (y.text) n[i] = y; else n.splice(i, 1); song = { ...song, lyrics: n }; }); songs.set(song.file, song); }; const g = btn(mm(x.t), () => { go(x.t - L.from + 10); if (!playing) play(); }, '', here ? 'Play from here' : 'Not in the part of the song that is used'); g.disabled = !here; d.append(g, inp); box.append(d); });
}
// ---- what you like, and telling it what to improve ----
function judge(d) {
  if (!reel.shots.length) return; let l = []; const was = copy(); l = P.judge(L, reel, T, d); mark(was); refresh(); const b = $(d > 0 ? 'like' : 'dislike'); b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 700);
  say(l.length ? `${d > 0 ? 'More of' : 'Less of'} ${l.join(', ').replace(/, ([^,]*)$/, ' and $1')} from now on.` : 'Nothing to judge here. Try it on a kill or a transition.');
}
$('like').onclick = () => judge(1); $('dislike').onclick = () => judge(-1);
$('forget').onclick = () => { change(() => { reel.taste = P.cleanTaste(null); }); say('Forgotten. Undo brings it back.'); };
let lastSaid = '';
$('tell').onsubmit = (e) => {
  e.preventDefault(); const inp = $('tellText'); let text = inp.value.trim(); const t = text.toLowerCase().replace(/[^a-z ]/g, '').trim();
  if (/^(undo|undo that|go back|put it back|not that|no not that|revert)$/.test(t)) { inp.value = ''; if (!past.length) return say('There is nothing to undo.'); step(past, future); return say('Undone.'); }
  if (/^(redo|redo that)$/.test(t)) { inp.value = ''; step(future, past); return; }
  if (/^(ideas?|suggest(ions?)?|what (can|should|could) (i|you|we) (improve|change|do)( on this)?|improve it|make it better|help)$/.test(t)) { inp.value = ''; return ideas(true); }
  if (/^((even|a bit|a little|some|do) )*(more|again|same again|do it again|more of that)$/.test(t) && lastSaid) text = lastSaid; if (!text) { inp.focus(); return; } if (thinking) return; stop();
  // Rules do what they know at once. The pieces they don't, the AI turns into things they know.
  { const x = tellOnce(text), parts = [...x.missed, ...x.unsure.map((y) => y[0])]; if (parts.length) return void think(text, parts); } carry([text], text, {});
};
const tellCtx = (r, x) => ({ layout: () => P.layout(r, beat(), aims), T, song: beat(), clips, aims, thumb: tab === 'thumb', mess, ...x });
function tellOnce(text) { const r = JSON.parse(JSON.stringify(reel)); return ReelTell.tell(P, r, text, tellCtx(r)); }
// Carries out one or more sentences as one step, and says what was done
function carry(list, text, { solved = [], cannot = [] }) {
  const shape = reel.shape, r = { did: [], same: [], missed: [], cant: cannot.map((x) => `I can't do this: ${x}.`), redo: '' }, rank = ['', 'mix', 'cut', 'new'];
  change(() => { for (const one of list) { const x = ReelTell.tell(P, reel, one, tellCtx(reel, { whole: one !== text })); if (one === text) { x.missed = x.missed.filter((y) => !solved.includes(y)); for (const [p, t] of x.unsure) if (solved.includes(p)) x.cant.splice(x.cant.indexOf(t), 1); } for (const k of ['did', 'same', 'missed', 'cant']) r[k].push(...x[k]); r.thumb = r.thumb || x.thumb; if (rank.indexOf(x.redo) > rank.indexOf(r.redo)) r.redo = x.redo; }
    if (r.thumb) tab = 'thumb'; if (r.did.length) lastSaid = text; if (r.redo === 'new') reel = auto(); else if (r.redo === 'cut') { const h = reel.hand && [reel.start, reel.end]; reel = P.refit(reel, beat(), aims); if (h) { [reel.start, reel.end] = h; reel.hand = true; } } else if (r.redo === 'mix') { reel.seed = seed(); P.mix(reel.shots, reel.seed, reel.fx.vary, reel.taste.trans, reel.dose.trans); if (reel.fx.match) P.matchCuts(reel.shots, aims, P.beatMs(beat()), reel.taste.trans); } sel = Math.min(sel, reel.shots.length - 1); if (r.redo === 'new') T = 0; });
  const did = [...new Set(r.did)], same = [...new Set(r.same)], all = [did.length ? `Done: ${did.join(', ')}.` : '', same.length ? `Already so: ${same.join(', ')}.` : ''].filter(Boolean).join(' '); if (reel.shape !== shape) { fit(); still(); } $('tellText').value = r.missed.join(', '); say(all, false, 9000);
  tips(r.missed, all); if (r.cant.length) { const b = $('tips'); b.prepend(...r.cant.map((x) => el('span', '', x))); b.hidden = false; } if (r.missed.length) { app.call('took', 'not understood: ' + r.missed.join(' | ')); }       // (only in the log on this computer)
}
// ---- the AI ----
let thinking = false; const plainText = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), learnt = () => { try { return JSON.parse(localStorage.getItem('reelLearnt')) || {}; } catch { return {}; } };
const learn = (piece, command) => { try { const l = learnt(); delete l[plainText(piece)]; l[plainText(piece)] = command; localStorage.setItem('reelLearnt', JSON.stringify(Object.fromEntries(Object.entries(l).slice(-200)))); } catch { /* until the window closes */ } };
async function think(text, parts) {
  thinking = true; $('tellGo').disabled = true; say('Thinking…', false, 30000); const at = copy(), known = learnt(), old = parts.filter((p) => known[plainText(p)]), ks = ReelIdeas.killsOf(L), x = L.shots[P.shotAt(L, T)], rest = parts.filter((p) => !old.includes(p));
  const r = rest.length ? await app.call('aiAsk', { parts: rest, ctx: { kills: ks.map((q) => q.x.shot.names[q.k] || ''), now: ks.findIndex((q) => q.x === x) + 1, thumb: tab === 'thumb' } }) : { found: [] }; thinking = false; $('tellGo').disabled = false; if (r && r.cancelled) return say(''); if (copy() !== at) return say('The reel changed while I was thinking. Press "Do it" again.');
  if (!r || !r.found) return carry([text], text, {}); const of = (a) => r.found.filter((f) => f.act === a), cannot = of('cannot').map((f) => f.piece), asks = of('ask');
  carry([...sorted([...old.map((p) => known[plainText(p)]), ...of('do').map((f) => f.commands[0])]), text], text, { solved: parts.filter((p) => !r.found.some((f) => f.piece === p && f.act === 'lost')), cannot }); if (!asks.length) return; const b = $('tips'); b.hidden = false; b.classList.add('list');
  for (const f of asks) { const d = el('div', 'asks'); d.append(el('span', '', `"${f.piece}": what do you mean?`)); for (const c of f.commands) d.append(btn(c[0].toUpperCase() + c.slice(1), () => { learn(f.piece, c); d.remove(); const left = [...b.querySelectorAll('.asks')]; carry([c], c, {}); if (left.length) { b.append(...left); b.classList.add('list'); b.hidden = false; } }, 'save')); d.append(btn('None of these', () => { d.remove(); if (!b.children.length) b.hidden = true; }, '')); b.append(d); }
}
// Kills keep their number until every line that names one is done: taking out and moving comes last, the highest first
const sorted = (l) => { const late = (c) => (/^(include|dont take)/.test(c) ? 1 : /^remove/.test(c) ? 2 - (/last/.test(c) ? 99 : Number((/\d+/.exec(c) || [0])[0])) / 1000 : /^(only (the best|fights)|swap|shuffle|reverse|other clips|\w+ clips (first|last))/.test(c) ? 3 : /^(shorter|longer)/.test(c) ? 4 : 0); return [...new Set(l)].map((c, i) => [late(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]); };
// What wasn't understood, with things to click instead
function tips(missed, done) {
  const box = $('tips'); box.classList.remove('list'); box.textContent = ''; box.hidden = !missed.length; if (!missed.length) return; const t = missed.join(' ');
  const x = L.shots[P.shotAt(L, T)], ks = ReelIdeas.killsOf(L), q = ks.find((y) => y.x === x), n = q ? 'kill ' + q.n : 'the last kill', cut = L.shots.find((y) => y.shot.trans !== 'cut'), tr = cut && P.TRANS.find((y) => y[0] === cut.shot.trans)[1].toLowerCase(), look = L.lyrics.length && L.lyrics.find((y) => y.look);
  const list = /l[iy]r|word|text|letter|wall|sing/i.test(t) ? ['automatic lyrics', look ? `no ${look.look.toLowerCase()} lyrics` : 'no walls', 'bigger lyrics', 'lyrics at the bottom', 'blue lyrics'] : /sound|loud|music|hit/i.test(t) ? ['louder sounds', 'quieter sounds', 'no sounds'] : /col/i.test(t) ? ['change colours automatically', 'no pink text', 'black and white'] : [`make ${n} slower`, `more zoom on ${n}`, `say EZ on ${n}`, ...(tr ? [`no ${tr} transition`] : []), 'other kills', 'faster'];
  box.append(el('span', '', `${done ? 'I left out' : 'I don\'t know'} "${missed.join('", "')}". Try one of these:`)); for (const x of list) box.append(btn(x, () => { $('tellText').value = x; $('tell').requestSubmit(); }));
}
// What would make this reel better, each with a button that does it
const waved = new Set(); const found = () => ReelIdeas.ideas(P, { reel, L, song, aims, clips }).filter((x) => !waved.has(x.id));
function ideas(open) {
  const box = $('tips'), l = found(); $('ideas').textContent = l.length ? `💡 Ideas (${l.length})` : '💡 Ideas'; if (!open) return; box.textContent = ''; box.hidden = false; box.classList.add('list');
  if (!l.length) { box.append(el('span', '', 'I have nothing to complain about in this one. Type what you want, or press 👍 and 👎 while you watch.')); return; }
  for (const x of l) {
    const d = el('div', 'idea'); d.append(el('span', '', x.text)); if (x.at >= 0) d.append(btn('Show', () => { go(Math.max(0, x.at - 300)); if (!playing) play(); }, '', 'Play from there'));
    if (x.run) d.append(btn(x.button, () => { stop(); change(() => { const r = x.run(reel) || ''; if (r === 'cut') { const h = reel.hand && [reel.start, reel.end]; reel = P.refit(reel, beat(), aims); if (h) { [reel.start, reel.end] = h; reel.hand = true; } } sel = -1; }); say(`Done: ${x.button.toLowerCase()}. Undo brings it back.`); ideas(true); }, 'save')); d.append(btn('✕', () => { waved.add(x.id); ideas(true); }, '', 'Not this one')); box.append(d);
  }
}
$('ideas').onclick = () => { if (!$('tips').hidden && $('tips').classList.contains('list')) $('tips').hidden = true; else ideas(true); };
addEventListener('pointerdown', (e) => { if (!$('tell').contains(e.target)) $('tips').hidden = true; }, true);
$('sfx').oninput = (e) => { $('sfxIs').textContent = Math.round(e.target.value * 100) + '%'; }; $('sfx').onchange = (e) => change(() => { reel.sfx = Number(e.target.value); });
$('power').onchange = (e) => change(() => { reel.power = Number(e.target.value); });
function setLength(v) { if (v === 'song' && !song) { paint(); return say('Add a song first (Song tab).', true); } stop(); change(() => { reel.full = v === 'song'; reel.want = reel.full ? Math.max(5, Math.min(P.LONGEST, Math.round(song.beat.durMs / 1000))) : Number(v); reel.exact = true; reel = auto(); sel = -1; T = 0; }); const n = P.comeBack(reel); say(`The reel is ${clock(L.total)} long.${n ? ` Your clips alone are shorter, so ${n} ${n === 1 ? 'kill comes' : 'kills come'} back later in another look.` : ''}`, false, 9000); }
const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
$('want').onchange = $('len').onchange = (e) => setLength(e.target.value);
function paintLength() { const v = reel.full ? 'song' : String(reel.want); for (const id of ['want', 'len']) { const s = $(id); for (const o of s.querySelectorAll('[data-own]')) o.remove(); if (![...s.options].some((o) => o.value === v)) { const o = el('option', '', clock(reel.want * 1000)); o.value = v; o.dataset.own = '1'; s.append(o); } s.value = v; const o = [...s.options].find((x) => x.value === 'song'); o.textContent = song ? `The whole song (${clock(song.beat.durMs)})` : 'The whole song'; } }
// ---- picture, song volume and what was added at a time ----
const pct = (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
{
  const add = (to, name, [a, z, d], step, get, put, text) => { const l = el('label', 'line', name + ' '), i = el('input'), o = el('output'); i.type = 'range'; i.min = a; i.max = z; i.step = step; i.oninput = () => { o.textContent = text(Number(i.value)); }; i.onchange = () => change(() => { put(Number(i.value)); Object.assign(reel, { grade: undefined, mix: undefined, fade: undefined }, P.cleanPro(reel)); for (const k of ['grade', 'mix', 'fade']) if (reel[k] === undefined) delete reel[k]; }); i.ondblclick = () => { i.value = d; i.onchange(); }; l.title = 'Double-click the slider to reset it'; l.append(i, o); i.show = () => { const v = get(); i.value = String(v === undefined ? d : v); o.textContent = text(Number(i.value)); }; i.className = 'pro'; $(to).append(l); };
  const on = (v) => (v ? Math.round(v * 100) + '%' : 'Off'), s = (v) => (v ? (v / 1000).toFixed(1) + ' s' : 'Off');
  for (const [k, name] of [['bright', 'Brightness'], ['contrast', 'Contrast'], ['sat', 'Colour'], ['temp', 'Warmth'], ['tint', 'Tint'], ['sharp', 'Sharper'], ['blur', 'Blur'], ['grain', 'Film grain'], ['vig', 'Dark edges'], ['split', 'Colour split'], ['vhs', 'VHS']]) add('gradeFx', name, P.GRADE[k], 0.02, () => (reel.grade || {})[k], (v) => { reel.grade = { ...(reel.grade || {}), [k]: v }; }, P.GRADE[k][0] < 0 ? (v) => (v ? pct(v) : '0') : on);
  for (const [k, name, step, text] of [['song', 'Song volume', 0.05, (v) => Math.round(v * 100) + '%'], ['bass', 'Bass', 1, (v) => (v > 0 ? '+' : '') + v], ['duck', 'Quieter on kills', 0.1, (v) => Math.round(v * 100) + '%'], ['in', 'Song fades in', 100, s], ['out', 'Song fades out', 100, s]]) add('mixFx', name, k === 'in' || k === 'out' ? [0, 8000, P.MIX[k][2]] : P.MIX[k], step, () => (reel.mix || {})[k], (v) => { reel.mix = { ...(reel.mix || {}), [k]: v }; }, text);
  for (const [k, name] of [['in', 'Picture fades in'], ['out', 'Picture fades out']]) add('gradeFx', name, [0, 6000, 0], 100, () => (reel.fade || {})[k], (v) => { reel.fade = { ...(reel.fade || {}), [k]: v }; }, s);
  $('gradeBack').onclick = () => change(() => { delete reel.grade; delete reel.fade; });
}
const markText = (m) => (m.kind === 'caption' ? `"${m.text}"` : m.kind === 'hide' ? `no ${{ all: 'text', lyric: 'lyrics', kill: 'kill text', count: 'counter', title: 'title', end: 'ending text', tag: 'names', sign: 'watermark' }[m.v] || 'text'}` : m.kind === 'look' ? `${((P.LOOKS.find((x) => x[0] === m.v) || [])[1] || 'colours').toLowerCase()} colours` : m.kind === 'zoom' ? `zoom ${Math.round(m.v * 100)}%` : m.kind === 'song' ? (m.v ? `song at ${Math.round(m.v * 100)}%` : 'song silent') : ReelPro.KINDNAME[m.kind] || m.kind);
function paintMarks() {
  const l = reel.marks || [], box = $('marks'); $('marksBox').hidden = !l.length; box.textContent = ''; l.forEach((m, i) => { const d = el('div', 'mark'); d.append(btn(`${mm(m.a)} to ${mm(Math.min(m.b, L.total))}`, () => { go(m.a + Math.min(200, (m.b - m.a) / 2)); }, '', 'Show it'), el('span', '', markText(m)), btn('✕', () => change(() => { const n = (reel.marks || []).slice(); n.splice(i, 1); if (n.length) reel.marks = n; else delete reel.marks; }), '', 'Take it out')); box.append(d); });
  const bar = $('markBar'); bar.textContent = ''; for (const m of l) { const e = el('i'); e.style.left = X(m.a) + '%'; e.style.width = Math.max(0.15, X(Math.min(m.b, L.total) - m.a)) + '%'; e.title = markText(m); bar.append(e); }
}
// ---- everything that can be typed ----
function helpList() {
  const box = $('helpBox'); if (!box.children.length) for (const [name, list] of ReelPro.HELP) { const d = el('div'); d.append(el('h3', '', name)); for (const t of list) d.append(btn(t, () => { $('help').hidden = true; $('tellText').value = t; $('tellText').focus(); })); box.append(d); } $('help').hidden = !$('help').hidden;
}
$('helpBtn').onclick = helpList; $('helpClose').onclick = () => { $('help').hidden = true; }; $('help').onclick = (e) => { if (e.target === $('help')) $('help').hidden = true; }; addEventListener('keydown', (e) => { if (e.key === 'Escape') $('help').hidden = true; });
$('again').onclick = () => { stop(); change(() => { reel = auto(); sel = -1; T = 0; }); say(reel.shots.length ? 'Edited again.' : 'There are no clips to use.', !reel.shots.length); };
$('shuffle').onclick = () => { stop(); change(() => { reel = P.shuffle(reel, beat(), seed(), aims); sel = -1; T = 0; }); play(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.tagName === 'INPUT') e.target.blur(); });
$('undo').onclick = () => step(past, future); $('redo').onclick = () => step(future, past); $('play').onclick = play;
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => { tab = b.dataset.v; paint(); }; });
function paint() {
  document.querySelectorAll('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.v === tab); b.setAttribute('aria-selected', String(b.dataset.v === tab)); }); document.querySelectorAll('section').forEach((s) => s.classList.toggle('on', s.dataset.tab === tab));
  $('undo').disabled = !past.length; $('redo').disabled = !future.length; $('shuffle').disabled = reel.shots.length < 1; $('play').disabled = !reel.shots.length; $('save').disabled = !song || !reel.shots.length; $('save').title = !reel.shots.length ? 'Add a clip first' : !song ? 'Add a song first' : 'Make the video';
  document.querySelectorAll('[data-fx]').forEach((i) => { i.checked = reel.fx[i.dataset.fx]; }); { const p = [...$('power').options].map((o) => Number(o.value)); $('power').value = String(p.sort((a, b) => Math.abs(a - reel.power) - Math.abs(b - reel.power))[0]); } $('sfx').value = String(reel.sfx); $('sfxIs').textContent = Math.round(reel.sfx * 100) + '%'; $('forget').disabled = !Object.values(reel.taste || {}).some((x) => Object.keys(x).length); paintLength(); document.querySelectorAll('input.pro').forEach((i) => i.show()); $('late').value = String(reel.late || 0); $('lateIs').textContent = lateText(reel.late || 0); for (const id of ['look', 'shape', 'lyric']) $(id).value = reel[id]; for (const [id, usual] of QUALITY) $(id).value = String(reel[id] || usual); setPace(); if (document.activeElement !== $('name')) $('name').value = reel.name;
  document.querySelectorAll('[data-style]').forEach((b) => { const s = P.STYLES.find((x) => x[0] === b.dataset.style), f = P.fxOf({ ...s[2], ...P.kept(reel.fx) }); b.classList.toggle('on', P.FX.every(([k]) => reel.fx[k] === f[k]) && reel.look === s[3].look && reel.power === s[3].power); });
  $('ideas').disabled = !reel.shots.length; clearTimeout(ideas.t); if (reel.shots.length) ideas.t = setTimeout(() => ideas(false), 400);
  $('load').hidden = !!reel.shots.length; if (!reel.shots.length) $('load').textContent = clips.length ? 'The reel is empty. Add clips on the right.' : noHint;
  if (tab === 'song') paintSongs(); if (tab === 'lyrics') { paintBack(); paintLyrics(); } if (tab === 'clips') paintClips(); if (tab === 'text') paintText(); if (tab === 'shot') paintShot(); paintThumb(); paintTrack(); paintMarks(); paintWave();
}
function fit() { const r = $('room'), v = $('view'); let c; const used = reel ? reel.shots.map((s) => clipOf(s.clip)).filter(Boolean) : []; c = used.sort((a, b) => b.w * b.h - a.w * a.h)[0] || { w: 16, h: 9 }; if (reel && reel.shape !== 'wide') c = reel.shape === 'tall' ? { w: 9, h: 16 } : { w: 1, h: 1 }; const k = Math.min((r.clientWidth - 24) / c.w, (r.clientHeight - 24) / c.h), w = Math.max(80, Math.round(c.w * k)), h = Math.max(45, Math.round(c.h * k)), q = Math.min(devicePixelRatio || 1, 1920 / w) * quality; v.style.cssText = `width:${w}px;height:${h}px;left:${(r.clientWidth - w) / 2}px;top:${(r.clientHeight - h) / 2}px`; v.width = Math.round(w * q); v.height = Math.round(h * q); }
addEventListener('resize', () => { if (!ready) return; fit(); thumbSize(); paint(); still(); });

// ---- the thumbnail ----
const H9 = ReelThumb, grabs = new Map(), mess = new Map(); let thTurn = 0, thKey = '', thPics = null;
// One picture of a clip, in its full size (the copy without the mods, if there is one)
function grab(id, src) {
  const c = clipOf(id), pure = c && c.clean, key = id + '|' + Math.round(src); if (grabs.has(key)) return grabs.get(key);
  const p = new Promise((res) => {
    if (!c) return res(null); const v = document.createElement('video'); let over = false; const end = (x) => { if (over) return; over = true; clearTimeout(t); v.removeAttribute('src'); v.load(); if (!x) grabs.delete(key); res(x); }, t = setTimeout(() => end(null), 12000);
    v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.onerror = () => end(null); v.onloadeddata = () => { v.currentTime = Math.max(0.001, Math.min(v.duration - 0.05, (src - (pure ? P.SHOWS_LATE + c.clean.offMs : 0)) / 1000)); };
    v.onseeked = () => { const take = () => { const k = document.createElement('canvas'); k.width = v.videoWidth; k.height = v.videoHeight; k.getContext('2d').drawImage(v, 0, 0); end({ img: k, w: k.width, h: k.height }); }; if (v.requestVideoFrameCallback) { const f = setTimeout(take, 400); v.requestVideoFrameCallback(() => { clearTimeout(f); take(); }); } else take(); }; v.src = pure ? c.clean.url : c.url;
  });
  grabs.set(key, p); while (grabs.size > 8) grabs.delete(grabs.keys().next().value); return p;
}
// The best kills are looked at first: one with a shop list or a chat over the fight makes a bad picture
async function look() {
  const todo = H9.killsOf(L).filter((y) => !mess.has(H9.keyOf(y))).sort((a, b) => b.x.shot.score - a.x.shot.score).slice(0, 24); if (!todo.length) return; const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  for (const y of todo) { const s = y.x.shot, src = Math.max(0, s.kills[y.q.k] - 90), key = H9.keyOf(y); if (mess.has(key)) continue; if ([...mess.values()].filter((v) => v < 0.3).length >= 5) return; const p = await grab(s.clip, src); mess.set(key, p ? H9.messOf(g, p.img) : 1); grabs.delete(s.clip + '|' + Math.round(src)); if (tab !== 'thumb') return; }
}
let looking = null;
async function picsFor(thumb) { const l = H9.shotsOf(P, { ...reel, thumb }, L, clips, mess); return (await Promise.all(l.map(async (s) => { const g = await grab(s.x.shot.clip, s.src); return g && { ...g, foe: s.foe, name: s.name }; }))).filter(Boolean); }
function drawThumb(cv, W, H, pics, thumb) { cv.width = W; cv.height = H; H9.draw(cv.getContext('2d'), W, H, pics, thumb, H9.textOf(P, { ...reel, thumb }, L, clips, mess)); }
function thumbSize() { const r = $('room'), k = Math.min((r.clientWidth - 24) / 16, (r.clientHeight - 24) / 9), w = Math.max(80, Math.round(16 * k)), h = Math.round(9 * k), t = $('thumb').style; t.width = w + 'px'; t.height = h + 'px'; t.left = Math.round((r.clientWidth - w) / 2) + 'px'; t.top = Math.round((r.clientHeight - h) / 2) + 'px'; }
const TH_NOTE = $('thNote').textContent, thumbNow = () => H9.clean(reel.thumb), setThumb = (fn) => change(() => { const t = { ...(reel.thumb || {}) }; reel.thumb = H9.clean(fn(t) || t); });
async function paintThumb() {
  const on = tab === 'thumb'; $('thumb').hidden = !on; $('view').style.visibility = on ? 'hidden' : ''; if (!on || !L) return; if (playing) stop(); const t = thumbNow(), all = H9.killsOf(L), has = L.shots.length > 0; thumbSize();
  $('thNote').hidden = !has; for (const id of ['thSave', 'thCopy', 'thIdea', 'thAuto', 'thBack', 'thOn', 'thHere']) $(id).disabled = !has; if (!has) return;
  const words = H9.textOf(P, reel, L, clips, mess); for (const [id, k] of [['thText', 'text'], ['thSub', 'sub']]) if (document.activeElement !== $(id)) $(id).value = words[k];
  $('thInk').value = t.ink; $('thAt').value = t.at; $('thLook').value = t.look; $('thMark').value = t.mark; $('thFocus').value = t.focus; $('thTilt').checked = t.tilt; $('thBorder').checked = t.border; for (const [id, k] of [['thSize', 'size'], ['thZoom', 'zoom'], ['thDark', 'dark']]) { $(id).value = String(t[k]); $(id).nextElementSibling.textContent = Math.round(t[k] * 100) + '%'; }
  { const s = $('thKill'), l = [['0', 'Automatic: the best one'], ...all.map((y) => [String(y.n), `Kill ${y.n}: ${y.x.shot.names[y.q.k] || y.x.shot.title}`])]; s.textContent = ''; for (const [k, n] of l) { const o = el('option', '', n); o.value = k; s.append(o); } s.value = String(Math.min(t.kill, all.length)); }
  const mine = ++thTurn; if (!thPics) $('thNote').textContent = 'Looking for the best moment…'; await (looking = looking || look().finally(() => { looking = null; })); if (mine !== thTurn || tab !== 'thumb') return; $('thNote').textContent = TH_NOTE; { const w = H9.textOf(P, reel, L, clips, mess); for (const [id, k] of [['thText', 'text'], ['thSub', 'sub']]) if (document.activeElement !== $(id)) $(id).value = w[k]; } const pics = await picsFor(t); if (mine !== thTurn || tab !== 'thumb') return; thPics = pics; if (!pics.length) { say('That clip can\'t be shown.', true); return; } drawThumb($('thumb'), 1280, 720, pics, t);
  document.querySelectorAll('#thStyles button').forEach((b) => b.classList.toggle('on', b.dataset.th === t.style)); const key = JSON.stringify([t.kill, t.off, t.focus, t.text, t.sub, t.idea, reel.name, all.map((y) => [y.x.shot.clip, y.q.src])]); if (key === thKey) return; thKey = key;
  for (const [k] of H9.STYLES) { const x = H9.styled(reel.thumb, k), p = await picsFor(x); if (mine !== thTurn) { thKey = ''; return; } drawThumb(document.querySelector(`[data-th="${k}"] canvas`), 320, 180, p, x); }
}
async function thumbPng() { const t = thumbNow(), pics = await picsFor(t), c = document.createElement('canvas'); if (!pics.length) return null; drawThumb(c, 1920, 1080, pics, t); return await new Promise((res) => c.toBlob(async (b) => res(b && new Uint8Array(await b.arrayBuffer())), 'image/png')); }
{
  for (const [k, n] of H9.STYLES) { const b = btn('', () => { change(() => { reel.thumb = H9.styled(reel.thumb, k); }); }); b.dataset.th = k; const c = el('canvas'); c.width = 320; c.height = 180; b.append(c, el('span', '', n)); $('thStyles').append(b); }
  for (const [id, list] of [['thAt', H9.PLACES], ['thLook', H9.LOOKS], ['thMark', H9.MARKS]]) for (const [k, n] of list) { const o = el('option', '', n); o.value = k; $(id).append(o); }
  for (const [id, k] of [['thText', 'text'], ['thSub', 'sub'], ['thInk', 'ink'], ['thAt', 'at'], ['thLook', 'look'], ['thMark', 'mark'], ['thFocus', 'focus']]) $(id).onchange = (e) => setThumb((t) => { t[k] = e.target.value; });
  for (const [id, k] of [['thSize', 'size'], ['thZoom', 'zoom'], ['thDark', 'dark']]) { $(id).oninput = (e) => { e.target.nextElementSibling.textContent = Math.round(e.target.value * 100) + '%'; if (thPics && thPics.length) drawThumb($('thumb'), 1280, 720, thPics, { ...thumbNow(), [k]: Number(e.target.value) }); }; $(id).onchange = (e) => setThumb((t) => { t[k] = Number(e.target.value); }); }
  for (const [id, k] of [['thTilt', 'tilt'], ['thBorder', 'border']]) $(id).onchange = (e) => setThumb((t) => { t[k] = e.target.checked; });
  $('thKill').onchange = (e) => setThumb((t) => { t.kill = Number(e.target.value); t.off = 0; }); $('thBack').onclick = () => setThumb((t) => { t.off = (t.off || 0) - 150; }); $('thOn').onclick = () => setThumb((t) => { t.off = (t.off || 0) + 150; });
  $('thIdea').onclick = () => setThumb((t) => { delete t.text; t.idea = (t.idea || 0) + 1; }); $('thAuto').onclick = () => setThumb((t) => { delete t.text; delete t.sub; t.idea = 0; }); $('thHere').onclick = () => { let r = null; change(() => { r = H9.tell(P, 'this moment', reel, { L, T, open: true, clips, mess }); }); if (r && r.missed) say(r.missed, true); };
  $('thSave').onclick = async () => { const png = await thumbPng(); if (!png) return say('That picture can\'t be made.', true); const r = await app.call('thumbSave', png); if (r && r.ok) say('Thumbnail saved.'); else if (!r || !r.cancelled) say((r && r.error) || 'That didn\'t work.', true); };
  $('thCopy').onclick = async () => { const png = await thumbPng(), r = png && await app.call('thumbCopy', png); say(r && r.ok ? 'Copied. Paste it where you need it.' : 'That didn\'t work.', !(r && r.ok)); };
}

// ---- saving ----
const over = (text, note, x = {}) => { $('over').hidden = false; $('oText').textContent = text; $('oNote').textContent = note || ''; $('oBar').hidden = !x.bar; for (const k of ['oCredit', 'oShow', 'oStop']) $(k).hidden = !x[k]; $('oClose').textContent = x.close || 'Close'; };
let asking = false; const progress = (p) => { const n = Math.round(p.p * 100); $('oBar').firstElementChild.style.width = n + '%'; if (!asking) $('oText').textContent = p.hold ? 'Waiting until your match is over…' : `Making the video… ${n}%`; };
async function save() {
  if (saving) return; stop(); saving = true; asking = false; over('Making the video…', 'You can keep this window in the background. If you join a match, saving waits for it to end.', { bar: true, close: 'Cancel' }); $('oBar').firstElementChild.style.width = '0';
  const r = await app.call('save', { reel, song }); saving = asking = false;
  if (r && r.ok) over('Your reel is saved.', `It is on the Clips page under Saved, ${r.fps ? r.fps + ' FPS, ' : ''}${(r.bytes / 1e6).toFixed(0)} MB.${r.credit ? ' Name the artist when you post it: ' + r.credit : ''}`, { oShow: true, oCredit: !!r.credit }); else if (r && r.cancelled) $('over').hidden = true; else over('The reel was not saved.', (r && r.error) || 'That didn\'t work.');
}
$('save').onclick = save; $('oShow').onclick = () => app.call('show'); $('oCredit').onclick = async () => { await app.call('credit', song); $('oCredit').textContent = 'Copied'; setTimeout(() => { $('oCredit').textContent = 'Copy song credit'; }, 1500); };
$('oStop').onclick = () => app.call('close'); $('oClose').onclick = () => { if (asking) { asking = false; over('Making the video…', '', { bar: true, close: 'Cancel' }); } else if (saving) app.call('cancel'); else $('over').hidden = true; };
app.on((what, x) => {
  if (what === 'progress') progress(x); else if (what === 'aim') { if (x.aim) { aims[x.id] = x.aim; clearTimeout(aimed); aimed = setTimeout(() => { if (ready && reel) refresh(); }, 250); } } else if (what === 'hear') { if (hearing) lySay(x); } else if (what === 'closing') { asking = true; over('The reel is still being saved.', 'Closing the window now stops it, and nothing is kept of the video.', { bar: true, oStop: true, close: 'Keep saving' }); }
  else if (what === 'smooth') smoothed(x); else if (what === 'match' && playing) { stop(); say('Paused, because your match started.'); }
});
addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || !$('over').hidden || !ready) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); play(); } else if (c && k === 'z' && !e.shiftKey) { e.preventDefault(); step(past, future); } else if (c && (k === 'y' || k === 'z')) { e.preventDefault(); step(future, past); }
  else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); go(T + (k === 'arrowleft' ? -1 : 1) * 1000 / 30); } else if (k === 'l' && !c) judge(1); else if (k === 'k' && !c) judge(-1); else if ((k === 'delete' || k === 'backspace') && reel.shots[sel]) change(() => { reel.all = false; reel.shots.splice(sel, 1); sel = Math.min(sel, reel.shots.length - 1); });
});

let info = null;
(async () => {
  const took = { page: performance.now() }; info = await app.call('load'); took.clips = performance.now(); if (info && info.hz) { screenHz = info.hz; pace = paceOf(screenHz); } if (!info || info.error) { $('load').textContent = (info && info.error) || 'This can\'t be opened.'; return; }
  if (info.theme && info.theme.on && /^#[0-9a-f]{6}$/i.test(info.theme.accent || '')) document.documentElement.style.setProperty('--accent', info.theme.accent);
  info.base = info.base || ''; clips = info.clips; song = info.song; if (song) { songs.set(song.file, song); loadBuffer(song); }
  noHint = 'No clips yet. Switch Killclipper on and play: your kills are saved as clips, and this makes a video of them.';
  try { fx = new ReelFx($('view')); fx.scene = (i) => { const a = reel.shots[i] && aims[reel.shots[i].clip]; return a ? a.scene : null; }; await fx.ready(); } catch (e) { $('load').textContent = 'The preview needs a graphics card that can draw it (' + e.message + ').'; return; }
  took.graphics = performance.now(); info.lyrics = info.lyrics || { have: false, mb: 0 }; const seen = app.call('aims', info.reel ? info.reel.shots.map((x) => x.clip) : []), fresh = !info.reel || (!info.reel.shots.length && !info.lost);
  reel = info.reel; if (!reel || (!reel.shots.length && !info.lost)) { reel = null; reel = auto(); }
  ready = true; fit(); refresh(); remember(); took.ready = performance.now(); app.call('took', Object.entries(took).map(([k, v]) => k + ' ' + Math.round(v)).join(', ') + ' ms, ' + clips.length + ' clips');
  const first = JSON.stringify(reel); seen.then(() => { if (fresh && !past.length && JSON.stringify(reel) === first) { const n = reel.seed; stop(); reel = null; reel = auto(n); } else if (!reel.name && !named) reel.name = myName(); refresh(); });        // edited again once it's known where the fights are, if nothing was changed yet
  const gone = [info.lost > 0 ? `${info.lost} shot${info.lost === 1 ? ' was' : 's were'} taken out because the clip is gone.` : '', info.songGone ? 'The song is gone. Add another one.' : '', info.bad.length ? `${info.bad.length} clip${info.bad.length === 1 ? '' : 's'} can't be read and ${info.bad.length === 1 ? 'is' : 'are'} left out.` : ''].filter(Boolean).join(' '); if (gone) say(gone, true);
})();
