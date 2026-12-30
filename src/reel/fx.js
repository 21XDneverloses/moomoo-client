'use strict';
// Highlight reel: draws one picture on the graphics card, for the preview and the
// file: one or two clips, the camera, shake, flash, transitions, colours, and
// what is written (text.js), in front of everything or behind the players.
/* global ReelText */
(function (root) {
  const KIND = { cut: 0, whip: 1, zoom: 2, spin: 3, glitch: 4, slices: 5, ink: 6, ripple: 7, blade: 8, flash: 9 };
  const VERT = '#version 300 es\nout vec2 v;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0,1);}';
  const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D A,B,N,U,V; uniform vec2 sA,sB,res,dir,shake,spotA,spotB; uniform vec4 rA,rB; uniform vec3 ground,blur; uniform int kind,look; uniform float p,seed,turn,split,flash,fade,mixN,dark,dim,glow,bars,inset; uniform bool behind,front;
float h1(float n){return fract(sin(n*127.1+seed)*43758.5453);}
float h2(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7))+seed)*43758.5453);}
float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 q){return noise(q)*.55+noise(q*2.1+3.)*.3+noise(q*4.3+9.)*.15;}
vec2 fold(vec2 q){return 1.-abs(1.-mod(q,2.));}
// r: the part of the clip the camera shows (its middle and size). A clip of another shape: a little is cut off;
// if it would be much, it stands before a blurred copy of itself
vec2 in4(vec4 r,vec2 q){return r.xy+(q-.5)*r.zw;}
vec3 back(sampler2D t,vec2 cover,vec4 r,vec2 uv){vec3 c=vec3(0);for(int i=0;i<12;i++){float a=float(i)*2.4,d=.02*sqrt(float(i)+.5);c+=textureLod(t,in4(r,clamp((uv-.5)*cover*.9+.5+vec2(cos(a),sin(a))*d,0.,1.)),4.).rgb;}return c/12.*.45;}
vec2 at; bool inside;                    // where in the clip the last picked point is
vec3 pic(sampler2D t,vec2 s,vec4 r,vec2 uv){
  uv=fold(uv); float f=(s.x*r.z)/(s.y*r.w)/(res.x/res.y); bool wide=f>1.; float k=wide?1./f:f; vec2 cover=wide?vec2(k,1.):vec2(1.,k); inside=true;
  if(k>.8&&inset<=0.){at=in4(r,(uv-.5)*cover+.5);return textureLod(t,at,0.).rgb;}
  vec2 box=(k>.8?vec2(1):wide?vec2(1.,k):vec2(k,1.))*(1.-inset),q=(uv-.5)/box+.5;
  if(q.x>=0.&&q.x<=1.&&q.y>=0.&&q.y<=1.){at=in4(r,k>.8?(q-.5)*cover+.5:q);return textureLod(t,at,0.).rgb;}
  vec2 e=max(abs(uv-.5)-box*.5,0.)*res/res.y; inside=false; at=vec2(-9); return back(t,cover,r,uv)*(1.-.6*exp(-length(e)*40.));
}
vec3 a(vec2 q){vec3 c=pic(A,sA,rA,q);if(mixN>0.&&inside)c=mix(c,texture(N,at).rgb,mixN);return c;} vec3 b(vec2 q){return pic(B,sB,rB,q);}
vec2 rot(vec2 q,float r){float c=cos(r),s=sin(r),w=res.x/res.y;q=(q-.5)*vec2(w,1.);q=mat2(c,-s,s,c)*q;return q/vec2(w,1.)+.5;}
vec3 scene(vec2 q){
  if(kind==0) return a(q);
  float e=smoothstep(0.,1.,p),speed=sin(3.14159*p); vec3 c=vec3(0); float j=h2(q*res)-.5;
  if(kind==1){ for(int i=0;i<14;i++){vec2 w=q+dir*(e*2.+((float(i)+j)/14.-.5)*.45*speed);c+=e<.5?a(w):b(w-dir*2.);} return c/14.; }
  if(kind==2){ for(int i=0;i<14;i++){float g=1.+((float(i)+j)/14.-.5)*.7*speed;float z=(p<.5?1.+e*3.:.35+.65*(e*2.-1.))*g;vec2 w=(q-.5)/z+.5;c+=p<.5?a(w):b(w);} return c/14.; }
  if(kind==3){ float way=dir.x+dir.y; for(int i=0;i<14;i++){float r=way*((p<.5?e:e-1.)*3.14159+((float(i)+j)/14.-.5)*.7*speed);vec2 w=(rot(q,r)-.5)/(1.+.5*speed)+.5;c+=p<.5?a(w):b(w);} return c/14.; }
  if(kind==4){ float f=floor(p*9.); vec2 g=floor(q*vec2(6.,14.)+h1(f)*4.); float n=h2(g+f),sh=(h2(vec2(g.y,f))-.5)*.3*speed; bool on=n<smoothstep(.1,.9,p); vec2 d=vec2(.02*speed,0),w=q+vec2(sh,0);
    c=on?vec3(b(w+d).r,b(w).g,b(w-d).b):vec3(a(w+d).r,a(w).g,a(w-d).b); return c+(h2(q*res+f)-.5)*.15*speed; }
  if(kind==5){ float n=7.,x=abs(dir.x)>.5?q.x:q.y,i=floor(x*n),k=smoothstep(0.,1.,clamp(p*1.6-.6*i/n,0.,1.)),s=mod(i,2.)<1.?1.:-1.; vec2 m=abs(dir.x)>.5?vec2(0,s):vec2(s,0); for(int l=0;l<6;l++){float t=k+((float(l)+j)/6.-.5)*.12*sin(3.14159*k);vec2 w=q+m*t;bool in0=all(greaterThanEqual(w,vec2(0)))&&all(lessThanEqual(w,vec2(1)));c+=in0?a(w):b(w-m);} return c/6.; }
  if(kind==6){ float n=fbm(q*vec2(res.x/res.y,1.)*4.),k=e*1.3-.15,d=k-n; vec3 x=mix(a(q),b(q),smoothstep(-.02,.02,d)); return x+vec3(1.,.93,.8)*exp(-abs(d)*38.)*.8*speed; }
  if(kind==7){ vec2 d=(q-.5)*vec2(res.x/res.y,1.); float l=length(d)+1e-4; vec2 w=q+d/l*sin(l*34.-p*22.)*.035*speed; return mix(a(w),b(w),smoothstep(-.12,.12,e*1.2-.1-l)); }
  if(kind==8){ vec2 n=normalize(dir+vec2(dir.y,dir.x)*.6); float l=dot((q-.5)*vec2(res.x/res.y,1.),n),k=(e*2.-1.)*1.3; vec2 g=n*.05*speed; return (l<k?b(q-g):a(q+g))+vec3(1)*exp(-abs(l-k)*60.)*.9*speed; }
  return mix(a(q),b(q),smoothstep(.35,.65,p))+speed*speed*.8;
}
// 1 on bare ground: words behind the players show only there. Told by the colour, light or shade counts little.
float bare(vec3 c){float l=dot(c,vec3(.3,.59,.11))+.02,g=dot(ground,vec3(.3,.59,.11))+.02;return 1.-smoothstep(.075,.15,length(c/l-ground/g)*.42+abs(log(l/g))*.3);}
vec3 graded(vec3 c){
  float l=dot(c,vec3(.3,.59,.11));
  if(look==1){c=mix(vec3(l),c,1.22);c=mix(c,c*c*(3.-2.*c),.55);}
  else if(look==2){c=mix(vec3(l),c,.86);c=mix(c,c*c*(3.-2.*c),.6);c+=mix(vec3(-.015,.02,.045),vec3(.05,.02,-.035),smoothstep(.15,.75,l))*1.1;}
  else if(look==3){c=mix(c,c*c*(3.-2.*c),.3)*vec3(1.09,1.01,.87);}
  else if(look==4){c=mix(vec3(l),c,.92);c=mix(c,c*c*(3.-2.*c),.35)*vec3(.88,1.,1.14);}
  else if(look==5){c=mix(vec3(l),c,1.4);c=mix(c,c*c*(3.-2.*c),.75);c+=mix(vec3(.06,0.,.11),vec3(-.02,.04,.06),smoothstep(.1,.7,l));}
  else if(look==6){l=mix(l,l*l*(3.-2.*l),.7);c=vec3(l);}
  return clamp(c,0.,1.);
}
void main(){
  vec2 q=rot(v,turn)+shake; vec3 c; vec2 m=(blur.xy/max(rA.zw,.05)+(v-.5)*blur.z)*1.4;
  if(length(m)>.0012&&kind==0){c=vec3(0);float j=h2(v*res)-.5;for(int i=0;i<8;i++)c+=scene(q+m*((float(i)+j)/8.-.5));c/=8.;} else c=scene(q);
  if(split>.0004){vec2 d=(v-.5)*split*2.+vec2(split,0);c.r=scene(q+d).r;c.b=scene(q-d).b;}
  if(behind||dark>0.){bool two=kind!=0&&p>.5;vec3 g=two?b(q):a(q);vec2 w=at;bool on=inside;
    if(behind){vec4 t=texture(V,v);if(t.a>0.)c=mix(c,t.rgb/max(t.a,.001),t.a*(on?bare(g):0.));}
    if(dark>0.){vec2 z=vec2(sA.x/sA.y,1.);float d=min(length((w-spotA)*z),length((w-spotB)*z));c*=1.-dark*(on?smoothstep(.1,.36,d):1.);}}
  if(glow>0.){bool two=kind!=0&&p>.5;if(two)b(q);else a(q);if(inside){vec2 w=at,z=(two?rB:rA).zw*vec2(1.,res.x/res.y);vec3 s=vec3(0);for(int i=0;i<12;i++){float r=float(i)*2.4;vec2 d=w+vec2(cos(r),sin(r))*z*.035*sqrt((float(i)+.5)/12.);vec3 x=two?textureLod(B,d,4.).rgb:textureLod(A,d,4.).rgb;s+=x*smoothstep(.62,.95,max(x.r,max(x.g,x.b)));}c+=s/12.*glow*(1.-c*.6);}}
  c=graded(c);
  if(look>0){vec2 e=v-.5;c*=1.-(look==2||look==5?.5:.28)*smoothstep(.25,.85,length(e*vec2(1.,.9)));}
  c=mix(c,vec3(1),clamp(flash,0.,1.))*(1.-dim);
  if(bars>0.&&abs(v.y-.5)>.5-bars)c=vec3(0);
  if(front){vec4 t=texture(U,v);c=c*(1.-t.a)+t.rgb;}
  o=vec4(c*fade,1);
}`;
  const LOOK = { none: 0, punchy: 1, film: 2, warm: 3, cold: 4, neon: 5, grey: 6 };
  class ReelFx {
    constructor(canvas) {
      const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('no WebGL');
      this.canvas = canvas; const p = this.p = gl.createProgram();
      for (const [type, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const x = gl.createShader(type); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('WebGL: ' + gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('WebGL: ' + gl.getProgramInfoLog(p));
      gl.useProgram(p); this.u = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(p, k))) });
      this.tex = [0, 1, 2, 3, 4].map((i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, i < 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); return t; });
      ['A', 'B', 'N', 'U', 'V'].forEach((n, i) => gl.uniform1i(this.u[n], i)); this.size = [[16, 9], [16, 9], [16, 9]]; this.ground = [null, null]; this.seen = [0, 0]; this.keys = ['', '']; this.pens = [null, null];
      this.small = new OffscreenCanvas(48, 27).getContext('2d', { willReadFrequently: true });
    }
    // the picture of the first (0) or second (1) clip, or the first one's next picture (2): a <video> or a VideoFrame. n: its number, to look at the ground now and then
    put(i, img, wantGround) { const gl = this.gl, w = img.videoWidth || img.displayWidth, h = img.videoHeight || img.displayHeight; if (!w || !h) return; gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); if (i < 2) gl.generateMipmap(gl.TEXTURE_2D); this.size[i] = [w, h]; if (i < 2 && wantGround && this.seen[i]++ % 12 === 0) this.look(i, img); }
    // The ground's colour is the one that is there most.
    look(i, img) {
      const g = this.small; g.drawImage(img, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data, n = new Map(); let top = null;
      for (let k = 0; k < d.length; k += 4) { const key = (d[k] >> 4) << 8 | (d[k + 1] >> 4) << 4 | d[k + 2] >> 4; let c = n.get(key); if (!c) n.set(key, c = [0, 0, 0, 0]); c[0]++; c[1] += d[k]; c[2] += d[k + 1]; c[3] += d[k + 2]; if (!top || c[0] > top[0]) top = c; }
      this.ground[i] = [top[1] / top[0] / 255, top[2] / top[0] / 255, top[3] / top[0] / 255];
    }
    forget(i) { this.seen[i] = 0; this.ground[i] = null; }
    // what is written: list = ReelPlan.look().words. -> is there any
    write(slot, list, behind) {
      if (!list.length) return false; const { gl, canvas: c } = this, k = Math.min(1, 1920 / Math.max(c.width, c.height)), W = Math.round(c.width * k), H = Math.round(c.height * k), key = W + 'x' + H + ReelText.keyOf(list); if (key === this.keys[slot]) return true; this.keys[slot] = key;
      let g = this.pens[slot]; if (!g || g.canvas.width !== W || g.canvas.height !== H) g = this.pens[slot] = new OffscreenCanvas(W, H).getContext('2d'); ReelText.draw(g, W, H, list, behind);
      gl.activeTexture(gl.TEXTURE3 + slot); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); return true;
    }
    // The part of a clip the camera shows, never past its edge. Upright and square pictures show the middle part of the clip.
    rect(cam, size) { const c = this.canvas, shape = c.width / c.height, clip = size[0] / size[1], part = shape < clip * 0.8 ? Math.min(1, Math.max(shape / clip, 0.56)) : 1, h = 1 / Math.max(1, cam.z), w = part * h, foe = part < 1 && cam.foe ? 0.5 + (cam.foe[0] - 0.5) * 0.6 : cam.x, x = part < 1 ? Math.max(cam.x < 0.5 ? cam.x : 0.5, Math.min(Math.max(cam.x, 0.5), foe)) : cam.x, fit = (v, s) => Math.max(s / 2, Math.min(1 - s / 2, v)); return [fit(x, w), fit(cam.y, h), w, h]; }
    // k: ReelPlan.look()  reel: its look and layers  mix: how much of the next picture (slot 2) is in the first
    draw(k, reel, mix = 0) {
      const { gl, u, canvas: c } = this, fx = reel.fx, words = k.words || [], back = words.filter((w) => ReelText.BEHIND(w, fx)), front = words.filter((w) => !ReelText.BEHIND(w, fx)), two = k.b >= 0 && k.p > 0.5; gl.viewport(0, 0, c.width, c.height);
      const known = this.ground[two ? 1 : 0] || this.ground[0]; gl.uniform1i(u.behind, back.length && known && this.write(1, back, true) ? 1 : 0); gl.uniform1i(u.front, this.write(0, front, false) ? 1 : 0); gl.uniform3f(u.ground, ...(known || [0, 0, 0]));
      gl.uniform2f(u.sA, ...this.size[0]); gl.uniform2f(u.sB, ...this.size[1]); gl.uniform4f(u.rA, ...this.rect(k.camA, this.size[0])); gl.uniform4f(u.rB, ...this.rect(k.camB, this.size[1])); gl.uniform2f(u.res, c.width, c.height); gl.uniform2f(u.dir, ...k.dir); gl.uniform2f(u.shake, k.x, k.y); gl.uniform3f(u.blur, ...k.blur);
      gl.uniform2f(u.spotA, 0.5, 0.5); gl.uniform2f(u.spotB, ...((two ? k.camB : k.camA).foe || [0.5, 0.5])); gl.uniform1i(u.look, LOOK[reel.look] || 0); gl.uniform1f(u.glow, fx.glow ? 0.75 : 0); gl.uniform1f(u.mixN, mix); gl.uniform1f(u.inset, fx.frame ? 0.14 : 0); gl.uniform1f(u.bars, fx.bars && c.width > c.height * 1.2 ? Math.max(0, (1 - c.width / c.height / 2.39) / 2) : 0);
      gl.uniform1i(u.kind, k.b < 0 ? 0 : KIND[k.kind] || 0); for (const n of ['p', 'seed', 'turn', 'split', 'flash', 'fade', 'dark', 'dim']) gl.uniform1f(u[n], k[n]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    end() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  }
  root.ReelFx = ReelFx;
})(window);
