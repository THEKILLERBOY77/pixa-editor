// WebGL-движок Pixa: цвет, текстура, атмосфера, оптика, рамка/холст — с поддержкой тайлов.
//   O — прямоугольник вывода в px итогового кадра (масштаб s); I — где лежит фото внутри рамки;
//   T — участок фото, загруженный в текстуру (с запасом по краю).
// Узкие операции (резкость, детали, шумоподавление, размытие) считаются на тайле с запасом.
// Широкие (структура, дымка, сияние, халация, лучи, фон холста) — по общей уменьшенной копии кадра L,
// одинаковой для превью и экспорта, поэтому тайлы стыкуются без швов.
(function () {
  const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
  const COMMON = `precision highp float;
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
vec3 rgb2hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
  vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);float e=1.e-10;
  return vec3(abs(q.z+(q.w-q.y)/(6.*d+e)),d/(q.x+e),q.x);}
vec3 hsv2rgb(vec3 c){vec4 K=vec4(1.,2./3.,1./3.,3.);vec3 p=abs(fract(c.xxx+K.xyz)*6.-K.www);return c.z*mix(K.xxx,clamp(p-K.xxx,0.,1.),c.y);}
vec3 screen(vec3 a,vec3 b){return 1.-(1.-a)*(1.-clamp(b,0.,1.));}
`;
  // Гауссово размытие по одной оси. uR — радиус (сигма*2) в px текстуры; до 24 отсчётов в каждую сторону.
  const FS_BLUR = COMMON + `uniform sampler2D tex;uniform vec2 uDir,uSize;uniform float uR;
void main(){vec2 uv=gl_FragCoord.xy/uSize;float sig=max(.5,uR*.5);float st=max(1.,uR/12.);
  vec4 acc=vec4(0.);float wsum=0.;
  for(int i=-24;i<=24;i++){float x=float(i)*st;if(abs(x)>uR*1.5+.5)continue;float w=exp(-x*x/(2.*sig*sig));
    acc+=texture2D(tex,uv+uDir*x/uSize)*w;wsum+=w;}
  gl_FragColor=acc/wsum;}`;
  // Выделение светов (для сияния/халации/лучей): rgb = цвет * маска светов
  const FS_HL = COMMON + `uniform sampler2D tex;uniform vec2 uSize;uniform float uThr;
void main(){vec4 c=texture2D(tex,gl_FragCoord.xy/uSize);float k=smoothstep(uThr,min(1.,uThr+.25),lum(c.rgb));gl_FragColor=vec4(c.rgb*k,1.);}`;
  // Лучи Тиндаля: радиальное накопление светов вдоль линии к источнику
  const FS_RAY = COMMON + `uniform sampler2D tex;uniform vec2 uSize,uSrc;uniform float uLen;
void main(){vec2 uv=gl_FragCoord.xy/uSize;vec2 d=(uSrc-uv);vec3 acc=vec3(0.);float decay=1.,wsum=0.;
  for(int i=0;i<48;i++){float t=float(i)/48.*uLen;vec3 s=texture2D(tex,uv+d*t).rgb;acc+=s*decay;wsum+=decay;decay*=.965;}
  gl_FragColor=vec4(acc/wsum*1.6,1.);}`;
  // Перспектива: участок кадра из картинки через обратную проективную матрицу (px вывода → px картинки)
  const FS_WARP = COMMON + `uniform sampler2D tex;uniform vec2 uOut,uImg;uniform mat3 uGi;
void main(){vec2 p=vec2(gl_FragCoord.x,uOut.y-gl_FragCoord.y);vec3 q=uGi*vec3(p,1.);vec2 ip=q.xy/q.z;
  if(ip.x<0.||ip.y<0.||ip.x>uImg.x||ip.y>uImg.y){gl_FragColor=vec4(0.);return;}
  vec4 c=texture2D(tex,vec2(ip.x/uImg.x,1.-ip.y/uImg.y));gl_FragColor=vec4(c.rgb*c.a,c.a);}`;

  const FS_FINAL = COMMON + `
uniform sampler2D tex,texB1,texB2,texL,texLB,texGlow,texHal,texRay,texCurve;
uniform vec4 uO,uI,uT,uFrame;
uniform vec3 uFill2;uniform vec2 uFF;
uniform float uS,uLong,uSharpR,uHd,uRad,uFill,uFillAng;
uniform float exposure,brightness,contrast,highlights,shadows,whites,blacks,brilliance,warmth,tint,saturation,vibrance,fade,dehaze;
uniform float sharpen,structure,blurOn,refine,denoise,grain,grainSize,grainColor;
uniform float canvasTex,canvasScale,halation,leaks,leakHue,vignette,vigSize,vigSoft,ca,distortion,splitAmt,localC,uCurveOn;
uniform vec3 shTint,hiTint,uAir;
uniform vec3 uHsl[8];
uniform vec3 gSh,gMid,gHi;
uniform vec4 uPt[8];uniform vec4 uPtA[8];uniform vec3 uPtC[8];uniform float uNP;
uniform vec4 uShine;uniform vec4 uRayP;uniform vec3 uRayC;uniform vec4 uAmb;uniform vec3 uAmbC;
vec2 toUV(vec2 ip){return vec2((ip.x-uT.x)/uT.z,1.-(ip.y-uT.y)/uT.w);}
vec2 gUV(vec2 ip){vec2 g=ip/uI.zw;return vec2(g.x,1.-g.y);}
vec3 fillAt(vec2 p){ // заливка рамки/холста
  if(uFill<.5) return uFrame.rgb;
  vec2 fr=p/max(vec2(1.),uFF); // доля итогового кадра
  if(uFill<1.5){vec2 d=vec2(cos(uFillAng),sin(uFillAng));float t=clamp(dot(fr-.5,d)+.5,0.,1.);return mix(uFrame.rgb,uFill2,t);}
  // размытая копия фото, растянутая на весь кадр (cover)
  vec2 a=uFF/uI.zw;float sc=max(a.x,a.y);vec2 q=(fr-.5)*a/sc+.5;
  return texture2D(texLB,vec2(q.x,1.-q.y)).rgb*.85;}
void main(){
  vec2 p=vec2(uO.x+gl_FragCoord.x,uO.y+uO.w-gl_FragCoord.y);
  vec2 ip=p-uI.xy;
  // скругление фото внутри рамки
  float inside=1.;
  if(uRad>0.){vec2 q=abs(ip-uI.zw*.5)-(uI.zw*.5-uRad);float dist=length(max(q,0.))+min(max(q.x,q.y),0.)-uRad;inside=clamp(.5-dist,0.,1.);}
  if(ip.x<0.||ip.y<0.||ip.x>uI.z||ip.y>uI.w||inside<=0.){vec3 f=fillAt(p);gl_FragColor=vec4(f*uFrame.a,uFrame.a);return;}
  // дисторсия: пересчёт точки выборки (без пустых краёв)
  vec2 cen=uI.zw*.5;float R=length(cen);
  if(distortion!=0.){vec2 v=(ip-cen)/R;float r2=dot(v,v);float f=distortion>0.?(1.+distortion*r2)/(1.+distortion):(1.+distortion*r2);ip=cen+v*R*f;}
  vec2 uv=toUV(ip);
  vec4 t=texture2D(tex,uv);vec3 c=t.rgb;
  if(ca!=0.){vec2 v=ip-cen;c.r=texture2D(tex,toUV(cen+v*(1.+ca*.004))).r;c.b=texture2D(tex,toUV(cen+v*(1.-ca*.004))).b;}
  vec3 c0=c;
  vec3 b1=texture2D(texB1,uv).rgb;
  if(blurOn>0.) c=texture2D(texB2,uv).rgb;
  if(denoise>0.){float e=length(c-b1);c=mix(c,b1,denoise*(1.-smoothstep(.02,.14,e)));}
  if(refine!=0.){vec3 d=c-b1;c+=d*refine*1.3*smoothstep(.006,.03,length(d));}
  if(sharpen>0.){c+=clamp((c-b1)*sharpen*2.2,-.15,.15);}
  if(uHd>0.){c+=clamp((c-b1)*uHd,-.08,.08);}
  vec2 g=gUV(ip);
  vec4 lb=texture2D(texLB,g);
  float l=lum(c);
  float lc=structure+localC;
  if(lc!=0.){float mid=1.-abs(l-.5)*1.6;c+=(l-lum(lb.rgb))*lc*1.6*clamp(mid,0.,1.);}
  if(dehaze>0.){float dk=min(lb.r,min(lb.g,lb.b));float tr=max(1.-.9*dehaze*dk/max(.05,max(uAir.r,max(uAir.g,uAir.b))),.3);c=(c-uAir)/tr+uAir;}
  else if(dehaze<0.){c=mix(c,uAir*.9+.08,-dehaze*.45);}
  c*=pow(2.,exposure*1.5);
  c+=brightness*.35;
  c=(c-.5)*(1.+contrast)+.5;
  l=lum(c);
  c+=highlights*.28*smoothstep(.45,1.,l);
  c+=shadows*.28*(1.-smoothstep(0.,.55,l));
  c+=whites*.22*smoothstep(.7,1.,l);
  c+=blacks*.2*(1.-smoothstep(0.,.3,l));
  if(brilliance!=0.){c+=brilliance*.22*(1.-smoothstep(0.,.6,l))-brilliance*.12*smoothstep(.6,1.,l);c=mix(vec3(lum(c)),c,1.+brilliance*.15);}
  c.r+=warmth*.12;c.b-=warmth*.12;
  c.g-=tint*.09;c.r+=tint*.045;c.b+=tint*.045;
  l=lum(c);c=mix(vec3(l),c,1.+saturation);
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));
  c=mix(vec3(lum(c)),c,1.+vibrance*(1.-(mx-mn)));
  // HSL по 8 цветам
  vec3 hsv=rgb2hsv(clamp(c,0.,1.));
  float dh=0.,ds=0.,dl=0.,wt=0.;
  for(int i=0;i<8;i++){float ctr=i==0?0.:i==1?.083:i==2?.167:i==3?.333:i==4?.5:i==5?.639:i==6?.75:.861;
    float d=abs(hsv.x-ctr);d=min(d,1.-d);float w=clamp(1.-d/.09,0.,1.);w=w*w*(3.-2.*w);
    dh+=uHsl[i].x*w;ds+=uHsl[i].y*w;dl+=uHsl[i].z*w;wt+=w;}
  if(wt>0.){float sw=smoothstep(.05,.25,hsv.y);hsv.x=fract(hsv.x+dh*.08*sw);hsv.y=clamp(hsv.y*(1.+ds*sw),0.,1.);hsv.z=clamp(hsv.z*(1.+dl*.5*sw),0.,1.);c=hsv2rgb(hsv);}
  // кривые
  if(uCurveOn>0.){c=clamp(c,0.,1.);c=vec3(texture2D(texCurve,vec2(c.r,.5)).r,texture2D(texCurve,vec2(c.g,.5)).g,texture2D(texCurve,vec2(c.b,.5)).b);}
  // цветокоррекция тени/средние/света
  l=lum(c);float wsh=1.-smoothstep(0.,.45,l),whi=smoothstep(.55,1.,l),wmd=clamp(1.-wsh-whi,0.,1.);
  c+=(hsv2rgb(vec3(gSh.x,1.,1.))-.5)*gSh.y*.25*wsh+gSh.z*.15*wsh;
  c+=(hsv2rgb(vec3(gMid.x,1.,1.))-.5)*gMid.y*.25*wmd+gMid.z*.15*wmd;
  c+=(hsv2rgb(vec3(gHi.x,1.,1.))-.5)*gHi.y*.25*whi+gHi.z*.15*whi;
  c=c*(1.-fade*.25)+fade*.1;
  float l2=lum(c);
  c+=splitAmt*(shTint*(1.-smoothstep(.1,.7,l2))+hiTint*smoothstep(.3,.9,l2));
  // выборочная коррекция по точкам
  vec2 fp=ip/uS;
  for(int i=0;i<8;i++){if(float(i)>=uNP)break;
    vec2 d=fp-uPt[i].xy;float rr=uPt[i].z;float w=exp(-dot(d,d)/(2.*rr*rr));
    float sim=1.-smoothstep(.12,.45,length(c0-uPtC[i]));w*=mix(1.,sim,.75);
    if(w<.003)continue;
    vec4 a=uPtA[i];
    c+=a.x*.3*w;c=mix(c,(c-.5)*(1.+a.y*.6)+.5,w);c=mix(vec3(lum(c)),c,1.+a.z*w);c.r+=a.w*.1*w;c.b-=a.w*.1*w;
    c+=(lum(c)-lum(lb.rgb))*uPt[i].w*1.4*w;}
  // атмосфера
  if(uShine.x>0.){vec3 gl=texture2D(texGlow,g).rgb;vec3 tn=mix(vec3(1.),uShine.y>0.?vec3(1.,.85,.6):vec3(.7,.85,1.),abs(uShine.y));c=screen(c,gl*uShine.x*1.05*tn);}
  if(halation>0.){vec3 h=texture2D(texHal,g).rgb;c+=lum(h)*halation*vec3(1.,.28,.12)*1.4;}
  if(uRayP.x>0.){vec3 r=texture2D(texRay,g).rgb;c=screen(c,lum(r)*uRayP.x*1.1*uRayC);}
  if(uAmb.w>0.){vec2 asp=vec2(uI.z/max(uI.z,uI.w),uI.w/max(uI.z,uI.w));vec2 d=(ip/uI.zw-uAmb.xy)*asp;float k=exp(-dot(d,d)/(2.*uAmb.z*uAmb.z));c=screen(c,uAmbC*k*uAmb.w*.8);}
  if(leaks>0.){vec2 n=ip/uI.zw;vec3 lc1=hsv2rgb(vec3(leakHue,.75,1.)),lc2=hsv2rgb(vec3(fract(leakHue+.08),.65,1.));
    float a1=exp(-pow(n.x+.05,2.)/.04-pow(n.y-.3,2.)/.2),a2=exp(-pow(n.x-1.02,2.)/.03-pow(n.y-.05,2.)/.08);c=screen(c,(lc1*a1+lc2*a2*.8)*leaks);}
  if(canvasTex>0.){float sc=max(1.5,uLong/2600.*(1.+canvasScale*3.));vec2 q=fp/sc;
    float wv=(sin(q.x*3.14159)*.5+.5)*(sin(q.y*3.14159)*.5+.5);float tx=wv*.6+vnoise(q*.7)*.4-.5;c+=tx*canvasTex*.16;}
  vec2 nuv=ip/uI.zw-.5;
  float inner=mix(.15,.7,vigSize),soft=mix(.15,.9,vigSoft);
  float vv=smoothstep(inner,inner+soft,length(nuv)*1.45);
  if(vignette>0.)c*=1.-vignette*.85*vv;else if(vignette<0.)c=mix(c,vec3(1.),-vignette*.7*vv);
  if(grain>0.){float cell=max(1.,uLong/4000.*(1.+grainSize*3.));
    vec3 n=vec3(vnoise(fp/cell)-.5);if(grainColor>.5)n=vec3(vnoise(fp/cell+17.)-.5,vnoise(fp/cell+41.)-.5,vnoise(fp/cell+73.)-.5);
    n=n*.75+(hash(floor(fp/cell))-.5)*.25;c+=n*grain*.34*(1.-.55*smoothstep(.55,1.,lum(c)));}
  c=clamp(c,0.,1.);
  // край скругления смешиваем с заливкой
  float a=t.a;
  vec3 outc=c;
  if(inside<1.){if(uFrame.a>0.){outc=mix(fillAt(p),c,inside);a=mix(uFrame.a,a,inside);}else a*=inside;}
  gl_FragColor=vec4(outc*a,a);
}`;

  const KEYS = ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'brilliance', 'warmth', 'tint', 'saturation', 'vibrance', 'fade', 'dehaze',
    'sharpen', 'structure', 'blur', 'refine', 'denoise', 'grain', 'grainSize', 'grainColor',
    'canvasTex', 'canvasScale', 'halation', 'leaks', 'leakHue', 'vignette', 'vigSize', 'vigSoft', 'ca', 'distortion', 'splitAmt', 'localC',
    'fresh', 'fadedFilm'];
  const SHADER_FLOATS = ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'brilliance', 'warmth', 'tint', 'saturation', 'vibrance', 'fade', 'dehaze',
    'sharpen', 'structure', 'refine', 'denoise', 'grain', 'grainSize', 'grainColor', 'canvasTex', 'canvasScale', 'halation', 'leaks', 'leakHue', 'vignette', 'vigSize', 'vigSoft', 'ca', 'distortion', 'splitAmt', 'localC'];
  const HSL_KEYS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];

  // Радиусы в px для масштаба s (long — длинная сторона кадра G в полном разрешении)
  const radii = (p, long, s) => ({
    b1: Math.max(1, (long * s) / 2600),                       // резкость/детали/шумоподавление
    b2: p.blur > 0 ? Math.max(1, p.blur * 0.012 * long * s) : 0, // гауссово размытие (до 1,2 % кадра)
  });

  class Engine {
    constructor(canvas) {
      this.c = canvas;
      const o = { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true, antialias: false };
      this.gl = canvas.getContext('webgl2', o) || canvas.getContext('webgl', o);
      if (!this.gl) throw new Error('WebGL недоступен');
      this.isGL2 = typeof WebGL2RenderingContext !== 'undefined' && this.gl instanceof WebGL2RenderingContext;
      this.lost = false; this.src = null;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); if (this.src) this.setImage(this.src); this.gKey = null; if (this.onRestore) this.onRestore(); });
      this.init();
    }
    init() {
      const gl = this.gl;
      this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = (fs) => { const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); pr.u = {}; return pr; };
      this.P = { blur: prog(FS_BLUR), hl: prog(FS_HL), ray: prog(FS_RAY), warp: prog(FS_WARP), fin: prog(FS_FINAL) };
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.T = {}; this.fb = gl.createFramebuffer(); this.gKey = null;
      for (const k of ['src', 'b1', 'b2', 'tmp', 'L', 'LB', 'glow', 'hal', 'ray', 'gtmp', 'curve', 'one', 'warp']) this.T[k] = this.newTex();
      this.upload('one', null, 1, 1, new Uint8Array([0, 0, 0, 255]));
      this.T.curve.w = 0;
    }
    newTex() {
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t.w = 0; t.h = 0; return t;
    }
    upload(name, img, w, h, data) {
      const gl = this.gl, t = this.T[name]; gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !data); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      t.w = img ? img.width : w; t.h = img ? img.height : h;
    }
    alloc(name, w, h) { const t = this.T[name]; if (t.w === w && t.h === h) return t; const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); t.w = w; t.h = h; return t; }
    u(pr, n) { if (!(n in pr.u)) pr.u[n] = this.gl.getUniformLocation(pr, n); return pr.u[n]; }
    bindTex(pr, unit, name, tex) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(this.u(pr, name), unit); }
    target(tex, w, h) { const gl = this.gl; if (tex) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); } else gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); }
    draw() { this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }
    blur(from, to, w, h, r) {
      const gl = this.gl, pr = this.P.blur; gl.useProgram(pr);
      this.alloc('tmp', w, h); this.alloc(to, w, h);
      gl.uniform2f(this.u(pr, 'uSize'), w, h); gl.uniform1f(this.u(pr, 'uR'), r);
      this.target(this.T.tmp, w, h); this.bindTex(pr, 0, 'tex', this.T[from]); gl.uniform2f(this.u(pr, 'uDir'), 1, 0); this.draw();
      this.target(this.T[to], w, h); this.bindTex(pr, 0, 'tex', this.T.tmp); gl.uniform2f(this.u(pr, 'uDir'), 0, 1); this.draw();
    }
    setImage(src) { this.src = src; this.srcId = (this.srcId || 0) + 1; if (this.lost) return; this.upload('src', src); }

    // Общие карты кадра по уменьшенной копии L (≤ 512 px): размытие для структуры/дымки/заливки,
    // сияние, халация, лучи. Ключ — чтобы не пересчитывать без нужды.
    setGlobal(Lc, p, key, ext = true) {
      if (this.lost) return;
      if (ext) this.extGlobal = true;
      const k = key + '|' + JSON.stringify([p.shine, p.halation > 0, p.ray]);
      if (k === this.gKey) return; this.gKey = k;
      const gl = this.gl, w = Lc.width, h = Lc.height, long = Math.max(w, h);
      this.upload('L', Lc);
      this.blur('L', 'LB', w, h, long * 0.02);
      const hl = (thr, to) => { const pr = this.P.hl; gl.useProgram(pr); this.alloc(to, w, h); this.target(this.T[to], w, h); this.bindTex(pr, 0, 'tex', this.T.L); gl.uniform2f(this.u(pr, 'uSize'), w, h); gl.uniform1f(this.u(pr, 'uThr'), thr); this.draw(); };
      if (p.shine && p.shine.k > 0) { hl(0.35 + p.shine.thr * 0.5, 'gtmp'); this.blur('gtmp', 'glow', w, h, long * (0.015 + p.shine.rad * 0.06)); } else this.alloc('glow', 1, 1);
      if (p.halation > 0) { hl(0.72, 'gtmp'); this.blur('gtmp', 'hal', w, h, long * 0.012); } else this.alloc('hal', 1, 1);
      if (p.ray && p.ray.k > 0) {
        hl(0.72, 'gtmp');
        const pr = this.P.ray; gl.useProgram(pr); this.alloc('ray', w, h); this.target(this.T.ray, w, h); this.bindTex(pr, 0, 'tex', this.T.gtmp);
        gl.uniform2f(this.u(pr, 'uSize'), w, h); gl.uniform2f(this.u(pr, 'uSrc'), p.ray.x, 1 - p.ray.y); gl.uniform1f(this.u(pr, 'uLen'), 0.25 + p.ray.len * 0.7); this.draw();
      } else this.alloc('ray', 1, 1);
    }
    setCurve(lut) { // lut: Uint8Array(256*4) или null
      if (!lut) { this.curveOn = 0; return; }
      const key = lut.join(','); if (key === this.curveKey) { this.curveOn = 1; return; }
      this.curveKey = key; this.upload('curve', null, 256, 1, lut); this.curveOn = 1;
    }

    // p — параметры (colorParams), v — {O,I,T,s,long,frame,frame2,fill,fillAng,radius,hd}
    render(p, v) {
      if (this.lost) return;
      const gl = this.gl; p = p || {};
      const tw = this.T.src.w, th = this.T.src.h;
      v = v || { O: { x: 0, y: 0, w: tw, h: th }, I: { x: 0, y: 0, w: tw, h: th }, T: { x: 0, y: 0, w: tw, h: th }, s: 1, long: Math.max(tw, th) };
      const rr = radii(p, v.long, v.s);
      // узкие размытия тайла
      this.blur('src', 'b1', tw, th, rr.b1);
      if (rr.b2) this.blur('src', 'b2', tw, th, rr.b2); else this.alloc('b2', 1, 1);
      if (!this.extGlobal && this.src) this.setGlobal(this.src, p, 'self' + this.srcId, false); // миниатюры: карты по самой картинке
      if (this.c.width !== v.O.w || this.c.height !== v.O.h) { this.c.width = v.O.w; this.c.height = v.O.h; }
      const pr = this.P.fin; gl.useProgram(pr);
      this.target(null, v.O.w, v.O.h);
      const T = this.T;
      [['tex', T.src], ['texB1', T.b1], ['texB2', T.b2], ['texL', T.L], ['texLB', T.LB], ['texGlow', T.glow], ['texHal', T.hal], ['texRay', T.ray], ['texCurve', this.curveOn ? T.curve : T.one]].forEach(([n, t], i) => this.bindTex(pr, i, n, t));
      const U4 = (n, a, b, c, d) => gl.uniform4f(this.u(pr, n), a, b, c, d), U1 = (n, a) => gl.uniform1f(this.u(pr, n), a);
      U4('uO', v.O.x, v.O.y, v.O.w, v.O.h); U4('uI', v.I.x, v.I.y, v.I.w, v.I.h); U4('uT', v.T.x, v.T.y, v.T.w, v.T.h);
      const f = v.frame || [0, 0, 0, 0], f2 = v.frame2 || [0, 0, 0];
      U4('uFrame', f[0], f[1], f[2], f[3]); gl.uniform3f(this.u(pr, 'uFill2'), f2[0], f2[1], f2[2]); gl.uniform2f(this.u(pr, 'uFF'), v.FW || v.O.w, v.FH || v.O.h);
      U1('uS', v.s); U1('uLong', v.long); U1('uSharpR', rr.b1); U1('uHd', v.hd || 0); U1('uRad', v.radius || 0); U1('uFill', v.fill || 0); U1('uFillAng', v.fillAng || 0);
      for (const k of SHADER_FLOATS) U1(k, p[k] || 0);
      U1('blurOn', rr.b2 ? 1 : 0); U1('uCurveOn', this.curveOn || 0);
      const v3 = (n, a) => gl.uniform3f(this.u(pr, n), a[0], a[1], a[2]);
      v3('shTint', p.shTint || [0, 0, 0]); v3('hiTint', p.hiTint || [0, 0, 0]); v3('uAir', p.air || [0.85, 0.85, 0.85]);
      gl.uniform3fv(this.u(pr, 'uHsl[0]'), new Float32Array(p.hsl || 24));
      v3('gSh', p.gSh || [0, 0, 0]); v3('gMid', p.gMid || [0, 0, 0]); v3('gHi', p.gHi || [0, 0, 0]);
      const pts = (p.points || []).slice(0, 8), P4 = new Float32Array(32), A4 = new Float32Array(32), C3 = new Float32Array(24);
      pts.forEach((q, i) => { P4.set([q.fx * v.long, q.fy * v.long, Math.max(4, q.r * v.long), q.st || 0], i * 4); A4.set([q.b || 0, q.c || 0, q.s || 0, q.w || 0], i * 4); C3.set(q.col || [0.5, 0.5, 0.5], i * 3); });
      gl.uniform4fv(this.u(pr, 'uPt[0]'), P4); gl.uniform4fv(this.u(pr, 'uPtA[0]'), A4); gl.uniform3fv(this.u(pr, 'uPtC[0]'), C3); U1('uNP', pts.length);
      const sh = p.shine || { k: 0 }; U4('uShine', sh.k || 0, sh.warm || 0, 0, 0);
      const ry = p.ray || { k: 0 }; U4('uRayP', ry.k || 0, 0, 0, 0); v3('uRayC', ry.col || [1, 0.95, 0.8]);
      const am = p.amb || { k: 0 }; U4('uAmb', am.x || 0.5, am.y || 0.3, 0.1 + (am.size || 0.5) * 0.5, am.k || 0); v3('uAmbC', am.col || [1, 0.85, 0.6]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      this.draw();
    }

    // Перспектива: рисует участок outW×outH из картинки img (её px → px исходника масштабом k) через Gi.
    // Gi — 3×3 (по строкам): px вывода → px картинки. Возвращает this.c (скопируйте сразу).
    warp(img, Gi, outW, outH) {
      const gl = this.gl, pr = this.P.warp; gl.useProgram(pr);
      this.upload('warp', img);
      if (this.c.width !== outW || this.c.height !== outH) { this.c.width = outW; this.c.height = outH; }
      this.target(null, outW, outH);
      this.bindTex(pr, 0, 'tex', this.T.warp);
      gl.uniform2f(this.u(pr, 'uOut'), outW, outH); gl.uniform2f(this.u(pr, 'uImg'), img.width, img.height);
      // mat3 в GLSL — по столбцам
      gl.uniformMatrix3fv(this.u(pr, 'uGi'), false, new Float32Array([Gi[0], Gi[3], Gi[6], Gi[1], Gi[4], Gi[7], Gi[2], Gi[5], Gi[8]]));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.draw();
      return this.c;
    }
    // Запас по краю тайла (px в масштабе s): резкость/размытие/дисторсия/аберрация
    static margin(p, long, s, gw, gh) {
      const rr = radii(p || {}, long, s), R = Math.hypot(gw * s, gh * s) / 2;
      return Math.ceil(Math.max(rr.b1 * 1.6, rr.b2 * 1.6) + Math.abs((p && p.distortion) || 0) * R + Math.abs((p && p.ca) || 0) * 0.004 * R) + 3;
    }
  }

  // ===== Фильтры (пресеты параметров; LUT — этап 3) =====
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

  const hex2f = (h) => { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

  // Кривые: монотонный кубический сплайн по точкам [[x,y],...] (0..1) → таблица 256
  function curveTable(pts) {
    const P = (pts && pts.length >= 2 ? pts : [[0, 0], [1, 1]]).slice().sort((a, b) => a[0] - b[0]);
    const n = P.length, xs = P.map((q) => q[0]), ys = P.map((q) => q[1]), d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) { if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
    const out = new Float32Array(256);
    for (let k = 0; k < 256; k++) {
      const x = k / 255; let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
      if (x <= xs[0]) { out[k] = ys[0]; continue; } if (x >= xs[n - 1]) { out[k] = ys[n - 1]; continue; }
      const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      out[k] = Math.min(1, Math.max(0, (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]));
    }
    return out;
  }
  const isIdentityCurve = (pts) => !pts || pts.length < 2 || (pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 1 && pts[1][1] === 1);
  function curveLUT(cv) {
    if (!cv || (isIdentityCurve(cv.rgb) && isIdentityCurve(cv.r) && isIdentityCurve(cv.g) && isIdentityCurve(cv.b))) return null;
    const m = curveTable(cv.rgb), r = curveTable(cv.r), g = curveTable(cv.g), b = curveTable(cv.b), out = new Uint8Array(1024);
    const at = (t, x) => t[Math.round(Math.min(1, Math.max(0, x)) * 255)];
    for (let k = 0; k < 256; k++) { out[k * 4] = at(m, at(r, k / 255)) * 255; out[k * 4 + 1] = at(m, at(g, k / 255)) * 255; out[k * 4 + 2] = at(m, at(b, k / 255)) * 255; out[k * 4 + 3] = 255; }
    return out;
  }

  // Итоговые параметры для шейдера из doc.color. info — геометрия (для точек выборочной коррекции).
  function colorParams(color, info, src) {
    color = color || {};
    const adj = color.adj || {}, f = FILTERS.find((x) => x.id === (color.filter && color.filter.id)), k = color.filter ? color.filter.k : 1, out = {};
    for (const key of KEYS) out[key] = (adj[key] || 0) + (f && f.p[key] != null ? f.p[key] * k : 0);
    // умная коррекция — добавки к параметрам
    const sm = color.smart; if (sm && sm.d) for (const key in sm.d) out[key] = (out[key] || 0) + sm.d[key] * (sm.k == null ? 1 : sm.k);
    // быстрая правка (экран после выбора фото)
    const q = color.quick || {};
    if (q.auto && q.autoD) for (const key in q.autoD) out[key] = (out[key] || 0) + q.autoD[key] * q.auto;
    if (q.haze) out.dehaze += 0.55 * q.haze;
    if (q.bright) { out.exposure += 0.22 * q.bright; out.shadows += 0.25 * q.bright; out.highlights -= 0.08 * q.bright; }
    if (q.vivid) { out.vibrance += 0.5 * q.vivid; out.saturation += 0.1 * q.vivid; }
    // «Свежесть» и «Выцветшая плёнка» раскладываются в базовые ручки
    const fr = out.fresh || 0; if (fr) { out.warmth -= 0.12 * fr; out.exposure += 0.06 * fr; out.vibrance += 0.25 * fr; out.shadows += 0.12 * fr; out.contrast -= 0.05 * fr; }
    const ff = out.fadedFilm || 0; if (ff > 0) { out.fade += 0.45 * ff; out.highlights -= 0.2 * ff; out.saturation -= 0.18 * ff; out.grain += 0.15 * ff; out.splitAmt += ff; }
    out.shTint = (f && f.p.shTint) || (ff > 0 ? [-0.02, 0.02, 0.05] : null); out.hiTint = (f && f.p.hiTint) || (ff > 0 ? [0.06, 0.03, -0.03] : null);
    if (ff > 0 && f && f.p.splitAmt) out.splitAmt = Math.max(out.splitAmt, 1);
    // HSL
    const hsl = new Float32Array(24); HSL_KEYS.forEach((key, i) => { const v = (color.hsl && color.hsl[key]) || [0, 0, 0]; hsl.set(v, i * 3); }); out.hsl = hsl;
    // цветокоррекция
    const g = color.grade || {}; const gv = (z) => (z ? [z.h || 0, z.s || 0, z.l || 0] : [0, 0, 0]);
    out.gSh = gv(g.sh); out.gMid = gv(g.mid); out.gHi = gv(g.hi);
    // точки выборочной коррекции: координаты исходника → доли длинной стороны кадра G (полный размер)
    out.points = [];
    if (color.points && info && src) {
      const long = Math.max(info.gw, info.gh);
      for (const q of color.points) {
        const [x, y] = PXGeom.P3.apply(info.F, q.x * src.w, q.y * src.h);
        out.points.push({ fx: x / long, fy: y / long, r: q.r, b: q.b, c: q.c, s: q.s, w: q.w, st: q.st, col: q.col });
      }
    }
    out.shine = color.shine && color.shine.k > 0 ? color.shine : null;
    out.ray = color.ray && color.ray.k > 0 ? Object.assign({ col: color.ray.color ? hex2f(color.ray.color) : [1, 0.95, 0.8] }, color.ray) : null;
    out.amb = color.amb && color.amb.k > 0 ? Object.assign({}, color.amb, { col: color.amb.color ? hex2f(color.amb.color) : [1, 0.85, 0.6] }) : null;
    out.air = color.air || [0.85, 0.85, 0.85];
    out.curve = curveLUT(color.curves);
    return out;
  }

  window.PX = window.PX || {};
  PX.GL = { Engine, Renderer: Engine, FILTERS, KEYS, HSL_KEYS, colorParams, hex2f, curveTable, curveLUT, radii };
})();
