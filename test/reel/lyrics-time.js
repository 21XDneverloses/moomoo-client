// How exact are the lyrics' times? Needs the real speech model, so not part of npm test:
//   node test/reel/lyrics-time.js <model.bin> <speech.wav: 16 kHz, one channel, 16 bit>   (also with ELECTRON_RUN_AS_NODE)
// Prints each word with its time, and the times where sound starts after a pause: the first word after a pause must match one.
'use strict';
const fs = require('fs'), { hear } = require('../../src/reel/hear.js');
const b = fs.readFileSync(process.argv[3]), at = b.indexOf('data') + 8, n = (b.length - at) >> 1, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(at + i * 2) / 32768;
const e = []; for (let i = 0; i + 160 <= n; i += 160) { let s = 0; for (let k = 0; k < 160; k++) s += x[i + k] ** 2; e.push(Math.sqrt(s / 160)); }
const thr = Math.max(...e) * 0.06, on = []; let quiet = 99; e.forEach((v, i) => { if (v > thr) { if (quiet >= 15) on.push(i * 10); quiet = 0; } else quiet++; });
hear({ model: process.argv[2], samples: x }, () => {}).then((r) => { console.log('by ' + r.by + ' ' + r.why); console.log(r.words.map((w) => w[0] + ' ' + w[1]).join('\n')); console.log('sound starts at ' + on.join(', ')); for (const t of on) { const w = r.words.reduce((a, q) => (Math.abs(q[0] - t) < Math.abs(a[0] - t) ? q : a)); console.log(`${t}: "${w[1]}" ${w[0] - t} ms`); } process.exit(0); }, (err) => { console.error(err.message); process.exit(1); });
