'use strict';
// Reads the pictures of a clip with the page's video decoder, for the clip editor's and the reel's export.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Frames of the clip, forwards from anywhere: at(ms) -> the frame shown then (still owned here).
class Clip {
  constructor(src, fh) { this.src = src; this.fh = fh; this.S = src.samples; this.t0 = src.samples[0].ts; this.ready = []; this.cur = null; this.next = 0; this.err = null; this.start(0); }
  start(i) {
    this.stop();
    this.dec = new VideoDecoder({ error: (e) => { this.err = e; }, output: (f) => { this.ready.push(f); } });
    this.dec.configure({ codec: this.src.string, codedWidth: this.src.width, codedHeight: this.src.height, description: this.src.description, hardwareAcceleration: 'no-preference' });
    this.next = i; this.flushed = false;
  }
  stop() { if (this.dec && this.dec.state !== 'closed') this.dec.close(); for (const f of this.ready) f.close(); this.ready = []; if (this.cur) this.cur.close(); this.cur = null; }
  async at(ms) {
    const ts = this.t0 + ms * 1000 + 500;       // (half a millisecond of rounding)
    const near = this.near && this.S[this.near].ts <= ts ? this.near : 0;       // (from the last place on: a session has hundreds of thousands of frames)
    let key = near; for (let i = near; i < this.S.length && this.S[i].ts <= ts; i++) if (this.S[i].key) key = i;
    this.near = key;
    if ((this.cur && this.cur.timestamp > ts) || key > this.next) this.start(key);      // back, or far ahead
    for (;;) {
      while (this.ready.length && (this.ready[0].timestamp <= ts || !this.cur)) { if (this.cur) this.cur.close(); this.cur = this.ready.shift(); }
      if (this.err) throw this.err;
      if (this.ready.length) return this.cur;
      if (this.next < this.S.length) {
        if (this.dec.decodeQueueSize > 8) { await wait(1); continue; }
        const s = this.S[this.next++], data = Buffer.allocUnsafe(s.size); await this.fh.read(data, 0, s.size, s.at);
        this.dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.ts, data }));
      } else if (!this.flushed) { this.flushed = true; await this.dec.flush(); }
      else if (this.dec.decodeQueueSize === 0 && !this.ready.length) { if (!this.cur) throw new Error('the clip has no pictures'); return this.cur; }
      await wait(0);
    }
  }
}
module.exports = Clip;
