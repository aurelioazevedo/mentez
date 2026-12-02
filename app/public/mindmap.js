// Mapa mental da sessão: desenho em SVG (centro, ramos coloridos dos dois lados, itens) + editor ao lado.
// Tudo acontece neste navegador; o servidor só recebe o mapa ao salvar.
(function () {
  // botões que avisam que estão trabalhando (ex.: “Montando o mapa…”)
  document.querySelectorAll('form[data-busy]').forEach(function (f) { f.addEventListener('submit', function () { var b = f.querySelector('button'); if (b) { b.disabled = true; b.textContent = f.getAttribute('data-busy'); } }); });
  // objetivos: mostra o % ao arrastar
  document.querySelectorAll('.ev-goal-r input[type=range]').forEach(function (r) { r.addEventListener('input', function () { var o = r.parentNode.querySelector('output'); if (o) o.textContent = r.value + '%'; }); });
  // sugestões de pergunta ao prontuário
  document.querySelectorAll('[data-ask]').forEach(function (b) { b.addEventListener('click', function () { var f = document.querySelector('.ev-askf'); f.querySelector('input').value = b.getAttribute('data-ask'); if (f.requestSubmit) f.requestSubmit(); else f.submit(); }); });
  var form = document.querySelector('[data-mm]'); if (!form) return;
  var data = JSON.parse(form.querySelector('[data-mm-data]').textContent);
  var types = data.types; var state = data.map; var dirty = false;
  var svg = form.querySelector('[data-mm-svg]'); var edit = form.querySelector('[data-mm-edit]'); var hint = form.querySelector('.mm-hint');
  var NS = 'http://www.w3.org/2000/svg';
  var FONT = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
  var tinfo = {}; types.forEach(function (t) { tinfo[t.k] = t; });
  var el = function (tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  function wrap(s, max) {
    var words = String(s).split(/\s+/); var lines = []; var cur = '';
    words.forEach(function (w) { if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); });
    if (cur) lines.push(cur);
    if (lines.length > 3) { lines = lines.slice(0, 3); lines[2] = lines[2].replace(/.{0,2}$/, '…'); }
    return lines;
  }
  function draw() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var br = state.branches.filter(function (b) { return b.items.length; });
    var showAll = !br.length; if (showAll) br = state.branches.slice();
    // divide os ramos entre direita e esquerda equilibrando a altura
    var L = []; var R = []; var hL = 0; var hR = 0;
    var blockH = function (b) { return Math.max(1, b.items.reduce(function (a, it) { return a + Math.max(1, wrap(it.t, 21).length); }, 0)) * 22 + Math.max(0, b.items.length - 1) * 10 + 24; };
    br.forEach(function (b) { var h = blockH(b); if (hR <= hL) { R.push(b); hR += h + 18; } else { L.push(b); hL += h + 18; } });
    var W = 1060; var H = Math.max(520, Math.max(hL, hR) + 80); var cx = W / 2; var cy = H / 2;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
    el('rect', { x: 0, y: 0, width: W, height: H, fill: '#FBFCFE' }, svg);
    var gLinks = el('g', {}, svg); var gNodes = el('g', {}, svg);
    function side(list, dir, total) {
      var y = cy - total / 2 + 9;
      list.forEach(function (b) {
        var t = tinfo[b.type]; var h = blockH(b); var by = y + h / 2;
        var bx = cx + dir * 215;
        el('path', { d: 'M' + cx + ' ' + cy + ' C ' + (cx + dir * 130) + ' ' + cy + ', ' + (cx + dir * 120) + ' ' + by + ', ' + (bx - dir * 92) + ' ' + by, fill: 'none', stroke: t.c, 'stroke-width': 3, 'stroke-opacity': showAll ? 0.25 : 0.7 }, gLinks);
        var bw = 184; var g = el('g', {}, gNodes);
        el('rect', { x: bx - bw / 2, y: by - 17, width: bw, height: 34, rx: 17, fill: t.c, 'fill-opacity': showAll ? 0.35 : 1 }, g);
        var tx = el('text', { x: bx, y: by + 5, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 14.5, 'font-weight': 700, fill: '#fff' }, g); tx.textContent = t.l;
        var iy = y + 12;
        b.items.forEach(function (it) {
          var lines = wrap(it.t, 21); var ih = lines.length * 22 + 6; var icy = iy + ih / 2;
          var ix = cx + dir * 330; var iw = 200;
          el('path', { d: 'M' + (bx + dir * 92) + ' ' + by + ' C ' + (bx + dir * 120) + ' ' + by + ', ' + (ix - dir * 40) + ' ' + icy + ', ' + ix + ' ' + icy, fill: 'none', stroke: t.c, 'stroke-width': 1.6, 'stroke-opacity': 0.55 }, gLinks);
          var gi = el('g', { tabindex: 0, 'data-q': it.q || '', style: 'cursor:help' }, gNodes);
          var rx0 = dir > 0 ? ix : ix - iw;
          el('rect', { x: rx0, y: iy, width: iw, height: ih, rx: 10, fill: '#fff', stroke: t.c, 'stroke-opacity': 0.45 }, gi);
          var tt = el('title', {}, gi); tt.textContent = it.q ? 'Do registro: “' + it.q + '”' : it.t;
          lines.forEach(function (ln, k) { var te = el('text', { x: rx0 + 12, y: iy + 19 + k * 22, 'font-family': FONT, 'font-size': 15, fill: '#1d2433' }, gi); te.textContent = ln; });
          iy += ih + 10;
        });
        y += h + 18;
      });
    }
    side(R, 1, hR); side(L, -1, hL);
    // centro por cima das linhas
    var cl = wrap(state.center || 'Tema da sessão', 20); var ch = cl.length * 22 + 26;
    el('rect', { x: cx - 112, y: cy - ch / 2, width: 224, height: ch, rx: 20, fill: '#0D2246' }, gNodes);
    cl.forEach(function (ln, k) { var te = el('text', { x: cx, y: cy - ch / 2 + 30 + k * 22, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 16, 'font-weight': 700, fill: '#fff' }, gNodes); te.textContent = ln; });
  }
  // trecho de origem ao tocar num item (no celular não há “passar o mouse”)
  svg.addEventListener('click', function (e) { var g = e.target.closest('[data-q]'); if (g && hint) hint.textContent = g.getAttribute('data-q') ? 'Do registro: “' + g.getAttribute('data-q') + '”' : 'Item escrito por você.'; });

  // ---------- editor ----------
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function buildEditor() {
    var h = '<label class="fld"><span>Tema central</span><input data-c maxlength="120" value="' + esc(state.center) + '"></label>';
    state.branches.forEach(function (b, bi) {
      var t = tinfo[b.type];
      h += '<details class="mm-br"' + (b.items.length ? ' open' : '') + '><summary><i style="background:' + t.c + '"></i>' + esc(t.l) + ' <small>(' + b.items.length + ')</small></summary><ul>';
      b.items.forEach(function (it, ii) {
        h += '<li><input data-b="' + bi + '" data-i="' + ii + '" maxlength="160" value="' + esc(it.t) + '" aria-label="Item de ' + esc(t.l) + '">' +
          '<span class="mm-ib"><button type="button" data-up="' + bi + ':' + ii + '" aria-label="Subir">↑</button><button type="button" data-dn="' + bi + ':' + ii + '" aria-label="Descer">↓</button><button type="button" data-rm="' + bi + ':' + ii + '" aria-label="Remover">✕</button></span>' +
          (it.q ? '<small class="muted">“' + esc(it.q) + '”</small>' : '') + '</li>';
      });
      h += '</ul>' + (b.items.length < 12 ? '<button type="button" class="link small" data-add="' + bi + '">+ adicionar</button>' : '') + '</details>';
    });
    edit.innerHTML = h;
  }
  function changed() { dirty = true; draw(); }
  edit.addEventListener('input', function (e) {
    var x = e.target;
    if (x.hasAttribute('data-c')) state.center = x.value;
    else if (x.hasAttribute('data-b')) state.branches[+x.dataset.b].items[+x.dataset.i].t = x.value;
    changed();
  });
  edit.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var pos = function (s) { return s.split(':').map(Number); };
    if (b.dataset.add != null) { var br = state.branches[+b.dataset.add]; br.items.push({ t: '', q: '' }); buildEditor(); changed(); var ins = edit.querySelectorAll('input[data-b="' + b.dataset.add + '"]'); if (ins.length) ins[ins.length - 1].focus(); return; }
    var k = b.dataset.rm || b.dataset.up || b.dataset.dn; if (!k) return;
    var p = pos(k); var items = state.branches[p[0]].items;
    if (b.dataset.rm) items.splice(p[1], 1);
    else if (b.dataset.up && p[1] > 0) items.splice(p[1] - 1, 0, items.splice(p[1], 1)[0]);
    else if (b.dataset.dn && p[1] < items.length - 1) items.splice(p[1] + 1, 0, items.splice(p[1], 1)[0]);
    buildEditor(); changed();
  });
  form.addEventListener('submit', function () {
    state.branches.forEach(function (b) { b.items = b.items.filter(function (it) { return String(it.t).trim(); }); });
    form.querySelector('[data-mm-out]').value = JSON.stringify(state); dirty = false;
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- imagem e impressão ----------
  form.querySelector('[data-mm-png]').addEventListener('click', function () {
    var vb = svg.viewBox.baseVal; var s = new XMLSerializer().serializeToString(svg);
    var img = new Image(); var url = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = function () {
      var cv = document.createElement('canvas'); cv.width = vb.width * 2; cv.height = vb.height * 2;
      var cx = cv.getContext('2d'); cx.scale(2, 2); cx.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      cv.toBlob(function (bl) { var a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'mapa-da-sessao.png'; document.body.appendChild(a); a.click(); a.remove(); }, 'image/png');
    };
    img.src = url;
  });
  form.querySelector('[data-mm-print]').addEventListener('click', function () { window.print(); });

  buildEditor(); draw();
})();
