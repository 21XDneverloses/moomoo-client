'use strict';
// Highlight reel: the reel's sound, the same for listening and for the file: the
// chosen part of the song from its first beat on, again from there if the reel is
// longer, and a fade at the end. With hit sounds: a low thump on each kill and a
// tick on each of your hits, and the song steps back for a moment.
/* global ReelPlan */
(function (root) {
  const RATE = 48000, FADE = 1.4;
  // buffer: the song (or null)  L: ReelPlan.layout()  -> an AudioBuffer as long as the reel
  function render(buffer, L, reel) {
    const secs = L.total / 1000, ctx = new OfflineAudioContext(2, Math.max(1, Math.round(secs * RATE)), RATE), g = ctx.createGain(), duck = ctx.createGain(); g.connect(ctx.destination); duck.connect(g);
    const loop = L.loop / 1000, from = L.from / 1000;
    if (buffer) for (let t = 0; t < secs - 0.001; t += loop) {
      const s = ctx.createBufferSource(), e = ctx.createGain(), len = Math.min(loop, secs - t); s.buffer = buffer; s.connect(e); e.connect(duck);
      if (t > 0 || from > 0.02) { e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.004); }        // no clicks
      e.gain.setValueAtTime(1, Math.max(t + 0.004, t + len - 0.004)); e.gain.linearRampToValueAtTime(0, t + len);
      s.start(t, from, len);
    }
    const hits = hitsOf(L, reel), loud = hits.length ? 0.86 : 1; duck.gain.setValueAtTime(loud, 0);
    if (L.drop > 0) { const d = L.drop / 1000, q = Math.max(0, d - L.beat / 1000); duck.gain.setValueAtTime(loud, q); duck.gain.linearRampToValueAtTime(0.12, q + 0.05); duck.gain.setValueAtTime(0.12, d - 0.006); duck.gain.linearRampToValueAtTime(loud, d); }
    for (const h of hits) (h.kill ? thump : tick)(ctx, g, h.t / 1000, h.v);
    const f = Math.min(FADE, secs / 3); g.gain.setValueAtTime(1, secs - f); g.gain.linearRampToValueAtTime(0, secs);
    return ctx.startRendering();
  }
  // What is heard besides the song: [{ t, v, kill }]
  function hitsOf(L, reel) {
    if (!reel || !reel.fx.hits) return []; const out = []; for (const x of L.shots) {
      for (const q of x.kills) if (!x.shot.none) out.push({ t: q.t, v: [0.3, 0.45, 0.62][x.big], kill: true });
      let was = -1e9; for (const h of (x.aim && x.aim.hits) || []) if (h > x.shot.from && h < x.shot.to && !x.kills.some((q) => Math.abs(q.src - h) < 90)) { const t = ReelPlan.whenAt(x, h, reel.fx); if (t - was > 90) { out.push({ t, v: 0.1, kill: false }); was = t; } }
    }
    return out;
  }
  function thump(ctx, to, t, v) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); o.connect(g); g.connect(to); o.start(t); o.stop(t + 0.36); }
  function tick(ctx, to, t, v) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.04); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.002); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07); o.connect(g); g.connect(to); o.start(t); o.stop(t + 0.08); }
  // One channel at the rate the speech engine wants (hear.js)
  async function voice(buffer) { const rate = 16000, c = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate), s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start(); return (await c.startRendering()).getChannelData(0); }
  const decode = (bytes) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);
  // One channel at a low rate, for beat.js
  async function mono(buffer) { const rate = 22050, c = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate), s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start(); return { samples: (await c.startRendering()).getChannelData(0), rate }; }
  root.ReelSound = { RATE, render, decode, mono, voice };
})(window);
