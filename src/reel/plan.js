'use strict';
// Highlight reel: the edit itself, for the reel window (preview) and the export,
// so both show the same. Time is counted in the song's beats: a shot is some
// beats before its first kill (lead), between its kills (gaps) and after its
// last one (tail). So a kill is always exactly on a beat, whatever is changed.
//   reel = { v, seed, shots: [{ clip, title, durMs, from, to, kills: [ms in the clip], lead, gaps, tail, trans,
//                               big (0 small, 1 medium, 2 full effects), score, method, streak, names: [who, one per kill], role: '' | 'intro' | 'replay' }],
//            start, end (the part of the song: numbers of its beats), drop (the beat where it gets loud, or -1), hand (you moved the song yourself),
//            taste: what you liked and didn't { how, trans, back, tint, clips: { name: -3..3, or NEVER } }, dose: { shake, zoom, flash, slow, trans: how much of it }, pace (-1 calmer .. 1 faster), sfx (how loud the sounds are),
//            fx: { every switch in FX }, power, want (seconds), look, shape, lyric, name }
// aims (from the match data of the clips, aim.js), clip id -> { at: { kill ms: [[ms, x, y] ...] } where the enemy was on the
//   screen (0..1), fight: { kill ms: ms of the first hit }, hits: [ms], swings: [ms], go, come: { kill ms: [dx, dy] } which way you moved after and before it,
//   tale: { kill ms: { low, before (your health 0..1), foes, hits, far } } }
(function (root) {
  const TRANS = [['whip', 'Whip pan'], ['zoom', 'Zoom through'], ['spin', 'Spin'], ['glitch', 'Glitch'], ['slices', 'Slices'], ['ink', 'Ink'], ['ripple', 'Ripple'], ['blade', 'Blade'], ['flash', 'Flash'], ['crossfade', 'Crossfade'], ['dip', 'Dip to black'], ['slide', 'Slide'], ['cut', 'Straight cut']];
  // (plain ones an editor asks for: never picked by itself, unless you said that you like them)
  const QUIET = ['crossfade', 'dip', 'slide'], picked = (t, taste) => !QUIET.includes(t) || num(taste && taste[t], 0) > 0;
  // key, name, group, on at first, what it does
  const FX = [
    ['scale', 'Bigger effects on better kills', 'Kills', true, 'Normal kills stay calm, multi-kills and your best kill get everything'], ['slow', 'Slow motion', 'Kills', true, ''], ['freeze', 'Freeze on the hit', 'Kills', true, 'Stops for a split second'],
    ['zoom', 'Zoom in', 'Kills', true, ''], ['shake', 'Shake', 'Kills', true, ''], ['flash', 'Flashes', 'Kills', true, ''], ['spot', 'Spotlight', 'Kills', true, 'Darkens everything but the fight on big kills'],
    ['text', 'Kill text', 'Kills', true, 'DOUBLE KILL, INSTA, the enemy\'s name'], ['count', 'Kill counter', 'Kills', true, ''], ['lyricHit', 'Lyrics hit with your kills', 'Lyrics', true, 'Kills move to a beat where a word is sung, and that word jumps with the hit'], ['vary', 'A different effect on each kill', 'Kills', true, 'Never the same effect or transition twice in a row. The drops get everything'], 
    ['follow', 'Follow the fight', 'Camera', true, 'Aims at the enemy. Needs clips with match data'], ['duel', 'Keep you and the enemy in the picture', 'Camera', true, 'The camera moves with the fight. Needs clips with match data'], ['rush', 'Rush through the running', 'Camera', true, 'Fast where nothing happens, slower on each hit. Needs clips with match data'], ['push', 'Slow push-in', 'Camera', true, 'Creeps closer before a kill'], ['pulse', 'Pulse on the beat', 'Camera', true, ''], ['ramps', 'Speed ramps', 'Camera', true, 'Fast between kills'],
    ['trans', 'Transitions', 'Look', true, ''], ['match', 'Cuts follow the action', 'Look', true, 'Cuts in the middle of a swing, whips the way you run. Needs clips with match data'], ['flow', 'Smoother slow motion', 'Look', true, 'Makes the missing pictures in between, in the saved video. Saving takes longer'], ['smooth', 'Smooth motion', 'Look', true, 'Motion blur, and softer slow motion in the saved video'], ['glow', 'Glow', 'Look', true, ''], ['lookAuto', 'Picture colours change by themselves', 'Look', false, 'Other colours for each shot'], ['bars', 'Black bars', 'Look', false, 'A wide cinema picture'], ['clean', 'Hide names, bars and chat', 'Look', true, 'Only for clips that saved a clean copy'],
    ['intro', 'Intro with your name', 'Story', true, 'A short look at your best kill, then the title'], ['smart', 'Pick the best fights', 'Story', true, 'Wins with little health, comebacks and 1 against 3 count more, dull kills less. Needs clips with match data'], ['song', 'Follow the song', 'Story', true, 'Calm parts build up, loud parts hit harder, strong kills on every drop'], ['build', 'Build up to the drop', 'Story', true, 'A moment of black and quiet before your best kill'], ['replay', 'Replay the best kill', 'Story', true, 'Again, slower and closer'], ['fill', 'Kills come back in long reels', 'Story', true, 'Only when your clips are shorter than the length you chose. They come back later, each time shown differently'], ['end', 'Kill count at the end', 'Story', true, 'Holds the last kill, then writes 7 KILLS and your name'],
    ['impact', 'Hits you can hear', 'Sound', true, 'A deep hit on each kill, small ones on your other hits'], ['swings', 'Weapon swings', 'Sound', true, 'Needs clips with match data'], ['riser', 'Rise before the drop', 'Sound', true, 'And a rush of air on transitions'],
    ['lyrics', 'Lyrics', 'Lyrics', true, 'Written from the song by itself'], ['roam', 'Lyrics move around', 'Lyrics', true, 'Another place on the screen each time'], ['inkAuto', 'Colours change by themselves', 'Ink', true, 'Another colour with each line. Picking a colour below switches it off'],
    ['layer', 'Lyrics behind the players', 'Layers', true, 'Players, trees and buildings pass in front of the words'], ['layerKill', 'Kill text behind the players', 'Layers', false, ''], ['frame', 'Clip on a blurred copy', 'Layers', false, 'The clip a little smaller, over itself'],
    ['overKeep', 'Words stay fully on the screen', 'Lyrics', true, 'Also when it zooms or shakes. Off: they move and zoom with the ground'],
    ['overPlayers', 'Players', 'Over', true, ''], ['overTraps', 'Traps', 'Over', true, ''], ['overSpikes', 'Spikes', 'Over', true, ''], ['overBuilds', 'Other buildings', 'Over', true, ''], ['overTrees', 'Trees', 'Over', true, ''], ['overBushes', 'Bushes', 'Over', true, ''], ['overStones', 'Stones and gold', 'Over', true, ''], ['overAnimals', 'Animals', 'Over', true, ''],
    ['backAuto', 'Automatic', 'Back', true, 'Changes with the song'], ['backBoth', 'Readable line in front too', 'Back', false, 'The big words behind, a small line in front'], ['backEcho', 'Stacked copies', 'Back', false, 'The line again above and below, fading out'], ['backWall', 'Wall of words', 'Back', false, 'The line all over the ground'],
    ['backDeep', '3D letters', 'Back', false, ''], ['backShade', 'Shadow on the ground', 'Back', false, ''], ['backTilt', 'Lie on the ground', 'Back', false, 'Leans away from you'],
    ['backPin', 'Move with the camera', 'Back', false, 'Goes a little with the ground'], ['backDrift', 'Drift slowly', 'Back', false, ''], ['backBeat', 'Pulse on the beat', 'Back', false, ''],
  ];
  const LOOKS = [['punchy', 'Punchy'], ['film', 'Film'], ['warm', 'Warm'], ['cold', 'Cold'], ['neon', 'Neon'], ['grey', 'Black and white'], ['none', 'As recorded']];
  const SHAPES = [['wide', 'Like your clips'], ['tall', 'Vertical 9:16 (TikTok, Shorts)'], ['square', 'Square']];
  const LYRICS = [['karaoke', 'Words light up'], ['word', 'One word at a time'], ['line', 'Whole line']];
  // The words behind the players: how their letters are filled, and ready-made mixes of the Back switches
  const FILLS = [['solid', 'Solid'], ['outline', 'Outline'], ['glass', 'See-through'], ['fade', 'Fading down'], ['neon', 'Neon'], ['cut', 'Cut out of the dark']];
  const BACKS = [['Simple', 'solid', []], ['Outline', 'outline', ['backBeat']], ['On the ground', 'solid', ['backTilt', 'backShade', 'backPin']], ['3D', 'solid', ['backDeep', 'backShade', 'backPin']], ['Neon', 'neon', ['backBeat', 'backPin']], ['Stacked', 'fade', ['backEcho', 'backDrift']], ['Wall', 'outline', ['backWall', 'backDrift']], ['Cut out', 'cut', ['backPin']], ['Two layers', 'glass', ['backBoth', 'backDrift'], { size: 1.35 }]];
  const isBack = (k) => k.startsWith('back');
  // What can pass in front of the words behind the players, in the order of aim.js KINDS
  const OVERS = ['overPlayers', 'overAnimals', 'overTraps', 'overSpikes', 'overBuilds', 'overTrees', 'overBushes', 'overStones'];
  // Show more of the lyrics, a step at a time: the whole line, less in front of it, what is hidden shines through, in front of everything. -> what was done, or '' when all of it shows
  function showMore(reel) {
    const b = reel.back = cleanBack(reel.back), fx = reel.fx, did = []; if (reel.lyric === 'word') reel.lyric = 'karaoke', did.push('the whole line shows, not one word at a time'); b.whole = true; if (!fx.layer) return did.join(', ');
    if (b.show < 0.35) { b.show = 0.35; for (const k of OVERS) fx[k] = k === 'overPlayers'; did.push('only players pass in front of the lyrics, and what they hide shines through'); } else if (b.show < 0.7) { b.show = 0.7; did.push('hidden parts of the lyrics show even more'); } else { fx.layer = false; did.push('the lyrics are in front of everything'); }
    return did.join(', ');
  }
  const cleanBack = (b) => ({ fill: pick(FILLS, b && b.fill), alpha: clamp(num(b && b.alpha, 1), 0.2, 1), size: clamp(num(b && b.size, 1), 0.5, 1.8), y: clamp(num(b && b.y, 0), -0.25, 0.4), show: clamp(num(b && b.show, 0), 0, 1), whole: !!(b && b.whole) });
  function backed(reel, name) { const s = BACKS.find((x) => x[0] === name); if (s) { for (const [k] of FX) if (isBack(k)) reel.fx[k] = s[2].includes(k); reel.fx.layer = true; const b = reel.back || {}; reel.back = cleanBack({ ...b, size: 1, ...s[3], fill: s[1] }); } return reel; }
  // Automatic: each part of the song gets a look that fits how loud it is there, never the same one twice in a row. The line on the drop is cut out of the dark, the next one big and word by word.
  const MOODS = [['Simple', 'On the ground', 'Outline', 'Two layers'], ['3D', 'Stacked', 'On the ground', 'Two layers', 'Outline'], ['Neon', 'Wall', '3D', 'Stacked']];
  const TINTS = ['Gold', 'Ice', 'Fire', 'Pink', 'Violet'];        // (not Lime: hard to read on grass)
  // One of the list for each of n things, never the same twice in a row
  // What you liked comes more often, what you didn't hardly ever. Each one draws its own number, so a new liking changes only that one.
  const TASTES = ['how', 'trans', 'back', 'tint', 'clips'], NEVER = -9, never = (t, x) => num(t && t[x], 0) <= NEVER, weight = (t, x) => (never(t, x) ? 0 : 3 ** clamp(num(t && t[x], 0), -3, 3));
  function choose(list, rnd, taste, was) { const ok = list.filter((x) => !never(taste, x)); let best = null, top = -1; for (const x of list) { const v = rnd() ** (1 / Math.max(0.01, weight(taste, x))); if ((x !== was || ok.length === 1) && (!ok.length || ok.includes(x)) && v > top) { top = v; best = x; } } return best === null ? list[0] : best; }
  function mixed(list, n, rnd, taste) { const out = []; let was = null; for (let i = 0; i < n; i++) out.push(was = choose(list, rnd, taste, was)); return out; }
  function cleanTaste(t) { const o = {}; for (const k of TASTES) { o[k] = {}; if (t && t[k] && typeof t[k] === 'object') for (const [n, v] of Object.entries(t[k]).slice(0, 400)) if (Number.isFinite(v) && v && n.length < 90 && n !== '__proto__') o[k][n] = v <= NEVER && k !== 'clips' ? NEVER : clamp(v, -3, 3); } return o; }
  const TH = typeof module !== 'undefined' && module.exports ? require('./thumb') : root.ReelThumb;
  const DOSES = ['shake', 'zoom', 'flash', 'slow', 'trans', 'impact', 'swings', 'riser'], cleanDose = (d) => Object.fromEntries(DOSES.map((k) => [k, clamp(num(d && d[k], 1), 0.25, 2)])), dose = (reel, k) => (reel.dose ? num(reel.dose[k], 1) : 1);
  const clipKey = (s) => s.clip + ':' + Math.round(s.kills[0]);
  function autoLooks(lines, seed, drop, loudAt, vary, taste) {
    const rnd = random(seed ^ 0x51ab), loud = lines.map((l) => loudAt(l.t)), lo = Math.min(...loud), span = Math.max(...loud) - lo, hit = drop < 0 ? -1 : lines.findIndex((l) => l.to > drop + 300); let was = '', mood = -1, hold = 0;
    lines.forEach((l, i) => {
      const m = span < 0.08 ? 1 : Math.min(2, Math.floor((loud[i] - lo) / span * 3)); if (hit >= 0 && (i === hit || i === hit + 1) && weight(taste, i === hit ? 'Cut out' : 'Neon') >= 1) { was = l.look = i === hit ? 'Cut out' : 'Neon'; l.word = i > hit; hold = 0; return; }
      if (hold > 0 && m === mood) { hold--; l.look = was; return; } { const free = (b) => b.filter((x) => !never(taste, x)), a = free(MOODS[m]), all = free(BACKS.map((x) => x[0])); was = l.look = choose(a.length > 1 || !all.length ? MOODS[m] : [...new Set([...a, ...all])], rnd, taste, was); } mood = m; hold = m === 2 || vary ? 0 : 1; l.word = m === 2 && rnd() < 0.3;
    });
    return lines;
  }
  // The reel as it is during a line: with the look the line got, at the size, height and strength you chose
  function during(reel, line) { if (!reel.fx.backAuto || !reel.fx.layer || !line || !line.look) return reel; const b = cleanBack(reel.back), r = backed({ ...reel, fx: { ...reel.fx }, back: b }, line.look); r.back = cleanBack({ ...r.back, size: r.back.size * b.size }); if (line.word && reel.lyric === 'karaoke' && !b.whole) r.lyric = 'word'; return r; }
  // Where the words are, each line and each word somewhere else: never where the last one was, not on you in
  // the middle, not where the enemy is on a kill, not on the kill text. busy(from, to) -> [[x, y, how near is too near]]
  const SPOTS = { wide: [[0.31, 0.2], [0.5, 0.18], [0.72, 0.26], [0.28, 0.46], [0.77, 0.5], [0.29, 0.74], [0.5, 0.8], [0.75, 0.76]], tall: [[0.5, 0.2], [0.42, 0.3], [0.58, 0.36], [0.42, 0.62], [0.58, 0.68], [0.5, 0.78]] };
  function roam(lines, seed, shape, busy) {
    const rnd = random(seed ^ 0x3c6ef), all = SPOTS[shape === 'wide' ? 'wide' : 'tall']; let last = [];
    for (const l of lines) l.spots = l.at.map((t, i) => {
      const near = busy(t, l.at[i + 1] || l.to), cost = (s) => { let c = rnd() * 0.5; last.forEach((q, n) => { const d = Math.hypot(s[0] - q[0], s[1] - q[1]); if (!n && d < 0.3) c += 4; else if (d < 0.05) c += 0.6 / n; }); for (const [x, y, r] of near) if (Math.abs(s[0] - x) < r * 1.4 && Math.abs(s[1] - y) < r) c += 1.5; return c; };
      const p = all.map((s) => [cost(s), s]).sort((a, b) => a[0] - b[0])[0][1]; last = [p, ...last].slice(0, 4); return p;
    });
    return lines;
  }
  // What a ready-made style leaves as it is: the lyrics and how they are layered
  const kept = (fx) => Object.fromEntries(Object.entries(fx).filter(([k]) => ['lyrics', 'lyricHit', 'roam', 'inkAuto', 'smart', 'match', 'flow', 'impact', 'swings', 'riser'].includes(k) || k === 'layer' || k.startsWith('over') || isBack(k)));
  // Ready-made styles: what differs from what is on at first
  const STYLES = [
    ['balanced', 'Balanced', {}, { look: 'punchy', power: 1 }], ['hype', 'Hype', {}, { look: 'neon', power: 1.45 }],
    ['cinematic', 'Cinematic', { bars: true, shake: false, flash: false, pulse: false, count: false }, { look: 'film', power: 1 }],
    ['clean', 'Clean', { shake: false, flash: false, spot: false, freeze: false, glow: false, pulse: false, text: false, count: false }, { look: 'none', power: 0.6 }],
  ];
  const fxOf = (fx) => Object.fromEntries(FX.map(([k, , , on]) => [k, fx && typeof fx[k] === 'boolean' ? fx[k] : on]));
  const pick = (list, v) => (list.some((x) => x[0] === v) ? v : list[0][0]);
  function styled(reel, name) { const s = STYLES.find((x) => x[0] === name); if (s) { setStory(reel, fxOf({ ...s[2], ...kept(reel.fx) })); Object.assign(reel, s[3]); } return reel; }
  const MAX_SHOTS = 300, LONGEST = 1200, MAX_LEAD = 16, MAX_TAIL = 16, MAX_GAP = 16, JOIN = 4500, SHOWS_LATE = 38;     // (edit.js LAG: the video shows a moment this much later)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const random = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const NO_SONG = { durMs: 120000, bpm: 120, sure: false, beats: Array.from({ length: 240 }, (_, i) => i * 500), strong: 0, energy: new Array(240).fill(1), peaks: [] };

  // ---- the good moments of the clips ----
  // Kills close together are one moment. A clip without a known kill has its middle (only when it is asked for).
  function momentsOf(c, all) {
    const kills = []; for (const k of (c.kills || []).filter((k) => k >= 0 && k <= c.durMs).sort((a, b) => a - b)) if (!kills.length || k - kills[kills.length - 1] > 250) kills.push(k);
    const groups = []; for (const k of kills) { const g = groups[groups.length - 1]; if (g && k - g[g.length - 1] < JOIN && g.length < 6) g.push(k); else groups.push([k]); }
    if (!groups.length) { if (!all || !(c.durMs > 0)) return []; groups.push([clamp(num(c.atMs, 0) || c.durMs / 2, 0, c.durMs)]); }
    const who = (k) => { const w = (c.who || []).find((x) => Math.abs(x.at - k) < 260); return w ? w.victim : kills.length === 1 ? c.victim || '' : ''; };
    return groups.map((g) => ({ clip: c.id, title: c.title, durMs: c.durMs, kills: g, names: g.map(who), method: kills.length ? c.method || '' : '', streak: c.streak || 0, none: !kills.length, score: g.length * 4 + Math.min(10, c.streak || 0) * 0.5 + ({ Insta: 3, Boost: 2, 'Boost Spike': 3, Trap: 1.5, Spike: 1 }[c.method] || 0) + (kills.length ? 0 : -5) - (c.type === 'session' ? 1 : 0) }));
  }

  const beatMs = (song) => { const b = song.beats; return b.length > 1 ? (b[b.length - 1] - b[0]) / (b.length - 1) : 500; };
  const heavy = (song, i) => ((i - song.strong) % 4 + 4) % 4 === 0;

  // How good a kill was, from the match data: more than the number of kills. -> { more (points), why (what it is called), dull }
  function taleOf(m, aim) {
    const t = aim && aim.tale && !m.none && m.kills.map((k) => aim.tale[k]).filter(Boolean); if (!t || !t.length) return { more: 0, why: '', dull: false };
    const low = Math.min(...t.map((x) => x.low)), before = Math.min(...t.map((x) => x.before)), foes = Math.max(...t.map((x) => x.foes)), dull = m.kills.length === 1 && t.every((x) => x.far > (x.hits ? 700 : 350)) && foes < 2 && low > 0.6; let more = 0;
    if (low < 0.2) more += 4; else if (low < 0.35) more += 2.5; else if (before < 0.25) more += 2.5; if (foes >= 3) more += 4; else if (foes === 2) more += 1.5; if (dull) more -= 3;
    return { more, why: foes >= 3 ? '1 V ' + foes : low < 0.2 ? 'CLUTCH' : before < 0.25 ? 'COMEBACK' : low < 0.35 ? 'CLOSE CALL' : '', dull };
  }
  // What was asked for on one kill only: how much slow motion, zoom, shake and flash it gets (1: as usual), its effect (treat), its colours (look)
  const ONE = ['slow', 'zoom', 'shake', 'flash'], HOLD = ['me', 'foe'], OWN_HOW = ['punch', 'freeze', 'shake', 'roll', 'split', 'dark'], single = (s) => ({ ...Object.fromEntries(ONE.filter((k) => Number.isFinite(s[k]) && s[k] !== 1).map((k) => [k, clamp(s[k], 0, 3)])), ...(OWN_HOW.includes(s.treat) ? { treat: s.treat } : {}), ...(LOOKS.some((x) => x[0] === s.look) ? { look: s.look } : {}), ...(s.again > 0 ? { again: clamp(Math.round(num(s.again, 1)), 1, 99) } : {}), ...(s.flip === true ? { flip: true } : {}), ...(s.plain === true ? { plain: true } : {}), ...(s.flat === true ? { flat: true } : {}), ...(HOLD.includes(s.on) ? { on: s.on } : {}), ...(Number.isFinite(s.near) && s.near !== 1 ? { near: clamp(s.near, 0.5, 4) } : {}), ...(Number.isFinite(s.stay) ? { stay: clamp(s.stay, 0, 4000) } : {}) });
  // One moment as a shot that starts `pos` beats after a heavy beat. pace: 'fast' | 'mid' | 'calm' | 'big' | 'end'; aim: aims of its clip
  function shotOf(m, beat, pos, pace, aim, rush) {
    const k = m.kills, first = k[0], last = k[k.length - 1], roomy = pace === 'big' || pace === 'end' || pace === true;
    let lead = 4 - (pos % 4); if (lead < 2) lead += 4;
    if (pace === 'fast') { lead = pos % 2 ? 1 : 2; if (lead * beat < 480) lead += 2; }
    else if ((pace === 'calm' || pace === true || lead * beat < 800) && first > (lead + 4) * beat * 0.7) lead += 4;
    while (lead > 1 && first < lead * beat * 0.45) lead--;          // hardly anything before the kill
    const gaps = []; for (let i = 1; i < k.length; i++) gaps.push(clamp(Math.round((k[i] - k[i - 1]) / (beat * 1.25)), 1, 8));
    let tail = roomy ? 4 : 2; if (tail * beat < 700) tail += 2; if (pace === 'fast' && k.length === 1) tail = beat < 420 ? 2 : 1;
    while (tail > 1 && m.durMs - last < tail * beat * 0.4) tail--;
    // no running around: it starts where the fight starts, if the match data tells
    let before = lead * beat * 1.35; const f = aim && aim.fight && aim.fight[first]; if (f != null) { before = Math.min(before, Math.max(lead * beat * 0.75, first - f + 350)); if (rush) before = Math.max(before, Math.min(first - f + 1600, lead * beat * 3.2)); }        // (rushed through: a bit of the way there, and the whole fight)
    return { clip: m.clip, title: m.title, durMs: m.durMs, kills: k.slice(), lead, gaps, tail, from: Math.max(0, first - before), to: Math.min(m.durMs, last + tail * beat * 0.8), trans: 'cut', big: 1, score: num(m.score, 0), method: m.method || '', streak: m.streak || 0, ...(m.why ? { why: m.why } : {}), ...single(m), names: k.map((_k, i) => (m.names || [])[i] || ''), ...(m.says ? { says: m.says.slice() } : {}), none: !!m.none, role: '' };
  }
  const beatsOf = (s) => s.lead + s.gaps.reduce((a, b) => a + b, 0) + s.tail;
  const length = (reel) => reel.shots.reduce((a, s) => a + beatsOf(s), 0);

  // Mostly straight cuts on the beat; a transition into the bigger moments and where the song changes.
  function mix(shots, seed, vary, taste, much = 1) {
    const rnd = random(seed), names = TRANS.map((t) => t[0]).filter((t) => t !== 'cut' && picked(t, taste) && weight(taste, t) > 0.2); let bag = [], was = '', was2 = '', since = 0;
    shots.forEach((s, i) => {
      const next = shots[i + 1]; s.trans = 'cut'; since++; if (!next || !names.length) return;
      if (!(s.role === 'intro' || next.role === 'replay' || (next.big > s.big && much > 0.6) || since > 4 / much || rnd() < 0.12 * much || (vary && (was2 === 'cut' ? much >= 1 || rnd() < much * 0.6 : rnd() < 0.12 * much * much * much)))) { was2 = 'cut'; return; }
      if (!bag.length) bag = names.map((n) => [1 - rnd() ** (1 / weight(taste, n)), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); let k = bag.findIndex((n) => n !== was); if (k < 0) k = 0; [was] = bag.splice(k, 1); s.trans = was2 = was; since = 0;
    });
  }
  // The intro and the replay came in between: still no two alike in a row
  function apart(shots, seed, taste) { const rnd = random(seed ^ 0x77), names = TRANS.map((t) => t[0]).filter((t) => t === 'cut' || (picked(t, taste) && weight(taste, t) > 0.2)); for (let i = 1; i < shots.length - 1; i++) if (shots[i].trans === shots[i - 1].trans) { const free = names.filter((n) => n !== 'cut' && n !== shots[i - 1].trans && n !== shots[i + 1].trans); shots[i].trans = free[Math.floor(rnd() * free.length)] || 'cut'; } }
  // Straight cuts in the middle of a swing: it starts in one clip and lands in the next. Whips go where you run in both.
  const SWUNG = 70;
  function matchCuts(shots, aims, beat, reelTaste) {
    let n = 0; for (let i = 0; i < shots.length - 1; i++) {
      const a = shots[i], b = shots[i + 1], A = aims[a.clip], B = aims[b.clip]; if (!A || !B || a.role || b.role) continue; const last = a.kills[a.kills.length - 1], first = b.kills[0];
      if (a.trans !== 'cut') { const g = A.go && A.go[last], c = B.come && B.come[first]; if (g && c && g[0] === c[0] && g[1] === c[1] && a.trans !== 'whip' && weight(reelTaste, 'whip') >= 1 && !(i && shots[i - 1].trans === 'whip') && shots[i + 1].trans !== 'whip') { a.trans = 'whip'; n++; } continue; }
      const near = (l, at, reach, ok) => (l || []).filter((t) => Math.abs(t + SWUNG - at) <= reach && ok(t + SWUNG)).sort((x, y) => Math.abs(x + SWUNG - at) - Math.abs(y + SWUNG - at))[0];
      const x = near(A.swings, a.to, 500, (t) => t - last > Math.max(200, a.tail * beat * 0.35) && t < a.durMs), y = near(B.swings, b.from, 600, (t) => first - t > Math.max(250, b.lead * beat * 0.45)); if (x == null || y == null) continue;
      a.to = x + SWUNG; b.from = y + SWUNG; n++;
    }
    return n;
  }
  // Kills go to the beat next to them if a word is sung there and none where they are. The cuts, the drops and kills in a row stay.
  function sing(reel, song) {
    const l = song && song.lyrics; if (!l || !l.length || !reel.fx.lyrics || !reel.fx.lyricHit) return 0; const late = num(reel.late, 0), at = []; for (const x of l) x.at.forEach((t, i) => at.push([t + late, i ? 1 : 1.4])); at.sort((a, b) => a[0] - b[0]);
    const big = new Set([reel.drop, ...(reel.fx.song ? bigDrops(song) : [])]), n = Math.max(1, reel.end - reel.start), worth = (k) => { const i = reel.start + ((k % n) + n) % n, t = song.beats[i]; if (t == null) return 0; let v = 0; for (const [w, g] of at) { if (w > t + 90) break; if (w >= t - 90) v = Math.max(v, g); } return v + (heavy(song, i) ? 0.3 : 0); };
    let pos = 0, moved = 0; for (const s of reel.shots) { const k = pos + s.lead; pos += beatsOf(s); if (s.role || s.none || s.kills.length > 1 || big.has(reel.start + k)) continue; let best = 0, top = worth(k) + 0.6; for (const d of [-1, 1]) { const v = worth(k + d); if (v > top && s.lead + d >= 1 && s.tail - d >= 1 && !big.has(reel.start + k + d)) { top = v; best = d; } } if (best && moveKill(s, 0, best)) moved++; }
    return moved;
  }
  // How loud the song is around beat i, 0..1 of its loudest part
  function loudness(song) { const e = song.energy, out = e.map((_v, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 2); k < Math.min(e.length, i + 6); k++) { s += e[k]; n++; } return s / (n || 1); }), m = Math.max(...out, 1e-9); return out.map((v) => v / m); }
  // Where the song gets loud: a heavy beat with much more after it than before. -> beat numbers, the best first
  function dropsOf(song) {
    const e = song.energy, n = Math.min(e.length, song.beats.length), sum = [0]; for (let i = 0; i < n; i++) sum.push(sum[i] + e[i]);
    const avg = (a, b) => (sum[Math.min(n, b)] - sum[Math.max(0, a)]) / Math.max(1, Math.min(n, b) - Math.max(0, a)), out = [];
    for (let i = (song.strong % 4) + 4; i <= n - 12; i += 4) { const up = avg(i, i + 8) - avg(i - 8, i), snap = avg(i, i + 2) - avg(i - 2, i); if (up > 0.1) out.push([up + 0.3 * snap + 0.35 * avg(i, i + 16), i]); }
    return out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }
  // The few that count: well apart from each other
  function bigDrops(song) { const out = []; for (const d of dropsOf(song)) if (out.length < 3 && out.every((v) => Math.abs(v - d) >= 12)) out.push(d); return out; }
  // The part of the song with the most in it, from a heavy beat on.
  function startOf(song, n) {
    const last = song.beats.length - n; let best = song.strong % 4, top = -1;
    if (last <= best) return Math.min(best, Math.max(0, song.beats.length - 8));
    const sum = [0]; for (const e of song.energy) sum.push(sum[sum.length - 1] + e);
    for (let i = best; i <= last; i += 4) { const e = (sum[i + n] - sum[i]) / n + 0.25 * ((song.energy[i + 4] || 0) - (song.energy[Math.max(0, i - 4)] || 0)) - i / song.beats.length * 0.02; if (e > top) { top = e; best = i; } }
    return best;
  }
  // Other parts of the song the reel can use, the best first and well apart from each other: loud from a drop (your best kill lands on it), or calm.
  function songParts(reel, song, calm) {
    const n = song.beats.length, len = Math.min(n, length(reel)), last = n - len, lead = before(reel), sum = [0], list = [], far = clamp(Math.round(len / 3), 8, 32); if (last < 4) return [];
    for (let i = 0; i < n; i++) sum.push(sum[i] + (song.energy[i] || 0)); const avg = (s) => (sum[s + len] - sum[s]) / len;
    if (!calm) dropsOf(song).slice(0, 24).forEach((d, i) => { const s = d - lead; if (s >= 0 && s <= last) list.push([avg(s) + 0.2 - i * 0.01, s, d]); });
    for (let s = song.strong % 4; s <= last; s += 4) list.push([calm ? -avg(s) : avg(s), s, -1]);
    const out = []; for (const [, start, drop] of list.sort((a, b) => b[0] - a[0] || a[1] - b[1])) if (out.length < 8 && out.every((x) => Math.abs(x.start - start) >= far)) out.push({ start, drop }); return out;
  }
  // how: 'other' (the next best one), 'loud', 'calm', 'begin', 'middle', 'end', { ms } or { beat }. -> true, or false when the song has no other part
  function usePart(reel, song, how) {
    const n = song.beats.length, last = Math.max(0, n - Math.min(n, length(reel))); let to = null;
    if (how === 'other' || how === 'loud' || how === 'calm') { const l = songParts(reel, song, how === 'calm'); if (!l.length) return false; const far = clamp(Math.round(length(reel) / 3), 8, 32), at = l.findIndex((x) => Math.abs(x.start - reel.start) < far); if (at >= 0 && l.length < 2) return false; to = l[(at + 1) % l.length]; }
    else if (how === 'begin') to = { start: Math.min(last, song.strong % 4), drop: -1 }; else if (how === 'end') to = { start: last, drop: -1 }; else if (how === 'middle') to = { start: last >> 1, drop: -1 };
    else { let b = how.beat; if (b === undefined) { b = song.beats.findIndex((x) => x >= how.ms - 60); if (b < 0) b = last; } to = { start: b, drop: -1 }; }
    reel.start = clamp(to.start, 0, last); reel.end = n; reel.hand = true; if (to.drop >= 0) reel.drop = to.drop; return true;
  }
  // The automatic edit. opt: { seed, want (seconds), fx, power, look, shape, lyric, name, aims, keep: the moments in this order, all of them }
  // Your best kill lands on the drop of the song. Before it the kills get better and the shots shorter; the second best is the end.
  function make(moments, song, opt) {
    song = song || NO_SONG; const rnd = random(opt.seed), beat = beatMs(song), wantBeats = Math.max(8, (opt.want || 30) * 1000 / beat), fx = fxOf(opt.fx), aims = opt.aims || {}, taste = cleanTaste(opt.taste), pace = Math.round(clamp(num(opt.pace, 0), -1, 1));
    let list = moments.slice(), hero = 0;
    if (!opt.keep) {
      list = list.map((m) => { const t = fx.smart ? taleOf(m, aims[m.clip]) : { more: 0, why: '', dull: false }; return { ...m, score: num(m.score, 0) + t.more + 2.5 * num(taste.clips[clipKey(m)], 0), why: t.why, dull: t.dull }; });
      list.sort((a, b) => b.score - a.score || (a.clip < b.clip ? -1 : 1));
      const take = []; let n = (fx.intro ? 4 : 0) + (fx.replay ? 4 : 0); for (const m of list) { if (take.length >= MAX_SHOTS - 2 || n >= wantBeats) break; if (m.dull && take.length > 3 && n > wantBeats * 0.5) continue; take.push(m); n += 4 + (m.kills.length - 1) * 2; }
      ({ list, hero } = order(take, rnd));
    } else list.forEach((m, i) => { if (num(m.score, 0) > num(list[hero].score, 0)) hero = i; });
    list = list.slice(0, MAX_SHOTS - 2); const loud = loudness(song), drops = dropsOf(song), head = fx.intro && list.length ? 4 : 0;
    const FAST = ['calm', 'mid', 'fast'], paceAt = (i, d, pos, at) => { const p = paceOf(i, d, pos, at), k = FAST.indexOf(p); return k < 0 ? (p === true && pace > 0 ? 'mid' : p) : FAST[clamp(k + pace, 0, 2)]; };
    const paceOf = (i, d, pos, at) => {
      if (i === list.length - 1) return 'end'; if (i === hero) return 'big'; if (list.length < 4) return true;
      const e = d < 0 ? 0.8 : loud[clamp(i < hero ? d - (hero - i) * 5 : d + pos - at, 0, loud.length - 1)];
      if (i < hero) return hero - i <= 2 ? 'fast' : e < 0.6 ? 'calm' : 'mid';
      return e > 0.7 && (i - hero) % 3 !== 0 ? 'fast' : e < 0.5 ? 'calm' : 'mid';
    };
    // The shots one after the other; at = how many beats in the best kill is
    const lay = (d) => { const shots = []; let pos = 0, at = 0; list.forEach((m, i) => { const s = shotOf(m, beat, pos, paceAt(i, d, pos, at), aims[m.clip], fx.rush); if (i === hero) at = pos + s.lead; shots.push(s); pos += beatsOf(s); if (i === hero && fx.replay) pos += 4; }); return { shots, at, n: pos }; };
    let best = null;
    for (let turn = 0; turn < Math.max(60, list.length) && !best && list.length; turn++) {
      for (const d of drops) { const x = lay(d); if ((x.at % 4 + 4) % 4 === 0 && d - x.at - head >= 0 && d - x.at + x.n <= song.beats.length + 4) { best = { ...x, d }; break; } }
      if (best || opt.keep || hero < 1 || !drops.length) break;
      const [m] = list.splice(0, 1); hero--; list.splice(Math.min(list.length, hero + 1), 0, m);        // the song gets loud early: fewer kills before it
    }
    let x = best || { ...lay(-1), d: -1 };
    // Where else the song gets loud: a strong kill there too. The best kill stays where it is.
    if (fx.song && x.d >= 0) {
      const at = (y) => { const l = []; let pos = 0; y.shots.forEach((s, i) => { l.push(pos + s.lead); pos += beatsOf(s) + (i === hero && fx.replay ? 4 : 0); }); return l; }, used = new Set([0, hero, list.length - 1]); let n = 0, moved = false;
      for (const d of bigDrops(song).filter((v) => Math.abs(v - x.d) > 8)) {
        const goal = d - x.d + x.at, near = () => { const l = at(x); let b = -1; l.forEach((v, i) => { if (!used.has(i) && (b < 0 || Math.abs(v - goal) < Math.abs(l[b] - goal))) b = i; }); return b; }; let i = near(); if (i < 0 || n >= 2) break;
        if (!opt.keep && !moved) { let j = i; list.forEach((m, k) => { if (!used.has(k) && k < hero === i < hero && m.score > list[j].score) j = k; }); if (j !== i) { [list[i], list[j]] = [list[j], list[i]]; const y = lay(x.d); if (y.at === x.at && y.n === x.n) { x = { ...y, d: x.d }; i = near(); } else [list[i], list[j]] = [list[j], list[i]]; } }
        const by = goal - at(x)[i], s = x.shots[i - 1], t = x.shots[i]; if (!by) { used.add(i); n++; continue; } if (Math.abs(by) > 5) continue;
        // its cut and its kill move together, the cut after it stays
        const lead = t.lead + by, tail = t.tail - by, front = s.tail + by; if (tail < 1 || tail > MAX_TAIL || (front < 1 && lead < 1) || front > MAX_TAIL) continue;
        if (front >= 1) { if (by > 0) s.to = Math.min(s.durMs, s.to + by * beat * 0.8); s.tail = front; } else t.lead = lead; if (by < 0) t.to = Math.min(t.durMs, t.to - by * beat * 0.8); t.tail = tail; used.add(i); n++; moved = true;
      }
    }
    const shots = x.shots; rank(shots, shots[hero]); mix(shots, opt.seed, fx.vary, taste.trans, cleanDose(opt.dose).trans); if (fx.match) matchCuts(shots, aims, beat, taste.trans);
    const reel = { v: 2, seed: opt.seed >>> 0, shots, start: 0, end: song.beats.length, drop: x.d, hand: false, late: Math.round(clamp(num(opt.late, 0), -1500, 1500)), text: cleanText(opt.text), back: cleanBack(opt.back), taste, dose: cleanDose(opt.dose), pace, sfx: clamp(num(opt.sfx, 1), 0, 1.5), fx: { ...fx, intro: false, replay: false, end: false }, power: num(opt.power, 1), want: opt.want || 30, exact: opt.exact === true, full: opt.full === true, ...cleanPro(opt), all: opt.all === true, look: pick(LOOKS, opt.look), shape: pick(SHAPES, opt.shape), lyric: pick(LYRICS, opt.lyric), name: String(opt.name || ''), thumb: opt.thumb ? TH.clean(opt.thumb) : null };
    reel.start = best ? x.d - x.at : startOf(song, length(reel)); setStory(reel, fx); if (fx.vary) apart(reel.shots, opt.seed, taste.trans); sing(reel, song); return reel;
  }
  // How big the effects of each shot are: full for the best, medium for the better third, small for the rest.
  // (hero: the one on the drop, if others are just as good)
  function rank(shots, hero) {
    if (!shots.length) return; const s = shots.map((x) => x.score).sort((a, b) => b - a), top = s[0], mid = s[Math.floor((s.length - 1) / 3)]; let full = 0;
    const one = hero && hero.score === top ? hero : null; for (const x of shots) x.big = x.score === top && (!one || x === one) && !full++ ? 2 : x.score >= mid && x.score > s[s.length - 1] || x.kills.length > 1 ? 1 : 0;
    if (shots.length < 4) for (const x of shots) x.big = Math.max(1, x.big);
  }
  // Best kill where the song gets loud, second best last, better and better before it; not two of a kind next to each other.
  function order(take, rnd) {
    if (take.length < 3) return { list: take.slice().reverse(), hero: Math.max(0, take.length - 1) };
    const [best, second, ...rest] = take, n = Math.ceil(rest.length * 0.55), low = rest.map((m) => [m.score + rnd() * 1.5, m]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), pre = low.slice(0, n), post = low.slice(n).map((m) => [rnd(), m]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const list = [...pre, best, ...post, second], hero = pre.length, same = (a, b) => a && b && (a.clip === b.clip || (!!a.method && a.method === b.method && a.kills.length === b.kills.length));
    for (let i = 1; i < list.length - 1; i++) if (i !== hero && same(list[i - 1], list[i])) for (let j = i + 1; j < (i < hero ? hero : list.length - 1); j++) if (!same(list[i - 1], list[j]) && !same(list[i], list[j + 1])) { [list[i], list[j]] = [list[j], list[i]]; break; }
    return { list, hero };
  }
  // ---- intro, replay and ending: shots of their own, 4 beats each, so everything else stays on its beat ----
  const best = (reel) => { let b = null; for (const s of reel.shots) if (!s.role && (!b || s.big > b.big || (s.big === b.big && s.score > b.score))) b = s; return b; };
  function setStory(reel, fx) {
    const had = { ...reel.fx }; reel.fx = fxOf(fx); const now = reel.fx, b = best(reel); if (reel.text && had.text !== now.text) delete reel.text.only; if (reel.text && !had.inkAuto && now.inkAuto) delete reel.text.hold;
    if (had.intro !== now.intro || !b) { const i = reel.shots.findIndex((s) => s.role === 'intro'); if (i >= 0) { reel.shots.splice(i, 1); reel.start += 4; } if (now.intro && b && reel.shots.length < MAX_SHOTS) { const k = b.kills[0]; reel.shots.unshift({ ...b, kills: [k], names: [b.names[0]], gaps: [], lead: 3, tail: 1, from: Math.max(0, k - 1300), to: Math.min(b.durMs, k + 160), trans: 'flash', big: 1, role: 'intro' }); reel.start = Math.max(0, reel.start - 4); } }
    if (had.replay !== now.replay || !b) { reel.shots = reel.shots.filter((s) => s.role !== 'replay'); if (now.replay && b && reel.shots.length < MAX_SHOTS) { const k = b.kills[b.kills.length - 1]; reel.shots.splice(reel.shots.indexOf(b) + 1, 0, { ...b, kills: [k], names: [b.names[b.names.length - 1]], gaps: [], lead: 2, tail: 2, from: Math.max(0, k - 480), to: Math.min(b.durMs, k + 330), trans: 'cut', big: 2, role: 'replay' }); } }
    if (had.end !== now.end) { const s = reel.shots[reel.shots.length - 1]; if (s) s.tail = clamp(s.tail + (now.end ? 4 : -4), 1, 32); }
    return reel;
  }
  const own = (reel) => reel.shots.filter((s) => !s.role);
  const momentOf = (s) => ({ clip: s.clip, title: s.title, durMs: s.durMs, kills: s.kills.slice(), score: s.score, method: s.method, streak: s.streak, names: s.names.slice(), none: s.none, says: s.says, why: s.why, ...single(s) });
  // Another order, other transitions, the same clips. The best kill and the end keep their places.
  // (what the user wrote on a kill stays with it)
  function shuffle(reel, song, seed, aims) {
    const rnd = random(seed), shots = own(reel), old = shots.map((s) => s.clip + s.from).join(), b = shots.indexOf(best(reel)), fixed = (i) => shots.length > 3 && (i === b || i === shots.length - 1); let list = shots;
    for (let i = 0; i < 8; i++) { const free = shots.filter((_s, k) => !fixed(k)).map((s) => [rnd(), s]).sort((x, y) => x[0] - y[0]).map((x) => x[1]); list = shots.map((s, k) => (fixed(k) ? s : free.shift())); if (list.length < 2 || list.map((s) => s.clip + s.from).join() !== old) break; }
    const r = make(list.map(momentOf), song, { ...reel, seed, keep: true, aims }); if (reel.hand) { r.start = reel.start; r.end = reel.end; r.hand = true; } return keepLong(r, song, aims);
  }
  // The same clips in the same order, cut to another song.
  const refit = (reel, song, aims) => { const again = reel.full || reel.exact; return keepLong(make(own(reel).filter((s) => !again || !s.again).map(momentOf), song, { ...reel, keep: true, aims }), song, aims); };

  // ---- changes by hand ----
  // Kill number k of a shot, d beats later (or earlier). The cuts around it stay where they are. -> moved
  function moveKill(s, k, d) {
    const parts = [s.lead, ...s.gaps, s.tail], n = parts[k] + d, m = parts[k + 1] - d;
    if (n < 1 || m < 1 || n > 32 || m > 32) return false;
    parts[k] = n; parts[k + 1] = m; s.lead = parts[0]; s.tail = parts.pop(); s.gaps = parts.slice(1); return true;
  }
  // d more beats at the start / end of a shot, at the speed it has there.
  function trim(s, side, d, beat) {
    const front = side === 'from', have = front ? s.lead : s.tail, n = clamp(have + d, 1, front ? MAX_LEAD : MAX_TAIL); if (n === have) return false;
    const edge = front ? s.kills[0] : s.kills[s.kills.length - 1], used = Math.abs(edge - s[side]), room = front ? edge : s.durMs - edge;
    if (n > have && room - used < beat * 0.25) return false;            // the clip has no more
    const speed = Math.max(0.3, used / (have * beat)), src = Math.min(room, n * beat * speed);
    s[front ? 'lead' : 'tail'] = n; s[side] = front ? edge - src : edge + src; return true;
  }

  // Moments that aren't in the reel yet, the best first
  function unused(reel, clips, aims) { const has = new Set(own(reel).map(clipKey)); return (clips || []).flatMap((c) => momentsOf(c, reel.all === true && c.type !== 'death')).filter((m) => !has.has(clipKey(m))).map((m) => ({ ...m, score: num(m.score, 0) + (reel.fx.smart ? taleOf(m, aims && aims[m.clip]).more : 0) })).sort((a, b) => b.score - a.score); }
  // The replay stays behind the best kill, whatever moved or went
  function tidy(reel) { if (reel.fx.replay) { setStory(reel, { ...reel.fx, replay: false }); setStory(reel, { ...reel.fx, replay: true }); } }
  const before = (reel) => { const b = best(reel); let at = 0; for (const s of reel.shots) { if (s === b) return at + s.lead; at += beatsOf(s); } return at; };
  // The best kill back on the drop, after something before it got longer or shorter
  function place(reel) { if (!reel.hand && reel.drop >= 0 && best(reel) && reel.drop - before(reel) >= 0) reel.start = reel.drop - before(reel); }
  function takeOut(reel, s) { const i = reel.shots.indexOf(s); if (i < 0) return; reel.all = false; reel.shots.splice(i, 1); if (reel.fx.end && i === reel.shots.length && i) reel.shots[i - 1].tail = Math.min(MAX_TAIL, reel.shots[i - 1].tail + 4); }
  // The same reel, as close to that many seconds as the clips allow: first shorter or longer shots, then fewer or more of them. -> how long it is now
  // (reel.all: every clip stays in, each one gets shorter instead, down to 2 beats)
  // A whole song, or another length your clips alone don't reach. Shots are put in four beats at a time, so every kill keeps its beat:
  // the unused fights first, then longer shots, then the kills again, far from the last time and shown in another way. The best one stays on the drop.
  const AGAIN = [{ treat: 'punch', near: 1.25 }, { treat: 'dark', look: 'grey' }, { treat: 'split', flip: true }, { treat: 'roll', slow: 1.5 }, { treat: 'shake', look: 'cold' }, { treat: 'freeze', near: 1.35, flip: true }, { treat: 'punch', look: 'neon' }, { treat: 'dark', slow: 1.7, near: 1.2 }];
  function fillUp(reel, goal, song, aims, more) {
    const beat = beatMs(song), nb = song.beats.length, all = own(reel); if (!all.length) return 0; const rnd = random(reel.seed ^ 0x51f7), over = (s) => (reel.fx.end && s === reel.shots[reel.shots.length - 1] ? 4 : 0), size = (s) => beatsOf(s) - over(s), cap = [12, 8, 4][clamp(reel.pace, -1, 1) + 1], hero = best(reel), dropped = !reel.hand && reel.drop >= 0;
    // how much goes before the best kill: all of the song before its drop, if it is the whole song
    const ahead = () => before(reel), head = dropped ? clamp(reel.full ? reel.drop : Math.round(ahead() * goal / Math.max(1, length(reel))), Math.min(reel.drop, Math.max(0, reel.drop + goal - nb)), reel.drop) : -1, left = (front) => (head < 0 ? goal - length(reel) : front ? head - ahead() : goal - head - (length(reel) - ahead()));
    const front = (s) => reel.shots.indexOf(s) < reel.shots.indexOf(hero), side = () => (head < 0 ? false : left(true) >= 4 && left(true) >= left(false));
    // where a fight goes: as far from the same one as it gets, never first, last, or between the best kill and its replay
    const slot = (key, f) => { const h = reel.shots.indexOf(hero), n = reel.shots.length; let at = -1, top = -1; for (let i = 1; i < n; i++) { const p = reel.shots[i - 1], q = reel.shots[i]; if (p.role === 'intro' || q.role === 'replay' || (head >= 0 && (f ? i > h : i <= h))) continue; let far = 9; for (let k = 1; k < 9; k++) { const a = reel.shots[i - k], b = reel.shots[i + k - 1]; if ((a && clipKey(a) === key) || (b && clipKey(b) === key)) { far = k; break; } } const v = far + rnd() * 0.9; if (v > top) { top = v; at = i; } } return [at, top]; };
    const put = (m, x) => {
      const f = side(); if (left(f) < 4) return false; const key = clipKey(m); let [at, far] = slot(key, f); if (at < 0 && f) at = reel.shots.findIndex((y) => !y.role); if (at < 0 && !f) at = reel.shots.length; if (at < 0 || (x.again && far < 2 && all.length > 2)) return false;
      const s = Object.assign(shotOf({ ...m, ...x }, beat, 0, 'mid', aims && aims[m.clip], reel.fx.rush), { trans: 'cut', big: x.again ? Math.min(1, m.big === undefined ? 1 : m.big) : 1 });
      // four beats (or eight), its first kill on a heavy one
      const inner = s.gaps.reduce((a, b) => a + b, 0); let want = Math.max(4, Math.ceil((inner + 2) / 4) * 4); if (want > left(f)) { s.gaps = s.gaps.map(() => 1); want = Math.max(4, Math.ceil((s.gaps.length + 2) / 4) * 4); if (want > left(f)) return false; }
      const pos = reel.shots.slice(0, at).reduce((a, y) => a + beatsOf(y), 0) + (dropped ? reel.drop - ahead() : reel.start) - song.strong, rest = want - s.gaps.reduce((a, b) => a + b, 0), lead = ((-pos % 4) + 4) % 4, l0 = clamp(lead || Math.min(4, rest - 1), 1, rest - 1), k0 = s.kills[0], k1 = s.kills[s.kills.length - 1];
      s.lead = l0; s.tail = rest - l0; s.from = Math.max(0, Math.max(s.from, k0 - l0 * beat * 1.6)); s.to = Math.min(s.durMs, k1 + s.tail * beat * 0.9); const z = reel.shots[reel.shots.length - 1]; if (at === reel.shots.length && reel.fx.end) { z.tail = Math.max(1, z.tail - 4); s.tail += 4; } reel.shots.splice(at, 0, s); return true;
    };
    for (const m of more || []) if (!put(m, {})) break;
    // longer: whole fours before or after the kill, as far as the clip goes
    const stuck = new Set(); for (let turn = 0; turn < 2000; turn++) {
      const s = own(reel).filter((y) => !stuck.has(y) && size(y) + 4 <= cap && left(front(y) || y === hero) >= 4).sort((a, b) => size(a) - size(b))[0]; if (!s) break; const was = JSON.stringify(s), ways = s === hero ? (left(true) >= 4 ? ['from'] : []).concat(left(false) >= 4 ? ['to'] : []) : s.lead <= s.tail - over(s) ? ['from', 'to'] : ['to', 'from']; let ok = false;
      for (const w of ways) { let n = 0; while (n < 4 && trim(s, w, 1, beat)) n++; if (n === 4) { ok = true; break; } const o = JSON.parse(was); s.lead = o.lead; s.tail = o.tail; s.from = o.from; s.to = o.to; } if (!ok) stuck.add(s);
    }
    // the kills again, in rounds, the good ones a little more often
    let back = 0; if (reel.fx.fill) { const src = own(reel).filter((s) => !s.again).sort((a, b) => b.score - a.score).map((s) => ({ ...momentOf(s), big: s.big })), times = new Map(); for (let round = 1, dry = 0; round < 60 && dry < 2 && src.length; round++) { let n = 0; for (const [i, m] of (round % 2 ? src : src.slice(0, Math.max(1, Math.ceil(src.length * 0.7)))).entries()) { const k = clipKey(m), t = (times.get(k) || 0) + 1, { says, treat, look, near, flip, slow, ...plain } = m; if (put({ ...plain, score: Math.min(...src.map((x) => x.score)) - t }, { ...AGAIN[(i + round * 3) % AGAIN.length], again: t })) { times.set(k, t); n++; back++; } } dry = n ? 0 : dry + 1; } }
    // what is left is less than four beats: at the very start and the very end, where it moves no kill
    const first = own(reel)[0], end = reel.shots[reel.shots.length - 1]; if (dropped && first !== hero) for (let n = left(true); n > 0 && n < 4; n--) if (!trim(first, 'from', 1, beat)) first.lead++; if (end !== hero || !dropped) for (let n = Math.min(goal - length(reel), left(false)); n > 0 && n < 4; n--) if (!trim(end, 'to', 1, beat)) end.tail++; if (reel.fx.trans) { const fresh = reel.shots.filter((s) => !s.role); mix(reel.shots, reel.seed, reel.fx.vary, reel.taste.trans, cleanDose(reel.dose).trans); if (fresh.length && end) end.trans = 'cut'; if (reel.fx.match) matchCuts(reel.shots, aims || {}, beat, reel.taste.trans); }
    place(reel); return back;
  }
  // How long the reel is asked to be, in beats
  const goalOf = (reel, song) => (reel.full && song ? Math.max(8, song.beats.length - (reel.hand ? reel.start : reel.drop >= 0 ? reel.drop % 4 : 0)) : Math.max(4, Math.round(reel.want * 1000 / beatMs(song || NO_SONG))));
  // After another edit: as long as it was asked for
  function keepLong(reel, song, aims) { const g = goalOf(reel, song); if (own(reel).length && (reel.full || (reel.exact && length(reel) < g * 0.85))) fitTo(reel, g * beatMs(song || NO_SONG) / 1000, song || NO_SONG, aims, []); return reel; }
  const comeBack = (reel) => own(reel).filter((s) => s.again).length;
  function fitTo(reel, secs, song, aims, more) {
    if (length(reel) > secs * 1000 / beatMs(song) + 1 && own(reel).some((s) => s.again)) { const b = best(reel); for (const s of own(reel)) if (s.again && s !== b && length(reel) > secs * 1000 / beatMs(song) + 1) { const a = reel.all; takeOut(reel, s); reel.all = a; } tidy(reel); }
    const beat = beatMs(song), goal = Math.max(8, Math.round(secs * 1000 / beat)), len = () => length(reel), last = () => reel.shots[reel.shots.length - 1], size = (s) => beatsOf(s) - s.gaps.reduce((a, b) => a + b, 0) - (reel.fx.end && s === last() ? 4 : 0);
    const shave = (least) => { while (len() > goal) { const l = own(reel).filter((s) => size(s) > least).sort((a, b) => size(b) - size(a)); if (!l.some((s) => trim(s, size(s) - s.lead > s.lead || s.lead < 3 ? 'to' : 'from', -1, beat) || trim(s, 'to', -1, beat) || trim(s, 'from', -1, beat))) break; } };
    if (reel.all) {
      for (const m of more || []) { if (reel.shots.length >= MAX_SHOTS) break; const s = shotOf(m, beat, 0, 'mid', aims && aims[m.clip], reel.fx.rush); s.trans = 'cut'; reel.shots.splice(Math.max(1, reel.shots.length - 1), 0, s); } tidy(reel);
      const off = (k) => { if (len() > goal && reel.fx[k]) setStory(reel, { ...reel.fx, [k]: false }); }; shave(4); off('replay'); shave(3); off('intro'); if (len() > goal) for (const s of own(reel)) s.gaps = s.gaps.map((g) => Math.min(g, 2)); shave(2); off('end'); shave(2); if (len() > goal) for (const s of own(reel)) s.gaps = s.gaps.map(() => 1);
      while (len() > goal) { const b = best(reel), l = own(reel).filter((s) => s !== b && own(reel).some((x) => x !== s && x.clip === s.clip)).sort((x, y) => x.score - y.score)[0]; if (!l) break; takeOut(reel, l); reel.all = true; }       // a clip with several fights keeps its best one
    }
    if (!reel.all) shave(4); while (!reel.all && len() > goal + 1 && own(reel).length > 2) { const b = best(reel), l = own(reel).filter((s) => s !== b); takeOut(reel, l.sort((x, y) => (x === last()) - (y === last()) || x.score - y.score)[0]); }
    if (!reel.all) tidy(reel); if (!reel.all && len() > goal + 1 && reel.fx.replay) setStory(reel, { ...reel.fx, replay: false }); if (!reel.all && len() > goal + 1 && reel.fx.intro) setStory(reel, { ...reel.fx, intro: false }); if (!reel.all) shave(3);
    if (!reel.all) for (const m of more || []) { if (goal - len() < 4 || reel.shots.length >= MAX_SHOTS) break; const s = shotOf(m, beat, 0, 'mid', aims && aims[m.clip], reel.fx.rush); s.trans = 'cut'; reel.shots.splice(Math.max(1, reel.shots.length - 1), 0, s); tidy(reel); }
    if (goal - len() >= 8 && (reel.full || reel.fx.fill || goal > len() * 1.4)) { const has = new Set(own(reel).map(clipKey)); fillUp(reel, goal, song, aims, (more || []).filter((m) => !has.has(clipKey(m)))); }
    const room = (s) => reel.hand || reel.drop < 0 || reel.shots.indexOf(s) > reel.shots.indexOf(best(reel)) || before(reel) < reel.drop, stuck = new Set();
    while (len() < goal) { const s = own(reel).filter((x) => !stuck.has(x) && size(x) < 14 && beatsOf(x) - x.lead < MAX_TAIL).sort((a, b) => size(a) - size(b))[0]; if (!s) break; const lead = s === best(reel) ? before(reel) < reel.drop || reel.drop < 0 || reel.hand : true; if (!room(s) || !((s.lead > s.tail || !lead ? false : trim(s, 'from', 1, beat)) || trim(s, 'to', 1, beat) || (lead && trim(s, 'from', 1, beat)))) stuck.add(s); }
    place(reel); return Math.round(len() * beat / 1000);
  }

  // Every shot about that many beats (its kills keep their beats)
  function sizeAll(reel, beats, song) {
    const beat = beatMs(song), l = own(reel), over = (s) => (reel.fx.end && s === reel.shots[reel.shots.length - 1] ? 4 : 0);
    for (const s of l) { const now = () => beatsOf(s) - over(s); let n = 0; while (now() > beats && n++ < 40) if (!(s.tail - over(s) > s.lead ? trim(s, 'to', -1, beat) || trim(s, 'from', -1, beat) : trim(s, 'from', -1, beat) || trim(s, 'to', -1, beat))) break; if (now() > beats) s.gaps = s.gaps.map(() => 1); while (now() < beats && n++ < 80) if (!(s.lead <= s.tail - over(s) ? trim(s, 'from', 1, beat) || trim(s, 'to', 1, beat) : trim(s, 'to', 1, beat) || trim(s, 'from', 1, beat))) break; }
    tidy(reel); place(reel); return length(reel) * beat / 1000;
  }
  // The fights in another order. The intro stays first, the ending last, the replay behind the best kill.
  function reorder(reel, list) {
    const over = reel.fx.end ? 4 : 0, last = reel.shots[reel.shots.length - 1]; if (over && last && !last.role) last.tail = Math.max(1, last.tail - over);
    const intro = reel.shots.filter((s) => s.role === 'intro'), replay = reel.shots.filter((s) => s.role === 'replay'); reel.shots = [...intro, ...list, ...replay]; if (replay.length) { reel.shots = [...intro, ...list]; const b = best(reel); reel.shots.splice(reel.shots.indexOf(b) + 1, 0, ...replay); }
    if (over && reel.shots.length) reel.shots[reel.shots.length - 1].tail += over; place(reel);
  }

  // ---- when is what shown ----
  // The song's part again and again if the reel is longer: beat number k of the reel in ms (and in the song).
  function clock(reel, song) {
    song = song || NO_SONG; const b = song.beats, a = clamp(reel.start, 0, Math.max(0, b.length - 2)), z = clamp(reel.end, a + 1, b.length), beat = beatMs(song);
    const n = z - a, end = z < b.length ? b[z] : b[z - 1] + beat, loop = end - b[a];
    return { from: b[a], loop, n, at: (k) => Math.floor(k / n) * loop + b[a + ((k % n) + n) % n] - b[a] };
  }
  function layout(reel, song, aims) {
    const c = clock(reel, song), out = []; let pos = 0; song = song || NO_SONG;
    reel.shots.forEach((s, i) => {
      const t0 = c.at(pos), kills = []; let at = pos + s.lead; s.kills.forEach((src, k) => { if (k) at += s.gaps[k - 1]; kills.push({ t: c.at(at), src, beat: at, k }); });
      const end = at + s.tail; out.push({ i, shot: s, pos, end, t0, t1: c.at(end), kills, big: reel.fx.scale ? s.big : 1, aim: (aims && aims[s.clip]) || null }); pos = end;
    });
    // around each cut both shots are seen: never as far as a kill
    out.forEach((x, i) => { const y = out[i + 1]; x.over = y && reel.fx.trans && x.shot.trans !== 'cut' ? Math.min(reel.over || 230, 0.45 * (x.t1 - x.kills[x.kills.length - 1].t), 0.45 * (y.kills[0].t - y.t0)) : 0; });
    // the best kill is on the drop: just before it, black and quiet
    let drop = -1; const beat = beatMs(song); if (reel.fx.build && reel.drop >= 0) { const x = out.find((q) => !q.shot.role && q.i > 0 && q.kills[0].beat + reel.start === reel.drop); if (x) { drop = x.kills[0].t; x.drop = true; out[x.i - 1].over = 0; } }
    const total = out.length ? out[out.length - 1].t1 : 0, strong = [], ticks = []; for (let k = 0; k < pos; k++) ticks.push(c.at(k)); for (let k = 0; k < pos; k++) if (heavy(song, reel.start + k % c.n)) strong.push(c.at(k));
    const loud = loudness(song), all = [], here = (t) => { let a = 0, b = ticks.length; while (a < b) { const m = (a + b) >> 1; if (ticks[m] <= t) a = m + 1; else b = m; } return Math.max(0, a - 1); }, level = (k) => loud[Math.min(loud.length - 1, reel.start + k % c.n)] || 0;
    // how loud each beat of the reel is, 0 (its calmest) .. 1
    const lv = ticks.map((_t, k) => level(k)), lo = Math.min(...lv), hi = Math.max(...lv); for (let k = 0; k < lv.length; k++) lv[k] = hi - lo < 0.08 ? 0.5 : (lv[k] - lo) / (hi - lo);
    // kills on a drop of the song get everything; before them it builds up
    const peaks = []; if (reel.fx.song) { const ds = bigDrops(song); for (const x of out) if (!x.shot.role && !x.shot.none && x.i > 0) { const q = x.kills[0], b = q.beat + reel.start; if ((x.drop || (ds.includes(b) && b !== reel.drop)) && (!peaks.length || q.t - peaks[peaks.length - 1] > 8 * beat)) { peaks.push(q.t); x.peak = true; if (reel.fx.scale) x.big = 2; } } }
    { const rnd = random(reel.seed ^ 0x2f1), looks = mixed(['punchy', 'film', 'warm', 'cold', 'neon'], out.length, rnd); let was = ''; for (const x of out) { x.look = looks[x.i]; x.slow = dose(reel, 'slow') * num(x.shot.slow, 1); if (reel.fx.rush && x.aim && x.aim.hits && x.aim.hits.length) x.warp = warps(x); for (const q of x.kills) { const full = x.big === 2 || x.shot.role === 'replay', pick1 = choose(Object.keys(TREATS).filter((n) => n !== 'all'), rnd, reel.taste && reel.taste.how, was); q.how = reel.fx.vary && x.shot.role !== 'intro' ? (was = full ? 'all' : pick1) : 'all'; if (x.shot.treat && x.shot.role !== 'intro') q.how = x.shot.treat; } } }
 for (const x of out) if (!x.shot.role && !x.shot.none && !x.shot.again) for (const q of x.kills) all.push(q.t);
    const lines = autoLooks(lyricsAt(song, c, total, num(reel.late, 0)), reel.seed, drop, (t) => level(here(t)), reel.fx.vary, reel.taste && reel.taste.back), when = lines.length ? lines.map((l) => l.t) : out.map((x) => x.t0), busy = (a, b) => out.flatMap((x) => (x.shot.none ? [] : x.kills.filter((q) => q.t < b && q.t > a - 700).flatMap((q) => { const f = foeAt(x, q, x.shot.kills[q.k]), l = reel.fx.text ? [[0.5, reel.fx.layer ? 0.75 : 0.22, 0.13]] : []; if (f) l.push([f[0], f[1], 0.16]); return l; }))), tints = mixed(TINTS, when.length, random(reel.seed ^ 0x9c3), reel.taste && reel.taste.tint).map((name, i) => ({ t: when[i], name }));
    if (reel.fx.roam && lines.length) roam(lines, reel.seed, reel.shape, busy);
    return { hits: out.flatMap((x) => (x.shot.role || x.shot.none ? [] : x.kills.map((q) => q.t))), tints, peaks, level: (t) => { const k = here(t), a = lv[k] || 0, b = lv[Math.min(lv.length - 1, k + 1)] || a, d = (ticks[k + 1] || total) - ticks[k]; return a + (b - a) * clamp((t - ticks[k]) / (d || 1), 0, 1); }, shots: out, total, beats: pos, from: c.from, loop: c.loop, repeats: out.length ? Math.max(0, Math.ceil(total / c.loop - 1e-6) - 1) : 0, at: c.at, beat, drop, strong, ticks, kills: all, lyrics: lines };
  }
  // ---- lyrics: [{ t, to, text, at }] in the reel's time, again when the song's part plays again ----
  function lyricsAt(song, c, total, late = 0) {
    const out = []; if (!total) return out;
    for (let r = 0; r * c.loop < total; r++) for (const x of (song && song.lyrics) || []) {
      const t = x.t + late - c.from, to = x.to + late - c.from, o = r * c.loop; if (to <= 80 || t >= c.loop - 80) continue;
      const a = o + Math.max(0, t), z = Math.min(total, o + Math.min(c.loop, to)); if (z - a > 80) out.push({ t: a, to: z, text: x.text, at: x.at.map((v) => o + v + late - c.from) });
    }
    return out;
  }
  // Another text for a line: each word keeps its time if there are as many, else they are spread out.
  function reword(x, text) { const w = String(text).replace(/[\u0000-\u001f\s]+/g, ' ').trim().slice(0, 160).split(' ').filter(Boolean); return { t: x.t, to: x.to, text: w.join(' '), at: w.length === x.at.length ? x.at : w.map((_w, i) => Math.round(x.t + (x.to - x.t) * 0.85 * i / w.length)) }; }
  // Lyrics that came from a page or a file: only lines that make sense
  function cleanLyrics(l) {
    if (!Array.isArray(l)) return null; const out = [];
    for (const x of l.slice(0, 2000)) { if (!x || !Number.isFinite(x.t) || !Number.isFinite(x.to) || !(x.to > x.t) || typeof x.text !== 'string' || !Array.isArray(x.at)) continue; const y = reword({ t: x.t, to: x.to, at: x.at.slice(0, 80).map(Number) }, x.text); if (y.text && y.at.every(Number.isFinite)) out.push(y); }
    return out.sort((a, b) => a.t - b.t);
  }
  const FREEZE_AT = 50, freezeOf = (x) => [55, 95, 170][x.big], POW = [0.45, 0.85, 1.25];
  // What each kind of effect does more or less of: zoom, shake, flash, colour split, freeze, roll (the picture tips over), dark (spotlight)
  const TREATS = { all: { zoom: 1, shake: 1, flash: 1, split: 1, freeze: 1, roll: 0, dark: 0 }, punch: { zoom: 1.7, shake: 0.4, flash: 0, split: 0, freeze: 0, roll: 0, dark: 0 }, freeze: { zoom: 0.7, shake: 0, flash: 1.3, split: 0, freeze: 1.9, roll: 0, dark: 0 }, shake: { zoom: 0.5, shake: 1.9, flash: 0, split: 1, freeze: 0.5, roll: 0, dark: 0 }, roll: { zoom: 1.2, shake: 0.2, flash: 0, split: 0, freeze: 0.6, roll: 1, dark: 0 }, split: { zoom: 0.8, shake: 0.6, flash: 0.5, split: 3, freeze: 0.8, roll: 0, dark: 0 }, dark: { zoom: 1.1, shake: 0.2, flash: 0, split: 0, freeze: 0.8, roll: 0, dark: 1 } };
  const NONE = { zoom: 0, shake: 0, flash: 0, split: 0, freeze: 0, roll: 0, dark: 0 }, how = (q) => TREATS[q && q.how] || TREATS.all;
  // Rushing: between two fixed moments of a shot, time goes to where something happens. A table for each such part: how much of the time has gone by at each 25 ms of the clip.
  const RUSH = 4.5, GRAIN = 25;
  function warps(x) {
    const s = x.shot, at = [s.from, ...x.kills.map((q) => q.src), s.to], when = [x.t0, ...x.kills.map((q) => q.t), x.t1], hits = [...x.aim.hits, ...x.kills.map((q) => q.src)]; if (!x.aim.hits.some((h) => h > s.from && h < s.to)) return null;
    return at.slice(1).map((b, i) => { const a = at[i], n = Math.max(1, Math.ceil((b - a) / GRAIN)), l = [0], close = []; for (let k = 0; k < n; k++) { const p = a + (b - a) * (k + 0.5) / n; let near = 0; for (const h of hits) { const d = p - h; near = Math.max(near, 1 - ease((d < 0 ? -d - 120 : d - 200) / 260)); } close.push(near); }
      // as fast as RUSH, but never so that the hits crawl: at least half speed
      const mean = close.reduce((p, v) => p + v, 0) / n, avg = (b - a) / Math.max(1, when[i + 1] - when[i]), low = mean > 0.98 ? 1 : clamp((0.55 / Math.max(0.05, avg) - mean) / (1 - mean), 1 / RUSH, 1); for (const v of close) l.push(l[l.length - 1] + low + (1 - low) * v); return l; });
  }
  function warped(l, u) { if (u <= 0) return 0; if (u >= 1) return 1; const n = l.length - 1, w = u * l[n]; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (l[m] <= w) a = m; else b = m; } return (a + (w - l[a]) / (l[a + 1] - l[a])) / n; }
  // The moment of the clip that shot x shows at T: ramps are smooth curves between the cut and each kill.
  function srcAt(x, T, fx) {
    const role = x.shot.role || (x.shot.flat ? 'flat' : ''), edge = role ? 1 : fx.ramps ? 1.7 : 1, soft = fx.slow ? clamp(1 - (1 - [0.8, 0.5, 0.3][x.big]) * num(x.slow, 1), 0.12, 1) : fx.ramps ? 0.7 : 1, kill = role === 'replay' ? 0.8 : role === 'flat' ? 1 : soft, K = [{ t: x.t0, src: x.shot.from, m: edge }, ...x.kills.map((k) => ({ ...k, m: kill, kill: true })), { t: x.t1, src: x.shot.to, m: edge }];
    let v; const first = K[0], last = K[K.length - 1];
    if (T <= first.t) v = first.src - (first.t - T) * Math.min(3, edge * (K[1].src - first.src) / (K[1].t - first.t));
    else if (T >= last.t) v = last.src + (T - last.t) * Math.min(3, edge * (last.src - K[K.length - 2].src) / (last.t - K[K.length - 2].t));
    else {
      let i = 0; while (T > K[i + 1].t) i++; const a = K[i], b = K[i + 1]; let t = T;
      if (x.shot.stay === undefined ? fx.freeze && a.kill && role !== 'replay' && role !== 'flat' : a.kill && x.shot.stay) { const f = Math.min(x.shot.stay === undefined ? freezeOf(x) * how(a).freeze : x.shot.stay, (b.t - a.t - FREEZE_AT) * (x.shot.stay === undefined ? 0.4 : 0.85)), s = a.t + FREEZE_AT; if (f > 0 && T > s) t = T < s + f ? s : s + (T - s - f) * (b.t - s) / (b.t - s - f); }        // stands still, then catches up
      const u = (t - a.t) / (b.t - a.t), u2 = u * u, u3 = u2 * u; const h = (u3 - 2 * u2 + u) * a.m + (3 * u2 - 2 * u3) + (u3 - u2) * b.m; v = a.src + (b.src - a.src) * (fx.rush && x.warp && !role ? warped(x.warp[i], h) : h);
    }
    return clamp(v, 0, x.shot.durMs);
  }
  // When the reel shows moment src of shot x (srcAt never runs back)
  function whenAt(x, src, fx) { let a = x.t0, b = x.t1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (srcAt(x, m, fx) < src) a = m; else b = m; } return b; }
  // Where the enemy of kill q is on the recorded screen at moment src of the clip: [x, y], or null
  function foeAt(x, q, src) {
    const l = x.aim && q && x.aim.at && x.aim.at[q.src]; if (!l || !l.length) return null; if (src <= l[0][0]) return [l[0][1], l[0][2]];
    for (let i = 1; i < l.length; i++) if (l[i][0] >= src) { const a = l[i - 1], b = l[i], f = (src - a[0]) / Math.max(1, b[0] - a[0]); return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
    const e = l[l.length - 1]; return [e[1], e[2]];
  }
  // The camera on shot x at T: { x, y (its middle, 0..1 of the recording), z, foe }
  const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  // ms since the last of these moments
  function since(list, T) { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m] <= T + 5) a = m + 1; else b = m; } return a ? Math.max(0, T - list[a - 1]) : Infinity; }
  // How strong the effects are at T: with the song
  const strength = (L, reel, T) => clamp(num(reel.power, 1), 0.4, 1.6) * (reel.fx.song ? 0.7 + 0.45 * L.level(T) : 1);
  // 0..1 in the eight beats before a kill that is on a drop
  function rising(L, reel, T) { if (!reel.fx.song) return 0; const t = L.peaks.find((p) => p > T); return t ? clamp(1 - (t - T) / (8 * L.beat), 0, 1) : 0; }
  function camera(L, reel, x, T) {
    const fx = reel.fx, k = strength(L, reel, T) * POW[x.big], replay = x.shot.role === 'replay'; let hit = null, next = null; for (const q of x.kills) { if (q.t <= T) hit = q; else if (!next) next = q; }
    let z = replay ? 1.45 : 1, pull = replay ? 0.85 : 0;
    if (next) { const from = hit ? hit.t : x.t0, u = ease((T - from) / (next.t - from)); if (fx.push) z += 0.2 * k * u; pull = Math.max(pull, 0.75 * u); }
    if (hit) { const d = T - hit.t, keep = hit.k ? 1 : ease(d / 60 + 0.35); if (fx.zoom) z += (0.34 * k * Math.exp(-d / 260) + 0.16 * k * Math.exp(-d / 1100)) * keep * how(hit).zoom * dose(reel, 'zoom') * num(x.shot.zoom, 1); if (fx.push) z += 0.2 * k * Math.exp(-d / 700); pull = Math.max(pull, next ? 0.5 + 0.5 * Math.exp(-d / 500) : 1 - 0.35 * ease((d - 900) / 1200)); }
    if (fx.pulse) z += 0.022 * clamp(num(reel.power, 1), 0.4, 1.6) * Math.exp(-since(L.strong, T) / 130);
    // before a drop: closer and closer, with a push on every beat
    const up = rising(L, reel, T); if (up) z += (0.16 * up * up + 0.035 * up * Math.exp(-since(L.ticks, T) / 110)) * clamp(num(reel.power, 1), 0.4, 1.6);
    // after a kill it stays there for a moment, then goes on to the next enemy
    const whereAt = (t) => { const src = srcAt(x, t, fx), a = hit && foeAt(x, hit, src), b = next && foeAt(x, next, src); let foe = b || a; if (a && b) { const u = ease((T - hit.t - 250) / Math.max(200, (next.t - hit.t) * 0.6)); foe = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; } return foe; };
    let foe = whereAt(T); if (foe) foe = [clamp(foe[0], 0, 1), clamp(foe[1], 0, 1)]; let cx = 0.5, cy = 0.5; if (fx.follow && foe) { cx += (foe[0] - 0.5) * pull; cy += (foe[1] - 0.5) * pull; }
    // You are in the middle of the recording. The picture is as wide as the two of you need, its middle between you, nearer to the enemy at the kill.
    if (fx.duel && foe) {
      const l = [T - 200, T - 100, T, T + 100, T + 200].map((t) => whereAt(clamp(t, x.t0, x.t1))).filter(Boolean), f = [0, 1].map((n) => clamp(l.reduce((s, q) => s + clamp(q[n], 0, 1), 0) / l.length, 0.04, 0.96) - 0.5), far = Math.max(Math.abs(f[0]), Math.abs(f[1])), d = hit ? T - hit.t : 1e9, on = next ? 1 : 1 - ease((d - 800) / 1200), lean = replay ? 0.8 : 0.5 + 0.25 * Math.exp(-d / 420), wide = clamp(1 / (far + 0.36), 1.06, 1.7);
      z = Math.min(1 + (wide - 1) * on + (z - 1) * 0.65, Math.max(1.04, 1 / (2 * lean * far + 0.16))); cx = 0.5 + f[0] * lean * on; cy = 0.5 + f[1] * lean * on;
    }
    if (x.shot.plain) { z = 1; cx = cy = 0.5; }
    const one = x.shot, near = num(one.near, 1); if (one.on === 'me') { cx = cy = 0.5; if (z * near < 1.5) z = 1.5 / near; } else if (one.on === 'foe' && foe) { cx = foe[0]; cy = foe[1]; if (z * near < 1.5) z = 1.5 / near; }
    for (const m of reel.marks || []) if (m.kind === 'zoom' && T >= m.a && T < m.b) z = 1 + (z - 1) * 0.4 + (m.v - 1) * Math.min(1, ease((T - m.a) / 260), ease((m.b - T) / 260));
    return { x: cx, y: cy, z: clamp(z * near, 0.5, 6), foe: foe || null, ...(one.flip ? { flip: true } : {}) };
  }
  const shotAt = (L, T) => { let i = 0; while (i < L.shots.length - 1 && T >= L.shots[i].t1) i++; return i; };
  // Everything about the picture at T:
  //   { a, b: shot numbers (b -1: no transition), srcA, srcB, kind, p (0..1 through the transition), dir, seed, zoom, x, y, turn, split, flash, fade }
  //   and camA, camB (camera()), blur [x, y, zoom] (how much the camera moves), dark (spotlight 0..1), dim (behind the title), words (what text.js writes)
  function look(L, reel, T) {
    const n = L.shots.length; if (!n) return null;
    const i = shotAt(L, T), fx = reel.fx, k0 = strength(L, reel, T); let a = i, b = -1, p = 0;
    if (i > 0 && T < L.shots[i - 1].t1 + L.shots[i - 1].over) { a = i - 1; b = i; } else if (i < n - 1 && T >= L.shots[i].t1 - L.shots[i].over && L.shots[i].over) b = i + 1;
    const A = L.shots[a], B = b < 0 ? null : L.shots[b]; if (B) p = clamp((T - A.t1 + A.over) / (2 * A.over), 0, 1);
    const go = A.aim && A.aim.go && A.aim.go[A.kills[A.kills.length - 1].src];        // a whip goes the way you were moving
    const o = { T, a, b, srcA: srcAt(A, T, fx), srcB: B ? srcAt(B, T, fx) : 0, kind: B ? A.shot.trans : 'cut', p, dir: go || [[1, 0], [-1, 0], [0, 1], [0, -1]][(reel.seed + a * 7) % 4], seed: ((reel.seed % 997) + a * 13.7) % 997, x: 0, y: 0, turn: 0, split: 0, flash: 0, dark: 0, dim: 0, fade: 1 };
    o.camA = camera(L, reel, A, T); o.camB = B ? camera(L, reel, B, T) : o.camA; o.zoom = o.camA.z;
    const S = L.shots[i], k = k0 * POW[S.big]; let hit = null, next = null; for (const q of S.kills) { if (q.t <= T) hit = q; else if (!next) next = q; }
    if (hit) {
      const d = T - hit.t, H = S.shot.plain ? NONE : how(hit), loud = S.big || S.shot.treat || (fx.vary && !S.shot.role);
      if (fx.shake && S.shot.role !== 'replay') { const s = 0.02 * k * H.shake * dose(reel, 'shake') * num(S.shot.shake, 1) * Math.exp(-d / 150), w = d / 1000; o.x = s * Math.sin(w * 95 + o.seed); o.y = s * Math.sin(w * 117 + o.seed * 2 + 1); o.turn = s * 0.9 * Math.sin(w * 81 + 2); if (loud) o.split = 0.007 * k * H.split * Math.exp(-d / (H.split > 1 ? 220 : 120)); if (H.roll) o.turn += 0.075 * k * H.roll * dose(reel, 'shake') * num(S.shot.shake, 1) * Math.sin(d / 95) * Math.exp(-d / 210) * ((reel.seed + hit.beat) % 2 ? 1 : -1); }
      if (fx.flash && loud && H.flash) { const z = S.kills[S.kills.indexOf(hit) - 1]; if (!z || hit.t - z.t > 350) o.flash = Math.min(0.75, 0.45 * k * H.flash * dose(reel, 'flash') * num(S.shot.flash, 1)) * Math.exp(-d / 70); }     // never a flicker
    }
    if (fx.spot && S.big === 2 && !S.shot.plain) { const up = next ? ease(1 - (next.t - T) / 700) : 0, down = hit ? 1 - ease((T - hit.t - 500) / 700) : 0; o.dark = 0.62 * Math.max(up, down); }
    if (fx.spot && hit && !S.shot.plain && how(hit).dark) o.dark = Math.max(o.dark, 0.62 * (1 - ease((T - hit.t - 450) / 600)) * ease((T - hit.t) / 60 + 0.3));
    { const up = rising(L, reel, T); if (up && fx.shake) { const s = 0.0035 * up * up * k0 * dose(reel, 'shake'), w = T / 1000; o.x += s * Math.sin(w * 71); o.y += s * Math.sin(w * 83 + 1); } }
    const c0 = camera(L, reel, A, T - 8), v = fx.smooth && T > 30 ? 1 : 0; o.blur = [(o.camA.x - c0.x) * v, (o.camA.y - c0.y) * v, clamp(o.camA.z / c0.z - 1, -0.04, 0.04) * v]; if (v && A.warp && fx.rush) o.blur[2] += clamp(((srcAt(A, T + 8, fx) - srcAt(A, T - 8, fx)) / 16 - 2) * 0.008, 0, 0.03);
    { const f = reel.fade || {}, a = f.in === undefined ? 150 : f.in, z = f.out === undefined ? (fx.end ? 900 : 500) : f.out, v = Math.min(1, a ? T / a : 1, z ? Math.max(0, (L.total - T) / z) : 1); if (f.white && v < 1) o.flash = Math.max(o.flash, 1 - v); else o.fade = v; }
    if (L.drop >= 0) { const x = L.shots.find((q) => q.drop); if (x && T >= x.t0 - Math.min(320, L.beat * 0.5) && T < x.t0) o.fade = 0; }
    // where the words behind the players are moved to: x, y (parts of the picture), z (size)
    const now = L.lyrics.find((x) => x.t <= T && x.to > T); o.as = during(reel, now); if (fx.lookAuto && reel.look !== 'none') o.as = { ...o.as, look: S.look }; if (S.shot.look) o.as = { ...o.as, look: S.shot.look }; const by = o.as.fx;
    o.back = { x: by.backDrift ? 0.03 * Math.sin(T / 1500) : 0, y: by.backDrift ? 0.012 * Math.sin(T / 1100 + 1) : 0, z: (by.backBeat ? 1 + 0.07 * Math.exp(-since(L.ticks, T) / 140) : 1) * (by.lyricHit ? 1 + 0.09 * Math.exp(-since(L.hits, T) / 170) : 1) };
    marked(reel, T, o);
    o.words = words(L, o.as, T, S); if (o.hide) o.words = o.words.filter((w) => !(o.hide.includes('all') || o.hide.includes(w.kind))); for (const m of reel.marks || []) if (m.kind === 'caption' && T >= m.a && T < m.b) { const t = o.as.text || {}; o.words.push({ kind: 'caption', text: m.text, at: m.at, much: m.v, age: T - m.a, left: m.b - T, st: { ink: { ...BASE_INK, ...t.ink, title: m.ink || (t.ink && t.ink.title) || BASE_INK.title }, font: m.font || t.font || 'heavy', size: t.size || 1 } }); } if (reel.sign) o.words.push({ kind: 'sign', text: reel.sign.text, at: reel.sign.at, age: 1e6, left: 1e6, st: { ink: BASE_INK, font: 'plain', size: reel.sign.size } }); for (const w of o.words) if (w.dim) o.dim = Math.max(o.dim, w.dim);
    return o;
  }
  // ---- what an editor sets by hand: the picture (grade), the song (mix), fades, and things at a certain time (marks) ----
  // key: [lowest, highest, as it is]
  const GRADE = { bright: [-0.6, 0.6, 0], contrast: [-0.7, 1, 0], sat: [-1, 1.5, 0], temp: [-1, 1, 0], tint: [-1, 1, 0], grain: [0, 1, 0], vig: [0, 1, 0], blur: [0, 1, 0], sharp: [0, 1, 0], pixel: [0, 1, 0], vhs: [0, 1, 0], sepia: [0, 1, 0], invert: [0, 1, 0], split: [0, 1, 0] };
  const MIX = { song: [0, 2, 1], in: [0, 20000, 0], out: [0, 20000, 1400], duck: [0, 2, 1], bass: [-12, 15, 0] }, PLACES = ['top', 'middle', 'bottom', 'left', 'right', 'topleft', 'topright', 'bottomleft', 'bottomright'];
  const MARKS = ['caption', 'zoom', 'shake', 'flash', 'strobe', 'black', 'white', 'song', 'muffle', 'sfx', 'hide', 'look', ...Object.keys(GRADE)], HIDES = ['all', 'lyric', 'kill', 'count', 'title', 'end', 'tag', 'sign'];
  const ranged = (of, x) => { const o = {}; for (const [k, [a, b, d]] of Object.entries(of)) { const v = clamp(num(x && x[k], d), a, b); if (Math.abs(v - d) > 1e-6) o[k] = Math.round(v * 1000) / 1000; } return o; }, hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? String(v).toLowerCase() : '');
  function cleanMarks(l) {
    const out = []; for (const m of (Array.isArray(l) ? l : []).slice(0, 80)) {
      if (!m || !MARKS.includes(m.kind)) continue; const a = clamp(Math.round(num(m.a, 0)), 0, LONGEST * 1000), b = clamp(Math.round(num(m.b, a + 1000)), a + 40, LONGEST * 1000), x = { kind: m.kind, a, b };
      if (m.kind === 'caption') { x.text = plainText(m.text).trim(); if (!x.text) continue; x.at = PLACES.includes(m.at) ? m.at : 'middle'; x.v = clamp(num(m.v, 1), 0.3, 3); if (hex(m.ink)) x.ink = hex(m.ink); if (FONTS.some((f) => f[0] === m.font)) x.font = m.font; }
      else if (m.kind === 'look') { if (!LOOKS.some((q) => q[0] === m.v)) continue; x.v = m.v; } else if (m.kind === 'hide') { if (!HIDES.includes(m.v)) continue; x.v = m.v; }
      else { const g = GRADE[m.kind] || { zoom: [0.5, 5, 1.5], song: [0, 2, 0], shake: [0, 3, 1] }[m.kind] || [0, 1, 1]; x.v = Math.round(clamp(num(m.v, g[2] || 1), g[0], g[1]) * 1000) / 1000; } out.push(x);
    } return out.sort((p, q) => p.a - q.a);
  }
  function cleanPro(r) {
    const f = r.fade || {}, fade = {}; for (const k of ['in', 'out']) if (Number.isFinite(f[k])) fade[k] = clamp(Math.round(f[k]), 0, 20000); if (f.white === true) fade.white = true;
    const t = r.sign && plainText(r.sign.text).trim(), grade = ranged(GRADE, r.grade), mix = ranged(MIX, r.mix), marks = cleanMarks(r.marks);
    return { ...(r.fps === 60 || r.fps === 'screen' ? { fps: r.fps } : {}), ...(r.sharp === 'high' ? { sharp: 'high' } : {}), ...(r.seeFps === 'half' || r.seeFps === '60' ? { seeFps: r.seeFps } : {}), ...(r.seeHigh === 720 ? { seeHigh: 720 } : {}), ...(Object.keys(grade).length ? { grade } : {}), ...(Object.keys(mix).length ? { mix } : {}), ...(Object.keys(fade).length ? { fade } : {}), ...(marks.length ? { marks } : {}), ...(t ? { sign: { text: t.slice(0, 40), at: PLACES.includes(r.sign.at) ? r.sign.at : 'bottomright', size: clamp(num(r.sign.size, 1), 0.5, 2.5) } } : {}), ...(Number.isFinite(r.over) ? { over: clamp(Math.round(r.over), 60, 900) } : {}) };
  }
  function marked(reel, T, o) {
    let g = reel.grade ? { ...reel.grade } : null;
    for (const m of reel.marks || []) {
      if (T < m.a || T >= m.b) continue; const d = T - m.a, soft = Math.min(1, ease((d + 30) / 160), ease((m.b - T + 30) / 160)), w = T / 1000;
      if (GRADE[m.kind]) { g = g || {}; const [a, b] = GRADE[m.kind]; g[m.kind] = clamp((g[m.kind] || 0) + m.v * (m.kind === 'invert' || m.kind === 'pixel' ? 1 : soft), a, b); }
      else if (m.kind === 'look') o.as = { ...o.as, look: m.v };
      else if (m.kind === 'hide') (o.hide = o.hide || []).push(m.v);
      else if (m.kind === 'flash') o.flash = Math.max(o.flash, m.v * Math.exp(-d / 90));
      else if (m.kind === 'strobe') { if (Math.floor(d / 125) % 2 === 0) o.flash = Math.max(o.flash, 0.55 * m.v); }        // (four a second: never faster)
      else if (m.kind === 'black' || m.kind === 'white') { const q = Math.min(1, d / 200, (m.b - T) / 200, 1), e = m.b - m.a < 500 ? 1 : q; if (m.kind === 'black') o.fade = Math.min(o.fade, 1 - e); else o.flash = Math.max(o.flash, e); }
      else if (m.kind === 'shake') { const s = 0.011 * m.v * soft; o.x += s * Math.sin(w * 61) * Math.sin(w * 23 + 1); o.y += s * Math.sin(w * 73 + 2); o.turn += s * 0.7 * Math.sin(w * 47); }
    }
    if (g && g.split) { o.split = Math.max(o.split, 0.012 * g.split); } if (g) { const v = ranged(GRADE, g); delete v.split; o.grade = Object.keys(v).length ? v : null; }
  }
  // ---- what is written at T: [{ kind, text, sub, age, left, big }] ----
  // Every text and colour the user can change: [key, name, as it comes, where it is seen (the kind of word)]. {…} is filled in.
  const TEXTS = [['end', 'Ending', '{kills} KILLS', 'end'], ['end2', 'Ending, small', '{name}', 'end'], ['title', 'Intro', '{name}', 'title'], ['title2', 'Intro, small', 'HIGHLIGHTS', 'title'], ['double', '2 kills', 'DOUBLE KILL', 'kill'], ['triple', '3 kills', 'TRIPLE KILL', 'kill'], ['quad', '4 kills', 'QUAD KILL', 'kill'], ['many', 'More kills', '{kills} KILLS', 'kill'], ['story', 'Close fights', '{story}', 'kill'], ['method', 'How you killed', '{method}', 'kill'], ['streak', 'Streak', 'x{streak} STREAK', 'kill'], ['who', 'Who you killed', '{enemy}', 'kill'], ['tag', 'Replay', 'REPLAY', 'tag'], ['count', 'Counter', 'KILLS', 'count']];
  const INKS = [['kill', 'Kill text', '#ffd84a', 'kill'], ['who', 'Enemy name', '#ffffff', 'kill'], ['title', 'Intro', '#ffffff', 'title'], ['title2', 'Intro, small', '#ffd84a', 'title'], ['end', 'Ending', '#ffd84a', 'end'], ['end2', 'Ending, small', '#ffffff', 'end'], ['count', 'Counter', '#ffffff', 'count'], ['count2', 'Counter, small', '#ffd84a', 'count'], ['lyric', 'Lyrics', '#ffffff', 'lyric'], ['lit', 'Word being sung', '#ffd84a', 'lyric'], ['tag', 'Replay', '#ffffff', 'tag'], ['edge', 'Outline', '#0b0d12', 'kill']];
  const BRIGHT = ['kill', 'title2', 'end', 'count2', 'lit'];        // the ones a colour set gives its bright colour
  const SETS = [['Gold', '#ffd84a', '#ffffff', '#0b0d12'], ['Ice', '#6fd8ff', '#ffffff', '#07131f'], ['Fire', '#ff6a3d', '#fff3e0', '#1c0703'], ['Lime', '#9cf25a', '#ffffff', '#0a1406'], ['Pink', '#ff6fc4', '#ffffff', '#1d0616'], ['Violet', '#b48cff', '#ffffff', '#100825'], ['White', '#ffffff', '#ffffff', '#0b0d12'], ['Dark', '#15181d', '#15181d', '#ffffff']];
  const FONTS = [['heavy', 'Heavy'], ['impact', 'Tall'], ['plain', 'Plain'], ['round', 'Comic'], ['serif', 'Serif'], ['mono', 'Typewriter']];
  const plainText = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 60), BASE_INK = Object.fromEntries(INKS.map((x) => [x[0], x[2]]));
  // (only: just the kills with a text of their own get one   hold: colours that stay while the others change by themselves)
  // { say: only the changed texts, ink: only the changed colours, font, size }
  function cleanText(t) {
    const o = { say: {}, ink: {}, font: pick(FONTS, t && t.font), size: clamp(num(t && t.size, 1), 0.5, 1.8) }; if (!t) return o; if (t.only === true) o.only = true; if (Array.isArray(t.hold)) { const l = INKS.map((x) => x[0]).filter((k) => t.hold.includes(k)); if (l.length) o.hold = l; }
    for (const [k, , d] of TEXTS) if (t.say && typeof t.say[k] === 'string' && t.say[k] !== d) o.say[k] = plainText(t.say[k]); for (const [k, , d] of INKS) if (t.ink && /^#[0-9a-f]{6}$/i.test(t.ink[k]) && t.ink[k].toLowerCase() !== d) o.ink[k] = t.ink[k].toLowerCase(); return o;
  }
  function inkSet(text, name) { const s = SETS.find((x) => x[0] === name); if (!s) return text; const ink = {}; for (const [k] of INKS) ink[k] = k === 'edge' ? s[3] : BRIGHT.includes(k) ? s[1] : s[2]; return cleanText({ ...text, ink }); }
  const sayOf = (reel, k) => { const t = reel.text; return t && typeof t.say[k] === 'string' ? t.say[k] : TEXTS.find((x) => x[0] === k)[2]; };
  // {name}, {kills}, {enemy}, {method}, {streak} filled in; "1 KILLS" is put right
  const fill = (text, v) => text.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k] == null ? '' : v[k]) : m)).replace(/\b1 (kill)s\b/gi, '1 $1').replace(/\s+/g, ' ').trim();
  function killText(x, k, reel, auto) {
    const s = x.shot, v = { enemy: s.names[k] || '', name: reel.name || '', kills: k + 1, story: s.why || '', streak: s.streak || '', method: s.method && !/unknown/i.test(s.method) ? s.method.toUpperCase() : '' }, own = !auto && s.says && s.says[k], sub = fill(sayOf(reel, 'who'), v), by = (key) => ({ text: fill(sayOf(reel, key), v), sub });
    if (reel.text && reel.text.only && !own && !auto) return null;
    let w = null; if (own) w = { text: fill(own, v), sub }; else if (k > 0) w = by(k === 1 ? 'double' : k === 2 ? 'triple' : k === 3 ? 'quad' : 'many'); else if (v.story && by('story').text) w = by('story'); else if (v.method && x.big) w = by('method'); else if (s.streak >= 3 && x.big && k === s.kills.length - 1) w = by('streak');
    if (!w || !w.text) w = v.enemy && sub ? { text: sub, sub: '', small: true } : null; return w;
  }
  function titleOf(reel) { const v = { name: reel.name || '' }, text = fill(sayOf(reel, 'title'), v), sub = fill(sayOf(reel, 'title2'), v); return text ? { text, sub } : { text: sub, sub: '' }; }
  function words(L, reel, T, S) {
    const out = [], fx = reel.fx, total = L.kills.length, role = S.shot.role;
    if (fx.intro) { const x = L.shots.find((q) => q.shot.role !== 'intro'); if (x && L.shots[0].shot.role === 'intro') { const to = Math.max(x.t0 + 900, Math.min(x.t0 + 2200, x.kills[0].t - 150)), age = T - x.t0, left = to - T; if (age >= 0 && left > 0) out.push({ kind: 'title', ...titleOf(reel), age, left, dim: 0.5 * Math.min(1, left / 250) }); } }
    const titled = out.length > 0;
    if (role === 'replay') out.push({ kind: 'tag', text: fill(sayOf(reel, 'tag'), { name: reel.name || '' }), age: T - S.t0, left: S.t1 - T });
    const lastX = L.shots[L.shots.length - 1], lastK = lastX.kills[lastX.kills.length - 1], endAt = Math.max(lastK.t + 900, lastX.t1 - 3000), ending = fx.end && total > 0 && T >= endAt;
    if (ending) out.push({ kind: 'end', text: fill(sayOf(reel, 'end'), { kills: total, name: reel.name || '' }), sub: fill(sayOf(reel, 'end2'), { kills: total, name: reel.name || '' }), age: T - endAt, left: L.total - T, dim: 0.5 * ease((T - endAt) / 400) });
    if (fx.text && !titled && !ending && role !== 'intro') { let q = null; for (const y of S.kills) if (y.t <= T) q = y; if (q && T - q.t < 1300) { const w = role || S.shot.none ? null : killText(S, q.k, reel); if (w) { const nx = S.kills[S.kills.indexOf(q) + 1]; out.push({ kind: 'kill', ...w, low: fx.lyrics && fx.layer && L.lyrics.length > 0 ? (fx.backBoth ? 2 : 1) : 0, big: S.big, age: T - q.t, left: Math.min(q.t + 1300, S.t1, nx ? nx.t : 1e12) - T }); } } }
    if (fx.count && !ending && !titled && role !== 'intro') { let n = 0, was = -1e9; for (const t of L.kills) if (t <= T) { n++; was = t; } if (n) out.push({ kind: 'count', text: String(n), sub: n === 1 && /^kills$/i.test(sayOf(reel, 'count')) ? sayOf(reel, 'count').slice(0, -1) : fill(sayOf(reel, 'count'), { name: reel.name || '' }), age: T - was, left: 1e9 }); }
    if (fx.lyrics && !ending && !titled) { const l = L.lyrics.find((x) => x.t <= T && x.to > T); if (l) { let now = 0; while (now + 1 < l.at.length && l.at[now + 1] <= T) now++; out.push({ kind: 'lyric', ...(fx.roam && l.spots && !(fx.layer && fx.backWall) ? { place: l.spots[reel.lyric === 'word' ? now : 0] } : {}), style: reel.lyric, text: l.text, now, hit: fx.lyricHit ? since(L.hits, T) : Infinity, wordAge: T - l.at[now], age: T - l.t, left: l.to - T }); } }
    const t = reel.text || {}, st = { ink: { ...BASE_INK, ...t.ink }, font: t.font || 'heavy', size: t.size || 1 }; const tint = (at) => { if (!fx.inkAuto || !L.tints.length) return st; let x = L.tints[0]; for (const y of L.tints) if (y.t <= at) x = y; const s = SETS.find((y) => y[0] === x.name), ink = { ...st.ink, edge: s[3] }; for (const k of BRIGHT) if (!(t.hold && t.hold.includes(k))) ink[k] = s[1]; return { ...st, ink }; };
    for (const w of out) { w.st = tint(w.kind === 'kill' || w.kind === 'end' ? T - w.age : T); if (w.kind === 'lyric' && fx.layer) w.back = { ...cleanBack(reel.back), echo: fx.backEcho, wall: fx.backWall, deep: fx.backDeep, shade: fx.backShade }; }
    return out.filter((w) => w.text || w.sub);
  }

  // Only a reel that makes sense gets through (it comes from a page or an old file). clips: id -> { durMs }
  function clean(r, clips, song) {
    if (!r || !Array.isArray(r.shots)) return null;
    const whole = (v, a, b, d) => clamp(Math.round(num(v, d)), a, b), nb = (song || NO_SONG).beats.length, shots = [];
    for (const s of r.shots.slice(0, MAX_SHOTS)) {
      const c = s && clips.get(s.clip); if (!c || !(c.durMs > 0)) continue;
      const kills = (Array.isArray(s.kills) ? s.kills : []).slice(0, 6).filter((k) => Number.isFinite(k) && k >= 0 && k <= c.durMs).sort((a, b) => a - b); if (!kills.length) continue;
      shots.push({ clip: s.clip, title: c.title, durMs: c.durMs, kills, lead: whole(s.lead, 1, 32, 2), tail: whole(s.tail, 1, 32, 2), gaps: kills.slice(1).map((_k, i) => whole((s.gaps || [])[i], 1, 32, 1)), from: clamp(num(s.from, 0), 0, kills[0]), to: clamp(num(s.to, c.durMs), kills[kills.length - 1], c.durMs), trans: TRANS.some((t) => t[0] === s.trans) ? s.trans : 'cut',
        big: whole(s.big, 0, 2, 1), score: clamp(num(s.score, kills.length), -100, 1000), method: String(s.method || '').slice(0, 24), streak: whole(s.streak, 0, 9999, 0), names: kills.map((_k, i) => String((s.names || [])[i] || '').slice(0, 40)), none: s.none === true, ...single(s), ...(typeof s.why === 'string' && s.why ? { why: plainText(s.why).slice(0, 16) } : {}), ...(Array.isArray(s.says) ? { says: kills.map((_k, i) => plainText(s.says[i])) } : {}), role: ['intro', 'replay'].includes(s.role) ? s.role : '' });
    }
    const start = whole(r.start, 0, Math.max(0, nb - 4), 0);
    // Reels from before the switches keep their picture: nothing new is switched on in them.
    const old = r.v !== 2 && r.fx, fx = fxOf(r.fx); if (old) for (const [k] of FX) if (typeof r.fx[k] !== 'boolean') fx[k] = false;
    if (!shots.some((s) => s.role === 'intro')) fx.intro = false; if (!shots.some((s) => s.role === 'replay')) fx.replay = false;
    return { v: 2, seed: whole(r.seed, 0, 4294967295, 1), shots, start, end: whole(r.end, Math.min(nb, start + 4), nb, nb), drop: whole(r.drop, -1, nb, -1), hand: r.hand === true, late: Math.round(clamp(num(r.late, 0), -1500, 1500)), text: cleanText(r.text), back: cleanBack(r.back), taste: cleanTaste(r.taste), dose: cleanDose(r.dose), pace: whole(r.pace, -1, 1, 0), sfx: clamp(num(r.sfx, 1), 0, 1.5), fx, power: clamp(num(r.power, 1), 0.4, 1.6), want: whole(r.want, 5, LONGEST, 30), exact: r.exact === true, full: r.full === true, ...cleanPro(r), all: r.all === true, look: pick(LOOKS, old ? 'none' : r.look), shape: pick(SHAPES, r.shape), lyric: pick(LYRICS, r.lyric), name: String(r.name || '').replace(/[\u0000-\u001f]/g, '').slice(0, 24), thumb: r.thumb ? TH.clean(r.thumb) : null };
  }
  // ---- likes ----
  // What is seen at T that can be liked or not: [{ of (which taste), name, say, shot }]
  // Never again (on = false: may be used again). of: a taste, name: one of namesOf(of). A look picked by hand that is not wanted any more: Automatic again. Transitions in the reel are exchanged at once.
  const namesOf = (of) => (of === 'back' ? BACKS.map((x) => x[0]) : of === 'trans' ? TRANS.map((x) => x[0]).filter((x) => x !== 'cut') : of === 'how' ? Object.keys(TREATS).filter((x) => x !== 'all') : of === 'tint' ? TINTS : []);
  const handLook = (reel) => { if (reel.fx.backAuto || !reel.fx.layer) return ''; const b = cleanBack(reel.back), s = BACKS.find(([n]) => { const w = backed({ fx: { ...reel.fx }, back: b }, n); return w.back.fill === b.fill && FX.every(([k]) => !isBack(k) || k === 'backAuto' || w.fx[k] === reel.fx[k]); }); return s ? s[0] : ''; };
  function leaveOut(reel, of, name, on = true) {
    reel.taste = cleanTaste(reel.taste); const t = reel.taste[of]; if (on) t[name] = NEVER; else delete t[name];
    if (of === 'back' && on && (handLook(reel) === name || (name === 'Wall' && !reel.fx.backAuto && reel.fx.backWall))) reel.fx.backAuto = true;
    if (of === 'trans' && on) reel.shots.forEach((s, i) => { if (s.trans !== name) return; const by = [reel.shots[i - 1], reel.shots[i + 1]].map((q) => q && q.trans), free = namesOf('trans').filter((n) => !never(t, n) && picked(n, t)), other = free.filter((n) => !by.includes(n)); s.trans = free.length ? choose(other.length ? other : free, random(reel.seed ^ (i + 1) * 104729), t) : 'cut'; });
    return reel;
  }
  const HOWS = { all: 'everything at once', punch: 'the punch zoom', freeze: 'the freeze', shake: 'the shake', roll: 'the tilt', split: 'the colour split', dark: 'the dark kill' };
  function seenAt(L, reel, T) {
    const out = [], n = L.shots.length; if (!n) return out; const i = shotAt(L, T), S = L.shots[i], k = look(L, reel, T);
    for (const j of [i - 1, i]) { const x = L.shots[j]; if (x && j < n - 1 && x.shot.trans !== 'cut' && reel.fx.trans && T > x.t1 - x.over - 150 && T < x.t1 + x.over + 700) out.push({ of: 'trans', name: x.shot.trans, say: 'the ' + TRANS.find((t) => t[0] === x.shot.trans)[1].toLowerCase() + ' transition', shot: j }); }
    if (reel.fx.vary) for (const q of S.kills) if (T >= q.t && T < q.t + 1300 && HOWS[q.how] && q.how !== 'all' && !S.shot.role) out.push({ of: 'how', name: q.how, say: HOWS[q.how], shot: i });
    const l = L.lyrics.find((x) => x.t <= T && x.to > T); if (l && k.words.some((w) => w.kind === 'lyric')) { if (reel.fx.backAuto && reel.fx.layer && l.look) out.push({ of: 'back', name: l.look, say: 'the lyric look "' + l.look + '"', shot: i }); if (reel.fx.inkAuto) { let t = L.tints[0]; for (const y of L.tints) if (y.t <= T) t = y; if (t) out.push({ of: 'tint', name: t.name, say: 'the colour ' + t.name.toLowerCase(), shot: i }); } }
    if (!S.shot.none) out.push({ of: 'clips', name: clipKey(S.shot), say: 'this fight', shot: i }); return out;
  }
  // You liked (d 1) or didn't like (d -1) what is seen at T: remembered for every edit from now on, and what wasn't liked is exchanged at once. -> what it was
  function judge(L, reel, T, d) {
    let l = seenAt(L, reel, T); if (l.length > 1) l = l.filter((x) => x.of !== 'clips' || d > 0); const t = reel.taste = cleanTaste(reel.taste);
    for (const x of l) { t[x.of][x.name] = clamp(num(t[x.of][x.name], 0) + d * (x.of === 'clips' && l.length > 1 ? 0.5 : d < 0 ? 1.5 : 1), -3, 3); if (x.of !== 'clips' && d < 0 && t[x.of][x.name] <= -3) t[x.of][x.name] = NEVER; if (x.of === 'trans' && d < 0) { const by = [reel.shots[x.shot - 1], reel.shots[x.shot + 1]].map((s) => s && s.trans), free = TRANS.map((q) => q[0]).filter((q) => q !== 'cut' && picked(q, t.trans) && q !== x.name && !by.includes(q)); reel.shots[x.shot].trans = choose(free, random(reel.seed ^ (x.shot + 1) * 7919), t.trans); } }
    return l.map((x) => x.say);
  }
  const api = { OVERS, showMore, songParts, usePart, sizeAll, reorder, unused, tidy, place, takeOut, fitTo, bigDrops, NEVER, never, namesOf, handLook, leaveOut, taleOf, matchCuts, sing, LONGEST, GRADE, MIX, PLACES, MARKS, cleanMarks, cleanPro, goalOf, fillUp, keepLong, comeBack, choose, cleanTaste, cleanDose, seenAt, judge, clipKey, SWUNG, TREATS, TINTS, rising, FILLS, BACKS, backed, during, isBack, cleanBack, kept, TEXTS, INKS, SETS, FONTS, inkSet, sayOf, killText, cleanText, TRANS, FX, LOOKS, SHAPES, LYRICS, STYLES, fxOf, styled, setStory, rank, own, best, dropsOf, loudness, reword, cleanLyrics, whenAt, foeAt, camera, freezeOf, NO_SONG, SHOWS_LATE, MAX_SHOTS, momentsOf, shotOf, make, shuffle, refit, mix, moveKill, trim, beatMs, heavy, beatsOf, length, clock, layout, srcAt, shotAt, look, clean, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReelPlan = api;
})(typeof window !== 'undefined' ? window : globalThis);
