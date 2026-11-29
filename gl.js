// WebGL-стадия Pixa: цвет (настройки + фильтр), рамка, скругление, HD. Умеет рендерить тайл кадра:
// O — прямоугольник вывода в px итогового кадра (масштаб s), I — где лежит фото внутри рамки,
// T — какой участок фото загружен в текстуру. Шум и виньетка считаются в абсолютных координатах,
// поэтому тайлы стыкуются без швов, а зерно на экспорте генерируется в полном разрешении.
(function () {
  const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
  const FS = `precision highp float;
uniform sampler2D tex;
uniform vec4 uO, uI, uT, uFrame;
uniform float uS, uLong, uSharpR, uHd, uRad;
uniform float exposure,brightness,contrast,saturation,vibrance,warmth,tint,highlights,shadows,fade,sharpen,vignette,grain,splitAmt;
uniform vec3 shTint,hiTint;
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
vec2 toUV(vec2 ip){return vec2((ip.x-uT.x)/uT.z,1.-(ip.y-uT.y)/uT.w);}
void main(){
  vec2 p=vec2(uO.x+gl_FragCoord.x,uO.y+uO.w-gl_FragCoord.y);
  vec2 ip=p-uI.xy;
  if(ip.x<0.||ip.y<0.||ip.x>uI.z||ip.y>uI.w){gl_FragColor=vec4(uFrame.rgb*uFrame.a,uFrame.a);return;}
  vec2 uv=toUV(ip);
  vec4 t=texture2D(tex,uv);
  vec3 c=t.rgb;
  if(uHd>0.){vec2 e=vec2(1./uT.z,1./uT.w);
    vec3 b1=(texture2D(tex,uv+vec2(e.x,0.)).rgb+texture2D(tex,uv-vec2(e.x,0.)).rgb+texture2D(tex,uv+vec2(0.,e.y)).rgb+texture2D(tex,uv-vec2(0.,e.y)).rgb)*.25;
    c+=clamp((c-b1)*uHd,-.08,.08);}
  if(sharpen>0.){vec2 d=vec2(uSharpR/uT.z,uSharpR/uT.w);
    vec3 b=(texture2D(tex,uv+vec2(d.x,0.)).rgb+texture2D(tex,uv-vec2(d.x,0.)).rgb+texture2D(tex,uv+vec2(0.,d.y)).rgb+texture2D(tex,uv-vec2(0.,d.y)).rgb)*.25;
    c+=clamp((c-b)*sharpen*3.,-.25,.25);}
  c*=pow(2.,exposure*1.5);
  c+=brightness*.35;
  c=(c-.5)*(1.+contrast)+.5;
  float l=lum(c);
  c+=highlights*.28*smoothstep(.45,1.,l);
  c+=shadows*.28*(1.-smoothstep(0.,.55,l));
  c.r+=warmth*.12; c.b-=warmth*.12;
  c.g-=tint*.09; c.r+=tint*.045; c.b+=tint*.045;
  l=lum(c);
  c=mix(vec3(l),c,1.+saturation);
  float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b));
  c=mix(vec3(lum(c)),c,1.+vibrance*(1.-(mx-mn)));
  c=c*(1.-fade*.25)+fade*.1;
  float l2=lum(c);
  c+=splitAmt*(shTint*(1.-smoothstep(.1,.7,l2))+hiTint*smoothstep(.3,.9,l2));
  vec2 nuv=ip/uI.zw-.5;
  float vv=smoothstep(.25,.85,length(nuv)*1.45);
  if(vignette>0.) c*=1.-vignette*.85*vv; else c=mix(c,vec3(1.),-vignette*.7*vv);
  if(grain>0.){vec2 fp=ip/uS; float cell=max(1.,uLong/2400.);
    float n=(vnoise(fp/cell)-.5)*.7+(hash(floor(fp))-.5)*.3;
    c+=n*grain*.32*(1.-.5*smoothstep(.6,1.,lum(c)));}
  c=clamp(c,0.,1.);
  float a=t.a;
  if(uRad>0.){vec2 q=abs(ip-uI.zw*.5)-(uI.zw*.5-uRad); float dist=length(max(q,0.))+min(max(q.x,q.y),0.)-uRad; a*=clamp(.5-dist,0.,1.);}
  gl_FragColor=vec4(c*a,a);
}`;

  const KEYS = ['exposure', 'brightness', 'contrast', 'saturation', 'vibrance', 'warmth', 'tint', 'highlights', 'shadows', 'fade', 'sharpen', 'vignette', 'grain', 'splitAmt'];

  class Renderer {
    constructor(canvas) {
      this.c = canvas;
      const o = { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true, antialias: false };
      this.gl = canvas.getContext('webgl2', o) || canvas.getContext('webgl', o);
      if (!this.gl) throw new Error('WebGL недоступен');
      this.isGL2 = typeof WebGL2RenderingContext !== 'undefined' && this.gl instanceof WebGL2RenderingContext;
      this.tw = 0; this.th = 0; this.src = null; this.lost = false;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); if (this.src) this.setImage(this.src); if (this.onRestore) this.onRestore(); });
      this.init();
    }
    init() {
      const gl = this.gl;
      this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const pr = (this.pr = gl.createProgram());
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {};
      for (const k of KEYS.concat(['tex', 'uO', 'uI', 'uT', 'uFrame', 'uS', 'uLong', 'uSharpR', 'uHd', 'uRad', 'shTint', 'hiTint'])) this.u[k] = gl.getUniformLocation(pr, k);
      this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    setImage(src) {
      this.src = src; if (this.lost) return;
      const gl = this.gl;
      this.tw = src.width; this.th = src.height;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    }
    // p — цвет; v — {O,I,T,s,long,frame:[r,g,b,a],radius,hd}. Без v — вся текстура как есть.
    render(p, v) {
      if (this.lost) return;
      const gl = this.gl, u = this.u; p = p || {};
      v = v || { O: { x: 0, y: 0, w: this.tw, h: this.th }, I: { x: 0, y: 0, w: this.tw, h: this.th }, T: { x: 0, y: 0, w: this.tw, h: this.th }, s: 1, long: Math.max(this.tw, this.th) };
      if (this.c.width !== v.O.w || this.c.height !== v.O.h) { this.c.width = v.O.w; this.c.height = v.O.h; }
      gl.viewport(0, 0, v.O.w, v.O.h);
      gl.useProgram(this.pr); gl.uniform1i(u.tex, 0);
      gl.uniform4f(u.uO, v.O.x, v.O.y, v.O.w, v.O.h);
      gl.uniform4f(u.uI, v.I.x, v.I.y, v.I.w, v.I.h);
      gl.uniform4f(u.uT, v.T.x, v.T.y, v.T.w, v.T.h);
      const f = v.frame || [0, 0, 0, 0]; gl.uniform4f(u.uFrame, f[0], f[1], f[2], f[3]);
      gl.uniform1f(u.uS, v.s); gl.uniform1f(u.uLong, v.long);
      gl.uniform1f(u.uSharpR, Math.max(1, (v.long * v.s) / 2048)); gl.uniform1f(u.uHd, v.hd || 0); gl.uniform1f(u.uRad, v.radius || 0);
      for (const k of KEYS) gl.uniform1f(u[k], p[k] || 0);
      const s = p.shTint || [0, 0, 0], h = p.hiTint || [0, 0, 0];
      gl.uniform3f(u.shTint, s[0], s[1], s[2]); gl.uniform3f(u.hiTint, h[0], h[1], h[2]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // Запас по краю тайла для резкости (px в масштабе s)
    static margin(long, s) { return Math.ceil(Math.max(1, (long * s) / 2048)) + 2; }
  }

  const FILTERS = [
    { id: 'none', name: 'Оригинал', p: {} },
    { id: 'vivid', name: 'Яркий', p: { contrast: .12, saturation: .3, vibrance: .2 } },
    { id: 'portrait', name: 'Портрет', p: { warmth: .12, saturation: .08, contrast: .06, brightness: .05, highlights: -.1 } },
    { id: 'warm', name: 'Тёплый', p: { warmth: .35, saturation: .1, contrast: .05 } },
    { id: 'cool', name: 'Холодный', p: { warmth: -.3, tint: -.05, contrast: .05 } },
    { id: 'film', name: 'Кино', p: { contrast: .15, saturation: -.1, fade: .3, splitAmt: 1, shTint: [-.03, .03, .06], hiTint: [.07, .03, -.04] } },
    { id: 'vintage', name: 'Винтаж', p: { fade: .5, warmth: .25, saturation: -.2, grain: .3, vignette: .3 } },
    { id: 'golden', name: 'Золотой час', p: { warmth: .5, exposure: .1, saturation: .2, highlights: -.1 } },
    { id: 'pastel', name: 'Пастель', p: { fade: .35, saturation: -.1, brightness: .1, exposure: .1 } },
    { id: 'dream', name: 'Мечта', p: { fade: .3, exposure: .15, saturation: .15, tint: .15, highlights: -.1 } },
    { id: 'food', name: 'Еда', p: { saturation: .3, warmth: .15, contrast: .12, sharpen: .3 } },
    { id: 'city', name: 'Город', p: { contrast: .25, saturation: -.15, warmth: -.1, sharpen: .3 } },
    { id: 'drama', name: 'Драма', p: { contrast: .35, saturation: .15, vignette: .3, shadows: -.15, sharpen: .4 } },
    { id: 'bw', name: 'Ч/Б', p: { saturation: -1, contrast: .15 } },
    { id: 'noir', name: 'Нуар', p: { saturation: -1, contrast: .4, vignette: .5, shadows: -.2 } },
    { id: 'neon', name: 'Неон', p: { contrast: .2, saturation: .4, splitAmt: 1, shTint: [.08, -.02, .1], hiTint: [-.02, .08, .06] } },
  ];

  // Итоговые параметры цвета из документа
  function colorParams(color) {
    const f = FILTERS.find((x) => x.id === (color.filter && color.filter.id));
    const k = color.filter ? color.filter.k : 1, out = {};
    for (const key of KEYS) out[key] = (color.adj[key] || 0) + (f && f.p[key] != null ? f.p[key] * k : 0);
    out.shTint = f && f.p.shTint; out.hiTint = f && f.p.hiTint;
    return out;
  }
  const hex2f = (h) => { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

  window.PX = window.PX || {};
  PX.GL = { Renderer, FILTERS, KEYS, colorParams, hex2f };
})();
