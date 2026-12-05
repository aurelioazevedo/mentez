// Bem-Estar Mental: menu do celular, filtros (painel no celular), carregando, barra Agendar e envio da foto do perfil.
(function () {
  var d = document; var body = d.body;
  var mobile = function () { return window.innerWidth < 980; };

  // menu do celular
  var mb = d.querySelector('[data-menu]'); var mp = d.querySelector('[data-menu-panel]');
  if (mb && mp) {
    var setMenu = function (open, focusBack) {
      mb.setAttribute('aria-expanded', open ? 'true' : 'false'); mp.hidden = !open; body.classList.toggle('menu-open', open);
      mb.querySelector('.sr').textContent = open ? 'Fechar menu' : 'Abrir menu';
      if (open) { var a = mp.querySelector('a'); if (a) a.focus(); } else if (focusBack) mb.focus();
    };
    mb.addEventListener('click', function () { setMenu(mp.hidden); });
    mp.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !mp.hidden) setMenu(false, true); });
    d.addEventListener('click', function (e) { if (!mp.hidden && !e.target.closest('.top')) setMenu(false); });
    window.addEventListener('resize', function () { if (window.innerWidth > 860 && !mp.hidden) setMenu(false); });
  }

  // filtros: no computador buscam sozinhos; no celular abrem num painel e buscam ao tocar em Buscar
  var fb = d.querySelector('[data-fbox]');
  if (fb) {
    if (mobile()) fb.open = false;
    var sync = function () { body.classList.toggle('sheet-open', fb.open && mobile()); };
    fb.addEventListener('toggle', sync); // sem focar um campo ao abrir: no celular isso abriria o teclado à toa
    var close = fb.querySelector('[data-fclose]'); if (close) close.addEventListener('click', function () { fb.open = false; fb.querySelector('summary').focus(); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && fb.open && mobile()) { fb.open = false; fb.querySelector('summary').focus(); } });
    body.addEventListener('click', function (e) { if (e.target === body && fb.open && mobile()) fb.open = false; });
    window.addEventListener('resize', sync);
  }
  d.querySelectorAll('[data-filters] [data-auto]').forEach(function (el) {
    el.addEventListener('change', function () { if (mobile()) return; el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); });
  });

  // carregando: botão com indicador e resultados esmaecidos (evita toque duplo)
  var busy = function (f) { var b = f.querySelector('button:not([type=button])'); if (b) { b.setAttribute('aria-busy', 'true'); b.disabled = false; } var r = d.querySelector('[data-results]'); if (r && f.matches('[data-filters]')) r.classList.add('is-loading'); };
  d.querySelectorAll('[data-filters], form[data-busy]').forEach(function (f) { f.addEventListener('submit', function () { busy(f); if (fb && mobile()) { fb.open = false; } }); });
  window.addEventListener('pageshow', function () { d.querySelectorAll('[aria-busy="true"]').forEach(function (b) { b.removeAttribute('aria-busy'); }); d.querySelectorAll('.is-loading').forEach(function (r) { r.classList.remove('is-loading'); }); });

  // erro do formulário recebe o foco (leitores de tela anunciam)
  var ef = d.querySelector('[data-focus]'); if (ef) ef.focus();

  // perfil: barra Agendar fixa no celular quando o quadro de agendamento sai da tela
  var bar = d.querySelector('[data-ctabar]'); var book = d.querySelector('.prof__side .book');
  if (bar && book) {
    body.classList.add('has-ctabar');
    var tick = false;
    var upd = function () { tick = false; var r = book.getBoundingClientRect(); var vis = r.bottom > 0 && r.top < window.innerHeight; bar.classList.toggle('is-on', window.scrollY > 240 && !vis); };
    var on = function () { if (!tick) { tick = true; requestAnimationFrame(upd); } };
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on); upd();
  }

  // foto do perfil
  d.querySelectorAll('[data-photo]').forEach(function (inp) {
    inp.addEventListener('change', async function () {
      var f = inp.files[0]; if (!f) return; var lb = inp.closest('label'); lb.firstChild.textContent = 'Enviando…';
      try { var r = await fetch(inp.dataset.photo, { method: 'POST', headers: { 'Content-Type': f.type || 'application/octet-stream' }, body: f, credentials: 'same-origin' }); var j = await r.json(); if (j.ok) location.href = '/meu-perfil?ok=foto'; else { alert(j.error || 'Não foi possível enviar.'); lb.firstChild.textContent = 'Trocar foto'; } }
      catch (e) { alert('Falha de conexão.'); lb.firstChild.textContent = 'Trocar foto'; }
    });
  });
})();

// Confirmação antes de enviar (ex.: cancelar a assinatura do destaque)
// Janela no visual do portal (substitui confirm/alert do navegador)
function bemModal(msg, ask) {
  return new Promise(function (resolve) {
    var d = document.createElement('div'); d.className = 'bem-modal'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
    var box = document.createElement('div'); box.className = 'bem-modal-box';
    var p = document.createElement('p'); p.textContent = msg; box.appendChild(p);
    var row = document.createElement('div'); row.className = 'bem-modal-act';
    var ok = document.createElement('button'); ok.type = 'button'; ok.className = 'btn'; ok.textContent = ask ? 'Confirmar' : 'OK'; row.appendChild(ok);
    var no = null; if (ask) { no = document.createElement('button'); no.type = 'button'; no.className = 'btn btn--line'; no.textContent = 'Cancelar'; row.appendChild(no); }
    box.appendChild(row); d.appendChild(box); document.body.appendChild(d);
    var key = function (e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } };
    var done = function (v) { document.removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    document.addEventListener('keydown', key, true);
    ok.addEventListener('click', function () { done(true); }); if (no) no.addEventListener('click', function () { done(false); });
    d.addEventListener('click', function (e) { if (e.target === d) done(false); });
    (no || ok).focus();
  });
}
window.alert = function (m) { bemModal(String(m), false); };
document.addEventListener('submit', function (e) {
  var f = e.target; var m = f.getAttribute && f.getAttribute('data-confirm'); if (!m || f.__ok) return;
  e.preventDefault(); var sub = e.submitter;
  bemModal(m, true).then(function (yes) { if (!yes) return; f.__ok = true; if (f.requestSubmit) f.requestSubmit(sub && sub.form === f ? sub : undefined); else f.submit(); f.__ok = false; });
});
(function () {
// CRP: máscara 00/000000 (no celular abre o teclado numérico, que não tem “/”: a barra entra sozinha)
var crpFmt = function (v) { var d = String(v).replace(/\D/g, '').slice(0, 9); return d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; };
document.addEventListener('input', function (e) {
  var i = e.target; if (!(i instanceof HTMLInputElement) || i.name !== 'crp') return;
  var v = crpFmt(i.value); if (v !== i.value) { i.value = v; i.setSelectionRange(v.length, v.length); }
});
document.querySelectorAll('input[name=crp]').forEach(function (i) { i.setAttribute('inputmode', 'numeric'); if (!i.placeholder) i.placeholder = '09/12345'; if (/^\d{3,9}$/.test(i.value)) i.value = crpFmt(i.value); });
})();
