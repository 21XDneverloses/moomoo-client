'use strict';
// Highlight reel: writes down the words of a song, in a process of its own, so the
// memory is free again afterwards and a crash of the engine never reaches the client.
// The engine is whisper.cpp (its ready-made Node modules). Nothing leaves the PC.
//   in:  { model, samples (Float32Array, 16 kHz, one channel) }
//   out: { p: 0..1 } ... then { words: [[ms, 'word', new line?]] , by } or { error }
const packs = (gpu) => { const k = `${process.platform}-${process.arch}`; return process.platform === 'darwin' ? [`@fugood/node-whisper-${k}`] : gpu ? [`@fugood/node-whisper-${k}-vulkan`] : [`@fugood/node-whisper-${k}`]; };

// The engine's segments -> words with their times. The engine says when a token (a piece of a word) has ENDED,
// which is when the next one starts; after a pause it is a good 0.3 s before its end
// (measured with the real model on speech with known times: 0.04 to 0.08 s off, against 0.18 to 0.3 s with the end). Made-up text over music without singing is dropped.
function wordsOf(segments) {
  const out = [], said = (t) => /[\p{L}\p{N}]/u.test(t); let was = 0, end = -1;
  for (const s of segments || []) {
    const text = String(s.text || '').trim(); if (!text || /^[\s♪♫*.\-…]*$/.test(text) || /^[[(*].*[\])*]$/.test(text)) continue;
    if ((s.noSpeechProb > 0.6 && s.avgLogprob < -0.8) || s.avgLogprob < -1.6) continue;
    const toks = (s.tokens || []).filter((t) => t.text); let w = null, first = true; const add = () => { if (w && /[\p{L}\p{N}]/u.test(w[1])) { w[0] = Math.max(was, Math.round(Math.min(Math.max(w[0], s.t0 - 600), s.t1 + 200))); was = w[0]; w[1] = w[1].replace(/[♪♫]/g, '').trim(); w[2] = first; first = false; out.push(w); } w = null; };
    if (!toks.length) { const l = text.split(/\s+/); l.forEach((x, i) => { w = [s.t0 + (s.t1 - s.t0) * i / l.length, x]; add(); }); continue; }
    for (const t of toks) {
      const at = t.tDtw >= 0 ? Math.max(end, t.tDtw - 300, 0) : t.t0 >= 0 ? t.t0 : s.t0, wide = /^[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(t.text);
      if (!w || /^\s/.test(t.text) || wide) { add(); w = [at, t.text]; } else w[1] += t.text;
      if (t.tDtw >= 0 && said(t.text)) end = t.tDtw;
    }
    add();
  }
  return out;
}

async function hear({ model, samples }, say) {
  let why = '';
  for (const gpu of process.platform === 'darwin' ? [true] : [true, false]) for (const name of packs(gpu)) {
    let ctx = null;
    try {
      const { WhisperContext } = require(name);
      ctx = await new WhisperContext({ filePath: model, useGpu: gpu, useFlashAttn: false, dtwAheadsPreset: 'large-v3-turbo' });
      const job = ctx.transcribeData(samples, { language: 'auto', maxContext: 0, suppressNst: true, includeTokens: true, tokenTimestamps: true, maxThreads: Math.max(2, Math.min(8, Math.ceil(require('os').cpus().length / 2))), onProgress: (p) => say({ p: Math.min(1, p / 100) }) });
      const r = await (job.promise || job); return { words: wordsOf(r.segments), by: gpu ? 'gpu' : 'cpu', language: r.language || '', why };
    } catch (e) { why += `${name}: ${e && e.message || e}; `; } finally { if (ctx) try { await ctx.release(); } catch { /* it ends anyway */ } }
  }
  throw new Error(why || 'no engine for this computer');
}
if (process.parentPort) {
  const port = process.parentPort, say = (x) => port.postMessage(x);
  port.on('message', (e) => hear(e.data, say).then(say, (x) => say({ error: String(x && x.message || x) })));
}
module.exports = { wordsOf, hear };
