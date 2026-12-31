'use strict';
// Highlight reel: the AI in the box. What tell.js doesn't know by its rules is compared here, by meaning, with what
// people say (sayings.js). The language model comes with the client and runs on this computer: nothing is downloaded,
// nothing is sent. It says when it isn't sure; the window then asks instead of guessing.
//   in:  { parts: ['i need binoculars for this'], ctx: { kills: ['bob', ...], now: 0 | the kill you see, thumb } }
//   out: { found: [{ piece, act: 'do' | 'ask' | 'nothing' | 'cannot' | 'lost', commands: [the likeliest first] }], ms }
const fs = require('fs'), path = require('path'), Say = require('./sayings');
const SURE = 0.5, CLEAR = 0.45, KNOWN = 0.86, HOPE = 0.33, FILE = path.join(__dirname, 'sense.bin'), BANK = path.join(__dirname, 'sayings.bin');
const NTH = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }, clean = (t) => ' ' + String(t).toLowerCase().replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
// Which kill is meant, and the sentence without it -> [kill 3, 'make him look silly']
function whom(piece, ctx) {
  let t = clean(piece), who = ''; const n = (ctx.kills || []).length, cut = (m, by = ' it ') => { t = t.replace(m, by).replace(/\s+/g, ' '); }; let m;
  (ctx.kills || []).some((k, i) => { const x = clean(k); if (x.trim().length > 2 && x.trim() !== 'unknown' && t.includes(x)) { who = 'kill ' + (i + 1); cut(x, ' him '); return true; } return false; });
  if (!who && (m = / (?:the |my )?(?:kill|clip|fight|shot|number) (\d+) /.exec(t)) && Number(m[1]) >= 1 && Number(m[1]) <= n) { who = 'kill ' + Number(m[1]); cut(m[0]); }
  if (!who && (m = / (?:the |my )?(\w+) (?:kill|clip|fight|shot|one|guy) /.exec(t)) && NTH[m[1]] <= n) { who = 'kill ' + NTH[m[1]]; cut(m[0]); }
  if (!who && n && (m = / (?:the |my )?(last|final|best) (?:kill|clip|fight|shot|one|guy) /.exec(t))) { who = m[1] === 'best' ? 'the best kill' : 'the last kill'; cut(m[0]); }
  if (!who && ctx.now && (m = / (?:this|that) (?:kill|clip|fight|shot|one|part|guy) | right (?:here|there) /.exec(t))) { who = 'kill ' + ctx.now; cut(m[0], ' that one '); }
  return [who, t.trim()];
}
function load() {
  const S = require('./sense'), model = S.open(fs.readFileSync(FILE)), b = fs.readFileSync(BANK), bank = {}; let at = 0;
  for (const k of ['REEL', 'KILL', 'THUMB']) bank[k] = Say.list(Say[k]).map(([c, p]) => { const v = new Int8Array(b.buffer, b.byteOffset + at, 384); at += 384; return { c, p, v }; }); if (at !== b.length) throw new Error('sayings.bin is old: run scripts/sense-bank.js'); return { model, bank };
}
let ready = null;
function find(piece, ctx = {}) {
  ready = ready || load(); const thumb = /\b(thumb\w*|thumn\w*|cover)\b/i.test(piece) || (ctx.thumb && !/\b(lyrics?|song|music|sounds?|reel|video|clips)\b/i.test(piece)); let who = '', t = clean(piece).trim(); if (thumb) t = t.replace(/\b(on |in |of |for )?(the |my |this )?(thumb\w*|thumn\w*|cover)\b/, ' it ').replace(/\s+/g, ' ').trim(); else [who, t] = whom(piece, ctx);
  { const w = t.split(' ').filter(Boolean); if (!w.length || w.filter((x) => !ready.model.has(x)).length * 2 >= w.length) return { piece, act: 'lost', commands: [], top: 0 }; }       // not words
  const e = ready.model.embed(t), near = (v) => { let s = 0, l = 0; for (let i = 0; i < 384; i++) { s += e[i] * v[i]; l += v[i] * v[i]; } return s / Math.sqrt(l); }, l = ready.bank[thumb ? 'THUMB' : who ? 'KILL' : 'REEL'].map((x) => [near(x.v), x.c]).sort((a, b) => b[0] - a[0]).slice(0, 8), sum = new Map(); for (const [n, c] of l) sum.set(c, (sum.get(c) || 0) + Math.max(0, n - 0.25) ** 2);
  const all = [...sum].sort((a, b) => b[1] - a[1]), total = all.reduce((a, x) => a + x[1], 0) || 1, top = l[0][0], first = top >= KNOWN ? l[0][1] : all[0][0], sure = top >= KNOWN || (top >= SURE && all[0][1] / total >= CLEAR), commands = [first, ...all.map((x) => x[0]).filter((c) => c !== first)].filter((c) => c && c !== '?').slice(0, 3).map((c) => c.replace('<kill>', who));
  const act = !commands.length ? (first === '' ? 'nothing' : 'cannot') : first === '' ? (sure ? 'nothing' : 'ask') : first === '?' ? (sure || top < SURE - 0.1 ? 'cannot' : 'ask') : top < HOPE ? 'cannot' : sure ? 'do' : 'ask';
  return { piece, act: act === 'cannot' && top < HOPE ? 'lost' : act, commands: act === 'do' || act === 'ask' ? commands : [], top: Math.round(top * 100) / 100 };
}
function answer({ parts, ctx }) { const t0 = Date.now(); return { found: parts.slice(0, 8).map((p) => find(p, ctx)), ms: Date.now() - t0 }; }
const { parentPort, isMainThread } = require('worker_threads');
if (!isMainThread && parentPort) parentPort.on('message', (m) => { try { parentPort.postMessage(answer(m)); } catch (e) { parentPort.postMessage({ error: String(e && e.message || e) }); } });
module.exports = { find, whom, answer };
