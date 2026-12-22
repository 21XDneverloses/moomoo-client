// Shared Killclipper clips: a link for a clip somebody chose to share.
//   POST   /v1/clip?title=…     body = the MP4 (needs Content-Length)  -> { id, url, token, expires }
//   DELETE /v1/clip/<id>        authorization: Bearer <token>          -> { ok }
//   GET    /c/<id>              a page that plays it (with a preview for Discord)
//   GET    /v/<id>.mp4          the video (seeking works)
// The videos are in the CLIPS bucket (R2). The Ledger object counts them, so
// the bucket never grows past MAX_TOTAL, and deletes each one after KEEP_DAYS.
// Kept per clip: title, size, dates and the delete token. An uploader's address
// is only used for the hourly limit, in memory, and never written down.
const MAX_BYTES = 95e6;           // a request can't be larger than 100 MB on Cloudflare's free plan
const MAX_TOTAL = 9e9;            // R2's free storage is 10 GB
const KEEP_DAYS = 30;
const PER_HOUR = 15;              // uploads from one address
const DAY = 86400e3;

const HEAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEAD, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'MooMoo clip';
const random = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join('');

export class Ledger {
  constructor(state, env) {
    this.state = state; this.env = env; this.recent = new Map();
  }
  async all() { return this.state.storage.list({ prefix: 'c:' }); }
  async fetch(request) {
    const q = await request.json(), now = Date.now(), store = this.state.storage;
    if (q.do === 'reserve') {
      const times = (this.recent.get(q.ip) || []).filter((t) => now - t < 3600e3);
      if (times.length >= PER_HOUR) return reply({ error: 'Too many clips shared in the last hour. Try again later.' }, 429);
      let total = 0; for (const c of (await this.all()).values()) total += c.size;
      if (total + q.size > MAX_TOTAL) return reply({ error: 'The clip storage is full right now. Old links make room as they expire.' }, 507);
      times.push(now); this.recent.delete(q.ip); this.recent.set(q.ip, times);
      if (this.recent.size > 5000) this.recent.delete(this.recent.keys().next().value);
      const c = { id: random(12), token: random(32), title: q.title, size: q.size, at: now, expires: now + KEEP_DAYS * DAY };
      await store.put('c:' + c.id, c);
      if ((await store.getAlarm()) == null) await store.setAlarm(now + DAY / 4);
      return reply(c);
    }
    const c = /^[a-z0-9]{12}$/.test(q.id || '') ? await store.get('c:' + q.id) : null;
    if (!c || c.expires <= now) return reply({ error: 'not found' }, 404);
    if (q.do === 'get') return reply({ title: c.title, expires: c.expires, at: c.at });
    if (q.do === 'drop') {
      if (q.token !== c.token) return reply({ error: 'wrong token' }, 403);
      await this.env.CLIPS.delete(q.id + '.mp4'); await store.delete('c:' + q.id);
      return reply({ ok: true });
    }
    return reply({ error: 'bad request' }, 400);
  }
  // Four times a day: expired clips go.
  async alarm() {
    const now = Date.now(); let left = 0;
    for (const [k, c] of await this.all()) {
      if (c.expires > now) { left++; continue; }
      await this.env.CLIPS.delete(c.id + '.mp4'); await this.state.storage.delete(k);
    }
    if (left) await this.state.storage.setAlarm(now + DAY / 4);
  }
}

const page = (c, base, id) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(c.title)}</title><meta name="robots" content="noindex">
<meta property="og:type" content="video.other"><meta property="og:site_name" content="MooMoo Client"><meta property="og:title" content="${esc(c.title)}">
<meta property="og:url" content="${base}/c/${id}"><meta property="og:video" content="${base}/v/${id}.mp4"><meta property="og:video:secure_url" content="${base}/v/${id}.mp4">
<meta property="og:video:type" content="video/mp4"><meta property="og:video:width" content="1280"><meta property="og:video:height" content="720"><meta name="twitter:card" content="player">
<style>html{color-scheme:dark}body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0b0d10;color:#f3f5f1;font:15px/1.4 system-ui,sans-serif}
video{width:min(96vw,1280px);max-height:80vh;border-radius:10px;background:#000}h1{font-size:19px;margin:0 12px;overflow-wrap:anywhere}p{margin:0;color:#9aa197;font-size:13px}</style></head>
<body><h1>${esc(c.title)}</h1><video src="/v/${id}.mp4" controls autoplay muted loop playsinline></video><p>Recorded with MooMoo Client. This link works until ${new Date(c.expires).toISOString().slice(0, 10)}.</p></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url), m = request.method;
    const ledger = async (q) => { const r = await env.LEDGER.get(env.LEDGER.idFromName('global')).fetch('https://ledger/', { method: 'POST', body: JSON.stringify(q) }); return { status: r.status, ...(await r.json()) }; };
    if (url.pathname === '/v1/clip' && m === 'POST') {
      const size = Number(request.headers.get('content-length'));
      if (!(size > 1000)) return reply({ error: 'No clip was sent.' }, 411);
      if (size > MAX_BYTES) return reply({ error: 'That clip is too large to share.' }, 413);
      const c = await ledger({ do: 'reserve', size, title: clean(url.searchParams.get('title')), ip: request.headers.get('cf-connecting-ip') || '' });
      if (c.error) return reply({ error: c.error }, c.status);
      const key = c.id + '.mp4', undo = () => ledger({ do: 'drop', id: c.id, token: c.token });
      try { await env.CLIPS.put(key, request.body, { httpMetadata: { contentType: 'video/mp4' } }); } catch (e) { await undo(); return reply({ error: 'The upload was cut off.' }, 400); }
      const head = await env.CLIPS.get(key, { range: { offset: 0, length: 12 } });
      const b = head ? new Uint8Array(await head.arrayBuffer()) : [];
      if (String.fromCharCode(...b.slice(4, 8)) !== 'ftyp') { await undo(); return reply({ error: 'That is not a clip.' }, 415); }
      return reply({ id: c.id, url: `${url.origin}/c/${c.id}`, token: c.token, expires: c.expires });
    }
    let p = /^\/v1\/clip\/([a-z0-9]{12})$/.exec(url.pathname);
    if (p && m === 'DELETE') {
      const r = await ledger({ do: 'drop', id: p[1], token: (request.headers.get('authorization') || '').replace(/^Bearer /, '') });
      return r.error ? reply({ error: r.error }, r.status) : reply({ ok: true });
    }
    if (m !== 'GET' && m !== 'HEAD') return reply({ error: 'not found' }, 404);
    p = /^\/c\/([a-z0-9]{12})$/.exec(url.pathname);
    if (p) {
      const c = await ledger({ do: 'get', id: p[1] });
      if (c.error) return new Response('This clip is gone: the link expired or it was taken down.', { status: 404, headers: { ...HEAD, 'content-type': 'text/plain; charset=utf-8' } });
      return new Response(page(c, url.origin, p[1]), { headers: { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'content-security-policy': "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'" } });
    }
    p = /^\/v\/([a-z0-9]{12})\.mp4$/.exec(url.pathname);
    if (p) {
      const r = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '');
      const meta = await env.CLIPS.head(p[1] + '.mp4');
      if (!meta) return new Response('', { status: 404, headers: HEAD });
      const from = r ? Number(r[1]) : 0, to = r && r[2] ? Math.min(Number(r[2]), meta.size - 1) : meta.size - 1;
      if (from > to) return new Response('', { status: 416, headers: { ...HEAD, 'content-range': `bytes */${meta.size}` } });
      const h = { ...HEAD, 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': String(to - from + 1), 'cache-control': 'public, max-age=3600', ...(r ? { 'content-range': `bytes ${from}-${to}/${meta.size}` } : {}) };
      if (m === 'HEAD') return new Response(null, { status: r ? 206 : 200, headers: h });
      const o = await env.CLIPS.get(p[1] + '.mp4', { range: { offset: from, length: to - from + 1 } });
      return new Response(o.body, { status: r ? 206 : 200, headers: h });
    }
    return reply({ error: 'not found' }, 404);
  },
};
