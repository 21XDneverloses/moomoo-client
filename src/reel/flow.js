'use strict';
// Highlight reel, the saved video's slow motion: makes the pictures that lie between two
// pictures of a clip. For each small part of the new picture it looks for the movement that
// makes the picture before and the one after fit best, from coarse to fine, and takes both
// along it. Where nothing fits (something came or went), the nearer picture is shown as it is.
(function (root) {
  const VERT = '#version 300 es\nout vec2 v;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;v=p*.5+.5;gl_Position=vec4(p,0,1);}';
  const HEAD = '#version 300 es\nprecision highp float;in vec2 v;out vec4 o;\n';
  // Both pictures in one, a quarter of the size: brightness and colour of the first in rg, of the second in ba
  const PAIR = HEAD + 'uniform sampler2D A,B;vec2 g(vec3 c){return vec2(dot(c,vec3(.3,.59,.11)),.5+.5*(c.r-c.b));}void main(){o=vec4(g(textureLod(A,v,1.5).rgb),g(textureLod(B,v,1.5).rgb));}';
  // P: the pair  F: the movement found so far (rg, in parts of the picture)  px: the size of a step, wide: how far apart it compares  lod: which size of P  near: how far around it looks
  const FIND = HEAD + `uniform sampler2D P,F;uniform vec2 px,wide,cell;uniform float lod,u,first,dear;uniform int near;
const vec2 K[13]=vec2[13](vec2(0),vec2(1,0),vec2(-1,0),vec2(0,1),vec2(0,-1),vec2(2,2),vec2(-2,2),vec2(2,-2),vec2(-2,-2),vec2(3,0),vec2(-3,0),vec2(0,3),vec2(0,-3));
float fit(vec2 m){float s=0.;for(int i=0;i<13;i++){vec2 q=v+K[i]*wide;vec2 d=abs(textureLod(P,q-u*m,lod).rg-textureLod(P,q+(1.-u)*m,lod).ba);s+=min(d.x+d.y*.7,.35);}return s/13.;}
void main(){
  vec2 base=vec2(0),best=vec2(0);float top=fit(vec2(0));
  if(first<.5)for(int i=0;i<9;i++){vec2 m=textureLod(F,v+vec2(i%3-1,i/3-1)*cell,0.).rg;float e=fit(m)+(i==4?-.0015:.0005);if(e<top){top=e;best=m;}}
  base=best; for(int i=0;i<49;i++){ivec2 g=ivec2(i%7-3,i/7-3);if(abs(g.x)>near||abs(g.y)>near)continue;vec2 m=base+vec2(g)*px;float e=fit(m)+dear*length(vec2(g))+.0005;if(e<top){top=e;best=m;}}
  o=vec4(best,top,1);
}`;
  // The movement most of its neighbours agree on, so that names and bars stay in one piece
  const CALM = HEAD + `uniform sampler2D F;uniform vec2 cell;void main(){vec2 l[15];for(int i=0;i<15;i++)l[i]=textureLod(F,v+vec2(i%5-2,i/5-1)*cell,0.).rg;vec2 best=l[7];float top=1e9;for(int i=0;i<15;i++){float s=i==7?-1e-4:0.;for(int k=0;k<15;k++)s+=length(l[i]-l[k]);if(s<top){top=s;best=l[i];}}o=vec4(best,0,1);}`;
  const SHOW = HEAD + `uniform sampler2D A,B,F;uniform float u;void main(){
  vec3 f=textureLod(F,v,0.).rgb;vec2 m=f.rg;vec3 a=textureLod(A,v-u*m,0.).rgb,b=textureLod(B,v+(1.-u)*m,0.).rgb,n=u<.5?textureLod(A,v,0.).rgb:textureLod(B,v,0.).rgb;
  vec3 la=textureLod(A,v-u*m,2.).rgb,lb=textureLod(B,v+(1.-u)*m,2.).rgb;float bad=smoothstep(.10,.24,length(la-lb));
  o=vec4(mix(mix(a,b,u),n,bad),1);}`;
  class ReelFlow {
    constructor(gl) {
      this.gl = gl; if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float pictures');
      const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; }, vert = sh(gl.VERTEX_SHADER, VERT);
      const prog = (src) => { const p = gl.createProgram(), f = sh(gl.FRAGMENT_SHADER, src); gl.attachShader(p, vert); gl.attachShader(p, f); gl.linkProgram(p); return { p, f }; };
      this.pair = prog(PAIR); this.find = prog(FIND); this.show = prog(SHOW); this.calm = prog(CALM); this.size = '';
    }
    check() { const gl = this.gl; for (const x of [this.pair, this.find, this.calm, this.show]) if (!x.u) { if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw new Error('WebGL: ' + (gl.getShaderInfoLog(x.f) || gl.getProgramInfoLog(x.p))); x.u = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(x.p, k))) }); } }
    target(w, h, inner, type, mips, soft) {
      const gl = this.gl, t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips, inner, w, h);
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : soft ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, soft ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h };
    }
    drop() { const gl = this.gl; for (const x of this.all || []) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } this.all = null; }
    pass(prog, to, texs, set) { const gl = this.gl; gl.useProgram(prog.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); Object.keys(texs).forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texs[n]); gl.uniform1i(prog.u[n], i); }); if (set) set(prog.u); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    // A, B: the pictures before and after (textures with smaller sizes, w x h; next: they are new)  u: how far between them (0..1)  -> the texture with the new picture
    between(A, B, w, h, u, next) {
      const gl = this.gl; this.check(); const size = w + 'x' + h;
      if (size !== this.size) { this.drop(); this.size = size; next = true; const q = (n) => [Math.max(4, Math.ceil(w / n)), Math.max(4, Math.ceil(h / n))]; this.P = this.target(...q(4), gl.RGBA8, 0, 4, true); this.F = [32, 16, 8, 8, 8, 8].map((n) => this.target(...q(n), gl.RGBA16F, 0, 1, true)); this.out = this.target(w, h, gl.RGBA8, 0, 1, true); this.all = [this.P, ...this.F, this.out]; }
      if (next) { this.pass(this.pair, this.P, { A, B }); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.P.t); gl.generateMipmap(gl.TEXTURE_2D); }
      [[3, 3, 32, 32], [2, 2, 16, 16], [1, 2, 8, 8], [0, 2, 4, 6], [0, 3, 1, 6]].forEach(([lod, near, n, far], i) => { const was = this.F[Math.max(0, i - 1)]; this.pass(this.find, this.F[i], { P: this.P.t, F: i ? was.t : this.F[4].t }, (x) => { gl.uniform2f(x.px, n / w, n / h); gl.uniform2f(x.wide, far / w, far / h); gl.uniform2f(x.cell, 1 / was.w, 1 / was.h); gl.uniform1f(x.lod, lod); gl.uniform1f(x.u, u); gl.uniform1f(x.first, i ? 0 : 1); gl.uniform1i(x.near, near); gl.uniform1f(x.dear, [0.006, 0.004, 0.002, 0.0008, 0.0006][i]); }); });
      this.pass(this.calm, this.F[5], { F: this.F[4].t }, (x) => gl.uniform2f(x.cell, 1 / this.F[4].w, 1 / this.F[4].h));
      this.pass(this.show, this.out, { A, B, F: this.F[5].t }, (x) => gl.uniform1f(x.u, u)); return this.out.t;
    }
  }
  root.ReelFlow = ReelFlow;
})(window);
