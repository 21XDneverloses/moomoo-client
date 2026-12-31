'use strict';
// How well does a model do as the AI in the box? Not part of npm test (it needs the model):
//   node test/reel/ai-eval.js <model.gguf>
const { think } = require('../../src/reel/brain'), ctx = { kills: ['bob', 'ann', 'zoe', 'max', 'Lil Tim', 'kai', 'eve', 'sam'], secs: 30, lyrics: true };
// pieces the rules don't know, and every answer that would be fine
const T = [
  ['the cuts are giving me whiplash', /calmer cuts|(less|no) transitions|straight cuts/], ['my grandma could edit faster', /faster cuts|nothing/], ['the words are blocking my character', /smaller lyrics|lyrics behind|lyrics at|different places|no lyrics|smaller text/], ['i dont want my name in it', /no intro|no ending/], ['let it breathe a little', /calmer cuts|longer|more time|more slow|less/],
  ['start with a banger', /best clips first|swap the best kill/], ['nobody cares about the number in the corner', /no kill counter/], ['it looks washed out', /punchy|neon look|more glow/], ['give me old school vibes', /film|warm|black and white/], ['the thumbnail needs to scream at people', /hype thumb|thumbnail text (red|bigger|yellow)|thumbnail vivid|arrow|neon thumb/],
  ['the thumbnail is hard to read', /text bigger|darker|text (white|yellow)|clean thumb/], ['show who i was fighting in the thumbnail', /on the enemy|versus|circle|arrow/], ['put a cat in the corner', /cannot/], ['thanks bro', /nothing/], ['just keep the good stuff', /only the best|other clips/], ['the last one ends too early', /time after|make the last kill|time before the last|longer/],
  ['people should scroll past nothing, hook them in the first second', /best clips first|faster|no intro|less time before/], ['i look like a bot in the third fight', /remove kill 3|swap/], ['let me enjoy the moment sam dies', /(slower|more .*|freeze effect .*) .*kill 8|make kill 8/], ['i wanna post it on insta reels', /vertical|square/], ['everyone should see how i ended eve', /kill 7/], ['make me rich', /cannot|nothing/], ['the colors are so sad', /punchy|neon|warm|glow/], ['its giving me epilepsy', /(less|no) (flash|shake|glow)/], ['the ending takes ages', /no ending|shorter|less time after/],
];
(async () => {
  let good = 0, ms = 0; const t0 = Date.now();
  for (const [t, need] of T) { const r = await think({ model: process.argv[2], parts: [t], ctx }), a = r.answers[0][1].trim(), yes = need.test(a); if (yes) good++; ms += r.ms; console.log(`${yes ? 'ok  ' : 'MISS'} ${String(r.ms).padStart(5)} ms  ${t}  ->  ${a}`); if (r.load > 5) console.log(`        (opened in ${r.load} ms on the ${r.by}${r.why ? '; ' + r.why : ''})`); }
  console.log(`${good} of ${T.length} right, ${Math.round(ms / T.length)} ms each, memory ${Math.round(process.memoryUsage().rss / 1e6)} MB, ${Math.round((Date.now() - t0) / 1000)} s in all`); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
