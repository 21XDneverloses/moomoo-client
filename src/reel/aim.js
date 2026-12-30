'use strict';
// Highlight reel: what the match data of a clip says about its kills: where the
// enemy was on the screen, when the fight began, your hits, and which way you went.
// Runs in its own thread, so a long match doesn't hold up the app.
//   aimOf(bytes, { fromMs, kills: [clip ms], names }) -> { at, fight, hits, swings, go, come, tale, name, foes } (plan.js: aims)
const { workerData, parentPort, isMainThread } = require('worker_threads');
const fs = require('fs');
const E = require('../replay/engine');
const { unpackFile } = require('../replay/compact');
const LATE = 38, STEP = 80, BEFORE = 7000, W = 1920, H = 1080;       // (the video shows a moment LATE ms after the data has it)

function aimOf(bytes, { fromMs, kills, w, h }) {
  const R = E.build(E.parse(bytes)), me = R.me, out = { at: {}, fight: {}, hits: [], swings: [], go: {}, come: {}, tale: {}, foes: {}, name: (me && me.name) || '' }; if (!me || !me.track.t.length) return out;
  const p = { x: 0, y: 0, d: 0 }, v = { x: 0, y: 0, d: 0 }, scale = Math.max(w / W, h / H) || 1, dealt = E.hitsOf(R), hits = dealt.get(me) || [], team = (q, t) => q.look.at(t).team || '';
  const data = (t) => fromMs + t - LATE, events = R.events.filter((e) => e.type === 'kill');
  const end = Math.max(0, ...kills) + 6000; for (const x of R.texts) { const t = x.t - fromMs + LATE; if (x.v > 0 && t >= 0 && t <= end) out.hits.push(Math.round(t)); }
  for (const x of me.hits.t) { const t = x - fromMs + LATE; if (t >= 0 && t <= end) out.swings.push(Math.round(t)); }
  for (const k of kills) {
    const T = data(k), ev = events.filter((e) => Math.abs(e.t - T) < 700).sort((a, b) => Math.abs(a.t - T) - Math.abs(b.t - T))[0], foe = ev && ev.who; if (!foe) continue;
    if (foe.name) out.foes[k] = foe.name.slice(0, 40);
    // How it went: how low you were (just before, and a little earlier), how many fought you, and if you had anything to do with it
    { const low = (a, b) => { let v = 1; for (let i = 0; i < me.hp.t.length; i++) if (me.hp.t[i] <= b && (i + 1 >= me.hp.t.length || me.hp.t[i + 1] > a) && me.hp.v[i] > 0) v = Math.min(v, me.hp.v[i] / (me.maxHp || 100)); return Math.round(v * 100) / 100; }, mine = team(me, T), them = new Set([foe]);
      for (const [q, l] of dealt) if (q !== me && !(mine && team(q, T) === mine) && l.some((x) => x.to === me && x.t > T - 7000 && x.t <= T + 100)) them.add(q);
      for (const x of hits) if (x.to && x.to.look && x.to !== me && x.t > T - 7000 && x.t <= T + 100) them.add(x.to);
      const n = hits.filter((x) => x.to === foe && x.t > T - 8000 && x.t <= T + 100).length; let far = 9999; if (me.track.seenAt(T) && foe.track.seenAt(T - 100)) { me.track.at(T, p); foe.track.at(T - 100, v); far = Math.round(Math.hypot(p.x - v.x, p.y - v.y)); }
      out.tale[k] = { low: low(T - 4000, T), before: low(T - 10000, T - 2500), foes: them.size, hits: n, far }; }
    // The game's camera follows you, always a little behind (1 % of the way each millisecond).
    const l = []; let cx = null, cy = null, dead = null;
    for (let t = T - BEFORE - 1500; t <= T + 3000; t += 20) {
      if (t < 0 || !me.track.seenAt(t)) continue; me.track.at(t, p); if (cx === null) { cx = p.x; cy = p.y; } else { const f = 1 - Math.exp(-0.2); cx += (p.x - cx) * f; cy += (p.y - cy) * f; }
      if (t < T - BEFORE || Math.round((t - T) / 20) % (STEP / 20)) continue;
      if (t <= T && foe.track.seenAt(t)) { foe.track.at(t, v); dead = { x: v.x, y: v.y }; } else if (t > T) { if (!dead) break; v.x = dead.x; v.y = dead.y; } else continue;
      l.push([Math.round(t - fromMs + LATE), (v.x - cx) * scale / w + 0.5, (v.y - cy) * scale / h + 0.5]);
    }
    // smoothed over half a second, so the camera doesn't jump when they dodge
    if (l.length) out.at[k] = l.map((q, i) => { let x = 0, y = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(l.length - 1, i + 3); j++) if (Math.abs(l[j][0] - q[0]) < 400) { x += l[j][1]; y += l[j][2]; n++; } return [q[0], Math.round(x / n * 1e4) / 1e4, Math.round(y / n * 1e4) / 1e4]; });
    const mine = hits.filter((x) => x.to === foe && x.t <= T + 60 && x.t > T - 12000).map((x) => x.t); let first = mine.length ? mine[mine.length - 1] : T; for (let i = mine.length - 2; i >= 0 && first - mine[i] < 2500; i--) first = mine[i];
    out.fight[k] = Math.round(Math.min(k, first - fromMs + LATE));
    if (me.track.seenAt(T) && me.track.seenAt(T + 500)) { me.track.at(T + 200, p); me.track.at(T + 700, v); const dx = v.x - p.x, dy = v.y - p.y; if (Math.hypot(dx, dy) > 60) out.go[k] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; }
    if (me.track.seenAt(T - 1800) && me.track.seenAt(T - 900)) { me.track.at(T - 1800, p); me.track.at(T - 900, v); const dx = v.x - p.x, dy = v.y - p.y; if (Math.hypot(dx, dy) > 110) out.come[k] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; }
  }
  return out;
}

if (!isMainThread && workerData && workerData.mmcReel) {
  for (const job of workerData.jobs) { let aim = null; try { aim = aimOf(unpackFile(fs.readFileSync(job.file)), job); } catch { /* no data: the reel does without */ } parentPort.postMessage({ id: job.id, aim }); }
}
module.exports = { aimOf };
