'use strict';
// The theme picker: the THEMES tab of the in-game menu and the launcher's
// Themes page. One click on a tile puts the theme on; one click on My Old Look
// puts your own colours back. Nothing here is animated or redrawn while idle.
//   buildThemes({ looks, look: () => id, pick(id) }) -> { node, css, paint() }
(function (root) {
  const CSS = `
  .lk { display: flex; flex-direction: column; gap: 12px; color: var(--lk-text, #eef3e6); }
  .lk * { box-sizing: border-box; }
  .lk-top { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: 12px; background: var(--lk-tile, rgba(255,255,255,.06)); }
  .lk-top div { flex: 1; min-width: 0; }
  .lk-top b { display: block; font-size: 16px; font-weight: inherit; }
  .lk-top span { display: block; margin-top: 2px; font-size: 12.5px; line-height: 1.35; color: var(--lk-muted, #a9b79a); }
  .lk-back { flex: 0 0 auto; height: 38px; padding: 0 16px; border: 0; border-radius: 9px; font: inherit; font-size: 14px; cursor: pointer;
    background: var(--lk-accent, #7ee559); color: var(--lk-ink, #fff); }
  .lk-back:hover { filter: brightness(1.08); }
  .lk-back:disabled { background: var(--lk-btn, rgba(255,255,255,.08)); color: var(--lk-muted, #a9b79a); cursor: default; filter: none; }
  .lk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 12px; }
  .lk-tile { position: relative; display: block; width: 100%; padding: 0 0 11px; border: 0; border-radius: 12px; overflow: hidden; text-align: left; font: inherit; color: inherit; cursor: pointer;
    background: var(--lk-tile, rgba(255,255,255,.06)); box-shadow: inset 0 0 0 1px var(--lk-line, rgba(255,255,255,.08)); }
  .lk-tile:hover { background: var(--lk-btn, rgba(255,255,255,.1)); }
  .lk-tile:focus-visible, .lk-back:focus-visible { outline: 3px solid var(--lk-accent, #7ee559); outline-offset: 2px; }
  .lk-tile.on { box-shadow: 0 0 0 2px var(--lk-accent, #7ee559); }
  .lk-tile svg { display: block; width: 100%; height: auto; }
  .lk-tile b { display: block; margin: 9px 12px 1px; font-size: 16px; font-weight: inherit; }
  .lk-tile i { display: block; margin: 0 12px; font-style: normal; font-size: 12px; line-height: 1.3; color: var(--lk-muted, #a9b79a); }
  .lk-tile em { position: absolute; right: 8px; top: 8px; padding: 3px 8px; border-radius: 6px; font-style: normal; font-size: 10px; letter-spacing: .12em; background: #fff; color: #16181c; display: none; }
  .lk-tile.on em { display: block; }
  `;
  // A small picture of a match in the theme's colours (only fixed colours from looks.js go in)
  function picture(t) {
    const [grass, snow, , bank, river] = t.map, [self, team, enemy] = t.who, a = t.opacity / 100, r = Math.min(5, t.radius / 2);
    const player = (x, y, c, hp) => `<circle cx="${x}" cy="${y}" r="8" fill="#bf8f54" stroke="#525252" stroke-width="2.4"/>` +
      `<rect x="${x - 11}" y="${y - 17}" width="22" height="3.6" rx="1.8" fill="${c}" stroke="#3d3f42" stroke-width=".9"/>` +
      `<rect x="${x - 13}" y="${y + 12}" width="26" height="6" rx="3" fill="#3d3f42"/><rect x="${x - 11.5}" y="${y + 13.4}" width="${23 * hp}" height="3.2" rx="1.6" fill="${c}"/>`;
    return `<svg viewBox="0 0 200 112" aria-hidden="true"><rect width="200" height="112" fill="${grass}"/><rect width="200" height="16" fill="${snow}"/>` +
      `<rect y="76" width="200" height="30" fill="${bank}"/><rect y="81" width="200" height="20" fill="${river}"/>` +
      player(62, 46, self, 0.85) + player(98, 54, team, 1) + player(134, 42, enemy, 0.45) +
      `<g fill="${t.panel}" fill-opacity="${a}"><rect x="156" y="6" width="38" height="40" rx="${r}"/><rect x="6" y="80" width="28" height="26" rx="${r}"/>` +
      [0, 1, 2, 3, 4].map((i) => `<rect x="${59 + i * 17}" y="93" width="14" height="14" rx="${r}"/>`).join('') + `<rect x="59" y="85" width="82" height="4" rx="2"/></g>` +
      `<rect x="59" y="85" width="48" height="4" rx="2" fill="${t.accent}"/><rect x="161" y="11" width="20" height="3.4" rx="1.7" fill="${t.accent}"/>` +
      `<g fill="${t.text}"><rect x="161" y="19" width="27" height="2.6" rx="1.3"/><rect x="161" y="26" width="23" height="2.6" rx="1.3"/><rect x="161" y="33" width="25" height="2.6" rx="1.3"/></g></svg>`;
  }

  function buildThemes({ looks, look, pick }) {
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const node = el('div', 'lk'), top = el('div', 'lk-top'), words = el('div'), head = el('b'), sub = el('span'), back = el('button', 'lk-back', 'My Old Look');
    back.type = 'button';
    back.onclick = () => pick('');
    words.append(head, sub); top.append(words, back);
    const grid = el('div', 'lk-grid');
    const tiles = looks.THEMES.map((t) => {
      const b = el('button', 'lk-tile'), name = el('b', '', t.name);
      b.type = 'button'; b.dataset.look = t.id;
      b.innerHTML = picture(t);
      b.append(name, el('i', '', t.desc), el('em', '', 'ON'));
      b.onclick = () => pick(t.id);
      grid.append(b);
      return b;
    });
    node.append(top, grid);
    function paint() {
      const id = look() || '', t = looks.themeOf(id);
      head.textContent = id ? (t ? t.name : 'A theme') + ' is on' : 'Your own look';
      sub.textContent = id ? 'My Old Look puts back the colours you had before. Colours you changed since then go too.'
        : 'Click a theme to change the panels, ground, names, health bars, chat, damage numbers and aim line together. Your own colours are saved first.';
      back.disabled = !id;
      for (const b of tiles) { const on = b.dataset.look === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    }
    paint();
    return { node, css: CSS, paint };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = buildThemes; else root.buildThemes = buildThemes;
})(typeof window !== 'undefined' ? window : globalThis);
