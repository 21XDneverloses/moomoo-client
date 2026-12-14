// Server picker for the launcher: reads moomoo.io's public server list (the
// same list the game's own region / server picker loads from its API) and
// turns a pick into the game's own ?server=region:name link. Only that list
// is read; nothing is sent to the game servers.
'use strict';

const LIST_VERSION = '1.31';   // the game's own ?v= for /servers (index-*.js, 2026-12)
const API = { normal: 'https://api-prod2.moomoo.io', sandbox: 'https://api-sandbox2.moomoo.io' };
const SITE = { normal: 'https://moomoo.io/', sandbox: 'https://sandbox.moomoo.io/' };
const TIMEOUT_MS = 6000;

// The game's names for its region ids (its own table; the list can also carry regionName).
const REGION_NAMES = {
  'us-east': 'Miami', miami: 'Miami', 'us-west': 'Silicon Valley', siliconvalley: 'Silicon Valley',
  gb: 'London', london: 'London', 'eu-west': 'Frankfurt', frankfurt: 'Frankfurt',
  au: 'Sydney', sydney: 'Sydney', saopaulo: 'São Paulo', sg: 'Singapore', singapore: 'Singapore',
};

const REGION_RE = /^[\w-]{1,40}$/;
const NAME_RE = /^[\w.-]{1,40}$/;
// A saved pick: '' (Auto: the game chooses), 'region:' (best server in a region) or 'region:name'.
const PICK_RE = /^(|[\w-]{1,40}:([\w.-]{1,40})?)$/;

const listUrl = (mode) => `${API[mode === 'sandbox' ? 'sandbox' : 'normal']}/servers?v=${LIST_VERSION}&r=2`;

// Raw list (array of { region, regionName?, name, playerCount, playerCapacity, auth?, restartAt? })
// -> [{ id, name, players, servers: [{ name, players, capacity, full, auth, restarting }] }],
// regions by players, servers by name (as numbers when they are numbers).
function groupServers(raw) {
  if (!Array.isArray(raw)) return [];
  const byRegion = new Map();
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue;
    const region = String(s.region ?? ''), name = String(s.name ?? '');
    if (!REGION_RE.test(region) || region === '0' || !NAME_RE.test(name)) continue;
    let r = byRegion.get(region);
    if (!r) { r = { id: region, name: REGION_NAMES[region] || region, players: 0, servers: [] }; byRegion.set(region, r); }
    if (typeof s.regionName === 'string' && s.regionName.trim()) r.name = s.regionName.trim().slice(0, 40);
    const players = Math.max(0, Math.round(Number(s.playerCount) || 0));
    const capacity = Math.max(0, Math.round(Number(s.playerCapacity) || 0));
    r.players += players;
    r.servers.push({ name, players, capacity, full: capacity > 0 && players >= capacity, auth: !!s.auth, restarting: !!s.restartAt });
  }
  const regions = [...byRegion.values()];
  const num = (n) => (/^\d+$/.test(n) ? Number(n) : NaN);
  for (const r of regions) {
    r.servers.sort((a, b) => {
      const x = num(a.name), y = num(b.name);
      return Number.isNaN(x) || Number.isNaN(y) ? a.name.localeCompare(b.name) : x - y;
    });
  }
  regions.sort((a, b) => b.players - a.players || a.name.localeCompare(b.name));
  return regions;
}

// A pick -> the game link the launcher already knows how to open (null = Auto).
function pickToLink(pick, mode) {
  if (typeof pick !== 'string' || !pick || !PICK_RE.test(pick)) return null;
  return SITE[mode === 'sandbox' ? 'sandbox' : 'normal'] + '?server=' + encodeURIComponent(pick);
}

async function fetchServers(fetch, mode) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(listUrl(mode), { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const regions = groupServers(await r.json());
    if (!regions.length) throw new Error('empty list');
    return { ok: true, regions };
  } catch (e) {
    return { ok: false, error: e && e.name === 'AbortError' ? 'timed out' : String((e && e.message) || e) };
  } finally { clearTimeout(t); }
}

module.exports = { groupServers, pickToLink, fetchServers, listUrl, PICK_RE, REGION_NAMES };
