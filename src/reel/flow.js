'use strict';
// Highlight reel, the saved video's slow motion: makes the pictures that lie between two
// pictures of a clip. For each small part of the new picture it looks for the movement that
// makes the picture before and the one after fit best, from coarse to fine, and takes both
// along it. Where that doesn't fit (something came, went or turned), the two melt into each other.
(function (root) {
  const VERT = '#version 300 es\nout vec2 v;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;v=p*.5+.5;gl_Position=vec4(p,0,1);}';
  const HEAD = '#version 300 es\nprecision highp float;in vec2 v;out vec4 o;\n';
  // Both pictures in one, half the size: brightness and colour of the first in rg, of the second in ba
  const PAIR = HEAD + 'uniform sampler2D A,B;vec2 g(vec3 c){return vec2(dot(c,vec3(.3,.59,.11)),.5+.5*(c.r-c.b));}void main(){o=vec4(g(textureLod(A,v,.5).rgb),g(textureLod(B,v,.5).rgb));}';
  // P: the pair  F: the movement found so far (rg, in parts of the picture)  px: the size of a step, wide: how far apart it compares  lod: which size of P  near: how far around it looks
  const FIND = HEAD + `uniform sampler2D P,F;uniform vec2 px,wide,cell;uniform float lod,u,first,dear;uniform int near;
float fit(vec2 m){float s=0.;for(int i=0;i<25;i++){vec2 q=v+vec2(i%5-2,i/5-2)*wide;vec2 d=abs(textureLod(P,q-u*m,lod).rg-textureLod(P,q+(1.-u)*m,lod).ba);s+=min(d.x+d.y*.7,.35);}return s/25.;}
void main(){
  vec2 base=vec2(0),best=vec2(0);float top=fit(vec2(0));
  if(first<.5)for(int i=0;i<18;i++){int k=i%9;vec2 m=textureLod(F,v+vec2(k%3-1,k/3-1)*cell*(i<9?1.:3.),0.).rg;float e=fit(m)+(i==4?-.0015:.0005);if(e<top){top=e;best=m;}}
  base=best; for(int i=0;i<49;i++){ivec2 g=ivec2(i%7-3,i/7-3);if(abs(g.x)>near||abs(g.y)>near)continue;vec2 m=base+vec2(g)*px;float e=fit(m)+dear*length(vec2(g))+.0005;if(e<top){top=e;best=m;}}
  o=vec4(best,top,1);
}`;
  // The movement most of its neighbours agree on, so that names and bars stay in one piece
  const CALM = HEAD + `uniform sampler2D F;uniform vec2 cell;void main(){vec2 l[15];for(int i=0;i<15;i++)l[i]=textureLod(F,v+vec2(i%5-2,i/5-1)*cell,0.).rg;vec2 best=l[7];float top=1e9;for(int i=0;i<15;i++){float s=i==7?-1e-4:0.;for(int k=0;k<15;k++)s+=length(l[i]-l[k]);if(s<top){top=s;best=l[i];}}o=vec4(best,0,1);}`;
  // Where both pictures, moved along, don't show the same: 1 = it doesn't fit. Told for whole areas, so nothing is torn in the middle
  const MISS = HEAD + `uniform sampler2D A,B,F;uniform vec2 cell;uniform float u;void main(){vec2 m=textureLod(F,v,0.).rg;float s=0.;for(int i=0;i<16;i++){vec2 q=(vec2(i&3,i>>2)-1.5)*.3*cell;vec3 d=abs(textureLod(A,v+q-u*m,.5).rgb-textureLod(B,v+q+(1.-u)*m,.5).rgb);s+=max(d.r,max(d.g,d.b));}o=vec4(s/16.);}`;
  const WIDE = HEAD + 'uniform sampler2D F;uniform vec2 cell;void main(){float s=0.;for(int i=0;i<25;i++){vec2 d=vec2(i%5-2,i/5-2);s=max(s,textureLod(F,v+d*cell,0.).r*(1.-.12*length(d)));}o=vec4(s);}';
  const SHOW = HEAD + `uniform sampler2D A,B,F,M;uniform float u;void main(){
  vec2 m=textureLod(F,v,0.).rg;vec3 a=textureLod(A,v-u*m,0.).rgb,b=textureLod(B,v+(1.-u)*m,0.).rgb;
  o=vec4(mix(mix(a,b,u),mix(textureLod(A,v,0.).rgb,textureLod(B,v,0.).rgb,u),smoothstep(.06,.13,textureLod(M,v,0.).r)),1);}`;
  class ReelFlow {
    constructor(gl) {
      this.gl = gl; if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float pictures');
      const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; }, vert = sh(gl.VERTEX_SHADER, VERT);
      const prog = (src) => { const p = gl.createProgram(), f = sh(gl.FRAGMENT_SHADER, src); gl.attachShader(p, vert); gl.attachShader(p, f); gl.linkProgram(p); return { p, f }; };
      this.pair = prog(PAIR); this.find = prog(FIND); this.show = prog(SHOW); this.calm = prog(CALM); this.miss = prog(MISS); this.wide = prog(WIDE); this.size = '';
    }
    check() { const gl = this.gl; for (const x of [this.pair, this.find, this.calm, this.miss, this.wide, this.show]) if (!x.u) { if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw new Error('WebGL: ' + (gl.getShaderInfoLog(x.f) || gl.getProgramInfoLog(x.p))); x.u = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(x.p, k))) }); } }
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
      if (size !== this.size) { this.drop(); this.size = size; next = true; const q = (n) => [Math.max(4, Math.ceil(w / n)), Math.max(4, Math.ceil(h / n))]; this.P = this.target(...q(2), gl.RGBA8, 0, 5, true); this.F = [32, 16, 8, 8, 8, 8, 8, 8, 8].map((n) => this.target(...q(n), gl.RGBA16F, 0, 1, true)); this.out = this.target(w, h, gl.RGBA8, 0, 1, true); this.all = [this.P, ...this.F, this.out]; }
      if (next) { this.pass(this.pair, this.P, { A, B }); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.P.t); gl.generateMipmap(gl.TEXTURE_2D); }
      // [size of P, how far, step, how far apart it compares (all in points), dearness of moving away, which F it goes to and comes from]; 'calm' after it
      const step = ([lod, near, n, far, dear, to, from]) => { const was = this.F[from]; this.pass(this.find, this.F[to], { P: this.P.t, F: was.t }, (x) => { gl.uniform2f(x.px, n / w, n / h); gl.uniform2f(x.wide, far / w, far / h); gl.uniform2f(x.cell, 1 / was.w, 1 / was.h); gl.uniform1f(x.lod, lod); gl.uniform1f(x.u, u); gl.uniform1f(x.first, to ? 0 : 1); gl.uniform1i(x.near, near); gl.uniform1f(x.dear, dear); }); };
      const calm = (to, from) => this.pass(this.calm, this.F[to], { F: this.F[from].t }, (x) => gl.uniform2f(x.cell, 1 / this.F[from].w, 1 / this.F[from].h));
      step([4, 3, 32, 32, 0.006, 0, 5]); step([3, 2, 16, 16, 0.004, 1, 0]); step([2, 2, 8, 8, 0.002, 2, 1]); step([1, 2, 4, 5, 0.0008, 3, 2]); calm(4, 3); step([0, 2, 2, 4, 0.0005, 3, 4]); step([0, 3, 0.6, 4, 0.0004, 4, 3]); calm(5, 4);
      const cell = (x) => gl.uniform2f(x.cell, 1 / this.F[4].w, 1 / this.F[4].h);
      this.pass(this.miss, this.F[6], { A, B, F: this.F[5].t }, (x) => { cell(x); gl.uniform1f(x.u, u); }); this.pass(this.wide, this.F[7], { F: this.F[6].t }, cell);
      this.pass(this.show, this.out, { A, B, F: this.F[5].t, M: this.F[7].t }, (x) => gl.uniform1f(x.u, u)); return this.out.t;
    }
  }
  root.ReelFlow = ReelFlow;
})(window);
