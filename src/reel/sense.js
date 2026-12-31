'use strict';
// Highlight reel: a small language model that knows which sentences mean the same (all-MiniLM-L6-v2, Apache 2.0,
// made smaller by scripts/sense-model.js). It runs right here, without an engine: the few sums it needs are below.
//   open(Buffer) -> { embed(text) -> Float32Array(384), length 1 }
// The file: 'MMSENSE1', length of the head (4 bytes), head as JSON { cfg, vocab, tensors: { name: [rows, cols, offset, 'q' | 'f'] } },
// then the numbers; 'q': one scale per row (32 bit), then one byte for each number
function open(buf) {
  if (buf.toString('latin1', 0, 8) !== 'MMSENSE1') throw new Error('not a model'); const n = buf.readUInt32LE(8), head = JSON.parse(buf.toString('utf8', 12, 12 + n)), base = 12 + n, { cfg } = head, T = {}, D = cfg.size, H = cfg.heads, S = D / H, F = cfg.inner;
  const words = new Map(head.vocab.map((w, i) => [w, i])), UNK = words.get('[UNK]'), CLS = words.get('[CLS]'), SEP = words.get('[SEP]'), bytes = (o, l) => buf.buffer.slice(buf.byteOffset + base + o, buf.byteOffset + base + o + l);
  for (const [k, [r, c, o, kind]] of Object.entries(head.tensors)) T[k] = kind === 'q' ? { c, s: new Float32Array(bytes(o, r * 4)), q: new Int8Array(bytes(o + r * 4, r * c)) } : new Float32Array(bytes(o, r * c * 4));
  // a row for every word: only the rows that are needed are unpacked
  const row = (t, i, out, at) => { for (let j = 0, k = i * t.c; j < t.c; j++) out[at + j] += t.q[k + j] * t.s[i]; };
  // x (n x a) by a matrix (b x a) plus its offset -> n x b
  const mul = (x, len, name) => { const w = T[name + '.weight'], o = T[name + '.bias'], a = w.c, b = o.length, y = new Float32Array(len * b); for (let i = 0; i < len; i++) for (let r = 0; r < b; r++) { let s = 0; const p = i * a, k = r * a; for (let j = 0; j < a; j++) s += x[p + j] * w.q[k + j]; y[i * b + r] = s * w.s[r] + o[r]; } return y; };
  const norm = (x, len, name) => { const w = T[name + '.weight'], o = T[name + '.bias']; for (let i = 0; i < len; i++) { const p = i * D; let m = 0, v = 0; for (let j = 0; j < D; j++) m += x[p + j]; m /= D; for (let j = 0; j < D; j++) v += (x[p + j] - m) ** 2; v = 1 / Math.sqrt(v / D + 1e-12); for (let j = 0; j < D; j++) x[p + j] = (x[p + j] - m) * v * w[j] + o[j]; } return x; };
  const erf = (x) => { const s = x < 0 ? -1 : 1, z = Math.abs(x), t = 1 / (1 + 0.3275911 * z); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z)); };
  function tokens(text) {
    const out = [CLS]; for (const w of String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || []) { let i = 0; const l = []; while (i < w.length) { let j = w.length, id; for (; j > i; j--) if ((id = words.get((i ? '##' : '') + w.slice(i, j))) != null) break; if (j <= i) { l.length = 0; l.push(UNK); break; } l.push(id); i = j; } out.push(...l); }
    return [...out.slice(0, 63), SEP];
  }
  function embed(text) {
    const id = tokens(text), n = id.length; let x = new Float32Array(n * D); const E = 'embeddings.'; for (let i = 0; i < n; i++) { row(T[E + 'word_embeddings.weight'], id[i], x, i * D); row(T[E + 'position_embeddings.weight'], i, x, i * D); row(T[E + 'token_type_embeddings.weight'], 0, x, i * D); } norm(x, n, E + 'LayerNorm');
    for (let l = 0; l < cfg.layers; l++) {
      const L = `encoder.layer.${l}.`, q = mul(x, n, L + 'attention.self.query'), k = mul(x, n, L + 'attention.self.key'), v = mul(x, n, L + 'attention.self.value'), c = new Float32Array(n * D), a = new Float64Array(n);
      for (let h = 0; h < H; h++) for (let i = 0; i < n; i++) { let top = -Infinity, sum = 0; for (let j = 0; j < n; j++) { let s = 0; for (let z = h * S; z < (h + 1) * S; z++) s += q[i * D + z] * k[j * D + z]; a[j] = s / Math.sqrt(S); if (a[j] > top) top = a[j]; } for (let j = 0; j < n; j++) sum += a[j] = Math.exp(a[j] - top); for (let j = 0; j < n; j++) { const f = a[j] / sum; for (let z = h * S; z < (h + 1) * S; z++) c[i * D + z] += f * v[j * D + z]; } }
      const d = mul(c, n, L + 'attention.output.dense'); for (let i = 0; i < d.length; i++) d[i] += x[i]; norm(d, n, L + 'attention.output.LayerNorm'); const m = mul(d, n, L + 'intermediate.dense'); for (let i = 0; i < n * F; i++) m[i] *= 0.5 * (1 + erf(m[i] * Math.SQRT1_2)); x = mul(m, n, L + 'output.dense'); for (let i = 0; i < x.length; i++) x[i] += d[i]; norm(x, n, L + 'output.LayerNorm');
    }
    const y = new Float32Array(D); for (let i = 0; i < n; i++) for (let j = 0; j < D; j++) y[j] += x[i * D + j]; let s = 0; for (const z of y) s += z * z; s = 1 / Math.sqrt(s); return y.map((z) => z * s);
  }
  return { embed, tokens, has: (w) => words.has(w) };
}
const near = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
module.exports = { open, near };
