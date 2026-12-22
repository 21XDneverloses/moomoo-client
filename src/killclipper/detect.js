'use strict';
// Killclipper: finds your kills and deaths and how they happened. Runs in the
// game page, on what gamedata.js has already read from the server's messages.
// It draws nothing, sends nothing to the game and does nothing while
// Killclipper is off.
//
// The game has no kill feed: the server only raises your kill count. Who and
// how is worked out from the messages around it: your damage numbers (value and
// place), your swings and shots, and the spikes, traps and boost pads near the
// victim. What does not fit anything is "Unknown".

module.exports = function killclipperDetect(initial) {
  const cfg = { on: !!(initial && initial.killclipper) };
  const WEAPONS = ['Tool Hammer', 'Hand Axe', 'Great Axe', 'Short Sword', 'Katana', 'Polearm', 'Bat', 'Daggers', 'Stick',
    'Hunting Bow', 'Great Hammer', 'Wooden Shield', 'Crossbow', 'Repeater Crossbow', 'McGrabby', 'Musket'];
  // damage before tier and hats (game data)
  const W_DMG = [25, 30, 35, 35, 40, 45, 20, 20, 1, 25, 10, 0, 35, 30, 0, 50];
  const PROJ_WEAPON = { 0: 9, 2: 12, 3: 13, 5: 15 };
  const RANGED = { 9: 'Bow', 12: 'Bow', 13: 'Bow', 15: 'Musket' };
  const SPIKES = { 6: ['Spikes', 20, 49], 7: ['Greater Spikes', 35, 52], 8: ['Poison Spikes', 30, 52], 9: ['Spinning Spikes', 45, 52] };
  const TRAP = 15, BOOST = 16, BODY = 35;
  const TIERS = [1, 1.1, 1.18, 1.18 * 1.18], HATS = [1, 1.5, 0.75, 1.125];   // Bull Helmet x1.5, Soldier Helmet x0.75 on the victim
  const near = (v, base) => base > 0 && TIERS.some((t) => HATS.some((h) => Math.abs(v - base * t * h) <= 1));
  const BULL = 7, SOLDIER = 6;
  // the amount this hit must have had, from the tier and the two hats we saw
  const exact = (t, w) => Math.abs(t.value - W_DMG[w.weapon] * (TIERS[w.tier] || 1) * (w.hat === BULL ? 1.5 : 1) * (hatOf(t) === SOLDIER ? 0.75 : 1)) <= 0.6;
  const spikeNear = (v, base) => [1, 0.75].some((h) => Math.abs(v - base * h) <= 1);

  let S = null;            // this life
  let lives = 0;
  const keep = (list, now, ms) => { while (list.length && now - list[0].at > ms) list.shift(); };
  const data = () => window[Symbol.for('mmc.gameData')];
  const pos = (p) => ({ x: p.toX != null ? p.toX : p.x, y: p.toY != null ? p.toY : p.y });
  const newLife = (now) => ({ life: ++lives, at: now, alive: true, kills: 0, texts: [], swings: [], shots: [], foes: [], drops: [], lastFoeShot: null, trail: new Map(), claimed: [] });

  // where a player was at a time (the last update before it)
  function where(sid, at) {
    const tr = S.trail.get(sid);
    if (!tr || !tr.length) return null;
    let best = tr[0];
    for (const p of tr) if (p.at <= at + 20) best = p;
    return best;
  }
  function objectsNear(p, ids, reach) {
    const out = [], G = data();
    for (const o of G.objects.values()) {
      if (!ids[o.id]) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d <= reach + (o.scale || 50)) out.push({ o, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  const mine = (o, self) => o.owner === self.sid || data().tribe.has(o.owner);

  // the player a damage number belongs to: the nearest one around that time
  function whose(t) {
    if (t.sid !== undefined) return t.sid;
    const self = data().self;
    let best = null, bd = 130;
    for (const [sid, tr] of S.trail) {
      if (sid === self.sid) continue;
      for (const p of tr) { if (Math.abs(p.at - t.at) > 250) continue; const d = Math.hypot(p.x - t.x, p.y - t.y); if (d < bd) { bd = d; best = sid; } }
    }
    return t.sid = best;
  }
  const hatOf = (t) => { const p = whose(t) != null && where(t.sid, t.at); return p ? p.hat : 0; };
  const nameOf = (sid) => { const tr = S.trail.get(sid); return tr && tr.length ? tr[tr.length - 1].name : ''; };

  // One hit you dealt: what made it? First what fits the amount exactly, then
  // what fits with any tier and hats (a hat can change inside one update).
  function sourceOf(t, self) {
    const swing = S.swings.filter((w) => w.hit && Math.abs(w.at - t.at) < 60).pop();
    const shots = S.shots.filter((w) => t.at - w.at < 1600 && t.at - w.at > -30);
    const spike = objectsNear(t, SPIKES, BODY + 60).find((s) => mine(s.o, self));
    const spikeIs = spike && Math.abs(t.value - SPIKES[spike.o.id][1] * (hatOf(t) === SOLDIER ? 0.75 : 1)) <= 0.6;
    if (swing && exact(t, swing)) return { kind: 'melee', weapon: swing.weapon };
    if (spikeIs) return { kind: 'spike', id: spike.o.id };
    if (swing && near(t.value, W_DMG[swing.weapon])) return { kind: 'melee', weapon: swing.weapon };
    if (spike && spikeNear(t.value, SPIKES[spike.o.id][1])) return { kind: 'spike', id: spike.o.id };
    const shot = shots.filter((s) => s.weapon != null && near(t.value, W_DMG[s.weapon])).pop();
    if (shot) return { kind: 'ranged', weapon: shot.weapon };
    if (Math.abs(t.value - 25) <= 1 || Math.abs(t.value - 18.75) <= 1) {
      if (shots.some((s) => s.turret)) return { kind: 'turret' };
      if (objectsNear(t, { 17: 1 }, 700).some((s) => mine(s.o, self))) return { kind: 'turret' };
    }
    // the amount fits nothing (a hat we don't know): take the only thing that was there
    if (swing && !spike && !shots.length) return { kind: 'melee', weapon: swing.weapon };
    if (spike && !swing && !shots.length) return { kind: 'spike', id: spike.o.id };
    return { kind: '' };
  }
  function boosted(sids, at) {
    const G = data();
    for (const sid of sids) for (const p of S.trail.get(sid) || []) {
      if (at - p.at > 900 || p.at > at + 20) continue;
      for (const o of G.objects.values()) if (o.id === BOOST && Math.abs(o.x - p.x) < 95 && Math.abs(o.y - p.y) < 95) return true;
    }
    return false;
  }
  const inTrap = (p, owned) => objectsNear(p, { [TRAP]: 1 }, 0).some((t) => owned(t.o));

  function victimOf(at) {
    for (let i = S.texts.length - 1; i >= 0; i--) {
      const t = S.texts[i];
      if (t.at > at + 60 || at - t.at > 400 || S.claimed.includes(t)) continue;
      const sid = whose(t);
      if (sid != null) return { sid, name: nameOf(sid), last: t };
    }
    return null;
  }
  function describeKill(at) {
    const G = data(), self = G.self, v = victimOf(at);
    if (!v) return { method: 'Unknown', weapon: '', victim: '' };
    const last = v.last, spot = { x: last.x, y: last.y };
    // every hit on that player in the moment before
    const hits = S.texts.filter((t) => !S.claimed.includes(t) && last.at - t.at >= 0 && last.at - t.at < 350 && whose(t) === v.sid).map((t) => ({ t, src: sourceOf(t, self) }));
    for (const h of hits) S.claimed.push(h.t);
    if (S.claimed.length > 40) S.claimed.splice(0, 20);
    const src = hits.length ? hits[hits.length - 1].src : { kind: '' };
    const weapons = [...new Set(hits.filter((h) => h.src.weapon != null).map((h) => h.src.weapon))];
    const total = hits.reduce((a, h) => a + h.t.value, 0);
    const name = src.weapon != null ? WEAPONS[src.weapon] : src.kind === 'spike' ? SPIKES[src.id][0] : src.kind === 'turret' ? 'Turret' : '';
    const done = (method, weapon) => ({ method, weapon, victim: v.name || '' });
    if (weapons.length >= 2 || (weapons.length === 1 && hits.some((h) => h.src.kind === 'turret') && total >= 90)) return done('Insta', weapons.map((w) => WEAPONS[w]).join(' + '));
    if (src.kind === 'spike' && boosted([self.sid, v.sid], last.at)) return done('Boost Spike', name);
    if (inTrap(where(v.sid, last.at) || spot, (o) => mine(o, self))) return done('Trap', name);
    if (src.kind === 'spike') return done('Spike', name);
    if (src.kind === 'melee') return done('Melee', name);
    if (src.kind === 'ranged') return done(RANGED[src.weapon] || 'Bow', name);
    if (src.kind === 'turret') return done('Turret', name);
    return done('Unknown', '');
  }
  function describeDeath(at) {
    const G = data(), self = G.self, me = where(self.sid, at) || pos(self);
    const foe = S.foes.filter((f) => at - f.at < 300 && f.d < 260).pop();
    const trap = inTrap(me, (o) => o.owner !== self.sid && !G.tribe.has(o.owner));
    if (foe) return { method: trap ? 'Trap' : foe.weapon != null && RANGED[foe.weapon] ? RANGED[foe.weapon] : 'Melee', weapon: WEAPONS[foe.weapon] || '', killer: foe.name || '' };
    const spike = objectsNear(me, SPIKES, BODY + 45).find((s) => !mine(s.o, self));
    if (spike) {
      const owner = G.players.get(spike.o.owner);
      return { method: boosted([self.sid], at) ? 'Boost Spike' : trap ? 'Trap' : 'Spike', weapon: SPIKES[spike.o.id][0], killer: (owner && owner.name) || '' };
    }
    return { method: 'Unknown', weapon: '', killer: '' };
  }
  function place(p) {
    // moomoo has one map; its parts are fixed (14400 wide, snow on top, desert at the bottom, a river across)
    if (!p) return '';
    if (Math.abs(p.y - 7200) < 362) return 'River';
    return p.y <= 2400 ? 'Snow' : p.y >= 12000 ? 'Desert' : 'Grassland';
  }
  function post(ev) {
    const self = data() && data().self;
    window.postMessage({ __mmc: 'kc', ev: { ...ev, matchMs: S ? Math.round(ev.when - S.at) : 0, streak: S ? S.kills || 0 : 0, place: place(self && pos(self)), ago: Math.round(performance.now() - ev.when) } }, '*');
  }

  // Called by gamedata.js after it has read a message.
  function tap(kind, args, now) {
    const G = data(), self = G && G.self;
    if (kind === 'spawn') { if (args[1]) S = newLife(now); return; }
    if (!self) return;
    if (!S) { if (!self.alive) return; S = newLife(now); S.kills = null; }     // switched on in the middle of a match: count not known yet
    const a = args[0], b = args[1];
    if (kind === 'move' && Array.isArray(a)) {
      const seen = new Set();
      const add = (sid) => {
        const p = G.players.get(sid);
        if (!p || seen.has(sid)) return;
        seen.add(sid);
        let tr = S.trail.get(sid); if (!tr) S.trail.set(sid, tr = []);
        const q = pos(p); tr.push({ at: now, x: q.x, y: q.y, name: p.name, hat: p.skinIndex }); keep(tr, now, 1600);
      };
      for (let i = 0; i + 3 < a.length; i += 4) add(a[i]);
      if (S.trail.size > seen.size) for (const [sid, tr] of S.trail) { keep(tr, now, 1600); if (!tr.length) S.trail.delete(sid); }
    } else if (kind === 'text' && args[2] > 0) { S.texts.push({ at: now, x: a, y: b, value: args[2] }); keep(S.texts, now, 3000); }
    else if (kind === 'attack') {
      if (a === self.sid) { S.swings.push({ at: now, hit: !!b, weapon: args[2], tier: self.weaponVariant, hat: self.skinIndex }); keep(S.swings, now, 2000); }
      else if (b) { const p = G.players.get(a); if (p && !G.tribe.has(a)) { const q = pos(p), m = pos(self); S.foes.push({ at: now, weapon: args[2], name: p.name, d: Math.hypot(q.x - m.x, q.y - m.y) }); keep(S.foes, now, 1500); } }
    } else if (kind === 'projectile') {
      if (G.wxp.shotAt === now) S.shots.push({ at: now, weapon: PROJ_WEAPON[args[5]] });
      else if (self.hatShotAt === now) S.shots.push({ at: now, turret: true });
      else {   // someone else's shot: they are the one holding that weapon near where it started
        const w = PROJ_WEAPON[args[5]];
        if (w != null) for (const p of G.players.values()) if (p !== self && p.setAt && p.setAt[w] === now) S.lastFoeShot = { at: now, weapon: w, name: p.name };
      }
      keep(S.shots, now, 2000);
    } else if (kind === 'health' && a === self.sid) {
      const f = S.lastFoeShot;
      if (f && now - f.at < 1500 && !S.foes.some((x) => now - x.at < 150)) S.foes.push({ at: now, weapon: f.weapon, name: f.name, d: 0 });
    } else if (kind === 'property' && a === 'kills' && Number.isFinite(b)) {
      const up = b > (S.kills == null ? b - 1 : S.kills);
      S.kills = b;
      if (!up) return;
      const life = S;
      // The server's messages of one update arrive in any order: wait for the rest.
      setTimeout(() => { const cur = S; S = life; try { fire(now); } finally { S = cur; } }, 170);
    } else if (kind === 'death' && S.alive) {
      S.alive = false;
      let d; try { d = describeDeath(now); } catch (e) { d = { method: 'Unknown', weapon: '', killer: '' }; }
      post({ type: 'death', when: now, victim: self.name || '', ...d });
    }
  }
  function fire(now) {
    let d; try { d = describeKill(now); } catch (e) { d = { method: 'Unknown', weapon: '', victim: '' }; }
    post({ type: 'kill', when: now, ...d });
  }

  const KEY = Symbol.for('mmc.gameTap');
  const apply = () => { window[KEY] = cfg.on ? tap : null; if (!cfg.on) S = null; };
  apply();
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__mmc === 'cfg' && e.data.key === 'killclipper') { cfg.on = !!e.data.value; apply(); }
  });
};
