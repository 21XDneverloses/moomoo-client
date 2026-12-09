// Live counter for MooMoo Client: how many clients are open right now.
// A client POSTs /v1/online?id=<random hex, new each launch> about once a
// minute; the reply is { online: N }, the number of ids seen in the last
// 150 s. Nothing else is received or kept: no IPs, no logs, nothing on disk
// (the ids live only in this object's memory).
const TTL_MS = 150 * 1000;
const MAX_IDS = 100000;
const ID_RE = /^[0-9a-f]{16,64}$/;

const reply = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
});

export class Counter {
  constructor(state, env) { this.seen = new Map(); }

  // Ids are re-inserted on every ping, so the Map is oldest-first: stop at
  // the first one that is still fresh.
  prune(now) {
    for (const [id, t] of this.seen) {
      if (now - t <= TTL_MS) break;
      this.seen.delete(id);
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const now = Date.now();
    this.prune(now);
    if (request.method === 'POST') {
      const id = (url.searchParams.get('id') || '').toLowerCase();
      if (!ID_RE.test(id)) return reply({ error: 'bad id' }, 400);
      if (url.searchParams.get('bye') === '1') this.seen.delete(id);
      else if (this.seen.has(id) || this.seen.size < MAX_IDS) { this.seen.delete(id); this.seen.set(id, now); }
    }
    return reply({ online: this.seen.size });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/v1/online') return reply({ error: 'not found' }, 404);
    if (request.method !== 'GET' && request.method !== 'POST') return reply({ error: 'method not allowed' }, 405);
    const stub = env.COUNTER.get(env.COUNTER.idFromName('global'));
    return stub.fetch(request);
  },
};
