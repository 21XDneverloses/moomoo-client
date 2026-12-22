// share/worker.js on a local port with stand-ins for Cloudflare's storage.
import http from 'node:http';
import { Readable } from 'node:stream';
import worker, { Ledger } from '../../share/worker.js';
export function fakeEnv() {
  const files = new Map(), kv = new Map(); let alarm = null;
  const CLIPS = {
    files,
    async put(k, body) { files.set(k, Buffer.from(await new Response(body).arrayBuffer())); },
    async head(k) { const b = files.get(k); return b ? { size: b.length } : null; },
    async get(k, o) { const b = files.get(k); if (!b) return null; const r = o && o.range, d = r ? b.subarray(r.offset, r.offset + r.length) : b; return { body: new Response(d).body, arrayBuffer: async () => new Uint8Array(d).buffer }; },
    async delete(k) { files.delete(k); },
  };
  const storage = { kv, async get(k) { return kv.get(k); }, async put(k, v) { kv.set(k, v); }, async delete(k) { kv.delete(k); }, async list() { return new Map(kv); }, async getAlarm() { return alarm; }, async setAlarm(t) { alarm = t; } };
  const env = { CLIPS }, led = new Ledger({ storage }, env);
  env.LEDGER = { idFromName: (n) => n, get: () => ({ fetch: (u, i) => led.fetch(new Request(u, i)) }) };
  return { env, led, files, kv, worker };
}
export function serve() {
  const f = fakeEnv();
  return new Promise((r) => {
    const s = http.createServer(async (q, a) => {
      const res = await worker.fetch(new Request(`http://127.0.0.1:${s.address().port}${q.url}`, { method: q.method, headers: q.headers, ...(q.method === 'POST' ? { body: Readable.toWeb(q), duplex: 'half' } : {}) }), f.env);
      a.writeHead(res.status, Object.fromEntries(res.headers)); a.end(Buffer.from(await res.arrayBuffer()));
    });
    s.listen(0, '127.0.0.1', () => r({ ...f, url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }));
  });
}
