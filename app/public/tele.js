const teleAsk = (m, o = {}) => (window.MZConfirm ? window.MZConfirm(m, { simple: true, ...o }) : Promise.resolve(window.confirm(m))); // confirmação no visual do sistema
// Sala de teleconsulta: vídeo ponto a ponto (WebRTC) com sinalização pelo servidor (SSE + POST).
// A profissional ("pro") inicia a chamada quando as duas pessoas estão na sala; o paciente ("pac") responde.
(() => {
  const root = document.querySelector('[data-tele]');
  if (!root) return;
  const cfg = JSON.parse(document.getElementById('tele-cfg').textContent);
  const $ = (s) => root.querySelector(s);
  const local = $('[data-local]'); const remote = $('[data-remote]'); const statusEl = $('[data-status]');
  const wait = $('[data-wait]'); const waitT = $('[data-wait-t]'); const joinBtn = $('[data-join]'); const bar = $('[data-bar]');
  const meter = $('[data-meter]'); const q = $('[data-quality]');
  let dc = null; const seen = new Set(); let admitTimer = null; let titleTimer = null; const title0 = document.title; let muted = false;
  let stream = null; let pc = null; let es = null; let pending = []; let screen = null; let ended = false; let joined = false; let statsTimer = null; let audioCtx = null;
  const setStatus = (t, cls = '') => { statusEl.textContent = t; statusEl.className = `tele-status ${cls}`; };
  const showWait = (t) => { if (t) waitT.textContent = t; wait.hidden = false; };
  // envio em ordem: a oferta sempre chega antes dos candidatos de rede (ICE) que dependem dela
  let chain = Promise.resolve();
  const send1 = (msg) => fetch(cfg.sigUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(msg) }).catch(() => {});
  const post = (msg) => { chain = chain.then(() => send1(msg)); return chain; };
  let fails = 0;

  // Câmera e microfone: diz o motivo exato quando falha (permissão negada, em uso por outro app, sem aparelho,
  // navegador de dentro de outro app) e como resolver em cada aparelho. Se nada funcionar, dá para entrar só vendo e ouvindo.
  const UA = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(UA);
  const isApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; // app instalado (PWA)
  // Tela cheia da sala inteira (vídeos, jogo e botões). Usa a API padrão ou a do Safari (webkit); no iPhone, que não
  // tem tela cheia para páginas, ocupa a janela toda ("tela cheia" da própria página) e esconde o resto.
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fullOn = () => !!fsEl() || root.classList.contains('tele-max');
  function paintFull() {
    const on = fullOn(); root.classList.toggle('tele-full', on);
    root.querySelectorAll('[data-full]').forEach((x) => { x.classList.toggle('on', on); x.title = on ? 'Sair da tela cheia' : 'Tela cheia'; const sp = x.querySelector('span'); if (sp) sp.textContent = on ? 'Sair da tela cheia' : 'Tela cheia'; });
  }
  function pseudoFull(on) { root.classList.toggle('tele-max', on); document.documentElement.classList.toggle('tele-max-doc', on); if (on) window.scrollTo(0, 1); paintFull(); }
  async function toggleFull() {
    if (root.classList.contains('tele-max')) { pseudoFull(false); return; }
    if (fsEl()) { try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch { /* ok */ } return; }
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req) {
      try { await req.call(root, { navigationUI: 'hide' }); } catch { /* cai no modo da página */ }
      for (let i = 0; i < 8 && !fsEl(); i++) await new Promise((r) => setTimeout(r, 50)); // o Safari entra depois do clique
      if (fsEl()) return;
    }
    pseudoFull(true);
  }
  // Enquanto a outra pessoa não está na chamada, a própria câmera ocupa a sala (dá para se ver em tela cheia) e o aviso vira um cartão
  const solo = () => root.classList.toggle('tele-solo', !wait.hidden && !root.classList.contains('tele-ended'));
  new MutationObserver(solo).observe(wait, { attributes: true, attributeFilter: ['hidden'] }); new MutationObserver(solo).observe(root, { attributes: true, attributeFilter: ['class'] }); solo();
  document.addEventListener('fullscreenchange', paintFull); document.addEventListener('webkitfullscreenchange', paintFull);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('tele-max')) pseudoFull(false); });
  const inApp = /Instagram|FBAN|FBAV|Line\/|; wv\)|WhatsApp/i.test(UA); // navegador de dentro de outro app
  let noMedia = false; let mediaErr = null;
  function howToAllow() {
    if (inApp) return 'Este link abriu dentro de outro aplicativo, que não libera a câmera. Toque nos três pontinhos (⋮ ou …) e escolha “Abrir no navegador” (Chrome ou Safari).';
    if (isIOS) return isApp ? 'No iPhone: abra Ajustes → Mentez (ou Safari) → Câmera e Microfone → Permitir. Depois volte e toque em “Tentar de novo”.'
      : 'No iPhone: toque em “aA” na barra de endereço → Ajustes do Site → Câmera e Microfone → Permitir. Depois toque em “Tentar de novo”.';
    if (isAndroid) return isApp ? 'No app instalado: toque e segure o ícone da Mentez → Informações do app → Permissões → libere Câmera e Microfone. Se não aparecer, faça o mesmo no app do Chrome. Depois toque em “Tentar de novo”.'
      : 'No Chrome: toque no ícone ao lado do endereço (cadeado ou ⚙) → Permissões → libere Câmera e Microfone. Se o Chrome nunca perguntar, libere em Configurações do Android → Apps → Chrome → Permissões. Depois toque em “Tentar de novo”.';
    return 'Clique no cadeado ao lado do endereço → libere Câmera e Microfone. Depois clique em “Tentar de novo”.';
  }
  function mediaHelp(e) {
    const n = e?.name || '';
    if (!navigator.mediaDevices?.getUserMedia) return ['Navegador sem acesso à câmera', inApp ? howToAllow() : 'Este navegador não permite chamada de vídeo. Abra o link no Chrome (Android) ou no Safari (iPhone).'];
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return ['Câmera e microfone sem permissão', howToAllow()];
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return ['Câmera ou microfone em uso', 'A câmera ou o microfone está sendo usado por outro aplicativo ou outra aba (WhatsApp, Meet, outra chamada, outra aba desta sala). Feche o outro e toque em “Tentar de novo”. Atenção: no mesmo celular, só uma pessoa pode usar a câmera por vez.'];
    if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return ['Câmera ou microfone não encontrados', 'Não achamos câmera ou microfone neste aparelho. Conecte um fone com microfone ou use outro aparelho.'];
    return ['Não foi possível ligar a câmera', `${howToAllow()} (erro: ${n || 'desconhecido'})`];
  }
  function showMediaHelp(e) {
    const [title, text] = mediaHelp(e);
    setStatus(title, 'bad');
    showWait(text);
    let box = $('[data-media-help]');
    if (!box) { box = document.createElement('div'); box.className = 'tele-mhelp'; box.dataset.mediaHelp = ''; waitT.after(box); }
    box.innerHTML = '<button type="button" class="btn ghost" data-media-retry>Tentar de novo</button>' + (cfg.role !== 'test' ? '<button type="button" class="btn ghost" data-media-skip>Entrar sem câmera e microfone</button>' : '');
    box.hidden = false;
  }
  // só a câmera ou só o microfone funcionou: explica o motivo e como liberar o que faltou
  async function showPartialHelp(kind, err) {
    const n = err?.name || ''; const what = kind === 'mic' ? 'microfone' : 'câmera';
    let perm = ''; try { perm = (await navigator.permissions.query({ name: kind === 'mic' ? 'microphone' : 'camera' })).state; } catch { /* navegador sem a consulta */ }
    let text;
    if (perm === 'denied' || n === 'NotAllowedError' || n === 'SecurityError') {
      text = `O ${what} está bloqueado para este site, por isso o navegador não pergunta de novo. ${isIOS ? `No iPhone: toque em “aA” na barra de endereço → Ajustes do Site → ${kind === 'mic' ? 'Microfone' : 'Câmera'} → Permitir.`
        : isAndroid ? `No Chrome: toque no ícone ao lado do endereço (cadeado ou ⚙) → Permissões → ${kind === 'mic' ? 'Microfone' : 'Câmera'} → Permitir. Se não aparecer, libere em Configurações do Android → Apps → Chrome → Permissões → ${kind === 'mic' ? 'Microfone' : 'Câmera'}.`
          : `Clique no cadeado ao lado do endereço e libere o ${what}.`} Depois toque em “Ligar o ${what}”.`;
    } else if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') text = `O ${what} está sendo usado por outro aplicativo ou outra aba (uma ligação, WhatsApp, Meet ou outra aba desta sala). Feche o outro e toque em “Ligar o ${what}”.`;
    else if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') text = kind === 'mic' ? 'Não achamos um microfone neste aparelho. Conecte um fone com microfone e toque em “Ligar o microfone”.' : 'Não achamos uma câmera neste aparelho.';
    else text = `O ${what} não ligou${n ? ` (erro: ${n})` : ''}. Toque em “Ligar o ${what}” para tentar de novo.`;
    if (kind === 'mic') text += ' Sem o microfone, a outra pessoa não ouve você.';
    let box = $('[data-media-help]');
    if (!box) { box = document.createElement('div'); box.className = 'tele-mhelp'; box.dataset.mediaHelp = ''; waitT.after(box); }
    box.innerHTML = `<p class="tele-mhelp-t">⚠️ ${text}</p><button type="button" class="btn" data-media-retry>${joined ? 'Recarregar e ligar o ' : 'Ligar o '}${what}</button><button type="button" class="btn ghost" data-media-hide>Continuar sem ${kind === 'mic' ? 'o microfone' : 'a câmera'}</button>`;
    box.hidden = false;
  }
  async function startMedia() {
    if (stream) return stream;
    mediaErr = null;
    if (!navigator.mediaDevices?.getUserMedia) { mediaErr = { name: 'NoMediaDevices' }; showMediaHelp(mediaErr); throw mediaErr; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      mediaErr = e;
      // câmera falhou: tenta só o microfone; depois só a câmera
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); setStatus('Sem câmera: só áudio', 'warn'); showPartialHelp('cam', e); } catch (e2) {
        try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }); setStatus('Sem microfone: só vídeo', 'warn'); showPartialHelp('mic', e2); return afterMedia(); } catch {
          showMediaHelp(e2.name === 'NotAllowedError' ? e2 : e);
          throw e;
        }
      }
    }
    if (stream.getAudioTracks().length && stream.getVideoTracks().length) $('[data-media-help]')?.setAttribute('hidden', '');
    return afterMedia();
  }
  function afterMedia() {
    local.srcObject = stream;
    levelMeter(stream);
    paintFacing(); camButtons();
    if (fxWant()) applyFx();
    return stream;
  }
  // ---------- trocar de câmera (frontal/traseira no celular; outra webcam no computador) ----------
  const paintFacing = () => { const f = (fxRaw || stream?.getVideoTracks()[0])?.getSettings?.().facingMode; if (f === 'environment') root.dataset.facing = 'environment'; else delete root.dataset.facing; };
  async function videoInputs() { try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch { return []; } }
  async function camButtons() {
    const fb = $('[data-flip]'); if (fb) fb.hidden = !(stream?.getVideoTracks().length && (await videoInputs()).length > 1);
    const sb = $('[data-screen]'); if (sb) sb.hidden = !(navigator.mediaDevices?.getDisplayMedia && cfg.role !== 'test'); // celulares não compartilham tela pelo navegador
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', () => camButtons());
  const videoSender = () => pc?.getSenders().find((s) => s.track?.kind === 'video');
  async function flipCam(btn) {
    const cur = fxRaw || stream?.getVideoTracks()[0]; if (!cur) return;
    const cams = await videoInputs(); if (cams.length < 2) return;
    const set = cur.getSettings?.() || {}; const on = (stream.getVideoTracks()[0] || cur).enabled;
    const idx = cams.findIndex((d) => d.deviceId === set.deviceId);
    const tries = [];
    if (set.facingMode) tries.push({ facingMode: { exact: set.facingMode === 'environment' ? 'user' : 'environment' } });
    tries.push({ deviceId: { exact: cams[(idx + 1) % cams.length].deviceId } });
    btn.disabled = true;
    cur.stop(); // no celular, só uma câmera abre por vez
    let nt = null;
    for (const v of tries) { try { nt = (await navigator.mediaDevices.getUserMedia({ video: { ...v, width: { ideal: 1280 }, height: { ideal: 720 } } })).getVideoTracks()[0]; break; } catch { /* tenta a próxima */ } }
    if (!nt) { try { nt = (await navigator.mediaDevices.getUserMedia({ video: set.deviceId ? { deviceId: { exact: set.deviceId } } : { facingMode: 'user' } })).getVideoTracks()[0]; } catch { /* sem câmera */ } }
    btn.disabled = false;
    if (!nt) { setStatus('Não foi possível trocar de câmera', 'warn'); return; }
    if (fx) { fxRaw = nt; fx.setSource(nt); paintFacing(); return; } // com efeitos: só troca a origem, o vídeo enviado continua o mesmo
    nt.enabled = on; stream.removeTrack(cur); stream.addTrack(nt);
    if (!screen) { const s = videoSender(); if (s) await s.replaceTrack(nt).catch(() => {}); local.srcObject = null; local.srcObject = stream; local.play?.().catch(() => {}); }
    paintFacing(); applySaver();
  }
  // ---------- economizar dados: vídeo em 360p, até 20 quadros e ~450 kbps. Vale para o que eu envio e, avisando a outra pessoa,
  // para o que eu recebo (ela passa a enviar no mesmo limite). A escolha fica guardada neste aparelho.
  const SAVER_KEY = `tele-saver-${cfg.role}`;
  let saverMe = (() => { try { const v = localStorage.getItem(SAVER_KEY); if (v === '1' || v === '0') return v === '1'; } catch { /* sem armazenamento */ } return cfg.saver === 'all' || (cfg.saver === 'mobile' && matchMedia('(pointer: coarse)').matches); })();
  let saverPeer = false;
  async function applySaver() {
    const on = saverMe || saverPeer;
    const b = $('[data-saver]'); if (b) { b.classList.toggle('on', saverMe); b.setAttribute('aria-pressed', saverMe ? 'true' : 'false'); b.title = saverMe ? 'Economia de dados ligada: vídeo em qualidade menor. Toque para voltar ao HD.' : saverPeer ? 'A outra pessoa ligou a economia de dados: o vídeo dela vem em qualidade menor.' : 'Economizar dados: vídeo em qualidade menor (bom para 4G)'; }
    const s = videoSender(); if (!s || !s.track) return;
    try {
      const p = s.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      const e = p.encodings[0]; const h = s.track.getSettings?.().height || 720;
      if (on) { e.maxBitrate = screen ? 600000 : 450000; e.maxFramerate = screen ? 10 : 20; e.scaleResolutionDownBy = screen ? 1 : Math.max(1, h / 360); }
      else { delete e.maxBitrate; delete e.maxFramerate; e.scaleResolutionDownBy = 1; }
      await s.setParameters(p);
    } catch { /* navegador sem esse controle: segue em HD */ }
  }
  applySaver();
  // ---------- efeitos de vídeo: filtros (pele, maquiagem, câmera profissional) e fundo (desfocado ou imagem) ----------
  // Processados no próprio aparelho (tele-fx.js). Com efeitos, o vídeo enviado é a imagem tratada; a câmera de verdade fica em fxRaw.
  const FX_KEY = `tele-fx-${cfg.role}`; const FX_IMGS = `tele-fx-imgs-${cfg.role}`;
  const BGS = { consultorio: '/static/img/tele-fundos/consultorio.webp', escritorio: '/static/img/tele-fundos/escritorio.webp', paisagem: '/static/img/tele-fundos/paisagem.webp' };
  let fxSt = { skin: false, makeup: false, pro: false, bg: 'none' };
  try { fxSt = { ...fxSt, ...JSON.parse(localStorage.getItem(FX_KEY) || '{}') }; } catch { /* sem armazenamento */ }
  // a clínica pode desligar filtros e/ou fundo (Configurações → Teleconsulta): o que estiver desligado não é aplicado
  const fxAllow = cfg.fx || { filters: true, bg: true };
  if (!fxAllow.filters) { fxSt.skin = false; fxSt.makeup = false; fxSt.pro = false; }
  if (!fxAllow.bg) fxSt.bg = 'none';
  let fx = null; let fxRaw = null; let fxBusy = null;
  // imagens enviadas: da profissional ficam no servidor (cfg.bgs); do paciente, só neste aparelho
  let myBgs = cfg.bgs ? cfg.bgs.list.slice() : (() => { try { return JSON.parse(localStorage.getItem(FX_IMGS) || '[]').map((u, i) => ({ id: `l${i}`, url: u })); } catch { return []; } })();
  const fxSupported = () => !!window.TeleFX?.supported();
  const fxWant = () => fxSupported() && (fxSt.skin || fxSt.makeup || fxSt.pro || fxSt.bg !== 'none');
  const bgUrl = (k) => BGS[k] || myBgs.find((b) => `u${b.id}` === k)?.url || '';
  const fxOpts = () => ({ ...fxSt, img: bgUrl(fxSt.bg) });
  async function swapSent(t) {
    if (!screen) { const s = videoSender(); if (s) await s.replaceTrack(t).catch(() => {}); local.srcObject = null; local.srcObject = stream; local.play?.().catch(() => {}); }
    applySaver();
  }
  function fxOff(msg) {
    if (!fx) return; const f = fx; const r = fxRaw; fx = null; fxRaw = null;
    const out = stream.getVideoTracks()[0]; if (r) { r.enabled = out ? out.enabled : true; if (out) stream.removeTrack(out); if (r.readyState === 'live') stream.addTrack(r); }
    f.stop(); if (r) swapSent(r);
    if (msg) setStatus(msg, 'warn'); paintFx();
  }
  async function applyFx() {
    if (fxBusy) { await fxBusy; }
    fxBusy = (async () => {
      if (!fxWant()) { fxOff(); return; }
      if (fx) { fx.set(fxOpts()); return; }
      const cur = stream?.getVideoTracks()[0]; if (!cur || cur.readyState !== 'live') return;
      let f; let out;
      try { f = TeleFX.create({ onError: (m) => fxOff(m), onInfo: (m) => fxInfo(m) }); out = await f.start(cur, fxOpts()); }
      catch { try { f?.stop(); } catch { /* ok */ } fxInfo('Este aparelho não conseguiu aplicar os efeitos de vídeo.'); return; }
      fx = f; fxRaw = cur; out.enabled = cur.enabled;
      stream.removeTrack(cur); stream.addTrack(out); await swapSent(out);
    })();
    try { await fxBusy; } finally { fxBusy = null; paintFx(); }
  }
  const fxNote = $('[data-fx-st]')?.textContent || '';
  const fxInfo = (m) => { const el = $('[data-fx-st]'); if (el) el.textContent = m || fxNote; };
  function paintFx() {
    const p = $('[data-fxp]'); if (!p) return;
    p.querySelectorAll('[data-fxf]').forEach((b) => b.setAttribute('aria-pressed', fxSt[b.dataset.fxf] ? 'true' : 'false'));
    const mine = $('[data-fx-mine]');
    if (mine) {
      mine.replaceChildren(...myBgs.map((b, i) => {
        const w = document.createElement('span'); w.className = 'tele-fx-u';
        const bt = document.createElement('button'); bt.type = 'button'; bt.dataset.fxbg = `u${b.id}`; bt.title = 'Usar esta imagem de fundo';
        const im = document.createElement('img'); im.className = 'bgt'; im.alt = ''; im.src = b.url; bt.append(im, document.createTextNode(`Imagem ${i + 1}`));
        const del = document.createElement('button'); del.type = 'button'; del.className = 'tele-fx-del'; del.dataset.fxdel = String(b.id); del.title = 'Remover esta imagem'; del.setAttribute('aria-label', `Remover a imagem ${i + 1}`); del.textContent = '×';
        w.append(bt, del); return w;
      }));
    }
    p.querySelectorAll('[data-fxbg]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.fxbg === fxSt.bg ? 'true' : 'false'));
    const on = fxSt.skin || fxSt.makeup || fxSt.pro || fxSt.bg !== 'none';
    root.querySelectorAll('[data-fx-toggle]').forEach((b) => b.classList.toggle('on', on));
  }
  const fxSave = () => { try { localStorage.setItem(FX_KEY, JSON.stringify(fxSt)); } catch { /* ok */ } };
  function fxPanel(show) {
    const p = $('[data-fxp]'); if (!p) return;
    if (!fxSupported()) { setStatus('Este navegador não aplica efeitos de vídeo. Use o Chrome, o Edge ou o Safari atualizado.', 'warn'); return; }
    p.hidden = show == null ? !p.hidden : !show; if (!p.hidden) paintFx();
  }
  async function fxUpload(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) { fxInfo('Escolha um arquivo de imagem (JPG, PNG ou WebP).'); return; }
    fxInfo('Preparando a imagem…');
    let blob; try { blob = await TeleFX.shrink(file, cfg.bgs ? 1600 : 1280, cfg.bgs ? 0.88 : 0.8); } catch { fxInfo('Não foi possível abrir esta imagem.'); return; }
    if (cfg.bgs) {
      try {
        const r = await fetch(cfg.bgs.up, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type, Accept: 'application/json' }, body: blob });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) { fxInfo(j.error || 'Não foi possível enviar a imagem.'); return; }
        myBgs = j.list; fxSt.bg = `u${j.id}`; fxInfo(`Imagem salva (${j.kb} KB, WebP).`);
      } catch { fxInfo('Sem conexão para enviar a imagem. Tente de novo.'); return; }
    } else {
      const data = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
      let list = []; try { list = JSON.parse(localStorage.getItem(FX_IMGS) || '[]'); } catch { /* ok */ }
      list = [...list, data].slice(-3);
      try { localStorage.setItem(FX_IMGS, JSON.stringify(list)); } catch { list = [data]; try { localStorage.setItem(FX_IMGS, JSON.stringify(list)); } catch { /* sem espaço: usa só agora */ } }
      myBgs = list.map((u, i) => ({ id: `l${i}`, url: u })); fxSt.bg = `u${myBgs[myBgs.length - 1].id}`;
      fxInfo(`Imagem pronta (${Math.max(1, Math.round(blob.size / 1024))} KB). Ela fica só neste aparelho.`);
    }
    fxSave(); paintFx(); applyFx();
  }
  async function fxDelete(id) {
    if (cfg.bgs) {
      try { const r = await fetch(`${cfg.bgs.up}/${encodeURIComponent(id)}/remover`, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } }); const j = await r.json(); if (j.ok) myBgs = j.list; } catch { fxInfo('Não foi possível remover agora.'); return; }
    } else {
      let list = []; try { list = JSON.parse(localStorage.getItem(FX_IMGS) || '[]'); } catch { /* ok */ }
      list.splice(Number(String(id).slice(1)), 1); try { localStorage.setItem(FX_IMGS, JSON.stringify(list)); } catch { /* ok */ }
      myBgs = list.map((u, i) => ({ id: `l${i}`, url: u }));
    }
    if (fxSt.bg === `u${id}` || !bgUrl(fxSt.bg) && !['none', 'blur', 'blur1'].includes(fxSt.bg)) { fxSt.bg = 'none'; fxSave(); applyFx(); }
    paintFx();
  }
  $('[data-fx-file]')?.addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; fxUpload(f); });
  if (!fxSupported()) root.querySelectorAll('[data-fx-toggle]').forEach((b) => { b.hidden = true; });
  if (fxSt.bg.startsWith('u') && !bgUrl(fxSt.bg)) fxSt.bg = 'none';
  paintFx();
  // ---------- compartilhar a tela (profissional e paciente, onde o navegador permite) ----------
  const tellPeer = (msg) => { if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(msg)); return; } catch { /* usa o servidor */ } } if (joined) post(msg); };
  async function shareOff(b) {
    if (!screen) return; const sc = screen; screen = null; sc.getTracks().forEach((t) => t.stop());
    const s = videoSender(); if (s) await s.replaceTrack(stream.getVideoTracks()[0] || null).catch(() => {});
    b?.classList.remove('on'); delete root.dataset.sharing; local.srcObject = stream; tellPeer({ type: 'screen', on: false }); applySaver();
  }
  async function shareOn(b) {
    const s = videoSender(); if (!s) { setStatus('Ligue a câmera para poder compartilhar a tela', 'warn'); return; }
    try { screen = await navigator.mediaDevices.getDisplayMedia({ video: true }); } catch { return; }
    const t = screen.getVideoTracks()[0]; await s.replaceTrack(t); b.classList.add('on'); root.dataset.sharing = '1'; local.srcObject = screen;
    tellPeer({ type: 'screen', on: true }); applySaver();
    t.onended = () => shareOff(b);
  }
  // ---------- vídeo da outra pessoa: preencher a tela ou ver inteiro (celular) ----------
  const FIT_KEY = `tele-fit-${cfg.role}`;
  const fitPref = () => { try { return localStorage.getItem(FIT_KEY); } catch { return null; } };
  root.dataset.vfit = fitPref() || (matchMedia('(pointer: coarse)').matches ? 'fill' : 'fit');
  const paintFit = () => { const fb = $('[data-fit]'); if (!fb) return; const fill = root.dataset.vfit === 'fill'; fb.title = fill ? 'Ver o vídeo inteiro' : 'Preencher a tela'; fb.classList.toggle('on', !fill); };
  paintFit();
  function levelMeter(s) {
    if (!meter || !s.getAudioTracks().length) return;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const an = audioCtx.createAnalyser(); an.fftSize = 512; audioCtx.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); meter.style.width = `${Math.min(100, m * 1.6)}%`; if (!ended) requestAnimationFrame(tick); };
      tick();
    } catch { /* sem medidor */ }
  }

  function newPc(keepPending = false) {
    if (pc) { try { pc.close(); } catch { /* ok */ } }
    if (!keepPending) pending = [];
    pc = new RTCPeerConnection({ iceServers: cfg.ice });
    for (const t of stream.getTracks()) pc.addTrack(t, stream);
    // sem câmera ou microfone: continua recebendo o vídeo e o áudio da outra pessoa
    if (cfg.role === 'pro') { if (!stream.getVideoTracks().length) pc.addTransceiver('video', { direction: 'recvonly' }); if (!stream.getAudioTracks().length) pc.addTransceiver('audio', { direction: 'recvonly' }); }
    // chat direto entre os aparelhos (não depende do servidor); quem liga cria o canal, quem atende recebe
    if (cfg.role === 'pro') useChannel(pc.createDataChannel('chat', { ordered: true }));
    else pc.ondatachannel = (e) => { if (e.channel.label === 'chat') useChannel(e.channel); };
    pc.onicecandidate = (e) => { if (e.candidate) post({ type: 'ice', candidate: e.candidate }); };
    pc.ontrack = (e) => { if (remote.srcObject !== e.streams[0]) { remote.srcObject = e.streams[0]; remote.play?.().catch(() => {}); } const fb = $('[data-fit]'); if (fb) fb.hidden = false; if (typeof aiRemoteConnect === 'function') aiRemoteConnect(); };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') { fails = 0; wait.hidden = true; setStatus('Em sessão', 'ok'); startStats(); clock?.start(); applySaver(); if (saverMe) tellPeer({ type: 'saver', on: true }); }
      else if (st === 'connecting') setStatus('Conectando…');
      else if (st === 'disconnected') setStatus('Conexão instável… tentando reconectar', 'warn');
      else if (st === 'failed') {
        fails++;
        setStatus('Não foi possível conectar', 'bad');
        if (cfg.role === 'pro' && fails <= 3) call(fails > 1); // 1ª: conexão nova; depois: reinício do ICE
        showWait(fails > 2
          ? (cfg.relay ? 'A conexão continua falhando. Tente outra rede (por exemplo, os dados móveis do celular) ou use o link alternativo combinado com a clínica.'
            : 'As redes de vocês bloqueiam a conexão direta. É preciso ligar o servidor de retransmissão (TURN) em Configurações → Teleconsulta. Enquanto isso, use o Google Meet nesta sessão.')
          : 'A conexão falhou. Tentando de novo…');
      }
    };
    return pc;
  }
  async function call(restart = false) {
    if (!pc || !restart) newPc();
    const offer = await pc.createOffer(restart ? { iceRestart: true } : {});
    await pc.setLocalDescription(offer);
    post({ type: 'offer', sdp: pc.localDescription });
  }
  async function onSignal(m) {
    if (m.type === 'hello') {
      if (m.peer) onPeer();
      else if (cfg.role === 'pac') showWait('Você está na sala de espera. A psicóloga já foi avisada e vai autorizar a sua entrada em instantes. Fique nesta página.');
      else if (m.waiting) showAdmit(m.waiting.name);
      else showWait('Aguardando o paciente entrar na sala…');
      setStatus(m.peer ? 'Conectando…' : cfg.role === 'pac' ? 'Na sala de espera' : m.waiting ? 'Paciente aguardando autorização' : 'Aguardando o paciente');
      return;
    }
    if (m.type === 'waiting') { if (cfg.role === 'pro') { showAdmit(m.name); setStatus('Paciente aguardando autorização', 'warn'); } return; }
    if (m.type === 'peer-joined') { onPeer(); return; }
    if (m.type === 'peer-left') { hideAdmit(); delete root.dataset.rshare; saverPeer = false; if (!ended) { setStatus(cfg.role === 'pac' ? 'A psicóloga saiu da sala' : 'O paciente saiu da sala', 'warn'); showWait(cfg.role === 'pac' ? 'A psicóloga saiu da sala. Aguarde aqui — se ela voltar, a chamada recomeça.' : 'O paciente saiu da sala. Se ele voltar, a chamada recomeça sozinha.'); remote.srcObject = null; } return; }
    if (m.type === 'replaced') { ended = true; es?.close(); showWait('Esta sala foi aberta em outra aba ou aparelho.'); return; }
    if (m.type === 'bye') { finish(cfg.role === 'pac' ? 'A psicóloga encerrou a sessão. Obrigado!' : 'O paciente saiu da sessão.'); return; }
    if (m.type === 'chat') { gotChat(m.text, m.mid); return; }
    if (m.type === 'screen') { if (m.on) root.dataset.rshare = '1'; else delete root.dataset.rshare; return; }
    if (m.type === 'saver') { saverPeer = !!m.on; applySaver(); return; }
    if (m.type === 'game') { gotGame(m.g); return; }
    if (m.type === 'state') { const bd = $('[data-recbadge]'); if (bd && cfg.role === 'pac') bd.hidden = m.state !== 'rec-on'; return; }
    if (m.type === 'offer') {
      if (!pc || pc.signalingState !== 'stable' || cfg.role === 'pac') newPc(true); // mantém candidatos que chegaram antes da oferta
      await pc.setRemoteDescription(m.sdp);
      for (const c of pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      post({ type: 'answer', sdp: pc.localDescription });
      return;
    }
    if (m.type === 'answer' && pc) { await pc.setRemoteDescription(m.sdp).catch(() => {}); for (const c of pending.splice(0)) await pc.addIceCandidate(c).catch(() => {}); return; }
    if (m.type === 'ice') { if (pc && pc.remoteDescription) await pc.addIceCandidate(m.candidate).catch(() => {}); else pending.push(m.candidate); }
  }
  function onPeer() { hideAdmit(); setStatus('Conectando…'); showWait(cfg.role === 'pac' ? 'Sua entrada foi autorizada. Conectando…' : 'Conectando…'); if (cfg.role === 'pro') { call(); if (typeof aiRec !== 'undefined' && aiRec) post({ type: 'state', state: 'rec-on' }); } }

  async function join() {
    joinBtn.disabled = true;
    try { audioCtx?.resume?.(); } catch { /* ok */ } // libera o som do alerta (precisa de um toque na página)
    if (noMedia) { stream = stream || new MediaStream(); } else { try { await startMedia(); } catch { joinBtn.disabled = false; return; } }
    if (cfg.role === 'test') { setStatus('Câmera e microfone funcionando ✓', 'ok'); waitT.textContent = 'Tudo certo! Se você vê sua imagem e a barrinha se mexe quando fala, está pronto(a) para a sessão.'; joinBtn.hidden = true; return; }
    joined = true; bar.hidden = false; joinBtn.hidden = true;
    es = new EventSource(cfg.sigUrl);
    let inbox = Promise.resolve(); // uma mensagem de cada vez, na ordem em que chegaram
    es.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } inbox = inbox.then(() => onSignal(m)).catch(() => {}); };
    es.onerror = () => { if (!ended) setStatus('Reconectando ao servidor…', 'warn'); };
  }
  // ---------- sala de espera: a profissional autoriza a entrada (com alerta sonoro) ----------
  const admitEl = $('[data-admit]');
  function chime() {
    if (muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume?.();
      const t0 = audioCtx.currentTime;
      [[880, 0], [1175, 0.18], [1568, 0.36]].forEach(([f, d]) => {
        const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.6);
        o.connect(g).connect(audioCtx.destination); o.start(t0 + d); o.stop(t0 + d + 0.65);
      });
    } catch { /* sem som */ }
  }
  function showAdmit(name) {
    if (!admitEl || ended) return;
    admitEl.querySelector('[data-admit-name]').textContent = name || 'Paciente';
    if (admitEl.hidden) { admitEl.hidden = false; chime(); clearInterval(admitTimer); admitTimer = setInterval(chime, 12000); }
    showWait(`${name || 'O paciente'} está na sala de espera. Autorize a entrada para começar a chamada.`);
    clearInterval(titleTimer); let on = false; titleTimer = setInterval(() => { on = !on; document.title = on ? `🔔 ${name || 'Paciente'} aguardando` : title0; }, 1200);
  }
  function hideAdmit() { if (admitEl) admitEl.hidden = true; clearInterval(admitTimer); clearInterval(titleTimer); document.title = title0; }
  // “Já iniciar com a transcrição”: lembra a escolha neste aparelho
  const admitAi = admitEl?.querySelector('[data-admit-ai]');
  if (admitAi && !admitAi.disabled) { try { admitAi.checked = !!cfg.ai?.pref || localStorage.getItem('tele-admit-ai') === '1'; } catch { /* ok */ } admitAi.addEventListener('change', () => { try { localStorage.setItem('tele-admit-ai', admitAi.checked ? '1' : '0'); } catch { /* ok */ } }); }
  async function admit() {
    const b = admitEl.querySelector('[data-admit-ok]'); b.disabled = true;
    try { await fetch(cfg.sigUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'admit' }) }); } finally { b.disabled = false; }
    const withAi = !!(admitAi && !admitAi.disabled && admitAi.checked);
    onPeer();
    if (withAi && !aiRec) aiBegin(); // a voz do paciente entra na gravação assim que o vídeo dele chegar
  }
  function finish(text, opts = {}) {
    hideAdmit();
    if (typeof aiRec !== 'undefined' && aiRec) aiStop();
    ended = true; clearInterval(statsTimer);
    try { pc?.close(); } catch { /* ok */ }
    es?.close(); stream?.getTracks().forEach((t) => t.stop()); screen?.getTracks().forEach((t) => t.stop()); try { fx?.stop(); fxRaw?.stop(); } catch { /* ok */ } fx = null; fxRaw = null;
    remote.srcObject = null; local.srcObject = null; bar.hidden = true;
    setStatus('Sessão encerrada'); showWait(text); joinBtn.hidden = true;
    // fecha o jogo e a tela cheia; o paciente vê uma tela de despedida no lugar da última imagem
    document.dispatchEvent(new CustomEvent('mz-tele-end'));
    root.dataset.playing = ''; root.querySelector('[data-chat]')?.setAttribute('hidden', ''); delete root.dataset.chatopen;
    if (root.classList.contains('tele-max')) pseudoFull(false);
    if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch { /* ok */ } }
    root.classList.add('tele-ended');
    if (cfg.role === 'pac') endCard(opts);
  }
  function endCard({ left = false } = {}) {
    const E = cfg.end || {}; const box = wait.firstElementChild; box.replaceChildren();
    const el = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
    const card = el('div', 'tele-endcard'); card.setAttribute('role', 'status');
    const ic = el('span', 'tele-end-ic'); ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = left ? '<svg viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    card.append(ic, el('h2', 'tele-end-t', left ? 'Você saiu da sessão' : 'Sessão encerrada'));
    card.append(el('p', 'tele-end-p', left ? 'Se saiu sem querer, dá para voltar enquanto a sessão estiver no horário.' : `${E.pro ? `A sessão com ${E.pro} terminou.` : 'A sessão terminou.'} Obrigado por participar — cuide-se até a próxima!`));
    if (E.next) { const n = el('div', 'tele-end-next'); n.append(el('small', '', 'Próxima sessão'), el('b', '', E.next)); card.append(n); }
    const acts = el('div', 'tele-end-acts');
    if (left) { const b = el('button', 'btn', 'Voltar para a sessão'); b.type = 'button'; b.addEventListener('click', () => location.reload()); acts.append(b); }
    if (E.portal) { const a = el('a', left ? 'btn ghost' : 'btn', 'Abrir meu espaço do paciente'); a.href = E.portal; acts.append(a); }
    if (acts.childElementCount) card.append(acts);
    card.append(el('p', 'tele-end-hint', 'Você já pode fechar esta página. A câmera e o microfone foram desligados.'));
    box.append(card);
  }
  function startStats() {
    clearInterval(statsTimer);
    statsTimer = setInterval(async () => {
      if (!pc) return;
      const st = await pc.getStats(); let rtt = null; let lost = 0; let recv = 0;
      st.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.currentRoundTripTime != null) rtt = r.currentRoundTripTime * 1000; if (r.type === 'inbound-rtp' && r.kind === 'video') { lost = r.packetsLost || 0; recv = r.packetsReceived || 0; } });
      const loss = recv ? lost / (lost + recv) : 0;
      const lvl = rtt == null ? '' : rtt < 150 && loss < 0.02 ? 'boa' : rtt < 400 && loss < 0.08 ? 'média' : 'fraca';
      q.textContent = lvl ? `Conexão ${lvl}` : ''; q.dataset.lvl = lvl;
    }, 3000);
  }
  // controles
  const toggle = (btn, kind) => {
    const tracks = kind === 'audio' ? stream.getAudioTracks() : stream.getVideoTracks();
    const on = !tracks[0]?.enabled; tracks.forEach((t) => { t.enabled = on; }); if (kind === 'video' && fxRaw) fxRaw.enabled = on;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.classList.toggle('off', !on);
  };
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-join]')) join();
    else if (b.matches('[data-media-hide]')) $('[data-media-help]').hidden = true;
    else if (b.matches('[data-media-retry]')) { if (joined) { location.reload(); return; } try { fx?.stop(); fxRaw?.stop(); stream?.getTracks().forEach((t) => t.stop()); } catch { /* ok */ } fx = null; fxRaw = null; stream = null; b.disabled = true; try { await startMedia(); if (!stream.getAudioTracks().length || !stream.getVideoTracks().length) { b.disabled = false; return; } $('[data-media-help]')?.setAttribute('hidden', ''); waitT.textContent = cfg.role === 'pac' ? 'Câmera e microfone funcionando ✓ Agora toque em “Entrar na sala de espera”.' : 'Câmera e microfone funcionando ✓'; setStatus(cfg.role === 'pac' ? 'Pronto para entrar' : 'Pronta para entrar', 'ok'); } catch { /* a ajuda já foi mostrada */ } b.disabled = false; }
    else if (b.matches('[data-media-skip]')) { noMedia = true; stream = new MediaStream(); $('[data-media-help]').hidden = true; setStatus('Sem câmera e microfone: você vê e ouve, mas não aparece', 'warn'); join(); }
    else if (b.matches('[data-admit-ok]')) admit();
    else if (b.matches('[data-admit-mute]')) { muted = !muted; b.setAttribute('aria-pressed', muted ? 'true' : 'false'); b.classList.toggle('off', muted); b.title = muted ? 'Ativar o alerta sonoro' : 'Silenciar o alerta'; }
    else if (b.matches('[data-emoji-toggle]')) { const g = $('[data-emojis]'); g.hidden = !g.hidden; b.setAttribute('aria-expanded', g.hidden ? 'false' : 'true'); }
    else if (b.matches('[data-emoji]')) { const i = $('[data-chat-form] input'); const st = i.selectionStart ?? i.value.length; const en = i.selectionEnd ?? st; const e2 = b.dataset.emoji; i.value = i.value.slice(0, st) + e2 + i.value.slice(en); i.focus(); i.setSelectionRange(st + e2.length, st + e2.length);  i.dispatchEvent(new Event('input')); }
    else if (b.matches('[data-mic]')) toggle(b, 'audio');
    else if (b.matches('[data-cam]')) toggle(b, 'video');
    else if (b.matches('[data-full]')) toggleFull();
    else if (b.matches('[data-chat-toggle]')) panel('msgs');
    else if (b.matches('[data-notes-toggle]')) panel('notas');
    else if (b.matches('[data-ptab]')) setView(b.dataset.ptab);
    else if (b.matches('[data-chat-close]')) chatOpen(false);
    else if (b.matches('[data-flip]')) flipCam(b);
    else if (b.matches('[data-fx-toggle]')) fxPanel();
    else if (b.matches('[data-fx-close]')) fxPanel(false);
    else if (b.matches('[data-fxf]')) { const k = b.dataset.fxf; fxSt[k] = !fxSt[k]; fxSave(); paintFx(); applyFx(); }
    else if (b.matches('[data-fxbg]')) { fxSt.bg = b.dataset.fxbg; fxSave(); paintFx(); applyFx(); }
    else if (b.matches('[data-fxdel]')) fxDelete(b.dataset.fxdel);
    else if (b.matches('[data-fit]')) { root.dataset.vfit = root.dataset.vfit === 'fill' ? 'fit' : 'fill'; try { localStorage.setItem(FIT_KEY, root.dataset.vfit); } catch { /* ok */ } paintFit(); }
    else if (b.matches('[data-screen]')) { if (screen) shareOff(b); else shareOn(b); }
    else if (b.matches('[data-saver]')) { saverMe = !saverMe; try { localStorage.setItem(SAVER_KEY, saverMe ? '1' : '0'); } catch { /* ok */ } applySaver(); tellPeer({ type: 'saver', on: saverMe }); setStatus(saverMe ? 'Economia de dados ligada' : 'Vídeo em HD', 'ok'); }
    else if (b.matches('[data-end]')) {
      if (cfg.role === 'pro' && !(await teleAsk('A chamada termina para você e para o paciente.', { title: 'Encerrar a sessão?', ok: 'Encerrar' }))) return;
      await post({ type: 'bye' });
      // profissional: encerra a gravação (o áudio vai para a transcrição) e segue para a tela da sessão, que finaliza e pergunta o pagamento
      const stopping = cfg.role === 'pro' && typeof aiRec !== 'undefined' && aiRec ? aiStop() : null;
      finish(cfg.role === 'pro' ? (cfg.after ? 'Sessão encerrada. Abrindo a tela da sessão…' : 'Sessão encerrada. Você pode voltar à agenda e registrar a evolução.') : 'Você saiu da sessão. Para voltar, abra o link de novo.', { left: true });
      if (cfg.role === 'pro' && cfg.after) { if (stopping) await stopping.catch(() => {}); await notesFlush().catch(() => {}); location.href = cfg.after; }
    }
  });
  // mensagens (para quando o áudio falha): direto pelo canal de dados; sem ele, pelo servidor
  const onlyEmoji = (t) => /^(\p{Extended_Pictographic}|\uFE0F|\u200D|\s)+$/u.test(t) && [...t.replace(/\s/g, '')].length <= 6;
  // como no Meet: nome e horário em cima; mensagens seguidas da mesma pessoa (em até 1 minuto) ficam juntas
  let lastGroup = null;
  function addMsg(text, mine) {
    const box = $('[data-msgs]'); const now = new Date(); const hm = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (!lastGroup || lastGroup.mine !== mine || now - lastGroup.at > 60e3 || !lastGroup.el.isConnected) {
      const g = document.createElement('div'); g.className = `tm ${mine ? 'me' : 'them'}`;
      const h = document.createElement('div'); h.className = 'tm-h'; const n = document.createElement('b'); n.textContent = mine ? 'Você' : (cfg.peer || (cfg.role === 'pro' ? 'Paciente' : 'Psicóloga'));
      const t = document.createElement('time'); t.textContent = hm; h.append(n, t); g.append(h); box.append(g); lastGroup = { el: g, mine, at: now };
    }
    lastGroup.at = now;
    const p = document.createElement('p'); p.className = onlyEmoji(text) ? 'emo' : ''; p.textContent = text; lastGroup.el.append(p); box.scrollTop = box.scrollHeight;
    if (!mine && ($('[data-chat]').hidden || $('[data-chat]').dataset.view === 'notas')) root.querySelector('[data-chat-toggle]')?.classList.add('dot');
  }
  function gotChat(text, mid) { if (mid) { if (seen.has(mid)) return; seen.add(mid); } addMsg(String(text || '').slice(0, 1000), false); }
  function useChannel(ch) {
    dc = ch;
    ch.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.type === 'chat') gotChat(m.text, m.mid); else if (m.type === 'game') gotGame(m.g); else if (m.type === 'screen') { if (m.on) root.dataset.rshare = '1'; else delete root.dataset.rshare; } else if (m.type === 'saver') { saverPeer = !!m.on; applySaver(); } } catch { /* ignora */ } };
    ch.onopen = () => { document.dispatchEvent(new CustomEvent('mz-game-ready')); if (screen) tellPeer({ type: 'screen', on: true }); if (saverMe) tellPeer({ type: 'saver', on: true }); };
    if (ch.readyState === 'open') ch.onopen();
  }
  // Brinquedoteca: as jogadas vão pelo mesmo canal direto; sem ele, pelo servidor
  function gotGame(g) { if (g && typeof g === 'object') document.dispatchEvent(new CustomEvent('mz-game', { detail: g })); }
  window.MZTeleGame = {
    role: cfg.role,
    send(g) {
      const msg = { type: 'game', g };
      if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(msg)); return; } catch { /* usa o servidor */ } }
      if (joined) post(msg);
    },
  };
  function chatOpen(on) {
    const c = $('[data-chat]'); if (!c) return; c.hidden = !on; if (on) root.dataset.chatopen = '1'; else delete root.dataset.chatopen;
    const notes = c.dataset.view === 'notas';
    const tb = root.querySelector('[data-chat-toggle]'); tb?.classList.toggle('on', on && !notes); if (on && !notes) tb?.classList.remove('dot');
    root.querySelector('[data-notes-toggle]')?.classList.toggle('on', on && notes);
    if (on && !matchMedia('(pointer: coarse)').matches) (notes ? c.querySelector('[data-notes-text]') : c.querySelector('[data-chat-form] input'))?.focus(); // no celular, não abre o teclado sozinho
  }
  // Painel lateral: Mensagens ou Anotações (só a profissional tem as anotações)
  function setView(v) {
    const c = $('[data-chat]'); if (!c) return; c.dataset.view = v === 'notas' ? 'notas' : 'msgs';
    const t = c.querySelector('[data-chat-title]'); if (t) t.textContent = v === 'notas' ? 'Anotações da sessão' : 'Mensagens na chamada';
    c.querySelectorAll('[data-ptab]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.ptab === c.dataset.view ? 'true' : 'false'));
    if (!c.hidden) chatOpen(true);
  }
  function panel(v) { const c = $('[data-chat]'); if (!c) return; const cur = c.dataset.view || 'msgs'; if (!c.hidden && cur === v) { chatOpen(false); return; } setView(v); chatOpen(true); }
  // Anotações: salvam sozinhas enquanto escreve; links com nome; tudo vai para a tela da sessão e para o rascunho da IA
  const notesFlush = (() => {
    const box = $('[data-notes]'); if (!box || !cfg.notes) return async () => {};
    const N = { text: cfg.notes.text || '', links: cfg.notes.links || [] };
    const ta = box.querySelector('[data-notes-text]'); const ul = box.querySelector('[data-notes-links]'); const st = box.querySelector('[data-notes-st]'); const f = box.querySelector('[data-notes-link]');
    ta.value = N.text; let tmr = null; let dirty = false;
    const paint = () => {
      ul.replaceChildren(...N.links.map((l, i) => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = l.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = l.title; const x = document.createElement('button'); x.type = 'button'; x.dataset.i = i; x.title = 'Remover'; x.setAttribute('aria-label', `Remover ${l.title}`); x.textContent = '×'; li.append(a, x); return li; }));
      if (!N.links.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Nenhum link ainda. Cole o endereço de um exercício, vídeo ou texto indicado.'; ul.append(li); }
    };
    const body = () => JSON.stringify({ text: ta.value, links: N.links });
    async function save() {
      clearTimeout(tmr); tmr = null; dirty = false; st.textContent = 'Salvando…';
      try {
        const r = await fetch(cfg.notes.url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body() });
        const d = await r.json().catch(() => ({})); if (!r.ok || d.ok === false) throw new Error(d.error || `erro ${r.status}`);
        N.links = d.links || []; paint(); st.textContent = `Salvo ✓ ${new Date().toTimeString().slice(0, 5)}`;
      } catch (e) { dirty = true; st.textContent = `Não salvou: ${e.message}. Tentando de novo…`; tmr = setTimeout(save, 4000); }
    }
    ta.addEventListener('input', () => { dirty = true; clearTimeout(tmr); st.textContent = 'Escrevendo…'; tmr = setTimeout(save, 900); });
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const url = f.url.value.trim(); if (!url) { f.url.focus(); return; }
      if (!/^(https?:\/\/)?[^\s/]+\.[^\s]+$/i.test(url)) { st.textContent = 'Link inválido: cole um endereço como https://site.com/pagina'; return; }
      N.links.push({ url, title: f.title.value.trim() }); f.reset(); paint(); save();
    });
    ul.addEventListener('click', (e) => { const x = e.target.closest('button[data-i]'); if (!x) return; N.links.splice(Number(x.dataset.i), 1); paint(); save(); });
    addEventListener('pagehide', () => { if (dirty) { try { navigator.sendBeacon(cfg.notes.url, new Blob([body()], { type: 'application/json' })); } catch { /* ok */ } } });
    paint();
    return async () => { if (dirty) await save(); };
  })();
  const sendBtn = $('[data-send]');
  $('[data-chat-form] input')?.addEventListener('input', (e) => { if (sendBtn) sendBtn.disabled = !e.target.value.trim(); });
  $('[data-chat-form]')?.addEventListener('submit', (e) => {
    e.preventDefault(); const i = e.target.m; const t = i.value.trim(); if (!t) return;
    const msg = { type: 'chat', text: t, mid: Math.random().toString(36).slice(2, 12) };
    let sent = false;
    if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(msg)); sent = true; } catch { /* usa o servidor */ } }
    if (!sent) post(msg);
    addMsg(t, true); i.value = ''; if (sendBtn) sendBtn.disabled = true; $('[data-emojis]').hidden = true; i.focus();
  });
  // ---------- transcrição com IA (só a profissional): mistura a voz dos dois e envia para a “IA na sessão” ----------
  const ai = cfg.ai; const aiBtn = $('[data-ai]'); const aiMsg = $('[data-ai-msg]'); const badge = $('[data-recbadge]');
  let aiRec = null; let aiId = null; let aiSeq = 0; const aiQueue = []; let aiSending = false; let aiStart = 0; let aiCtx = null; let aiDest = null; let aiRemote = null; let aiTimer = null;
  const aiSay = (t, html) => { if (!aiMsg) return; aiMsg.hidden = !t; if (html) aiMsg.innerHTML = html; else aiMsg.textContent = t || ''; };
  const pickMime = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
  async function aiPost(url, body, raw) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: raw ? { 'Content-Type': 'application/octet-stream', Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' }, body: raw ? body : JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) { const e = new Error(d.error || `erro ${r.status}`); e.status = r.status; e.limit = d.limit; throw e; }
    return d;
  }
  async function aiPump() {
    if (aiSending) return; aiSending = true;
    while (aiQueue.length) {
      const [n, blob] = aiQueue[0];
      try { await aiPost(`/sessao-ia/${aiId}/parte?seq=${n}`, blob, true); aiQueue.shift(); }
      catch (e) { if (e.limit) { aiQueue.length = 0; aiSay(e.message); aiStop(); break; } if (e.status && e.status < 500) { aiQueue.length = 0; aiSay(`Erro ao enviar o áudio: ${e.message}`); break; } await new Promise((r) => setTimeout(r, 3000)); }
    }
    aiSending = false;
  }
  function aiRemoteConnect() {
    const rs = remote.srcObject;
    if (!aiCtx || !rs || !rs.getAudioTracks().length || aiRemote?.ms === rs) return;
    try { aiRemote?.node.disconnect(); } catch { /* ok */ }
    const node = aiCtx.createMediaStreamSource(rs); node.connect(aiDest); aiRemote = { node, ms: rs };
  }
  const label = (t) => { const l = aiBtn?.querySelector('[data-ai-label]'); if (l) l.textContent = t; };
  // Paciente sem autorização: assinou em papel (libera e grava), enviar o termo (WhatsApp + e-mail) ou seguir sem gravar
  const askEl = $('[data-ai-ask]');
  askEl?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ai-consent]'); if (!b) return;
    const act = b.dataset.aiConsent;
    if (act === 'sem') { askEl.hidden = true; aiSay('Sessão sem gravação.'); return; }
    if (act === 'papel' && !(await teleAsk('Confirma que o paciente assinou em papel a autorização de gravação e uso de IA? Guarde o documento assinado.', { simple: false, check: 'O paciente assinou em papel' }))) return;
    askEl.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try {
      const d = await aiPost(`/sessao-ia/autorizacao/${ai.pid}`, { acao: act });
      askEl.hidden = true;
      if (act === 'papel') {
        ai.state = 'ok'; aiBtn?.classList.remove('na');
        if (admitAi) { admitAi.disabled = false; admitAi.checked = true; admitAi.closest('label')?.classList.remove('na'); }
        aiSay('Autorização em papel registrada.');
        if (pc && pc.connectionState === 'connected' && !aiRec) aiBegin();
      } else aiSay(d.message || 'Termo enviado.');
    } catch (err) { aiSay(`Não foi possível: ${err.message}`); }
    askEl.querySelectorAll('button').forEach((x) => { x.disabled = false; });
  });
  async function aiBegin() {
    if (ai.state === 'sem-autorizacao' && askEl) { askEl.hidden = false; return; }
    if (ai.state !== 'ok') { aiSay('', `${ai.reason} ${ai.state === 'sem-autorizacao' ? `<a href="${ai.termos}" target="_blank" rel="noopener">Enviar o termo</a>` : ''}`); return; }
    if (!stream || !window.MediaRecorder) { aiSay('Este navegador não grava áudio. Use o Chrome, o Edge ou o Safari atualizado.'); return; }
    const mime = pickMime();
    try {
      const d = await aiPost('/sessao-ia/iniciar', { pid: ai.pid, appt: ai.appt, source: 'teleconsulta', mime });
      aiId = d.id; aiSeq = 0;
      aiCtx = new (window.AudioContext || window.webkitAudioContext)(); aiDest = aiCtx.createMediaStreamDestination();
      if (stream.getAudioTracks().length) aiCtx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(aiDest);
      aiRemoteConnect();
      aiRec = new MediaRecorder(aiDest.stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 });
      aiRec.ondataavailable = (e) => { if (e.data && e.data.size) { aiQueue.push([aiSeq++, e.data]); aiPump(); } };
      aiRec.start(10000); aiStart = Date.now();
      aiBtn.classList.add('on'); badge.hidden = false; aiSay('');
      aiTimer = setInterval(() => { const s = Math.floor((Date.now() - aiStart) / 1000); label(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`); if (ai.maxMin && s / 60 >= ai.maxMin) aiStop(); }, 1000);
      post({ type: 'state', state: 'rec-on' });
    } catch (e) { aiSay(`Não foi possível iniciar a transcrição: ${e.message}`); }
  }
  async function aiStop() {
    if (!aiRec) return;
    const r = aiRec; aiRec = null; clearInterval(aiTimer); aiBtn?.classList.remove('on'); badge.hidden = true; label('Transcrever');
    post({ type: 'state', state: 'rec-off' });
    await new Promise((res) => { r.onstop = res; try { r.stop(); } catch { res(); } });
    aiSay('Enviando o áudio para a transcrição…');
    const until = Date.now() + 5 * 60e3;
    while ((aiQueue.length || aiSending) && Date.now() < until) { if (!aiSending) aiPump(); await new Promise((res) => setTimeout(res, 400)); }
    try { aiCtx?.close(); } catch { /* ok */ } aiCtx = null; aiRemote = null;
    try {
      await aiPost(`/sessao-ia/${aiId}/encerrar`, { duration: Math.round((Date.now() - aiStart) / 1000) });
      aiSay('', `✓ Áudio enviado. A transcrição e o rascunho da evolução aparecem no prontuário em alguns minutos. <a href="${ai.prontuario}" target="_blank" rel="noopener">Abrir o prontuário</a>`);
    } catch (e) { aiSay(`Não foi possível concluir a transcrição: ${e.message}`); }
  }
  aiBtn?.addEventListener('click', () => (aiRec ? aiStop() : aiBegin()));
  window.addEventListener('beforeunload', (e) => { if (aiRec) { e.preventDefault(); e.returnValue = ''; } });
  // “Sair da sala” com a transcrição ligada: encerra e envia o áudio antes de sair (como o Encerrar)
  root.querySelector('.tele-back')?.addEventListener('click', async (e) => {
    if (!aiRec) return;
    e.preventDefault(); const href = e.currentTarget.href;
    setStatus('Enviando o áudio para a transcrição…');
    await aiStop().catch(() => {}); await Promise.resolve(notesFlush()).catch(() => {});
    location.href = href;
  });
  // mostra a prévia da câmera antes de entrar (exceto quando a sala está fechada)
  if (joinBtn) startMedia().catch(() => {});
  // ---------- relógio e cronômetro (só para a profissional) ----------
  // O cronômetro começa quando a chamada conecta e continua se a página for recarregada; clique pausa/continua.
  const clock = (() => {
    const box = $('[data-clock]'); const T = cfg.timer;
    if (!box || !T) return null;
    const nowEl = box.querySelector('[data-clock-now]'); const tEl = box.querySelector('[data-clock-timer]'); const leftEl = box.querySelector('[data-clock-left]');
    const KEY = `tele-timer-${T.appt}`;
    let st = null; try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* sem armazenamento */ }
    if (st && Date.now() - (st.at || 0) > 12 * 3600e3) st = null; // de outro dia
    const save = () => { try { if (st) localStorage.setItem(KEY, JSON.stringify({ ...st, at: Date.now() })); else localStorage.removeItem(KEY); } catch { /* ok */ } };
    const elapsed = () => (st ? st.acc + (st.run ? Date.now() - st.run : 0) : 0);
    const two = (n) => String(n).padStart(2, '0');
    const fmt = (ms) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`; };
    const hm = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    const end = new Date(new Date(`${T.start}-03:00`).getTime() + T.min * 60e3);
    function paint() {
      const now = new Date();
      nowEl.textContent = hm(now);
      tEl.textContent = fmt(elapsed());
      tEl.classList.toggle('paused', !!st && !st.run); tEl.classList.toggle('idle', !st);
      tEl.title = !st ? 'O cronômetro começa quando o paciente entrar (ou clique para iniciar agora)' : st.run ? 'Tempo de sessão — clique para pausar' : 'Pausado — clique para continuar';
      const left = Math.round((end - now) / 60e3);
      leftEl.textContent = left > 0 ? `termina ${hm(end)} · faltam ${left} min` : left === 0 ? `termina ${hm(end)} · agora` : `termina ${hm(end)} · passou ${-left} min`;
      leftEl.className = `tc-left ${left < 0 ? 'over' : left <= 5 ? 'soon' : ''}`;
    }
    tEl.addEventListener('click', () => {
      if (!st) st = { acc: 0, run: Date.now() };
      else if (st.run) { st.acc += Date.now() - st.run; st.run = 0; } else st.run = Date.now();
      save(); paint();
    });
    box.querySelector('[data-clock-reset]').addEventListener('click', async () => { if (!st || await teleAsk('O tempo volta para zero.', { title: 'Zerar o cronômetro?', ok: 'Zerar' })) { st = null; save(); paint(); } });
    paint(); setInterval(paint, 1000);
    return { start() { if (!st) { st = { acc: 0, run: Date.now() }; save(); paint(); } }, get value() { return elapsed(); }, get state() { return st; } };
  })();
  // ---------- layout dos vídeos: destaque (o outro grande), lado a lado, ou eu em destaque; tamanho do vídeo pequeno ----------
  // Clique no vídeo pequeno troca os dois de lugar. A escolha fica guardada neste aparelho (separada para profissional e paciente).
  const lay = (() => {
    const KEY = `tele-layout-${cfg.role}`; const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
    let st = { mode: 'foco', main: 'remote', pip: 'p', shape: 'auto', ...get() };
    const lbl = $('[data-layout-label]'); const sizeBtn = $('[data-pipsize]'); const turnBtn = $('[data-pipturn]');
    // formato do vídeo pequeno: automático (segue a câmera: celular em pé = vertical), vertical ou horizontal
    const camShape = () => { const v = st.main === 'remote' ? local : remote; return v.videoWidth && v.videoHeight && v.videoHeight > v.videoWidth ? 'v' : 'h'; };
    const shapeNow = () => (st.shape === 'v' || st.shape === 'h' ? st.shape : camShape());
    const NAMES = { foco: 'Destaque', lado: 'Lado a lado' };
    function apply() {
      root.dataset.lay = st.mode; root.dataset.main = st.main; root.dataset.pip = st.pip;
      if (lbl) lbl.textContent = NAMES[st.mode] || 'Destaque';
      if (sizeBtn) { sizeBtn.textContent = st.pip.toUpperCase(); sizeBtn.hidden = st.mode === 'lado'; }
      const sh = shapeNow(); root.dataset.pshape = sh;
      if (turnBtn) { turnBtn.hidden = st.mode === 'lado'; turnBtn.title = sh === 'v' ? 'Deixar o vídeo pequeno na horizontal' : 'Deixar o vídeo pequeno na vertical'; turnBtn.setAttribute('aria-pressed', sh === 'v' ? 'true' : 'false'); }
      try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* sem armazenamento */ }
    }
    const pipOf = () => (st.main === 'remote' ? local : remote);
    [local, remote].forEach((v) => v.addEventListener('click', () => {
      if (st.mode === 'lado') { st.mode = 'foco'; st.main = v === local ? 'local' : 'remote'; }
      else if (v === pipOf()) st.main = st.main === 'remote' ? 'local' : 'remote';
      apply();
    }));
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-layout]')) { st.mode = st.mode === 'foco' ? 'lado' : 'foco'; apply(); }
      else if (e.target.closest('[data-pipsize]')) { st.pip = { p: 'm', m: 'g', g: 'p' }[st.pip] || 'p'; apply(); }
      else if (e.target.closest('[data-pipturn]')) { st.shape = shapeNow() === 'v' ? 'h' : 'v'; apply(); }
    });
    // a câmera girou (celular deitado/em pé) ou trocou: no automático, o formato acompanha
    [local, remote].forEach((v) => ['loadedmetadata', 'resize'].forEach((ev) => v.addEventListener(ev, () => { if (st.shape === 'auto') apply(); })));
    apply();
    return { get state() { return st; } };
  })();

  // ---------- paciente: anel com o andamento da sessão e o horário de término (sem cronômetro) ----------
  (() => {
    const box = $('[data-pclock]'); const T = cfg.timer; if (!box || !T) return;
    const ring = box.querySelector('[data-pclock-ring]'); const tEl = box.querySelector('[data-pclock-t]'); const sEl = box.querySelector('[data-pclock-s]');
    const C = 2 * Math.PI * 15; ring.style.strokeDasharray = `${C}`;
    const start = new Date(`${T.start}-03:00`).getTime(); const end = start + T.min * 60e3;
    const hm = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    function paint() {
      const now = Date.now(); const p = Math.min(1, Math.max(0, (now - start) / (end - start)));
      ring.style.strokeDashoffset = `${C * (1 - p)}`;
      const left = Math.ceil((end - now) / 60e3);
      tEl.textContent = now < start ? `Começa às ${hm(start)}` : `Sessão até ${hm(end)}`;
      sEl.textContent = now < start ? `${hm(start)} – ${hm(end)}` : left > 5 ? 'Sessão em andamento' : left > 0 ? 'Últimos minutos' : 'Horário encerrado';
      box.classList.toggle('soon', left <= 5 && left > 0); box.classList.toggle('over', left <= 0);
    }
    paint(); setInterval(paint, 15e3);
  })();

  // ---------- profissional: barra de andamento e avisos discretos aos 10 e aos 5 minutos do fim ----------
  (() => {
    const bar2 = $('[data-prog]'); const warn = $('[data-clock-warn]'); const T = cfg.timer; if (!bar2 || !T) return;
    const fill = bar2.querySelector('i'); const start = new Date(`${T.start}-03:00`).getTime(); const end = start + T.min * 60e3;
    const shown = new Set(); let hideT = null;
    const say = (t, cls) => { warn.textContent = t; warn.className = `tele-warn ${cls || ''}`; warn.hidden = false; clearTimeout(hideT); hideT = setTimeout(() => { warn.hidden = true; }, 12e3); };
    function paint() {
      const now = Date.now(); const p = Math.min(1, Math.max(0, (now - start) / (end - start))); const left = Math.ceil((end - now) / 60e3);
      fill.style.width = `${(p * 100).toFixed(1)}%`;
      bar2.className = `tele-prog ${left <= 0 ? 'over' : left <= 5 ? 'soon' : left <= 10 ? 'near' : ''}`;
      if (!joined) return;
      for (const m of [10, 5]) if (left === m && !shown.has(m)) { shown.add(m); say(`Faltam ${m} minutos para o fim da sessão`, m === 5 ? 'soon' : 'near'); }
      if (left === 0 && !shown.has(0)) { shown.add(0); say('Horário da sessão encerrado', 'over'); }
    }
    paint(); setInterval(paint, 5e3);
  })();
  root.dataset.ready = '1';
  window.__tele = { clock, lay, get pc() { return pc; }, get joined() { return joined; }, get dc() { return dc?.readyState || null; } };
})();
