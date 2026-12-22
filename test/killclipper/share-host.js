'use strict';
// Stands in for catbox.moe in launcher-test.js: takes one multipart upload,
// answers with a link, serves the file. Notes what was sent in <dir>/got.json.
const http = require('http'), fs = require('fs'), path = require('path');
const dir = process.argv[2]; let file = null, n = 0;
const s = http.createServer((q, a) => {
  if (q.method === 'GET') { a.writeHead(file ? 200 : 404, { 'content-type': 'video/mp4' }); a.end(file || ''); return; }
  const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => {
    const b = Buffer.concat(parts), mark = '--' + /boundary=(.+)$/.exec(q.headers['content-type'])[1], fields = [];
    for (let at = b.indexOf(mark); at >= 0;) {
      const next = b.indexOf(mark, at + mark.length); if (next < 0) break;
      const he = b.indexOf('\r\n\r\n', at), head = b.toString('latin1', at, he), body = b.subarray(he + 4, next - 2), fn = /filename="([^"]*)"/.exec(head);
      fields.push(/ name="([^"]*)"/.exec(head)[1] + '=' + (fn ? fn[1] : body)); if (fn) file = Buffer.from(body); at = next;
    }
    fs.writeFileSync(path.join(dir, 'got.json'), JSON.stringify({ n: ++n, fields, headers: q.headers })); a.end(`http://127.0.0.1:${s.address().port}/abc123.mp4`);
  });
});
s.listen(0, '127.0.0.1', () => fs.writeFileSync(path.join(dir, 'host.txt'), `http://127.0.0.1:${s.address().port}/user/api.php`));
