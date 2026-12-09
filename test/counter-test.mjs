// Live counter worker (counter/worker.js), no Cloudflare needed.
//   node test/counter-test.mjs
import worker, { Counter } from '../counter/worker.js';
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };
const c = new Counter({}, {});
const realNow = Date.now;
let now = 1_000_000;
Date.now = () => now;
const call = async (method, q = '') => {
  const r = await c.fetch(new Request('https://x/v1/online' + q, { method }));
  return { status: r.status, body: await r.json(), cache: r.headers.get('cache-control') };
};
const A = 'a'.repeat(32), B = 'b'.repeat(32);
let r = await call('GET');
ok(r.status === 200 && r.body.online === 0 && r.cache === 'no-store', 'empty count, no-store');
r = await call('POST', '?id=' + A); ok(r.body.online === 1, 'one ping counts 1');
r = await call('POST', '?id=' + A); ok(r.body.online === 1, 'same id twice still 1');
r = await call('POST', '?id=' + B); ok(r.body.online === 2, 'two ids count 2');
r = await call('POST', '?id=nothex'); ok(r.status === 400, 'bad id refused');
r = await call('POST', '?id=abc'); ok(r.status === 400, 'too short id refused');
now += 100000; await call('POST', '?id=' + A);   // A fresh, B 100 s old
now += 60000;                                     // A 60 s, B 160 s
r = await call('GET'); ok(r.body.online === 1, 'stale id dropped after 150 s (got ' + r.body.online + ')');
r = await call('POST', '?id=' + A + '&bye=1'); ok(r.body.online === 0, 'bye removes the id');
// routing
const env = { COUNTER: { idFromName: (n) => n, get: () => c } };
ok((await worker.fetch(new Request('https://x/'), env)).status === 404, 'other paths 404');
ok((await worker.fetch(new Request('https://x/v1/online', { method: 'PUT' }), env)).status === 405, 'PUT 405');
ok((await worker.fetch(new Request('https://x/v1/online', { method: 'POST' }), env)).status === 400, 'POST without id 400');
Date.now = realNow;
console.log(fails ? fails + ' FAILED' : 'counter: all tests passed');
process.exit(fails ? 1 : 0);
