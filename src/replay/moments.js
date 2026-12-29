'use strict';
// Match Replay: finds the moments worth going back to. It only reads what
// engine.js made of a recording, so it works on every replay ever saved, and it
// writes nothing: your own markers are kept elsewhere (store.js) and untouched.
//   find(R) -> [{ type, t, text, who }], in order of time; about(list, player) picks one player's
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

  // The moments of everyone who was on your screen. Each has `who` it is about; `dup` = told by the other
  // side as well ("Killed bob" and "Killed by zoe"), so the list of everyone shows it once.
  function find(R) {
    const out = [], me = R.me, a = { x: 0, y: 0, d: 0 }, b = { x: 0, y: 0, d: 0 };
    if (!me) return out;
    const add = (type, who, t, text, more) => { const m = { type, t: Math.max(0, Math.round(t)), text, who, auto: true, ...more }; out.push(m); return m; };
    const name = (q) => (q && q.name) || 'unknown';
    const secs = (ms) => Math.max(1, Math.round(ms / 1000)) + ' s';
    const bySid = (sid, t) => R.players.filter((q) => q.sid === sid && q.spawns[0] <= t).pop() || null;      // (an sid is used again)
    const team = (q, t) => q.look.at(t).team;
    const mates = (p, q, t) => p === q || (!!team(p, t) && team(p, t) === team(q, t));
    const push = (map, k, v) => { let l = map.get(k); if (!l) map.set(k, l = []); l.push(v); };

    // ---- every hit between players, in order: { t, v, by, to } ----
    const hits = [], hitsTo = new Map();
    for (const [by, list] of E.hitsOf(R)) for (const h of list) if (h.to && h.to.look) hits.push({ t: h.t, v: h.v, by, to: h.to, x: h.x, y: h.y });
    hits.sort((p, q) => p.t - q.t); for (const h of hits) push(hitsTo, h.to, h);
    const lastHit = (q, t, ms) => (hitsTo.get(q) || []).filter((h) => Math.abs(h.t - t) < ms).pop();

    // ---- kills and deaths. The server only counts yours; someone else's is their health running out ----
    const mine = R.events.filter((e) => e.type === 'kill'), deaths = new Map(), kills = new Map();
    for (const e of R.events) if (e.type === 'death') { const h = lastHit(me, e.t, 600); push(deaths, me, { t: e.t, by: h && h.by }); }
    for (const q of R.players) if (q !== me) for (let i = 1; i < q.hp.t.length; i++) {
      if (!(q.hp.v[i] <= 0 && q.hp.v[i - 1] > 0)) continue;
      const t = q.hp.t[i], yours = mine.some((k) => k.who === q && Math.abs(k.t - t) < 1000), h = lastHit(q, t, 100);
      push(deaths, q, { t, by: yours ? me : h && h.by });
    }
    for (const k of mine) { add('kill', me, k.t, k.text); if (k.who && !(deaths.get(k.who) || []).some((d) => Math.abs(d.t - k.t) < 1000)) push(deaths, k.who, { t: k.t, by: me }); }
    for (const [q, list] of deaths) for (const d of list) {
      add('death', q, d.t, d.by ? 'Killed by ' + name(d.by) : 'Died', { dup: !!d.by && q !== me });
      if (d.by && d.by !== me) { add('kill', d.by, d.t, 'Killed ' + name(q), { dup: q === me }); push(kills, d.by, d.t); }
    }
    // (the count can go up by more than one in one update)
    R.kills.forEach((k, i) => { const n = i ? k.n - R.kills[i - 1].n : 1; for (let j = 0; k.n > 0 && j < n; j++) push(kills, me, k.t); });
    for (const [q, each] of kills) {
      each.sort((x, y) => x - y);
      for (let i = 0; i < each.length;) {
        let j = i; while (j + 1 < each.length && each[j + 1] - each[j] <= CHAIN) j++;
        const n = j - i + 1, took = each[j] - each[i];
        if (n > 1) add('multi', q, each[i], (n === 2 ? 'Double kill' : n === 3 ? 'Triple kill' : n + ' kills') + (took >= 500 ? ' in ' + secs(took) : ''));
        i = j + 1;
      }
    }
    const diedIn = (q, from, to) => (deaths.get(q) || []).some((d) => d.t >= from && d.t <= to);

    // ---- health: close escapes, big hits ----
    const watched = (q, x, y) => q === me || (q.track.seenAt(x) && E.last(q.track.seen, x) === E.last(q.track.seen, y));       // on your screen all that time
    // list of { t, v, who } -> the bursts of at least BIG, one marker for the same person within 3 s (the largest)
    function bursts(q, list, text, dup) {
      let old = null;
      for (let i = 0; i < list.length;) {
        const who = list[i].who; let sum = 0, j = i, by = null;
        for (; j < list.length && list[j].t - list[i].t <= BURST && list[j].who === who; j++) { sum += list[j].v; by = by || list[j].by; }
        if (sum < BIG) { i++; continue; }
        const v = Math.round(sum);
        if (old && old.who === who && list[i].t - old.t < 3000) { if (v > old.v) { old.v = v; old.e.text = text(who, v, by); } }
        else old = { who, v, t: list[i].t, e: add('hit', q, list[i].t, text(who, v, by), { dup: dup(who, by) }) };
        i = j;
      }
    }
    for (const q of R.players) {
      const hp = q.hp, max = q.maxHp || 100; let old = null;
      for (let i = 1; i < hp.t.length; i++) {
        if (!(hp.v[i] > 0 && hp.v[i] <= max * LOW && hp.v[i - 1] > max * LOW)) continue;
        let low = hp.v[i], j = i, safe = 0;
        while (j < hp.t.length && !safe) { if (hp.v[j] <= 0) break; low = Math.min(low, hp.v[j]); if (hp.v[j] >= max * SAFE) safe = hp.t[j]; else j++; }
        const t = hp.t[i], end = Math.max(safe, t + SURVIVE);
        if (safe && !q.spawns.includes(safe) && !diedIn(q, t, end) && R.duration >= t + SURVIVE && watched(q, t, end)) {
          const text = (v) => `Got away with ${Math.max(1, Math.round(v))} HP`;
          if (old && t - old.until < SURVIVE) { old.low = Math.min(old.low, low); old.until = safe; old.e.text = text(old.low); }        // dipped again right after: still the same escape
          else old = { low, until: safe, e: add('escape', q, t, text(low)) };
        }
        i = Math.max(i, j);
      }
      const took = [];
      for (let i = 1; i < hp.t.length; i++) {
        const v = Math.max(0, hp.v[i - 1]) - Math.max(0, hp.v[i]), t = hp.t[i];
        if (!(v > 0) || q.spawns.includes(t) || !watched(q, hp.t[i - 1], t - 1)) continue;
        const h = lastHit(q, t, 1); if (!h && diedIn(q, t - 100, t + 100)) continue;      // (a death with nothing known about it: it has its own marker)
        took.push({ t, v, who: q, by: h && h.by });
      }
      bursts(q, took, (_, v, by) => (by ? `Took ${v} from ${name(by)}` : `Took ${v} damage`), (_, by) => !!by && q !== me);
      if (q !== me) bursts(q, hits.filter((h) => h.by === q).map((h) => ({ t: h.t, v: h.v, who: h.to })), (o, v) => `Hit ${name(o)} for ${v}`, (o) => o === me);
    }
    // your own numbers are exact; a number belongs to whoever is nearest to it. Animals don't count.
    const onAnimal = (x, d) => R.animals.some((q) => { if (!q.track.seenAt(x.t - 60)) return false; q.track.at(x.t, b); return Math.hypot(b.x - x.x, b.y - x.y) < d; });
    const given = [];
    for (const x of R.texts) {
      if (!(x.v > 0)) continue;
      let who = null, d = 160;
      for (const q of R.players) { if (q === me || !q.track.seenAt(x.t - 60)) continue; q.track.at(x.t, a); const n = Math.hypot(a.x - x.x, a.y - x.y); if (n < d) { d = n; who = q; } }
      if (who && !onAnimal(x, d)) given.push({ t: x.t, v: x.v, who });
    }
    bursts(me, given, (q, v) => `Hit ${name(q)} for ${v}`, () => false);

    // ---- big fights: players hurting each other, close together. One marker, for everyone who was in it ----
    const open = [];
    const close = (F) => {
      const n = F.who.size, ms = F.last - F.t; if (ms < 2500) return;
      const text = n > 2 ? `Fight between ${n} players` : 'Long duel between ' + [...F.who].map(name).join(' and ');
      if ((n >= FIGHT_PEOPLE && F.sum >= FIGHT_DAMAGE) || F.sum >= DUEL_DAMAGE) add('fight', null, F.t, text + ', ' + secs(ms), { in: F.who });
    };
    for (const h of hits) {
      for (let i = open.length - 1; i >= 0; i--) if (h.t - open[i].last > LULL) close(open.splice(i, 1)[0]);
      let F = open.find((f) => Math.hypot(f.x - h.x, f.y - h.y) <= NEAR);
      if (!F) open.push(F = { t: h.t, sum: 0, who: new Set() });
      F.last = h.t; F.x = h.x; F.y = h.y; F.sum += h.v; F.who.add(h.by).add(h.to);
    }
    open.forEach(close);

    // ---- bosses: when one comes on your screen, and when it falls ----
    for (const q of R.animals) {
      const kind = R.kinds.get(q.type); if (!kind || !kind.boss) continue;
      const seen = q.track.seen, who = kind.name || 'Boss';
      for (let i = 0; i < seen.length; i += 2) if (!i || seen[i] - seen[i - 1] > 60000) add('boss', null, seen[i], who + ' appears');
      let fell = -1; for (let i = 0; i < q.hp.t.length && fell < 0; i++) if (q.hp.v[i] <= 0) fell = q.hp.t[i];
      // the server may only take it away: it fell if your last number was all the health it had left
      const gone = seen[seen.length - 1], left = q.hp.v[q.hp.v.length - 1];
      if (fell < 0 && gone < R.duration) { q.track.at(gone, a); if (R.texts.some((x) => x.v >= left && Math.abs(gone - x.t) < 400 && Math.hypot(a.x - x.x, a.y - x.y) < 300)) fell = gone; }
      if (fell >= 0) add('boss', null, fell, who + ' is killed');
    }

    // ---- traps: someone stands still in a pit trap that isn't theirs or their clan's ----
    const cells = new Map(), CELL = 200, cell = (x, y) => Math.floor(x / CELL) + ',' + Math.floor(y / CELL);
    for (const o of R.objects) if (o.id === TRAP) push(cells, cell(o.x, o.y), o);
    if (cells.size) for (const q of R.players) {
      const T = q.track, caught = new Map();
      for (let i = 0; i < T.t.length; i++) {
        const x = T.x[i], y = T.y[i]; let j = i;                 // (turning sends the same place again)
        while (j + 1 < T.t.length && Math.hypot(T.x[j + 1] - x, T.y[j + 1] - y) < 3) j++;
        const from = T.t[i], died = (deaths.get(q) || []).find((d) => d.t >= from), left = Math.min(j + 1 < T.t.length ? T.t[j + 1] : R.duration, died ? died.t : Infinity), off = T.seen[E.last(T.seen, from) + 1];
        const at = i; i = j;
        const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); let trap = null;
        for (let m = cx - 1; m <= cx + 1 && !trap; m++) for (let n = cy - 1; n <= cy + 1 && !trap; n++) for (const o of cells.get(m + ',' + n) || []) {
          const to = Math.min(left, o.to, off === undefined ? Infinity : off);
          const since = Math.max(from, o.from);      // (put down under someone, or only shown once it closed)
          if (to - since < HELD || Math.hypot(o.x - x, o.y - y) > IN_TRAP) continue;
          const owner = bySid(o.owner, from);
          if (o.owner === q.sid || (owner && mates(owner, q, from))) continue;
          trap = { o, owner, since }; break;
        }
        if (!trap || (!at && T.t[0] === 0) || caught.get(trap.o) > from - 3000) { if (trap) caught.set(trap.o, left); continue; }
        caught.set(trap.o, left);
        add('trap', q, trap.since, trap.owner ? `Caught in ${name(trap.owner)}'s trap` : 'Caught in a trap', { dup: !!trap.owner && q !== me });
        if (trap.owner) add('trap', trap.owner, trap.since, `Trapped ${name(q)}`, { dup: q === me });
      }
    }

    // ---- weapon upgrades: a new weapon, or a better material for one they have ----
    for (const q of R.players) {
      const L = q.look, tier = new Map(), slots = [false, false]; let begun = '';
      for (let i = 0; i < L.t.length; i++) {
        const { weapon: w, tier: x } = L.v[i], s = w >= SECOND ? 1 : 0; if (!WEAPONS[w]) continue;
        if (!i && L.t.length > 1) continue;       // (engine.js starts everyone with nothing)
        // the plain hammer again: a new life, or the first moment still had the last one's weapon
        if (w === 0 && !x && [...tier.keys()].some((k) => k > 0)) { tier.clear(); slots[0] = slots[1] = false; begun = ''; }
        if (!tier.has(w)) {
          // the first one of each slot was there already, if you first saw them in the middle of a life
          const had = !begun || (!slots[s] && begun === 'middle');
          if (!begun) begun = w === 0 && !x ? 'start' : 'middle';
          tier.set(w, x); slots[s] = true;
          if (!had && L.t[i] >= 1000) add('weapon', q, L.t[i], `Got the ${TIER[x] ? TIER[x] + ' ' : ''}${WEAPONS[w]}`);
        } else if (x > tier.get(w)) { tier.set(w, x); if (L.t[i] >= 1000) add('weapon', q, L.t[i], `${WEAPONS[w]} is now ${TIER[x] || 'better'}`); }
      }
    }

    // ---- bases: buildings broken, out of a group that stood for a while ----
    const owned = new Map(); for (const o of R.objects) if (o.id >= 0 && o.id !== TRAP && o.id !== PAD) push(owned, o.owner, o);
    const swung = (q, o, t) => { for (let i = E.last(q.hits.t, t + 60); i >= 0 && q.hits.t[i] >= t - 250; i--) { if (!q.track.seenAt(q.hits.t[i])) continue; q.track.at(q.hits.t[i], a); if (Math.hypot(o.x - a.x, o.y - a.y) <= (E.REACH[q.hits.weapon[i]] || 0) + o.scale + 40) return true; } return false; };
    for (const own of owned.values()) {
      const lost = new Map();
      for (const o of own) {
        const t = o.to; if (!o.broken || t - o.from < BASE_AGE) continue;
        const q = bySid(o.owner, o.from); if (!q || diedIn(q, o.from, t + 100)) continue;
        let n = 0; for (const p of own) if (p !== o && p.from <= t - BASE_AGE && p.to > t - BASE_LULL && Math.hypot(p.x - o.x, p.y - o.y) < BASE_REACH) n++;
        // taken down by themselves: their swing reached it and nobody else's did
        if (n + 1 < BASE_SIZE || (swung(q, o, t) && !R.players.some((p) => p !== q && !mates(p, q, t) && swung(p, o, t)))) continue;
        push(lost, q, t);
      }
      for (const [q, ts] of lost) {
        ts.sort((x, y) => x - y);
        for (let i = 0; i < ts.length;) {
          let j = i; while (j + 1 < ts.length && ts[j + 1] - ts[j] <= BASE_LULL) j++;
          const n = j - i + 1; add('base', q, ts[i], n === 1 ? 'Base loses a building' : `Base loses ${n} buildings`); i = j + 1;
        }
      }
    }
    const order = new Map(TYPES.map((x, i) => [x.id, i]));
    return out.sort((p, q) => p.t - q.t || order.get(p.type) - order.get(q.type));
  }
  // the ones about one player (bosses are everyone's), or with no player: all of them, each once
  const about = (list, q) => list.filter((m) => (!q ? !m.dup : m.who ? m.who === q : !m.in || m.in.has(q)));
  const api = { find, about, TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReplayMoments = api;
})(typeof window !== 'undefined' ? window : globalThis);
