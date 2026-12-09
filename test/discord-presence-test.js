// Fake Discord IPC server: checks handshake, activity frames, rate limit, silent failure.
'use strict';
const net = require('net'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drp-'));
process.env.XDG_RUNTIME_DIR = dir; process.env.TMPDIR = dir;
const { createPresence } = require(path.join(__dirname, '..', 'src', 'discord-presence.js'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function frames(buf, out) {
  while (buf.length >= 8) { const op = buf.readInt32LE(0), len = buf.readInt32LE(4); if (buf.length < 8 + len) break; out.push({ op, data: JSON.parse(buf.slice(8, 8 + len)) }); buf = buf.slice(8 + len); }
  return buf;
}
function send(s, op, data) { const j = Buffer.from(JSON.stringify(data)); const h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(j.length, 4); s.write(Buffer.concat([h, j])); }

(async () => {
  // 1. No Discord running: start/set/stop must not throw or log errors.
  const logs = [];
  const p0 = createPresence({ clientId: '123', log: (l) => logs.push(l) });
  p0.start(); p0.set({ inMatch: true }); await sleep(300); p0.stop();
  assert.strictEqual(p0.connected, false);
  // 2. Empty client id: does nothing.
  const pe = createPresence({ clientId: '' }); pe.start(); pe.set({ inMatch: true }); pe.stop();

  // 3. Fake Discord on discord-ipc-0.
  const got = [];
  const server = net.createServer((s) => {
    let buf = Buffer.alloc(0);
    s.on('data', (c) => { const out = []; buf = frames(Buffer.concat([buf, c]), out); for (const f of out) { got.push(f); if (f.op === 0) send(s, 1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } }); } });
  });
  await new Promise((r) => server.listen(path.join(dir, 'discord-ipc-0'), r));
  const p = createPresence({ clientId: '999' });
  p.start(); await sleep(300);
  assert.strictEqual(got[0].op, 0); assert.strictEqual(got[0].data.client_id, '999');
  const acts = () => got.filter((f) => f.op === 1 && f.data.cmd === 'SET_ACTIVITY');
  assert.strictEqual(acts().length, 1); assert.strictEqual(acts()[0].data.args.activity.details, 'In the menu');
  assert.ok(!JSON.stringify(acts()[0]).match(/server|ws|token/i), 'no server info leaks');
  p.set({ inMatch: true }); p.set({ inMatch: false }); p.set({ inMatch: true, sandbox: true });
  await sleep(300); assert.strictEqual(acts().length, 1, 'rate limited');
  await sleep(4200);
  assert.strictEqual(acts().length, 2, 'coalesced into one update');
  const last = acts()[1].data.args.activity; assert.strictEqual(last.details, 'In a match'); assert.strictEqual(last.state, 'Sandbox');
  p.stop(); await sleep(200);
  assert.strictEqual(acts()[2].data.args.activity, null, 'stop clears the status');
  server.close();
  console.log('discord-presence: all tests passed');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
