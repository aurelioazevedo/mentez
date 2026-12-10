// Jogos — terceiro lote: jogos de blocos (encaixar peças no tabuleiro e blocos que caem). Carregado depois de
// brinquedoteca-jogos2.js e antes de brinquedoteca.js. Mesmo contrato dos outros jogos: init (só do lado da terapeuta),
// prepare (sorteios), reduce, view, mount, patch, mascot e summary. As peças novas saem de um sorteio com semente
// guardada no estado: as duas telas calculam a mesma sequência.
(window.MZPlayExtra = window.MZPlayExtra || []).push((H) => {
  const { esc, clone, A } = H;
  const G = {};
  const seed0 = () => Math.floor(Math.random() * 4294967295);
  const R = (s) => { s.seed = (Math.imul(s.seed >>> 0, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; };
  const planned = new Set(); // temporizadores já marcados (para não reiniciar a cada redesenho)
  const plan = (ctx, key, ms, a) => { if (planned.has(key)) return; planned.add(key); if (planned.size > 600) planned.clear(); ctx.later(key.split(':')[0], ms, a); };
  const COR = ['', '#ef4444', '#f59e0b', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'];

  // ======================================================================
  // Peças de encaixar: formas-base e todas as rotações (índice fixo, igual nas duas telas)
  // ======================================================================
  const normC = (cells) => { const r0 = Math.min(...cells.map((c) => c[0])); const c0 = Math.min(...cells.map((c) => c[1])); return cells.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); };
  const rotC = (cells) => normC(cells.map(([r, c]) => [c, -r]));
  const BASES = [
    ['ponto', [[0, 0]], 1], ['d2', [[0, 0], [0, 1]], 1], ['d3', [[0, 0], [0, 1], [0, 2]], 1], ['d4', [[0, 0], [0, 1], [0, 2], [0, 3]], 1], ['d5', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], 0],
    ['q2', [[0, 0], [0, 1], [1, 0], [1, 1]], 1], ['q3', [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], 0], ['r23', [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], 0],
    ['c3', [[0, 0], [1, 0], [1, 1]], 1], ['l4', [[0, 0], [1, 0], [2, 0], [2, 1]], 1], ['j4', [[0, 1], [1, 1], [2, 1], [2, 0]], 1], ['t4', [[0, 0], [0, 1], [0, 2], [1, 1]], 1],
    ['s4', [[0, 1], [0, 2], [1, 0], [1, 1]], 1], ['z4', [[0, 0], [0, 1], [1, 1], [1, 2]], 1], ['l5', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], 0],
  ];
  const PIECES = []; const BYBASE = []; // BYBASE[b] = índices das rotações da forma b
  BASES.forEach(([, cells], b) => {
    const seen = new Set(); let c = normC(cells); BYBASE[b] = [];
    for (let i = 0; i < 4; i++) { const k = JSON.stringify(c); if (!seen.has(k)) { seen.add(k); BYBASE[b].push(PIECES.length); PIECES.push(c); } c = rotC(c); }
  });
  const size = (p) => [Math.max(...PIECES[p].map((x) => x[0])) + 1, Math.max(...PIECES[p].map((x) => x[1])) + 1];
  const fits = (g, n, p, r, c) => PIECES[p].every(([dr, dc]) => { const rr = r + dr; const cc = c + dc; return rr >= 0 && cc >= 0 && rr < n && cc < n && !g[rr * n + cc]; });
  const anyFit = (g, n, p) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (fits(g, n, p, r, c)) return true; return false; };
  // três peças novas; tenta garantir que ao menos uma caiba no tabuleiro
  function deal(s, easy, emo) {
    const bases = BASES.map((x, i) => (easy && !x[2] ? -1 : i)).filter((i) => i >= 0);
    let tray = [];
    for (let k = 0; k < 25; k++) {
      tray = [0, 1, 2].map(() => { const b = bases[Math.floor(R(s) * bases.length)]; const rots = BYBASE[b]; const p = rots[Math.floor(R(s) * rots.length)];
        return { p, c: emo ? 0 : 1 + Math.floor(R(s) * 8), e: emo ? Math.floor(R(s) * EMOS.length) : 0 }; });
      if (tray.some((t) => anyFit(s.g, s.n, t.p))) break;
    }
    s.tray = tray;
  }
  const canPlay = (s) => s.tray.some((t) => t && anyFit(s.g, s.n, t.p));

  const EMOS = [
    { k: 'alegria', n: 'Alegria', ico: '😄', c: '#facc15', ask: ['Conte uma vez em que você ficou muito alegre.', 'O que te deixa alegre na escola ou em casa?', 'Com quem você mais dá risada?'] },
    { k: 'tristeza', n: 'Tristeza', ico: '😢', c: '#60a5fa', ask: ['Conte uma vez em que você ficou triste.', 'O que ajuda quando você está triste?', 'Quem você procura quando fica triste?'] },
    { k: 'raiva', n: 'Raiva', ico: '😠', c: '#ef4444', ask: ['Conte uma vez em que você sentiu raiva.', 'Em que parte do corpo a raiva aparece?', 'O que ajuda a raiva a esfriar?'] },
    { k: 'medo', n: 'Medo', ico: '😨', c: '#a78bfa', ask: ['Conte uma coisa que te dá medo.', 'O que você faz quando sente medo?', 'Quem te ajuda a ter coragem?'] },
    { k: 'calma', n: 'Calma', ico: '😌', c: '#34d399', ask: ['Em que lugar você se sente calmo?', 'O que você faz para se acalmar?', 'Conte um momento tranquilo do seu dia.'] },
  ];
  const cellColor = (v, emo) => (emo ? EMOS[v - 1]?.c : COR[v]) || '#94a3b8';

  // fábrica dos jogos de encaixar: solo, em dupla (vez alternada, pontos de cada um) e das emoções
  function encaixe({ duo = false, emo = false, name }) {
    const ui = { sel: null, drag: null };
    const game = {
      turn: duo,
      options: [{ k: 'nivel', label: 'Nível', type: 'select', choices: [['facil', 'Mais fácil (10 × 10, peças menores)'], ['normal', 'Normal (8 × 8)']], def: emo ? 'facil' : 'normal' }],
      init(o = {}) { const easy = (o.nivel || (emo ? 'facil' : 'normal')) === 'facil'; const n = easy ? 10 : 8;
        const s = { n, easy, g: Array(n * n).fill(0), tray: [], pts: 0, lines: 0, moves: 0, combo: 0, best: 0, over: false, seed: seed0(), turn: 'C', pp: { C: 0, T: 0 }, ask: null, talked: [], fx: null };
        deal(s, easy, emo); return s; },
      prepare: (st, a) => (a.t === 'new' ? { ...a, seed: seed0() } : a),
      reduce(st, a, by) {
        if (a.t === 'new') { const s = game.init({ nivel: st.easy ? 'facil' : 'normal' }); s.seed = Number(a.seed) >>> 0; s.g = Array(s.n * s.n).fill(0); deal(s, s.easy, emo); return s; }
        if (a.t === 'ok') { if (!st.ask) return null; const s = clone(st); s.talked.push(s.ask.e); s.ask = null; return s; }
        if (a.t !== 'put' || st.over || st.ask) return null;
        if (duo && by !== st.turn) return null;
        const i = Number(a.i); const r = Number(a.r); const c = Number(a.c); const t = st.tray[i];
        if (!t || !Number.isInteger(r) || !Number.isInteger(c) || !fits(st.g, st.n, t.p, r, c)) return null;
        const s = clone(st); const n = s.n;
        for (const [dr, dc] of PIECES[t.p]) s.g[(r + dr) * n + c + dc] = emo ? t.e + 1 : t.c;
        // linhas e colunas completas somem
        const rows = []; const cols = [];
        for (let k = 0; k < n; k++) { let fr = true; let fc = true; for (let j = 0; j < n; j++) { if (!s.g[k * n + j]) fr = false; if (!s.g[j * n + k]) fc = false; } if (fr) rows.push(k); if (fc) cols.push(k); }
        const gone = new Set(); rows.forEach((k) => { for (let j = 0; j < n; j++) gone.add(k * n + j); }); cols.forEach((k) => { for (let j = 0; j < n; j++) gone.add(j * n + k); });
        const L = rows.length + cols.length;
        let gain = PIECES[t.p].length;
        if (L) {
          s.combo++; gain += 10 * L * L + (s.combo > 1 ? 5 * (s.combo - 1) : 0); s.lines += L;
          if (emo) { const cnt = EMOS.map(() => 0); gone.forEach((x) => { if (s.g[x]) cnt[s.g[x] - 1]++; }); const e = cnt.indexOf(Math.max(...cnt)); s.ask = { e, q: EMOS[e].ask[Math.floor(R(s) * EMOS[e].ask.length)] }; }
          gone.forEach((x) => { s.g[x] = 0; });
        } else s.combo = 0;
        s.fx = { gone: [...gone], id: s.moves + 1, L };
        s.pts += gain; s.moves++; if (duo) { s.pp[by] += gain; s.turn = by === 'C' ? 'T' : 'C'; }
        s.tray[i] = null;
        if (s.tray.every((x) => !x)) deal(s, s.easy, emo);
        if (!canPlay(s)) s.over = true;
        return s;
      },
      view(st, ctx) {
        const n = st.n; const gone = new Set(st.fx?.gone || []);
        const board = st.g.map((v, i) => `<i data-rc="${Math.floor(i / n)},${i % n}" class="${v ? 'on' : ''}${gone.has(i) ? ' pop' : ''}"${v ? ` style="--k:${cellColor(v, emo)}"` : ''}>${emo && v ? `<span>${EMOS[v - 1].ico}</span>` : ''}</i>`).join('');
        const tray = st.tray.map((t, i) => { if (!t) return '<div class="bq-tp empty"></div>';
          const [h, w] = size(t.p); const set = new Set(PIECES[t.p].map(([r, c]) => r * w + c)); const fitsNow = anyFit(st.g, n, t.p);
          return `<button type="button" class="bq-tp${ui.sel === i ? ' sel' : ''}${fitsNow ? '' : ' nofit'}" data-tp="${i}" aria-label="Peça ${i + 1}" style="--w:${w};--h:${h}">${Array.from({ length: w * h }, (_, k) => `<i class="${set.has(k) ? 'on' : ''}"${set.has(k) ? ` style="--k:${emo ? EMOS[t.e].c : COR[t.c]}"` : ''}>${emo && set.has(k) ? `<span>${EMOS[t.e].ico}</span>` : ''}</i>`).join('')}</button>`; }).join('');
        const score = duo ? `<p class="bq-score">⭐ Juntos: ${st.pts} · <i class="bq-dot p-C"></i> ${esc(ctx.names.C)}: ${st.pp.C} · <i class="bq-dot p-T"></i> ${esc(ctx.names.T)}: ${st.pp.T}</p>`
          : `<p class="bq-score">⭐ ${st.pts} pontos · ${st.lines} linha(s)${st.combo > 1 ? ` · 🔥 sequência ×${st.combo}` : ''}</p>`;
        const ask = st.ask ? `<div class="bq-bk-ask" style="--k:${EMOS[st.ask.e].c}"><b>${EMOS[st.ask.e].ico} ${EMOS[st.ask.e].n}</b><p>${esc(st.ask.q)}</p><button type="button" class="bq-btn" data-a="${A({ t: 'ok' })}">Contei! Continuar</button></div>` : '';
        const legend = emo ? `<p class="bq-bk-leg">${EMOS.map((e) => `<span style="--k:${e.c}">${e.ico} ${e.n}</span>`).join('')}</p>` : '';
        return `${legend}${score}<div class="bq-bk${st.ask ? ' paused' : ''}" data-bk style="--n:${n}">${board}</div>${ask}
          <div class="bq-tray" data-tray>${tray}</div>
          ${st.over ? `<p class="bq-res">Não cabe mais nenhuma peça. ${duo ? `Vocês fizeram ${st.pts} pontos juntos!` : `Você fez ${st.pts} pontos!`}</p>` : ''}
          <p class="bq-row"><button type="button" class="bq-hb" data-a="${A({ t: 'new' })}">Nova partida</button></p>`;
      },
      mount(root, st, ctx) {
        const bk = root.querySelector('[data-bk]'); const tray = root.querySelector('[data-tray]'); if (!bk || !tray) return;
        if (ui.sel != null && !st.tray[ui.sel]) ui.sel = null;
        const n = st.n;
        const anchor = (i, cell) => { const t = st.tray[i]; if (!t || !cell) return null; const [h, w] = size(t.p); const [r, c] = cell.dataset.rc.split(',').map(Number); return [r - Math.floor((h - 1) / 2), c - Math.floor((w - 1) / 2)]; };
        const ghost = (i, cell) => { bk.querySelectorAll('.gh, .bad').forEach((x) => x.classList.remove('gh', 'bad')); const at = anchor(i, cell); if (!at) return;
          const t = st.tray[i]; const ok = fits(st.g, n, t.p, at[0], at[1]);
          for (const [dr, dc] of PIECES[t.p]) { const el = bk.querySelector(`[data-rc="${at[0] + dr},${at[1] + dc}"]`); if (el) el.classList.add(ok ? 'gh' : 'bad'); } };
        const put = (i, cell) => { const at = anchor(i, cell); if (!at) return; ghost(-1); if (!fits(st.g, n, st.tray[i].p, at[0], at[1])) return; ui.sel = null; ctx.act({ t: 'put', i, r: at[0], c: at[1] }); };
        const under = (e, lift) => document.elementsFromPoint(e.clientX, e.clientY - lift).map((x) => x.closest?.('[data-bk] [data-rc]')).find(Boolean); // ignora a própria peça arrastada
        // arrastar a peça até o tabuleiro (no dedo, a peça fica um pouco acima para não ficar escondida)
        tray.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-tp]'); if (!b || ctx.locked()) return; e.preventDefault(); b.setPointerCapture?.(e.pointerId);
          ui.drag = { i: Number(b.dataset.tp), x: e.clientX, y: e.clientY, moved: false, lift: e.pointerType === 'touch' ? Math.min(90, bk.clientWidth / n * 1.6) : 0, el: b }; });
        tray.addEventListener('pointermove', (e) => { const d = ui.drag; if (!d) return; if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) { d.moved = true; d.el.classList.add('drag'); }
          if (d.moved) { d.el.style.transform = `translate(${e.clientX - d.x}px, ${e.clientY - d.y - d.lift}px) scale(1.15)`; ghost(d.i, under(e, d.lift)); } });
        const end = (e) => { const d = ui.drag; if (!d) return; ui.drag = null; d.el.style.transform = ''; d.el.classList.remove('drag');
          if (d.moved) { const cell = under(e, d.lift); if (cell) put(d.i, cell); else ghost(-1); return; }
          ui.sel = ui.sel === d.i ? null : d.i; tray.querySelectorAll('[data-tp]').forEach((x) => x.classList.toggle('sel', Number(x.dataset.tp) === ui.sel)); };
        tray.addEventListener('pointerup', end); tray.addEventListener('pointercancel', (e) => { const d = ui.drag; if (d) { ui.drag = null; d.el.style.transform = ''; d.el.classList.remove('drag'); ghost(-1); } });
        // ou tocar na peça e depois no tabuleiro
        bk.addEventListener('pointermove', (e) => { if (ui.sel != null && !ui.drag) ghost(ui.sel, e.target.closest('[data-rc]')); });
        bk.addEventListener('pointerleave', () => { if (!ui.drag) ghost(-1); });
        bk.addEventListener('click', (e) => { const cell = e.target.closest('[data-rc]'); if (cell && ui.sel != null && !ctx.locked()) put(ui.sel, cell); });
      },
      over: (st) => st.over,
      mascot(st, ctx) {
        if (st.over) return { t: duo ? `Acabou! Vocês fizeram ${st.pts} pontos juntos. Bora tentar de novo?` : `Fim de jogo! ${st.pts} pontos. Quer tentar bater o seu recorde?`, mood: 'care' };
        if (st.ask) return { t: 'Linha completa! Antes de continuar, vamos conversar um pouquinho?', mood: 'think' };
        if (!st.moves) return { t: emo ? 'Cada cor é uma emoção. Complete uma linha e conte sobre a emoção que sumiu!' : duo ? 'Um de cada vez! Planejem juntos onde cada peça vai caber.' : 'Arraste as peças para o tabuleiro. Linha ou coluna cheia some!', mood: 'hi' };
        if (st.fx?.L >= 2) return { t: `Uau, ${st.fx.L} linhas de uma vez! 🎉`, mood: 'yay' };
        if (duo && st.fx?.L) return { t: `Boa, ${st.turn === 'C' ? ctx.names.T : ctx.names.C}! Linha completa!`, mood: 'yay' };
        return null;
      },
      summary(st, ctx) {
        if (!st.moves) return '';
        const base = `${name}: ${st.pts} pontos, ${st.lines} linha(s) completada(s) em ${st.moves} jogada(s)${st.over ? '' : ' (partida não terminada)'}`;
        if (duo) return `${base}; ${ctx.names.C}: ${st.pp.C} pontos, ${ctx.names.T}: ${st.pp.T} pontos.`;
        if (emo) { const c = {}; st.talked.forEach((e) => { c[EMOS[e].n] = (c[EMOS[e].n] || 0) + 1; }); const t = Object.entries(c).map(([k, v]) => `${k} (${v})`).join(', ');
          return `${base}. Emoções conversadas: ${t || 'nenhuma'}.`; }
        return `${base}.`;
      },
    };
    return game;
  }
  G.encaixa = encaixe({ name: 'Encaixa Blocos' });
  G.encaixadupla = encaixe({ duo: true, name: 'Encaixa em Dupla' });
  G.blocosemo = encaixe({ emo: true, name: 'Blocos das Emoções' });

  // ======================================================================
  // Blocos que caem: peças de 4 quadradinhos descem; linha cheia some. A terapeuta (ou a tela do consultório)
  // marca o tempo da queda; a criança move, gira e derruba as peças.
  // ======================================================================
  const TET = [[[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 0], [0, 1], [1, 0], [1, 1]], [[0, 1], [1, 0], [1, 1], [1, 2]], [[0, 1], [0, 2], [1, 0], [1, 1]],
    [[0, 0], [0, 1], [1, 1], [1, 2]], [[0, 0], [1, 0], [1, 1], [1, 2]], [[0, 2], [1, 0], [1, 1], [1, 2]]];
  const TCOR = [6, 3, 7, 4, 1, 5, 2];
  const W = 10; const HH = 18;
  // peça atual: forma, rotação (0–3), linha e coluna; gira em torno do centro da caixa da forma
  const cellsOf = (cur) => { let c = TET[cur.s].map((x) => [...x]); const box = cur.s === 0 ? 4 : cur.s === 1 ? 2 : 3;
    for (let i = 0; i < cur.o; i++) c = c.map(([r, k]) => [k, box - 1 - r]);
    return c.map(([r, k]) => [r + cur.r, k + cur.c]); };
  const ok = (g, cur) => cellsOf(cur).every(([r, c]) => c >= 0 && c < W && r < HH && (r < 0 || !g[r * W + c]));
  const nextPiece = (s) => { if (!s.bag.length) { const b = [0, 1, 2, 3, 4, 5, 6]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(R(s) * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } s.bag = b; } return s.bag.shift(); };
  function spawn(s) {
    const p = s.nx; s.nx = nextPiece(s);
    const cur = { s: p, o: 0, r: p === 0 ? -1 : 0, c: p === 1 ? 4 : 3 };
    if (!ok(s.g, cur)) {
      if (s.calm) { s.g = Array(W * HH).fill(0); s.resets++; s.msg = 'reset'; }
      else { s.over = true; s.cur = null; return; }
    }
    s.cur = cur;
  }
  const drop = (g, cur) => { let d = { ...cur }; while (ok(g, { ...d, r: d.r + 1 })) d = { ...d, r: d.r + 1 }; return d; };
  function lock(s) {
    for (const [r, c] of cellsOf(s.cur)) if (r >= 0) s.g[r * W + c] = TCOR[s.cur.s];
    let L = 0;
    for (let r = HH - 1; r >= 0; r--) { let full = true; for (let c = 0; c < W; c++) if (!s.g[r * W + c]) { full = false; break; } if (full) { s.g.splice(r * W, W); s.g.unshift(...Array(W).fill(0)); L++; r++; } }
    if (L) { s.lines += L; s.pts += [0, 10, 30, 60, 100][L] * (s.calm ? 1 : s.lvl); s.lvl = s.calm ? 1 : 1 + Math.floor(s.lines / 8); s.msg = L >= 2 ? `l${L}` : 'l1'; s.fxL = (s.fxL || 0) + 1; }
    s.pieces++;
    spawn(s);
  }
  const SPEED = { devagar: 950, medio: 700, rapido: 480 };
  const speed = (st) => (st.calm ? 1100 : Math.max(140, (SPEED[st.vel] || 700) - (st.lvl - 1) * 60));
  function queda({ calm, name }) {
    const game = {
      options: calm ? null : [{ k: 'vel', label: 'Velocidade', type: 'select', choices: [['devagar', 'Devagar'], ['medio', 'Médio'], ['rapido', 'Rápido']], def: 'devagar' }],
      init(o = {}) { const s = { g: Array(W * HH).fill(0), cur: null, nx: 0, bag: [], seed: seed0(), pts: 0, lines: 0, lvl: 1, pieces: 0, k: 0, id: Math.floor(Math.random() * 1e9), over: false, pause: false, calm, vel: SPEED[o.vel] ? o.vel : 'devagar', resets: 0, msg: '' };
        s.nx = nextPiece(s); spawn(s); return s; },
      prepare: (st, a) => (a.t === 'new' ? { ...a, seed: seed0() } : a),
      reduce(st, a) {
        if (a.t === 'new') { const s = game.init({ vel: st.vel }); s.seed = Number(a.seed) >>> 0; s.id = st.id + 1; s.bag = []; s.g = Array(W * HH).fill(0); s.nx = nextPiece(s); spawn(s); return s; }
        if (a.t === 'pause') { if (st.over) return null; return { ...clone(st), pause: !st.pause, k: st.k + 1 }; }
        if (st.over || st.pause || !st.cur) return null;
        const s = clone(st); s.msg = '';
        if (a.t === 'tick') { if (a.k !== st.k) return null; s.k++; const nx = { ...s.cur, r: s.cur.r + 1 }; if (ok(s.g, nx)) s.cur = nx; else lock(s); return s; }
        if (a.t === 'mv') { const d = a.d === 'L' ? -1 : a.d === 'R' ? 1 : 0; const nx = { ...s.cur, c: s.cur.c + d }; if (!d || !ok(s.g, nx)) return null; s.cur = nx; return s; }
        if (a.t === 'rot') { const o = (s.cur.o + 1) % 4; for (const dc of [0, -1, 1, -2, 2]) { const nx = { ...s.cur, o, c: s.cur.c + dc }; if (ok(s.g, nx)) { s.cur = nx; return s; } } return null; }
        if (a.t === 'down') { const nx = { ...s.cur, r: s.cur.r + 1 }; if (ok(s.g, nx)) { s.cur = nx; s.pts += 1; } else lock(s); return s; }
        if (a.t === 'drop') { const d = drop(s.g, s.cur); s.pts += 2 * (d.r - s.cur.r); s.cur = d; lock(s); s.k++; return s; }
        return null;
      },
      boardHtml(st) {
        const cells = [...st.g]; const ghost = new Set();
        if (st.cur) { for (const [r, c] of cellsOf(drop(st.g, st.cur))) if (r >= 0) ghost.add(r * W + c); for (const [r, c] of cellsOf(st.cur)) if (r >= 0) cells[r * W + c] = TCOR[st.cur.s]; }
        return cells.map((v, i) => `<i class="${v ? 'on' : ghost.has(i) ? 'gh' : ''}"${v ? ` style="--k:${COR[v]}"` : ''}></i>`).join('');
      },
      nextHtml(st) { const set = new Set(TET[st.nx].map(([r, c]) => r * 4 + c)); return Array.from({ length: 8 }, (_, k) => `<i class="${set.has(k) ? 'on' : ''}"${set.has(k) ? ` style="--k:${COR[TCOR[st.nx]]}"` : ''}></i>`).join(''); },
      statsHtml: (st) => `⭐ ${st.pts} · ${st.lines} linha(s)${calm ? '' : ` · nível ${st.lvl}`}`,
      view(st) {
        const btn = (a, l, t) => `<button type="button" class="bq-hb bq-qd-b" data-a="${A(a)}" aria-label="${t}" title="${t}" ${st.over ? 'disabled' : ''}>${l}</button>`;
        return `<div class="bq-qd">
            <div class="bq-qd-board" data-qd>${game.boardHtml(st)}</div>
            <aside class="bq-qd-side"><small>Próxima</small><div class="bq-qd-next" data-qn>${game.nextHtml(st)}</div>
              <p class="bq-qd-st" data-qs>${game.statsHtml(st)}</p>
              <button type="button" class="bq-hb" data-a="${A({ t: 'pause' })}" ${st.over ? 'disabled' : ''}>${st.pause ? '▶️ Continuar' : calm ? '⏸️ Pausa para respirar' : '⏸️ Pausar'}</button>
              <button type="button" class="bq-hb" data-a="${A({ t: 'new' })}">Nova partida</button></aside></div>
          ${st.pause ? `<p class="bq-res">${calm ? '🌬️ Pausa: puxe o ar devagar… e solte. Quando quiser, continue.' : 'Jogo pausado.'}</p>` : ''}
          ${st.over ? `<p class="bq-res">Fim de jogo! ${st.pts} pontos e ${st.lines} linha(s).</p>` : ''}
          <div class="bq-qd-pad">${btn({ t: 'mv', d: 'L' }, '⬅️', 'Esquerda')}${btn({ t: 'rot' }, '🔄', 'Girar')}${btn({ t: 'down' }, '⬇️', 'Descer')}${btn({ t: 'drop' }, '⏬', 'Derrubar')}${btn({ t: 'mv', d: 'R' }, '➡️', 'Direita')}</div>
          <p class="bq-muted bq-qd-tip">No teclado: ⬅️ ➡️ movem, ⬆️ gira, ⬇️ desce, espaço derruba. No dedo: deslize no tabuleiro; toque para girar.</p>`;
      },
      tick(st, ctx) { if (ctx.auth && !st.over && !st.pause && st.cur) plan(ctx, `qd:${st.id}:${st.k}`, speed(st), { t: 'tick', k: st.k }); },
      mount(root, st, ctx) {
        game.cur = ctx; game.tick(st, ctx);
        if (!game.keys) { game.keys = true; document.addEventListener('keydown', (e) => {
          const a = { ArrowLeft: { t: 'mv', d: 'L' }, ArrowRight: { t: 'mv', d: 'R' }, ArrowUp: { t: 'rot' }, ArrowDown: { t: 'down' }, ' ': { t: 'drop' } }[e.key];
          if (!a || !document.querySelector(`.bq-${game.id} [data-qd]`) || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
          e.preventDefault(); game.cur?.act(a); }); }
        const el = root.querySelector('[data-qd]'); if (!el) return; let p0 = null;
        el.addEventListener('pointerdown', (e) => { p0 = [e.clientX, e.clientY, Date.now()]; });
        el.addEventListener('pointerup', (e) => { if (!p0 || ctx.locked()) { p0 = null; return; } const dx = e.clientX - p0[0]; const dy = e.clientY - p0[1]; const dt = Date.now() - p0[2]; p0 = null;
          const cw = el.clientWidth / W;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) { ctx.act({ t: 'rot' }); return; }
          if (Math.abs(dx) > Math.abs(dy)) { const n = Math.min(9, Math.max(1, Math.round(Math.abs(dx) / cw))); for (let i = 0; i < n; i++) ctx.act({ t: 'mv', d: dx > 0 ? 'R' : 'L' }); }
          else if (dy > 0) ctx.act(dy > cw * 3 && dt < 350 ? { t: 'drop' } : { t: 'down' }); });
      },
      // só redesenha o tabuleiro (os botões continuam no lugar enquanto a criança aperta)
      patch(root, st, a, ctx) {
        if (['pause', 'new'].includes(a.t) || st.over || st.msg) return false; // linha completa: redesenha tudo para o Zelo comemorar
        const b = root.querySelector('[data-qd]'); if (!b) return false;
        b.innerHTML = game.boardHtml(st); root.querySelector('[data-qn]').innerHTML = game.nextHtml(st); root.querySelector('[data-qs]').innerHTML = game.statsHtml(st);
        game.cur = ctx; game.tick(st, ctx); return true;
      },
      over: (st) => st.over,
      mascot(st) {
        if (st.over) return { t: `Fim de jogo! ${st.lines} linha(s). Perder faz parte: bora mais uma?`, mood: 'care' };
        if (st.pause) return calm ? { t: 'Respira comigo: inspira… segura… solta devagar. 🌬️', mood: 'care' } : null;
        if (st.msg === 'reset') return { t: 'O céu encheu, então eu limpei tudo! Seus pontos continuam. Vamos de novo, sem pressa. 💛', mood: 'care' };
        if (st.msg === 'l4') return { t: 'Quatro linhas de uma vez! Que jogada! 🎉', mood: 'yay' };
        if (st.msg === 'l2' || st.msg === 'l3') return { t: 'Mais de uma linha de uma vez! 🎉', mood: 'yay' };
        if (!st.pieces) return { t: calm ? 'Aqui não tem pressa e não tem perder. Encaixe as peças com calma.' : 'Gire e encaixe as peças para completar linhas!', mood: 'hi' };
        return null;
      },
      summary: (st) => (st.pieces ? `${name}: ${st.pts} pontos, ${st.lines} linha(s) com ${st.pieces} peça(s)${calm ? (st.resets ? `; o tabuleiro encheu ${st.resets} vez(es) e foi recomeçado sem perder pontos` : '') : `; nível ${st.lvl}${st.over ? '' : ' (partida não terminada)'}`}.` : ''),
    };
    return game;
  }
  G.chuvablocos = queda({ calm: false, name: 'Chuva de Blocos' });
  G.chuvacalma = queda({ calm: true, name: 'Chuva Calma' });
  G.chuvablocos.id = 'chuvablocos'; G.chuvacalma.id = 'chuvacalma';
  for (const g of Object.values(G)) g.fluid = true; // medem a área livre (sala de vídeo, tela cheia) e abrem no alto da tela
  return G;
});
