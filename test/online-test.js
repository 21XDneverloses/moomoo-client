// Online counter client (src/online.js) against a fake fetch.
//   node test/online-test.js
'use strict';
const { createOnline } = require('../src/online');
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };
const tick = () => new Promise((r) => setTimeout(r, 20));
(async () => {
  const calls = []; const counts = [];
  let reply = { ok: true, status: 200, json: async () => ({ online: 7 }) };
  const fetch = async (u, opts) => { calls.push({ u, opts }); if (reply instanceof Error) throw reply; return reply; };
  const o = createOnline({ url: 'https://c.example/', fetch, onCount: (n) => counts.push(n) });
  ok(/^[0-9a-f]{32}$/.test(o.id), 'random 16-byte hex id');
  ok(createOnline({}).id !== o.id, 'new id each time');
  o.start(); await tick();
  ok(calls.length === 1 && calls[0].u === `https://c.example/v1/online?id=${o.id}` && calls[0].opts.method === 'POST', 'pings once at start with only the id');
  ok(o.count === 7 && counts[0] === 7, 'count reported');
  o.start(); await tick();
  ok(calls.length === 1, 'start twice does not ping twice');
  o.stop(); await tick();
  ok(calls.length === 2 && calls[1].u.endsWith('&bye=1'), 'stop sends bye');
  ok(o.count === null && counts[counts.length - 1] === null, 'stop hides the count');
  // failures hide the count and never throw
  reply = new Error('offline');
  const o2 = createOnline({ url: 'https://c.example', fetch, onCount: (n) => counts.push(n) });
  o2.start(); await tick();
  ok(o2.count === null, 'network failure: no count');
  reply = { ok: false, status: 500, json: async () => ({}) };
  const o3 = createOnline({ url: 'https://c.example', fetch });
  o3.start(); await tick();
  ok(o3.count === null, 'HTTP error: no count');
  o2.stop(); o3.stop();
  // no URL: does nothing
  const before = calls.length;
  const o4 = createOnline({ url: '', fetch }); o4.start(); await tick();
  ok(calls.length === before && o4.count === null, 'empty URL: no requests');
  console.log(fails ? fails + ' FAILED' : 'online: all tests passed');
  process.exit(fails ? 1 : 0);
})();
