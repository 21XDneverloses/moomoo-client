// Discord Rich Presence over Discord's local IPC socket (no login, no token).
// Passive: it only tells the Discord desktop app that MooMoo Client is open and
// whether you are in the menu or a match. It never talks to the game server,
// never touches input, and fails silently when Discord is not running.
'use strict';
const net = require('net');
const path = require('path');

const OP_HANDSHAKE = 0, OP_FRAME = 1, OP_CLOSE = 2, OP_PING = 3, OP_PONG = 4;
const RETRY_MS = 30000;   // look for Discord again this often while it is closed
const MIN_GAP_MS = 4000;  // Discord allows about 5 activity updates per 20 s

function ipcPaths(i) {
  if (process.platform === 'win32') return [`\\\\?\\pipe\\discord-ipc-${i}`];
  const { XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP } = process.env;
  const base = (XDG_RUNTIME_DIR || TMPDIR || TMP || TEMP || '/tmp').replace(/\/$/, '');
  const name = `discord-ipc-${i}`;
  const out = [path.join(base, name)];
  if (process.platform === 'linux') {
    out.push(path.join(base, 'app', 'com.discordapp.Discord', name), path.join(base, 'snap.discord', name));
  }
  return out;
}

function encode(op, data) {
  const json = Buffer.from(JSON.stringify(data), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

function createPresence({ clientId, log = () => {}, connectTimeoutMs = 2000 } = {}) {
  let enabled = false, sock = null, ready = false, retryTimer = null, sendTimer = null;
  let lastSent = 0, pending = null, nonce = 0;
  let startedAt = Date.now();
  let state = { inMatch: false, sandbox: false };

  function activity() {
    const a = {
      details: state.inMatch ? 'In a match' : 'In the menu',
      timestamps: { start: Math.floor(startedAt / 1000) },
      assets: { large_image: 'logo', large_text: 'MooMoo Client' },
      instance: false,
    };
    if (state.sandbox) a.state = 'Sandbox';
    return a;
  }

  function write(op, data) {
    if (!sock || sock.destroyed) return;
    try { sock.write(encode(op, data)); } catch (_) {}
  }

  function sendActivity(act) {
    write(OP_FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: act }, nonce: String(++nonce) });
    lastSent = Date.now();
  }

  // Coalesce updates so a burst of menu/match switches never hits Discord's rate limit.
  function flush() {
    if (!ready || !enabled) return;
    const wait = lastSent + MIN_GAP_MS - Date.now();
    if (wait > 0) {
      if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; flush(); }, wait);
      return;
    }
    sendActivity(pending === undefined ? null : activity());
    pending = null;
  }

  function cleanup() {
    ready = false;
    if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
    if (sock) { sock.removeAllListeners(); sock.on('error', () => {}); sock.destroy(); sock = null; }
  }

  function scheduleRetry() {
    if (!enabled || retryTimer) return;
    retryTimer = setTimeout(() => { retryTimer = null; connect(); }, RETRY_MS);
    if (retryTimer.unref) retryTimer.unref();
  }

  function tryPath(list, k, done) {
    if (k >= list.length) return done(null);
    const s = net.createConnection(list[k]);
    const t = setTimeout(() => { s.destroy(); tryPath(list, k + 1, done); }, connectTimeoutMs);
    s.once('connect', () => { clearTimeout(t); s.removeAllListeners('error'); done(s); });
    s.once('error', () => { clearTimeout(t); s.destroy(); tryPath(list, k + 1, done); });
  }

  function connect() {
    if (!enabled || !clientId || sock) return;
    const list = [];
    for (let i = 0; i < 10; i++) list.push(...ipcPaths(i));
    tryPath(list, 0, (s) => {
      if (!s) return scheduleRetry();
      if (!enabled) { s.destroy(); return; }
      sock = s;
      let buf = Buffer.alloc(0);
      s.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 8) {
          const op = buf.readInt32LE(0), len = buf.readInt32LE(4);
          if (len < 0 || len > 1 << 20) { cleanup(); scheduleRetry(); return; }
          if (buf.length < 8 + len) break;
          let msg = null;
          try { msg = JSON.parse(buf.slice(8, 8 + len).toString('utf8')); } catch (_) {}
          buf = buf.slice(8 + len);
          if (op === OP_PING) write(OP_PONG, msg);
          else if (op === OP_CLOSE) { log(`discord: closed (${msg && msg.message})`); cleanup(); scheduleRetry(); return; }
          else if (op === OP_FRAME && msg && msg.evt === 'READY' && !ready) { ready = true; log('discord: connected'); pending = true; lastSent = 0; flush(); }
          else if (op === OP_FRAME && msg && msg.evt === 'ERROR') log(`discord: ${msg.data && msg.data.message}`);
        }
      });
      s.on('error', () => {});
      s.on('close', () => { if (sock === s) { sock = null; ready = false; scheduleRetry(); } });
      write(OP_HANDSHAKE, { v: 1, client_id: String(clientId) });
    });
  }

  return {
    start() {
      if (enabled || !clientId) return;
      enabled = true; startedAt = Date.now(); pending = true; connect();
    },
    stop() {
      if (!enabled) return;
      enabled = false;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      if (ready) sendActivity(null); // clear the status right away, then hang up
      const s = sock; sock = null; ready = false;
      if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
      if (s) { s.removeAllListeners(); s.on('error', () => {}); s.end(); setTimeout(() => s.destroy(), 500).unref?.(); }
    },
    set(next) {
      const changed = Object.keys(next).some((k) => state[k] !== next[k]);
      state = { ...state, ...next };
      if (changed) { pending = true; flush(); }
    },
    get connected() { return ready; },
  };
}

module.exports = { createPresence, _encode: encode, _ipcPaths: ipcPaths };
