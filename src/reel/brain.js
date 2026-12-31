'use strict';
// Highlight reel: the AI in the box. A small language model that runs on this computer (llama.cpp, its ready-made
// Node modules), in a process of its own: the memory is free again afterwards, a crash never reaches the client,
// and nothing is sent anywhere. It doesn't change the reel itself. It turns what you typed into lines from COMMANDS,
// which tell.js then carries out; a grammar makes sure that nothing else can come out.
//   in:  { model, parts: ['the jumps are annoying', ...], ctx: { kills: ['bob', ...], secs, lyrics, thumb } }
//        cpu: not on the graphics card (it ended the process there before)
//   out: { lines: ['make it 15 seconds', ...], cannot: ['add a dragon'], solved: [parts], by, ms } or { error }

// <kill> which kill, <n> 1 to 9, <secs> a length, <words> your own words, [a|b] one of these
const COMMANDS = [
  // the clips
  'include all the clips', 'dont take clips out', 'make it <secs> seconds long', 'shorter video', 'longer video', 'each clip <n> seconds long', 'only the best <n> clips', 'only fights with several kills', '[best|newest|oldest] clips first', 'best clips last', 'shuffle the clips', 'reverse the order of the clips', 'swap <kill> with <kill>', 'remove <kill>', 'other clips', '[more|less] time before each kill', '[more|less] time after each kill',
  // one kill
  'make <kill> slower', '[more|no] zoom on <kill>', '[more|no] shake on <kill>', '[more|no] flash on <kill>', 'say <words> on <kill>', '[black and white|warm|cold|neon|film] look on <kill>', '[freeze|split|tilt|dark] effect on <kill>', 'no slow motion on <kill>', 'more time before <kill>',
  // the edit
  '[faster|calmer] cuts', '[more|less|no] shake', '[more|less|no] zoom', '[more|less|no] flash', '[more|less|no] slow motion', '[more|no] freeze', '[more|less|no] glow', '[more|less|no] transitions', 'only use straight cuts', 'other transitions', 'only use [whip|spin|glitch|ripple|blade|ink] transitions', 'no [whip|spin|glitch|ripple|blade|ink] transitions', 'zoom in on the enemy', '[neon|film|warm|cold|punchy|black and white] look', '[no|add] intro', '[no|add] replay', '[no|add] ending', '[no|add] kill counter', '[no|add] black bars', 'make it [vertical|square|wide]',
  // the lyrics
  'lyrics in different places', 'lyrics stay in one place', 'lyrics at the [top|middle|bottom]', '[bigger|smaller] lyrics', '[blue|red|pink|green|yellow|purple|white] lyrics', 'automatic lyrics', '[neon|outline|3d|stacked|ground|wall] lyrics', 'no wall lyrics', 'lyrics [behind|in front of] the players', '[no|add] lyrics', 'lyrics are [late|early]',
  // text and sound
  '[bigger|smaller] text', '[blue|red|pink|green|yellow|purple|white] kill text', '[no|add] text', 'the ending says <words>', 'the intro says <words>', '[no|add] enemy names', '[louder|quieter|no] sounds',
  // the thumbnail
  '[hype|clean|neon|versus|three kills|big number|film] thumbnail', 'thumbnail text says <words>', 'thumbnail subtitle says <words>', 'another thumbnail text', 'thumbnail text [red|blue|green|yellow|pink|purple|white|orange]', 'thumbnail text [bigger|smaller]', 'thumbnail text at the [top|middle|bottom|left|right]', 'thumbnail zoom [in|out]', 'thumbnail on the enemy', 'thumbnail use <kill>', 'another thumbnail moment', 'thumbnail [darker|brighter]', 'thumbnail [black and white|vivid|warm|cold]', 'thumbnail [with|no] arrow', 'thumbnail [with|no] circle',
];
const kinds = (n) => ['the best kill', 'the last kill', ...Array.from({ length: Math.min(40, Math.max(1, n)) }, (_, i) => 'kill ' + (i + 1))], q = (s) => JSON.stringify(s);
const KILL = /<kill>/, THUMB = /thumbnail/;
// Only commands that can be meant: a small model likes to add things nobody asked for
function meant(text, ctx) {
  const t = ' ' + String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ', thumb = /thumb|thum|\bcover\b/.test(t), who = (ctx.kills || []).some((n) => { const k = String(n || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return k.length > 2 && t.includes(' ' + k + ' '); });
  const kill = who || /\b(kill|clip|one|part|fight|shot|guy) ?\d|\b\d ?(st|nd|rd|th)\b|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|last|final|best|craziest|sickest|coolest|start|end|ending|opening)\b/.test(t);
  return COMMANDS.filter((c) => (THUMB.test(c) ? thumb || ctx.thumb : !(ctx.thumb || thumb) || /\b(clips?|kills?|lyrics?|reel|video|song|montage|cuts?)\b/.test(t)) && (kill || !KILL.test(c)));
}
function grammar(kills, list = COMMANDS) {
  const line = (t) => t.split(/(<\w+>|\[[^\]]+\])/).filter(Boolean).map((x) => (x[0] === '<' ? x.slice(1, -1) : x[0] === '[' ? '(' + x.slice(1, -1).split('|').map(q).join(' | ') + ')' : q(x))).join(' ');
  return ['root ::= command | "nothing" | "cannot: " [a-zA-Z0-9 \',]{3,60}', ...list.map((c, i) => `c${i} ::= ${line(c)}`), 'command ::= ' + list.map((_, i) => 'c' + i).join(' | '), 'kill ::= ' + kinds(kills).map(q).join(' | '), 'n ::= [1-9]', 'secs ::= [1-9] [0-9] [0-9]?', 'words ::= [a-zA-Z0-9] [a-zA-Z0-9 !?.\'-]{0,30}'].join('\n');
}
// One piece of a request -> one command. A small model picks one far better than it writes a whole list.
const SHOTS = [
  ['my wrists cant follow this, slow it all down', 'calmer cuts'], ['the guy at the start is embarrassing', 'remove kill 1'], ['give it some fireworks energy', 'more flash'], ['hello how are you', 'nothing'], ['i want people to actually read what they sing', 'bigger lyrics'], ['nobody can hear when i smack them', 'louder sounds'], ['add a unicorn', 'cannot: add a unicorn'],
  ['write owned over the final one', 'say OWNED on the last kill'], ['it should feel like night time', 'cold look'], ['i post this on my phone', 'make it vertical'], ['the jumps between scenes are annoying', 'less transitions'], ['because my friend said so', 'nothing'], ['let me see more of what happened after', 'more time after each kill'], ['put my face on it', 'cannot: put my face on it'], ['the thumbnail is too empty', 'thumbnail with arrow'],
];
const state = (c) => `Kills in the reel: ${(c.kills || []).map((n, i) => `${i + 1} ${String(n || 'unknown').replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 16)}`).join(', ') || 'none'}. Length: ${Math.round(c.secs || 0)} seconds.${c.lyrics ? '' : ' The song has no lyrics yet.'}${c.thumb ? ' The user is looking at the thumbnail.' : ''}`;
function prompt(piece, ctx) {
  const user = (t) => `<|im_start|>user\n${t}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`, safe = String(piece).replace(/<\|/g, '').replace(/\s+/g, ' ').slice(0, 200);
  return `<|im_start|>system\nYou edit a video of kills in a game, cut to a song. Answer each request with the ONE command from this list that does what the person wants. <kill> is a kill, <n> and <secs> are numbers, <words> are the person's own words, [a|b] means choose one. Answer "nothing" if it asks for nothing, and "cannot: " with the request if no command does it.\n${COMMANDS.join('\n')}<|im_end|>\n${SHOTS.map(([a, b]) => user(a) + b + '<|im_end|>\n').join('')}${user(`(${state(ctx)})\n${safe}`)}`;
}
// Kills keep their number until every line that names one is done: taking out and moving comes last, the highest first
const late = (l) => (/^(include|dont take)/.test(l) ? 1 : /^remove/.test(l) ? 2 - (/last/.test(l) ? 99 : Number((/\d+/.exec(l) || [0])[0])) / 1000 : /^(only (the best|fights)|swap|shuffle|reverse|other clips|\w+ clips (first|last))/.test(l) ? 3 : /^(each clip|make it \d|shorter|longer)/.test(l) ? 4 : 0);
// His own words only: "say <words>" with words that nobody typed was made up
const typed = (l, text) => { const m = /\bsays? (.+?)(?: on (?:kill \d+|the \w+ kill))?$/.exec(l); if (!m || text == null) return true; const has = String(text).toLowerCase(), w = m[1].toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean); return w.length && w.filter((x) => has.includes(x)).length >= w.length * 0.6; };
// [[piece, answer]] -> what to do, in a good order; what can't be done; which pieces that settles
function read(answers) {
  const lines = [], cannot = [], solved = []; for (const [piece, out] of answers) { const l = String(out).split('\n')[0].trim(); if (l === 'nothing') { solved.push(piece); continue; } if (/^cannot:/.test(l) || !l) { cannot.push(piece); solved.push(piece); continue; } if (!typed(l, piece)) continue; solved.push(piece); if (!lines.includes(l)) lines.push(l); }
  return { lines: lines.map((l, i) => [late(l), i, l]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]), cannot, solved };
}

const packs = (gpu) => { const k = `${process.platform}-${process.arch}`; return process.platform === 'darwin' || !gpu ? `@fugood/node-llama-${k}` : `@fugood/node-llama-${k}-vulkan`; };
let ready = null;        // the model stays open between two questions, until the process is ended
async function open(model, say, cpu) {
  let why = ''; for (const gpu of process.platform === 'darwin' ? [true] : cpu ? [false] : [true, false]) try { const { LlamaContext } = require(packs(gpu)); const ctx = new LlamaContext({ model, n_ctx: 4096, n_batch: 512, n_gpu_layers: gpu ? 99 : 0, n_threads: Math.max(2, Math.min(8, Math.ceil(require('os').cpus().length / 2))) }, (p) => say({ p: Number(p) || 0 })); return { ctx, by: gpu ? 'gpu' : 'cpu', why }; } catch (e) { why += `${packs(gpu)}: ${e && e.message || e}; `; }
  throw new Error(why);
}
async function think({ model, parts, ctx, cpu }, say = () => {}) {
  const t0 = Date.now(), c = ctx || {}, answers = []; if (!ready) ready = await open(model, say, cpu); const t1 = Date.now();
  for (const piece of parts.slice(0, 8)) { const r = await ready.ctx.completion({ prompt: prompt(piece, c), grammar: grammar((c.kills || []).length, meant(piece, c)), temperature: 0, n_predict: 48, stop: ['<|im_end|>', '\n'] }, () => {}); answers.push([piece, r.text]); say({ p: answers.length / parts.length }); }
  return { ...read(answers), answers, by: ready.by, why: ready.why, load: t1 - t0, ms: Date.now() - t1 };
}
if (process.parentPort) { const port = process.parentPort; port.on('message', (e) => think(e.data, (x) => port.postMessage(x)).then((r) => port.postMessage(r), (x) => port.postMessage({ error: String(x && x.message || x) }))); }
module.exports = { meant, COMMANDS, SHOTS, grammar, prompt, read, think };
