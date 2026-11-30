// Configurações → Formulários: adicionar, remover e reordenar perguntas do formulário de primeira consulta.
(function () {
  var list = document.querySelector('[data-qrows]'); var tpl = document.querySelector('[data-qtpl]');
  if (!list || !tpl) return;
  // mostra só os campos que valem para o tipo escolhido
  document.addEventListener('change', function (e) { if (e.target.matches('[data-qrow] select[name=type]')) e.target.closest('[data-qrow]').setAttribute('data-type', e.target.value); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-q]'); if (!b) return;
    var act = b.getAttribute('data-q'); var row = b.closest('[data-qrow]');
    if (act === 'add') { var n = tpl.content.firstElementChild.cloneNode(true); list.appendChild(n); var inp = n.querySelector('input[name=label]'); if (inp) inp.focus(); return; }
    if (!row) return;
    if (act === 'del') { if (list.querySelectorAll('[data-qrow]').length > 1) row.remove(); else row.querySelectorAll('input').forEach(function (i) { i.value = ''; }); }
    if (act === 'up' && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
    if (act === 'down' && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
  });
})();
