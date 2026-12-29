'use strict';
// The launcher's Clips page: the Killclipper library and the Saved library.
// Clips play straight from the disk through the app's own mmcclip:// address.
//   buildClips({ node, call(action, lib, id, x), state(), cfg(), set(key, value) }) -> { show(), changed(), onState(s), paint() }
(function (root) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn, title) => { const b = el('button', cls, text); if (title) b.title = title; b.onclick = (e) => { e.stopPropagation(); fn(b); }; return b; };
  const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const p = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
  const size = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.max(b > 0 ? 0.1 : 0, b / 1e6).toFixed(b >= 1e7 ? 0 : 1) + ' MB');
  const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const TYPES = [['kill', 'Kills'], ['death', 'Deaths'], ['manual', 'Hotkey'], ['session', 'Sessions'], ['reel', 'Reels']];
  const TYPE_TAG = { kill: 'KILL', death: 'DEATH', manual: 'HOTKEY', session: 'SESSION', reel: 'REEL' };
  const LIBS = { killclipper: 'Killclipper', saved: 'Saved' };
  // Everything a clip can be filtered by: how it happened and with what
  const tagsOf = (c) => {
    const t = new Set(), add = (e) => { if (e.method) t.add(e.method); for (const w of String(e.weapon || '').split(' + ')) if (w) t.add(w); };
    add(c); for (const e of c.events || []) add(e);
    return t;
  };
  const SORTS = {
    newest: (a, b) => b.at - a.at,
    streak: (a, b) => (b.streak || 0) - (a.streak || 0) || (b.kills || 0) - (a.kills || 0) || b.at - a.at,
    weapon: (a, b) => (a.weapon ? 0 : 1) - (b.weapon ? 0 : 1) || String(a.weapon).localeCompare(String(b.weapon)) || String(a.method).localeCompare(String(b.method)) || b.at - a.at,
  };

  root.buildClips = function buildClips(o) {
    let data = null, lib = 'killclipper', type = '', tag = '', sort = 'newest', st = o.state() || { state: 'off' }, shown = false, openClip = null, msgTimer = 0;
    const $ = (s) => o.node.querySelector(s);
    const status = $('#kcStatus'), grid = $('#kcGrid'), chips = $('#kcChips'), use = $('#kcUse'), msg = $('#kcMsg');
    const urlOf = (c, ext) => `${data.base}${lib}/${c.id}.${ext}`;
    const say = (text, bad, ms = 5000) => { msg.textContent = text || ''; msg.classList.toggle('err', !!bad); clearTimeout(msgTimer); if (text) msgTimer = setTimeout(() => { msg.textContent = ''; }, ms); };
    async function act(action, id, x) {
      const r = await o.call(action, lib, id, x);
      if (!r || r.error) say((r && r.error) || 'That didn\'t work.', true);
      return r && !r.error ? r : null;
    }

    // ---- status + settings ----
    function paintStatus() {
      const on = !!o.cfg().killclipper;
      $('#kcOn').classList.toggle('on', on);
      $('#kcReelOn').classList.toggle('on', !!o.cfg().reelOn); $('#kcReel').disabled = !o.cfg().reelOn;
      const rec = st.state === 'recording';
      const text = rec ? `Recording ${st.w}x${st.h}, ${st.fps} FPS, ${st.codec} (${st.encoder})` + (st.note ? '. ' + st.note : '')
        : st.text || (on ? 'Ready. Recording starts when you join a match.' : 'Off. Switch it on to record clips of your kills and deaths while you play.');
      status.textContent = text;
      status.className = 'kc-status' + (rec ? ' rec' : ['unsupported', 'error', 'full', 'waiting'].includes(st.state) ? ' bad' : '');
      o.node.querySelectorAll('[data-kc]').forEach((s) => {
        const k = s.dataset.kc, v = o.cfg()[k];
        if (s.tagName !== 'SELECT') return;
        if (![...s.options].some((x) => x.value === String(v))) { const x = el('option', '', s.dataset.unit ? `${v} ${s.dataset.unit}` : String(v)); x.value = String(v); s.append(x); }
        s.value = String(v);
      });
    }
    $('#kcOn').onclick = () => { st = { state: 'off', text: '' }; o.set('killclipper', !o.cfg().killclipper); paintStatus(); };
    o.node.querySelectorAll('select[data-kc]').forEach((s) => { s.onchange = () => { o.set(s.dataset.kc, s.dataset.num ? Number(s.value) : s.value); if (s.dataset.kc === 'kcDiskGB') setTimeout(load, 400); }; });
    $('#kcMore').onclick = () => { const p = $('#kcSettings'); p.hidden = !p.hidden; $('#kcMore').textContent = p.hidden ? 'Settings' : 'Hide settings'; };
    $('#kcReelOn').onclick = () => { o.set('reelOn', !o.cfg().reelOn); paintStatus(); };
    $('#kcReel').onclick = () => act('reel');
    $('#kcFolder').onclick = () => o.call('folder', lib);
    $('#kcSort').onchange = (e) => { sort = e.target.value; paint(); };
    o.node.querySelectorAll('#kcLib button').forEach((b) => { b.onclick = () => { lib = b.dataset.v; type = tag = ''; paint(); }; });

    // ---- thumbnails: made once, one at a time, from the clip itself ----
    const queue = [], bad = new Set(); let making = false;
    function wantThumb(c, img, name) { if (!bad.has(c.id)) { queue.push({ c, img, lib: name }); makeNext(); } }
    async function makeNext() {
      if (making || !shown) return;
      const job = queue.shift();
      if (!job) return;
      making = true;
      const v = document.createElement('video');
      try {
        if (!job.img.isConnected) return;
        v.crossOrigin = 'anonymous'; v.muted = true; v.preload = 'auto';
        v.src = `${data.base}${job.lib}/${job.c.id}.mp4`;
        const on = (ev) => new Promise((r, j) => { const t = setTimeout(() => j(new Error('timeout')), 8000); v.addEventListener(ev, () => { clearTimeout(t); r(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); j(new Error('video')); }, { once: true }); });
        await on('loadeddata');
        const seeked = on('seeked');
        v.currentTime = Math.min(Math.max(0, (['manual', 'session', 'reel'].includes(job.c.type) ? job.c.durMs / 2 : job.c.atMs - 100) / 1000), Math.max(0, v.duration - 0.1));
        await seeked;
        const k = document.createElement('canvas'); k.width = 480; k.height = Math.max(2, Math.round(480 * v.videoHeight / v.videoWidth));
        k.getContext('2d').drawImage(v, 0, 0, k.width, k.height);
        const jpg = k.toDataURL('image/jpeg', 0.8);
        await o.call('thumb', job.lib, job.c.id, jpg);
        job.img.src = jpg; job.img.hidden = false;
      } catch (e) { bad.add(job.c.id); } finally { v.removeAttribute('src'); v.load(); making = false; setTimeout(makeNext, 0); }
    }

    // ---- grid ----
    function tile(c) {
      const t = el('div', 'kc-tile'); t.dataset.id = c.id;
      const pic = el('div', 'kc-pic'); pic.tabIndex = 0; pic.setAttribute('role', 'button'); pic.setAttribute('aria-label', 'Play ' + c.title);
      const img = el('img'); img.alt = ''; img.hidden = true;
      const name = lib;
      img.onload = () => { img.hidden = false; };
      img.onerror = () => { if (!img.dataset.asked) { img.dataset.asked = '1'; wantThumb(c, img, name); } };
      img.src = urlOf(c, 'jpg');
      pic.append(img, el('span', 'kc-play', '▶'), el('span', 'kc-len', mmss(c.durMs)), el('span', 'kc-type ' + c.type, TYPE_TAG[c.type] || ''));
      if (c.streak > 1) pic.append(el('span', 'kc-streak', c.streak + ' streak'));
      pic.onclick = () => play(c); pic.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(c); } };
      const title = el('div', 'kc-title', c.title); title.title = c.title;
      const how = [c.method && c.type !== 'manual' ? c.method : '', c.weapon && c.weapon !== c.method ? c.weapon : ''].filter(Boolean).join(' · ');
      const sub = el('div', 'kc-sub', how || (c.type === 'session' ? `${c.kills || 0} kills` : c.type === 'reel' ? (c.song ? `Song: ${c.song.title}${c.song.by ? ' by ' + c.song.by : ''}` : 'Highlight reel') : 'Saved with the hotkey'));
      const info = el('div', 'kc-sub dim', [when(c.at), c.map, c.matchMs ? mmss(c.matchMs) + ' into the match' : '', size(c.bytes)].filter(Boolean).join(' · ')); info.title = info.textContent;
      const acts = el('div', 'kc-acts');
      const del = btn('', 'Delete', async (b) => {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Delete it?'; b.classList.add('sure'); setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete'; b.classList.remove('sure'); }, 3000); return; }
        if (await act('delete', c.id)) load();
      });
      if (c.type !== 'session' && c.type !== 'reel') acts.append(btn('go', 'Edit', () => act('edit', c.id), c.match ? 'Trim, cut, speed, zoom, text, and which overlay mods are on' : 'Trim, cut, speed, zoom and text'));
      acts.append(btn('', 'Rename', () => rename(c, title)), btn('', lib === 'saved' ? 'To Killclipper' : 'Keep in Saved', async () => { if (await act('move', c.id)) { say(`Moved to ${LIBS[lib === 'saved' ? 'killclipper' : 'saved']}.`); load(); } }, lib === 'saved' ? 'Move back to the Killclipper library (its disk limit applies again)' : 'Move to the Saved library: the disk limit never deletes it there'),
        btn('', 'Show file', () => act('show', c.id)), del);
      if (data.canShare && c.type !== 'session') {
        const b = btn('go', c.share ? 'Copy link' : 'Share link', (x) => {
          if (!c.share && !x.dataset.sure) {
            x.dataset.sure = '1'; x.textContent = 'Upload it?'; say('This puts the clip on catbox.moe for anyone with the link. It stays there for good and can\'t be taken back.', false, 9000);
            setTimeout(() => { if (x.dataset.sure) { delete x.dataset.sure; if (!x.disabled) x.textContent = 'Share link'; } }, 9000);
            return;
          }
          delete x.dataset.sure; share(c);
        }, c.share ? c.share.url : 'Uploads this clip to catbox.moe and copies a link');
        b.dataset.share = c.id;
        if (sharing && sharing.id === c.id) { b.disabled = true; b.textContent = sharing.text; }
        acts.prepend(b);
      }
      t.append(pic, title, sub, info, acts);
      return t;
    }
    let sharing = null;
    async function share(c) {
      if (!c.share) { if (sharing) { say('Another clip is being shared. Wait for it to finish.', true); return; } sharing = { id: c.id, text: 'Starting…' }; onShare(c.id); }
      const r = await act('share', c.id);
      if (!c.share) sharing = null;
      if (r) say('Link copied: ' + r.url + (r.original ? '. It\'s an H.265 video, so a few older browsers may not play it.' : ''));
      load(); if (!r) onShare(c.id);
    }
    function onShare(id, stage, p) {
      if (sharing && sharing.id === id && stage) sharing.text = `${stage === 'convert' ? 'Converting' : 'Uploading'} ${Math.round(p * 100)}%`;
      const b = o.node.querySelector(`[data-share="${id}"]`); if (!b) return;
      b.disabled = !!sharing; if (sharing) b.textContent = sharing.text; else b.textContent = 'Share link';
    }
    function rename(c, title) {
      const i = el('input', 'kc-name'); i.value = c.title; i.maxLength = 80; i.spellcheck = false;
      let done = false;
      const end = async (save) => { if (done) return; done = true; const v = i.value.trim(); if (save && v && v !== c.title) { const r = await act('rename', c.id, v); if (r && r.clip) Object.assign(c, r.clip); } i.replaceWith(title); title.textContent = title.title = c.title; };
      i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
      i.onblur = () => end(true);
      title.replaceWith(i); i.focus(); i.select();
    }
    function paint() {
      if (!data) return;
      const all = data.clips[lib] || [];
      o.node.querySelectorAll('#kcLib button').forEach((b) => { b.classList.toggle('on', b.dataset.v === lib); b.textContent = `${LIBS[b.dataset.v]} (${(data.clips[b.dataset.v] || []).length})`; });
      use.textContent = lib === 'killclipper' ? `${size(data.bytes.killclipper)} of ${size(data.limitBytes)} used. The oldest clip is deleted first when it is full.` : `${size(data.bytes.saved)} used. Clips here are never deleted by the disk limit.`;
      // chips: only what is there, with counts
      const tags = new Map(); for (const c of all) for (const t of tagsOf(c)) tags.set(t, (tags.get(t) || 0) + 1);
      if (tag && !tags.has(tag)) tag = '';
      if (type && !all.some((c) => c.type === type)) type = '';
      chips.textContent = '';
      const chip = (label, n, on, fn) => { const b = btn('kc-chip' + (on ? ' on' : ''), label, fn); b.setAttribute('aria-pressed', String(on)); if (n != null) b.append(el('b', '', String(n))); chips.append(b); };
      if (all.length) {
        chip('All', all.length, !type && !tag, () => { type = tag = ''; paint(); });
        for (const [k, label] of TYPES) { const n = all.filter((c) => c.type === k).length; if (n) chip(label, n, type === k, () => { type = type === k ? '' : k; paint(); }); }
        if (tags.size) chips.append(el('span', 'kc-sep'));
        for (const [k, n] of [...tags].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) chip(k, n, tag === k, () => { tag = tag === k ? '' : k; paint(); });
      }
      const list = all.filter((c) => (!type || c.type === type) && (!tag || tagsOf(c).has(tag))).sort(SORTS[sort]);
      queue.length = 0; grid.textContent = '';
      if (!list.length) {
        grid.append(el('div', 'kc-empty', all.length ? 'No clips match these filters.' : lib === 'saved' ? 'Nothing saved yet. "Keep in Saved" on a clip moves it here.' : o.cfg().killclipper ? 'No clips yet. Get a kill, or press the save key in a match.' : 'No clips yet. Switch Killclipper on, then play.'));
        return;
      }
      grid.append(...list.map(tile));
    }
    async function load() { const r = await o.call('list'); if (r && r.clips) { data = r; if (shown) paint(); } }

    // ---- player ----
    const box = $('#kcPlayer'), video = box.querySelector('video');
    let playlist = [];
    function play(c) {
      openClip = c; playlist = [...grid.querySelectorAll('.kc-tile')].map((t) => t.dataset.id);
      box.hidden = false; box.querySelector('.kc-pt').textContent = c.title;
      box.querySelector('.kc-pe').textContent = '';
      video.src = urlOf(c, 'mp4'); video.play().catch(() => {});
      video.focus();
    }
    function step(d) { const i = playlist.indexOf(openClip.id) + d, c = (data.clips[lib] || []).find((x) => x.id === playlist[i]); if (c) play(c); }
    function close() { if (box.hidden) return; box.hidden = true; openClip = null; video.pause(); video.removeAttribute('src'); video.load(); }
    video.addEventListener('error', () => { if (openClip) box.querySelector('.kc-pe').textContent = 'This clip can\'t be played here. "Show file" opens it in your own player.'; });
    box.querySelector('.kc-x').onclick = close;
    box.querySelector('.kc-prev').onclick = () => step(-1);
    box.querySelector('.kc-next').onclick = () => step(1);
    box.onclick = (e) => { if (e.target === box) close(); };
    document.addEventListener('keydown', (e) => { if (!box.hidden && e.key === 'Escape') { e.preventDefault(); close(); } });

    paintStatus();
    return {
      show() { shown = true; st = o.state() || st; paintStatus(); load(); },
      hide() { shown = false; close(); },
      changed() { if (shown) load(); },
      onState(s) { st = s; paintStatus(); },
      onShare,
      paint: paintStatus,
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
