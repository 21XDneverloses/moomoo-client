'use strict';
// Match Replay: turns a recording (record.js) into something that can be shown
// at any moment. Everything becomes a track over time, so jumping anywhere costs
// the same as playing. No drawing in here; runs in the viewer page and in Node.
(function (root) {
  const OP = { PLAYER: 1, MOVES: 2, LOOK: 3, GONE: 4, HP: 5, ATTACK: 6, ANIMALS: 7, AGONE: 8, SHOT: 9, OBJ: 10, OBJDEL: 11, OBJOWNER: 12, TEXT: 13, KILLS: 14, DEATH: 15, LEFT: 16, KIND: 17, TURRET: 18, VALUE: 19, RAW: 20, KEY: 21, MOUSE: 22, WHEEL: 23, FPS: 24, VIEW: 25 };
  const LEN = { 1: 10, 3: 10, 5: 2, 6: 3, 9: 7, 11: 1, 12: 1, 13: 3, 14: 1, 15: 0, 16: 1, 17: 7, 18: 2, 19: 2, 20: 1, 21: 2, 22: 2, 23: 1, 24: 1, 25: 2 };   // values after [op, t]
  const EACH = { 2: 4, 4: 1, 7: 7, 8: 1, 10: 8 };                                                     // values per entry, after [op, t, count]
  const TICK = 111;           // the server's update (9 a second)

  // index of the last entry with ts[i] <= t, or -1
  function last(ts, t) {
    let lo = 0, hi = ts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m + 1; else hi = m; }
    return lo - 1;
  }
  const turn = (a, b, f) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return a + d * f; };

  class Track {             // where something was
    constructor() { this.t = []; this.x = []; this.y = []; this.d = []; this.seen = []; }   // seen: [from, to] pairs in ms
    show(t) { const s = this.seen, l = s.length; if (!l || s[l - 1] !== Infinity) s.push(t, Infinity); }
    hide(t) { const s = this.seen, l = s.length; if (l && s[l - 1] === Infinity) s[l - 1] = t; }
    add(t, x, y, d) { this.t.push(t); this.x.push(x); this.y.push(y); this.d.push(d); this.show(t); }
    seenAt(t) { const s = this.seen, i = last(s, t); return i >= 0 && i % 2 === 0; }
    // the next time it is seen after t, or -1
    nextSeen(t) { for (let i = 0; i < this.seen.length; i += 2) if (this.seen[i] > t) return this.seen[i]; return -1; }
    at(t, out) {
      const i = last(this.t, t);
      if (i < 0) { out.x = this.x[0]; out.y = this.y[0]; out.d = this.d[0]; return out; }
      const j = i + 1;
      out.x = this.x[i]; out.y = this.y[i]; out.d = this.d[i];
      if (j < this.t.length) {
        // The server leaves out whoever stands still: they start moving one update before the next entry.
        const from = Math.max(this.t[i], this.t[j] - TICK * 1.5);
        // came back after being off screen, or a teleport: no sliding across the map
        const cut = this.seenAt(t) && Math.hypot(this.x[j] - this.x[i], this.y[j] - this.y[i]) < 700 && last(this.seen, this.t[j]) === last(this.seen, t);
        if (t > from && cut) {
          const f = (t - from) / Math.max(1, this.t[j] - from);
          out.x += (this.x[j] - out.x) * f; out.y += (this.y[j] - out.y) * f; out.d = turn(out.d, this.d[j], f);
        }
      }
      return out;
    }
  }
  // Which way someone faces on the screen: from how they were drawn when an update came to where it says, in one update's time.
  Track.prototype.facing = function (t) {
    const i = last(this.t, t); if (i < 0) return this.d[0];
    let d = null;
    for (let j = Math.max(0, i - 8); j <= i; j++) {
      const end = j === i ? t : this.t[j + 1];
      const fresh = d === null || last(this.seen, this.t[j]) !== last(this.seen, this.t[j - 1]);
      d = fresh ? this.d[j] : turn(d, this.d[j], Math.min(1, (end - this.t[j]) / TICK));
    }
    return d;
  };
  class Steps {             // a value that changes in steps
    constructor() { this.t = []; this.v = []; }
    add(t, v) { this.t.push(t); this.v.push(v); }
    at(t) { const i = last(this.t, t); return i < 0 ? this.v[0] : this.v[i]; }
  }

  // Replays from before 1.0.70 miss whoever the game knew already and who was off your screen when it began:
  // they only move. They are put in where that starts, without a name (it isn't in the file).
  function complete(chunks) {
    const known = new Set();
    return chunks.map((c) => {
      const d = c.data, out = []; let from = 0;
      for (let i = 0; i + 1 < d.length;) {
        const op = d[i], each = EACH[op], n = each ? d[i + 2] : 1, p = i + (each ? 3 : 2), size = each || LEN[op];
        if (size === undefined || !(n >= 0) || p + n * size > d.length) break;
        if (op === OP.PLAYER) known.add(d[p]); else if (op === OP.LEFT) known.delete(d[p]);
        else if (op === OP.MOVES) for (let k = p; k < p + n * 4; k += 4) if (!known.has(d[k])) { known.add(d[k]); out.push(d.subarray(from, i), [OP.PLAYER, d[i + 1], d[k], -1, d[k + 1], d[k + 2], d[k + 3], 100, 100, 35, 0, 2]); from = i; }
        i = p + n * size;
      }
      if (!out.length) return c;
      out.push(d.subarray(from)); const data = new Float32Array(out.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of out) { data.set(x, o); o += x.length; }
      return { ...c, data };
    });
  }

  // chunks: [{ strings: [..], data: Float32Array }]
  function build(chunks) {
    chunks = complete(chunks);
    const strings = [], S = (i) => (i >= 0 && strings[i] != null ? strings[i] : '');
    const players = [], bySid = new Map(), animals = [], beast = new Map(), objects = [], obj = new Map(), kinds = new Map();
    const shots = [], texts = [], kills = [], deaths = [], turrets = new Map();
    let end = 0, me = null, damaged = false;
    const NOLOOK = { build: -1, weapon: 0, tier: 0, team: '', leader: 0, hat: 0, acc: 0, layer: 0 };
    const person = (sid) => bySid.get(sid);
    function closeObj(sid, t) { const o = obj.get(sid); if (o) { o.to = t; obj.delete(sid); } }

    for (const c of chunks) {
      for (const s of c.strings) strings.push(s);
      const d = c.data;
      let i = 0;
      while (i + 1 < d.length) {
        const op = d[i], t = d[i + 1]; let p = i + 2;
        let count = 1, size = LEN[op];
        if (size === undefined) { if (!EACH[op]) { damaged = true; break; } count = d[p++]; size = EACH[op]; }
        if (!(count >= 0) || p + count * size > d.length) { damaged = true; break; }
        i = p + count * size;
        if (t > end) end = t;
        if (op === OP.PLAYER) {
          const sid = d[p], name = S(d[p + 1]);
          let q = bySid.get(sid);
          if (!q || q.name !== name) {      // (an sid is used again for the next player)
            if (q) q.track.hide(t);
            q = { key: players.length, sid, name, scale: d[p + 7], skin: d[p + 8], me: d[p + 9] === 1, track: new Track(), hp: new Steps(), look: new Steps(), hits: { t: [], weapon: [], hit: [] }, spawns: [] };
            players.push(q); bySid.set(sid, q);
            q.look.add(t, NOLOOK);
          }
          q.maxHp = d[p + 6]; q.hp.add(t, d[p + 5]); q.spawns.push(t);
          if (q.track.t.length && q.track.seenAt(t)) q.track.hide(t);
          // a join message has a place, but they are on your screen only once an update moves them
          if (d[p + 9]) q.track.add(t, d[p + 2], d[p + 3], d[p + 4] / 100);
          if (q.me) me = q;
        } else if (op === OP.MOVES) {
          for (let k = 0; k < count; k++, p += 4) { const q = person(d[p]); if (q) q.track.add(t, d[p + 1], d[p + 2], d[p + 3] / 100); }      // the game sends directions x100
        } else if (op === OP.RAW) {
          const s = S(d[p]); if (s && s.startsWith('["clan"')) try { const [sid, clan] = JSON.parse(s)[1], q = person(sid); if (q) q.clan = String(clan || '').slice(0, 20); } catch (e) { /* not readable */ }
        } else if (op === OP.LOOK) {
          const q = person(d[p]);
          if (q) q.look.add(t, { build: d[p + 1], weapon: d[p + 2], tier: d[p + 3], team: S(d[p + 4]), leader: d[p + 5], hat: d[p + 6], acc: d[p + 7], icon: d[p + 8], layer: d[p + 9] });
        } else if (op === OP.GONE) { for (let k = 0; k < count; k++) { const q = person(d[p + k]); if (q) q.track.hide(t); } }
        else if (op === OP.LEFT) { const q = person(d[p]); if (q) { q.track.hide(t); bySid.delete(d[p]); } }
        else if (op === OP.HP) { const q = person(d[p]); if (q) q.hp.add(t, d[p + 1]); }
        else if (op === OP.ATTACK) { const q = person(d[p]); if (q) { q.hits.t.push(t); q.hits.hit.push(d[p + 1]); q.hits.weapon.push(d[p + 2]); } }
        else if (op === OP.ANIMALS) {
          for (let k = 0; k < count; k++, p += 7) {
            const sid = d[p]; let b = beast.get(sid);
            if (!b || b.type !== d[p + 1]) { if (b) b.track.hide(t); b = { sid, type: d[p + 1], track: new Track(), hp: new Steps(), state: new Steps() }; beast.set(sid, b); animals.push(b); }
            b.track.add(t, d[p + 2], d[p + 3], d[p + 4] / 100);      // the game sends an animal's direction x100 (a player's too)
            if (!b.hp.t.length || b.hp.v[b.hp.v.length - 1] !== d[p + 5]) b.hp.add(t, d[p + 5]);
            if (!b.state.t.length || b.state.v[b.state.v.length - 1] !== d[p + 6]) b.state.add(t, d[p + 6]);
          }
        } else if (op === OP.AGONE) { for (let k = 0; k < count; k++) { const b = beast.get(d[p + k]); if (b) b.track.hide(t); } }
        else if (op === OP.SHOT) shots.push({ t, x: d[p], y: d[p + 1], dir: d[p + 2], range: d[p + 3], speed: d[p + 4], type: d[p + 5], layer: d[p + 6], ms: d[p + 4] > 0 ? d[p + 3] / d[p + 4] : 0 });
        else if (op === OP.OBJ) {
          for (let k = 0; k < count; k++, p += 8) {
            const sid = d[p], old = obj.get(sid);
            // the server sends an object again each time it comes into view
            if (old && old.x === d[p + 1] && old.y === d[p + 2] && old.id === d[p + 6] && old.type === d[p + 5]) { old.owner = d[p + 7]; continue; }
            if (old) old.to = t;
            const o = { sid, x: d[p + 1], y: d[p + 2], dir: d[p + 3], scale: d[p + 4], type: d[p + 5], id: d[p + 6], owner: d[p + 7], from: t, to: Infinity };
            obj.set(sid, o); objects.push(o);
          }
        } else if (op === OP.OBJDEL) { const o = obj.get(d[p]); if (o) o.broken = true; closeObj(d[p], t); }
        else if (op === OP.OBJOWNER) { for (const [sid, o] of obj) if (o.owner === d[p]) closeObj(sid, t); }
        else if (op === OP.TEXT) texts.push({ t, x: d[p], y: d[p + 1], v: d[p + 2] });
        else if (op === OP.KILLS) kills.push({ t, n: d[p] });
        else if (op === OP.DEATH) { deaths.push({ t }); if (me) me.hp.add(t, 0); }
        else if (op === OP.KIND) kinds.set(d[p], { src: S(d[p + 1]), name: S(d[p + 2]), scale: d[p + 3], health: d[p + 4], mlt: d[p + 5] || 1, boss: !!d[p + 6] });
        else if (op === OP.TURRET) { const o = obj.get(d[p]); if (o) { let l = turrets.get(o); if (!l) turrets.set(o, l = { t: [], d: [] }); l.t.push(t); l.d.push(d[p + 1]); } }
      }
    }
    for (const q of players) for (let k = 1; k < q.track.seen.length; k += 2) if (q.track.seen[k] === Infinity) q.track.seen[k] = end + 1;
    for (const q of animals) for (let k = 1; k < q.track.seen.length; k += 2) if (q.track.seen[k] === Infinity) q.track.seen[k] = end + 1;

    const at = { x: 0, y: 0, d: 0 };
    // The server never says who you killed: it is the player whose health ran out
    // right then (or who went off screen), closest to your last damage number.
    function victim(t) {
      const hit = texts.filter((x) => x.v > 0 && t - x.t < 500 && x.t - t < 150).pop();
      let best = null, bd = Infinity;
      for (const q of players) {
        if (q.me || !q.track.t.length) continue;
        const h = q.hp.t.some((ht, k) => q.hp.v[k] <= 0 && Math.abs(ht - t) < 400);
        const g = q.track.seen.some((s, k) => k % 2 === 1 && Math.abs(s - t) < 400);
        if (!h && !g) continue;
        q.track.at(t, at);
        const dist = (hit ? Math.hypot(at.x - hit.x, at.y - hit.y) : 0) + (h ? 0 : 200);
        if (dist < bd && dist < 500) { bd = dist; best = q; }
      }
      return best;
    }
    const events = [];
    for (let k = 0; k < kills.length; k++) {
      if (!(kills[k].n > (k ? kills[k - 1].n : 0))) continue;
      const v = victim(kills[k].t);
      events.push({ type: 'kill', t: kills[k].t, text: v ? 'Killed ' + (v.name || 'unknown') : 'Kill', who: v });
    }
    for (const x of deaths) events.push({ type: 'death', t: x.t, text: 'You died', who: me });
    events.sort((a, b) => a.t - b.t);

    const watch = (q) => q.track.seen.reduce((s, v, k) => s + (k % 2 ? v : -v), 0);
    for (const q of players) q.onScreen = q.track.t.length ? watch(q) : 0;
    const seenPlayers = players.filter((q) => q.track.t.length).sort((a, b) => (b.me - a.me) || b.onScreen - a.onScreen);
    return { duration: end, players: seenPlayers, me, animals: animals.filter((b) => b.track.t.length), objects, shots, texts, events, kinds, turrets, damaged, kills };
  }

  // What another player saw as numbers: their healing, and the damage they did.
  // The server only sent you your own numbers, but it sent everyone's health,
  // swings, shots and buildings. A health loss goes to whoever's swing, shot or
  // spike explains it; one that nothing explains (poison, off screen) is left out.
  // -> [{ t, x, y, v }] like R.texts: v > 0 damage, v < 0 healing
  const REACH = [65, 70, 75, 110, 118, 142, 110, 65, 70, 0, 75, 0, 0, 0, 125, 0], DAMAGE = [25, 30, 35, 35, 40, 45, 20, 20, 1, 0, 10, 0, 0, 0, 0, 0], BODY = 35, HALF = Math.PI / 2.6 + 0.35;
  const BOWS = new Set([9, 12, 13, 15]), SPIKES = new Set([6, 7, 8, 9]), TURRET_ITEM = 17, TURRET_HAT = 53, BULLET = 1;
  const off = (a, b) => Math.abs(turn(0, b - a, 1));
  function hitsOf(R) {
    if (R.dealt) return R.dealt;
    const dealt = R.dealt = new Map(), p = { x: 0, y: 0, d: 0 }, v = { x: 0, y: 0, d: 0 }, w = { x: 0, y: 0, d: 0 };
    const mates = (a, b) => a === b || (!!a.team && a.team === b.team);
    const spikes = R.objects.filter((o) => SPIKES.has(o.id) && o.owner >= 0), guns = R.objects.filter((o) => o.id === TURRET_ITEM && o.owner >= 0);
    const bySid = (sid, t) => R.players.filter((q) => q.sid === sid && q.spawns[0] <= t).pop() || null;     // (an sid is used again)
    // who fired each shot: an arrow starts two body widths in front of its owner, who holds a bow
    const shooter = (s) => {
      if (s.by !== undefined) return s.by;
      let best = null, bd = 100;
      for (const q of R.players) {
        if (!q.track.seenAt(s.t)) continue;
        const L = q.look.at(s.t);
        // (a hat put on in that update is told just after its shot)
        if (s.type === BULLET ? L.hat !== TURRET_HAT && q.look.at(s.t + 150).hat !== TURRET_HAT : !(L.build < 0 && BOWS.has(L.weapon))) continue;
        q.track.at(s.t, p); const ahead = s.type === BULLET ? 0 : 2 * q.scale, d = Math.hypot(s.x - p.x - ahead * Math.cos(s.dir), s.y - p.y - ahead * Math.sin(s.dir)); if (d < bd) { bd = d; best = q; }
      }
      if (s.type === BULLET) for (const o of guns) if (o.from <= s.t && o.to >= s.t) { const d = Math.hypot(s.x - o.x, s.y - o.y); if (d < bd) { bd = d; best = bySid(o.owner, s.t); } }
      return (s.by = best);
    };
    const shotT = R.shots.map((s) => s.t);
    function give(u, t, amount, size, slack, left) {
      u.track.at(t, v);
      const mine = u.look ? u.look.at(t) : { team: '' };
      let best = null, bs = Infinity;
      const offer = (q, score) => { if (q && q !== u && !mates(q.look.at(t), mine) && score < bs) { bs = score; best = q; } };
      for (const q of R.players) {
        for (let i = last(q.hits.t, t + 60); i >= 0 && q.hits.t[i] >= t - slack; i--) {
          const weapon = q.hits.weapon[i], reach = REACH[weapon] || 0, dmg = DAMAGE[weapon] || 0;
          // The game's own "hit" mark is not always set when a player was hit: then the amount has to fit the weapon.
          const fits = q.hits.hit[i] || (amount >= dmg * 0.5 && amount <= dmg * 2) || (left <= 0 && amount <= dmg * 2);
          if (!reach || !fits) continue;
          // Knockback has moved them by the time it is told: the closest they were in the last updates counts.
          let a = 9, d = Infinity;
          for (const back of [0, TICK, 2 * TICK]) {
            const when = q.hits.t[i] - back; if (!u.track.seenAt(when) || !q.track.seenAt(when)) continue;
            u.track.at(when, w); q.track.at(when, p);
            const dist = Math.hypot(w.x - p.x, w.y - p.y); if (dist < d) { d = dist; a = off(Math.atan2(w.y - p.y, w.x - p.x), p.d); }
          }
          if (d <= reach + size + 45 && (a <= HALF || d < size + BODY)) offer(q, a + Math.abs(t - q.hits.t[i]) / 200 + (q.hits.hit[i] ? 0 : 0.3));
        }
      }
      for (let i = last(shotT, t); i >= 0 && shotT[i] > t - 2500; i--) {
        const s = R.shots[i], dx = v.x - s.x, dy = v.y - s.y, along = dx * Math.cos(s.dir) + dy * Math.sin(s.dir), side = Math.abs(dy * Math.cos(s.dir) - dx * Math.sin(s.dir));
        if (along < -size || along > s.range + size || side > size + 35) continue;
        if (Math.abs(along - s.speed * (t - s.t)) > size + s.speed * 130) continue;     // not there yet, or past
        offer(shooter(s), 0.5 + side / 100);
      }
      if (u.look) for (const o of spikes) if (o.from <= t && o.to >= t - 60) { const d = Math.hypot(v.x - o.x, v.y - o.y) - o.scale - size; if (d < 30) offer(bySid(o.owner, t), 1 + Math.max(0, d) / 50); }
      if (!best) return;
      if (!dealt.has(best)) dealt.set(best, []);
      dealt.get(best).push({ t, x: v.x, y: v.y, v: amount, to: u });
    }
    // was off screen in between: their health may have changed unseen
    const watched = (u, a, b) => u.track.seenAt(a) && last(u.track.seen, a) === last(u.track.seen, b);
    for (const u of R.players) for (let k = 1; k < u.hp.t.length; k++) {
      const t = u.hp.t[k], drop = Math.round(Math.max(0, u.hp.v[k - 1]) - Math.max(0, u.hp.v[k]));      // (your death is 0, then the server's own number below 0)
     
      if (drop > 0 && !u.spawns.includes(t) && (u.hp.v[k - 1] >= u.maxHp || u.me || watched(u, u.hp.t[k - 1], t - 1))) give(u, t, drop, u.scale, 130, u.hp.v[k]);
    }
    for (const b of R.animals) { const kind = R.kinds.get(b.type); for (let k = 1; k < b.hp.t.length; k++) { const drop = Math.round(b.hp.v[k - 1] - b.hp.v[k]); if (drop > 0 && watched(b, b.hp.t[k - 1], b.hp.t[k] - 1)) give(b, b.hp.t[k], drop, kind ? kind.scale : 70, 240, b.hp.v[k]); } }
    return dealt;
  }
  function numbers(R, q) {
    if (!q || q.me) return R.texts;
    if (q.numbers) return q.numbers;
    const list = (hitsOf(R).get(q) || []).slice(), at = { x: 0, y: 0, d: 0 };
    for (let k = 1; k < q.hp.t.length; k++) {
      const t = q.hp.t[k], up = Math.round(q.hp.v[k] - q.hp.v[k - 1]);
      if (!(up > 0) || !(q.hp.v[k - 1] > 0) || q.spawns.includes(t) || !q.track.seenAt(t) || last(q.track.seen, q.hp.t[k - 1]) !== last(q.track.seen, t)) continue;
      q.track.at(t, at); list.push({ t, x: at.x, y: at.y, v: -up });
    }
    return (q.numbers = list.sort((a, b) => a.t - b.t));
  }

  // A file's bytes (already unpacked): [u32 json length][json padded to 4][u32 float count][floats] ...
  function parse(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [], dec = new TextDecoder();
    let i = 0;
    while (i + 8 <= u8.length) {
      const jl = dv.getUint32(i, true); i += 4;
      const pad = (4 - (jl % 4)) % 4;
      if (i + jl + pad + 4 > u8.length) break;
      let strings; try { strings = JSON.parse(dec.decode(u8.subarray(i, i + jl))); } catch (e) { break; }
      i += jl + pad;
      const n = dv.getUint32(i, true); i += 4;
      if (i + n * 4 > u8.length) break;
      out.push({ strings, data: new Float32Array(Uint8Array.prototype.slice.call(u8, i, i + n * 4).buffer)   /* a real copy, also of a Node Buffer */ });
      i += n * 4;
    }
    return out;
  }
  // Things that a swing hits are pushed 10 away from the player and glide back within half a second.
  // The recording has the swings and if they hit; what they reached follows from the places.
  // -> where thing o is off its place at t: [x, y]
  const PUSH = 10, REST = 900, CELL = 400, ANGLE = Math.PI / 2.6;
  function pushes(R) {
    if (R.pushed) return R.pushed;
    const pushed = R.pushed = new Map(), cells = new Map(), p = { x: 0, y: 0, d: 0 };
    for (const o of R.objects) { const c = Math.floor(o.x / CELL) + ',' + Math.floor(o.y / CELL); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(o); }
    for (const q of R.players) for (let i = 0; i < q.hits.t.length; i++) {
      const t = q.hits.t[i], reach = REACH[q.hits.weapon[i]]; if (!q.hits.hit[i] || !reach || !q.track.seenAt(t)) continue;
      q.track.at(t, p); const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
      for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (const o of cells.get(a + ',' + b) || []) {
        if (o.from > t || o.to < t || Math.hypot(o.x - p.x, o.y - p.y) - o.scale > reach) continue;
        const d = Math.atan2(o.y - p.y, o.x - p.x); if (off(d, p.d) > ANGLE) continue;
        if (!pushed.has(o)) pushed.set(o, []); pushed.get(o).push([t, Math.cos(d) * PUSH, Math.sin(d) * PUSH]);
      }
    }
    for (const l of pushed.values()) l.sort((a, b) => a[0] - b[0]);
    return pushed;
  }
  function pushAt(R, o, t, out = [0, 0]) {
    out[0] = out[1] = 0; const l = pushes(R).get(o); if (!l) return out;
    for (let i = l.length - 1; i >= 0; i--) { const ago = t - l[i][0]; if (ago < 0) continue; if (ago > REST) break; const f = Math.pow(0.99, ago); out[0] += l[i][1] * f; out[1] += l[i][2] * f; }
    return out;
  }
  // Where you aimed at t. The recording has the mouse 30 times a second, without the very end of a move:
  // between two places it is in the middle, and when it rests the server's answer says where it stopped.
  // moves: { t, x, y }, view: the size of the game's window
  function aimAt(moves, me, view, t) {
    const i = Math.max(0, last(moves.t, t)), a = moves.t[i], b = i + 1 < moves.t.length ? moves.t[i + 1] : Infinity;
    const at = (x, y) => Math.atan2(y - view.h / 2, x - view.w / 2), f = (t - a) / (b - a);
    if (!(t > a)) return at(moves.x[i], moves.y[i]);
    if (b - a <= 100) return at(moves.x[i] + (moves.x[i + 1] - moves.x[i]) * f, moves.y[i] + (moves.y[i + 1] - moves.y[i]) * f);
    const d = at(moves.x[i], moves.y[i]), then = a + 350;
    if (b - a < 400 || !me || !me.track.seenAt(then)) return d;
    return turn(d, me.track.d[last(me.track.t, then)], Math.min(1, (t - a) / 33));
  }
  function pack(strings, floats) {
    const j = new TextEncoder().encode(JSON.stringify(strings)), pad = (4 - (j.length % 4)) % 4;
    const out = new Uint8Array(8 + j.length + pad + floats.length * 4), dv = new DataView(out.buffer);
    dv.setUint32(0, j.length, true); out.set(j, 4); dv.setUint32(4 + j.length + pad, floats.length, true);
    out.set(new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength), 8 + j.length + pad);
    return out;
  }
  const api = { OP, LEN, EACH, complete, build, parse, pack, last, numbers, hitsOf, REACH, pushAt, aimAt, Track, Steps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReplayEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
