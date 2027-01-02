'use strict';
// Highlight reel: the reel's sound, the same for listening and for the file: the
// chosen part of the song from its first beat on, again from there if the reel is
// longer, and a fade at the end. Over it, made here and not recorded: hits, weapon
// swings, a rise before the drops, and the song steps back for a moment on a kill.
/* global ReelPlan */
(function (root) {
  const RATE = 48000, FADE = 1.4;
  // buffer: the song (or null)  L: ReelPlan.layout()  -> an AudioBuffer as long as the reel
  async function render(buffer, L, reel, live = () => true) {
    const all = soundsOf(L, reel), much = reel && Number.isFinite(reel.sfx) ? reel.sfx : 1, bits = all.length && much ? await pieces(all.filter((h) => !((reel && reel.marks) || []).some((m) => m.kind === 'sfx' && h.t >= m.a && h.t < m.b)), live) : []; if (!live()) return null;       // (an edit came in between: this one isn't wanted any more)
    const secs = L.total / 1000, ctx = new OfflineAudioContext(2, Math.max(1, Math.round(secs * RATE)), RATE), g = ctx.createGain(), duck = ctx.createGain(), step = ctx.createGain(); g.connect(ctx.destination); const mix = ReelPlan.cleanPro(reel || {}).mix || {}, marks = (reel && reel.marks) || [], own = ctx.createGain(); let tail = step; duck.connect(step);
    if (mix.bass) { const b = ctx.createBiquadFilter(); b.type = 'lowshelf'; b.frequency.value = 130; b.gain.value = mix.bass; tail.connect(b); tail = b; }
    { const l = marks.filter((m) => m.kind === 'muffle' && m.a < L.total); if (l.length) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = 0.8; b.frequency.setValueAtTime(20000, 0); for (const m of l) { const a = m.a / 1000, z = Math.min(secs, m.b / 1000), e = Math.min(0.12, (z - a) / 3); b.frequency.setValueAtTime(20000, a); b.frequency.exponentialRampToValueAtTime(420, a + e); b.frequency.setValueAtTime(420, z - e); b.frequency.exponentialRampToValueAtTime(20000, z); } tail.connect(b); tail = b; } }
    { const v = mix.song === undefined ? 1 : mix.song; own.gain.setValueAtTime(v, 0); for (const m of marks.filter((q) => q.kind === 'song' && q.a < L.total)) { const a = m.a / 1000, z = Math.min(secs, m.b / 1000), e = Math.min(0.06, (z - a) / 3); own.gain.setValueAtTime(v, a); own.gain.linearRampToValueAtTime(m.v, a + e); own.gain.setValueAtTime(m.v, Math.max(a + e, z - e)); own.gain.linearRampToValueAtTime(v, z); } tail.connect(own); own.connect(g); }
    const loop = L.loop / 1000, from = L.from / 1000;
    if (buffer) for (let t = 0; t < secs - 0.001; t += loop) {
      const s = ctx.createBufferSource(), e = ctx.createGain(), len = Math.min(loop, secs - t); s.buffer = buffer; s.connect(e); e.connect(duck);
      if (t > 0 || from > 0.02) { e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.004); }        // no clicks
      e.gain.setValueAtTime(1, Math.max(t + 0.004, t + len - 0.004)); e.gain.linearRampToValueAtTime(0, t + len);
      s.start(t, from, len);
    }
    const loud = all.length && much ? 0.78 : 1; duck.gain.setValueAtTime(loud, 0);
    if (L.drop > 0) { const d = L.drop / 1000, q = Math.max(0, d - L.beat / 1000); duck.gain.setValueAtTime(loud, q); duck.gain.linearRampToValueAtTime(0.12, q + 0.05); duck.gain.setValueAtTime(0.12, d - 0.006); duck.gain.linearRampToValueAtTime(loud, d); }
    if (all.length && much) {
      const fx = ctx.createGain(); fx.gain.value = much; for (const p of bits) { const s = ctx.createBufferSource(); s.buffer = p.buffer; s.connect(fx); s.start(p.at); } fx.connect(g); let was = -1;
      for (const h of all) {
        const t = h.t / 1000; if (marks.some((m) => m.kind === 'sfx' && h.t >= m.a && h.t < m.b)) continue;
        // the song steps back for a moment, so a kill feels heavy
        if (h.kind === 'kill' && t > was) { const low = 1 - Math.min(0.85, h.v * 0.75 * Math.min(1, much) * (mix.duck === undefined ? 1 : mix.duck)); step.gain.setValueAtTime(1, Math.max(0, t - 0.004)); step.gain.linearRampToValueAtTime(low, t + 0.004); step.gain.setTargetAtTime(1, t + 0.05, 0.07); was = t + 0.35; step.gain.setValueAtTime(1, was); }
      }
    }
    if (mix.in) { const a = Math.min(mix.in / 1000, secs / 2); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, a); } const f = Math.max(0.01, Math.min(mix.out === undefined ? FADE : mix.out / 1000, secs / (mix.in ? 2 : mix.out === undefined ? 3 : 1))); g.gain.setValueAtTime(1, secs - f); g.gain.linearRampToValueAtTime(0, secs);
    return ctx.startRendering();
  }
  // The made sounds, some seconds at a time and side by side: hundreds of them in one go took many seconds for a whole song. -> [{ at (s), buffer }]
  async function pieces(list, live) {
    const groups = []; for (const h of list) { const g = groups[groups.length - 1]; if (g && h.t - g.at < 6000 && g.l.length < 40) g.l.push(h); else groups.push({ at: Math.floor(h.t), l: [h] }); } let next = 0; const out = new Array(groups.length);
    const work = async () => { while (next < groups.length && live()) { const i = next++, g = groups[i], end = Math.max(...g.l.map((h) => (h.to || h.t + (h.ms || 0)) + 1300)), c = new OfflineAudioContext(2, Math.ceil((end - g.at) * RATE / 1000), RATE), air = noise(c), fx = c.createGain(); fx.connect(c.destination); for (const h of g.l) SOUND[h.kind](c, fx, air, (h.t - g.at) / 1000, h.to ? { ...h, t: h.t - g.at, to: h.to - g.at } : { ...h, t: h.t - g.at }); out[i] = { at: g.at / 1000, buffer: await c.startRendering() }; } };
    await Promise.all([work(), work(), work(), work()]); return out;
  }
  // What is heard besides the song, in order: [{ t, kind: kill | hit | swing | air | rise, v (how loud), to (rise: until when), ms, side (-1..1) }]
  function soundsOf(L, reel) {
    if (!reel) return []; const fx = reel.fx, out = [], P = ReelPlan;
    for (const x of L.shots) {
      const into = (src) => src > x.shot.from && src < x.shot.to, side = (src) => { const f = x.kills.length && P.foeAt(x, x.kills[0], src); return f ? Math.max(-0.5, Math.min(0.5, (f[0] - 0.5) * 1.6)) : 0; }, taken = x.kills.map((q) => q.src);
      if (fx.impact) { for (const q of x.kills) if (!x.shot.none) out.push({ t: q.t, kind: 'kill', v: [0.36, 0.5, 0.68][x.big], big: x.big === 2 && !x.shot.role }); let was = -1e9; for (const h of (x.aim && x.aim.hits) || []) if (into(h) && !x.kills.some((q) => Math.abs(q.src - h) < 90)) { const t = P.whenAt(x, h, fx); if (t - was > 90) { out.push({ t, kind: 'hit', v: 0.16, side: side(h) }); was = t; taken.push(h); } } }
      // a swing is heard before it lands; not while it rushes
      if (fx.swings && x.shot.role !== 'intro') { let was = -1e9; for (const h of (x.aim && x.aim.swings) || []) if (into(h)) { const t = P.whenAt(x, h, fx), rate = (P.srcAt(x, t + 20, fx) - P.srcAt(x, t - 20, fx)) / 40; if (t - was > 170 && rate < 2.6 && t > x.t0 + 20) { out.push({ t: Math.max(x.t0, t - 60), kind: 'swing', v: 0.13, ms: Math.min(260, 150 / Math.max(0.5, Math.min(1.2, rate))), side: side(h) }); was = t; } } }
      if (fx.riser && x.over) out.push({ t: x.t1 - x.over, kind: 'air', v: 0.1, ms: x.over * 2 });
    }
    if (fx.riser) for (const p of new Set([...L.peaks, ...(L.drop > 0 ? [L.drop] : [])])) { const to = p === L.drop ? p - L.beat : p, t = Math.max(0, p - 8 * L.beat); if (to - t > 700) out.push({ t, to, kind: 'rise', v: p === L.drop ? 0.17 : 0.11 }); }
    const OF = { kill: 'impact', hit: 'impact', swing: 'swings', air: 'riser', rise: 'riser' }, d = P.cleanDose(reel.dose); for (const h of out) h.v = Math.min(1, h.v * d[OF[h.kind]]);
    return out.sort((a, b) => a.t - b.t);
  }
  // The same hiss every time, so the file sounds like the preview
  function noise(ctx) { const b = ctx.createBuffer(1, RATE * 2, RATE), d = b.getChannelData(0); let a = 12345; for (let i = 0; i < d.length; i++) { a = (Math.imul(a, 1103515245) + 12345) >>> 0; d[i] = (a >>> 8) / 8388608 - 1; } return b; }
  function env(ctx, to, t, up, v, down, side) { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.exponentialRampToValueAtTime(0.0008, t + up + down); if (side) { const p = ctx.createStereoPanner(); p.pan.value = side; g.connect(p); p.connect(to); } else g.connect(to); return g; }
  function hiss(ctx, to, air, t, secs, type, f0, f1, q) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = air; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + secs); s.connect(f); f.connect(to); s.start(t, (t * 0.37) % 1.5); s.stop(t + secs + 0.05); }
  function tone(ctx, to, t, type, f0, f1, fall, secs) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + fall); o.connect(to); o.start(t); o.stop(t + secs); }
  const SOUND = {
    kill(ctx, to, air, t, h) { tone(ctx, env(ctx, to, t, 0.004, h.v, h.big ? 0.75 : 0.36), t, 'sine', 165, h.big ? 34 : 42, 0.12, h.big ? 0.8 : 0.4); hiss(ctx, env(ctx, to, t, 0.002, h.v * 0.55, 0.09), air, t, 0.1, 'bandpass', 2600, 500, 0.7); if (h.big) hiss(ctx, env(ctx, to, t, 0.01, h.v * 0.35, 0.6), air, t, 0.62, 'lowpass', 900, 90, 0.5); },
    hit(ctx, to, air, t, h) { tone(ctx, env(ctx, to, t, 0.002, h.v, 0.09, h.side), t, 'triangle', 420, 120, 0.06, 0.12); hiss(ctx, env(ctx, to, t, 0.001, h.v * 0.9, 0.04, h.side), air, t, 0.05, 'bandpass', 3200, 1400, 0.9); },
    swing(ctx, to, air, t, h) { const s = h.ms / 1000; hiss(ctx, env(ctx, to, t, s * 0.45, h.v, s * 0.6, h.side), air, t, s * 1.1, 'bandpass', 600, 2400, 1.6); },
    air(ctx, to, air, t, h) { const s = Math.max(0.15, h.ms / 1000); hiss(ctx, env(ctx, to, t, s * 0.5, h.v, s * 0.7), air, t, s * 1.25, 'bandpass', 350, 1800, 0.8); },
    rise(ctx, to, air, t, h) { const s = (h.to - h.t) / 1000, g = ctx.createGain(); g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(h.v, t + s); g.gain.linearRampToValueAtTime(0, t + s + 0.02); g.connect(to); hiss(ctx, g, air, t, s, 'highpass', 300, 5200, 0.8); const o = ctx.createGain(); o.gain.value = 0.35; o.connect(g); tone(ctx, o, t, 'sawtooth', 110, 660, s, s + 0.03); },
  };
  // One channel at the rate the speech engine wants (hear.js)
  async function voice(buffer) { const rate = 16000, c = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate), s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start(); return (await c.startRendering()).getChannelData(0); }
  const decode = (bytes) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);
  // One channel at a low rate, for beat.js
  async function mono(buffer) { const rate = 22050, c = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate), s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start(); return { samples: (await c.startRendering()).getChannelData(0), rate }; }
  root.ReelSound = { RATE, render, soundsOf, decode, mono, voice };
})(window);
