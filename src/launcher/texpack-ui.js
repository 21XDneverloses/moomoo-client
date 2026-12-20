'use strict';
// Texture Packs manager (the TEXTURES tab of the in-game menu, and the
// launcher's Textures page). Laid out like moomoo's own dev texture pack
// manager: a tile for every texture by category; click a tile (or drop an
// image on it) to replace it, x puts the game's back. On top: the pack picker
// and the pack's buttons.
//
// buildTexManager({ api, imgSrc, theme }) -> { node, css, refresh() }
//   api.call(action, ...args) -> Promise<state>   (main process 'mmc:tex', see texmain.js)
//   api.onChange(fn(state))                          the pack changed somewhere else
//   imgSrc(key) -> URL of the game's own image file (thumbnails)
//   api.syncDefaults() (optional) -> Promise         ask the game page for its textures first
(function (root) {
  const CSS = `
  .tx { display: flex; flex-direction: column; gap: 10px; min-height: 0; color: var(--tx-text, #eef3e6); font-size: 13px; }
  .tx * { box-sizing: border-box; }
  .tx button, .tx select, .tx input { font: inherit; }
  .tx-top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .tx-top h2 { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: .02em; flex: 1 1 auto; }
  .tx-sw { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px 0 6px; border: 0; border-radius: 999px; cursor: pointer;
    background: var(--tx-btn, rgba(255,255,255,.08)); color: inherit; }
  .tx-sw i { width: 34px; height: 20px; border-radius: 999px; background: rgba(255,255,255,.18); position: relative; transition: background .15s; }
  .tx-sw i::after { content: ''; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: left .15s; }
  .tx-sw.on i { background: var(--tx-accent, #7ee559); }
  .tx-sw.on i::after { left: 17px; }
  .tx-msg { min-height: 18px; font-size: 12.5px; color: var(--tx-muted, #a9b79a); }
  .tx-msg.err { color: #ff8a80; }
  .tx-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 8px; border-radius: var(--tx-radius, 12px);
    background: var(--tx-panel, rgba(0,0,0,.2)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06); }
  .tx-bar label { font-size: 11px; letter-spacing: .12em; color: var(--tx-muted, #a9b79a); margin-right: 2px; }
  .tx-top select, .tx-top input[type=text] { width: auto; flex: 0 1 240px; height: 32px; min-width: 150px; margin: 0; padding: 0 10px; border: 0; border-radius: 8px; color: inherit; outline: none;
    background: var(--tx-field, rgba(0,0,0,.3)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
  .tx-top select option { color: #111; }
  .tx-top label { font-size: 11px; letter-spacing: .12em; color: var(--tx-muted, #a9b79a); }
  .tx-b { height: 32px; padding: 0 12px; border: 0; border-radius: 8px; cursor: pointer; color: inherit; white-space: nowrap;
    background: var(--tx-btn, rgba(255,255,255,.08)); box-shadow: inset 0 -3px 0 rgba(0,0,0,.22); }
  .tx-b:hover { filter: brightness(1.15); }
  .tx-b:active { transform: translateY(1px); }
  .tx-b.go { background: var(--tx-accent, #7ee559); color: var(--tx-accent-ink, #fff); }
  .tx-b.red { background: #c95555; color: #fff; }
  .tx-b:disabled { opacity: .45; cursor: default; filter: none; transform: none; }
  .tx-sep { width: 1px; height: 22px; background: rgba(255,255,255,.12); margin: 0 4px; }
  .tx-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .tx-chip { height: 28px; padding: 0 11px; border: 0; border-radius: 7px; cursor: pointer; color: inherit; font-size: 12px;
    background: var(--tx-btn, rgba(255,255,255,.08)); }
  .tx-chip.on { background: var(--tx-accent, #7ee559); color: var(--tx-accent-ink, #fff); }
  .tx-chip b { font-weight: 600; opacity: .75; margin-left: 4px; }
  .tx-find { flex: 1 1 160px; height: 30px; min-width: 120px; padding: 0 10px; border: 0; border-radius: 8px; color: inherit; outline: none;
    background: var(--tx-field, rgba(0,0,0,.3)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
  .tx-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding-right: 4px; scrollbar-width: thin; }
  .tx-sec { margin: 6px 0 14px; }
  .tx-sec h3 { margin: 0 0 4px; font-size: 12px; letter-spacing: .14em; font-weight: 600; color: var(--tx-muted, #a9b79a); text-transform: uppercase; }
  .tx-note { margin: 0 0 8px; font-size: 12px; color: var(--tx-muted, #a9b79a); }
  .tx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--tx-tile-w, 92px), 1fr)); gap: 8px; }
  .tx-tile { position: relative; height: var(--tx-tile-h, 104px); display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px;
    padding: 6px 4px 5px; border-radius: 10px; cursor: pointer; background: var(--tx-tile, rgba(255,255,255,.06));
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); overflow: hidden; }
  .tx-tile:hover { background: rgba(255,255,255,.12); }
  .tx-tile.mine { box-shadow: inset 0 0 0 2px var(--tx-accent, #7ee559); }
  .tx-tile.over { box-shadow: inset 0 0 0 2px #58a6e2; background: rgba(88,166,226,.18); }
  .tx-tile .im { flex: 1 1 auto; width: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; }
  .tx-tile img { max-width: 100%; max-height: 100%; object-fit: contain; image-rendering: auto; }
  .tx-tile .ph { font-size: 11px; color: var(--tx-muted, #a9b79a); text-align: center; padding: 0 4px; }
  .tx-tile span.n { font-size: 11px; line-height: 1.15; max-width: 100%; overflow: hidden; text-align: center; overflow-wrap: anywhere;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; min-height: 2.3em; color: var(--tx-muted, #cfd9c3); }
  .tx-tile .x { position: absolute; top: 3px; right: 3px; width: 20px; height: 20px; border: 0; border-radius: 6px; cursor: pointer; line-height: 18px;
    background: rgba(0,0,0,.55); color: #fff; font-size: 14px; padding: 0; }
  .tx-tile .x:hover { background: #c95555; }
  .tx-tile .tag { position: absolute; top: 4px; left: 4px; font-size: 9.5px; letter-spacing: .08em; padding: 1px 5px; border-radius: 5px;
    background: var(--tx-accent, #7ee559); color: var(--tx-accent-ink, #fff); }
  .tx-empty { padding: 30px; text-align: center; color: var(--tx-muted, #a9b79a); }
  .tx-off { padding: 12px; border-radius: 10px; background: rgba(255,200,80,.1); color: #ffd98a; font-size: 12.5px; }
  .tx-drop { border: 2px dashed transparent; border-radius: 12px; }
  .tx-drop.zip { border-color: var(--tx-accent, #7ee559); }
  `;

  function buildTexManager(opts) {
    const api = opts.api, imgSrc = opts.imgSrc || (() => '');
    const C = (typeof module !== 'undefined' && module.exports) ? null : root.MMC_TEX_CATALOG;
    let st = null, thumbs = {}, defs = {}, filter = 'all', query = '', onlyMine = false, renaming = false, busy = false;
    const doc = opts.doc || document;
    const h = (tag, attrs, ...kids) => {
      const e = doc.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        if (k === 'class') e.className = v;
        else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
      }
      for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : doc.createTextNode(String(c)));
      return e;
    };
    const label = (key) => (st && st.labels && st.labels[key]) || String(key).split('/').pop().replace(/\.(png|jpe?g|webp|gif)$/i, '').replace(/_/g, ' ');
    const drawn = (key) => /^(world|items)\//.test(key);

    const msg = h('div', { class: 'tx-msg' });
    const say = (t, err) => { msg.textContent = t || ''; msg.classList.toggle('err', !!err); };
    const sw = h('button', { class: 'tx-sw', title: 'Use the picked pack in the game' }, h('i'), h('span', {}, 'Off'));
    sw.addEventListener('click', () => run('enable', !(st && st.enabled)));
    const sel = h('select', { title: 'The pack the game uses' });
    sel.addEventListener('change', () => run('select', sel.value));
    const nameIn = h('input', { type: 'text', maxlength: '40', spellcheck: 'false', placeholder: 'Pack name' });
    const btn = (text, title, fn, cls) => h('button', { class: 'tx-b' + (cls ? ' ' + cls : ''), title, onclick: fn }, text);
    // Destructive buttons ask once: the first click turns them into "Sure?".
    const sure = (b, go) => {
      if (b.dataset.sure) { delete b.dataset.sure; b.textContent = b.dataset.old; go(); return; }
      b.dataset.old = b.textContent; b.dataset.sure = '1'; b.textContent = 'Sure?';
      setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = b.dataset.old; } }, 2500);
    };
    const bNew = btn('+ New', 'A new empty pack (the game\'s textures until you replace some)', () => run('create', ''), 'go');
    const bRename = btn('Rename', 'Rename this pack', () => {
      if (!renaming) { renaming = true; nameIn.value = st.active; paint(); nameIn.focus(); nameIn.select(); return; }
      renaming = false; run('rename', st.active, nameIn.value);
    });
    nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') bRename.click(); if (e.key === 'Escape') { renaming = false; paint(); } });
    const bDel = btn('Delete', 'Delete this pack and its images', (e) => sure(e.currentTarget, () => run('remove', st.active)), 'red');
    const bImp = btn('Import .zip', 'A texture pack zip: the game\'s folders and file names (hats/hat_7.png ...). Packs made for moomoo\'s dev texture manager work too.', () => run('import', false));
    const bImpDir = btn('Import Folder', 'A folder laid out like a pack', () => run('import', true));
    const bExp = btn('Export', 'Save this pack as a .zip to share', () => run('export', st.active));
    const bDef = btn('Export Game Textures', 'Every texture of the game as a .zip: edit them and import the zip as a new pack', async () => {
      if (api.syncDefaults) { say('Collecting the game\'s textures…'); try { await api.syncDefaults(true); } catch (e) { /* use what the app has */ } }
      run('exportDefaults');
    });
    const bOpen = btn('Open Folder', 'Open the pack\'s folder (edit the images there, then switch packs or reopen the game)', () => run('open', st && st.active));
    const bClear = btn('Reset All', 'Put every texture in this pack back to the game\'s', (e) => sure(e.currentTarget, () => run('clear')), 'red');
    const bar = h('div', { class: 'tx-bar' }, bNew, bRename, bDel, h('div', { class: 'tx-sep' }), bImp, bImpDir, bExp, bOpen, h('div', { class: 'tx-sep' }), bDef, bClear);

    const chipsBox = h('div', { class: 'tx-tools' });
    const find = h('input', { type: 'text', class: 'tx-find', placeholder: 'Search textures (hat, spikes, tree…)', spellcheck: 'false' });
    find.addEventListener('input', () => { query = find.value.trim().toLowerCase(); paintGrid(); });
    find.addEventListener('keydown', (e) => e.stopPropagation());
    const mineChip = h('button', { class: 'tx-chip', title: 'Only the textures this pack replaces' }, 'Replaced only');
    mineChip.addEventListener('click', () => { onlyMine = !onlyMine; paintGrid(); });
    const offNote = h('div', { class: 'tx-off' }, '');
    const BUILT_NOTES = {
      'MooMoo Client': 'MooMoo Client comes with the client: the game\'s textures redrawn for PvP, every building filling its hitbox. Replace any texture and a copy of it (My Pack) is made for you to edit. Pick None, or switch packs off, for the game\'s own look.',
      'Existenz pack': 'Existenz pack comes with the client: community art (borrowed, not made by MooMoo Client) for hats, accessories, weapons and animals. Trees, bushes and buildings stay the game\'s. Replace any texture and a copy of it (My Pack) is made for you to edit. Pick None, or switch packs off, for the game\'s own look.',
    };
    const builtNote = h('div', { class: 'tx-off' }, '');
    let builtActive = false;
    const body = h('div', { class: 'tx-body tx-drop' });
    const node = h('div', { class: 'tx' },
      h('div', { class: 'tx-top' }, h('h2', {}, 'Texture Packs'), h('label', {}, 'PACK'), sel, nameIn, sw),
      msg, bar, offNote, builtNote, h('div', { class: 'tx-tools' }, chipsBox, find, mineChip), body);

    async function run(action, ...args) {
      if (busy && action !== 'select') return;
      busy = true;
      try {
        const s = await api.call(action, ...args);
        if (s) {
          if (s.error) say(s.error, true); else if (s.msg) say(s.msg); else if (action !== 'state') say('');
          await take(s, action !== 'state' && action !== 'enable');
        }
      } catch (e) { say((e && e.message) || 'That didn\'t work.', true); }
      busy = false;
    }
    // new state from the app; reload the thumbnails if the pack's files may have changed
    async function take(s, reloadThumbs) {
      const packChanged = !st || st.active !== s.active || reloadThumbs;
      st = s;
      if (packChanged) { try { thumbs = s.active ? await api.call('thumbs') : {}; } catch (e) { thumbs = {}; } }
      paint();
    }
    function paint() {
      if (!st) return;
      sw.classList.toggle('on', !!st.enabled);
      sw.lastChild.textContent = st.enabled ? 'On' : 'Off';
      sel.replaceChildren(h('option', { value: '' }, 'None (the game\'s own)'), ...st.packs.map((p) => h('option', { value: p.name }, p.name + (p.builtin ? '  (built in)' : '  (' + p.count + ')'))));
      sel.value = st.active || '';
      const has = !!st.active;
      sel.style.display = renaming ? 'none' : '';
      nameIn.style.display = renaming ? '' : 'none';
      bRename.textContent = renaming ? 'Save' : 'Rename';
      const built = has && st.packs.some((p) => p.builtin && p.name === st.active);
      for (const b of [bRename, bDel, bExp, bClear]) b.disabled = !has;
      for (const b of [bRename, bDel, bClear]) if (built) b.disabled = true;
      builtNote.style.display = built ? '' : 'none';
      builtActive = built;
      if (built) builtNote.textContent = BUILT_NOTES[st.active] || (st.active + ' comes with the client. Replace any texture and a copy of it (My Pack) is made for you to edit.');
      offNote.style.display = st.plain || !st.enabled ? '' : 'none';
      offNote.textContent = st.plain ? 'Plain Mode is on, so the game uses its own textures. You can still make and edit packs.'
        : 'Texture packs are off: the game uses its own textures. Switch them on (top right), or replace a texture and they turn on.';
      paintGrid();
    }
    function paintGrid() {
      if (!st) return;
      const mine = new Set(Object.keys(thumbs));
      const cats = st.catalog || [];
      chipsBox.replaceChildren(...[{ id: 'all', label: 'All' }, ...cats].map((c) => {
        const n = c.id === 'all' ? mine.size : c.keys.filter((k) => mine.has(k)).length;
        const b = h('button', { class: 'tx-chip' + (filter === c.id ? ' on' : '') }, c.label, n ? h('b', {}, String(n)) : null);
        b.addEventListener('click', () => { filter = c.id; paintGrid(); body.scrollTop = 0; });
        return b;
      }));
      mineChip.classList.toggle('on', onlyMine);
      const keep = body.scrollTop;
      const secs = [];
      for (const c of cats) {
        if (filter !== 'all' && filter !== c.id) continue;
        let keys = c.keys;
        // a pack can carry textures newer than this list (a new hat): show them too
        if (c.id !== 'all') for (const k of mine) if (k.startsWith(c.id + '/') && !keys.includes(k)) keys = keys.concat(k);
        keys = keys.filter((k) => (!onlyMine || mine.has(k)) && (!query || (k + ' ' + label(k)).toLowerCase().includes(query)));
        if (!keys.length) continue;
        const n = keys.filter((k) => mine.has(k)).length;
        secs.push(h('div', { class: 'tx-sec' },
          h('h3', {}, c.label + (n ? ' · ' + n + ' replaced' : '')),
          c.note ? h('p', { class: 'tx-note' }, c.note) : null,
          h('div', { class: 'tx-grid' }, ...keys.map(tile))));
      }
      body.replaceChildren(...(secs.length ? secs : [h('div', { class: 'tx-empty' }, onlyMine ? 'This pack doesn\'t replace anything here yet. Click a texture (with Replaced only off) to replace it.' : 'No textures match.')]));
      body.scrollTop = keep;
    }
    function tile(key) {
      const mine = !!thumbs[key];
      const src = thumbs[key] || defs[key] || (drawn(key) ? '' : imgSrc(key));
      const t = h('div', { class: 'tx-tile' + (mine ? ' mine' : ''), title: label(key) + '  (' + key + ')' + (mine && builtActive ? '\nFrom this pack. Click to pick another image (a copy, My Pack, is made for you).' : mine ? '\nYours. Click to pick another image, x puts the game\'s back.' : '\nClick to pick an image, or drop one here.') },
        h('div', { class: 'im' }, src ? h('img', { src, loading: 'lazy', draggable: 'false', alt: '' }) : h('div', { class: 'ph' }, drawn(key) ? 'drawn by the game' : '')),
        h('span', { class: 'n' }, label(key)));
      t.dataset.key = key;
      if (mine && builtActive) t.append(h('span', { class: 'tag' }, 'PACK'));
      else if (mine) {
        t.append(h('span', { class: 'tag' }, 'YOURS'));
        const x = h('button', { class: 'x', title: 'Put the game\'s back' }, '×');
        x.addEventListener('click', (e) => { e.stopPropagation(); run('reset', key); });
        t.append(x);
      }
      const im = t.querySelector('img');
      if (im) im.addEventListener('error', () => { im.replaceWith(h('div', { class: 'ph' }, 'no preview')); }, { once: true });
      t.addEventListener('click', () => run('pick', key));
      return t;
    }

    // drag and drop: an image on a tile replaces that texture; a .zip anywhere imports it as a pack;
    // several images are matched by their file names
    const readFile = (f) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(new Uint8Array(r.result)); r.onerror = () => fail(r.error); r.readAsArrayBuffer(f); });
    node.addEventListener('dragover', (e) => {
      e.preventDefault();
      const t = e.target.closest && e.target.closest('.tx-tile');
      for (const o of node.querySelectorAll('.tx-tile.over')) if (o !== t) o.classList.remove('over');
      if (t) t.classList.add('over');
    });
    node.addEventListener('dragleave', (e) => { if (!node.contains(e.relatedTarget)) for (const o of node.querySelectorAll('.tx-tile.over')) o.classList.remove('over'); });
    node.addEventListener('drop', async (e) => {
      e.preventDefault();
      for (const o of node.querySelectorAll('.tx-tile.over')) o.classList.remove('over');
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (!files.length) return;
      try {
        const zip = files.find((f) => /\.zip$/i.test(f.name));
        if (zip) { say('Reading ' + zip.name + '…'); return run('importBytes', zip.name, await readFile(zip)); }
        const t = e.target.closest && e.target.closest('.tx-tile');
        if (files.length === 1 && t) return run('set', t.dataset.key, await readFile(files[0]));
        const list = [];
        for (const f of files.slice(0, 400)) list.push({ name: f.name, bytes: await readFile(f) });
        run('drop', list);
      } catch (err) { say('Couldn\'t read that file.', true); }
    });

    async function refresh() {
      try { defs = (await api.call('defaults')) || {}; } catch (e) { defs = {}; }
      await run('state');
    }
    if (api.onChange) api.onChange((s) => { if (!busy) take(s, true); });
    void C;
    return { node, css: CSS, refresh, setDefaults: (d) => { defs = d || {}; paintGrid(); } };
  }

  buildTexManager.CSS = CSS;
  if (typeof module !== 'undefined' && module.exports) module.exports = buildTexManager;
  else root.buildTexManager = buildTexManager;
})(typeof window !== 'undefined' ? window : this);
