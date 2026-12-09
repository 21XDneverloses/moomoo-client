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
}
$$('.nav').forEach((b) => { b.onclick = () => go(b.dataset.page); });
$('#allNotes').onclick = () => go('versions');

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

function paint() {
  $('#qCap').value = String(cfg.fpsCap);
  $$('select[data-cap]').forEach((s) => { s.value = String(cfg[s.dataset.cap]); });
  $$('.sw[data-key]').forEach((b) => b.classList.toggle('on', cfg[b.dataset.key] !== false && cfg[b.dataset.key] != null && cfg[b.dataset.key] !== 0));
  $('#qKs').classList.toggle('on', KS.some((k) => cfg[k]));
  $$('#qHp button, .seg[data-seg="hpMode"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === cfg.hpMode));
  document.body.classList.toggle('show-beta', !!cfg.betaChannel);
}
paint();
mmc.onCfg((k, v) => { cfg[k] = v; paint(); });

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
  setStatus(mode === 'sandbox' ? 'Starting the sandbox…' : 'Starting…');
  mmc.play(link || null, mode);
  setTimeout(() => setStatus(''), 1500);
}
$('#play').onclick = () => start('normal');
$('#sandbox').onclick = () => start('sandbox');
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
    case 'error': return ['warn', 'Couldn\'t check for updates (' + (u.error || 'error') + ')'];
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
mmc.onUpdate((u) => { upd = u; paintUpdate(); if (u.state === 'none' || u.state === 'ready') loadVersions(true); });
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
