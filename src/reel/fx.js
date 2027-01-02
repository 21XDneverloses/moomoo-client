'use strict';
// Highlight reel: draws one picture on the graphics card, for the preview and the
// file: one or two clips, the camera, shake, flash, transitions, colours, and
// what is written (text.js), in front of everything or behind the players.
/* global ReelText */
(function (root) {
  const KIND = { cut: 0, whip: 1, zoom: 2, spin: 3, glitch: 4, slices: 5, ink: 6, ripple: 7, blade: 8, flash: 9, crossfade: 10, dip: 11, slide: 12 };
  // Three small programs instead of one big one: Windows (Direct3D) needs many seconds to prepare a program with loops in loops.
  //   CLIP: a clip as its camera shows it   MIX: a transition between two of those   POST: everything over it
  const VERT = '#version 300 es\nuniform bool up;out vec2 v;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;v=p*.5+.5;if(!up)v.y=1.-v.y;gl_Position=vec4(p,0,1);}';
  const HEAD = '#version 300 es\nprecision highp float;in vec2 v;out vec4 o;\n';
  // Where in the clip a point of the picture is. r: the part of the clip the camera shows (its middle and size). A clip of another
  // shape: a little is cut off; if it would be much, it stands before a blurred copy of itself
  const PLACE = `uniform float inset;uniform vec2 res;
vec2 in4(vec4 r,vec2 q){return r.xy+(q-.5)*r.zw;}
vec3 place(vec2 s,vec4 r,vec2 uv,out vec2 cover,out vec2 box){
  float f=(s.x*abs(r.z))/(s.y*r.w)/(res.x/res.y); bool wide=f>1.; float k=wide?1./f:f; cover=wide?vec2(k,1.):vec2(1.,k); box=(k>.8?vec2(1):wide?vec2(1.,k):vec2(k,1.))*(1.-inset);
  vec2 q=(uv-.5)/box+.5; bool on=q.x>=0.&&q.x<=1.&&q.y>=0.&&q.y<=1.; return vec3(in4(r,k>.8?(q-.5)*cover+.5:q),on?1.:0.);
}
`;
  const CLIP = HEAD + 'uniform sampler2D T,N;uniform vec2 s;uniform vec4 r;uniform float mixN;\n' + PLACE + `void main(){
  vec2 cover,box; vec3 w=place(s,r,v,cover,box),c;
  if(w.z>.5){c=textureLod(T,w.xy,0.).rgb;if(mixN>0.)c=mix(c,textureLod(N,w.xy,0.).rgb,mixN);}
  else{c=vec3(0);for(int i=0;i<12;i++){float a=float(i)*2.4,d=.02*sqrt(float(i)+.5);c+=textureLod(T,in4(r,clamp((v-.5)*cover*.9+.5+vec2(cos(a),sin(a))*d,0.,1.)),4.).rgb;}vec2 e=max(abs(v-.5)-box*.5,0.)*res/res.y;c=c/12.*.45*(1.-.6*exp(-length(e)*40.));}
  o=vec4(c,1);
}`;
  const MIX = (kind) => HEAD + `const int kind=${kind};uniform sampler2D T,N;uniform vec2 res,dir;uniform float p,seed;
float h1(float n){return fract(sin(n*127.1+seed)*43758.5453);}
float h2(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7))+seed)*43758.5453);}
float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 q){return noise(q)*.55+noise(q*2.1+3.)*.3+noise(q*4.3+9.)*.15;}
vec3 a(vec2 q){return textureLod(T,q,0.).rgb;} vec3 b(vec2 q){return textureLod(N,q,0.).rgb;}
vec2 rot(vec2 q,float r){float c=cos(r),s=sin(r),w=res.x/res.y;q=(q-.5)*vec2(w,1.);q=mat2(c,-s,s,c)*q;return q/vec2(w,1.)+.5;}
vec3 scene(vec2 q){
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
  if(kind==10)return mix(a(q),b(q),e);
  if(kind==11)return p<.5?a(q)*(1.-smoothstep(0.,.42,p)):b(q)*smoothstep(.58,1.,p);
  if(kind==12){vec2 w=q+dir*e;return all(greaterThanEqual(w,vec2(0)))&&all(lessThanEqual(w,vec2(1)))?a(w):b(w-dir);}
  return mix(a(q),b(q),smoothstep(.35,.65,p))+speed*speed*.8;
}
void main(){o=vec4(scene(v),1);}`;
  // S: the picture so far, r and s: where it is in its clip
  const POST = HEAD + 'uniform sampler2D S,U,V,M;uniform float show;uniform bool kinds;uniform vec2 shake,spotA,spotB,s;uniform vec4 r;uniform vec3 land[6],blur;uniform vec2 side[6];uniform int lands;uniform vec4 back;uniform vec3 lie;uniform float cut,loose;uniform int look;uniform float seed,turn,split,flash,fade,dark,dim,glow,bars;uniform bool behind,front;\n' + PLACE + `float h2(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7))+seed)*43758.5453);}
vec2 rot(vec2 q,float r){float c=cos(r),s=sin(r),w=res.x/res.y;q=(q-.5)*vec2(w,1.);q=mat2(c,-s,s,c)*q;return q/vec2(w,1.)+.5;}
vec3 a(vec2 q){return textureLod(S,q,0.).rgb;}
// 1 on bare ground: words behind the players show only there. Told by the colour: grid lines are 0.02 away from the grass, the inside of a tree 0.05.
float unlike(vec3 c,vec3 y){float l=dot(c,vec3(.3,.59,.11))+.02,g=dot(y,vec3(.3,.59,.11))+.02;return length(c/l-y/g)*.42+abs(log(l/g))*.3;}
// y: how far down in the clip. Of two nearly equal grounds each counts only where it lies (side): a trap on the one has the colour of the other.
float off(vec3 c,float y){float m=9.;for(int i=0;i<6;i++){if(i>=lands)break;if(y<side[i].x||y>side[i].y)continue;m=min(m,unlike(c,land[i]));}return m;}
float off(vec3 c){float m=9.;for(int i=0;i<6;i++){if(i>=lands)break;m=min(m,unlike(c,land[i]));}return m;}
// The middle of a tree has the very colour of the grass: it is a tree if the darker leaves come next on most sides. Seen from the grass, a tree's black edge comes first.
float bare(vec2 q,vec3 c,float y){float me=off(c,y),n=1.-smoothstep(.028*loose,.038*loose,me);
  // a speck left by the video's compression: nearly the ground's colour, with ground around it
  if(n<1.&&me<.12){float g=0.;for(int i=0;i<12;i++){float a=float(i)*.5236,d=(i%2==0?.0035:.007)/max(r.w,.3);g+=step(off(textureLod(S,q+vec2(cos(a)*res.y/res.x,sin(a))*d,0.).rgb,y),.034*loose);}n=max(n,smoothstep(5.5,8.,g));}
  if(n<=0.||loose>1.)return n;
  int done=0,sum=0,odd=0;for(int i=0;i<112;i++){int k=1<<(i&7);float a=float(i&7)*.7854+.2,d=(float(i>>3)+1.)*.012/max(r.w,.3),e;vec2 w=vec2(cos(a)*res.y/res.x,sin(a));if((done&k)!=0)continue;e=off(textureLod(S,q+w*d,0.).rgb);if(e>.034){done|=k;float e2=off(textureLod(S,q+w*(d+.004/max(r.w,.3)),0.).rgb),e3=off(textureLod(S,q+w*(d+.009/max(r.w,.3)),0.).rgb);if(e<.075&&e2<.075&&e3<.075){if(min(e2,e3)>.034)sum++;else done&=~k;}else odd++;}}
  return n*(1.-smoothstep(3.,6.,float(sum)*8./float(max(8-odd,4))));}
// What is written behind: moved and sized (back: x, y, size; w: it shakes with the ground), leaning back (lie: how much, around which height). Nothing at the edges.
vec4 written(vec2 q){vec2 p=mix(v,q,back.w)-.5;if(lie.x>0.){float d=max(.25,1.+lie.x*(p.y-lie.y));p=vec2(p.x/d,lie.y+(p.y-lie.y)*lie.z/d);}p=p*back.z+back.xy;vec2 e=smoothstep(.5,.485,abs(p));return textureLod(V,p+.5,0.)*e.x*e.y;}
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
  vec2 q=rot(v,turn)+shake,m=(blur.xy/max(abs(r.zw),.05)+(v-.5)*blur.z)*1.4; vec3 g=a(q),c=g;
  if(length(m)>.0012){c=vec3(0);float j=h2(v*res)-.5;for(int i=0;i<8;i++)c+=a(q+m*((float(i)+j)/8.-.5));c/=8.;}
  if(split>.0004){vec2 d=(v-.5)*split*2.+vec2(split,0);c.r=a(q+d).r;c.b=a(q-d).b;}
  if(behind||dark>0.){vec2 cover,box;vec3 w=place(s,r,q,cover,box);bool on=w.z>.5||min(box.x,box.y)>.99;
    if(behind){vec4 t=written(q);float n=0.;if(on&&(cut>0.||t.a>0.)){vec3 z=kinds?textureLod(M,w.xy,0.).rgb:vec3(0);n=z.r*(1.-z.g);if(n<.99&&z.b<.99)n=max(n,bare(q,g,w.y)*(1.-z.b));n=mix(n,1.,show);}if(cut>0.)c*=1.-cut*n*(1.-t.a);else if(t.a>0.)c=mix(c,t.rgb/max(t.a,.001),t.a*n);}
    if(dark>0.){vec2 z=vec2(s.x/s.y,1.);float d=min(length((w.xy-spotA)*z),length((w.xy-spotB)*z));c*=1.-dark*(on?smoothstep(.1,.36,d):1.);}}
  if(glow>0.){vec3 h=vec3(0);for(int i=0;i<12;i++){float e=float(i)*2.4,d=.035*sqrt((float(i)+.5)/12.);vec3 x=textureLod(S,q+vec2(cos(e),sin(e)*res.x/res.y)*d,4.).rgb;h+=x*smoothstep(.62,.95,max(x.r,max(x.g,x.b)));}c+=h/12.*glow*(1.-c*.6);}
  c=graded(c);
  if(look>0){vec2 e=v-.5;c*=1.-(look==2||look==5?.5:.28)*smoothstep(.25,.85,length(e*vec2(1.,.9)));}
  c=mix(c,vec3(1),clamp(flash,0.,1.))*(1.-dim);
  if(bars>0.&&abs(v.y-.5)>.5-bars)c=vec3(0);
  if(front){vec4 t=textureLod(U,v,0.);c=c*(1.-t.a)+t.rgb;}
  o=vec4(c*fade,1);
}`;
  // What an editor sets by hand (plan.js GRADE), over the finished picture. Only prepared and only drawn when something is set.
  const GRADE = HEAD + `uniform sampler2D T;uniform vec2 res;uniform float time,bright,contrast,sat,temp,tint,grain,vig,blur,sharp,pixel,vhs,sepia,invert;
float h2(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7))+time)*43758.5453);}
vec3 at(vec2 q){return textureLod(T,clamp(q,.001,.999),0.).rgb;}
void main(){
  vec2 q=v,px=vec2(res.y/res.x,1.);
  if(pixel>0.){float n=mix(160.,22.,pixel);q=(floor(q*n/px)+.5)/n*px;}
  if(vhs>0.){float y=floor(v.y*240.);q.x+=vhs*((h2(vec2(y,1.))-.5)*.004+step(.985,h2(vec2(floor(v.y*14.),2.)))*.03*(h2(vec2(y,3.))-.5)+.0015*sin(v.y*40.+time*3.));}
  vec3 c=at(q);
  if(vhs>0.){vec2 d=vec2(.0045*vhs,0);c=vec3(at(q+d).r,c.g,at(q-d).b);}
  if(blur>0.){c=vec3(0);for(int i=0;i<20;i++){float a=float(i)*2.4,d=.028*blur*sqrt((float(i)+.5)/20.);c+=at(q+vec2(cos(a),sin(a))*d*px);}c/=20.;}
  if(sharp>0.){vec2 e=1./res;c+=(c*4.-at(q+vec2(e.x,0))-at(q-vec2(e.x,0))-at(q+vec2(0,e.y))-at(q-vec2(0,e.y)))*.55*sharp;}
  c=max(c,0.)*exp2(bright*1.6);c=(c-.5)*(1.+contrast)+.5;
  float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.+sat);
  c*=vec3(1.+.2*temp+.08*tint,1.-.14*tint,1.-.22*temp+.08*tint);
  if(sepia>0.)c=mix(c,l*vec3(1.16,.96,.7),sepia);
  if(invert>0.)c=mix(c,1.-clamp(c,0.,1.),invert);
  if(vhs>0.)c=mix(c,c*(.9+.1*sin(v.y*res.y*1.2))+vec3(.02,0.,.03),vhs)+(h2(v*res)-.5)*.1*vhs;
  if(grain>0.)c+=(h2(floor(v*res/1.5))-.5)*.28*grain;
  if(vig>0.)c*=1.-vig*smoothstep(.28,.8,length((v-.5)*vec2(1.,.9)));
  o=vec4(clamp(c,0.,1.),1);
}`;
  const COPY = HEAD + 'uniform sampler2D T;void main(){o=vec4(textureLod(T,vec2(v.x,v.y),4.).rgb,1);}';
  const LOOK = { none: 0, punchy: 1, film: 2, warm: 3, cold: 4, neon: 5, grey: 6 };
  // how different two colours are, as the program below tells bare ground (like())
  const far = (a, b) => { const l = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 + 0.02, x = l(a), y = l(b); return Math.hypot(...a.map((v, i) => v / x - b[i] / y)) * 0.42 + Math.abs(Math.log(x / y)) * 0.3; };
  // The one colour that is there most, near a rough one: not mixed with the grid lines or the leaves of the trees
  function pure(d, rough) { const n = new Map(); let top = null; for (let k = 0; k < d.length; k += 4) { const c = [d[k] / 255, d[k + 1] / 255, d[k + 2] / 255]; if (far(c, rough) > 0.06) continue; const key = (d[k] >> 1) << 16 | (d[k + 1] >> 1) << 8 | d[k + 2] >> 1; let x = n.get(key); if (!x) n.set(key, x = [0, 0, 0, 0]); x[0]++; for (let j = 0; j < 3; j++) x[j + 1] += c[j]; if (!top || x[0] > top[0]) top = x; } return top && top[0] > 8 ? [top[1] / top[0], top[2] / top[0], top[3] / top[0]] : rough; }
  class ReelFx {
    constructor(canvas, wait) {
      const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('no WebGL');
      this.canvas = canvas; const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; }, vert = sh(gl.VERTEX_SHADER, VERT);
      // Started, not waited for: the driver prepares them side by side. The first two are needed for any picture (ready()), the transitions come after.
      const soon = gl.getExtension('KHR_parallel_shader_compile'); this.waits = !!wait;
      this.start = (src) => { const p = gl.createProgram(), f = sh(gl.FRAGMENT_SHADER, src); gl.attachShader(p, vert); gl.attachShader(p, f); gl.linkProgram(p); return { p, f, ok: false }; };
      this.done = (x, block) => { if (x.ok) return true; if (!block && soon && !gl.getProgramParameter(x.p, soon.COMPLETION_STATUS_KHR)) return false; if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw new Error('WebGL: ' + (gl.getShaderInfoLog(x.f) || gl.getProgramInfoLog(x.p))); x.u = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = gl.getUniformLocation(x.p, k))) }); return x.ok = true; };
      this.clip = this.start(CLIP); this.post = this.start(POST); this.mixes = null;
      const tex = (mips, wrap) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); return t; };
      this.tex = [0, 1, 2, 3, 4, 5].map((i) => tex(i < 3, gl.CLAMP_TO_EDGE)); this.steps = [0, 1, 2, 3].map(() => ({ t: tex(true, gl.MIRRORED_REPEAT), f: gl.createFramebuffer(), w: 0, h: 0 }));      // clip A, clip B, the transition
      this.size = [[16, 9], [16, 9], [16, 9]]; this.ground = [null, null]; this.seen = [0, 0]; this.asked = [null, null]; this.turns = [0, 0, 0]; this.at = []; this.keys = ['', '']; this.wrote = [-9, -9]; this.sent = [0, 0]; this.sentAt = -1; this.nth = 0; this.brisk = 0;       // (brisk: it plays, ms from picture to picture)
      this.pens = [null, null];
      this.small = new OffscreenCanvas(48, 54).getContext('2d', { willReadFrequently: true });
    }
    // The page stays alive meanwhile. -> when pictures can be drawn
    async ready() { const t0 = performance.now(); while (!this.done(this.clip) || !this.done(this.post)) { if (performance.now() - t0 > 60000) throw new Error('it takes too long'); await new Promise((r) => setTimeout(r, 15)); } }
    // the program of a transition, or null while it is being prepared (then it is a straight cut)
    trans(kind) { const x = this.mixes && this.mixes[kind]; return x && this.done(x, this.waits) ? x : null; }
    prepare() { if (!this.mixes) this.mixes = Object.fromEntries(Object.values(KIND).filter((k) => k).map((k) => [k, this.start(MIX(k))])); }
    // the picture of the first (0) or second (1) clip, or the first one's next picture (2): a <video> or a VideoFrame. n: its number, to look at the ground now and then
    put(i, img, wantGround) { const gl = this.gl, w = img.videoWidth || img.displayWidth, h = img.videoHeight || img.displayHeight; if (!w || !h) return; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); if (i < 3) gl.generateMipmap(gl.TEXTURE_2D); this.size[i] = [w, h]; if (i < 2 && wantGround && (this.seen[i]++ % 12 === 0 || wantGround === 'now')) { if (this.waits || wantGround === 'now') this.look(i, img); else this.peek(i); } }
    // The same while it plays: the small picture is fetched a little later, so nothing waits for the graphics card
    peek(i) {
      const { gl } = this, W = 48, H = 54; if (this.asked[i]) return; if (!this.tiny) { this.tiny = { t: gl.createTexture(), f: gl.createFramebuffer() }; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tiny.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.tiny.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tiny.t, 0); this.copy = this.start(COPY); }
      if (!this.done(this.copy)) { this.seen[i] = 0; return; } gl.useProgram(this.copy.p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.tiny.f); gl.viewport(0, 0, W, H); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); gl.uniform1i(this.copy.u.T, 0); gl.uniform1i(this.copy.u.up, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, W * H * 4, gl.STREAM_READ); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.asked[i] = { b, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), n: this.turns[i] }; gl.flush();
    }
    peeked() {
      const { gl } = this; for (const i of [0, 1]) { const q = this.asked[i]; if (!q) continue; const st = gl.getSyncParameter(q.sync, gl.SYNC_STATUS); if (st !== gl.SIGNALED) continue; const d = new Uint8Array(48 * 54 * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, q.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(q.b); gl.deleteSync(q.sync); this.asked[i] = null; if (q.n === this.turns[i]) this.grounds(i, d); else this.seen[i] = 0; }
    }
    // The grounds in the picture: the colour that is there most, and each one that fills most of a row (land, sand banks and the river lie across the whole map; a tree or a base never fills a row).
    look(i, img) {
      const g = this.small; g.drawImage(img, 0, 0, 48, 54); this.grounds(i, g.getImageData(0, 0, 48, 54).data);
    }
    grounds(i, d) {
      const W = 48, H = 54, at = (k) => [d[k] / 255, d[k + 1] / 255, d[k + 2] / 255], most = (from, to) => { const n = new Map(); let top = null; for (let k = from; k < to; k += 4) { const key = (d[k] >> 4) << 8 | (d[k + 1] >> 4) << 4 | d[k + 2] >> 4; let c = n.get(key); if (!c) n.set(key, c = [0, 0, 0, 0]); c[0]++; c[1] += d[k]; c[2] += d[k + 1]; c[3] += d[k + 2]; if (!top || c[0] > top[0]) top = c; } return [top[1] / top[0] / 255, top[2] / top[0] / 255, top[3] / top[0] / 255]; };
      const one = pure(d, most(0, d.length)), list = [one], was = this.ground[i], add = (c) => { if (list.length < 6 && list.every((x) => far(x, c) > 0.03)) list.push(c); };        // (as near as bare() in POST still takes for the same: between the two, words broke into slices)
      for (let y = 0; y < H; y++) { const a = y * W * 4, b = a + W * 4, c = most(a, b); if (list.some((x) => far(x, c) < 0.03)) continue; let n = 0; for (let k = a; k < b; k += 4) if (far(at(k), c) < 0.05) n++; if (n > W * 0.45) add(pure(d.subarray(a, b), c)); }
      const seen = list.length; if (was) for (const c of was.list) if (list.every((x) => far(x, c) > 0.045)) add(c);        // (still there, only just hidden or a sliver at the edge)
      // where the nearly equal ones lie: the rows each of them fills, and a little more (the camera moves until the next look)
      const side = list.map(() => [-9, 9]), twin = list.map((c, i) => i < seen && list.some((x, j) => j !== i && j < seen && far(x, c) < 0.045)); if (twin.some(Boolean)) { const rows = list.map(() => [9, -9]); for (let y = 0; y < H; y++) { const n = list.map(() => 0); for (let k = y * W * 4, x = 0; x < W; x++, k += 4) { const p = at(k); let b = -1, bd = 0.02; twin.forEach((t, i) => { const u = t ? far(p, list[i]) : 9; if (u < bd) { bd = u; b = i; } }); if (b >= 0) n[b]++; } const i = n.indexOf(Math.max(...n)); if (n[i] > W * 0.45) rows[i] = [Math.min(rows[i][0], y / H), Math.max(rows[i][1], (y + 1) / H)]; } rows.forEach((r, i) => { if (twin[i] && r[1] > 0) side[i] = [r[0] < 0.03 ? -9 : r[0] - 0.027, r[1] > 0.97 ? 9 : r[1] + 0.027]; }); }
      let near = 0, all = 0; for (let k = 0; k < d.length; k += 4) { const u = far(at(k), one); if (u < 0.06) all++; if (u < 0.02) near++; }
      this.ground[i] = { list, side, loose: near > all * 0.45 ? 1 : 2.4 };        // (loose: how far a colour may be off. Lights and weather on the ground: further)
    }
    // The picture between the first one and the next (slot 2), instead of the first (flow.js). -> false: it can't be made here
    between(u, next) { try { this.flow = this.flow || new root.ReelFlow(this.gl); this.made = this.flow.between(this.tex[0], this.tex[2], this.size[0][0], this.size[0][1], u, next); return true; } catch (e) { this.made = null; this.noFlow = e.message; return false; } }
    // The ground under the words. In a transition both clips are seen, so the grounds of both count: with one of them the words broke into slices.
    under(mixed, two) { const [a, b] = two ? [this.ground[1], this.ground[0]] : [this.ground[0], this.ground[1]], one = a || this.ground[0]; if (!mixed || !a || !b) return one; const all = [-9, 9], of = (g, i) => (g.side && g.side[i]) || all, list = a.list.slice(0, 6), side = list.map((_c, i) => of(a, i)); b.list.forEach((c, j) => { const t = of(b, j); let i = -1, bd = 0.03; list.forEach((x, n) => { const u = far(x, c); if (u <= bd) { bd = u; i = n; } }); if (i >= 0) side[i] = [Math.min(side[i][0], t[0]), Math.max(side[i][1], t[1])]; else if (list.length < 6) { list.push(c); side.push(t); } }); return { list, side, loose: Math.max(a.loose, b.loose) }; }
    // soft: while it plays the old ground stays until the new one is known, so words behind the players don't blink at a cut
    forget(i, soft) { this.seen[i] = 0; if (!soft) this.ground[i] = null; else if (i === 0 && soft === 'next') { this.ground[0] = this.ground[1] || this.ground[0]; } this.turns[i]++; }
    // what is written: list = ReelPlan.look().words. -> is there any
    write(slot, list, behind) {
      if (!list.length) return false; const { gl, canvas: c } = this, k = Math.min(1, 1920 / Math.max(c.width, c.height)), W = Math.round(c.width * k), H = Math.round(c.height * k), key = W + 'x' + H + ReelText.keyOf(list); if (key === this.keys[slot]) { this.wrote[slot] = this.nth; return true; }
      // While it plays, sending words to the graphics card is the slowest step: one of the two a picture, and each at most 72 times a second. Words that weren't there a picture ago are always new.
      const now = performance.now(), on = this.wrote[slot] >= this.nth - 1, since = now - this.sent[slot]; this.wrote[slot] = this.nth; if (!this.waits && this.brisk && on && (since < 12.5 || (this.brisk < 10 && this.sentAt === this.nth && since < 21))) return true; this.sentAt = this.nth; this.sent[slot] = now; this.keys[slot] = key;
      let g = this.pens[slot]; if (!g || g.canvas.width !== W || g.canvas.height !== H) g = this.pens[slot] = new OffscreenCanvas(W, H).getContext('2d'); { const b = ReelText.draw(g, W, H, list, behind); if (behind) this.box = b; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[3 + slot]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); return true;
    }
    // Which parts of the clip belong to things the words cover (red) and to things that pass in front of them (green, their middle blue: solid, whatever its colour), from the match data (aim.js: scene). Around them the colour decides (bare()).
    mark(z, src, on) {
      if (!z) return false; const at = (src - z.t0) / z.step, n = z.cam.length / 2; if (at < 0 || at > n - 1) return false; const i = Math.min(n - 2, Math.floor(at)), u = at - i, mid = (l, j) => l[j * 2] + ((l[j * 2 + 2] ?? l[j * 2]) - l[j * 2]) * u, mid2 = (l, j) => l[j * 2 + 1] + ((l[j * 2 + 3] ?? l[j * 2 + 1]) - l[j * 2 + 1]) * u, cx = mid(z.cam, i), cy = mid2(z.cam, i);
      const W = 512, H = 288, g = this.map = this.map || new OffscreenCanvas(W, H).getContext('2d', { alpha: false }), kx = z.sx * W, ky = z.sy * H; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
      const spot = (kind, x, y, r) => { const X = (x - cx) * kx + W / 2, Y = (y - cy) * ky + H / 2, a = on[kind], q = kind < 2 ? (a ? r * 1.5 : r * 3) : a ? r + 4 : r * 1.2 + 10, rx = q * kx, ry = q * ky; if (X < -rx || Y < -ry - 40 || X > W + rx || Y > H + ry) return; g.fillStyle = a ? '#0f0' : '#f00'; g.beginPath(); g.ellipse(X, Y, rx, ry, 0, 0, 7); g.fill(); if (a) { g.fillStyle = '#00f'; g.beginPath(); g.ellipse(X, Y, r * 0.55 * kx, r * 0.55 * ky, 0, 0, 7); g.fill(); } if (kind < 2 && !a) g.fillRect(X - 190 * kx, Y - (r + 85) * ky, 380 * kx, 70 * ky); };
      for (const [k, x, y, r, a, b] of z.things) if (a <= src && b > src) spot(k, x, y, r); for (const [k, r, from, l] of z.walk) { const j = i - from; if (j >= 0 && j < l.length / 2) spot(k, mid(l, j), mid2(l, j), r); }
      const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[5]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas); return true;
    }
    // The words stay whole on the screen: moved and made smaller as much as it takes. at: [x, y, size] of the picture of the words, box: where they are in it, lie: how far they lean around which height
    static keep([x, y, z], box, lie, mid, bars) {
      if (!box) return [x, y, z]; const e = 0.03, ex = 0.5 - e, ey = 0.5 - e - bars, tall = Math.max(Math.abs(box[1] - 0.5 - mid), Math.abs(box[3] - 0.5 - mid)), f = lie ? 1 + lie * tall : 1, l = (box[0] - 0.5) * f, r = (box[2] - 0.5) * f, t = box[1] - 0.5, b = box[3] - 0.5; z = Math.max(z, (r - l) / (2 * ex), (b - t) / (2 * ey));
      return [Math.max(r - z * ex, Math.min(l + z * ex, x)), Math.max(b - z * ey, Math.min(t + z * ey, y)), z];
    }
    // The part of a clip the camera shows, never past its edge. Upright and square pictures show the middle part of the clip.
    rect(cam, size) { const c = this.canvas, side = cam.flip ? -1 : 1, shape = c.width / c.height, clip = size[0] / size[1], part = shape < clip * 0.8 ? Math.min(1, Math.max(shape / clip, 0.56)) : 1, h = 1 / Math.max(1, cam.z), w = part * h, foe = part < 1 && cam.foe ? 0.5 + (cam.foe[0] - 0.5) * 0.6 : cam.x, x = part < 1 ? Math.max(cam.x < 0.5 ? cam.x : 0.5, Math.min(Math.max(cam.x, 0.5), foe)) : cam.x, fit = (v, s) => Math.max(s / 2, Math.min(1 - s / 2, v)); return [fit(x, w), fit(cam.y, h), w * side, h]; }
    // One program over the whole picture. to: a step, or null for the canvas. texs: { name: texture }
    pass(prog, to, texs, set) {
      const { gl, canvas: c } = this; if (to && (to.w !== c.width || to.h !== c.height)) { to.w = c.width; to.h = c.height; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, to.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, c.width, c.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.t, 0); }
      gl.useProgram(prog.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, c.width, c.height); Object.keys(texs).forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texs[n]); gl.uniform1i(prog.u[n], i); });
      gl.uniform1i(prog.u.up, to ? 1 : 0); gl.uniform2f(prog.u.res, c.width, c.height); set(prog.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // k: ReelPlan.look()  reel: its look and layers  mix: how much of the next picture (slot 2) is in the first
    draw(k, reel, mix = 0) {
      this.nth++; reel = k.as || reel;        // (with the look the lyrics have now)
      const { gl, canvas: c, steps } = this, fx = reel.fx, words = k.words || [], back = words.filter((w) => ReelText.BEHIND(w, reel)), front = words.filter((w) => !ReelText.BEHIND(w, reel) || (w.kind === 'lyric' && fx.backBoth)), want = k.b < 0 ? 0 : KIND[k.kind] || 0, mixer = want && (this.waits && this.prepare(), this.trans(want)), kind = mixer ? want : 0, two = want > 0 && k.p > 0.5, ins = [k.camA, k.camB].map((q) => Math.max(fx.frame ? 0.14 : 0, q.z < 1 ? 1 - q.z : 0)), g = k.grade && this.grader(), inset = ins[two ? 1 : 0];
      if (!this.waits) this.peeked();
      const known = this.under(!!kind, two), behind = back.length && known && this.write(1, back, true), ahead = this.write(0, front, false), rects = [this.rect(k.camA, this.size[0]), this.rect(k.camB, this.size[1])], cur = two ? 1 : 0;
      if (this.deep) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.deep); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 0); this.deep = null; }
      for (const i of kind ? [0, 1] : [cur]) this.pass(this.clip, steps[i], { T: !i && this.made || this.tex[i], N: this.tex[2] }, (u) => { gl.uniform2f(u.s, ...this.size[i]); gl.uniform4f(u.r, ...rects[i]); gl.uniform1f(u.mixN, i ? 0 : mix); gl.uniform1f(u.inset, ins[i]); });
      this.made = null; if (kind) this.pass(mixer, steps[2], { T: steps[0].t, N: steps[1].t }, (u) => { gl.uniform2f(u.dir, ...k.dir); gl.uniform1f(u.p, k.p); gl.uniform1f(u.seed, k.seed); });
      const S = steps[kind ? 2 : cur].t; { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, fx.glow ? 5 : 0); if (fx.glow) { gl.generateMipmap(gl.TEXTURE_2D); this.deep = S; } }
      const over = root.ReelPlan.OVERS.map((n) => fx[n] !== false), none = over.every((v) => !v), z = behind && !none && this.scene ? this.scene(cur ? k.b : k.a) : null, kinds = !!z && this.mark(z, this.at[cur] ?? (cur ? k.srcB : k.srcA), over);        // (at: the moment the picture really shows, where that is known: a preview can run a little behind)
      this.pass(this.post, g ? steps[3] : null, { S, U: this.tex[3], V: this.tex[4], M: this.tex[5] }, (u) => {
        gl.uniform1i(u.kinds, kinds ? 1 : 0); gl.uniform1f(u.show, none ? 1 : (reel.back && reel.back.show) || 0); const bars = fx.bars && c.width > c.height * 1.2 ? Math.max(0, (1 - c.width / c.height / 2.39) / 2) : 0;
        gl.uniform1i(u.behind, behind ? 1 : 0); gl.uniform1i(u.front, ahead ? 1 : 0); gl.uniform1i(u.lands, known ? known.list.length : 0); if (known) { gl.uniform3fv(u['land[0]'], new Float32Array(known.list.flat())); gl.uniform2fv(u['side[0]'], new Float32Array(known.list.flatMap((_c, i) => (known.side && known.side[i]) || [-9, 9]))); }
        const m = k.back || { x: 0, y: 0, z: 1 }, r = rects[cur], b = this.rect({ x: 0.5, y: 0.5, z: 1 }, this.size[cur]), word = back.find((w) => w.kind === 'lyric'), hold = fx.overKeep !== false, pin = !hold ? 0.3 : fx.backPin ? (word && word.place ? 0.15 : 0.6) : 0, tall = c.height > c.width, song = word, mid = song && song.place ? song.place[1] - 0.5 : (tall ? 0.42 : 0.36) + (song && song.back ? song.back.y : 0) - 0.5;
        const to = [pin * Math.sign(r[2]) * (r[0] - 0.5) / b[2] - m.x, pin * (r[1] - 0.5) / b[3] - m.y + (1 - 1 / m.z) * mid, (hold ? 1 : 1 + pin * (Math.abs(r[2]) / b[2] - 1)) / m.z]; gl.uniform4f(u.back, ...(hold ? ReelFx.keep(to, this.box, fx.backTilt ? 1.5 : 0, mid, bars) : to), pin ? (hold ? 0.3 : 1) : 0); gl.uniform3f(u.lie, fx.backTilt ? 1.5 : 0, mid, 1.35);
        gl.uniform1f(u.loose, known ? known.loose : 1); gl.uniform1f(u.cut, behind && ReelText.CUT(reel) && song ? 0.62 * song.back.alpha * Math.max(0, Math.min(1, song.age / 250, song.left / 200)) : 0);
        gl.uniform2f(u.s, ...this.size[cur]); gl.uniform4f(u.r, ...rects[cur]); gl.uniform1f(u.inset, inset); gl.uniform2f(u.shake, k.x, k.y); gl.uniform3f(u.blur, ...(want ? [0, 0, 0] : k.blur));
        gl.uniform2f(u.spotA, 0.5, 0.5); gl.uniform2f(u.spotB, ...((two ? k.camB : k.camA).foe || [0.5, 0.5])); gl.uniform1i(u.look, LOOK[reel.look] || 0); gl.uniform1f(u.glow, fx.glow ? 0.75 : 0); gl.uniform1f(u.bars, bars);
        for (const n of ['seed', 'turn', 'split', 'flash', 'fade', 'dark', 'dim']) gl.uniform1f(u[n], k[n]);
      });
      if (g) this.pass(g, null, { T: steps[3].t }, (u) => { gl.uniform1f(u.time, (Math.round((k.T || 0) / 42) * 0.37) % 97); for (const n of Object.keys(root.ReelPlan.GRADE)) if (n !== 'split') gl.uniform1f(u[n], k.grade[n] || 0); });
      this.prepare();
    }
    // (until it is prepared the picture is shown without; the file waits for it)
    grader() { const x = this.graded = this.graded || this.start(GRADE); return this.done(x, this.waits) ? x : null; }
    end() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  }
  root.ReelFx = ReelFx;
})(window);
