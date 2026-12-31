'use strict';
// Highlight reel: this side of the AI in the box. meaning.js runs in a thread of its own, opened with the first
// question and ended a minute after the last one, so it takes no memory while you play.
const path = require('path'), { Worker } = require('worker_threads');
module.exports = function createAi({ log = () => {}, fork = () => new Worker(path.join(__dirname, 'meaning.js')), rest = 60000, wait = 30000 } = {}) {
  let w = null, nap = 0, job = null; const end = () => { clearTimeout(nap); const x = w; w = null; if (job) job.stop(); if (x) Promise.resolve(x.terminate()).catch(() => {}); };
  const ask = (parts, ctx) => new Promise((res, rej) => {
    if (job) return rej(Object.assign(new Error('The AI is still busy.'), { plain: true })); clearTimeout(nap); const x = w = w || fork(), done = (fn, v, kill) => { if (job !== mine) return; job = null; clearTimeout(late); x.removeListener('message', on); x.removeListener('error', bad); x.removeListener('exit', bad); if (kill) end(); else { nap = setTimeout(end, rest); if (nap.unref) nap.unref(); } fn(v); };
    const fail = (e) => { log('ai: ' + e); done(rej, Object.assign(new Error('The AI didn\'t work this time.'), { plain: true }), true); }, bad = (e) => fail(e && e.message || 'ended (' + e + ')'), mine = job = { stop: () => done(rej, Object.assign(new Error('cancelled'), { code: 'cancelled' })) }, late = setTimeout(() => fail('too slow'), wait);
    const on = (m) => { if (m.error) return fail(m.error); log(`ai: ${m.found.map((f) => `"${f.piece.slice(0, 80)}" -> ${f.act} ${f.commands.join(' / ')} (${f.top})`).join(' | ')} ${m.ms} ms`); done(res, m); };
    x.on('message', on); x.on('error', bad); x.on('exit', bad); x.postMessage({ parts, ctx });
  });
  return { ask, end, busy: () => !!job };
};
