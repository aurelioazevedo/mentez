// Bem-Estar Mental · player dos artigos em áudio: tocar/pausar, ±15 s, velocidade, barra de progresso, retomar de onde parou,
// controles na tela de bloqueio (Media Session), destaque do parágrafo lido e vinhetas antes/depois (com "Pular").
(function () {
  var d = document; var data = d.getElementById('audio-data'); var btn = d.querySelector('[data-listen]');
  if (!data || !btn) return;
  var P; try { P = JSON.parse(data.textContent); } catch (e) { return; }
  var KEY = 'bem_pos_' + P.slug; var SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* privado */ } };
  var seen = function (id) { try { return (sessionStorage.getItem('bem_seen') || '').split(',').indexOf(String(id)) >= 0; } catch (e) { return false; } };
  var markSeen = function (id) { try { sessionStorage.setItem('bem_seen', ((sessionStorage.getItem('bem_seen') || '') + ',' + id).replace(/^,/, '')); } catch (e) { /* privado */ } };
  var beacon = function (id, k) { var b = JSON.stringify({ s: id, k: k }); try { if (navigator.sendBeacon) navigator.sendBeacon('/blog/x', b); else fetch('/blog/x', { method: 'POST', body: b, keepalive: true }); } catch (e) { /* sem rede */ } };
  var fmt = function (s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  var ICON = { play: '<path fill="currentColor" d="M8 5.5v13l11-6.5z"/>', pause: '<path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>' };
  var svg = function (k) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>'; };

  // blocos do texto na mesma ordem dos trechos do áudio (título + parágrafos, subtítulos e itens)
  var read = d.querySelector('[data-read]');
  var blocks = [d.querySelector('.phero--post h1')].concat([].slice.call(read ? read.querySelectorAll('h2, h3, h4, p, li') : []).filter(function (el) { return !el.closest('[data-skip-read], .adcard'); }));

  var audio = new Audio(); audio.preload = 'metadata';
  var phase = 'idle'; var speed = Number(get('bem_speed')) || 1; var cur = -1; var saveT = 0;
  var bar = d.createElement('div'); bar.className = 'aplayer'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Player do artigo em áudio'); bar.hidden = true;
  bar.innerHTML = '<div class="aplayer__in">'
    + '<div class="aplayer__ad" hidden><span class="aplayer__tag"></span><b class="aplayer__adt"></b><a class="aplayer__cta"></a><button type="button" class="aplayer__skip">Pular</button></div>'
    + '<div class="aplayer__main"><button type="button" class="aplayer__play" data-a="play" aria-label="Pausar">' + svg('pause') + '</button>'
    + '<button type="button" class="aplayer__jump" data-a="back" aria-label="Voltar 15 segundos">−15</button>'
    + '<div class="aplayer__track"><input type="range" min="0" step="1" value="0" aria-label="Posição no áudio"><span class="aplayer__time" aria-live="off">0:00</span></div>'
    + '<button type="button" class="aplayer__jump" data-a="fwd" aria-label="Avançar 15 segundos">+15</button>'
    + '<button type="button" class="aplayer__speed" data-a="speed" aria-label="Velocidade de leitura">1×</button>'
    + '<button type="button" class="aplayer__close" data-a="close" aria-label="Fechar o player">×</button></div></div>';
  d.body.appendChild(bar);
  var $ = function (s) { return bar.querySelector(s); };
  var range = $('input[type=range]'); var time = $('.aplayer__time'); var playB = $('[data-a=play]'); var speedB = $('[data-a=speed]');
  var ad = $('.aplayer__ad');
  range.max = Math.round(P.duration);

  var showSpeed = function () { speedB.textContent = String(speed).replace('.', ',') + '×'; };
  var setPlaying = function (on) {
    playB.innerHTML = svg(on ? 'pause' : 'play'); playB.setAttribute('aria-label', on ? 'Pausar' : 'Tocar');
    btn.querySelector('span').textContent = on ? 'Pausar a leitura' : (phase === 'idle' ? 'Ouvir este artigo' : 'Continuar ouvindo');
    btn.querySelector('svg').outerHTML = svg(on ? 'pause' : 'play');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  };
  var highlight = function (t) {
    var i = -1; for (var k = 0; k < P.timings.length; k++) { if (P.timings[k] <= t + 0.05) i = k; else break; }
    if (i === cur) return; if (blocks[cur]) blocks[cur].classList.remove('is-reading'); cur = i; if (blocks[cur] && phase === 'article') blocks[cur].classList.add('is-reading');
  };
  var clearHi = function () { if (blocks[cur]) blocks[cur].classList.remove('is-reading'); cur = -1; };

  var playSpot = function (sp, next) {
    phase = next === 'article' ? 'start' : 'end'; clearHi();
    ad.hidden = false; $('.aplayer__tag').textContent = sp.crisis ? 'Apoio' : 'Mensagem do Bem-Estar Mental'; $('.aplayer__adt').textContent = sp.title;
    var a = $('.aplayer__cta'); a.textContent = sp.cta; a.href = sp.href; if (/^https?:/.test(sp.href)) { a.target = '_blank'; a.rel = 'noopener'; } else { a.removeAttribute('target'); }
    range.disabled = true; markSeen(sp.id); beacon(sp.id, 'play');
    audio.src = sp.src; audio.playbackRate = 1; audio.dataset.next = next; audio.dataset.spot = sp.id;
    audio.play().catch(function () { setPlaying(false); });
  };
  var playArticle = function (at) {
    phase = 'article'; ad.hidden = true; range.disabled = false; audio.dataset.spot = '';
    var fresh = audio.src.indexOf(P.src) < 0;
    if (fresh) audio.src = P.src;
    var go = function () { if (at) audio.currentTime = at; audio.playbackRate = speed; audio.play().catch(function () { setPlaying(false); }); };
    if (!fresh && audio.readyState >= 1) go(); else audio.addEventListener('loadedmetadata', go, { once: true });
  };
  var start = function () {
    bar.hidden = false; d.body.classList.add('has-aplayer');
    var saved = Number(get(KEY)) || 0; var resume = saved > 10 && saved < P.duration - 10 ? saved : 0;
    var preDone = false; try { preDone = !!sessionStorage.getItem('bem_pre'); } catch (e) { /* privado */ }
    if (P.start && !resume && !preDone) { try { sessionStorage.setItem('bem_pre', '1'); } catch (e) { /* privado */ } playSpot(P.start, 'article'); } else playArticle(resume);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: P.title, artist: 'Bem-Estar Mental', album: 'Artigos em áudio', artwork: [{ src: '/static/bem/icone.svg', sizes: '512x512', type: 'image/svg+xml' }] });
      navigator.mediaSession.setActionHandler('play', function () { audio.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
      navigator.mediaSession.setActionHandler('seekbackward', function () { jump(-15); });
      navigator.mediaSession.setActionHandler('seekforward', function () { jump(15); });
      try { navigator.mediaSession.setActionHandler('seekto', function (e) { if (phase === 'article') audio.currentTime = e.seekTime; }); } catch (e) { /* não suportado */ }
    }
  };
  var jump = function (s) { if (phase !== 'article') return; audio.currentTime = Math.max(0, Math.min(P.duration - 0.5, audio.currentTime + s)); };

  btn.addEventListener('click', function () { if (phase === 'idle') start(); else if (audio.paused) audio.play(); else audio.pause(); });
  playB.addEventListener('click', function () { if (audio.paused) audio.play(); else audio.pause(); });
  $('[data-a=back]').addEventListener('click', function () { jump(-15); });
  $('[data-a=fwd]').addEventListener('click', function () { jump(15); });
  speedB.addEventListener('click', function () { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; set('bem_speed', speed); showSpeed(); if (phase === 'article') audio.playbackRate = speed; });
  $('[data-a=close]').addEventListener('click', function () { if (phase === 'article') set(KEY, String(Math.floor(audio.currentTime))); audio.pause(); bar.hidden = true; d.body.classList.remove('has-aplayer'); clearHi(); phase = 'idle'; setPlaying(false); btn.focus(); });
  $('.aplayer__skip').addEventListener('click', function () { if (audio.dataset.spot) beacon(audio.dataset.spot, 'skip'); var n = audio.dataset.next; audio.pause(); if (n === 'article') playArticle(Number(get(KEY)) || 0); else { phase = 'idle'; ad.hidden = true; setPlaying(false); } });
  range.addEventListener('input', function () { if (phase === 'article') { audio.currentTime = Number(range.value); highlight(audio.currentTime); } });

  audio.addEventListener('play', function () { setPlaying(true); });
  audio.addEventListener('pause', function () { setPlaying(false); if (phase === 'article') set(KEY, String(Math.floor(audio.currentTime))); });
  audio.addEventListener('timeupdate', function () {
    if (phase !== 'article') { time.textContent = 'Mensagem · ' + fmt((audio.duration || 0) - audio.currentTime); return; }
    range.value = Math.floor(audio.currentTime); time.textContent = fmt(audio.currentTime) + ' / ' + fmt(P.duration);
    highlight(audio.currentTime);
    if (Date.now() - saveT > 5000) { saveT = Date.now(); set(KEY, String(Math.floor(audio.currentTime))); }
  });
  audio.addEventListener('ended', function () {
    if (phase === 'start') return playArticle(0);
    if (phase === 'article') { set(KEY, '0'); clearHi(); if (P.end && !seen(P.end.id)) return playSpot(P.end, 'done'); }
    phase = 'idle'; ad.hidden = true; setPlaying(false); btn.querySelector('span').textContent = 'Ouvir de novo';
  });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !bar.hidden && bar.contains(d.activeElement)) $('[data-a=close]').click(); });
  showSpeed();
})();
