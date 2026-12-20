// Downloads the Existenz pack art (imgur, from the redirect rule list Francis pasted)
// into src/packs/Existenz pack/<key>, and the game's own file for each key into
// $REF (default /tmp/existenz-ref) for comparison. Run on a machine that can reach
// i.imgur.com and moomoo.io:  node scripts/existenz/fetch.js
const fs = require('fs'), path = require('path');
const map = require('./map.json');
const OUT = path.join(__dirname, '..', '..', 'src', 'packs', 'Existenz pack');
const REF = process.env.REF || '/tmp/existenz-ref';
const UA = { 'User-Agent': 'Mozilla/5.0' };
async function get(u) { const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); }
(async () => {
  let ok = 0, bad = [];
  for (const [k, u] of Object.entries(map)) {
    try { const b = await get(u); fs.mkdirSync(path.dirname(path.join(OUT, k)), { recursive: true }); fs.writeFileSync(path.join(OUT, k), b); ok++; }
    catch (e) { bad.push('art ' + k + ': ' + e.message); }
    try { const b = await get('https://moomoo.io/img/' + k); fs.mkdirSync(path.dirname(path.join(REF, k)), { recursive: true }); fs.writeFileSync(path.join(REF, k), b); }
    catch (e) { bad.push('game ' + k + ': ' + e.message); }
  }
  console.log('art downloaded', ok, 'of', Object.keys(map).length); if (bad.length) console.log(bad.join('\n'));
})();
