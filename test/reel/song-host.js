// Stands in for the song libraries, so tests need no internet:  createHost({ song, broken }) -> { url, close }
'use strict';
const http = require('http'), fs = require('fs');
module.exports = (files) => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), base = `http://127.0.0.1:${s.address().port}`, json = (x) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(x)); };
    if (u.pathname === '/openverse') {
      const w = u.searchParams.get('q'); if (/limit/.test(w)) { r.statusCode = 429; return r.end(); } if (!/phonk/i.test(w)) return json({ results: [] });
      const x = (title, file, license, ms, creator = 'DJ Test') => ({ title, creator, license, license_version: '4.0', duration: ms, url: `${base}/files/${file}`, foreign_landing_url: 'https://example.com/' + file, source: 'jamendo' });
      return json({ results: [x('Night Drive <b>x</b>', 'song', 'by', 40000), x('No Changes', 'song', 'by-nd', 40000), x('Broken One', 'broken', 'by-nc', 40000), x('Slow One', 'slow', 'cc0', 40000, null), x('Gone', 'gone', 'by', 40000), x('Too long', 'song', 'by', 9e6), x('Second Song', 'second', 'by-sa', 40000)] });
    }
    if (u.pathname === '/advancedsearch.php') return /limit/.test(u.search) ? (r.statusCode = 429, r.end()) : json({ response: { docs: /phonk/.test(u.searchParams.get('q')) ? [{ identifier: 'low-end', title: 'Low End', creator: 'Crypt', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }] : [] } });
    if (u.pathname === '/metadata/low-end') return json({ files: [{ name: '01 In the Zone.mp3', title: 'In the Zone', length: '1:52.3', size: '5068819' }, { name: '01 In the Zone.png' }] });
    const f = /^\/files\/(\w+)|^\/download\//.exec(u.pathname), name = f && (f[1] || 'song');
    if (name === 'slow') { r.setHeader('content-type', 'audio/mpeg'); r.setHeader('content-length', '900000'); return r.write(Buffer.alloc(1000)); }      // and then nothing
    const p = name && files[name]; if (!p) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', 'audio/mpeg'); r.setHeader('content-length', fs.statSync(p).size); fs.createReadStream(p).pipe(r);
  });
  s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } }));
});
