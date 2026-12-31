'use strict';
// Highlight reel: the AI in the box. A small language model that runs on this computer (llama.cpp, its ready-made
// Node modules), in a process of its own: the memory is free again afterwards, a crash never reaches the client,
// and nothing is sent anywhere. It doesn't change the reel itself. It turns what you typed into lines from COMMANDS,
// which tell.js then carries out; a grammar makes sure that nothing else can come out.
//   in:  { model, text, ctx: { kills: ['bob', ...], secs, lyrics, thumb } }
//   out: { lines: ['make it 15 seconds', ...], cannot: ['add a dragon'], by, ms } or { error }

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
function grammar(kills) {
  const line = (t) => t.split(/(<\w+>|\[[^\]]+\])/).filter(Boolean).map((x) => (x[0] === '<' ? x.slice(1, -1) : x[0] === '[' ? '(' + x.slice(1, -1).split('|').map(q).join(' | ') + ')' : q(x))).join(' ');
  return ['root ::= line ("\\n" line){0,7} "\\n"', 'line ::= command | "cannot: " [a-zA-Z0-9 \',]{3,60}', ...COMMANDS.map((c, i) => `c${i} ::= ${line(c)}`), 'command ::= ' + COMMANDS.map((_, i) => 'c' + i).join(' | '), 'kill ::= ' + kinds(kills).map(q).join(' | '), 'n ::= [1-9]', 'secs ::= [1-9] [0-9] [0-9]?', 'words ::= [a-zA-Z0-9] [a-zA-Z0-9 !?.\'-]{0,30}'].join('\n');
}
const SHOTS = [
  ['yo can u include all my clips but keep it like 15 secs', 'include all the clips\nmake it 15 seconds long'],
  ['the lyrics are boring they just stay there, make them go everywhere and change the color to blue', 'lyrics in different places\nblue lyrics'],
  ['make it way more hype but the shaking gives me a headache', 'faster cuts\nmore flash\nmore transitions\nless shake'],
  ['the second one drags on and i want the clip where i kill bob to look cooler', 'less time before each kill\nmore zoom on kill 1\nneon look on kill 1'],
  ['put my sickest kill at the end and write too easy on it', 'best clips last\nsay TOO EASY on the best kill'],
  ['i need a thumbnail like the big youtubers with red letters that says he had no chance', 'hype thumbnail\nthumbnail text says HE HAD NO CHANCE\nthumbnail text red'],
  ['add a dragon flying over the screen and make it shorter', 'cannot: add a dragon\nshorter video'],
];
const state = (c) => `Kills in the reel: ${(c.kills || []).map((n, i) => `${i + 1} ${String(n || 'unknown').replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 16)}`).join(', ') || 'none'}. Length: ${Math.round(c.secs || 0)} seconds.${c.lyrics ? '' : ' The song has no lyrics yet.'}${c.thumb ? ' The user is looking at the thumbnail.' : ''}`;
function prompt(text, ctx) {
  const user = (c, t) => `<|im_start|>user\n${state(c)}\nRequest: ${t}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`, ex = { kills: ['bob', 'ann', 'zoe'], secs: 30, lyrics: true };
  return `<|im_start|>system\nYou edit a highlight reel of a game, made of short kill clips cut to a song. Turn the request into commands, one per line, only what was asked for, and nothing else. Copy the commands exactly from this list. <kill> is a kill, <n> and <secs> are numbers, <words> are the user's own words, [a|b] means choose one. If something is not possible with these commands, write "cannot: " and what it is.\n${COMMANDS.join('\n')}<|im_end|>\n${SHOTS.map(([a, b]) => user(ex, a) + b + '\n<|im_end|>\n').join('')}${user(ctx, String(text).replace(/<\|/g, '').replace(/\s+/g, ' ').slice(0, 400))}`;
}
// Kills keep their number until every line that names one is done: taking out and moving comes last, the highest first
const late = (l) => (/^(include|dont take)/.test(l) ? 1 : /^remove/.test(l) ? 2 - (/last/.test(l) ? 99 : Number((/\d+/.exec(l) || [0])[0])) / 1000 : /^(only (the best|fights)|swap|shuffle|reverse|other clips|\w+ clips (first|last))/.test(l) ? 3 : /^(each clip|make it \d|shorter|longer)/.test(l) ? 4 : 0);
function read(out) { const lines = [], cannot = []; for (const l of String(out).split('\n').map((x) => x.trim()).filter(Boolean)) { const c = /^cannot: (.*)$/.exec(l); if (c) cannot.push(c[1].trim()); else if (!lines.includes(l)) lines.push(l); } return { lines: lines.map((l, i) => [late(l), i, l]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]), cannot }; }

const packs = (gpu) => { const k = `${process.platform}-${process.arch}`; return process.platform === 'darwin' || !gpu ? `@fugood/node-llama-${k}` : `@fugood/node-llama-${k}-vulkan`; };
let ready = null;        // the model stays open between two questions, until the process is ended
async function open(model, say) {
  let why = ''; for (const gpu of process.platform === 'darwin' ? [true] : [true, false]) try { const { LlamaContext } = require(packs(gpu)); const ctx = new LlamaContext({ model, n_ctx: 4096, n_batch: 512, n_gpu_layers: gpu ? 99 : 0, n_threads: Math.max(2, Math.min(8, Math.ceil(require('os').cpus().length / 2))) }, (p) => say({ p: Number(p) || 0 })); return { ctx, by: gpu ? 'gpu' : 'cpu', why }; } catch (e) { why += `${packs(gpu)}: ${e && e.message || e}; `; }
  throw new Error(why);
}
async function think({ model, text, ctx }, say = () => {}) {
  const t0 = Date.now(); if (!ready) ready = await open(model, say); const t1 = Date.now(), r = await ready.ctx.completion({ prompt: prompt(text, ctx || {}), grammar: grammar(((ctx || {}).kills || []).length), temperature: 0, n_predict: 220, stop: ['<|im_end|>'] });
  return { ...read(r.text), by: ready.by, why: ready.why, load: t1 - t0, ms: Date.now() - t1 };
}
if (process.parentPort) { const port = process.parentPort; port.on('message', (e) => think(e.data, (x) => port.postMessage(x)).then((r) => port.postMessage(r), (x) => port.postMessage({ error: String(x && x.message || x) }))); }
module.exports = { COMMANDS, SHOTS, grammar, prompt, read, think };
