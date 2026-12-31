'use strict';
// Highlight reel: this side of the AI in the box. Fetches the model once (only on your click), runs brain.js while it
// is needed and ends it a minute after the last question, so it takes no memory while you play.
const fs = require('fs'), path = require('path'), fetchModel = require('./model'), { plain } = fetchModel;
const MODEL = { file: 'reel-ai-qwen3.5-0.8b-q4.gguf', url: 'https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf', sha256: 'bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517', mb: 533 };
module.exports = function createAi({ dir, fetch, fork, log = () => {}, model = MODEL, rest = 60000, wait = 120000 }) {
  const file = path.join(dir, model.file); let job = null, w = null, nap = 0, cpu = false;
  const have = () => fs.existsSync(file), end = () => { clearTimeout(nap); const x = w; w = null; if (x) try { x.kill(); } catch { /* gone */ } };
  const run = async (fn) => { if (job) throw plain('The AI is still busy.'); const mine = job = { cancelled: false, stop: null }; try { return await fn(mine); } catch (e) { if (mine.cancelled) throw Object.assign(new Error('cancelled'), { code: 'cancelled' }); if (!e.plain) log('ai: ' + e.message); throw e.plain ? e : plain('The AI doesn\'t run on this computer.'); } finally { job = null; } };
  const get = (tell) => run((mine) => fetchModel({ file, model, fetch, mine, tell, log, what: 'the AI' }));
  // Some graphics cards end the whole process at the first word: then it goes on without the card
  const ask = (parts, ctx) => run(async (mine) => { try { return await once(mine, parts, ctx); } catch (e) { if (!e.crash || cpu || mine.cancelled) throw e; cpu = true; log('ai: ' + e.message + ', now without the graphics card'); return once(mine, parts, ctx); } });
  const once = (mine, parts, ctx) => new Promise((res, rej) => {
    if (!have()) return rej(plain('Download the AI first.')); clearTimeout(nap); const x = w = w || fork(path.join(__dirname, 'brain.js')); let idle = 0;
    const done = (fn, v, kill) => { clearTimeout(idle); x.removeListener('message', on); x.removeListener('exit', gone); if (kill) { if (w === x) end(); } else nap = setTimeout(end, rest); fn(v); }, alive = () => { clearTimeout(idle); idle = setTimeout(() => done(rej, new Error('stuck'), true), wait); };
    const on = (m) => { alive(); if (m.error) done(rej, new Error(m.error), true); else if (m.lines) { log(`ai: ${m.answers.map(([a, b]) => `"${a.slice(0, 80)}" -> ${b}`).join(' | ')} (${m.by}, open ${m.load} ms, ${m.ms} ms${m.why ? ', ' + m.why : ''})`); done(res, { lines: m.lines, cannot: m.cannot, solved: m.solved }); } }, gone = (c) => done(rej, Object.assign(new Error('the engine ended (' + c + ')'), { crash: true }), true);
    x.on('message', on); x.on('exit', gone); mine.stop = () => done(rej, new Error('cancelled'), true); alive(); x.postMessage({ model: file, parts, ctx, cpu });
  });
  const cancel = () => { if (job) { job.cancelled = true; if (job.stop) job.stop(); } };
  return { have, get, ask, mb: model.mb, busy: () => !!job, cancel, end() { cancel(); end(); }, async remove() { cancel(); end(); for (let i = 0; have() && i < 20; i++) { await fs.promises.rm(file, { force: true }).catch(() => {}); if (have()) await new Promise((r) => setTimeout(r, 150)); } if (have()) throw plain('The AI is still in use. Try again in a moment.'); } };
};
module.exports.MODEL = MODEL;
