// Ajuda: resultados enquanto digita (sem recarregar a página)
(function () {
  var inp = document.querySelector('[data-kb-q]'); var box = document.querySelector('[data-kb-live]');
  if (!inp || !box) return;
  var t = null; var last = '';
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  inp.addEventListener('input', function () {
    clearTimeout(t); var v = inp.value.trim();
    if (v.length < 2) { box.hidden = true; return; }
    t = setTimeout(function () {
      if (v === last) return; last = v;
      fetch('/ajuda/busca.json?q=' + encodeURIComponent(v), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (list) {
        if (inp.value.trim() !== v) return;
        box.innerHTML = list.length ? list.map(function (h) { return '<a href="' + esc(h.u) + '"><b>' + esc(h.t) + (h.s ? ' <span>› ' + esc(h.s) + '</span>' : '') + '</b><small>' + esc(h.x) + '</small></a>'; }).join('')
          : '<p class="muted">Nada encontrado. Tente outras palavras ou pergunte ao Zelo.</p>';
        box.hidden = false;
      }).catch(function () {});
    }, 180);
  });
  inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') box.hidden = true; });
  document.addEventListener('click', function (e) { if (!box.contains(e.target) && e.target !== inp) box.hidden = true; });
})();
