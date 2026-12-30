'use strict';
// Highlight reel: "tell it what to improve". Turns a sentence like "less shake, faster and
// other kills" into changes of the reel. Plain rules, on this computer: nothing is sent.
//   tell(P, reel, text, { layout(), T, song, clips, aims }) -> { did: [what was changed], same: [what was so already], missed: [parts it didn't understand], redo: '' | 'mix' (transitions) | 'cut' (same clips) | 'new' (other clips) }
(function (root) {
  const I = typeof module !== 'undefined' && module.exports ? require('./ideas') : root.ReelIdeas;
  // topic -> the words for it. The first is its name.
  const TOPICS = {
    shake: 'shake shaking shaky shakes wobble', zoom: 'zoom zooms zooming zoomed', flash: 'flash flashes flashing flashy blinding', slow: 'slowmo slomo', trans: 'transitions transition', freeze: 'freeze freezes freezing', glow: 'glow glowing bloom', spot: 'spotlight dark darkness', smooth: 'blur blurry motionblur',
    count: 'counter count', intro: 'intro beginning', replay: 'replay replays', end: 'ending outro end', lyrics: 'lyrics lyric singing words', text: 'text texts writing letters font title', sound: 'sound sounds noise noises sfx', impact: 'hits hit impacts impact thuds', swings: 'swings swing swinging', riser: 'riser rise', bars: 'bars', colour: 'color colors colour colours', rush: 'running walking', effects: 'effects effect editing edits',
    kills: 'kills kill clips clip fights fight moments', length: 'video reel length', build: 'buildup', duel: 'camera',
  };
  const WORDS = { up: 'more mor bigger stronger harder louder add with want needs need love like prefer favorite favourite increase higher longer extra lots better show use keep', down: 'less les lees fewer smaller weaker softer quieter reduce lower shorter decrease calm tone', off: 'no off remove without stop dont hate delete never disable hide kill', on: 'on enable', too: 'too', enough: 'enough', not: 'not',
    fast: 'fast faster quick quicker speed hype energetic intense crazy crazier hyper', calm: 'calmer slow slower chill relaxed relaxing smoother boring', big: 'big large huge', small: 'small tiny little', long: 'long', short: 'short', loud: 'loud', quiet: 'quiet', high: 'high', low: 'low', auto: 'automatic auto automatically automated', only: 'only just', again: 'again allow back', other: 'other bad ugly annoying weird different new another change random switch', same: 'same repetitive repeating' };
  const LOOKS = { film: 'film cinematic movie', warm: 'warm warmer', cold: 'cold colder', neon: 'neon', grey: 'grey gray blackandwhite', punchy: 'punchy colorful colourful vivid', none: 'recorded natural original' }, SHAPES = { tall: 'vertical tiktok shorts upright portrait', square: 'square', wide: 'wide widescreen horizontal youtube' }, SETS = { Gold: 'gold yellow', Ice: 'blue ice', Fire: 'red orange fire', Lime: 'green lime', Pink: 'pink', Violet: 'purple violet', White: 'white', Dark: 'black' };
  // Things with a name of their own: they can be left out for good ("don't use walls"), be the only ones, or come more or less often
  const NAMES = { back: { Wall: 'wall walls', Outline: 'outline outlines outlined', 'On the ground': 'ground floor', '3D': '3d', Stacked: 'stacked stack stacks', 'Cut out': 'cutout', Simple: 'simple plain', 'Two layers': 'twolayers' }, trans: { whip: 'whip whips', spin: 'spin spins spinning', glitch: 'glitch glitches glitchy', slices: 'slices slice', ink: 'ink', ripple: 'ripple ripples', blade: 'blade blades' }, how: { punch: 'punch punches', roll: 'tilt tilts tilting tilted roll', split: 'split rainbow' } };
  const dict = new Map(); const learn = (o, kind) => { for (const [k, l] of Object.entries(o)) for (const w of l.split(' ')) if (!dict.has(w)) dict.set(w, { kind, k }); };
  learn(TOPICS, 'topic'); learn(WORDS, 'word'); learn(LOOKS, 'look'); learn(SHAPES, 'shape'); learn(SETS, 'set'); for (const [of, o] of Object.entries(NAMES)) for (const [k, l] of Object.entries(o)) for (const w of l.split(' ')) if (!dict.has(w)) dict.set(w, { kind: 'name', of, k });
  const SKIP = new Set('the a an it is and make made be my me i u you to of in at please pls just can could should so very really bit much many that this for when have has are was were do does get some them they there well work works working worked good fine nice thing things thingy every sometimes maybe think only still back time times other others where what which there these those would were with into than then even your mine kinda like stuff look looks looking feel feels seem seems put go'.split(' '));
  // one letter wrong, missing, too many or two swapped; two in long words
  function apart(a, b, max) { if (Math.abs(a.length - b.length) > max) return 9; let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); r.push(v); } p2 = p; p = r; } return p[b.length]; }
  function know(w) {
    if (dict.has(w)) return dict.get(w); if (SKIP.has(w) || w.length < 4) return null; const s = w.replace(/(.)\1+/g, '$1'); let best = null, top = w.length > 7 ? 2.5 : 1.5;
    for (const [k, v] of dict) if (k.length > 3) { const n = Math.min(apart(w, k, 2), apart(s, k.replace(/(.)\1+/g, '$1'), 2)); if (n < top && k[0] === w[0]) { top = n; best = v; } } return best;
  }
  // Whole sentences with a meaning of their own. -> what was done, or null. c: { layout(), T, song, clips }
  function whole1(P, reel, part, c, set, need, long) {
    let m; const say = (k, v) => { reel.text = P.cleanText({ ...reel.text, say: { ...(reel.text && reel.text.say), [k]: v } }); };
    if ((m = /\b(\d+(?:\.\d+)?|one|two|half an?) ?(s|sec|secs|seconds?|m|min|mins|minutes?)\b/.exec(part)) && !/\bat \d|kill|shot|shak|slowmo|later|earlier/.test(part)) { const n = m[1] === 'one' ? 1 : m[1] === 'two' ? 2 : /^half/.test(m[1]) ? 0.5 : Number(m[1]), v = P.clamp(Math.round(n * (m[2][0] === 'm' ? 60 : 1)), 10, 120); return long(v); }
    if (/\b(only|just)( use)?( straight| normal| simple)? cuts\b/.test(part)) { set('trans', false); return 'only straight cuts'; }
    if (/\b(sync|synced|on beat|(to|with|on|off) the beat|off beat)\b/.test(part) && !/l[iy]ric|words/.test(part)) return { missed: 'Every kill already lands on a beat of the song.' };
    if (/\b(redo|change|new|other|different)\b.*\btransitions?\b/.test(part)) { need('mix'); return 'other transitions'; }
    if (/\b(in front( of)?|before the players|over the players|on top of the players)\b/.test(part) && /l[iy]ric|words|text/.test(part)) { reel.fx.layer = false; return 'lyrics in front of the players'; }
    if (/\bbehind\b/.test(part)) { const off = /\b(not|no|dont|never)\b/.test(part); reel.fx.layer = !off; return off ? 'lyrics in front of the players' : 'lyrics behind the players'; }
    if (/\b(enemy|enemies|their|player|victim)s?\b.*\bnames?\b|\bnames? of\b/.test(part)) { const off = /\b(no|dont|hide|remove|without|never|not|off)\b/.test(part); say('who', off ? '' : '{enemy}'); return off ? 'no enemy names on your kills' : 'enemy names on your kills'; }
    if ((m = /\b(ending|end|outro|intro)(?: text)?(?: to)? (?:say|says|to|text)\b[ :]*"?([^"]{1,40})"?$/.exec(part)) || (m = /\b(?:say|write|put) "?([^"]{1,40}?)"? (?:at|in|on) the (ending|end|outro|intro)$/.exec(part))) { const a = /^(ending|end|outro|intro)$/.test(m[1]), k = (a ? m[1] : m[2]) === 'intro' ? 'title' : 'end', v = (a ? m[2] : m[1]).trim().toUpperCase(); set(k === 'end' ? 'end' : 'intro', true); say(k, v); return `the ${k === 'end' ? 'ending' : 'intro'} says "${v}"`; }
    if (/\blyrics?\b|\bwords\b/.test(part)) {
      if ((m = /\b(late|delayed|behind the song|early|too soon)\b/.exec(part))) { const d = /late|delay|behind/.test(m[1]) ? -150 : 150; reel.late = P.clamp((reel.late || 0) + d, -1500, 1500); return `lyrics ${Math.abs(d / 1000)} s ${d < 0 ? 'earlier' : 'later'}`; }
      if ((m = /\b(top|bottom|middle)\b/.exec(part))) { reel.back = P.cleanBack({ ...reel.back, y: { top: -0.2, middle: 0.12, bottom: 0.4 }[m[1]] }); return `lyrics at the ${m[1]}`; }
      const s = SETS && Object.entries(SETS).find(([, l]) => l.split(' ').some((w) => new RegExp('\\b' + w + '\\b').test(part))), x = s && P.SETS.find((y) => y[0] === s[0]); if (x && !/\b(no|not|dont|never|less|only|without)\b/.test(part)) { reel.text = P.cleanText({ ...reel.text, ink: { ...(reel.text && reel.text.ink), lyric: x[1], lit: x[2] === x[1] ? '#ffd84a' : x[2] }, hold: [...((reel.text && reel.text.hold) || []), 'lyric', 'lit'] }); return `${/\b(blue|yellow|red|orange|green|pink|purple|violet|white|black)\b/.exec(part)?.[0] || s[0].toLowerCase()} lyrics`; }
    }
    if (/\bkills?\b.*\b(text|words?|colou?r)\b|\b(text|words?) (on|for|of) (the |my )?kills?\b/.test(part)) { const s = Object.entries(SETS).find(([, l]) => l.split(' ').some((w) => new RegExp('\\b' + w + '\\b').test(part))), x = s && P.SETS.find((y) => y[0] === s[0]); if (x && !/\b(no|not|dont|never|less|only|without)\b/.test(part)) { reel.text = P.cleanText({ ...reel.text, ink: { ...(reel.text && reel.text.ink), kill: x[1], who: x[2] }, hold: [...((reel.text && reel.text.hold) || []), 'kill', 'who'] }); return `${s[0].toLowerCase()} kill text`; } }
    if (/\bzoom(s|ing)?( in| out)?( more)? (on|onto|to|at) (the |my |each |every )?(enemy|enemies|other (guy|player))\b/.test(part)) { set('zoom', true); set('follow', true); set('duel', true); reel.dose = P.cleanDose({ ...reel.dose, zoom: reel.dose.zoom * 1.25 }); return 'zooms in on the fight, with the enemy in the picture'; }
    if (/\bshop\b|\bhud\b|\b(chat|mods?|menu|names)\b/.test(part) && /\b(hide|remove|no|dont|without|clean)\b/.test(part)) { const has = (c.clips || []).some((q) => q.clean && reel.shots.some((s) => s.clip === q.id)); if (has) { set('clean', true); return 'your mods are hidden where the clip has a clean copy'; } return { missed: 'The shop and other mods are part of the picture in these clips. New clips can be shown without them if "Mod Choices in Clips" is on while you play.' }; }
    if (/\bfollow me\b|\bstay on me\b|\bcamera on me\b/.test(part)) { set('follow', false); set('duel', false); return 'the camera stays on you'; }
    if (/\bfollow (the )?(enemy|fight|both)\b/.test(part)) { set('follow', true); set('duel', true); return 'the camera follows the fight'; }
    if (/\bonly on (the )?(drop|best)/.test(part) && (m = /\b(shak|zoom|flash|slow)/.exec(part))) { const k = { shak: 'shake', zoom: 'zoom', flash: 'flash', slow: 'slow' }[m[1]], b = P.best(reel); set(k, true); for (const s of reel.shots) if (s !== b && !s.role) s[k] = 0; if (b) delete b[k]; return `${{ shake: 'shake', zoom: 'zoom', flash: 'flash', slow: 'slow motion' }[k]} only on the drop`; }
    if (/\b(every|each|all)\b.*\bkills?\b/.test(part) && (m = /\b(freez|punch|tilt|split|shak)/.exec(part))) { const k = { freez: 'freeze', punch: 'punch', tilt: 'roll', split: 'split', shak: 'shake' }[m[1]]; set('vary', true); if (k === 'freeze') set('freeze', true); for (const n of P.namesOf('how')) P.leaveOut(reel, 'how', n, n !== k); return `${k === 'roll' ? 'tilt' : k} on every kill`; }
    if (c.song && c.song.bpm && /\b(song|music|start)\b/.test(part) && /\b(chorus|drop|later|earlier|sooner|beginning)\b/.test(part) && !/\bkill|\bshot|l[iy]ric/.test(part)) { const n = c.song.beats.length, len = P.length(reel), d = P.dropsOf(c.song)[0], was = reel.start, to = /chorus|drop/.test(part) ? (d == null ? P.clamp(Math.round(n / 3), 0, n) : d) : /beginning/.test(part) ? c.song.strong % 4 : was + (/later/.test(part) ? 8 : -8); reel.start = P.clamp(to, 0, Math.max(0, n - Math.min(len, n))); reel.end = n; reel.hand = true; return reel.start === was ? 'the song starts there' : `the song starts ${/chorus|drop/.test(part) ? 'at its loud part' : reel.start > was ? 'later' : 'earlier'}`; }
    return null;
  }
  function tell(P, reel, text, c) {
    const did = [], same = [], missed = [], cant = [], wish = {}, state = () => JSON.stringify([reel, redo]); let redo = ''; const called = (o, k) => (o === 'back' ? '"' + k + '" lyrics' : o === 'trans' ? P.TRANS.find((x) => x[0] === k)[1].toLowerCase() + ' transitions' : o === 'how' ? { punch: 'punch zooms', roll: 'tilting', split: 'colour splits' }[k] || k : k.toLowerCase() + ' text'), rank = ['', 'mix', 'cut', 'new'], need = (r) => { if (rank.indexOf(r) > rank.indexOf(redo)) redo = r; };
    const t = String(text || '').slice(0, 300).toLowerCase().replace(/['’`]/g, '').replace(/slow[\s-]*mo(tion)?\b/g, 'slowmo').replace(/black (and|&|n) white/g, 'blackandwhite').replace(/motion blur/g, 'motionblur').replace(/build[\s-]*up/g, 'buildup').replace(/\b(do not|does not|doesnt)\b/g, 'dont').replace(/\bget rid of\b/g, 'remove').replace(/\b(by (it|them) ?(self|selves)|on (its|their) own)\b/g, 'automatic').replace(/\b(change|changes|changing) themselves\b/g, 'automatic').replace(/\bcut[\s-]+outs?\b/g, 'cutout').replace(/\btwo[\s-]+layers?\b/g, 'twolayers').replace(/\b(everything|anything|all) (but|except|besides)\b/g, 'no').replace(/\b(except|besides|other than|apart from)( for)?\b/g, ', no ').replace(/\bbut\b/g, ', but ').replace(/\btone down\b/g, 'less').replace(/\bturn (down|up)\b/g, (_m, d) => (d === 'up' ? 'more' : 'less'));
    const set = (k, v) => { P.setStory(reel, { ...reel.fx, [k]: v }); }, name = (k) => P.FX.find((f) => f[0] === k)[1], step = (v, d, lo, hi) => Math.round(P.clamp(v + d, lo, hi) * 100) / 100;
    // Only what really changed counts as done
    let seen = 0, sorted = false; const settle = (part, was) => { if (did.length > seen) { if (state() === was) same.push(...did.splice(seen)); } else if (part && !sorted) missed.push(part); seen = did.length; sorted = false; };
    const parts = t.split(/[,;!?\n+]|\.(?!\d)|\band\b|\bor\b|\balso\b|\bthen\b|&/).map((x) => x.trim()).filter(Boolean); let before = null, only = false, lyric = false;
    // Another length: the same reel longer or shorter. How far it gets depends on the clips.
    const secs = () => (c && c.song !== undefined ? P.length(reel) * P.beatMs(c.song) / 1000 : reel.want), long = (v) => { v = P.clamp(Math.round(v), 10, 120); reel.want = v; if (!c) { need('new'); return `about ${v} s long`; } reel.exact = true; const n = P.fitTo(reel, v, c.song, c.aims, P.unused(reel, c.clips, c.aims)); return `about ${n} s long${n < v - 2 ? ' (your clips have no more than that)' : n > v + 2 ? ' (it can\'t get shorter with these clips)' : ''}`; }, longer = (way) => `${way > 0 ? 'longer' : 'shorter'}: ${long(secs() * (way > 0 ? 1.4 : 0.7))}`;
    let target = null, before0 = ''; const was0 = () => before0;
    for (const whole of parts) {
      before0 = state();
      const fresh = /^but\b/.test(whole), part0 = whole.replace(/^but\b\s*/, ''), part = /\b(slowmo|slow|zoom|shak|flash)/.test(part0) && !/\b(first|second|third|last|best)\b/.test(part0) ? part0.replace(/\b(before|at|on|after|during|in|for|with) (the |every |each |a |my |all )*kills?\b/, '').trim() : part0; if (!part) continue; if (fresh) { before = null; only = false; }
      if (c) {
        const L = c.layout(), Q = I.aimed(P, target && /\b(zoom\w*|slow\w*|fast\w*|long\w*|short\w*|shak\w*|flash\w*|bigger|say)\b/.test(part) && !/\b(lyrics?|video|reel|song|sounds?|everything|all|transitions?|text)\b/.test(part) && !I.aimed(P, part, { reel: JSON.parse(JSON.stringify(reel)), L: { ...L, shots: L.shots }, T: c.T, dry: true }) ? part + target : part, { reel, L, T: c.T });
        if (Q) { did.push(...Q.did); if (Q.redo) need(Q.redo); if (Q.cant) { cant.push(...Q.cant); sorted = true; } if (Q.missed.length) { missed.push(...Q.missed); sorted = true; } settle(part, was0()); const n = /(kill \d+|the kill on .+)$/.exec(Q.did[0] || ''); target = n ? ' on ' + n[0] : null; continue; }
        const w = whole1(P, reel, part, c, set, need, long); if (w) { if (w.missed) { cant.push(w.missed); sorted = true; } else did.push(w); settle(part, was0()); target = null; continue; }
      }
      const raw = part.split(/[^a-z0-9]+/).filter(Boolean), l = raw.map(know).filter(Boolean), has = (k) => l.some((x) => x.kind === 'word' && x.k === k), topics = [...new Set(l.filter((x) => x.kind === 'topic').map((x) => x.k))], was = state(), of = (kind) => { const x = l.find((y) => y.kind === kind); return x && x.k; }, n = did.length;
      // which way: more (1), less (-1), off (-2) or on (2)
      const flip = (has('too') || /\btoo (much|many)\b/.test(part) ? -1 : 1) * (has('not') && !has('enough') ? -1 : 1); let way = 0;
      if (/\btoo (much|many)\b/.test(part)) way = -1; else if (has('enough')) way = 1; else if (/\btoo (few|little)\b/.test(part)) way = 1; else if (has('off')) way = -2; else if (has('down')) way = -1 * flip; else if (has('big') || has('long') || has('loud') || has('high')) way = flip; else if (has('small') || has('short') || has('quiet') || has('low')) way = -flip; else if (has('up')) way = 1; else if (has('on')) way = 2; else if (has('too') && !has('fast') && !has('calm')) way = -1;
      const pace = has('fast') ? flip : has('calm') ? -flip : 0, bore = /\bboring\b/.test(part), size = /\b(big|small|tiny|huge|large)/.test(part), high = /\b(high|higher|low|lower|up|down)\b/.test(part) && /high|low|move/.test(part);
      // what has a name: looks of the lyrics, transitions, kill effects, colours of the text
      const about = topics.includes('lyrics') || (lyric && !topics.length), names = l.filter((x) => x.kind === 'name').map((x) => [x.of, x.k]); for (const x of l) { if (x.kind === 'look' && x.k === 'neon' && (about || !topics.includes('colour'))) names.push(['back', 'Neon']); if (topics.includes('trans') && x.kind === 'topic' && (x.k === 'zoom' || x.k === 'flash')) names.push(['trans', x.k]); }
      const plain = !way && !pace && !has('auto') && !has('other') && !has('again'); if (has('only')) only = true; else if (!plain) only = false;
      if (plain && !only && before && (topics.length || names.length || of('set'))) way = before; else before = way && (topics.length || names.length || of('set')) ? way : null;      // "less shake and flashes"
      if (topics.includes('lyrics')) lyric = true; else if (topics.length) lyric = false;
      const ink = of('set'); if (ink && P.TINTS.includes(ink) && !names.length && (way < 0 || only)) names.push(['tint', ink]);
      const auto = has('auto') && way > -1, look = names.length ? null : of('look'), shape = of('shape');
      if (auto && (names.length || !topics.length || topics.includes('lyrics') || topics.includes('text'))) { if (!reel.fx.lyrics) set('lyrics', true); reel.fx.layer = reel.fx.backAuto = true; did.push('the lyric look is automatic'); }
      if (has('auto') && way < 0 && !names.length) { if (topics.includes('colour')) { reel.fx.inkAuto = reel.fx.lookAuto = false; did.push('colours stay the same'); } else { reel.fx.backAuto = false; did.push('the lyric look stays the same'); } settle(part, was); continue; }
      if (auto && topics.includes('colour')) { set('inkAuto', false); set('inkAuto', true); if (!topics.includes('lyrics') && !topics.includes('text')) reel.fx.lookAuto = true; did.push('colours change by themselves'); }
      if (names.length && way > -1 && !only && /\b(ugly|bad|annoying|weird|sucks?|trash|awful|horrible|terrible)\b/.test(part)) way = -2;
      if (names.length) {
        for (const [o, k] of names) {
          const v = P.cleanTaste(reel.taste)[o][k] || 0, n1 = called(o, k), put = (x) => { reel.taste = P.cleanTaste(reel.taste); reel.taste[o][k] = P.clamp(x, -3, 3); };
          if (only) (wish[o] = wish[o] || { only: [], use: [] }).only.push(k);
          else if (way === -2) { P.leaveOut(reel, o, k); did.push('no ' + n1 + ' any more'); }
          else if (way === -1) { if (v > P.NEVER) put(v - 2); did.push('less ' + n1); }
          else if (has('again')) { P.leaveOut(reel, o, k, false); did.push(n1 + ' can be used again'); }
          else if (way === 1 && /\bmore\b/.test(part)) { put(Math.max(v, -1) + 2); if (o === 'back') reel.fx.backAuto = true; did.push('more ' + n1); }
          else { const w = wish[o] = wish[o] || { only: [], use: [] }; w.use.push(k); w.auto = w.auto || auto; }
          if (o === 'trans') need(way < 0 && !only ? '' : 'mix'); sorted = true;
        }
        settle(part, was); continue;
      }
      if (auto && (!topics.length || topics.every((k) => k === 'lyrics' || k === 'text' || k === 'colour')) && !size && !high) { settle(part, was); continue; }
      if (!topics.length && lyric && !pace && (size || high) && !/\b(video|reel)\b/.test(part)) topics.push('lyrics');
      if (shape) { reel.shape = shape; did.push(P.SHAPES.find((x) => x[0] === shape)[1]); }
      if (look && way >= 0) { reel.look = look; reel.fx.lookAuto = false; did.push(P.LOOKS.find((x) => x[0] === look)[1] + ' colours'); } else if (ink && way >= 0 && !look) { const h = reel.text && reel.text.hold, was2 = reel.text && reel.text.ink; reel.text = P.inkSet(reel.text, ink); if (h) reel.text = P.cleanText({ ...reel.text, ink: { ...reel.text.ink, ...Object.fromEntries(h.map((k) => [k, was2[k] || P.INKS.find((y) => y[0] === k)[2]])) }, hold: h }); reel.fx.inkAuto = false; did.push(ink + ' text'); }
      if (topics.some((k) => k === 'impact' || k === 'swings' || k === 'riser') && topics.includes('sound')) topics.splice(topics.indexOf('sound'), 1);
      for (const k of topics) {
        if (P.cleanDose(null)[k]) {
          if (has('other') && !way) { need('mix'); did.push(k === 'trans' ? 'other transitions' : 'other effects'); continue; }
          const v = reel.dose[k], on = way || (pace && k !== 'slow' ? 0 : 1); if (k === 'slow' && !way && pace) continue;
          if (on === 2 && !reel.fx[k]) { set(k, true); did.push(name(k) + ' on'); } else if (on === -2) { set(k, false); did.push(name(k) + ' off'); } else { if (!reel.fx[k] && on > 0) set(k, true); reel.dose = P.cleanDose({ ...reel.dose, [k]: on < 0 ? v * 0.55 : v * 1.45 }); did.push((on < 0 ? 'less ' : 'more ') + { impact: 'sound on hits and kills', swings: 'sound on weapon swings', riser: 'sound before the drop', shake: 'shake', zoom: 'zoom', flash: 'flashes', slow: 'slow motion', trans: 'transitions' }[k]); } if (k === 'trans') need('mix');
        } else if (k === 'lyrics' || k === 'text') {
          const it = k === 'lyrics' ? 'lyrics' : 'text';
          if (high && k === 'lyrics' && !size) { const d = /\b(high|higher|up)\b/.test(part) ? -0.08 * flip : 0.08 * flip; reel.back = P.cleanBack({ ...reel.back, y: reel.back.y + d }); did.push('lyrics ' + (d < 0 ? 'higher' : 'lower')); }
          else if (way === -2) { if (k === 'lyrics') set('lyrics', false); else { set('text', false); } did.push(it + ' off'); }
          else if (way === 2 || (way === 1 && !size && !/bigger|enough/.test(part))) { set(k, true); did.push(it + ' on'); }
          else if (way) { if (k === 'lyrics' && reel.fx.layer) reel.back = P.cleanBack({ ...reel.back, size: reel.back.size * (way > 0 ? 1.25 : 0.8) }); else reel.text = P.cleanText({ ...reel.text, size: (reel.text.size || 1) * (way > 0 ? 1.2 : 0.83) }); did.push((way > 0 ? 'bigger ' : 'smaller ') + it); }
        } else if (k === 'sound') { if (way === -2) { for (const s of ['impact', 'swings', 'riser']) set(s, false); did.push('sounds off'); } else { if (way >= 0 && !['impact', 'swings', 'riser'].some((s) => reel.fx[s])) for (const s of ['impact', 'swings', 'riser']) set(s, true); reel.sfx = step(reel.sfx, way < 0 ? -0.3 : 0.3, 0.1, 1.5); did.push(way < 0 ? 'quieter sounds' : 'louder sounds'); } }
        else if (k === 'colour') { if (look || ink) continue; if (has('other') || way >= 0) { set('lookAuto', true); did.push('picture colours change by themselves'); } else { set('lookAuto', false); set('inkAuto', false); did.push('colours stay the same'); } }
        else if (k === 'rush') { set('rush', way < 0 || way === 0); did.push(way > 0 ? 'running isn\'t rushed' : 'rushes through the running'); need('cut'); }
        else if (k === 'effects') { if (way) { reel.power = step(reel.power, way > 0 ? 0.3 : -0.3, 0.4, 1.6); did.push(way > 0 ? 'stronger effects' : 'softer effects'); } else if (has('other')) { need('mix'); did.push('other effects'); } }
        else if (k === 'kills') { if (has('other') || has('same')) { for (const s of P.own(reel)) { const c = P.clipKey(s); reel.taste.clips[c] = P.clamp((reel.taste.clips[c] || 0) - 1.5, -3, 3); } need('new'); did.push('other kills'); } else if (way === 1 || (way === -1 && !size)) { if (c && !topics.includes('length')) { if (way > 0) { const more = P.unused(reel, c.clips, c.aims); if (!more.length) { cant.push('All your good kills are in this reel already.'); sorted = true; } else { const n1 = P.own(reel).length, sec = P.length(reel) * P.beatMs(c.song) / 1000; P.fitTo(reel, sec + 2.2 * Math.min(4, more.length), c.song, c.aims, more); did.push(`${P.own(reel).length - n1} more kills`); } } else { const n1 = P.own(reel).length; for (let j = Math.ceil(n1 / 4); j > 0 && P.own(reel).length > 2; j--) { const b = P.best(reel); P.takeOut(reel, P.own(reel).filter((s) => s !== b).sort((x, y) => x.score - y.score)[0]); } P.tidy(reel); P.place(reel); did.push(`${n1 - P.own(reel).length} fewer kills`); } } else if (!topics.includes('length')) { reel.want = P.clamp(Math.round(reel.want * (way > 0 ? 1.5 : 0.67)), 10, 120); need('new'); did.push(`${way > 0 ? 'more' : 'fewer'} kills (about ${reel.want} s)`); } } }
        else if (k === 'length') { if (/\b(long|longer|short|shorter)\b/.test(part)) { did.push(longer(way)); } }
        else if (way || !pace) { const on = way >= 0; set(k, on); did.push(name(k) + (on ? ' on' : ' off')); }
      }
      if (!topics.some((k) => k !== 'length') && did.length === n) {
        if (/\b(longer|shorter|too long|too short)\b/.test(part)) { did.push(longer(way)); }
        else if (pace) { const p = bore ? 1 : pace, was = reel.pace; reel.pace = P.clamp(was + p, -1, 1); if (reel.pace !== was) { need('cut'); did.push(p > 0 ? 'faster cuts' : 'calmer cuts'); } else { reel.power = step(reel.power, p * 0.25, 0.4, 1.6); did.push(p > 0 ? 'stronger effects (the cuts are as fast as they get)' : 'softer effects (the cuts are as calm as they get)'); } }
        else if (/\b(loud|louder|quiet|quieter)\b/.test(part)) { reel.sfx = step(reel.sfx, way < 0 ? -0.3 : 0.3, 0.1, 1.5); did.push(way < 0 ? 'quieter sounds' : 'louder sounds'); }
        else if (has('other') || has('same')) { need('mix'); did.push('another mix'); }
      }
      if (!topics.length && did.length === n && /\bbetter\b/.test(part)) { need('mix'); did.push('another mix'); }
      settle(part, was);
    }
    // "only these", "use this one"
    for (const [o, w] of Object.entries(wish)) {
      const was = state(), l = w.only.length ? w.only : w.use; seen = did.length;
      if (o === 'back' && l.length === 1 && !w.auto && !w.only.length) { P.leaveOut(reel, o, l[0], false); P.backed(reel, l[0]); reel.fx.backAuto = false; did.push('lyrics: ' + l[0]); }
      else if (w.only.length || (o === 'back' && l.length > 1)) { for (const k of P.namesOf(o)) P.leaveOut(reel, o, k, !l.includes(k)); if (o === 'back') { reel.fx.layer = reel.fx.backAuto = true; } if (o === 'tint') reel.fx.inkAuto = true; did.push('only ' + l.map((k) => called(o, k)).join(' and ')); }
      else { reel.taste = P.cleanTaste(reel.taste); for (const k of l) { reel.taste[o][k] = 3; did.push('more ' + called(o, k)); } }
      settle('', was);
    }
    return { did, same, missed, cant, redo };
  }
  const api = { tell, know }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReelTell = api;
})(typeof window !== 'undefined' ? window : globalThis);
