'use strict';
/* global mmc */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const CAPS = [0, 1000, 500, 360, 240, 165, 144, 120, 60, 30];
const capLabel = (v) => (v > 0 ? `${v} FPS` : 'No Limit');

let info = mmc.info();
let cfg = info.config;
let upd = info.update;

if (info.platform === 'darwin') document.body.classList.add('mac');
if (cfg.betaChannel) document.body.classList.add('show-beta');
$('#sideVer').textContent = 'v' + info.version;
$('#aboutVer').textContent = 'Version ' + info.version + (cfg.updatePin ? ' (pinned)' : '');

// ---- window ----
$('#wMin').onclick = () => mmc.window('min');
$('#wClose').onclick = () => mmc.window('close');

// ---- navigation ----
function go(page) {
  $$('.nav').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + page));
  document.querySelector('main').scrollTop = 0;
  if (page === 'versions') loadVersions();
  if (page === 'textures') showTextures(); else if (galleryUi) galleryUi.hide();
  if (page === 'themes') showThemes();
  if (page === 'clips') showClips(); else if (clipsUi) clipsUi.hide();
  if (page === 'replays') showReplays(); else if (replaysUi) replaysUi.hide();
}
$$('.nav').forEach((b) => { b.onclick = () => go(b.dataset.page); });
$('#allNotes').onclick = () => go('versions');

// ---- Texture Packs (texpack-ui.js, the same manager as the game's TEXTURES tab) ----
let texMgr = null;
let galleryUi = null, texTab = 'mine';   // My packs | Gallery (gallery-ui.js; nothing is fetched until it is opened)
$$('#texTabs button').forEach((b) => { b.onclick = () => { texTab = b.dataset.v; showTextures(); }; });
mmc.onGallery((id, job) => { if (galleryUi) galleryUi.onJob(id, job); });
mmc.onTex(() => { if (galleryUi) galleryUi.changed(); });
function showTextures() {
  $$('#texTabs button').forEach((b) => { b.classList.toggle('on', b.dataset.v === texTab); b.setAttribute('aria-pressed', String(b.dataset.v === texTab)); });
  $('#texMgr').hidden = texTab !== 'mine';
  $('#texGallery').hidden = texTab !== 'gallery';
  if (texTab === 'gallery') {
    /* global buildGallery */
    if (!galleryUi) galleryUi = buildGallery({ node: $('#texGallery'), call: (a, id, more) => mmc.gallery(a, id, more) });
    galleryUi.show();
    return;
  }
  if (galleryUi) galleryUi.hide();
  if (!texMgr && typeof buildTexManager === 'function') {
    /* global buildTexManager */
    texMgr = buildTexManager({ api: { call: (a, ...args) => mmc.tex(a, ...args), onChange: (fn) => mmc.onTex(fn) },
      imgSrc: (k) => 'https://moomoo.io/img/' + k });
    const st = document.createElement('style');
    st.textContent = texMgr.css;
    document.head.append(st);
    $('#texMgr').append(texMgr.node);
  }
  if (texMgr) texMgr.refresh();
}

// ---- Themes (themes-ui.js, the same picker as the game's THEMES tab) ----
let themesUi = null;
function showThemes() {
  /* global buildThemes, mmcLooks */
  if (!themesUi) {
    themesUi = buildThemes({ looks: mmcLooks, look: () => cfg.look, pick: (id) => mmc.set('look', id) });
    const st = document.createElement('style');
    st.textContent = themesUi.css;
    document.head.append(st);
    $('#themeMgr').append(themesUi.node);
  }
  themesUi.paint();
}

// ---- Killclipper (clips-ui.js) ----
let clipsUi = null;
function showClips() {
  /* global buildClips */
  if (!clipsUi) clipsUi = buildClips({ node: $('#page-clips'), call: (...a) => mmc.clips(...a), state: () => mmc.clipState(), cfg: () => cfg, set });
  clipsUi.show();
}
mmc.onClips(() => { if (clipsUi) clipsUi.changed(); });
mmc.onClipState((s) => { if (clipsUi) clipsUi.onState(s); });
mmc.onClipShare((id, stage, p) => { if (clipsUi) clipsUi.onShare(id, stage, p); });
mmc.onClipShow(() => go('clips'));

// ---- Match Replay (replays-ui.js) ----
let replaysUi = null;
function showReplays() {
  /* global buildReplays */
  if (!replaysUi) replaysUi = buildReplays({ node: $('#page-replays'), call: (...a) => mmc.replays(...a), cfg: () => cfg, set });
  replaysUi.show();
}
mmc.onReplays(() => { if (replaysUi) replaysUi.changed(); });
mmc.onReplayShow(() => go('replays'));

// ---- settings controls (all apply live) ----
function set(key, value) { cfg[key] = value; mmc.set(key, value); paint(); }
function fillCaps(sel, key) {
  sel.innerHTML = '';
  for (const c of CAPS) { const o = document.createElement('option'); o.value = c; o.textContent = capLabel(c); sel.append(o); }
  sel.onchange = () => set(key, Number(sel.value));
}
fillCaps($('#qCap'), 'fpsCap');
$$('select[data-cap]').forEach((s) => fillCaps(s, s.dataset.cap));
$$('.sw[data-key]').forEach((b) => { b.onclick = () => set(b.dataset.key, !cfg[b.dataset.key]); });
const KS = ['ksKeys', 'ksMods', 'ksMouse', 'ksStats', 'ksScroll', 'ksDial', 'ksHistory'];
$('#qKs').onclick = () => { const on = !KS.some((k) => cfg[k]); for (const k of KS) { cfg[k] = on; mmc.set(k, on); } paint(); };
function segs(el, key) { $$('button', el).forEach((b) => { b.onclick = () => set(key, b.dataset.v); }); }
segs($('#qHp'), 'hpMode');
$$('.seg[data-seg]').forEach((el) => segs(el, el.dataset.seg));

// ---- look: follows the client's THEME settings (Dark Theme, Panel Colour, Accent) ----
const DEFAULT_ACCENT = '#7ee559', DEFAULT_PANEL = '#141418';
const hexRgb = (h, d) => { const m = /^#([0-9a-f]{6})$/i.exec(h || '') || /^#([0-9a-f]{6})$/i.exec(d); const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
function paintTheme() {
  const dark = cfg.themeOn !== false;
  const accent = dark && /^#[0-9a-f]{6}$/i.test(cfg.themeAccent || '') ? cfg.themeAccent : DEFAULT_ACCENT;
  const [r, g, b] = hexRgb(accent, DEFAULT_ACCENT);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const st = document.documentElement.style;
  st.setProperty('--accent', accent);
  st.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  st.setProperty('--accent-ink', lum > 0.55 ? '#0d1408' : '#ffffff');
  if (dark) st.setProperty('--panel-rgb', hexRgb(cfg.themePanel, DEFAULT_PANEL).join(', '));
  else st.removeProperty('--panel-rgb');
  document.documentElement.classList.toggle('light', !dark);
}

function paint() {
  paintTheme();
  if (themesUi) themesUi.paint();
  if (clipsUi) clipsUi.paint();
  if (replaysUi) replaysUi.paint();
  if (typeof paintPicker === 'function' && document.getElementById('pickRegion')) try { paintPicker(); } catch { /* before the picker is set up */ }
  $('#qCap').value = String(cfg.fpsCap);
  $$('select[data-cap]').forEach((s) => { s.value = String(cfg[s.dataset.cap]); });
  $$('.sw[data-key]').forEach((b) => b.classList.toggle('on', cfg[b.dataset.key] !== false && cfg[b.dataset.key] != null && cfg[b.dataset.key] !== 0));
  $('#qKs').classList.toggle('on', KS.some((k) => cfg[k]));
  $$('#qHp button, .seg[data-seg="hpMode"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === cfg.hpMode));
  document.body.classList.toggle('show-beta', !!cfg.betaChannel);
}
paint();
if (info.page) go(info.page);
// a theme or a profile changes many settings at once: painted once, after the last
let painting = 0;
mmc.onCfg((k, v) => { cfg[k] = v; if (!painting) painting = setTimeout(() => { painting = 0; paint(); }, 0); });

// ---- players online (count from the app's live counter) ----
const onlineText = (n) => `${n.toLocaleString('en-US')} playing on MooMoo Client`;
function paintOnline(n) {
  const box = $('#online');
  const show = Number.isFinite(n) && n > 0 && cfg.showOnlineCount !== false;
  box.hidden = !show;
  if (show) $('span', box).textContent = onlineText(n);
}
paintOnline(mmc.online());
mmc.onOnline(paintOnline);

// Hidden: click the version in About 7 times to show the Beta channel switch.
let taps = 0, tapAt = 0;
$('#aboutVer').onclick = () => {
  const now = Date.now();
  taps = now - tapAt < 800 ? taps + 1 : 1; tapAt = now;
  if (taps >= 7) { document.body.classList.add('show-beta'); taps = 0; go('settings'); }
};

// ---- server picker (moomoo.io's own server list, read by the app) ----
// One dropdown for PLAY: '' = Auto (the game picks, as before), 'region:' =
// best server in that region, 'region:name' = that server. PLAY opens the
// game's own ?server= link for it. SANDBOX and a pasted link work as before.
let servers = null;   // { ok, regions, error, at, loading }
const pickOf = () => (typeof cfg.pickServer === 'string' ? cfg.pickServer : '');
const pickLink = () => (pickOf() ? 'https://moomoo.io/?server=' + encodeURIComponent(pickOf()) : null);
function opt(parent, value, text, disabled) {
  const o = document.createElement('option'); o.value = value; o.textContent = text; o.disabled = !!disabled; parent.append(o); return o;
}
function pickLabel() {
  const p = pickOf(), i = p.indexOf(':');
  if (!p) return '';
  const region = p.slice(0, i), name = p.slice(i + 1);
  const r = servers && servers.ok && servers.regions.find((x) => x.id === region);
  return (r ? r.name : region) + (name ? ' ' + name : '');
}
function paintPicker() {
  const sel = $('#pickServer');
  const p = pickOf();
  sel.innerHTML = '';
  opt(sel, '', 'Auto (the game picks)');
  const regions = servers && servers.ok ? servers.regions : [];
  for (const r of regions) {
    const g = document.createElement('optgroup');
    g.label = `${r.name} · ${r.players.toLocaleString('en-US')} playing`;
    opt(g, r.id + ':', `Best in ${r.name}`);
    for (const sv of r.servers) {
      const tag = sv.full ? ' · full' : sv.restarting ? ' · restarting' : sv.auth ? ' · sign-in' : '';
      opt(g, r.id + ':' + sv.name, `${r.name} ${sv.name} · ${sv.players}/${sv.capacity || '?'}${tag}`, sv.full && r.id + ':' + sv.name !== p);
    }
    sel.append(g);
  }
  if (p && !$$('option', sel).some((o) => o.value === p)) opt(sel, p, pickLabel() + ' (saved)');
  if (servers && !servers.ok && !regions.length) opt(sel, '#', "Couldn't load servers", true);
  else if (!servers || (servers.loading && !regions.length)) opt(sel, '#', 'Loading servers…', true);
  sel.value = p;
  $('.field.pick').classList.toggle('off', !!$('#serverLink').value.trim());
}
async function loadServers(force) {
  if (servers && servers.loading) return;
  if (!force && servers && Date.now() - servers.at < 15000) return;
  const last = servers;
  servers = { ...(last || { ok: false, regions: [] }), loading: true, at: Date.now() };
  let r;
  try { r = await mmc.servers('normal'); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
  // a failed refresh keeps the last good list
  servers = r.ok ? { ok: true, regions: r.regions, at: Date.now() } : (last && last.ok ? { ...last, at: Date.now() } : { ok: false, regions: [], error: r.error, at: Date.now() });
  paintPicker();
}
$('#pickServer').onchange = (e) => { if (e.target.value !== '#') set('pickServer', e.target.value); };
// fresh counts whenever the list is opened, and every 30 s on Home
$('#pickServer').addEventListener('mousedown', () => loadServers());
paintPicker();
loadServers(true);
setInterval(() => { if (!document.hidden && $('#page-home').classList.contains('active')) loadServers(); }, 30000);

// ---- play ----
function setStatus(text, err) { const s = $('#status'); s.textContent = text || ''; s.classList.toggle('err', !!err); }
// PLAY opens moomoo.io, SANDBOX opens sandbox.moomoo.io: same window, same
// settings and features. A pasted link already names its site, so it has to
// match the button.
const isSandboxLink = (l) => /^https:\/\/sandbox\.moomoo\.io\//i.test(l) || /^moomooclient:\/\/.*[?&]sandbox=1/i.test(l);
function start(mode) {
  const link = $('#serverLink').value.trim();
  if (link && !/^(https:\/\/([a-z0-9-]+\.)?moomoo\.io\/|moomooclient:\/\/)/i.test(link)) {
    setStatus('That doesn\'t look like a moomoo.io link. Leave it empty to pick a server in the game.', true);
    return;
  }
  if (link && isSandboxLink(link) !== (mode === 'sandbox')) {
    setStatus(mode === 'sandbox' ? 'That link is for the normal game: use PLAY, or clear it.' : 'That link is for the sandbox: use SANDBOX, or clear it.', true);
    return;
  }
  setStatus((mode === 'sandbox' ? 'Starting the sandbox' : 'Starting') + (!link && mode === 'normal' && pickOf() ? ' on ' + pickLabel() : '') + '…');
  mmc.play(link || (mode === 'normal' ? pickLink() : null) || null, mode);
  setTimeout(() => setStatus(''), 1500);
}
$('#play').onclick = () => start('normal');
$('#sandbox').onclick = () => start('sandbox');
$('#serverLink').addEventListener('input', () => { $('.field.pick').classList.toggle('off', !!$('#serverLink').value.trim()); });
$('#serverLink').addEventListener('keydown', (e) => { if (e.key === 'Enter') start(isSandboxLink($('#serverLink').value.trim()) ? 'sandbox' : 'normal'); });

// ---- updates ----
function updLine(u) {
  if (!u) return ['', ''];
  switch (u.state) {
    case 'checking': return ['busy', 'Checking for updates…'];
    case 'none': return ['ok', 'Up to date · v' + u.version];
    case 'downloading': return ['busy', 'Downloading ' + u.latest + (u.progress ? ' · ' + Math.round(u.progress * 100) + '%' : '') + '…'];
    case 'ready': return ['busy', info.gameOpen || cfg.autoUpdate === false ? 'Version ' + u.latest + ' is ready' : 'Installing ' + u.latest + '… the client restarts by itself'];
    case 'available': return ['ok', 'Version ' + u.latest + ' is available'];
    case 'beta': return ['warn', 'Beta ' + u.latest + ' available'];
    case 'pinned': return ['warn', 'Pinned to v' + u.version + ' · automatic updates paused'];
    case 'error': return ['warn', (u.install ? 'Couldn\'t switch the version (' : 'Couldn\'t check for updates (') + (u.error || 'error') + ')'];
    default: return ['', 'v' + (u.version || info.version)];
  }
}
function paintUpdate() {
  const [cls, text] = updLine(upd);
  $('#updDot').className = 'dot ' + cls;
  $('#updText').textContent = text;
  const b = $('#updBtn');
  const label = upd && { ready: 'Restart to update', available: 'Download', beta: 'Install beta' }[upd.state];
  b.hidden = !label; if (label) b.textContent = label;
}
$('#updBtn').onclick = () => mmc.installUpdate();
$('#updCheck').onclick = () => mmc.checkUpdate();
mmc.onUpdate((u) => { upd = u; paintUpdate(); if (u.state === 'none' || u.state === 'ready' || (u.state === 'error' && $$('[data-install]').some((b) => b.disabled))) loadVersions(true); });
paintUpdate();

// ---- versions + news (from the public releases) ----
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// Tiny markdown: paragraphs, "- " lists, **bold**, `code`. Links are not made clickable.
function md(text) {
  const out = [];
  let list = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    if (/^[-*] /.test(line)) { if (!list) { list = []; } list.push('<li>' + inline(line.slice(2)) + '</li>'); continue; }
    if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; }
    if (line) out.push('<p>' + inline(line) + '</p>');
  }
  if (list) out.push('<ul>' + list.join('') + '</ul>');
  return out.join('');
}
const dateOf = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');

let versionsAt = 0;
async function loadVersions(force) {
  if (!force && Date.now() - versionsAt < 60000) return;
  versionsAt = Date.now();
  const r = await mmc.versions();
  const list = r.ok ? r.list : [];
  info = mmc.info(); cfg = info.config;
  const showBeta = !!cfg.betaChannel || document.body.classList.contains('show-beta');
  // news: newest few (stable, plus betas for the beta channel)
  const news = list.filter((v) => showBeta || !v.beta).slice(0, 4);
  $('#news').innerHTML = news.length ? news.map((v) => `
    <div class="news-item"><div class="nh">v${esc(v.version)} <span class="tag ${v.beta ? 'beta' : 'stable'}">${v.beta ? 'BETA' : 'STABLE'}</span><span class="nd">${esc(dateOf(v.date))}</span></div>
    <div class="notes">${md(v.notes)}</div></div>`).join('') : `<div class="muted">${r.ok ? 'No releases yet.' : 'Couldn\'t load the news (' + esc(r.error || 'offline') + ').'}</div>`;
  // version picker
  $('#pinNote').textContent = cfg.updatePin ? 'Pinned to v' + cfg.updatePin + ': automatic updates are paused.' : '';
  $('#followLatest').hidden = !cfg.updatePin;
  const vis = list.filter((v) => showBeta || !v.beta);
  $('#versions').innerHTML = vis.length ? vis.map((v) => {
    const cur = v.version === r.current;
    return `<div class="ver${cur ? ' current' : ''}"><div class="vh"><b>v${esc(v.version)}</b>
      <span class="tag ${v.beta ? 'beta' : 'stable'}">${v.beta ? 'BETA' : 'STABLE'}</span>${cur ? '<span class="tag cur">INSTALLED</span>' : ''}
      <span class="muted">${esc(dateOf(v.date))}</span><span class="grow"></span>
      ${cur ? '' : `<button class="btn small${v.beta ? ' ghost' : ''}" data-install="${esc(v.tag)}">${isNewer(v.version, r.current) ? 'Install' : 'Switch to this'}</button>`}</div>
      <details><summary>Release notes</summary><div class="notes">${md(v.notes)}</div></details></div>`;
  }).join('') : `<div class="muted">${r.ok ? 'No versions found.' : 'Couldn\'t load versions (' + esc(r.error || 'offline') + ').'}</div>`;
  $$('[data-install]').forEach((b) => { b.onclick = () => { b.disabled = true; b.textContent = 'Getting it…'; mmc.installVersion(b.dataset.install); }; });
}
function isNewer(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}
$('#refreshVers').onclick = () => loadVersions(true);
$('#followLatest').onclick = () => { mmc.followLatest(); setTimeout(() => loadVersions(true), 800); };
$$('[data-open]').forEach((b) => { b.onclick = () => mmc.open(b.dataset.open); });
loadVersions(true);
