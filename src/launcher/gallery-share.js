'use strict';
// "Share a pack" in the launcher's Gallery: the form, the packs you shared and
// what happened to them, and the checker's code (the owner approves packs).
//   buildGalleryShare({ call(action, id, more), changed(state) }) -> { open(), isOpen() }
(function (root) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const W = 640, H = 360;
  const FAV = ['items/spinning_spikes.png', 'weapons/great_axe_1.png', 'hats/hat_7.png', 'items/poison_spikes.png', 'weapons/samurai_1_g.png', 'accessories/access_13.png',
    'items/castle_wall.png', 'weapons/great_hammer_1_e.png', 'hats/hat_6.png', 'items/power_mill.png', 'weapons/sword_1_d.png', 'accessories/access_11.png', 'hats/hat_40.png', 'items/turret.png'];
  const STATUS = { pending: 'Waiting to be checked', live: 'In the gallery', rejected: 'Not accepted', removed: 'Taken down' };

  const image = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('One of the pictures is broken.')); i.src = url; });
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const png = (c) => new Promise((ok, no) => c.toBlob(async (b) => (b ? ok(new Uint8Array(await b.arrayBuffer())) : no(new Error('One of the pictures is broken.'))), 'image/png'));
  // the see-through edge cut off: [x, y, w, h]
  function inside(i) {
    const c = canvas(i.width, i.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let l = c.width, t = c.height, r = -1, b = -1;
    for (let y = 0, p = 3; y < c.height; y++) for (let q = 0; q < c.width; q++, p += 4) if (d[p]) { if (q < l) l = q; if (q > r) r = q; if (y < t) t = y; b = y; }
    return r < 0 ? [0, 0, 1, 1] : [l, t, r - l + 1, b - t + 1];
  }
  // up to 8 of the pack's pictures on the game's grass (like scripts/gallery/build.py)
  async function cover(files) {
    const keys = Object.keys(files), pick = FAV.filter((k) => files[k]);
    pick.push(...keys.filter((k) => !pick.includes(k) && !/_top|_[gdre]\.png$/.test(k)));
    if (!pick.length) pick.push(...keys);
    pick.length = Math.min(pick.length, 8);
    const c = canvas(W, H), x = c.getContext('2d'), cols = pick.length > 3 ? 4 : pick.length, rows = Math.ceil(pick.length / cols), cw = W / cols, ch = H / rows;
    x.fillStyle = '#768f5a'; x.fillRect(0, 0, W, H); x.fillStyle = '#6e8653';
    for (let i = 0; i < W; i += 60) x.fillRect(i, 0, 2, H);
    for (let i = 0; i < H; i += 60) x.fillRect(0, i, W, 2);
    x.imageSmoothingQuality = 'high';
    for (let n = 0; n < pick.length; n++) {
      const i = await image(files[pick[n]]), [l, t, w, h] = inside(i), f = Math.min(cw * .72 / w, ch * .72 / h);
      x.drawImage(i, l, t, w, h, (n % cols) * cw + (cw - w * f) / 2, Math.floor(n / cols) * ch + (ch - h * f) / 2, w * f, h * f);
    }
    return c;
  }
  // pictures the gallery can't take as they are (JPG, WebP, GIF, or very big) -> PNG
  async function asPng(url) {
    const i = await image(url), f = Math.min(1, 2048 / Math.max(i.width, i.height));
    if (f === 1 && url.startsWith('data:image/png')) return null;
    const c = canvas(Math.max(1, Math.round(i.width * f)), Math.max(1, Math.round(i.height * f))), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
    return png(c);
  }

  root.buildGalleryShare = function buildGalleryShare(o) {
    let info = null, pics = null, art = null, busy = false, shown = false, token = 0, back = null;
    const view = el('div', 'gal-view'); view.hidden = true; view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', 'Share a pack');
    const box = el('div', 'gal-box gal-share'), head = el('div', 'gal-vhead'), x = el('button', 'btn small ghost', 'Close'), body = el('div', 'gal-vbody');
    head.append(el('b', '', 'Share a pack'), el('span', 'grow'), x); box.append(head, body); view.append(box); document.body.append(view);

    const field = (label, node, hint) => { const f = el('label', 'gal-field'); f.append(el('span', '', label), node); if (hint) f.append(el('small', '', hint)); return f; };
    const input = (max, hint) => { const i = el('input'); i.type = 'text'; i.maxLength = max; i.spellcheck = false; i.placeholder = hint || ''; return i; };
    const pack = el('select'), name = input(34), author = input(24, 'A nickname'), about = input(240, 'What is special about it');
    const okBox = el('input'); okBox.type = 'checkbox';
    const okRow = el('label', 'gal-ok'); okRow.append(okBox, el('span', '', 'I made these pictures, or their maker said I may share them'));
    const pic = el('div', 'gal-cover'), note = el('div', 'gal-note'), send = el('button', 'btn', 'Share'), says = el('div', 'gal-note'); says.setAttribute('role', 'status');
    const form = el('div', 'gal-form'), left = el('div', 'gal-fields'), right = el('div', 'gal-side');
    left.append(field('Pack', pack), field('Name in the gallery', name), field('Maker', author, 'Everyone sees this. Don\'t use your real name.'), field('About (optional)', about), okRow);
    right.append(pic, note, el('p', 'muted', 'Every pack is checked before others can see it.'), send, says);
    form.append(left, right);
    const none = el('p', 'muted', ''), mineHead = el('h3', '', 'Packs you shared'), mine = el('div', 'gal-mine');
    const more = el('details', 'gal-checker'), code = input(200, 'Checker code'), codeBtn = el('button', 'btn small ghost', 'Save'), codeSays = el('div', 'gal-note');
    code.type = 'password'; const codeRow = el('div', 'gal-coderow'); codeRow.append(code, codeBtn); more.append(el('summary', '', 'I check packs'), codeRow, codeSays);
    body.append(none, form, mineHead, mine, more);

    const tell = (n, text, bad) => { n.textContent = text || ''; n.classList.toggle('bad', !!bad); };
    // the same name as a pack you shared before = a new version of it
    const same = () => info && info.mine.find((m) => (m.status === 'live' || m.status === 'pending') && m.name.toLowerCase() === name.value.trim().toLowerCase());
    function ready() {
      send.disabled = busy || !art || !okBox.checked || name.value.trim().length < 2 || author.value.trim().length < 2;
      send.textContent = busy ? 'Sharing…' : same() ? 'Share new version' : 'Share';
      for (const n of [pack, name, author, about, okBox]) n.disabled = busy;
    }
    for (const n of [name, author]) n.oninput = ready;
    okBox.onchange = ready;
    async function choose() {
      const my = ++token, p = info.packs.find((q) => q.name === pack.value);
      pics = null; art = null; pic.textContent = ''; tell(note, 'Loading…'); tell(says, ''); ready();
      name.value = pack.value.slice(0, 34);
      const r = await o.call('shareFiles', pack.value);
      if (my !== token) return;
      if (!r || r.error) { tell(note, (r && r.error) || 'That didn\'t work.', true); return; }
      try { const c = await cover(r.files); if (my !== token) return; pics = r.files; art = c; pic.append(c); } catch (e) { if (my === token) tell(note, e.message, true); return; }
      tell(note, `${p.count} texture${p.count === 1 ? '' : 's'}` + (p.left ? '. Trees, bushes and rocks stay out: they decide who you can see.' : ''));
      ready();
    }
    pack.onchange = choose;
    send.onclick = async () => {
      if (send.disabled) return;
      const old = same(), my = pack.value;
      busy = true; ready(); tell(says, '');
      let r;
      try {
        const files = {};
        for (const k of Object.keys(pics)) { const b = await asPng(pics[k]); if (b) files[k] = b; }
        r = await o.call('share', { pack: my, name: name.value, author: author.value, about: about.value, id: old && old.id, cover: await png(art), files });
      } catch (e) { r = { error: e.message }; }
      busy = false;
      if (!r || r.error) { tell(says, (r && r.error) || 'That didn\'t work.', true); ready(); return; }
      okBox.checked = false; tell(says, 'Sent. It shows up for everyone once it has been checked.'); ready();
      await load(true);
    };
    function paintMine() {
      mine.textContent = ''; mineHead.hidden = !info.mine.length && !info.mineError;
      if (info.mineError) mine.append(el('p', 'gal-note bad', info.mineError));
      for (const m of info.mine) {
        const row = el('div', 'gal-mrow'), t = el('div', 'grow'); t.append(el('b', '', m.name), el('span', m.status === 'live' ? 'good' : 'muted', (STATUS[m.status] || m.status) + (m.version > 1 ? ' · version ' + m.version : '') + (m.note ? ' · ' + m.note : '')));
        row.append(t);
        if (m.status === 'live' || m.status === 'pending') {
          const b = el('button', 'btn small ghost', 'Take down'); let sure = 0;
          b.onclick = async () => {
            if (!sure) { b.textContent = 'Sure?'; b.classList.add('sure'); sure = setTimeout(() => { sure = 0; b.textContent = 'Take down'; b.classList.remove('sure'); }, 3000); return; }
            clearTimeout(sure); b.disabled = true;
            const r = await o.call('unshare', m.id);
            if (!r || r.error) { tell(says, (r && r.error) || 'That didn\'t work.', true); b.disabled = false; sure = 0; b.textContent = 'Take down'; return; }
            o.changed(r); load(true);
          };
          row.append(b);
        }
        mine.append(row);
      }
    }
    async function load(keep) {
      const r = await o.call('shareInfo');
      if (!shown) return;
      if (!r || r.error) { none.hidden = false; form.hidden = true; none.textContent = (r && r.error) || 'That didn\'t work.'; return; }
      info = r; paintMine();
      if (keep) { ready(); return; }
      const can = r.packs.filter((p) => !p.why);
      pack.textContent = ''; for (const p of can) { const q = el('option', '', p.name); q.value = p.name; pack.append(q); }
      form.hidden = !can.length; none.hidden = !!can.length;
      none.textContent = 'You have no pack of your own yet. Make one under My packs: click a texture to replace it, or import a zip.';
      if (!author.value) author.value = r.author || '';
      if (can.length) { if (can.some((p) => p.name === r.active)) pack.value = r.active; choose(); }
    }
    codeBtn.onclick = async () => {
      codeBtn.disabled = true; const had = !!code.value.trim(), r = await o.call('checker', code.value.trim()); codeBtn.disabled = false;
      if (!r || r.error) { tell(codeSays, (r && r.error) || 'That didn\'t work.', true); return; }
      code.value = ''; tell(codeSays, had ? 'Saved. Waiting packs are under "To check" in the gallery.' : 'Forgotten.'); o.changed(r);
    };
    function close() { if (!shown || busy) return; shown = false; token++; view.hidden = true; pics = null; art = null; pic.textContent = ''; if (back) back.focus(); }
    x.onclick = close;
    view.onclick = (e) => { if (e.target === view) close(); };
    document.addEventListener('keydown', (e) => {
      if (!shown) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {
        const f = [...box.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary')].filter((n) => n.offsetParent), a = document.activeElement;
        if (!f.length) return;
        if (e.shiftKey ? a === f[0] : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } else if (!box.contains(a)) { e.preventDefault(); f[0].focus(); }
      }
    });
    return { isOpen: () => shown, close, open() { back = document.activeElement; shown = true; view.hidden = false; tell(says, ''); tell(codeSays, ''); okBox.checked = false; about.value = ''; none.hidden = false; none.textContent = 'Loading…'; form.hidden = true; mine.textContent = ''; mineHead.hidden = true; x.focus(); load(); } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
