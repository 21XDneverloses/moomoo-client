'use strict';
// Match Replay: finds the moments worth going back to. It only reads what
// engine.js made of a recording, so it works on every replay ever saved, and it
// writes nothing: your own markers are kept elsewhere (store.js) and untouched.
//   find(R) -> [{ type, t, text }], in order of time
(function (root) {
  const E = typeof module !== 'undefined' && module.exports ? require('./engine') : root.ReplayEngine;
  const TYPES = [
    ['kill', 'Kills', '#7ee559'], ['multi', 'Multi-kills', '#ffd24a'], ['death', 'Deaths', '#ff6b6b'], ['escape', 'Close escapes', '#4fd8c4'], ['hit', 'Big hits', '#ff9a4d'],
    ['fight', 'Big fights', '#f27bb5'], ['boss', 'Bosses', '#b58cff'], ['trap', 'Traps', '#c9a27a'], ['weapon', 'Weapon upgrades', '#6fb4ff'], ['base', 'Base broken', '#c3cad1'],
  ].map(([id, name, color]) => ({ id, name, color }));
  const WEAPONS = ['Tool Hammer', 'Hand Axe', 'Great Axe', 'Short Sword', 'Katana', 'Polearm', 'Bat', 'Daggers', 'Stick', 'Hunting Bow', 'Great Hammer', 'Wooden Shield', 'Crossbow', 'Repeater Crossbow', 'McGrabby', 'Musket'];
  const TIER = ['', 'Gold', 'Diamond', 'Ruby', 'Emerald'];
  const SECOND = 9;                       // from this weapon on: the second slot
  const CHAIN = 8000;                     // kills this close together are one multi-kill
  const LOW = 0.25, SAFE = 0.6, SURVIVE = 8000;
  const BIG = 70, BURST = 250;            // one hit, or one combo: this much health within this time
  const NEAR = 900, LULL = 6000, FIGHT_PEOPLE = 3, FIGHT_DAMAGE = 250, DUEL_DAMAGE = 500;
  const TRAP = 15, PAD = 16, HELD = 700, IN_TRAP = 60;
  const BASE_SIZE = 5, BASE_REACH = 500, BASE_AGE = 20000, BASE_LULL = 15000;

  function find(R) {
    const out = [], me = R.me, a = { x: 0, y: 0, d: 0 }, b = { x: 0, y: 0, d: 0 };
    if (!me) return out;
    const add = (type, t, text) => out.push({ type, t: Math.max(0, Math.round(t)), text, auto: true });
    const name = (q) => (q && q.name) || 'unknown';
    const secs = (ms) => Math.max(1, Math.round(ms / 1000)) + ' s';
    const deaths = R.events.filter((e) => e.type === 'death').map((e) => e.t), diedAt = deaths.length ? deaths[0] : Infinity;
    const bySid = (sid, t) => R.players.filter((q) => q.sid === sid && q.spawns[0] <= t).pop() || null;      // (an sid is used again)
    const team = (q, t) => q.look.at(t).team;
    const mates = (p, q, t) => p === q || (!!team(p, t) && team(p, t) === team(q, t));

    // ---- every hit between players, in order: { t, v, by, to } ----
    const hits = [];
    for (const [by, list] of E.hitsOf(R)) for (const h of list) if (h.to && h.to.look) hits.push({ t: h.t, v: h.v, by, to: h.to, x: h.x, y: h.y });
    hits.sort((p, q) => p.t - q.t);

    // ---- kills, multi-kills, deaths ----
    const kills = R.events.filter((e) => e.type === 'kill');
    for (const k of kills) add('kill', k.t, k.text);
    // (the count can go up by more than one in one update)
    const each = []; R.kills.forEach((k, i) => { const n = i ? k.n - R.kills[i - 1].n : 1; for (let j = 0; k.n > 0 && j < n; j++) each.push(k.t); });
    for (let i = 0; i < each.length;) {
      let j = i; while (j + 1 < each.length && each[j + 1] - each[j] <= CHAIN) j++;
      const n = j - i + 1, took = each[j] - each[i];
      if (n > 1) add('multi', each[i], (n === 2 ? 'Double kill' : n === 3 ? 'Triple kill' : n + ' kills') + (took >= 500 ? ' in ' + secs(took) : ''));
      i = j + 1;
    }
    for (const t of deaths) {
      const last = hits.filter((h) => h.to === me && Math.abs(h.t - t) < 600).pop();
      add('death', t, last ? 'Killed by ' + name(last.by) : 'You died');
    }

    // ---- your health: close escapes, big hits you took ----
    const hp = me.hp, max = me.maxHp || 100;
    for (let i = 1; i < hp.t.length; i++) {
      if (!(hp.v[i] > 0 && hp.v[i] <= max * LOW && hp.v[i - 1] > max * LOW)) continue;
      let low = hp.v[i], j = i, safe = 0;
      while (j < hp.t.length && !safe) { if (hp.v[j] <= 0) break; low = Math.min(low, hp.v[j]); if (hp.v[j] >= max * SAFE) safe = hp.t[j]; else j++; }
      const end = hp.t[i] + SURVIVE;
      if (safe && diedAt > Math.max(safe, end) && R.duration >= end) {
        const old = out[out.length - 1];         // dipped again right after: still the same escape
        if (old && old.type === 'escape' && hp.t[i] - old.until < SURVIVE) { old.low = Math.min(old.low, low); old.until = safe; old.text = `Got away with ${Math.max(1, Math.round(old.low))} HP`; }
        else { add('escape', hp.t[i], `Got away with ${Math.max(1, Math.round(low))} HP`); Object.assign(out[out.length - 1], { low, until: safe }); }
      }
      i = Math.max(i, j);
    }
    for (const e of out) { delete e.low; delete e.until; }
    // list of { t, v, who } -> the bursts of at least BIG, one marker for the same person within 3 s (the largest)
    function bursts(list, text) {
      let old = null;
      for (let i = 0; i < list.length;) {
        const who = list[i].who; let sum = 0, j = i, by = null;
        for (; j < list.length && list[j].t - list[i].t <= BURST && list[j].who === who; j++) { sum += list[j].v; by = by || list[j].by; }
        if (sum < BIG) { i++; continue; }
        const v = Math.round(sum);
        if (old && old.who === who && list[i].t - old.t < 3000) { if (v > old.v) { old.v = v; old.e.text = text(who, v, by); } }
        else { add('hit', list[i].t, text(who, v, by)); old = { who, v, t: list[i].t, e: out[out.length - 1] }; }
        i = j;
      }
    }
    // your own numbers are exact; a number belongs to whoever is nearest to it. Animals don't count.
    const onAnimal = (x, d) => R.animals.some((q) => { if (!q.track.seenAt(x.t - 60)) return false; q.track.at(x.t, b); return Math.hypot(b.x - x.x, b.y - x.y) < d; });
    const mine = [];
    for (const x of R.texts) {
      if (!(x.v > 0)) continue;
      let who = null, d = 160;
      for (const q of R.players) { if (q === me || !q.track.seenAt(x.t - 60)) continue; q.track.at(x.t, a); const n = Math.hypot(a.x - x.x, a.y - x.y); if (n < d) { d = n; who = q; } }
      if (who && !onAnimal(x, d)) mine.push({ t: x.t, v: x.v, who });
    }
    bursts(mine, (q, v) => `Hit ${name(q)} for ${v}`);
    const took = [];
    for (let i = 1; i < hp.t.length; i++) {
      const v = Math.max(0, hp.v[i - 1]) - Math.max(0, hp.v[i]);
      if (v > 0 && !me.spawns.includes(hp.t[i])) { const h = hits.filter((x) => x.to === me && x.t === hp.t[i]).pop(); if (!h && Math.abs(hp.t[i] - diedAt) < 100) continue;      // (your death with nothing known about it: it has its own marker)
        took.push({ t: hp.t[i], v, who: me, by: h && h.by }); }
    }
    bursts(took, (_, v, by) => (by ? `Took ${v} from ${name(by)}` : `Took ${v} damage`));

    // ---- big fights: players hurting each other around you, and you are in it ----
    let F = null;
    const close = () => {
      const f = F; F = null; if (!f || !f.mine) return;
      const n = f.who.size, ms = f.last - f.t;
      if ((n >= FIGHT_PEOPLE && f.sum >= FIGHT_DAMAGE) || f.sum >= DUEL_DAMAGE) add('fight', f.t, (n > 2 ? `Fight between ${n} players` : 'Long duel with ' + name([...f.who].find((q) => q !== me))) + ', ' + secs(ms));
    };
    for (const h of hits) {
      const self = h.by === me || h.to === me;
      if (!self) { me.track.at(h.t, a); if (Math.hypot(a.x - h.x, a.y - h.y) > NEAR) continue; }
      if (h.t > diedAt + 100) break;
      if (F && h.t - F.last > LULL) close();
      if (!F) F = { t: h.t, last: h.t, sum: 0, who: new Set(), mine: false };      // (others fighting on doesn't make yours longer)
      if (self) F.last = h.t; F.sum += h.v; F.who.add(h.by).add(h.to); F.mine = F.mine || self;
    }
    close();

    // ---- bosses: when one comes on your screen, and when it falls ----
    for (const q of R.animals) {
      const kind = R.kinds.get(q.type); if (!kind || !kind.boss) continue;
      const seen = q.track.seen, who = kind.name || 'Boss';
      for (let i = 0; i < seen.length; i += 2) if (!i || seen[i] - seen[i - 1] > 60000) add('boss', seen[i], who + ' appears');
      let fell = -1; for (let i = 0; i < q.hp.t.length && fell < 0; i++) if (q.hp.v[i] <= 0) fell = q.hp.t[i];
      // the server may only take it away: it fell if your last number was all the health it had left
      const gone = seen[seen.length - 1], left = q.hp.v[q.hp.v.length - 1];
      if (fell < 0 && gone < R.duration) { q.track.at(gone, a); if (R.texts.some((x) => x.v >= left && Math.abs(gone - x.t) < 400 && Math.hypot(a.x - x.x, a.y - x.y) < 300)) fell = gone; }
      if (fell >= 0) add('boss', fell, who + ' is killed');
    }

    // ---- traps: someone stands still in a pit trap that isn't theirs or their clan's ----
    const cells = new Map(), CELL = 200, cell = (x, y) => Math.floor(x / CELL) + ',' + Math.floor(y / CELL);
    for (const o of R.objects) if (o.id === TRAP) { const c = cell(o.x, o.y); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(o); }
    if (cells.size) for (const q of R.players) {
      const T = q.track, caught = new Map();
      for (let i = 0; i < T.t.length; i++) {
        const x = T.x[i], y = T.y[i]; let j = i;                 // (turning sends the same place again)
        while (j + 1 < T.t.length && Math.hypot(T.x[j + 1] - x, T.y[j + 1] - y) < 3) j++;
        const from = T.t[i], left = j + 1 < T.t.length ? T.t[j + 1] : R.duration, off = T.seen[E.last(T.seen, from) + 1];
        const at = i; i = j;
        const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); let trap = null;
        for (let m = cx - 1; m <= cx + 1 && !trap; m++) for (let n = cy - 1; n <= cy + 1 && !trap; n++) for (const o of cells.get(m + ',' + n) || []) {
          const to = Math.min(left, o.to, off === undefined ? Infinity : off, q === me ? diedAt : Infinity);
          const since = Math.max(from, o.from);      // (put down under someone, or only shown once it closed)
          if (to - since < HELD || Math.hypot(o.x - x, o.y - y) > IN_TRAP) continue;
          const owner = bySid(o.owner, from);
          if (o.owner === q.sid || (owner && mates(owner, q, from))) continue;
          trap = { o, owner, since }; break;
        }
        if (!trap || (!at && T.t[0] === 0) || caught.get(trap.o) > from - 3000) { if (trap) caught.set(trap.o, left); continue; }
        caught.set(trap.o, left);
        const t = trap.since;
        if (q === me) add('trap', t, trap.owner ? `Caught in ${name(trap.owner)}'s trap` : 'Caught in a trap');
        else if (trap.o.owner === me.sid) add('trap', t, `Trapped ${name(q)}`);
        else if (trap.owner && mates(trap.owner, me, from)) add('trap', t, `${name(q)} is caught in your clan's trap`);
      }
    }

    // ---- weapon upgrades: a new weapon, or a better material for one you have ----
    const L = me.look, tier = new Map(), slots = [false, false]; let begun = '';
    for (let i = 0; i < L.t.length; i++) {
      const { weapon: w, tier: x } = L.v[i], s = w >= SECOND ? 1 : 0; if (!WEAPONS[w] || L.t[i] > diedAt) continue;
      if (!i && L.t.length > 1 && L.t[1] <= L.t[0]) continue;       // (engine.js starts everyone with nothing)
      if (w === 0 && !x && L.t[i] < 1000) { tier.clear(); slots[0] = slots[1] = false; begun = ''; }      // a new life: what was held before it doesn't count
      if (!tier.has(w)) {
        // the first one of each slot was there already, if the recording began in the middle of a life
        const had = !begun || (!slots[s] && begun === 'middle');
        if (!begun) begun = w === 0 && !x ? 'start' : 'middle';
        tier.set(w, x); slots[s] = true;
        if (!had && L.t[i] >= 1000) add('weapon', L.t[i], `Got the ${TIER[x] ? TIER[x] + ' ' : ''}${WEAPONS[w]}`);
      } else if (x > tier.get(w)) { tier.set(w, x); if (L.t[i] >= 1000) add('weapon', L.t[i], `${WEAPONS[w]} is now ${TIER[x] || 'better'}`); }
    }

    // ---- your base: buildings of yours broken, out of a group that stood for a while ----
    const own = R.objects.filter((o) => o.id >= 0 && o.owner === me.sid && o.id !== TRAP && o.id !== PAD), lost = [];
    for (const o of own) {
      if (!o.broken || o.to > diedAt - 100 || o.to - o.from < BASE_AGE) continue;
      const t = o.to; let n = 0;
      for (const p of own) if (p !== o && p.from <= t - BASE_AGE && p.to > t - BASE_LULL && Math.hypot(p.x - o.x, p.y - o.y) < BASE_REACH) n++;
      if (n + 1 < BASE_SIZE || byYou(o, t)) continue;
      lost.push(o);
    }
    // taken down by yourself: your swing reached it and nobody else's did
    function byYou(o, t) {
      const swung = (q) => { for (let i = E.last(q.hits.t, t + 60); i >= 0 && q.hits.t[i] >= t - 250; i--) { if (!q.track.seenAt(q.hits.t[i])) continue; q.track.at(q.hits.t[i], a); if (Math.hypot(o.x - a.x, o.y - a.y) <= (E.REACH[q.hits.weapon[i]] || 0) + o.scale + 40) return true; } return false; };
      return swung(me) && !R.players.some((q) => q !== me && !mates(q, me, t) && swung(q));
    }
    lost.sort((p, q) => p.to - q.to);
    for (let i = 0; i < lost.length;) {
      let j = i; while (j + 1 < lost.length && lost[j + 1].to - lost[j].to <= BASE_LULL) j++;
      const n = j - i + 1; add('base', lost[i].to, n === 1 ? 'A building of your base is broken' : `Your base loses ${n} buildings`); i = j + 1;
    }
    const order = new Map(TYPES.map((x, i) => [x.id, i]));
    return out.sort((p, q) => p.t - q.t || order.get(p.type) - order.get(q.type));
  }
  const api = { find, TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReplayMoments = api;
})(typeof window !== 'undefined' ? window : globalThis);
