'use strict';
// Highlight reel: plays the small copies of the clips (pre.js) for the preview. What
// each coming moment shows is known before (plan.js srcAt), so only those pictures are
// decoded, a little ahead of time, and the next shot is ready before its cut.
/* global ReelPlan, VideoDecoder, EncodedVideoChunk */
(function (root) {
  const P = ReelPlan, PIECE = 1000, AHEAD = 1100, KEEP = 120;
  class ReelSmooth {
    // o: { url(name), pure(shot) -> { on, late }, fx(), step() -> ms from one drawn picture to the next }
    constructor(o) { this.o = o; this.have = new Map(); this.pieces = new Map(); this.on = new Map(); this.left = 0; this.hold = null; this.holdKey = ''; this.supported = typeof VideoDecoder !== 'undefined'; }
    key(s, n) { return s.clip + '|' + (this.o.pure(s).on ? 1 : 0) + '|' + n; }
    // from when to when a shot is seen, and which pieces of its clip that takes
    span(L, i) { const x = L.shots[i], p = L.shots[i - 1]; return [x.t0 - (p ? p.over || 0 : 0), x.t1 + (x.over || 0)]; }
    parts(L, i, T) { const x = L.shots[i], { late } = this.o.pure(x.shot), fx = this.o.fx(), [a, b] = this.span(L, i), at = (t) => Math.max(0, P.srcAt(x, t, fx) - late), from = Math.floor(at(T === undefined ? a : Math.max(a, Math.min(b, T))) / PIECE), end = Math.max(0, Math.floor((x.shot.durMs - late - 2) / PIECE)), to = Math.min(end, Math.floor((at(b) + 20) / PIECE)), l = []; for (let n = Math.min(from, end); n <= to; n++) l.push(n); return l; }
    // everything the reel needs, the nearest first
    need(L, T) { const n = L.shots.length, at = n ? P.shotAt(L, T) : 0, out = new Map(); for (let k = 0; k < n; k++) { const i = (at + k) % n, s = L.shots[i].shot; for (const p of this.parts(L, i)) out.set(this.key(s, p), [s.clip, this.o.pure(s).on ? 1 : 0, p]); } return [...out.values()]; }
    set(have) { const now = new Map(Object.entries(have)); for (const k of this.pieces.keys()) if (now.get(k) !== this.have.get(k)) this.pieces.delete(k); this.have = now; }
    add(key, name) { if (name && this.have.get(key) !== name) this.pieces.delete(key); if (name) this.have.set(key, name); else this.have.delete(key); }
    can(L, i, T) { return this.supported && this.parts(L, i, T).every((p) => this.have.has(this.key(L.shots[i].shot, p))); }
    piece(key) {
      let p = this.pieces.get(key); if (p) { this.pieces.delete(key); this.pieces.set(key, p); return p; }
      p = fetch(this.o.url(this.have.get(key))).then((r) => { if (!r.ok) throw new Error('gone'); return r.arrayBuffer(); }).then((b) => { const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let at = 4 + n; return { ...h, desc: h.desc ? Uint8Array.from(atob(h.desc), (c) => c.charCodeAt(0)) : null, samples: h.samples.map(([ts, size, start]) => { const s = { ts, start: !!start, data: new Uint8Array(b, at, size) }; at += size; return s; }) }; });
      p.catch(() => { this.pieces.delete(key); this.have.delete(key); }); this.pieces.set(key, p); while (this.pieces.size > KEEP) this.pieces.delete(this.pieces.keys().next().value); return p;
    }
    // Shot i from T on (to: until then). Its pictures come as they are asked for by at().
    stream(L, i, T, to) { const x = L.shots[i], { late } = this.o.pure(x.shot), fx = this.o.fx(), [a, b] = this.span(L, i), want = [], STEP = this.o.step(); for (let t = Math.max(a, T); t <= Math.min(b, to === undefined ? b : to) + STEP; t += STEP) want.push(Math.max(0, P.srcAt(x, t, fx) - late) * 1000 + 500); return new Stream(this.parts(L, i, T).map((p) => this.key(x.shot, p)), want, late, (k) => this.piece(k), Math.min(12, 3 + Math.ceil(50 / STEP))); }
    sign(L, i) { const x = L.shots[i], p = L.shots[i - 1], fx = this.o.fx(); return JSON.stringify([x.shot.clip, x.shot.from, x.shot.to, x.shot.role, x.shot.flat, x.shot.stay, x.slow, x.big, x.t1 - x.t0, x.over, p ? p.over : 0, x.kills.map((q) => [q.src, q.t - x.t0]), fx.ramps, fx.slow, fx.freeze, fx.rush, fx.vary, !!x.warp, this.o.pure(x.shot).on]); }
    // Each tick while it plays: the shots that are seen now or soon have their pictures on the way
    keep(L, T) {
      const wanted = new Set(); for (let i = P.shotAt(L, T), n = 0; i < L.shots.length && n < 4; i++, n++) { const [a, b] = this.span(L, i); if (a > T + AHEAD) break; if (b >= T) wanted.add(i); } { const i = P.shotAt(L, T); if (i > 0 && T < L.shots[i - 1].t1 + (L.shots[i - 1].over || 0)) wanted.add(i - 1); }
      for (const [i, q] of this.on) if (!wanted.has(i) || (q.turn !== this.turn && q.sign !== this.sign(L, i))) { q.s.close(); this.on.delete(i); } else q.turn = this.turn;
      for (const i of wanted) if (!this.on.has(i) && this.can(L, i, T)) this.on.set(i, { s: this.stream(L, i, T), sign: this.sign(L, i), turn: this.turn }); for (const q of this.on.values()) q.s.pump();
    }
    changed() { this.turn = (this.turn || 0) + 1; }
    // -> { cur, next, late } the picture shot i shows at src (and the one after it), or null
    at(i, src) { const q = this.on.get(i); if (!q || q.s.err) return null; const r = q.s.at(src); return r && { ...r, late: q.s.late }; }
    playing(i) { const q = this.on.get(i); return !!q && !q.s.err; }
    async warm(L, T, ms) { this.keep(L, T); const t0 = performance.now(), i = P.shotAt(L, T); while (this.playing(i) && !this.on.get(i).s.frames.length && performance.now() - t0 < ms) { this.keep(L, T); await new Promise((r) => setTimeout(r, 4)); } }
    // One picture while it stands still, until the real one is there. then(): it came
    still(L, i, T, then) {
      const key = this.sign(L, i) + '|' + Math.round(T - L.shots[i].t0); if (this.holdKey === key) return this.hold; if (!this.can(L, i, T)) return null; this.next = { key, L, i, T, then }; if (this.busy) return null; this.busy = true;
      (async () => { while (this.next) { const n = this.next; this.next = null; const s = this.stream(n.L, n.i, n.T, n.T - 1), src = P.srcAt(n.L.shots[n.i], n.T, this.o.fx()), t0 = performance.now(); let r = null; while (!s.err && performance.now() - t0 < 1500) { s.pump(); r = s.at(src); if (r && (s.ended || r.next)) break; await new Promise((q) => setTimeout(q, 3)); } if (r) { const f = r.cur.clone(); this.drop(); this.hold = { cur: f, late: s.late }; this.holdKey = n.key; } s.close(); if (r && !this.next) n.then(); } })().catch(() => {}).finally(() => { this.busy = false; }); return null;
    }
    drop() { if (this.hold) this.hold.cur.close(); this.hold = null; this.holdKey = ''; }
    rest() { for (const q of this.on.values()) q.s.close(); this.on.clear(); }
  }
  class Stream {
    constructor(keys, want, late, piece, most) {
      this.most = most;       // (so many pictures wait ready: about 50 ms)
      this.late = late; this.frames = []; this.out = 0; this.feed = null; this.pos = 0; this.err = null; this.ended = false; this.last = -1; this.closed = false; this.stuck = 0; this.seen = -1;
      Promise.all(keys.map(piece)).then((l) => { if (this.closed) return; this.plan(l, want); this.pump(); }).catch((e) => { this.err = e; });
    }
    // Which pictures have to be decoded: from each start of a group to the last one of it that is shown
    plan(l, want) {
      const all = []; for (const p of l) for (const s of p.samples) if (!all.length || s.ts > all[all.length - 1].s.ts || s.start) { if (all.length && s.ts <= all[all.length - 1].s.ts && !s.start) continue; all.push({ s, p, show: false }); }
      let i = 0; const ts = (k) => all[k].s.ts; for (const w of want) { while (i + 1 < all.length && ts(i + 1) <= w) i++; all[i].show = true; if (i + 1 < all.length) all[i + 1].show = true; }        // (and the next: in slow motion the two melt together)
      const feed = []; for (let a = 0; a < all.length;) { let b = a + 1; while (b < all.length && !all[b].s.start) b++; let z = -1; for (let k = a; k < b; k++) if (all[k].show) z = k; for (let k = a; k <= z; k++) feed.push(all[k]); a = b; } this.feed = feed; this.shows = new Set(feed.filter((q) => q.show).map((q) => q.s.ts));
    }
    open(p) { const c = { codec: p.codec, codedWidth: p.w, codedHeight: p.h, optimizeForLatency: true, hardwareAcceleration: 'no-preference' }; if (p.desc) c.description = p.desc; if (!this.dec) this.dec = new VideoDecoder({ error: (e) => { this.err = this.err || e; }, output: (f) => { const due = this.shows.has(f.timestamp); if (due) this.out--; if (this.closed || !due || f.timestamp <= this.last) return f.close(); this.last = f.timestamp; this.frames.push(f); } }); this.dec.configure(c); this.p = p; }
    pump() {
      if (this.closed || this.err || !this.feed) return; try {
        while (this.pos < this.feed.length && this.frames.length < this.most && (!this.dec || this.dec.decodeQueueSize < 12) && (this.out <= this.most || this.idle())) {
          const q = this.feed[this.pos++]; if (this.p !== q.p && q.s.start) { const same = this.p && this.p.codec === q.p.codec && this.p.w === q.p.w && String(this.p.desc) === String(q.p.desc); if (same) this.p = q.p; else this.open(q.p); }
          if (q.show) this.out++; this.dec.decode(new EncodedVideoChunk({ type: q.s.start ? 'key' : 'delta', timestamp: q.s.ts, data: q.s.data }));
        }
        if (this.pos >= this.feed.length && !this.ended && !this.flushing && this.dec) { this.flushing = true; this.dec.flush().then(() => { this.ended = true; }, () => {}); }
      } catch (e) { this.err = e; }
    }
    // some decoders give nothing back before they have had a few more
    idle() { const n = this.out; if (this.dec.decodeQueueSize || n !== this.seen) { this.seen = n; this.stuck = performance.now(); return false; } return performance.now() - this.stuck > 25; }
    at(src) {
      const ts = Math.max(0, src - this.late) * 1000 + 500, l = this.frames; while (l.length > 1 && l[1].timestamp <= ts) l.shift().close();
      // far behind (the computer was busy): go on from the group that is shown now
      if (this.feed && this.pos < this.feed.length && l.length && l[l.length - 1].timestamp < ts - 250000) { let k = -1; for (let j = this.pos; j < this.feed.length && this.feed[j].s.ts <= ts; j++) if (this.feed[j].s.start) k = j; if (k > this.pos) this.pos = k; }
      this.pump(); return l.length ? { cur: l[0], next: l[1] || null } : null;
    }
    close() { this.closed = true; for (const f of this.frames) f.close(); this.frames = []; if (this.dec && this.dec.state !== 'closed') this.dec.close(); this.feed = null; }
  }
  root.ReelSmooth = ReelSmooth;
})(window);
