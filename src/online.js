// "N playing on MooMoo Client": once a minute the app (main process only)
// tells the client's own counter (counter/worker.js) that it is open, with a
// random id made fresh each launch, and gets back how many are open. Nothing
// else is sent; it never touches the game page or the game server.
'use strict';
const crypto = require('crypto');

const EVERY_MS = 60000;
const TIMEOUT_MS = 5000;

function createOnline({ url, fetch, onCount = () => {}, log = () => {} } = {}) {
  const id = crypto.randomBytes(16).toString('hex');
  let timer = null, running = false, count = null, failed = false;

  const set = (n) => { if (n !== count) { count = n; onCount(n); } };

  async function post(bye) {
    if (!url || !fetch) return null;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(`${url.replace(/\/$/, '')}/v1/online?id=${id}${bye ? '&bye=1' : ''}`,
        { method: 'POST', signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const n = Number((await r.json()).online);
      if (!Number.isFinite(n) || n < 0) throw new Error('bad reply');
      return Math.round(n);
    } finally { clearTimeout(t); }
  }

  async function ping() {
    try {
      const n = await post(false);
      if (!running) return;
      if (failed) { failed = false; log('online: ok'); }
      set(n);
    } catch (e) {
      if (!failed) { failed = true; log(`online: unavailable (${e.name === 'AbortError' ? 'timeout' : e.message})`); }
      if (running) set(null);
    }
  }

  return {
    id,
    get count() { return count; },
    start() {
      if (running || !url) return;
      running = true;
      ping();
      timer = setInterval(ping, EVERY_MS);
      if (timer.unref) timer.unref();
    },
    stop() {
      if (!running) return;
      running = false;
      clearInterval(timer); timer = null;
      set(null);
      post(true).catch(() => {});   // best effort: drop this client from the count now
    },
  };
}

module.exports = { createOnline };
