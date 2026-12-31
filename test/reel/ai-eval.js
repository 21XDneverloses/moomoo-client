'use strict';
// How well does a model do as the AI in the box? Not part of npm test (it needs the model):
//   node test/reel/ai-eval.js <model.gguf>
const { think } = require('../../src/reel/brain'), ctx = { kills: ['bob', 'ann', 'zoe', 'max', 'Lil Tim', 'kai', 'eve', 'sam'], secs: 30, lyrics: true };
// what was typed, what has to be in the answer (all of them), what must not be
const T = [
  ['i tried to tell it to include all the clips but make it the same length as the 15 seconds', [/include all|dont take/, /15 seconds/]],
  ['i also want the lyrics to not just stay at one spot but like go everywhere on the screen in different places', [/different places/], /one place/],
  ['it doenst work well enough i asked for the lyrics to use automatic but dont use walls', [/automatic lyrics/, /no wall/]],
  ['yo take out that second kill its so lame and put my craziest one at the very end', [/remove kill 2/, /best clips last/]],
  ['the shaking makes me sick and its way too long, like 20 secs is enough', [/(less|no) shake/, /20 seconds/]],
  ['when i kill lil tim it should say sit down and be in slowmo', [/say .*sit down.* on kill 5/i, /make kill 5 slower/]],
  ['make a thumbnail that looks like a mrbeast video and says i beat everyone', [/hype thumbnail/, /thumbnail text says .*beat everyone/i]],
  ['i cant read the thumbnail words make them bigger and yellow and put them on top', [/thumbnail text bigger/, /thumbnail text yellow/, /thumbnail text at the top/]],
  ['its kinda boring can u make it more hype', [/faster|more (flash|zoom|shake|transitions)|neon look/], /cannot/],
  ['i want it to look like an old movie with the black stripes', [/film look/, /black bars/]],
  ['the song words should be pink and huge but behind the guys', [/pink lyrics/, /bigger lyrics/, /behind/]],
  ['stop writing the names of the people i kill and turn the hit noises down', [/no enemy names/, /quieter|no sounds/]],
  ['put a dragon in it', [/cannot/]],
  ['for tiktok, and show my newest kills before the old ones', [/vertical/, /newest clips first/]],
  ['only keep the 4 sickest fights and dont spin between them', [/only the best 4/, /no spin/]],
  ['swap the first and the third one', [/swap kill 1 with kill 3|swap kill 3 with kill 1/]],
  ['cut the boring part where im just running before each fight', [/less time before each/]],
  ['make the last kill black and white with a freeze', [/black and white look on (the last kill|kill 8)/, /freeze effect on (the last kill|kill 8)/]],
  ['can the end say gg ez instead', [/ending says .*gg ez/i]],
  ['zoom in on the other guy in the thumbnail and get rid of the arrow', [/thumbnail (on the enemy|zoom in)/, /thumbnail no arrow/]],
];
(async () => {
  let good = 0, ms = 0, extra = 0; const t0 = Date.now();
  for (const [t, need, not] of T) { const r = await think({ model: process.argv[2], text: t, ctx }), a = [...r.lines, ...r.cannot.map((x) => 'cannot: ' + x)], miss = need.filter((x) => !a.some((l) => x.test(l))), bad = not && a.some((l) => not.test(l)), over = Math.max(0, a.length - need.length); if (!miss.length && !bad) good++; extra += over; ms += r.ms; console.log(`${!miss.length && !bad ? 'ok  ' : 'MISS'} ${String(r.ms).padStart(5)} ms  ${t}\n        ${a.join(' | ')}`); if (r.load > 5) console.log(`        (opened in ${r.load} ms on the ${r.by}${r.why ? '; ' + r.why : ''})`); }
  console.log(`${good} of ${T.length} right, ${extra} things nobody asked for, ${Math.round(ms / T.length)} ms each, memory ${Math.round(process.memoryUsage().rss / 1e6)} MB, ${Math.round((Date.now() - t0) / 1000)} s in all`); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
