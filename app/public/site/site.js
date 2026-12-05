// Sites das clínicas: menu do celular, topo ao rolar, animações (desligadas / suaves / expressivas) e agenda on-line embutida.
(function () {
  var d = document; var body = d.body; d.documentElement.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var motion = body.classList.contains('M-off') ? 'off' : body.classList.contains('M-viva') ? 'viva' : 'suave';
  var viva = motion === 'viva' && !reduce;
  var header = d.querySelector('[data-header]');

  // resultados do site (sem cookies): visita, origem e cliques. A origem vem do utm_source ou do site anterior
  // e fica só nesta aba (sessionStorage) para atribuir o formulário/clique à mesma origem.
  var statPath = body.getAttribute('data-stats');
  // teste A/B do título: metade das visitas vê o título alternativo (a escolha vale para esta aba)
  var ab = '';
  var abH = d.querySelector('[data-ab]');
  if (abH) {
    try { ab = sessionStorage.getItem('mz_ab_' + location.pathname) || ''; } catch (e) { /* privado */ }
    if (ab !== 'a' && ab !== 'b') ab = Math.random() < 0.5 ? 'a' : 'b';
    try { sessionStorage.setItem('mz_ab_' + location.pathname, ab); } catch (e) { /* privado */ }
    if (ab === 'b') abH.textContent = abH.getAttribute('data-ab');
  }
  // anúncio: gclid e palavra-chave (sufixo do URL final do Google Ads) seguem para o formulário e o WhatsApp
  var src = 'direto'; var cmp = ''; var kw = ''; var med = ''; var gclid = '';
  var ss = function (k, v) { try { if (v) sessionStorage.setItem(k, v); return v || sessionStorage.getItem(k) || ''; } catch (e) { return v || ''; } };
  try {
    var qs = new URLSearchParams(location.search);
    var ref = d.referrer && d.referrer.indexOf(location.host) < 0 ? d.referrer : '';
    var gc = qs.get('gclid') || qs.get('gbraid') || qs.get('wbraid') || '';
    var fresh = qs.get('utm_source') || (gc ? 'google' : '') || (ref ? ref.replace(/^https?:\/\//, '').split('/')[0] : '');
    if (fresh) ['mz_cmp', 'mz_kw', 'mz_med', 'mz_gclid'].forEach(function (k) { sessionStorage.removeItem(k); }); // nova origem: esquece a campanha anterior
    src = ss('mz_src', fresh) || 'direto';
    cmp = ss('mz_cmp', qs.get('utm_campaign')); kw = ss('mz_kw', qs.get('utm_term')); med = ss('mz_med', qs.get('utm_medium') || (gc ? 'cpc' : '')); gclid = ss('mz_gclid', gc);
  } catch (e) { /* navegação privada */ }
  var isAd = !!gclid || /^(cpc|ppc|paid|pago|ads?)$/i.test(med);
  var beacon = function (k, extra) {
    if (statPath === null) return;
    var o = { p: statPath, s: src, k: k, ab: ab }; if (extra) for (var x in extra) o[x] = extra[x];
    var data = JSON.stringify(o);
    try { if (navigator.sendBeacon) navigator.sendBeacon('/v', data); else fetch('/v', { method: 'POST', body: data, keepalive: true }); } catch (e) { /* sem rede */ }
  };

  // Google Ads: só com a tag ligada pela clínica e depois do aceite de cookies (LGPD). Sem remarketing nem personalização.
  var gads = body.getAttribute('data-gads'); var gconv = {}; try { gconv = JSON.parse(body.getAttribute('data-gconv') || '{}'); } catch (e) { /* sem etiquetas */ }
  var ck = function (v) { try { if (v) localStorage.setItem('mz_ck', v); return localStorage.getItem('mz_ck') || ''; } catch (e) { return v || ''; } };
  var gOn = false;
  var gLoad = function () {
    if (gOn || !gads) return; gOn = true;
    window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { ad_storage: 'granted', analytics_storage: 'denied', ad_user_data: 'granted', ad_personalization: 'denied' });
    window.gtag('js', new Date()); window.gtag('config', gads, { allow_ad_personalization_signals: false, allow_google_signals: false });
    var sc = d.createElement('script'); sc.async = true; sc.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(gads); d.head.appendChild(sc);
  };
  var conv = function (k) { if (gOn && gconv[k]) window.gtag('event', 'conversion', { send_to: gads + '/' + gconv[k] }); };
  var ckBar = function () {
    var old = d.querySelector('.ck'); if (old) old.remove();
    var bar = d.createElement('div'); bar.className = 'ck'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Aviso de cookies');
    bar.innerHTML = '<p>Usamos cookies do Google Ads só para saber se a visita veio de um anúncio e virou contato. Sem remarketing e sem dados de saúde. <a href="/politica-de-privacidade">Saiba mais</a></p><div class="ck__btns"><button type="button" class="btn btn--sm btn--ghost" data-ck="n">Recusar</button><button type="button" class="btn btn--sm" data-ck="s">Aceitar</button></div>';
    d.body.appendChild(bar);
    bar.addEventListener('click', function (e) { var b3 = e.target.closest('[data-ck]'); if (!b3) return; var v = b3.getAttribute('data-ck'); ck(v); bar.remove(); if (v === 's') gLoad(); else if (gOn) location.reload(); });
  };
  if (gads) {
    var choice = ck(); if (choice === 's') gLoad(); else if (choice !== 'n') ckBar();
    d.addEventListener('click', function (e) { if (e.target.closest('[data-ck-open]')) ckBar(); });
  }

  // clique no WhatsApp vindo de anúncio: um código curto vai na mensagem e liga a conversa à campanha no CRM
  var refCode = function () { var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; var s = ''; var r = new Uint8Array(5); (window.crypto || window.msCrypto).getRandomValues(r); for (var i = 0; i < 5; i++) s += a[r[i] % a.length]; return s; };
  d.addEventListener('click', function (e) {
    var a = e.target.closest('a[href*="wa.me/"]'); if (!a) return;
    var extra = null;
    if (isAd && /wa\.me\/\d/.test(a.href)) {
      try {
        var u = new URL(a.href); var code = a.getAttribute('data-ref') || refCode(); a.setAttribute('data-ref', code);
        var t = u.searchParams.get('text') || '';
        if (t.indexOf('Código do site:') < 0) a.href = u.origin + u.pathname + '?text=' + encodeURIComponent((t ? t + '\n\n' : '') + 'Código do site: ' + code); // %20, não +: o WhatsApp não troca + por espaço
        extra = { r: code, c: cmp, t: kw, m: med, g: gclid };
      } catch (er) { /* navegador antigo */ }
    }
    beacon('wa', extra); conv('wa');
  });
  d.querySelectorAll('[data-lead]').forEach(function (f) {
    var set = function (n, v) { var i = f.querySelector('[name=' + n + ']'); if (i) i.value = v; };
    set('src', src); set('cmp', cmp); set('kw', kw); set('med', med); set('gclid', gclid);
    if (ab) { var h = d.createElement('input'); h.type = 'hidden'; h.name = 'ab'; h.value = ab; f.appendChild(h); }
  });
  if (/[?&]enviado=1/.test(location.search)) conv('form');
  var menuOpen = false; var lastY = window.scrollY;

  if (statPath !== null && !/[?&](enviado|erro)=/.test(location.search)) beacon('view');
  // título da abertura palavra por palavra (Expressivas)
  if (viva) d.querySelectorAll('[data-words]').forEach(function (h) {
    var words = h.textContent.trim().split(/\s+/); h.setAttribute('aria-label', h.textContent.trim()); h.textContent = '';
    words.forEach(function (w, i) {
      var o = d.createElement('span'); o.className = 'w'; o.setAttribute('aria-hidden', 'true');
      var s = d.createElement('span'); s.style.setProperty('--i', i); s.textContent = w; o.appendChild(s); h.appendChild(o);
      if (i < words.length - 1) h.appendChild(d.createTextNode(' '));
    });
  });

  // topo: sombra ao rolar; nas Expressivas some ao descer e volta ao subir
  var parallax = viva && window.innerWidth >= 720 ? [].slice.call(d.querySelectorAll('[data-parallax]')) : [];
  var steps = viva ? [].slice.call(d.querySelectorAll('[data-steps]')) : [];
  var ticking = false;
  var frame = function () {
    ticking = false; var y = window.scrollY; var vh = window.innerHeight;
    if (header) {
      header.classList.toggle('is-scrolled', y > 12);
      if (viva && !menuOpen) { if (y > 320 && y - lastY > 6) header.classList.add('is-hidden'); else if (lastY - y > 6 || y < 120) header.classList.remove('is-hidden'); }
    }
    lastY = y;
    parallax.forEach(function (el) {
      var r = el.getBoundingClientRect(); if (r.bottom < -100 || r.top > vh + 100) return;
      var py = Math.max(-40, Math.min(40, (r.top + r.height / 2 - vh / 2) * -0.07));
      el.style.setProperty('--py', py.toFixed(1) + 'px');
    });
    steps.forEach(function (el) {
      var r = el.getBoundingClientRect(); var p = Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (r.height + vh * 0.3)));
      el.style.setProperty('--p', p.toFixed(3));
    });
  };
  var onScroll = function () { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  window.addEventListener('scroll', onScroll, { passive: true }); frame();

  // menu do celular
  var btn = d.querySelector('[data-menu]'); var panel = d.querySelector('[data-menu-panel]');
  if (btn && panel) {
    var set = function (open) { menuOpen = open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); panel.hidden = !open; if (header) { header.classList.remove('is-hidden'); if (open) header.classList.add('is-scrolled'); } if (!open) frame(); };
    btn.addEventListener('click', function () { set(panel.hidden); });
    panel.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
  }

  // menu de vidro: a pílula acompanha o mouse e, ao rolar, a seção que está na tela
  var navUl = d.querySelector('[data-navpill]'); var pill = navUl && navUl.querySelector('.nav__pill');
  if (pill) {
    var links = [].slice.call(navUl.querySelectorAll('a')); var current = null;
    var place = function (a, instant) {
      if (!a || !a.offsetParent) { pill.style.opacity = '0'; return; }
      if (instant || reduce) pill.style.transition = 'none';
      pill.style.width = a.offsetWidth + 'px'; pill.style.height = a.offsetHeight + 'px';
      pill.style.transform = 'translate(' + a.offsetLeft + 'px,' + a.offsetTop + 'px)'; pill.style.opacity = '1';
      if (instant || reduce) { void pill.offsetWidth; pill.style.transition = ''; }
    };
    var setCurrent = function (a) { current = a; links.forEach(function (x) { x.classList.toggle('is-on', x === a); }); place(a); };
    navUl.addEventListener('mouseover', function (e) { var a = e.target.closest('a'); if (a) place(a); });
    navUl.addEventListener('mouseleave', function () { place(current); });
    window.addEventListener('resize', function () { place(current, true); });
    if ('IntersectionObserver' in window) {
      var byId = {}; links.forEach(function (a) { var id = (a.getAttribute('href') || '').slice(1); var el = id && d.getElementById(id); if (el) byId[id] = a; });
      var spy = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) setCurrent(byId[x.target.id]); }); }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(byId).forEach(function (id) { spy.observe(d.getElementById(id)); });
      var top = d.getElementById('inicio'); if (top) new IntersectionObserver(function (es) { if (es[0].isIntersecting) { current = null; links.forEach(function (x) { x.classList.remove('is-on'); }); pill.style.opacity = '0'; } }, { rootMargin: '-45% 0px -50% 0px' }).observe(top);
    }
  }

  // celular: barra fixa com a ação principal; some na abertura e quando a seção de destino está na tela
  var bar = d.querySelector('[data-ctabar]');
  if (bar) {
    body.classList.add('has-ctabar');
    var tgt = d.querySelector(bar.getAttribute('data-target'));
    var bt = false;
    var updBar = function () {
      bt = false; var r = tgt && tgt.getBoundingClientRect();
      var inView = r && r.top < window.innerHeight * 0.9 && r.bottom > 80;
      var show = window.scrollY > window.innerHeight * 0.55 && !inView && !menuOpen;
      bar.classList.toggle('is-on', show);
      // no celular, o botão de pausar animações entra na barra (não fica por cima do texto)
      var mtb = d.querySelector('[data-motion-toggle]'); var inner = bar.firstElementChild;
      if (mtb && window.innerWidth <= 700) { if (show && mtb.parentNode !== inner) inner.insertBefore(mtb, inner.firstChild); else if (!show && mtb.parentNode === inner) body.appendChild(mtb); }
      if (show) bar.removeAttribute('inert'); else bar.setAttribute('inert', '');
    };
    window.addEventListener('scroll', function () { if (!bt) { bt = true; requestAnimationFrame(updBar); } }, { passive: true });
    window.addEventListener('resize', updBar); updBar();
  }

  // pausar animações contínuas (a escolha fica guardada neste aparelho)
  var mt = d.querySelector('[data-motion-toggle]');
  if (mt) {
    var html = d.documentElement; var lbl = mt.querySelector('span');
    var setPaused = function (on) {
      html.classList.toggle('is-paused', on); mt.setAttribute('aria-pressed', on ? 'true' : 'false');
      lbl.textContent = on ? 'Retomar animações' : 'Pausar animações'; mt.setAttribute('aria-label', lbl.textContent);
      mt.querySelector('svg').innerHTML = on ? '<path fill="currentColor" d="M10 6.5v19L25 16z"/>' : '<path fill="currentColor" d="M10 7h4v18h-4zM18 7h4v18h-4z"/>';
      try { localStorage.setItem('mz_paused', on ? '1' : ''); } catch (e) { /* privado */ }
    };
    var saved = ''; try { saved = localStorage.getItem('mz_paused') || ''; } catch (e) { /* privado */ }
    setPaused(!!saved);
    mt.addEventListener('click', function () { setPaused(!html.classList.contains('is-paused')); });
  }

  // formulário: se der erro, o que foi digitado volta (fica só nesta aba) e o aviso recebe o foco
  d.querySelectorAll('[data-lead]').forEach(function (f) {
    var key = 'mz_lead_' + location.pathname; var names = ['nome', 'whatsapp', 'email', 'mensagem'];
    f.addEventListener('submit', function () {
      var v = {}; names.forEach(function (n) { var el = f.querySelector('[name=' + n + ']'); if (el) v[n] = el.value; });
      try { sessionStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* privado */ }
      var b = f.querySelector('button:not([type=button])'); if (b) b.setAttribute('aria-busy', 'true');
    });
    var err = d.querySelector('[data-lead-err]');
    if (err) {
      try { var v = JSON.parse(sessionStorage.getItem(key) || '{}'); names.forEach(function (n) { var el = f.querySelector('[name=' + n + ']'); if (el && v[n]) el.value = v[n]; }); } catch (e) { /* sem dados */ }
      // depois do carregamento (a ida até #form tira o foco se for antes)
      var focusErr = function () { setTimeout(function () { err.focus(); }, 60); };
      if (d.readyState === 'complete') focusErr(); else window.addEventListener('load', focusErr);
    } else if (/[?&]enviado=/.test(location.search)) { try { sessionStorage.removeItem(key); } catch (e) { /* privado */ } }
  });
  window.addEventListener('pageshow', function () { d.querySelectorAll('[aria-busy="true"]').forEach(function (b) { b.removeAttribute('aria-busy'); }); });

  // copiar o Pix copia e cola
  d.querySelectorAll('[data-copy-pix]').forEach(function (b) { b.addEventListener('click', function () { var t = b.parentNode.querySelector('[data-copy-src]'); if (!t) return; t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { d.execCommand('copy'); } b.textContent = 'Código copiado ✓'; }); });

  // seções surgem ao rolar (Suaves e Expressivas)
  if (motion !== 'off' && !reduce && 'IntersectionObserver' in window) {
    var els = d.querySelectorAll('.sec__head, .split__text, .split__media, .card, .step, .mode, .person, .faq, .contacts, .book__intro, .final__in');
    var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('is-in'); io.unobserve(x.target); } }); }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach(function (el) { el.classList.add('rv'); io.observe(el); });
  }

  // agenda on-line: carrega perto da seção e acompanha a altura do conteúdo
  var fr = d.querySelector('.book__card iframe');
  if (fr) {
    var card = fr.closest('.book__card'); var origin = fr.getAttribute('data-origin'); var first = true;
    var load = function () { if (!fr.src) fr.src = fr.getAttribute('data-src'); };
    if ('IntersectionObserver' in window) { var o2 = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { load(); o2.disconnect(); } }, { rootMargin: '700px 0px' }); o2.observe(card); } else load();
    fr.addEventListener('load', function () { setTimeout(function () { card.classList.add('is-ready'); }, 300); });
    window.addEventListener('message', function (e) {
      if (e.origin !== origin || e.source !== fr.contentWindow || !e.data || e.data.type !== 'lm-agendar') return;
      if (e.data.h) fr.style.height = Math.max(320, Math.min(4000, Number(e.data.h) + 4)) + 'px';
      if (e.data.nav && /^\/agendar\/pronto\//.test(e.data.path || '')) { beacon('book'); conv('book'); }
      card.classList.add('is-ready');
      if (e.data.nav) { if (first) first = false; else { var r = card.getBoundingClientRect(); if (r.top < 0 || r.top > window.innerHeight * 0.6) card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } }
    });
    // o botão do WhatsApp some enquanto a pessoa preenche o agendamento (não cobre o formulário no celular)
    var wa = d.querySelector('.wa-float');
    if (wa && 'IntersectionObserver' in window) new IntersectionObserver(function (es) { wa.classList.toggle('is-hidden', es[0].isIntersecting); }, { threshold: 0.2 }).observe(card);
  }
})();
