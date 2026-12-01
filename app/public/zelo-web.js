// Zelo na web: chat do atendente virtual no site da clínica e no perfil do Bem-Estar Mental.
// <script src="/static/zelo-web.js" data-ep="/_zelo" defer></script>  (ep = endereço da conversa, no mesmo domínio)
(function () {
  if (window.__zeloWeb) return; window.__zeloWeb = 1;
  var me = document.currentScript || document.querySelector('script[data-ep][src*="zelo-web"]');
  var EP = (me && me.getAttribute('data-ep')) || '/_zelo';
  var d = document; var KEY = 'zelo-web-k';
  var store = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } } };
  var k = store.get(KEY);
  if (!k || k.length < 16) {
    var a = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(a);
    k = Array.prototype.map.call(a, function (x) { return 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[x % 64]; }).join('').slice(0, 16);
    store.set(KEY, k);
  }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (s) {
    return esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>')
      .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener nofollow">$1</a>').replace(/\n/g, '<br>');
  };
  var accent = (function () {
    var cs = getComputedStyle(d.body || d.documentElement);
    var v = (cs.getPropertyValue('--accent') || cs.getPropertyValue('--brand') || '').trim();
    return /^#[0-9a-f]{3,8}$|^rgb/i.test(v) ? v : '#0D7C77';
  })();

  fetch(EP + '?k=' + encodeURIComponent(k), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (cfg) {
    if (!cfg || !cfg.on) return;
    build(cfg);
  }).catch(function () { /* sem chat */ });

  function build(cfg) {
    var css = '' +
      '.zw{--zc:' + accent + ';font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2433}' +
      '.zw *{box-sizing:border-box}' +
      '.zw-fab{position:fixed;z-index:99980;right:18px;bottom:max(18px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:10px;height:56px;padding:0 20px 0 8px;border:0;border-radius:999px;background:var(--zc);color:#fff;font:600 15px/1 inherit;font-family:inherit;cursor:pointer;box-shadow:0 14px 34px -12px rgba(0,0,0,.45);transition:transform .2s ease}' +
      '.zw-fab:hover{transform:translateY(-2px)}.zw-fab:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
      '.zw-av{width:40px;height:40px;border-radius:50%;background:#fff;color:var(--zc);display:grid;place-items:center;font-weight:800;font-size:18px;flex:0 0 40px}' +
      '.zw-dot{position:absolute;left:38px;top:9px;width:11px;height:11px;border-radius:50%;background:#22c55e;border:2px solid var(--zc)}' +
      '.zw-panel{position:fixed;z-index:99990;right:18px;bottom:max(18px,env(safe-area-inset-bottom));width:min(390px,calc(100vw - 24px));height:min(600px,calc(100dvh - 36px));display:flex;flex-direction:column;background:#fff;border-radius:20px;box-shadow:0 30px 70px -20px rgba(0,0,0,.45),0 0 0 1px rgba(0,0,0,.06);overflow:hidden;transform-origin:bottom right;animation:zw-in .22s ease-out}' +
      '.zw-panel[hidden]{display:none}' +
      '@keyframes zw-in{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}' +
      '.zw-head{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 16px;background:var(--zc);color:#fff}' +
      '.zw-head .zw-av{width:38px;height:38px;flex-basis:38px}.zw-head b{display:block;font-size:16px}.zw-head small{opacity:.9;font-size:12.5px}' +
      '.zw-x{margin-left:auto;width:36px;height:36px;border:0;border-radius:10px;background:rgba(255,255,255,.16);color:#fff;font-size:20px;line-height:1;cursor:pointer}' +
      '.zw-x:focus-visible{outline:2px solid #fff}' +
      '.zw-log{flex:1;overflow-y:auto;padding:16px 14px;background:#f6f7f9;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin;scrollbar-color:var(--zc) transparent}' +
      '.zw-m{max-width:84%;padding:9px 13px;border-radius:16px;word-wrap:break-word;overflow-wrap:anywhere;font-size:14.5px}' +
      '.zw-m a{color:inherit;text-decoration:underline}' +
      '.zw-z{align-self:flex-start;background:#fff;border:1px solid rgba(0,0,0,.07);border-bottom-left-radius:5px}' +
      '.zw-me{align-self:flex-end;background:var(--zc);color:#fff;border-bottom-right-radius:5px}' +
      '.zw-typing{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;background:#fff;border:1px solid rgba(0,0,0,.07);border-radius:16px;border-bottom-left-radius:5px}' +
      '.zw-typing i{width:7px;height:7px;border-radius:50%;background:#9aa3af;animation:zw-b 1.2s infinite}.zw-typing i:nth-child(2){animation-delay:.15s}.zw-typing i:nth-child(3){animation-delay:.3s}' +
      '@keyframes zw-b{0%,60%,100%{opacity:.35;transform:none}30%{opacity:1;transform:translateY(-3px)}}' +
      '.zw-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px;background:#f6f7f9}' +
      '.zw-chip{border:1px solid color-mix(in srgb,var(--zc) 40%,transparent);background:#fff;color:var(--zc);border-radius:999px;padding:7px 12px;font:600 13px/1 inherit;font-family:inherit;cursor:pointer}' +
      '.zw-chip:hover{background:color-mix(in srgb,var(--zc) 8%,#fff)}' +
      '.zw-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(0,0,0,.07);background:#fff}' +
      '.zw-form textarea{flex:1;resize:none;height:44px;max-height:120px;padding:11px 12px;border:1px solid rgba(0,0,0,.14);border-radius:12px;font:15px/1.35 inherit;font-family:inherit;color:inherit;background:#fff}' +
      '.zw-form textarea:focus{outline:2px solid color-mix(in srgb,var(--zc) 55%,transparent);border-color:transparent}' +
      '.zw-send{width:44px;height:44px;border:0;border-radius:12px;background:var(--zc);color:#fff;cursor:pointer;display:grid;place-items:center}' +
      '.zw-send:disabled{opacity:.5;cursor:default}.zw-send svg{width:20px;height:20px}' +
      '.zw-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px 10px;background:#fff;font-size:12px;color:#5b6472}' +
      '.zw-wa{display:inline-flex;align-items:center;gap:6px;color:#128C4A;font-weight:700;text-decoration:none;white-space:nowrap}.zw-wa svg{width:16px;height:16px}' +
      '@media (max-width:560px){.zw-fab{padding:0 8px;height:56px}.zw-fab .zw-t{display:none}.zw-panel{right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}}' +
      '@media (prefers-reduced-motion:reduce){.zw-panel,.zw-typing i{animation:none}.zw-fab{transition:none}}';
    var st = d.createElement('style'); st.textContent = css; d.head.appendChild(st);
    var root = d.createElement('div'); root.className = 'zw';
    var ini = esc((cfg.name || 'Z').charAt(0).toUpperCase());
    var waHref = cfg.wa ? 'https://wa.me/' + cfg.wa + '?text=' + encodeURIComponent('Olá! Vim pelo chat do site e queria continuar por aqui.') : '';
    var WA = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.7c-2 0-4-.6-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.7 10.7 0 1 1 16 26.7z"/></svg>';
    root.innerHTML = '<button type="button" class="zw-fab" aria-haspopup="dialog" aria-expanded="false"><span class="zw-av">' + ini + '</span><span class="zw-dot" aria-hidden="true"></span><span class="zw-t">Fale com ' + esc(cfg.name) + '</span></button>' +
      '<section class="zw-panel" role="dialog" aria-label="Conversa com ' + esc(cfg.name) + '" hidden>' +
      '<header class="zw-head"><span class="zw-av">' + ini + '</span><div><b>' + esc(cfg.name) + '</b><small>Assistente virtual' + (cfg.clinic ? ' · ' + esc(cfg.clinic) : '') + '</small></div><button type="button" class="zw-x" aria-label="Fechar conversa">×</button></header>' +
      '<div class="zw-log" aria-live="polite"></div>' +
      '<div class="zw-chips"></div>' +
      '<form class="zw-form"><label style="position:absolute;left:-9999px" for="zw-in">Sua mensagem</label><textarea id="zw-in" rows="1" maxlength="800" placeholder="Escreva sua mensagem…" enterkeyhint="send"></textarea>' +
      '<button class="zw-send" aria-label="Enviar"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/></svg></button></form>' +
      '<footer class="zw-foot"><span>Não envie dados de saúde por aqui.</span>' + (waHref ? '<a class="zw-wa" href="' + waHref + '" target="_blank" rel="noopener">' + WA + 'Continuar no WhatsApp</a>' : '') + '</footer>' +
      '</section>';
    d.body.appendChild(root);
    var fab = root.querySelector('.zw-fab'); var panel = root.querySelector('.zw-panel'); var log = root.querySelector('.zw-log');
    var chips = root.querySelector('.zw-chips'); var form = root.querySelector('.zw-form'); var ta = root.querySelector('textarea'); var send = root.querySelector('.zw-send');
    // não cobre o botão do WhatsApp nem a barra fixa de agendar: sobe acima deles
    function lift() {
      var top = innerHeight;
      d.querySelectorAll('.wa-float, [data-ctabar], .cta-bar').forEach(function (el) {
        var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
        var r = el.getBoundingClientRect(); if (r.height && r.top < innerHeight && r.bottom > innerHeight - 160 && r.right > innerWidth - 140) top = Math.min(top, r.top);
      });
      fab.style.bottom = top < innerHeight ? (innerHeight - top + 12) + 'px' : '';
    }
    lift(); addEventListener('resize', lift); addEventListener('scroll', function () { requestAnimationFrame(lift); }, { passive: true }); setInterval(lift, 1200);
    var busy = false;
    function add(who, text) {
      var m = d.createElement('div'); m.className = 'zw-m ' + (who === 'me' ? 'zw-me' : 'zw-z'); m.innerHTML = fmt(text); log.appendChild(m); log.scrollTop = log.scrollHeight;
    }
    function typing(on) {
      var t = log.querySelector('.zw-typing');
      if (on && !t) { t = d.createElement('div'); t.className = 'zw-typing'; t.setAttribute('aria-label', cfg.name + ' está digitando'); t.innerHTML = '<i></i><i></i><i></i>'; log.appendChild(t); log.scrollTop = log.scrollHeight; }
      if (!on && t) t.remove();
    }
    function setChips(list) {
      chips.innerHTML = '';
      list.forEach(function (c) { var b = d.createElement('button'); b.type = 'button'; b.className = 'zw-chip'; b.textContent = c; b.onclick = function () { go(c); }; chips.appendChild(b); });
    }
    add('zelo', cfg.hello);
    (cfg.msgs || []).forEach(function (m) { add(m.who, m.text); });
    if (!(cfg.msgs || []).length) setChips(['Quero ver horários', 'Quanto custa a sessão?', 'Atende on-line?']);
    function open(v) {
      panel.hidden = !v; fab.hidden = v; fab.setAttribute('aria-expanded', v ? 'true' : 'false');
      if (v) { setTimeout(function () { ta.focus(); }, 60); log.scrollTop = log.scrollHeight; } else fab.focus();
    }
    fab.onclick = function () { open(true); };
    root.querySelector('.zw-x').onclick = function () { open(false); };
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) open(false); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : go(ta.value); } });
    ta.addEventListener('input', function () { ta.style.height = '44px'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
    form.addEventListener('submit', function (e) { e.preventDefault(); go(ta.value); });
    function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
    function go(text) {
      text = String(text || '').trim(); if (!text || busy) return;
      busy = true; send.disabled = true; setChips([]); add('me', text); ta.value = ''; ta.style.height = '44px'; typing(true);
      var ctl = window.AbortController ? new AbortController() : null; var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 90000);
      fetch(EP, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: k, t: text }), signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); })
        .then(function (j) {
          var parts = j.parts && j.parts.length ? j.parts : [j.error || 'Não consegui responder agora. Tente de novo em instantes ou fale pelo WhatsApp.'];
          var p = Promise.resolve();
          parts.forEach(function (t, i) { p = p.then(function () { if (i) { typing(true); return wait(Math.min(1400, 300 + t.length * 8)); } }).then(function () { typing(false); add('zelo', t); }); });
          return p;
        })
        .catch(function () { typing(false); add('zelo', 'A conexão falhou. Tente de novo em instantes ou fale pelo WhatsApp.'); })
        .then(function () { clearTimeout(tm); typing(false); busy = false; send.disabled = false; });
    }
  }
})();
