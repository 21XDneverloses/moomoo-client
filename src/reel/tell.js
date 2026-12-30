'use strict';
// Highlight reel: "tell it what to improve". Turns a sentence like "less shake, faster and
// other kills" into changes of the reel. Plain rules, on this computer: nothing is sent.
//   tell(P, reel, text) -> { did: [what was changed], missed: [parts it didn't understand], redo: '' | 'mix' (transitions) | 'cut' (same clips) | 'new' (other clips) }
(function (root) {
  // topic -> the words for it. The first is its name.
  const TOPICS = {
    shake: 'shake shaking shaky shakes wobble', zoom: 'zoom zooms zooming zoomed', flash: 'flash flashes flashing flashy blinding', slow: 'slowmo slomo', trans: 'transitions transition', freeze: 'freeze freezes freezing', glow: 'glow glowing bloom', spot: 'spotlight dark darkness', smooth: 'blur blurry motionblur',
    count: 'counter count', intro: 'intro beginning', replay: 'replay replays', end: 'ending outro end', lyrics: 'lyrics lyric singing words', text: 'text texts writing letters font title', sound: 'sound sounds noise noises impacts sfx', swings: 'swings swing swinging', riser: 'riser rise', bars: 'bars', colour: 'color colors colour colours', rush: 'running walking', effects: 'effects effect editing edits',
    kills: 'kills kill clips clip fights fight moments', length: 'video reel length', build: 'buildup', duel: 'camera',
  };
  const WORDS = { up: 'more mor bigger stronger harder louder add with want needs need love like increase higher longer extra lots better show use keep', down: 'less les lees fewer smaller weaker softer quieter reduce lower shorter decrease calm tone', off: 'no off remove without stop dont hate delete never disable hide kill', on: 'on enable', too: 'too', enough: 'enough', not: 'not',
    fast: 'fast faster quick quicker speed hype energetic intense crazy crazier hyper', calm: 'calmer slow slower chill relaxed relaxing smoother boring', big: 'big large huge', small: 'small tiny little', long: 'long', short: 'short', loud: 'loud', quiet: 'quiet', high: 'high', low: 'low', other: 'other bad ugly annoying weird different new another change random switch', same: 'same repetitive repeating' };
  const LOOKS = { film: 'film cinematic movie', warm: 'warm warmer', cold: 'cold colder', neon: 'neon', grey: 'grey gray blackandwhite', punchy: 'punchy colorful colourful vivid', none: 'recorded natural original' }, SHAPES = { tall: 'vertical tiktok shorts upright portrait', square: 'square', wide: 'wide widescreen horizontal youtube' }, SETS = { Gold: 'gold yellow', Ice: 'blue ice', Fire: 'red orange fire', Lime: 'green lime', Pink: 'pink', Violet: 'purple violet', White: 'white', Dark: 'black' };
  const dict = new Map(); const learn = (o, kind) => { for (const [k, l] of Object.entries(o)) for (const w of l.split(' ')) if (!dict.has(w)) dict.set(w, { kind, k }); };
  learn(TOPICS, 'topic'); learn(WORDS, 'word'); learn(LOOKS, 'look'); learn(SHAPES, 'shape'); learn(SETS, 'set');
  const SKIP = new Set('the a an it is and make made be my me i u you to of in at please pls just can could should so very really bit much many that this for when have has are was were do does get some them they there more-or-less look looks looking feel feels seem seems put go'.split(' '));
  // one letter wrong, missing, too many or two swapped; two in long words
  function apart(a, b, max) { if (Math.abs(a.length - b.length) > max) return 9; let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); r.push(v); } p2 = p; p = r; } return p[b.length]; }
  function know(w) {
    if (dict.has(w)) return dict.get(w); if (SKIP.has(w) || w.length < 4) return null; const s = w.replace(/(.)\1+/g, '$1'); let best = null, top = w.length > 7 ? 2.5 : 1.5;
    for (const [k, v] of dict) if (k.length > 3) { const n = Math.min(apart(w, k, 2), apart(s, k.replace(/(.)\1+/g, '$1'), 2)); if (n < top && k[0] === w[0]) { top = n; best = v; } } return best;
  }
  function tell(P, reel, text) {
    const did = [], missed = []; let redo = ''; const rank = ['', 'mix', 'cut', 'new'], need = (r) => { if (rank.indexOf(r) > rank.indexOf(redo)) redo = r; };
    const t = String(text || '').slice(0, 300).toLowerCase().replace(/['’`]/g, '').replace(/slow[\s-]*mo(tion)?\b/g, 'slowmo').replace(/black (and|&|n) white/g, 'blackandwhite').replace(/motion blur/g, 'motionblur').replace(/build[\s-]*up/g, 'buildup').replace(/\b(do not|does not|doesnt)\b/g, 'dont').replace(/\bget rid of\b/g, 'remove').replace(/\btone down\b/g, 'less').replace(/\bturn (down|up)\b/g, (_m, d) => (d === 'up' ? 'more' : 'less'));
    const set = (k, v) => { P.setStory(reel, { ...reel.fx, [k]: v }); }, name = (k) => P.FX.find((f) => f[0] === k)[1], step = (v, d, lo, hi) => Math.round(P.clamp(v + d, lo, hi) * 100) / 100;
    const parts = t.split(/[,.;!?\n+]|\band\b|\bbut\b|\balso\b|\bthen\b|&/).map((x) => x.trim()).filter(Boolean); let before = null;
    for (const part of parts) {
      const raw = part.split(/[^a-z0-9]+/).filter(Boolean), l = raw.map(know).filter(Boolean), has = (k) => l.some((x) => x.kind === 'word' && x.k === k), topics = [...new Set(l.filter((x) => x.kind === 'topic').map((x) => x.k))], of = (kind) => { const x = l.find((y) => y.kind === kind); return x && x.k; }, n = did.length;
      // which way: more (1), less (-1), off (-2) or on (2)
      const flip = (has('too') || /\btoo (much|many)\b/.test(part) ? -1 : 1) * (has('not') && !has('enough') ? -1 : 1); let way = 0;
      if (/\btoo (much|many)\b/.test(part)) way = -1; else if (has('enough')) way = 1; else if (/\btoo (few|little)\b/.test(part)) way = 1; else if (has('off')) way = -2; else if (has('down')) way = -1 * flip; else if (has('big') || has('long') || has('loud') || has('high')) way = flip; else if (has('small') || has('short') || has('quiet') || has('low')) way = -flip; else if (has('up')) way = 1; else if (has('on')) way = 2; else if (has('too') && !has('fast') && !has('calm')) way = -1;
      const pace = has('fast') ? flip : has('calm') ? -flip : 0, bore = /\bboring\b/.test(part), size = /\b(big|small|tiny|huge|large)/.test(part), high = /\b(high|higher|low|lower|up|down)\b/.test(part) && /high|low|move/.test(part);
      if (way === 0 && !pace && before && topics.length && !has('other')) way = before; if (/^(no|less|more)\b/.test(part)) before = way; else before = null;      // "less shake and flashes"
      const look = of('look'), shape = of('shape'), ink = of('set');
      const layer = topics.includes('lyrics') && [[/\bneon\b/, 'Neon'], [/\boutlined?\b/, 'Outline'], [/\b3d\b/, '3D'], [/\bwall\b/, 'Wall'], [/\bground\b/, 'On the ground'], [/\bstack(ed)?\b/, 'Stacked'], [/\bcut ?out\b/, 'Cut out'], [/\b(simple|plain)\b/, 'Simple'], [/\btwo layers\b/, 'Two layers']].find((x) => x[0].test(part));
      if (layer && way >= 0) { P.backed(reel, layer[1]); did.push('lyrics: ' + layer[1]); continue; }
      if (shape) { reel.shape = shape; did.push(P.SHAPES.find((x) => x[0] === shape)[1]); }
      if (look && way >= 0) { reel.look = look; reel.fx.lookAuto = false; did.push(P.LOOKS.find((x) => x[0] === look)[1] + ' colours'); } else if (ink && way >= 0 && !look) { reel.text = P.inkSet(reel.text, ink); reel.fx.inkAuto = false; did.push(ink + ' text'); }
      for (const k of topics) {
        if (P.cleanDose(null)[k]) {
          if (has('other') && !way) { need('mix'); did.push(k === 'trans' ? 'other transitions' : 'other effects'); continue; }
          const v = reel.dose[k], on = way || (pace && k !== 'slow' ? 0 : 1); if (k === 'slow' && !way && pace) continue;
          if (on === -2) { set(k, false); did.push(name(k) + ' off'); } else { if (!reel.fx[k] && on > 0) set(k, true); reel.dose = P.cleanDose({ ...reel.dose, [k]: on < 0 ? v * 0.55 : v * 1.45 }); did.push((on < 0 ? 'less ' : 'more ') + { shake: 'shake', zoom: 'zoom', flash: 'flashes', slow: 'slow motion', trans: 'transitions' }[k]); } if (k === 'trans') need('mix');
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
        else if (k === 'kills') { if (has('other') || has('same')) { for (const s of P.own(reel)) { const c = P.clipKey(s); reel.taste.clips[c] = P.clamp((reel.taste.clips[c] || 0) - 1.5, -3, 3); } need('new'); did.push('other kills'); } else if (way === 1 || (way === -1 && !size)) { if (!topics.includes('length')) { reel.want = P.clamp(Math.round(reel.want * (way > 0 ? 1.5 : 0.67)), 10, 120); need('new'); did.push(`${way > 0 ? 'more' : 'fewer'} kills (about ${reel.want} s)`); } } }
        else if (k === 'length') { if (/\b(long|longer|short|shorter)\b/.test(part)) { reel.want = P.clamp(Math.round(reel.want * (way > 0 ? 1.5 : 0.67)), 10, 120); need('new'); did.push(`${way > 0 ? 'longer' : 'shorter'} (about ${reel.want} s)`); } }
        else if (way || !pace) { const on = way >= 0; set(k, on); did.push(name(k) + (on ? ' on' : ' off')); }
      }
      if (!topics.some((k) => k !== 'length') && did.length === n) {
        if (/\b(longer|shorter|too long|too short)\b/.test(part)) { reel.want = P.clamp(Math.round(reel.want * (way > 0 ? 1.5 : 0.67)), 10, 120); need('new'); did.push(`${way > 0 ? 'longer' : 'shorter'} (about ${reel.want} s)`); }
        else if (pace) { const p = bore ? 1 : pace, was = reel.pace; reel.pace = P.clamp(was + p, -1, 1); if (reel.pace !== was) { need('cut'); did.push(p > 0 ? 'faster cuts' : 'calmer cuts'); } else { reel.power = step(reel.power, p * 0.25, 0.4, 1.6); did.push(p > 0 ? 'stronger effects (the cuts are as fast as they get)' : 'softer effects (the cuts are as calm as they get)'); } }
        else if (/\b(loud|louder|quiet|quieter)\b/.test(part)) { reel.sfx = step(reel.sfx, way < 0 ? -0.3 : 0.3, 0.1, 1.5); did.push(way < 0 ? 'quieter sounds' : 'louder sounds'); }
        else if (has('other') || has('same')) { need('mix'); did.push('another mix'); }
      }
      if (did.length === n) missed.push(part);
    }
    return { did, missed, redo };
  }
  const api = { tell, know }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReelTell = api;
})(typeof window !== 'undefined' ? window : globalThis);
