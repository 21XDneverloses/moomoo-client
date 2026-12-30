'use strict';
// Highlight reel: lyrics made from the song itself. This side fetches the speech
// model once (only when you ask for it) and runs hear.js; words become lines here.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const MODEL = { file: 'whisper-large-v3-turbo-q5.bin', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin', sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2', mb: 574 };
const plain = (m, more) => Object.assign(new Error(m), { plain: true, ...more });

// [[ms, word, new line?]] -> lines to show: [{ t, to, text, at: [ms of each word] }]
function linesOf(words, durMs) {
  const out = []; let l = null; const end = () => { if (l) out.push(l); l = null; };
  for (const [t, word, fresh] of words) {
    const w = String(word).replace(/\s+/g, ' ').trim().slice(0, 40); if (!w) continue; const n = l ? l.w.length : 0, len = l ? l.w.join(' ').length : 0;
    if (l && (fresh || n >= 7 || len + w.length > 32 || t - l.at[n - 1] > 900 || (n >= 3 && /[.,!?;:]$/.test(l.w[n - 1])))) end();
    if (!l) l = { w: [], at: [] }; l.w.push(w); l.at.push(Math.round(t));
  }
  end();
  // the same short line over and over is the engine stuck, not a chorus
  const kept = []; let same = 0, p = null; for (const x of out) { const k = x.w.join(' ').toLowerCase(); same = p && p.k === k && x.at[0] - p.t < 1500 ? same + 1 : 0; p = { k, t: x.at[x.at.length - 1] }; if (same < 12) kept.push({ ...x, k }); }
  return kept.map((x, i) => { const next = kept[i + 1] ? Math.min(kept[i + 1].at[0], Math.max(x.at[x.at.length - 1] + 250, kept[i + 1].at[0] - 200)) : durMs || Infinity, last = x.at[x.at.length - 1]; const before = i ? kept[i - 1].at[kept[i - 1].at.length - 1] + 250 : 0; return { t: Math.max(0, Math.min(x.at[0], Math.max(before, x.at[0] - 200))), to: Math.round(Math.min(next, last + 1600)), text: x.w.join(' '), at: x.at }; }).filter((x) => x.to > x.t);
}

module.exports = function createLyrics({ dir, fetch, fork, log = () => {}, model = MODEL }) {
  const file = path.join(dir, model.file); let job = null;
  const have = () => fs.existsSync(file);
  // -> resolves when the model is there and complete
  async function get(tell) {
    if (have()) return; await fs.promises.mkdir(dir, { recursive: true }); const part = file + '.part', mine = job; let fh = null;
    try {
      const ctl = new AbortController(); mine.stop = () => ctl.abort(); let r; let idle = 0; const alive = () => { clearTimeout(idle); idle = setTimeout(() => ctl.abort(), 45000); };
      try { alive(); r = await fetch(model.url, { signal: ctl.signal }); if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
        const total = Number(r.headers.get('content-length')) || model.mb * 1e6, sum = crypto.createHash('sha256'); let n = 0, last = 0; fh = await fs.promises.open(part, 'w');
        const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); if (mine.cancelled) throw new Error('cancelled'); const b = Buffer.from(value.buffer, value.byteOffset, value.byteLength); await fh.writeFile(b); sum.update(b); n += b.length; if (n > model.mb * 2e6) throw new Error('too long'); if (Date.now() - last > 200) { last = Date.now(); tell({ step: 'download', p: Math.min(1, n / total) }); } }
        await fh.close(); fh = null; if (sum.digest('hex') !== model.sha256) throw plain('The download is damaged. Try again.');
      } catch (e) { if (mine.cancelled || e.plain) throw e; log('lyrics download: ' + e.message); throw e.code === 'ENOSPC' ? plain('The disk is full. The lyrics need ' + model.mb + ' MB.') : plain('The download didn\'t work. Check your internet connection and try again.'); } finally { clearTimeout(idle); }
      await fs.promises.rename(part, file);
    } finally { mine.stop = null; if (fh) await fh.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {}); }
  }
  // samples: Float32Array, 16 kHz. -> lines
  async function make(samples, durMs, tell) {
    if (job) throw plain('The lyrics are already being written.'); const mine = job = { cancelled: false, stop: null }, t0 = Date.now();
    try {
      await get(tell); if (mine.cancelled) throw new Error('cancelled'); tell({ step: 'listen', p: 0 });
      const r = await new Promise((res, rej) => {
        const w = fork(path.join(__dirname, 'hear.js')); let done = false, idle = 0; const end = (fn, x) => { if (done) return; done = true; clearTimeout(idle); try { w.kill(); } catch { /* gone */ } fn(x); }, alive = () => { clearTimeout(idle); idle = setTimeout(() => end(rej, new Error('stuck')), 240000); };
        mine.stop = () => end(rej, new Error('cancelled')); alive();
        w.on('message', (m) => { alive(); if (m.error) end(rej, new Error(m.error)); else if (m.words) end(res, m); else tell({ step: 'listen', p: m.p }); }); w.on('exit', (c) => end(rej, new Error('the engine ended (' + c + ')')));
        w.postMessage({ model: file, samples });
      });
      const lines = linesOf(r.words, durMs); log(`lyrics: ${r.words.length} words in ${lines.length} lines, ${((Date.now() - t0) / 1000).toFixed(1)}s by ${r.by} language=${r.language}${r.why ? ' (' + r.why + ')' : ''}`); return lines;
    } catch (e) { if (mine.cancelled) throw Object.assign(new Error('cancelled'), { code: 'cancelled' }); if (!e.plain) log('lyrics: ' + e.message); throw e.plain ? e : plain('The lyrics couldn\'t be written on this computer.'); } finally { job = null; }
  }
  return { have, make, mb: model.mb, busy: () => !!job, cancel() { if (job) { job.cancelled = true; if (job.stop) job.stop(); } } };
};
module.exports.linesOf = linesOf; module.exports.MODEL = MODEL;
