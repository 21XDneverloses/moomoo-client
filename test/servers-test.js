// Launcher server picker (no Electron): the list is grouped the way the
// picker shows it, a pick becomes the game's own ?server= link, that link
// survives the app's link check, and bad picks are refused.
//   node test/servers-test.js
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('../src/servers');
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };

const raw = [
  { region: 'us-east', name: '10', playerCount: 5, playerCapacity: 40, key: 'a' },
  { region: 'us-east', name: '2', playerCount: 40, playerCapacity: 40, key: 'b' },
  { region: 'us-east', name: '1', playerCount: 30, playerCapacity: 40, key: 'c', auth: true },
  { region: 'gb', regionName: 'London (UK)', name: '1', playerCount: 80, playerCapacity: 100, restartAt: 123 },
  { region: 'sg', name: '1', playerCount: 0, playerCapacity: 40 },
  { region: 0, name: 'local', playerCount: 1, playerCapacity: 1 },
  { region: 'bad region', name: '1', playerCount: 1 },
  { region: 'au', name: '<img>', playerCount: 1 },
  null, 'x',
];
const g = S.groupServers(raw);
ok(g.map((r) => r.id).join() === 'gb,us-east,sg', 'regions by players, junk dropped: ' + g.map((r) => r.id));
ok(g[0].name === 'London (UK)', 'regionName from the list wins');
ok(g[1].name === 'Miami' && g[1].players === 75, 'game region names + player totals');
ok(g[1].servers.map((s) => s.name).join() === '1,2,10', 'servers in number order');
ok(g[1].servers[1].full && !g[1].servers[0].full, 'full flag');
ok(g[1].servers[0].auth && g[0].servers[0].restarting, 'signed-in only + restarting flags');
// real shape (api-prod2.moomoo.io/servers, 2026-12-14): letter names, eu / na / sea
const real = S.groupServers([
  { region: 'na', regionName: 'Miami', name: 'JV', key: 'mem-6jqkl-jwwqp', playerCapacity: 80, playerCount: 55, state: 'Allocated', version: '1.31', auth: true },
  { region: 'na', regionName: 'Miami', name: 'ND', key: 'gst-mpbdf-w9wsp', playerCapacity: 20, playerCount: 16, state: 'Allocated', version: '1.31', auth: false },
  { region: 'eu', regionName: 'Frankfurt', name: 'KF', key: 'gst-bszm2-j8w7p', playerCapacity: 20, playerCount: 18, state: 'Allocated', version: '1.31', auth: false },
]);
ok(real[0].name === 'Miami' && real[0].servers.map((s) => s.name).join() === 'JV,ND' && real[0].servers[0].auth, 'real list shape');
ok(S.pickToLink('na:ND', 'normal') === 'https://moomoo.io/?server=na%3AND', 'real pick link');
ok(S.groupServers(null).length === 0 && S.groupServers({}).length === 0, 'non-list is empty');

ok(S.pickToLink('', 'normal') === null, 'Auto = no link');
ok(S.pickToLink('us-east:2', 'normal') === 'https://moomoo.io/?server=us-east%3A2', 'server link');
ok(S.pickToLink('gb:', 'sandbox') === 'https://sandbox.moomoo.io/?server=gb%3A', 'region-only sandbox link');
for (const bad of ['us east:1', 'us-east', ':1', 'a:b:c', 'x:<i>', 5, null]) ok(S.pickToLink(bad, 'normal') === null, 'refuses ' + JSON.stringify(bad));
ok(S.listUrl('normal') === 'https://api-prod2.moomoo.io/servers?v=1.31&r=2', 'normal list url');
ok(S.listUrl('sandbox') === 'https://api-sandbox2.moomoo.io/servers?v=1.31&r=2', 'sandbox list url');

// main.js: same pattern for the saved keys, defaults Auto, and its link check keeps the server
const main = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
const pat = main.match(/pickServer: \{ type: 'string', pattern: (\/.*\/) \}/);
ok(pat && pat[1] === String(S.PICK_RE), 'main.js pickServer pattern matches servers.PICK_RE');
ok(/pickServer: '',/.test(main) && /pickSandboxServer: '',/.test(main), 'both default to Auto');
const fnSrc = main.slice(main.indexOf('function linkToGameUrl'), main.indexOf('const linkFromArgv'));
const ALLOWED_HOST = /(^|\.)moomoo\.io$/i, PROTOCOL = 'moomooclient', SANDBOX_URL = 'https://sandbox.moomoo.io/'; // eslint-disable-line no-unused-vars
const isSandboxHost = (h) => /^sandbox\.moomoo\.io$/i.test(h || ''); // eslint-disable-line no-unused-vars
const linkToGameUrl = eval('(' + fnSrc + ')');
ok(linkToGameUrl(S.pickToLink('us-east:2', 'normal')) === 'https://moomoo.io/?server=us-east%3A2', 'app opens the picked server');
ok(linkToGameUrl(S.pickToLink('gb:', 'sandbox')) === 'https://sandbox.moomoo.io/?server=gb%3A', 'app opens the picked sandbox region');

(async () => {
  const fake = (body, status = 200) => async (url) => ({ ok: status === 200, status, json: async () => body, url });
  let r = await S.fetchServers(fake(raw), 'normal');
  ok(r.ok && r.regions.length === 3, 'fetch ok');
  r = await S.fetchServers(fake([], 200), 'normal');
  ok(!r.ok && r.error === 'empty list', 'empty list is an error');
  r = await S.fetchServers(fake(null, 403), 'normal');
  ok(!r.ok && r.error === 'HTTP 403', 'HTTP error');
  r = await S.fetchServers(async () => { throw new Error('offline'); }, 'normal');
  ok(!r.ok && r.error === 'offline', 'network error');
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
