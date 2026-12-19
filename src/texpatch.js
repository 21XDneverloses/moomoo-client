'use strict';
// Texture Packs: the game-script edits (bundle-patch.js 'tex').
//
// The game asks one function for every image it draws:
//   function Ee(e){return pack?pack.src(e):"./img/"+e}
// (moomoo's own dev texture pack manager plugs in there). Each edit below
// asks the client's page script (texpage.js) first and does exactly what the
// game did when it answers nothing:
//   url    Ee(path)                 -> window.__mmcTexUrl(path): a blob: URL of your image
//   res    trees / bushes / rocks / gold sprite (drawn by the game, cached per
//          type, size and biome)     -> window.__mmcTexRes(type, biome, size): a canvas
//   item   buildings / food sprite (world, or the hotbar icon)
//                                    -> window.__mmcTexItem(name, asIcon, size): a canvas
//   reset  the game's own "textures changed" function (clears its image
//          caches, reloads the crown icons, redraws the shop) is handed to
//          window.__mmcTexReset, plus window.__mmcTexFns() for the originals
//   bar    the hotbar icons are drawn once when the page loads; that loop is
//          made callable again as window.__mmcTexBar
//   skull  the leaderboard's skull (a fixed "./img/icons/skull.png") goes through Ee too
// Only the game's own code is edited; no browser function is wrapped.
// Each edit is found exactly once or left out (applied.texParts says which).

const EE = /function ([\w$]+)\((\w)\)\{return ([\w$]+)\?\3\.src\(\2\):"\.\/img\/"\+\2\}/g;
const RES = /function ([\w$]+)\((\w)\)\{const (\w)=\2\.y>=([\w$]+)\.mapScale-\4\.snowBiomeTop\?2:\2\.y<=\4\.snowBiomeTop\?1:0,(\w)=\2\.type\+"_"\+\2\.scale\+"_"\+\3;let (\w)=([\w$]+)\[\5\];if\(!\6\)\{const \w=[\w$]+\("res:"\+\5\),(\w)=document\.createElement\("canvas"\);\8\.width=\8\.height=([^;]{1,60});/g;
const ITEM = /function ([\w$]+)\((\w),(\w)\)\{let (\w)=([\w$]+)\[\2\.id\];if\(!\4\|\|\3\)\{const \w=[\w$]+\("item:"\+\2\.id\),(\w)=document\.createElement\("canvas"\);\6\.width=\6\.height=([^;]{1,90});/g;
const RESET = /function ([\w$]+)\(\)\{\[[\w$,]+\]\.forEach\(function\((\w)\)\{Object\.keys\(\2\)\.forEach\(function\((\w)\)\{delete \2\[\3\]\}\)\}\),[\w$]+\(\),[\w$]+&&[\w$]+\(\)\}/g;
const BAR = /for\(var (\w)=0;\1<([\w$]+)\.list\.length\+\2\.weapons\.length;\+\+\1\)\(function\((\w)\)\{const (\w)=document\.createElement\("canvas"\);\4\.width=\4\.height=66;/g;
const SKULL = /src:"\.\/img\/icons\/skull\.png"/g;

const once = (text, re) => { const m = [...text.matchAll(re)]; return m.length === 1 ? m[0] : null; };

// End of the "(function(s){ ... })(t)" that starts at `from` (the "(" before
// "function"): brace matching that skips strings and template literals. -1 if unsure.
function callEnd(text, from) {
  let i = text.indexOf('{', from), depth = 0;
  if (i < 0) return -1;
  for (; i < text.length && i < from + 20000; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      for (i++; i < text.length && text[i] !== q; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      const m = /^\}\)\((\w)\)/.exec(text.slice(i, i + 8));
      return m ? i + m[0].length : -1;
    }
  }
  return -1;
}

// -> { edits: [[index, deleteLength, insert]], applied: bool, parts: {url,res,item,reset,bar,skull} }
function texEdits(text) {
  const edits = [], parts = {};
  const ee = once(text, EE);
  if (ee) {
    const [full, , e] = ee;
    const at = ee.index + full.indexOf('{') + 1;
    edits.push([at, 0, 'var __mmcU=window.__mmcTexUrl&&window.__mmcTexUrl(' + e + ');if(__mmcU)return __mmcU;']);
    parts.url = true;
    const sk = [...text.matchAll(SKULL)];
    if (sk.length >= 1 && sk.length <= 3) {
      for (const s of sk) edits.push([s.index, s[0].length, 'src:' + ee[1] + '("icons/skull.png")']);
      parts.skull = true;
    }
  }
  const res = once(text, RES);
  let resFn = null, cfg = null, resCache = null;
  if (res) {
    const [full, fn, e, t, C, , , cache, , size] = res;
    // right before `let o=cache[n];`: the biome (t) is known, nothing is drawn yet
    const at = res.index + full.indexOf(';let ') + 1;
    edits.push([at, 0, 'if(window.__mmcTexRes){const __mmcR=window.__mmcTexRes(' + e + '.type,' + t + ',' + size + ');if(__mmcR)return __mmcR}']);
    parts.res = true;
    resFn = fn; cfg = C; resCache = cache;
  }
  const item = once(text, ITEM);
  let itemFn = null, list = null, itemCache = null;
  if (item) {
    const [full, fn, e, t, , cache, , size] = item;
    const at = item.index + full.indexOf('{') + 1;
    edits.push([at, 0, 'if(window.__mmcTexItem){const __mmcI=window.__mmcTexItem(' + e + '.name,!!' + t + ',' + size + ');if(__mmcI)return __mmcI}']);
    parts.item = true;
    itemFn = fn; itemCache = cache;
    const l = /([\w$]+\.list)\[/.exec(size);
    list = l ? l[1] : null;
  }
  const reset = once(text, RESET);
  if (reset) {
    const fns = [];
    if (resFn) fns.push('res:' + resFn, 'cfg:' + cfg, 'resCache:' + resCache);
    if (itemFn) fns.push('item:' + itemFn, 'itemCache:' + itemCache);
    if (itemFn && list) fns.push('list:' + list);
    // function declarations are hoisted and these are module-level, so a later call sees them
    edits.push([reset.index + reset[0].length, 0, ';window.__mmcTexReset=' + reset[1] + ';window.__mmcTexFns=function(){return{' + fns.join(',') + '}};']);
    parts.reset = true;
  }
  const bar = once(text, BAR);
  if (bar) {
    const open = bar.index + bar[0].indexOf(')(function(') + 1;
    const end = callEnd(text, open);
    if (end > 0) {
      edits.push([bar.index, 0, '(window.__mmcTexBar=function(){']);
      edits.push([end, 0, '})()']);
      parts.bar = true;
    }
  }
  return { edits, applied: !!parts.url, parts };
}

module.exports = { texEdits, callEnd };
