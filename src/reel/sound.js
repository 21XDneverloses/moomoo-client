'use strict';
// Highlight reel: the reel's sound, the same for listening and for the file: the
// chosen part of the song from its first beat on, again from there if the reel is
// longer, and a fade at the end.
(function (root) {
  const RATE = 48000, FADE = 1.4;
  // buffer: the song  L: ReelPlan.layout()  -> an AudioBuffer as long as the reel
  function render(buffer, L) {
    const secs = L.total / 1000, ctx = new OfflineAudioContext(2, Math.max(1, Math.round(secs * RATE)), RATE), g = ctx.createGain(); g.connect(ctx.destination);
    const loop = L.loop / 1000, from = L.from / 1000;
    for (let t = 0; t < secs - 0.001; t += loop) {
      const s = ctx.createBufferSource(), e = ctx.createGain(), len = Math.min(loop, secs - t); s.buffer = buffer; s.connect(e); e.connect(g);
      if (t > 0 || from > 0.02) { e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.004); }        // no clicks
      e.gain.setValueAtTime(1, Math.max(t + 0.004, t + len - 0.004)); e.gain.linearRampToValueAtTime(0, t + len);
      s.start(t, from, len);
    }
    const f = Math.min(FADE, secs / 3); g.gain.setValueAtTime(1, secs - f); g.gain.linearRampToValueAtTime(0, secs);
    return ctx.startRendering();
  }
  const decode = (bytes) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);
  // One channel at a low rate, for beat.js
  async function mono(buffer) { const rate = 22050, c = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate), s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start(); return { samples: (await c.startRendering()).getChannelData(0), rate }; }
  root.ReelSound = { RATE, render, decode, mono };
})(window);
