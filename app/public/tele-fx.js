// Efeitos de vídeo da teleconsulta: filtros (pele suave, maquiagem discreta, câmera profissional) e fundo
// (desfocado ou imagem). Tudo roda no próprio aparelho: câmera → WebGL → nova faixa de vídeo (canvas.captureStream).
// O recorte da pessoa usa o modelo MediaPipe Selfie Segmentation (Apache-2.0), servido pelo próprio sistema e
// carregado só quando um efeito precisa dele (fundo ou câmera profissional).
(() => {
  const SEG = '/static/vendor/selfie/';
  const MAXSIDE = 960; // processa até 960 px no lado maior (bom para HD e leve para o aparelho)
  const FPS = 30;
  const VS = 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
  // desfoque separável (gaussiano de 9 pontos)
  const BLUR = `precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec2 d;
void main(){vec4 c=texture2D(t,v)*.227027;
c+=(texture2D(t,v+d)+texture2D(t,v-d))*.1945946;c+=(texture2D(t,v+2.*d)+texture2D(t,v-2.*d))*.1216216;
c+=(texture2D(t,v+3.*d)+texture2D(t,v-3.*d))*.054054;c+=(texture2D(t,v+4.*d)+texture2D(t,v-4.*d))*.016216;gl_FragColor=c;}`;
  const FS = `precision mediump float;varying vec2 v;
uniform sampler2D uF,uB,uM,uI;uniform vec2 uPx;uniform float uS,uSkin,uMake,uPro,uMode,uHasM,uBlurAmt;uniform vec4 uIc;
float lu(vec3 c){return dot(c,vec3(.299,.587,.114));}
float skinOf(vec3 c){float y=lu(c);float cb=(c.b-y)*.564+.5;float cr=(c.r-y)*.713+.5;
 return smoothstep(.505,.54,cr)*(1.-smoothstep(.66,.70,cr))*smoothstep(.28,.31,cb)*(1.-smoothstep(.49,.52,cb))*smoothstep(.12,.22,y);}
vec3 smoothSkin(vec3 c){vec3 acc=c;float w=1.;
 for(int i=0;i<16;i++){float a=float(i)*.3927;float r=(mod(float(i),2.)<.5?2.:4.5)*uS;
  vec3 s=texture2D(uF,v+vec2(cos(a),sin(a))*r*uPx).rgb;vec3 e=s-c;float k=exp(-dot(e,e)*60.);acc+=s*k;w+=k;}
 return acc/w;}
void main(){
 vec3 c=texture2D(uF,v).rgb;
 float sk=(uSkin+uMake>0.)?skinOf(c):0.;
 if(uSkin>0.){vec3 sm=smoothSkin(c);c=mix(c,sm,.8*sk);c+=.018*sk;}
 if(uMake>0.){
  float y=lu(c);vec3 g=vec3(y);
  c=mix(g,c,1.+.12*sk);                        // cor viva na pele
  c+=vec3(.022,.004,-.012)*sk;                  // tom levemente quente (blush)
  c=mix(c,sqrt(max(c,0.)),.07*sk);              // brilho suave
  float cr=(c.r-lu(c))*.713+.5;float lips=smoothstep(.6,.66,cr)*(1.-smoothstep(.5,.62,lu(c)))*sk;
  c=mix(vec3(lu(c)),c,1.+.25*lips);c.r+=.015*lips; // lábios um pouco mais definidos
 }
 if(uPro>0.){
  c=mix(c,c*c*(3.-2.*c),.32);                   // contraste em curva S
  float mx=max(c.r,max(c.g,c.b));float mn=min(c.r,min(c.g,c.b));
  c=mix(vec3(lu(c)),c,1.+.3*(1.-(mx-mn)));      // vibração (realça cores apagadas)
  c*=vec3(1.02,1.,.97);                         // tom quente de estúdio
  float dd=distance(v,vec2(.5));c*=1.-.22*smoothstep(.38,.85,dd); // vinheta
 }
 float m=uHasM>0.?smoothstep(.35,.75,texture2D(uM,v).a):1.;
 if(uMode>.5&&uMode<1.5){c=mix(texture2D(uB,v).rgb,c,m);}
 else if(uMode>1.5){vec2 q=(v-.5)*uIc.xy+.5;c=mix(texture2D(uI,q).rgb,c,m);}
 else if(uPro>0.&&uHasM>0.){c=mix(mix(c,texture2D(uB,v).rgb,uBlurAmt),c,m);} // fundo levemente desfocado (efeito de lente)
 gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;

  let segP = null; let segOwner = null;
  const loadScript = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('script')); document.head.append(s); });
  function segmenter() {
    if (!segP) {
      segP = loadScript(`${SEG}selfie_segmentation.js`).then(async () => {
        const s = new window.SelfieSegmentation({ locateFile: (f) => SEG + f });
        s.setOptions({ modelSelection: 1, selfieMode: false });
        s.onResults((r) => segOwner?.(r));
        await s.initialize();
        return s;
      });
      segP.catch(() => { segP = null; });
    }
    return segP;
  }

  function supported() {
    try { const c = document.createElement('canvas'); return !!(c.captureStream && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch { return false; }
  }

  function create({ onError = () => {}, onInfo = () => {} } = {}) {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: false, antialias: false, alpha: false });
    if (!gl) throw new Error('webgl');
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.autoplay = true;
    // fora da tela, mas no documento (o Safari só toca vídeo que está na página)
    video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.append(video);
    let opts = { skin: false, makeup: false, pro: false, bg: 'none', img: '' };
    let out = null; let raw = null; let stopped = false; let tick = null; let worker = null; let timer = null;
    let hasMask = false; let segBusy = false; let segNext = 0; let seg = null; let segWanted = false; let imgReady = false; let imgAspect = 16 / 9; let imgUrl = '';
    let W = 0; let H = 0; let lost = false;

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const prog = (fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link'); return p; };
    const pMain = prog(FS); const pBlur = prog(BLUR);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); return t; };
    const tF = tex(); const tM = tex(); const tI = tex();
    // dois quadros pequenos (1/4 do tamanho) para o desfoque do fundo
    const fbo = () => { const t = tex(); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f, w: 1, h: 1 }; };
    const fA = fbo(); const fB = fbo();
    const sizeFbo = (o, w, h) => { o.w = w; o.h = h; gl.bindTexture(gl.TEXTURE_2D, o.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); };
    const U = {}; const uni = (p, n) => (U[n] ??= gl.getUniformLocation(p, n));
    const Ub = {}; const ub = (n) => (Ub[n] ??= gl.getUniformLocation(pBlur, n));

    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; onError('O aparelho interrompeu os efeitos de vídeo. A câmera voltou ao normal.'); });

    const needSeg = () => opts.bg !== 'none' || opts.pro;
    const needBlur = () => opts.bg === 'blur' || (opts.pro && opts.bg === 'none' && hasMask);

    function resize() {
      const vw = video.videoWidth; const vh = video.videoHeight; if (!vw || !vh) return false;
      const k = Math.min(1, MAXSIDE / Math.max(vw, vh)); const w = Math.round(vw * k / 2) * 2; const h = Math.round(vh * k / 2) * 2;
      if (w !== W || h !== H) { W = w; H = h; cv.width = w; cv.height = h; const bw = Math.max(2, Math.round(w / 4)); const bh = Math.max(2, Math.round(h / 4)); sizeFbo(fA, bw, bh); sizeFbo(fB, bw, bh); }
      return true;
    }
    function blurPass() {
      gl.useProgram(pBlur); gl.uniform1i(ub('t'), 0); gl.activeTexture(gl.TEXTURE0);
      const st = opts.bg === 'blur' ? 1.6 : 1.1;
      // horizontal: do quadro inteiro para o pequeno; vertical: do pequeno para o outro
      gl.bindFramebuffer(gl.FRAMEBUFFER, fA.f); gl.viewport(0, 0, fA.w, fA.h); gl.bindTexture(gl.TEXTURE_2D, tF);
      gl.uniform2f(ub('d'), st / fA.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fB.f); gl.bindTexture(gl.TEXTURE_2D, fA.t);
      gl.uniform2f(ub('d'), 0, st / fB.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (opts.bg === 'blur') { // fundo bem desfocado: mais uma volta
        gl.bindFramebuffer(gl.FRAMEBUFFER, fA.f); gl.bindTexture(gl.TEXTURE_2D, fB.t); gl.uniform2f(ub('d'), st / fA.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fB.f); gl.bindTexture(gl.TEXTURE_2D, fA.t); gl.uniform2f(ub('d'), 0, st / fB.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    // ritmo adaptativo: se um quadro demora, o próximo espera (a página e a chamada nunca ficam travadas)
    let nextAt = 0; let avg = 0; let slowWarned = false;
    function frame() {
      const t0 = performance.now(); if (t0 < nextAt) return;
      draw();
      const dt = performance.now() - t0; avg = avg ? avg * 0.9 + dt * 0.1 : dt;
      nextAt = performance.now() + Math.max(0, dt * 0.8);
      if (!slowWarned && avg > 60) { slowWarned = true; onInfo('Este aparelho está lento para os efeitos: o vídeo pode ficar menos fluido. Se precisar, desligue algum filtro.'); }
    }
    function draw() {
      if (stopped || lost || !out || out.readyState === 'ended') return;
      if (!out.enabled || video.readyState < 2) return;
      if (!resize()) return;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tF);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video); } catch { return; }
      // recorte da pessoa: até ~15 vezes por segundo; se o aparelho demora, espera mais (o último recorte continua valendo)
      const now = performance.now();
      if (needSeg() && seg && !segBusy && now >= segNext) { segBusy = true; const t0 = now; seg.send({ image: video }).catch(() => {}).finally(() => { segBusy = false; const dt = performance.now() - t0; segNext = performance.now() + Math.max(66, dt * 2); }); }
      const blur = needBlur(); if (blur) blurPass();
      gl.useProgram(pMain); gl.viewport(0, 0, W, H);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tF); gl.uniform1i(uni(pMain, 'uF'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fB.t); gl.uniform1i(uni(pMain, 'uB'), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tM); gl.uniform1i(uni(pMain, 'uM'), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tI); gl.uniform1i(uni(pMain, 'uI'), 3);
      gl.uniform2f(uni(pMain, 'uPx'), 1 / W, 1 / H);
      gl.uniform1f(uni(pMain, 'uS'), Math.max(0.6, Math.max(W, H) / 960));
      gl.uniform1f(uni(pMain, 'uSkin'), opts.skin ? 1 : 0);
      gl.uniform1f(uni(pMain, 'uMake'), opts.makeup ? 1 : 0);
      gl.uniform1f(uni(pMain, 'uPro'), opts.pro ? 1 : 0);
      const mode = opts.bg === 'blur' ? 1 : opts.bg !== 'none' && imgReady ? 2 : 0;
      gl.uniform1f(uni(pMain, 'uMode'), mode);
      gl.uniform1f(uni(pMain, 'uHasM'), hasMask && needSeg() ? 1 : 0);
      gl.uniform1f(uni(pMain, 'uBlurAmt'), 0.75);
      // imagem de fundo "cobrindo" o quadro sem distorcer
      const ca = W / H; gl.uniform4f(uni(pMain, 'uIc'), imgAspect > ca ? ca / imgAspect : 1, imgAspect > ca ? 1 : imgAspect / ca, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function onSeg(r) {
      if (stopped || lost || !r?.segmentationMask) return;
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tM);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.segmentationMask); hasMask = true; } catch { /* quadro perdido */ }
    }
    async function ensureSeg() {
      if (!needSeg() || seg || segWanted) return;
      segWanted = true; onInfo('Carregando o recorte da pessoa…');
      try { seg = await segmenter(); segOwner = onSeg; onInfo(''); } catch { segWanted = false; onError('Não foi possível carregar o recorte do fundo neste aparelho.'); }
    }
    function loadImg(url) {
      if (!url || url === imgUrl) return; imgUrl = url; imgReady = false;
      const im = new Image(); im.decoding = 'async';
      im.onload = () => { if (stopped || imgUrl !== url) return; imgAspect = im.naturalWidth / im.naturalHeight || 16 / 9; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tI); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); imgReady = true; };
      im.onerror = () => { if (imgUrl === url) { imgUrl = ''; onError('Não foi possível abrir a imagem de fundo.'); } };
      im.src = url;
    }
    function startClock() {
      try { worker = new Worker('/static/tele-tick.js'); worker.onmessage = frame; worker.postMessage(Math.round(1000 / FPS)); }
      catch { worker = null; timer = setInterval(frame, Math.round(1000 / FPS)); }
    }
    function setSource(track) {
      raw = track; video.srcObject = new MediaStream([track]); video.play().catch(() => {});
    }
    async function start(track, o) {
      set(o); setSource(track);
      await new Promise((ok) => { if (video.readyState >= 2) ok(); else { const t = setTimeout(ok, 4000); video.addEventListener('loadeddata', () => { clearTimeout(t); ok(); }, { once: true }); } });
      resize(); draw();
      const s = cv.captureStream(FPS); out = s.getVideoTracks()[0];
      try { out.contentHint = 'motion'; } catch { /* ok */ }
      startClock();
      return out;
    }
    function set(o = {}) {
      opts = { ...opts, ...o };
      if (opts.bg !== 'none' && opts.bg !== 'blur') loadImg(opts.img); else { imgUrl = ''; imgReady = false; }
      ensureSeg();
    }
    function stop() {
      stopped = true; if (segOwner === onSeg) segOwner = null;
      try { worker?.postMessage(0); worker?.terminate(); } catch { /* ok */ }
      clearInterval(timer); try { out?.stop(); } catch { /* ok */ }
      video.srcObject = null; video.remove();
      try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ok */ }
    }
    return { start, set, setSource, stop, get raw() { return raw; }, get out() { return out; } };
  }

  // Reduz e converte a imagem escolhida (WebP; no Safari antigo, JPEG). Devolve um Blob.
  async function shrink(file, max = 1600, quality = 0.85) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      let b = await new Promise((ok) => c.toBlob(ok, 'image/webp', quality));
      if (!b || b.type !== 'image/webp') b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', quality));
      return b;
    } finally { URL.revokeObjectURL(url); }
  }

  window.TeleFX = { supported, create, shrink };
})();
