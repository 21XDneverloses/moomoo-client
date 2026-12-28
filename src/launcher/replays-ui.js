'use strict';
// The launcher's Replays page: the list of recorded matches. Watching happens
// in the viewer window (replay/viewer.html).
//   buildReplays({ node, call(action, id, x), cfg(), set(key, value) }) -> { show(), hide(), changed(), paint() }
(function (root) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), p = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
  const size = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
  const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  root.buildReplays = function buildReplays(o) {
    const $ = (s) => o.node.querySelector(s);
    const box = $('#rpList'), msg = $('#rpMsg');
    let data = null, filter = 'all', shown = false, timer = 0, naming = false;
    const say = (text, bad) => { msg.textContent = text || ''; msg.classList.toggle('err', !!bad); clearTimeout(timer); if (text) timer = setTimeout(() => { msg.textContent = ''; }, 5000); };
    async function act(action, id, x) { const r = await o.call(action, id, x); if (!r || r.error) { say((r && r.error) || 'That didn\'t work.', true); return null; } return r; }

    function paintTop() {
      const on = !!o.cfg().replayOn, key = String(o.cfg().replayMarkKey || 'F7').replace(/^Key|^Digit/, '');
      $('#rpOn').classList.toggle('on', on);
      const s = $('#rpStatus');
      s.textContent = !on ? 'Off. Switch it on to record your matches. It writes down positions, not video, so it is light and the files are small.'
        : data && data.live ? `Recording a match now. Press ${key} in the game to add a marker. The replay is here when the match ends.`
        : `On. Your next match is recorded. Press ${key} in the game to add a marker.`;
      s.className = 'kc-status' + (on && data && data.live ? ' rec' : '');
    }
    function row(r) {
      const n = el('div', 'rp-row'); n.dataset.id = r.id;
      const go = el('button', 'rp-go', '▶'); go.title = 'Watch'; go.setAttribute('aria-label', 'Watch ' + r.title);
      const watch = async () => { const x = await act('open', r.id); if (x && !x.ok) { say('This replay isn\'t there any more.', true); load(); } };
      go.onclick = watch;
      const mid = el('div', 'rp-mid'), title = el('div', 'kc-title', r.title); title.title = 'Double-click to rename';
      title.ondblclick = () => rename(r, title);
      mid.append(title, el('div', 'kc-sub', [mmss(r.durMs), many(r.kills, 'kill'), many(r.marks.length, 'marker')].join(' · ')),
        el('div', 'kc-sub', [when(r.at), r.name && 'as ' + r.name, r.map, size(r.bytes)].filter(Boolean).join(' · ')));
      const acts = el('div', 'kc-acts'), btn = (cls, text, fn) => { const b = el('button', cls, text); b.onclick = () => fn(b); acts.append(b); return b; };
      btn('', 'Rename', () => rename(r, title));
      btn(r.saved ? 'go' : '', r.saved ? 'Kept' : 'Keep', async () => { if (await act('change', r.id, { saved: !r.saved })) load(); }).title = 'Replays you keep are never deleted by the disk limit';
      btn('', 'Show file', () => act('show', r.id));
      btn('', 'Delete', async (b) => {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Delete it?'; b.classList.add('sure'); setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete'; b.classList.remove('sure'); }, 3000); return; }
        if (await act('delete', r.id)) load();
      });
      n.append(go, mid, acts);
      return n;
    }
    function rename(r, title) {
      const i = el('input', 'kc-name'); i.value = r.title; i.maxLength = 80; i.spellcheck = false; naming = true;
      let done = false;
      const end = async (save) => { if (done) return; done = true; naming = false; const v = i.value.trim(); if (save && v && v !== r.title) await act('change', r.id, { title: v }); load(); };
      i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
      i.onblur = () => end(true);
      title.replaceWith(i); i.focus(); i.select();
    }
    function paint() {
      paintTop();
      if (!data || naming) return;
      o.node.querySelectorAll('#rpFilter button').forEach((b) => b.classList.toggle('on', b.dataset.v === filter));
      $('#rpUse').textContent = `${size(data.bytes)} of ${size(data.limitBytes)} used. The oldest replay is deleted first when it is full, never the ones you keep.`;
      const list = data.replays.filter((r) => filter === 'all' || r.saved).sort((a, b) => b.at - a.at);
      box.textContent = '';
      if (!list.length) box.append(el('div', 'kc-empty', filter === 'saved' ? 'Nothing kept yet. "Keep" on a replay protects it from the disk limit.' : o.cfg().replayOn ? 'No replays yet. Play a match and it shows up here.' : 'No replays yet.'));
      else box.append(...list.map(row));
    }
    async function load() { const r = await o.call('list'); if (r && r.replays) { data = r; if (shown) paint(); } }
    $('#rpOn').onclick = () => { o.set('replayOn', !o.cfg().replayOn); paintTop(); };
    $('#rpFolder').onclick = () => o.call('folder');
    o.node.querySelectorAll('#rpFilter button').forEach((b) => { b.onclick = () => { filter = b.dataset.v; paint(); }; });
    paintTop();
    return { show() { shown = true; load(); }, hide() { shown = false; }, changed() { if (shown) load(); }, paint: paintTop };
  };
})(typeof window !== 'undefined' ? window : globalThis);
