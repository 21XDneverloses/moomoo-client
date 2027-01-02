'use strict';
// The Gallery on the launcher's Textures page: browse, preview and install
// texture packs. The list and the files come from the main process (gallery.js).
//   buildGallery({ node, call(action, id, more) }) -> { show(), hide(), changed(), onJob(id, job) }
(function (root) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const size = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
  const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const KINDS = [['all', 'All'], ['hats', 'Hats'], ['accessories', 'Accessories'], ['weapons', 'Weapons'], ['items', 'Buildings & Food'], ['animals', 'Animals'], ['players', 'From players'], ['installed', 'Installed'], ['waiting', 'To check']];
  const NET = {
    offline: 'Couldn\'t reach the online gallery. These are the packs already on this computer\'s list; new ones show up when you\'re back online.',
    bad: 'The online gallery sent something this version can\'t read. These are the packs it already knew.',
    closed: 'The online gallery isn\'t open yet. These packs come with the client.',
  };

  root.buildGallery = function buildGallery(o) {
    const covers = new Map();     // cover id + version -> data URL ('' = couldn't be loaded)
    const cards = new Map();      // pack id -> its card's parts
    const notes = new Map();      // pack id -> { text, bad }
    let data = null, kind = 'all', query = '', shown = false, asked = 0, open = null, token = 0;

    const msg = el('div', 'kc-msg'); msg.setAttribute('role', 'status');
    const say = (text, bad) => { msg.textContent = text || ''; msg.classList.toggle('err', !!bad); };
    const chips = el('div', 'kc-chips');
    const find = el('input', 'gal-find'); find.type = 'text'; find.placeholder = 'Search packs or makers'; find.spellcheck = false; find.setAttribute('aria-label', 'Search packs');
    find.oninput = () => { query = find.value.trim().toLowerCase(); paint(); };
    const again = el('button', 'btn small ghost', 'Refresh'); again.onclick = () => refresh();
    const share = el('button', 'btn small', 'Share a pack'); share.hidden = true;
    /* global buildGalleryShare */
    const sharing = buildGalleryShare({ call: o.call, changed: (r) => { data = r; paint(); } });
    share.onclick = () => sharing.open();
    const net = el('div', 'gal-net'); net.hidden = true;
    const grid = el('div', 'gal-grid');
    const top = el('div', 'gal-top'); top.append(chips, el('span', 'grow'), find, again, share);
    o.node.append(top, net, msg, grid);

    // ---- preview ----
    const view = el('div', 'gal-view'); view.hidden = true; view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true');
    const box = el('div', 'gal-box'), vTitle = el('b'), vBy = el('span', 'muted'), vAct = el('div', 'gal-vact'), vClose = el('button', 'btn small ghost', 'Close');
    const vHead = el('div', 'gal-vhead'); vHead.append(vTitle, vBy, el('span', 'grow'), vAct, vClose);
    const vBody = el('div', 'gal-vbody');
    box.append(vHead, vBody); view.append(box); document.body.append(view);
    vClose.onclick = () => close();
    view.onclick = (e) => { if (e.target === view) close(); };
    document.addEventListener('keydown', (e) => {
      if (!open) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {   // keep the focus in the open preview
        const f = [...box.querySelectorAll('button:not(:disabled)')], a = document.activeElement;
        if (!f.length) return;
        if (e.shiftKey ? a === f[0] : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
        else if (!box.contains(a)) { e.preventDefault(); f[0].focus(); }
      }
    });
    function close() {
      if (!open) return;
      const id = open, p = pack(id);
      open = null; token++;
      view.hidden = true; vBody.textContent = '';
      if (p && p.job && p.job.stage === 'preview') o.call('cancel', id);
      o.call('closePreview');
      const c = cards.get(id); if (c && shown) c.pic.focus();
    }
    async function preview(id) {
      const p = pack(id); if (!p) return;
      const my = ++token;
      open = id; view.hidden = false;
      vTitle.textContent = p.name; vBy.textContent = 'by ' + p.author;
      vBody.textContent = ''; vBody.append(el('p', 'gal-wait', 'Loading…'));
      paintView(); vClose.focus();
      const r = await o.call('preview', id);
      if (my !== token) return;
      vBody.textContent = '';
      if (!r || r.error || !r.files) {
        const w = el('div', 'gal-wait'); w.append(el('p', 'bad', (r && r.error) || 'The preview was stopped.'));
        const b = el('button', 'btn small ghost', 'Try again'); b.onclick = () => preview(id); w.append(b); vBody.append(w);
        return;
      }
      const info = el('p', 'gal-about', p.about); if (p.about) vBody.append(info);
      vBody.append(el('p', 'muted gal-lic', [p.license && 'Licence: ' + p.license, 'Version ' + p.version, p.date, size(p.bytes)].filter(Boolean).join(' · ')));
      for (const c of r.catalog) {
        const keys = Object.keys(r.files).filter((k) => k.startsWith(c.id + '/'));
        if (!keys.length) continue;
        const g = el('div', 'gal-tiles');
        for (const k of keys) {
          const t = el('div', 'gal-tile'), pic = el('div', 'im'), i = el('img'); i.alt = ''; i.draggable = false; i.decoding = 'async'; i.src = r.files[k];
          pic.append(i); t.append(pic, el('span', '', r.labels[k] || k.split('/')[1])); g.append(t);
        }
        vBody.append(el('h3', '', `${c.label} · ${keys.length}`), g);
      }
      vBody.scrollTop = 0;
    }
    function paintView() { const p = open && pack(open); if (p) fillActs(vAct, p, true); }

    // ---- actions ----
    const pack = (id) => data && data.packs.find((p) => p.id === id);
    let asking = '';   // the pack being turned down: its card asks why
    async function act(action, id, more) {
      notes.clear(); asking = ''; paint();
      const r = await o.call(action, id, more);
      if (!r || r.error) notes.set(id, { text: (r && r.error) || 'That didn\'t work.', bad: true });
      else if (r.packs) { data = r; if (r.msg) notes.set(id, { text: r.msg }); }
      if (!r || r.error || r.cancelled) await load(); else paint();
    }
    // what a pack can do now: [text, class, run, title]
    let c0 = 'reject';
    function buttons(p, inView) {
      if (p.job && p.job.stage === 'install') {
        const pc = !p.own && p.job.total ? ' ' + Math.min(100, Math.round(p.job.got / p.job.total * 100)) + '%' : '';
        return [['Installing' + pc, '', null], ['Cancel', 'ghost', () => o.call('cancel', p.id)]];
      }
      const l = [];
      const ask = (what) => () => { asking = p.id; c0 = what; if (open) close(); paint(); const c = cards.get(p.id); if (c) c.why.focus(); };
      if (p.waiting) return [['Approve', '', () => { if (open) close(); act('approve', p.id); }, 'Everyone can install it then'], ['Turn down', 'ghost', ask('reject')]];
      if (!p.installed) l.push(['Install', '', () => act('install', p.id), size(p.bytes)]);
      else {
        if (p.update) l.push(['Update', '', () => act('install', p.id), 'Textures you changed yourself stay yours']);
        l.push(data.active === p.installed ? ['In use', 'ghost', null] : ['Use', p.update ? 'ghost' : '', () => act('use', p.id), 'Play with this pack (it changes in the game right away)']);
        l.push(['Remove', 'ghost', (b) => sure(b, p, 'remove', 'Remove'), 'Delete it from this computer']);
      }
      if (p.player && data.checker) l.push(['Take down', 'ghost', ask('takedown'), 'Out of the gallery for everyone']);
      else if (p.player && inView) l.push(['Report', 'ghost', (b) => sure(b, p, 'report', 'Report'), 'Stolen or not okay? It will be looked at']);
      return l;
    }
    function sure(b, p, action, word) {
      if (b.dataset.sure) { act(action, p.id); return; }
      b.dataset.sure = '1'; b.textContent = 'Sure?'; b.classList.add('sure');
      setTimeout(() => { delete b.dataset.sure; b.textContent = word; b.classList.remove('sure'); }, 3000);
    }
    function fillActs(at, p, inView) {
      const l = buttons(p, inView), sig = JSON.stringify(l.map((x) => [x[0].replace(/ \d+%$/, ''), x[1], !x[2]]));
      if (at.dataset.sig === sig) { at.childNodes.forEach((b, i) => { if (!b.dataset.sure && b.textContent !== l[i][0]) b.textContent = l[i][0]; }); return; }   // keeps focus and "Sure?"
      const had = at.contains(document.activeElement);
      at.dataset.sig = sig; at.textContent = '';
      for (const [text, cls, run, title] of l) { const b = el('button', 'btn small ' + cls, text); b.disabled = !run; if (title) b.title = title; if (run) b.onclick = () => run(b); at.append(b); }
      if (had) { const b = at.querySelector('button:not(:disabled)'); if (b) b.focus(); }
    }

    // ---- the cards ----
    const seen = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { seen.unobserve(e.target); loadCover(e.target.dataset.id); } }, { rootMargin: '200px' });
    const coverKey = (p) => p.id + ':' + p.version + ':' + p.own;
    async function loadCover(id) {
      const p = pack(id), c = cards.get(id); if (!p || !c) return;
      const k = coverKey(p);
      if (!covers.get(k)) { const r = await o.call('cover', id); covers.set(k, (r && r.url) || ''); }
      if (cards.get(id) === c) setCover(c, covers.get(k));
    }
    function setCover(c, url) { if (url) { c.img.src = url; c.img.hidden = false; c.none.hidden = true; } else { c.img.hidden = true; c.none.hidden = false; c.none.textContent = 'No picture'; } }
    function card(p) {
      const n = el('div', 'gal-card'); n.dataset.id = p.id;
      const pic = el('button', 'gal-pic'); pic.title = 'Preview'; pic.dataset.id = p.id; pic.setAttribute('aria-label', 'Preview ' + p.name);
      const img = el('img'); img.alt = ''; img.hidden = true; img.draggable = false;
      const none = el('span', 'gal-none', ''), tag = el('span', 'gal-tag');
      pic.append(img, none, el('span', 'gal-look', 'Preview'), tag); pic.onclick = () => preview(p.id);
      const title = el('div', 'gal-name'), by = el('div', 'gal-by'), about = el('div', 'gal-text'), note = el('div', 'gal-note'), why = el('input', 'gal-find gal-why'), acts = el('div', 'gal-acts');
      why.type = 'text'; why.maxLength = 200; why.hidden = true; why.placeholder = 'Why? The maker sees this. Enter to send';
      why.onkeydown = (e) => { if (e.key === 'Enter') act(c0, p.id, why.value); if (e.key === 'Escape') { asking = ''; paint(); } };
      n.append(pic, title, by, about, acts, why, note);
      const c = { n, pic, img, none, tag, title, by, about, note, why, acts, key: '' };
      cards.set(p.id, c);
      return c;
    }
    function fill(c, p) {
      const k = coverKey(p);
      if (c.key !== k) { c.key = k; if (covers.get(k)) setCover(c, covers.get(k)); else seen.observe(c.pic); }
      const total = Object.values(p.counts).reduce((a, b) => a + b, 0);
      c.title.textContent = p.name; c.by.textContent = `by ${p.author} · ${many(total, 'texture')}`; c.about.textContent = p.about;
      if (c.why.hidden === (asking === p.id)) { c.why.hidden = asking !== p.id; c.why.value = ''; }
      const using = p.installed && data.active === p.installed;
      c.tag.textContent = p.waiting ? (p.isUpdate ? 'NEW VERSION' : 'NEW') : p.reports ? many(p.reports, 'report').toUpperCase() : using ? 'IN USE' : p.update ? 'UPDATE' : p.installed ? 'INSTALLED' : ''; c.tag.hidden = !c.tag.textContent;
      c.n.classList.toggle('using', !!using);
      const t = notes.get(p.id); c.note.textContent = t ? t.text : ''; c.note.classList.toggle('bad', !!(t && t.bad));
      fillActs(c.acts, p);
    }
    const isKind = (p, k) => (k === 'waiting' ? p.waiting : !p.waiting && (k === 'all' || (k === 'installed' ? !!p.installed : k === 'players' ? p.player : !!p.counts[k])));
    const fits = (p) => isKind(p, kind) && (!query || (p.name + ' ' + p.author + ' ' + p.about).toLowerCase().includes(query));
    function paint() {
      if (!data) return;
      const have = KINDS.filter(([k]) => k === 'all' || k === kind || data.packs.some((p) => isKind(p, k)));
      const toCheck = data.packs.filter((p) => p.waiting).length;
      const sig = have.map((x) => x[0]).join() + toCheck;
      if (chips.dataset.sig !== sig) {
        chips.dataset.sig = sig; chips.textContent = '';
        for (const [k, name] of have) { const b = el('button', 'kc-chip', k === 'waiting' ? `${name} (${toCheck})` : name); b.dataset.k = k; b.onclick = () => { kind = k; paint(); }; chips.append(b); }
      }
      chips.childNodes.forEach((b) => { b.classList.toggle('on', b.dataset.k === kind); b.setAttribute('aria-pressed', String(b.dataset.k === kind)); });
      share.hidden = !data.share;
      net.textContent = NET[data.net] || (data.share && data.playersNet === 'offline' ? 'Couldn\'t reach the players\' packs. These are the ones this computer already knew.' : ''); net.hidden = !net.textContent;
      const list = data.packs.filter(fits);
      for (const [id, c] of cards) if (!pack(id)) { seen.unobserve(c.pic); cards.delete(id); }
      const want = list.map((p) => { const c = cards.get(p.id) || card(p); fill(c, p); return c.n; });
      if (!want.length) want.push(el('div', 'kc-empty', !data.packs.length ? 'No packs to show.' : kind === 'installed' && !query ? 'No gallery packs installed yet.' : kind === 'waiting' ? 'Nothing to check.' : kind === 'players' && !query ? 'No packs from players yet.' : 'No packs match.'));
      // only touch the page when the cards or their order changed (keeps focus and scroll)
      if (want.length !== grid.childNodes.length || want.some((n, i) => n !== grid.childNodes[i])) grid.replaceChildren(...want);
      paintView();
      if (open && !pack(open)) close();
    }
    async function load() { const r = await o.call('list'); if (r && r.packs) { data = r; paint(); } else say((r && r.error) || 'Couldn\'t open the gallery.', true); }
    async function refresh() {
      asked = Date.now(); again.disabled = true; again.textContent = 'Loading…';
      const r = await o.call('refresh');
      again.disabled = false; again.textContent = 'Refresh';
      if (r && r.packs) { data = r; for (const [k, v] of covers) if (!v) covers.delete(k); for (const c of cards.values()) if (c.img.hidden) c.key = ''; paint(); }
      else say((r && r.error) || 'Couldn\'t open the gallery.', true);
    }
    return {
      async show() { shown = true; say(''); notes.clear(); await load(); if (Date.now() - asked > 300000) refresh(); },
      hide() { shown = false; if (open) close(); sharing.close(); },
      changed() { if (shown) load(); },
      onJob(id, job) { const p = pack(id); if (!p) return; p.job = job; if (shown) paint(); },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
