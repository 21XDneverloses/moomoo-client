'use strict';
// Highlight reel: draws one picture on the graphics card, for the preview and the
// file: one or two clips, zoom, shake, flash and the transitions.
(function (root) {
  const KIND = { cut: 0, whip: 1, zoom: 2, spin: 3, glitch: 4, slices: 5, ink: 6, ripple: 7, blade: 8, flash: 9 };
  const VERT = '#version 300 es\nout vec2 v;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0,1);}';
  const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D A,B; uniform vec2 sA,sB,res,dir,shake; uniform int kind; uniform float p,seed,zoom,turn,split,flash,fade;
float h1(float n){return fract(sin(n*127.1+seed)*43758.5453);}
float h2(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7))+seed)*43758.5453);}
float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 q){return noise(q)*.55+noise(q*2.1+3.)*.3+noise(q*4.3+9.)*.15;}
vec2 fold(vec2 q){return 1.-abs(1.-mod(q,2.));}
// a clip of another shape: a little is cut off; if it would be much, it stands before a blurred copy of itself
vec3 pic(sampler2D t,vec2 s,vec2 uv){
  uv=fold(uv); float r=(s.x/s.y)/(res.x/res.y); bool wide=r>1.; float k=wide?1./r:r; vec2 cover=wide?vec2(k,1.):vec2(1.,k);
  if(k>.8) return texture(t,(uv-.5)*cover+.5).rgb;
  vec2 q=(uv-.5)/(wide?vec2(1.,k):vec2(k,1.))+.5;
  if(q.x>=0.&&q.x<=1.&&q.y>=0.&&q.y<=1.) return texture(t,q).rgb;
  vec3 c=vec3(0); for(int i=0;i<12;i++){float a=float(i)*2.4,d=.012*sqrt(float(i)+.5);c+=texture(t,clamp((uv-.5)*cover*.9+.5+vec2(cos(a),sin(a))*d,0.,1.)).rgb;} return c/12.*.45;
}
vec3 a(vec2 q){return pic(A,sA,q);} vec3 b(vec2 q){return pic(B,sB,q);}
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
void main(){
  vec2 q=(rot(v,turn)-.5)/zoom+.5+shake; vec3 c=scene(q);
  if(split>.0004){vec2 d=(v-.5)*split*2.+vec2(split,0);c.r=scene(q+d).r;c.b=scene(q-d).b;}
  o=vec4(mix(c,vec3(1),clamp(flash,0.,1.))*fade,1);
}`;
  class ReelFx {
    constructor(canvas) {
      const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('no WebGL');
      this.canvas = canvas; const p = this.p = gl.createProgram();
      for (const [type, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const x = gl.createShader(type); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('WebGL: ' + gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('WebGL: ' + gl.getProgramInfoLog(p));
      gl.useProgram(p); this.u = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(p, k))) });
      this.tex = [0, 1].map((i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); return t; });
      gl.uniform1i(this.u.A, 0); gl.uniform1i(this.u.B, 1); this.size = [[16, 9], [16, 9]];
    }
    // the picture of the first (0) or second (1) clip: a <video> or a VideoFrame
    put(i, img) { const gl = this.gl, w = img.videoWidth || img.displayWidth, h = img.videoHeight || img.displayHeight; if (!w || !h) return; gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); this.size[i] = [w, h]; }
    // k: ReelPlan.look()
    draw(k) {
      const { gl, u, canvas: c } = this; gl.viewport(0, 0, c.width, c.height);
      gl.uniform2f(u.sA, ...this.size[0]); gl.uniform2f(u.sB, ...this.size[1]); gl.uniform2f(u.res, c.width, c.height); gl.uniform2f(u.dir, ...k.dir); gl.uniform2f(u.shake, k.x, k.y);
      gl.uniform1i(u.kind, k.b < 0 ? 0 : KIND[k.kind] || 0); for (const n of ['p', 'seed', 'zoom', 'turn', 'split', 'flash', 'fade']) gl.uniform1f(u[n], k[n]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    end() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  }
  root.ReelFx = ReelFx;
})(window);
