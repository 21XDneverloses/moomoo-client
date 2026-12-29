'use strict';
// Takes thin lines and small spots out of a picture: what was under them is
// guessed from the picture right around them, on the graphics card.
//   const f = new ClipFill(canvas or OffscreenCanvas)
//   f.draw(video or VideoFrame, holes, all)      all: the rest of the picture too   holes = { w, h, data: Uint8Array or map: ImageBitmap, white } (0 = leave alone), at half the size
// The canvas then has the filled spots and is see-through everywhere else.
(function (root) {
  const VS = '#version 300 es\nout vec2 uv;void main(){vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;uv=vec2(v.x,1.-v.y);gl_Position=vec4(v*2.-1.,0,1);}';
  const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D pic, hole; uniform vec2 px; uniform float all_;
void main() {
  float here = smoothstep(.15, .5, texture(hole, uv).r); vec4 pure = vec4(texture(pic, uv).rgb, 1) * all_;
  if (here <= 0.) { o = pure; return; }
  vec3 sum = vec3(0); float all = 0.;
  for (int i = 0; i < 24; i++) {
    float a = float(i) * .2617994; vec2 d = vec2(cos(a), sin(a)) * px;
    for (int j = 1; j <= 64; j++) {
      vec2 p = uv + d * float(j);
      if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1.) break;
      if (texture(hole, p).r < .1) { float w = 1. / float(j * j); sum += texture(pic, p + d * .5).rgb * w; all += w; break; }
    }
  }
  o = all > 0. ? vec4(sum / all, 1) * here + pure * (1. - here) : pure;
}`;
  class ClipFill {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
      if (!gl) throw new Error('no WebGL');
      const p = gl.createProgram();
      for (const [type, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const x = gl.createShader(type); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('WebGL: ' + gl.getProgramInfoLog(p));
      gl.useProgram(p);
      this.tex = ['pic', 'hole'].map((name, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.uniform1i(gl.getUniformLocation(p, name), i); return t; });
      this.px = gl.getUniformLocation(p, 'px'); this.all = gl.getUniformLocation(p, 'all_'); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    }
    draw(pic, holes, all) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      if (!holes) { if (!all) { this.clear(); return; } holes = { w: 1, h: 1, data: new Uint8Array(1) }; }
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
      gl.activeTexture(gl.TEXTURE1); 
      if (holes.map) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, holes.map); holes.map.close(); }
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, holes.w, holes.h, 0, gl.RED, gl.UNSIGNED_BYTE, holes.data);
      gl.uniform2f(this.px, 0.5 / holes.w, 0.5 / holes.h);      // (the holes are at half the size)
      gl.uniform1f(this.all, all ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    clear() { this.gl.clearColor(0, 0, 0, 0); this.gl.clear(this.gl.COLOR_BUFFER_BIT); }
    end() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  }
  root.ClipFill = ClipFill;
})(typeof window !== 'undefined' ? window : globalThis);
