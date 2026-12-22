// The clip host (share/worker.js), no Cloudflare needed.
//   node test/share-test.mjs
import { fakeEnv } from './killclipper/share-host.mjs';
let fails = 0; const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };
const { env, led, files, kv, worker } = fakeEnv();
const req = (m, p, body, headers = {}) => worker.fetch(new Request('https://h.test' + p, { method: m, ...(body ? { body, headers: { 'content-length': String(body.length), ...headers } } : { headers }) }), env);
const clip = Buffer.alloc(5000, 7); clip.write('\0\0\0\x18ftypisom', 0, 'latin1');
let r = await req('POST', '/v1/clip?title=' + encodeURIComponent('<b>"x"</b>'), clip), j = await r.json();
ok(r.status === 200 && j.url === 'https://h.test/c/' + j.id && files.size === 1, 'upload gives a link');
let p = await req('GET', '/c/' + j.id), h = await p.text();
ok(p.status === 200 && !h.includes('<b>') && h.includes('&lt;b&gt;') && h.includes(`og:video" content="https://h.test/v/${j.id}.mp4`) && !h.includes(j.token), 'page: title escaped, preview tags, no token');
let v = await req('GET', `/v/${j.id}.mp4`, null, { range: 'bytes=4-7' });
ok(v.status === 206 && v.headers.get('content-range') === 'bytes 4-7/5000' && await v.text() === 'ftyp', 'video: ranges');
ok((await req('GET', `/v/${j.id}.mp4`, null, { range: 'bytes=9999-' })).status === 416, 'video: past the end');
ok((await req('DELETE', '/v1/clip/' + j.id, null, { authorization: 'Bearer nope' })).status === 403 && files.size === 1, 'delete needs the token');
ok((await req('DELETE', '/v1/clip/' + j.id, null, { authorization: 'Bearer ' + j.token })).status === 200 && !files.size && (await req('GET', '/c/' + j.id)).status === 404, 'delete with the token');
r = await req('POST', '/v1/clip', Buffer.alloc(5000, 1)); ok(r.status === 415 && !files.size && !kv.size, 'not a video: refused and removed');
r = await req('POST', '/v1/clip', clip, { 'content-length': '96000000' }); ok(r.status === 413, 'too large');
for (let i = 0; i < 20; i++) r = await req('POST', '/v1/clip', clip, { 'cf-connecting-ip': '1.2.3.4' }); ok(r.status === 429, 'one address: limited');
kv.set('c:big', { id: 'big', size: 8.9999999e9, expires: Date.now() + 1e6 }); r = await req('POST', '/v1/clip', clip, { 'cf-connecting-ip': '5.6.7.8' }); ok(r.status === 507, 'storage full');
const real = Date.now, n = files.size; Date.now = () => real() + 31 * 86400e3; await led.alarm(); Date.now = real;
ok(n > 0 && !files.size && !kv.size, 'after 30 days everything is deleted');
ok((await req('GET', '/../x')).status === 404 && (await req('PUT', '/v1/clip')).status === 404, 'nothing else answers');
console.log(fails ? fails + ' FAILED' : 'share: all tests passed'); process.exit(fails ? 1 : 0);
