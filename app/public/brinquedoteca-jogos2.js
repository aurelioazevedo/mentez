// Jogos — segundo lote: tabuleiro em dupla, palavras, raciocínio e emoções. Carregado depois de brinquedoteca-jogos.js
// (que deixa as ferramentas em window.MZPlayKit) e antes de brinquedoteca.js. Mesmo contrato dos outros jogos:
// init (só do lado da terapeuta), prepare (sorteios), reduce, view, mount, mascot e summary.
(window.MZPlayExtra = window.MZPlayExtra || []).push((H) => {
  const { esc, rnd, shuffle, other, clone, A, norm } = H;
  const K = window.MZPlayKit || {};
  const pick = (a) => a[rnd(a.length)];
  const G = {};
  const PRAISE = K.PRAISE || ['Isso! 🎉'];
  const winMsg = (st, ctx, txt) => (st.win === 'empate' ? { t: 'Empate! Os dois jogaram muito bem. 🤝', mood: 'yay' } : st.win ? { t: st.win === 'C' ? `${ctx.names.C} venceu! ${txt || 'Que partida! 🎉'}` : 'Dessa vez não deu. Perder faz parte: quer a revanche?', mood: st.win === 'C' ? 'yay' : 'care' } : null);
  const score = (st, ctx, pts) => `<p class="bq-score"><i class="bq-dot p-C"></i> ${esc(ctx.names.C)}: ${pts.C} · <i class="bq-dot p-T"></i> ${esc(ctx.names.T)}: ${pts.T}</p>`;
  const result = (st, ctx) => (st.win ? `<p class="bq-res">${st.win === 'empate' ? 'Empate! 🤝' : `${ctx.who(st.win)} venceu! 🎉`}</p>` : '');

  // ======================================================================
  // Caixinhas (pontos e caixas): quem fecha uma caixinha marca ponto e joga de novo
  // ======================================================================
  G.caixinhas = {
    turn: true,
    options: [{ k: 'n', label: 'Tamanho', type: 'select', choices: [['3', '3 × 3 caixinhas'], ['4', '4 × 4 caixinhas'], ['5', '5 × 5 caixinhas']], def: '4' }],
    init: (o = {}) => ({ n: [3, 4, 5].includes(Number(o.n)) ? Number(o.n) : 4, e: {}, box: {}, turn: 'C', pts: { C: 0, T: 0 }, moves: 0, win: null, last: null }),
    reduce(st, a, by) {
      if (a.t !== 'line' || st.win || by !== st.turn) return null;
      const m = /^([hv])(\d)_(\d)$/.exec(String(a.k)); if (!m || st.e[a.k]) return null;
      const [, d, r0, c0] = m; const r = Number(r0); const c = Number(c0); const n = st.n;
      if (d === 'h' ? r > n || c >= n : r >= n || c > n) return null;
      const s = clone(st); s.e[a.k] = by; s.moves++; s.last = a.k;
      const full = (br, bc) => br >= 0 && bc >= 0 && br < n && bc < n && s.e[`h${br}_${bc}`] && s.e[`h${br + 1}_${bc}`] && s.e[`v${br}_${bc}`] && s.e[`v${br}_${bc + 1}`];
      const cand = d === 'h' ? [[r - 1, c], [r, c]] : [[r, c - 1], [r, c]];
      let got = 0;
      for (const [br, bc] of cand) { const k = br * n + bc; if (full(br, bc) && !s.box[k]) { s.box[k] = by; s.pts[by]++; got++; } }
      if (!got) s.turn = other(by);
      if (Object.keys(s.box).length === n * n) s.win = s.pts.C === s.pts.T ? 'empate' : s.pts.C > s.pts.T ? 'C' : 'T';
      return s;
    },
    view(st, ctx) {
      const n = st.n; const cells = [];
      for (let R = 0; R <= 2 * n; R++) for (let C = 0; C <= 2 * n; C++) {
        if (R % 2 === 0 && C % 2 === 0) cells.push('<i class="dt"></i>');
        else if (R % 2 === 1 && C % 2 === 1) { const k = ((R - 1) / 2) * n + (C - 1) / 2; cells.push(`<i class="bx${st.box[k] ? ` p-${st.box[k]}` : ''}">${st.box[k] ? (st.box[k] === 'C' ? '★' : '●') : ''}</i>`); }
        else { const k = R % 2 === 0 ? `h${R / 2}_${(C - 1) / 2}` : `v${(R - 1) / 2}_${C / 2}`; const own = st.e[k];
          cells.push(`<button type="button" class="${R % 2 === 0 ? 'eh' : 'ev'}${own ? ` on p-${own}` : ''}${st.last === k ? ' last' : ''}" ${own || st.win ? 'disabled' : `data-a="${A({ t: 'line', k })}"`} aria-label="Risco"></button>`); }
      }
      return `<div class="bq-dots" style="--n:${n}">${cells.join('')}</div>${score(st, ctx, st.pts)}${result(st, ctx)}`;
    },
    mascot: (st, ctx) => winMsg(st, ctx, 'Fechou mais caixinhas! 🎉') || (!st.moves ? { t: 'Faça um risquinho por vez. Fechou uma caixinha? Joga de novo!', mood: 'hi' } : null),
    summary: (st, ctx) => (st.moves ? `Caixinhas (${st.n}×${st.n}): ${st.win ? (st.win === 'empate' ? 'empate' : `vitória de ${ctx.names[st.win]}`) : 'partida não terminada'} — ${ctx.names.C} ${st.pts.C}, ${ctx.names.T} ${st.pts.T} caixinha(s).` : ''),
  };

  // ======================================================================
  // Batalha no Mar: cada um tem uma frota escondida; acertou, joga de novo
  // ======================================================================
  const SEA = 6; const SHIPS = [3, 2, 2, 1];
  function fleet() {
    for (let g = 0; g < 200; g++) {
      const used = new Set(); const out = []; let ok = true;
      for (const len of SHIPS) {
        let placed = false;
        for (let t = 0; t < 80 && !placed; t++) {
          const hz = rnd(2) === 0; const r = rnd(hz ? SEA : SEA - len + 1); const c = rnd(hz ? SEA - len + 1 : SEA);
          const cells = Array.from({ length: len }, (_, k) => (hz ? r * SEA + c + k : (r + k) * SEA + c));
          const near = cells.some((i) => [0, 1, -1, SEA, -SEA].some((d) => used.has(i + d) && (d === 1 || d === -1 ? Math.floor((i + d) / SEA) === Math.floor(i / SEA) : true)));
          if (cells.some((i) => used.has(i)) || near) continue;
          cells.forEach((i) => used.add(i)); out.push(cells); placed = true;
        }
        if (!placed) { ok = false; break; }
      }
      if (ok) return out;
    }
    return [[0, 1, 2], [12, 13], [24, 25], [35]];
  }
  G.batalha = {
    turn: true,
    init: () => ({ fl: { C: fleet(), T: fleet() }, sh: { C: {}, T: {} }, turn: 'C', win: null, last: null, shots: { C: 0, T: 0 }, hits: { C: 0, T: 0 } }),
    reduce(st, a, by) {
      if (a.t !== 'shoot' || st.win || by !== st.turn) return null;
      const tg = other(by); const i = Number(a.i); if (!(i >= 0 && i < SEA * SEA) || st.sh[tg][i]) return null;
      const s = clone(st); const ship = s.fl[tg].find((sh) => sh.includes(i)); s.shots[by]++;
      s.sh[tg][i] = ship ? 'x' : 'o';
      if (ship) { s.hits[by]++; const sunk = ship.every((k) => s.sh[tg][k] === 'x'); s.last = { by, hit: true, sunk: sunk ? ship.length : 0 }; if (s.fl[tg].flat().every((k) => s.sh[tg][k] === 'x')) s.win = by; }
      else { s.last = { by, hit: false }; s.turn = tg; }
      return s;
    },
    view(st, ctx) {
      const local = ctx.role === 'local'; const me = ctx.me;
      const board = (owner) => {
        const mine = !local && owner === me; const shoot = !st.win && st.turn !== owner && (local || st.turn === me);
        const ships = new Set(mine || st.win ? st.fl[owner].flat() : []);
        const sunkCells = new Set(st.fl[owner].filter((sh) => sh.every((k) => st.sh[owner][k] === 'x')).flat());
        return `<div class="bq-sea-w"><b>${owner === 'C' ? '🧒' : '🧑‍⚕️'} ${local ? `Mar de ${esc(ctx.names[owner])}` : mine ? 'Seu mar' : `Mar de ${esc(ctx.names[owner])}`}</b>
          <div class="bq-sea${shoot ? ' aim' : ''}">${Array.from({ length: SEA * SEA }, (_, i) => { const v = st.sh[owner][i];
            return `<button type="button" class="${ships.has(i) ? 'sh' : ''}${v === 'x' ? ' hit' : v === 'o' ? ' miss' : ''}${sunkCells.has(i) ? ' sunk' : ''}" ${shoot && !v ? `data-a="${A({ t: 'shoot', i })}"` : 'disabled'} aria-label="Linha ${Math.floor(i / SEA) + 1}, coluna ${i % SEA + 1}">${v === 'x' ? '💥' : v === 'o' ? '•' : ''}</button>`; }).join('')}</div></div>`;
      };
      const msg = st.last ? (st.last.hit ? (st.last.sunk ? `${ctx.who(st.last.by)} afundou um barco de ${st.last.sunk}! 🚢` : `${ctx.who(st.last.by)} acertou! Joga de novo.`) : `${ctx.who(st.last.by)} acertou a água. 🌊`) : 'Cada mar tem 4 barcos escondidos: um de 3 casas, dois de 2 e um de 1.';
      return `<div class="bq-seas">${board(local ? 'C' : other(me))}${board(local ? 'T' : me)}</div><p class="bq-muted bq-center">${msg}</p>
        <p class="bq-score"><i class="bq-dot p-C"></i> ${esc(ctx.names.C)}: ${st.hits.C}/8 · <i class="bq-dot p-T"></i> ${esc(ctx.names.T)}: ${st.hits.T}/8</p>${result(st, ctx)}`;
    },
    mascot: (st, ctx) => winMsg(st, ctx, 'Almirante campeão! ⚓') || (!st.last ? { t: 'Escolha uma casa no mar do outro para atirar. Acertou? Joga de novo!', mood: 'hi' } : st.last.sunk ? { t: 'Barco afundado! 🚢', mood: 'yay' } : null),
    summary: (st, ctx) => (st.shots.C + st.shots.T ? `Batalha no Mar: ${st.win ? `vitória de ${ctx.names[st.win]}` : 'partida não terminada'} — ${ctx.names.C} ${st.hits.C} acerto(s) em ${st.shots.C} tiro(s); ${ctx.names.T} ${st.hits.T} em ${st.shots.T}.` : ''),
  };

  // ======================================================================
  // Dominó (duplo-seis, em dupla)
  // ======================================================================
  const PIPS = { 0: [], 1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [1, 3], [3, 1], [3, 3]], 5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]], 6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]] };
  const half = (n, x) => PIPS[n].map(([px, py]) => `<circle cx="${x + px * 5}" cy="${py * 5}" r="1.7"/>`).join('');
  const tile = (t, cls = '') => `<svg class="bq-tile${cls}" viewBox="0 0 40 20" aria-label="${t[0]} e ${t[1]}"><rect x=".5" y=".5" width="39" height="19" rx="3"/><line x1="20" y1="3" x2="20" y2="17"/>${half(t[0], 0)}${half(t[1], 20)}</svg>`;
  const fits = (t, line) => { if (!line.length) return { L: true, R: true }; const l = line[0][0]; const r = line[line.length - 1][1]; return { L: t.includes(l), R: t.includes(r) }; };
  const pipsOf = (h) => h.reduce((n, t) => n + t[0] + t[1], 0);
  G.domino = {
    turn: true,
    init() { const all = []; for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push([a, b]); const d = shuffle(all); return { hands: { C: d.slice(0, 7), T: d.slice(7, 14) }, pile: d.slice(14), line: [], turn: 'C', win: null, passes: 0, moves: 0, drew: { C: 0, T: 0 }, why: '' }; },
    reduce(st, a, by) {
      if (st.win || by !== st.turn) return null;
      const s = clone(st); const hand = s.hands[by];
      const playable = hand.some((t) => { const f = fits(t, s.line); return f.L || f.R; });
      if (a.t === 'play') {
        const t = hand[Number(a.k)]; if (!t) return null; const f = fits(t, s.line);
        const side = a.side === 'L' ? (f.L ? 'L' : null) : f.R ? 'R' : f.L ? 'L' : null; if (!side) return null;
        hand.splice(Number(a.k), 1);
        if (!s.line.length) s.line.push(t);
        else if (side === 'R') { const r = s.line[s.line.length - 1][1]; s.line.push(t[0] === r ? [t[0], t[1]] : [t[1], t[0]]); }
        else { const l = s.line[0][0]; s.line.unshift(t[1] === l ? [t[0], t[1]] : [t[1], t[0]]); }
        s.moves++; s.passes = 0;
        if (!hand.length) { s.win = by; s.why = 'bateu'; return s; }
        s.turn = other(by); return s;
      }
      if (a.t === 'draw') { if (playable || !s.pile.length) return null; hand.push(s.pile.shift()); s.drew[by]++; return s; }
      if (a.t === 'pass') {
        if (playable || s.pile.length) return null;
        s.passes++; s.turn = other(by);
        if (s.passes >= 2) { const pc = pipsOf(s.hands.C); const pt = pipsOf(s.hands.T); s.win = pc === pt ? 'empate' : pc < pt ? 'C' : 'T'; s.why = 'trancou'; }
        return s;
      }
      return null;
    },
    view(st, ctx) {
      const local = ctx.role === 'local'; const me = local ? st.turn : ctx.me; const opp = other(me);
      const hand = st.hands[me]; const myTurn = st.turn === me && !st.win;
      const playable = hand.some((t) => { const f = fits(t, st.line); return f.L || f.R; });
      const cards = hand.map((t, k) => { const f = fits(t, st.line); const can = myTurn && (f.L || f.R); const both = can && st.line.length && f.L && f.R && st.line[0][0] !== st.line[st.line.length - 1][1];
        return `<span class="bq-hand-t${can ? ' can' : ''}">${both ? `<button type="button" class="bq-side" data-a="${A({ t: 'play', k, side: 'L' })}" aria-label="Pôr na ponta esquerda">◀</button>` : ''}<button type="button" class="bq-tb" ${can ? `data-a="${A({ t: 'play', k, side: both ? 'R' : f.R ? 'R' : 'L' })}"` : 'disabled'}>${tile(t)}</button>${both ? `<button type="button" class="bq-side" data-a="${A({ t: 'play', k, side: 'R' })}" aria-label="Pôr na ponta direita">▶</button>` : ''}</span>`; }).join('');
      return `<div class="bq-dline">${st.line.length ? st.line.map((t, i) => tile(t, i === 0 || i === st.line.length - 1 ? ' end' : '')).join('') : '<span class="bq-muted">A mesa está vazia: qualquer peça serve para começar.</span>'}</div>
        <p class="bq-muted bq-center">${esc(ctx.names[opp])} tem ${st.hands[opp].length} peça(s) · monte: ${st.pile.length}</p>
        ${st.win ? '' : `<p class="bq-center"><b>${local ? `Peças de ${who(ctx, me)}` : 'Suas peças'}</b></p><div class="bq-hand">${cards}</div>
        ${myTurn && !playable ? `<p class="bq-row">${st.pile.length ? `<button type="button" class="bq-btn" data-a="${A({ t: 'draw' })}">Comprar do monte</button>` : `<button type="button" class="bq-btn" data-a="${A({ t: 'pass' })}">Passar a vez</button>`}</p>` : ''}`}
        ${st.win ? `<p class="bq-res">${st.win === 'empate' ? 'Jogo trancado e empatado! 🤝' : `${ctx.who(st.win)} venceu${st.why === 'trancou' ? ' (jogo trancado, menos pontos na mão)' : ''}! 🎉`}</p>` : ''}`;
    },
    mascot: (st, ctx) => winMsg(st, ctx, 'Bateu! 🎉') || (!st.moves ? { t: 'Encaixe uma peça com o mesmo número da ponta. Não tem? Compre do monte!', mood: 'hi' } : null),
    summary: (st, ctx) => (st.moves ? `Dominó: ${st.win ? (st.win === 'empate' ? 'empate (jogo trancado)' : `vitória de ${ctx.names[st.win]}${st.why === 'trancou' ? ' (jogo trancado)' : ''}`) : 'partida não terminada'} em ${st.moves} jogada(s); compras — ${ctx.names.C}: ${st.drew.C}, ${ctx.names.T}: ${st.drew.T}.` : ''),
  };
  const who = (ctx, p) => ctx.who(p);

  // ======================================================================
  // Xadrez (regras completas, promoção automática em dama, dicas opcionais)
  // ======================================================================
  const sideOf = (p) => (p ? (p === p.toUpperCase() ? 'C' : 'T') : null);
  const GLY = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  const PNAME = { q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo', p: 'peão' };
  const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  function attacks(b, i) { // casas atacadas pela peça em i
    const p = b[i]; const t = p.toLowerCase(); const w = sideOf(p) === 'C'; const r = i >> 3; const c = i & 7; const out = [];
    const ray = (dirs, slide) => { for (const [dr, dc] of dirs) { let rr = r + dr; let cc = c + dc; while (on(rr, cc)) { out.push(rr * 8 + cc); if (!slide || b[rr * 8 + cc]) break; rr += dr; cc += dc; } } };
    if (t === 'p') { const dr = w ? -1 : 1; for (const dc of [-1, 1]) if (on(r + dr, c + dc)) out.push((r + dr) * 8 + c + dc); }
    else if (t === 'n') ray([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], false);
    else if (t === 'k') ray([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], false);
    else { if (t !== 'b') ray([[1, 0], [-1, 0], [0, 1], [0, -1]], true); if (t !== 'r') ray([[1, 1], [1, -1], [-1, 1], [-1, -1]], true); }
    return out;
  }
  const attacked = (b, sq, by) => b.some((p, i) => p && sideOf(p) === by && attacks(b, i).includes(sq));
  const kingAt = (b, side) => b.findIndex((p) => p === (side === 'C' ? 'K' : 'k'));
  function pseudo(st, i) {
    const b = st.b; const p = b[i]; const me = sideOf(p); const t = p.toLowerCase(); const r = i >> 3; const c = i & 7; const out = [];
    if (t === 'p') {
      const dr = me === 'C' ? -1 : 1; const start = me === 'C' ? 6 : 1; const f1 = (r + dr) * 8 + c;
      if (on(r + dr, c) && !b[f1]) { out.push(f1); const f2 = (r + 2 * dr) * 8 + c; if (r === start && !b[f2]) out.push(f2); }
      for (const dc of [-1, 1]) { if (!on(r + dr, c + dc)) continue; const j = (r + dr) * 8 + c + dc; if ((b[j] && sideOf(b[j]) !== me) || j === st.ep) out.push(j); }
    } else {
      for (const j of attacks(b, i)) if (!b[j] || sideOf(b[j]) !== me) out.push(j);
      if (t === 'k') { // roque
        const row = me === 'C' ? 7 : 0; const opp = other(me); const K2 = me === 'C' ? 'K' : 'k'; const Q2 = me === 'C' ? 'Q' : 'q';
        if (i === row * 8 + 4 && !attacked(b, i, opp)) {
          if (st.cr[K2] && !b[row * 8 + 5] && !b[row * 8 + 6] && !attacked(b, row * 8 + 5, opp) && !attacked(b, row * 8 + 6, opp)) out.push(row * 8 + 6);
          if (st.cr[Q2] && !b[row * 8 + 3] && !b[row * 8 + 2] && !b[row * 8 + 1] && !attacked(b, row * 8 + 3, opp) && !attacked(b, row * 8 + 2, opp)) out.push(row * 8 + 2);
        }
      }
    }
    return out;
  }
  function move(st, from, to) { // devolve um novo estado (sem checar a vez)
    const s = clone(st); const b = s.b; const p = b[from]; const me = sideOf(p); const t = p.toLowerCase(); let cap = b[to];
    if (t === 'p' && to === st.ep && !cap) { const k = me === 'C' ? to + 8 : to - 8; cap = b[k]; b[k] = ''; }
    b[to] = p; b[from] = '';
    if (t === 'p' && (to >> 3 === 0 || to >> 3 === 7)) b[to] = me === 'C' ? 'Q' : 'q';
    if (t === 'k' && Math.abs(to - from) === 2) { const row = from >> 3; if (to > from) { b[row * 8 + 5] = b[row * 8 + 7]; b[row * 8 + 7] = ''; } else { b[row * 8 + 3] = b[row * 8]; b[row * 8] = ''; } }
    s.ep = t === 'p' && Math.abs(to - from) === 16 ? (from + to) / 2 : null;
    if (t === 'k') { if (me === 'C') { s.cr.K = false; s.cr.Q = false; } else { s.cr.k = false; s.cr.q = false; } }
    for (const [sq, k] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (from === sq || to === sq) s.cr[k] = false;
    if (cap) s.cap[me].push(cap.toLowerCase());
    return s;
  }
  const legal = (st, i) => (st.b[i] ? pseudo(st, i).filter((to) => { const n = move(st, i, to); return !attacked(n.b, kingAt(n.b, sideOf(st.b[i])), other(sideOf(st.b[i]))); }) : []);
  const anyLegal = (st, side) => st.b.some((p, i) => p && sideOf(p) === side && legal(st, i).length);
  G.xadrez = {
    turn: true,
    options: [{ k: 'dicas', label: 'Dicas', type: 'select', choices: [['sim', 'Com dicas (mostra peças em perigo)'], ['nao', 'Sem dicas']], def: 'sim' }],
    init: (o = {}) => ({ b: [...'rnbqkbnr', ...'pppppppp', ...Array(32).fill(''), ...'PPPPPPPP', ...'RNBQKBNR'].map((x) => x || ''), turn: 'C', sel: null, ep: null, cr: { K: true, Q: true, k: true, q: true }, cap: { C: [], T: [] }, win: null, check: false, moves: 0, last: null, dicas: o.dicas !== 'nao' }),
    reduce(st, a, by) {
      if (st.win || by !== st.turn) return null;
      if (a.t === 'sel') { const i = Number(a.i); if (sideOf(st.b[i]) !== by) return null; const s = clone(st); s.sel = s.sel === i ? null : i; return s; }
      if (a.t !== 'mv' || st.sel == null) return null;
      const to = Number(a.to); if (!legal(st, st.sel).includes(to)) return null;
      const s = move(st, st.sel, to); s.last = [st.sel, to]; s.sel = null; s.moves++; s.turn = other(by);
      s.check = attacked(s.b, kingAt(s.b, s.turn), by);
      if (!anyLegal(s, s.turn)) s.win = s.check ? by : 'empate';
      return s;
    },
    view(st, ctx) {
      const flip = ctx.role === 'pro'; const tg = st.sel != null ? new Set(legal(st, st.sel)) : new Set();
      const danger = new Set(st.dicas && !st.win ? st.b.map((p, i) => (p && sideOf(p) === st.turn && p.toLowerCase() !== 'k' && attacked(st.b, i, other(st.turn)) ? i : -1)).filter((i) => i >= 0) : []);
      const kc = st.check ? kingAt(st.b, st.turn) : -1;
      const order = Array.from({ length: 64 }, (_, k) => (flip ? 63 - k : k));
      const sq = order.map((i) => { const p = st.b[i]; const dark = ((i >> 3) + (i & 7)) % 2 === 1;
        const act = tg.has(i) ? { t: 'mv', to: i } : p && sideOf(p) === st.turn ? { t: 'sel', i } : null;
        return `<button type="button" class="${dark ? 'dk' : 'lt'}${tg.has(i) ? (p ? ' tg cap' : ' tg') : ''}${st.sel === i ? ' sel' : ''}${st.last?.includes(i) ? ' lst' : ''}${danger.has(i) ? ' dg' : ''}${kc === i ? ' chk' : ''}" ${act && !st.win ? `data-a="${A(act)}"` : 'disabled'}>${p ? `<i class="pc p-${sideOf(p)}">${GLY[p.toLowerCase()]}&#xFE0E;</i>` : ''}</button>`; }).join('');
      const caps = (s) => st.cap[s].map((x) => GLY[x]).join('');
      return `<div class="bq-chess">${sq}</div>
        <p class="bq-score"><i class="bq-dot p-C"></i> ${esc(ctx.names.C)} (brancas) <span class="bq-capt">${caps('C')}</span> · <i class="bq-dot p-T"></i> ${esc(ctx.names.T)} (pretas) <span class="bq-capt">${caps('T')}</span></p>
        ${st.check && !st.win ? `<p class="bq-res">Xeque! ${ctx.who(st.turn)} precisa proteger o rei.</p>` : ''}
        ${st.win ? `<p class="bq-res">${st.win === 'empate' ? 'Afogamento: empate! 🤝' : `Xeque-mate! ${ctx.who(st.win)} venceu! 🏆`}</p>` : ''}`;
    },
    mascot(st, ctx) {
      if (st.win) return winMsg(st, ctx, 'Xeque-mate de mestre! 🏆');
      if (!st.moves) return { t: 'As brancas começam. Toque numa peça para ver onde ela pode ir!', mood: 'hi' };
      if (st.check) return { t: 'Xeque! O rei está em perigo: mova o rei, bloqueie ou capture.', mood: 'think' };
      if (st.dicas && st.sel == null) { const n = st.b.filter((p, i) => p && sideOf(p) === st.turn && p.toLowerCase() !== 'k' && attacked(st.b, i, other(st.turn))).length; if (n) return { t: `Cuidado: ${n} peça(s) em perigo (com borda vermelha).`, mood: 'think' }; }
      return null;
    },
    summary: (st, ctx) => (st.moves ? `Xadrez${st.dicas ? ' (com dicas)' : ''}: ${st.win ? (st.win === 'empate' ? 'empate por afogamento' : `xeque-mate de ${ctx.names[st.win]}`) : 'partida não terminada'} em ${st.moves} lance(s); capturas — ${ctx.names.C}: ${st.cap.C.map((x) => PNAME[x]).join(', ') || 'nenhuma'}; ${ctx.names.T}: ${st.cap.T.map((x) => PNAME[x]).join(', ') || 'nenhuma'}.` : ''),
  };

  // ======================================================================
  // Adedonha Relâmpago (stop): sorteia a letra e cada um preenche as categorias
  // ======================================================================
  const CATS = ['Nome', 'Animal', 'Fruta ou comida', 'Cor', 'Objeto', 'Lugar'];
  const LETRAS = 'ABCDEFGJLMNOPRSTUV';
  G.adedonha = {
    options: [{ k: 'secs', label: 'Tempo', type: 'select', choices: [['60', '1 minuto'], ['90', '1 minuto e meio'], ['120', '2 minutos'], ['0', 'Sem tempo']], def: '90' }],
    init: (o = {}) => ({ secs: Number(o.secs ?? 90) || 0, l: null, t0: 0, ans: { C: null, T: null }, veto: {}, end: false, rounds: [] }),
    prepare: (st, a) => (a.t === 'draw' ? { ...a, l: pick(LETRAS.split('').filter((x) => !st.rounds.some((r) => r.l === x))) || pick(LETRAS.split('')), now: Date.now() } : a),
    reduce(st, a, by) {
      const s = clone(st);
      if (a.t === 'draw') Object.assign(s, { l: a.l, t0: a.now, ans: { C: null, T: null }, veto: {}, end: false });
      else if (a.t === 'send' && s.l && !s.end && !s.ans[by]) { s.ans[by] = CATS.map((_, k) => String(a[`c${k}`] || '').trim().slice(0, 30)); if (s.ans.C && s.ans.T) G.adedonha.close(s); }
      else if (a.t === 'end' && s.l && !s.end && (s.ans.C || s.ans.T)) G.adedonha.close(s);
      else if (a.t === 'veto' && s.end) { const k = `${a.p}${a.k}`; s.veto[k] = !s.veto[k]; s.rounds[s.rounds.length - 1] = G.adedonha.points(s); }
      else return null;
      return s;
    },
    valid: (s, p, k) => { const w = s.ans[p]?.[k]; return !!w && norm(w)[0] === s.l && !s.veto[`${p}${k}`]; },
    points(s) {
      const pts = { C: 0, T: 0, l: s.l };
      for (let k = 0; k < CATS.length; k++) for (const p of ['C', 'T']) { if (!G.adedonha.valid(s, p, k)) continue; const o = other(p); pts[p] += G.adedonha.valid(s, o, k) && norm(s.ans[o][k]) === norm(s.ans[p][k]) ? 5 : 10; }
      pts.ans = s.ans.C?.filter(Boolean).join(', ') || '';
      return pts;
    },
    close(s) { s.end = true; s.rounds.push(G.adedonha.points(s)); },
    view(st, ctx) {
      if (!st.l) return `<p class="bq-qz-intro">Sorteie uma letra e escreva uma palavra começando com ela em cada categoria. Palavra repetida entre os dois vale 5; diferente vale 10.</p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'draw' })}">Sortear letra</button></p>${G.adedonha.total(st, ctx)}`;
      const me = ctx.role === 'local' ? 'C' : ctx.me;
      const head = `<div class="bq-ade-l"><b>${st.l}</b>${st.secs && !st.end ? `<span data-ade-clock>⏱️</span>` : ''}</div>`;
      if (!st.end) {
        const sent = st.ans[me];
        const form = sent ? `<p class="bq-res">Respostas enviadas ✓ ${st.ans[other(me)] ? '' : `Esperando ${esc(ctx.names[other(me)])}…`}</p>`
          : `<form class="bq-ade" data-af="${A({ t: 'send' })}">${CATS.map((c, k) => `<label><span>${c}</span><input name="c${k}" maxlength="30" autocomplete="off" data-keep placeholder="${st.l}…"></label>`).join('')}<button class="bq-btn">STOP! ✋</button></form>`;
        return `${head}${form}${ctx.auth && (st.ans.C || st.ans.T) ? `<p class="bq-row"><button type="button" class="bq-hb" data-a="${A({ t: 'end' })}">Corrigir agora</button></p>` : ''}`;
      }
      const r = st.rounds[st.rounds.length - 1];
      const cell = (p, k) => { const w = st.ans[p]?.[k]; if (!w) return '<td class="no">—</td>'; const ok = G.adedonha.valid(st, p, k);
        return `<td class="${ok ? 'ok' : 'no'}">${esc(w)}${ctx.role !== 'pac' ? ` <button type="button" class="bq-veto" data-a="${A({ t: 'veto', p, k })}" title="${ok ? 'Não vale' : 'Vale'}">${ok ? '✓' : '✗'}</button>` : ''}</td>`; };
      return `${head}<table class="bq-ade-t"><tr><th></th><th>🧒 ${esc(ctx.names.C)}</th><th>🧑‍⚕️ ${esc(ctx.names.T)}</th></tr>${CATS.map((c, k) => `<tr><th>${c}</th>${cell('C', k)}${cell('T', k)}</tr>`).join('')}
        <tr class="tot"><th>Pontos</th><td>${r.C}</td><td>${r.T}</td></tr></table>${ctx.role !== 'pac' ? '<p class="bq-muted bq-center">Toque no ✓ para anular uma palavra que não vale.</p>' : ''}
        <p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'draw' })}">Nova letra</button></p>${G.adedonha.total(st, ctx)}`;
    },
    total: (st, ctx) => (st.rounds.length ? `<p class="bq-score">Total em ${st.rounds.length} rodada(s) — ${esc(ctx.names.C)}: ${st.rounds.reduce((n, r) => n + r.C, 0)} · ${esc(ctx.names.T)}: ${st.rounds.reduce((n, r) => n + r.T, 0)}</p>` : ''),
    mount(root, st) {
      const el = root.querySelector('[data-ade-clock]'); if (!el) return;
      const tick = () => { if (!el.isConnected) return clearInterval(iv); const left = Math.max(0, st.secs - Math.floor((Date.now() - st.t0) / 1000)); el.textContent = left ? `⏱️ ${left} s` : '⏰ Tempo! Aperte STOP'; el.classList.toggle('end', !left); };
      const iv = setInterval(tick, 500); tick();
    },
    mascot: (st) => (!st.l ? { t: 'Prontos? Vou sortear uma letra!', mood: 'hi' } : st.end ? { t: 'Vamos conferir as respostas!', mood: 'yay' } : { t: `Letra ${st.l}! Pense rápido, mas sem pressa de errar.`, mood: 'think' }),
    summary: (st, ctx) => (st.rounds.length ? `Adedonha Relâmpago: ${st.rounds.length} rodada(s) (letras ${st.rounds.map((r) => r.l).join(', ')}); pontos — ${ctx.names.C}: ${st.rounds.reduce((n, r) => n + r.C, 0)}, ${ctx.names.T}: ${st.rounds.reduce((n, r) => n + r.T, 0)}.${st.rounds.map((r) => r.ans).filter(Boolean).length ? `\nRespostas da criança: ${st.rounds.map((r) => `${r.l}: ${r.ans}`).filter((x) => x.length > 3).join(' | ')}` : ''}` : ''),
  };

  // ======================================================================
  // Palavra Escondida: descobrir a palavra de 5 letras em 6 tentativas
  // ======================================================================
  const P5 = 'CARRO LIVRO PRAIA PEIXE VERDE FESTA BOLSA CHUVA NUVEM TIGRE ZEBRA MANGA PIANO PEDRA BARCO PORTA CAMPO TERRA PRATO AMIGO LEITE SONHO CAIXA COBRA LIMAO BRUXA HEROI MUNDO NOITE TARDE BALDE CANTO DENTE FOLHA GARFO LAPIS NARIZ OLHOS PERNA TINTA AREIA BANCO BOLHA BRACO CALMA CARTA CESTA CIRCO FILME FOGAO HORTA LETRA LINHA LOUSA MAGIA NAVIO PALCO PASTA PENTE POMBA PONTE PRACA PULGA RAIVA SUSTO TORRE TREVO URUBU VENTO VIDRO FELIZ'.split(' ');
  const wordle = (g, w) => { const res = Array(5).fill('n'); const left = {}; for (let i = 0; i < 5; i++) { if (g[i] === w[i]) res[i] = 'g'; else left[w[i]] = (left[w[i]] || 0) + 1; } for (let i = 0; i < 5; i++) if (res[i] !== 'g' && left[g[i]]) { res[i] = 'y'; left[g[i]]--; } return res.join(''); };
  G.escondida = {
    options: [{ k: 'palavra', label: 'Palavra secreta de 5 letras (opcional)', type: 'text' }],
    init(o = {}) { const p = norm(o.palavra || '').replace(/[^A-Z]/g, ''); return { w: p.length === 5 ? p : pick(P5), tries: [], end: null, err: '', games: [] }; },
    prepare: (st, a) => (a.t === 'new' ? { ...a, w: pick(P5.filter((x) => x !== st.w)) } : a),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'new') Object.assign(s, { w: a.w, tries: [], end: null, err: '' });
      else if (a.t === 'guess' && !s.end) {
        const g = norm(a.w || '').replace(/[^A-Z]/g, '');
        if (g.length !== 5) { s.err = 'A palavra precisa ter 5 letras.'; return s; }
        s.err = ''; s.tries.push([g, wordle(g, s.w)]);
        if (g === s.w) s.end = 'ganhou'; else if (s.tries.length >= 6) s.end = 'perdeu';
        if (s.end) s.games.push(`${s.w}: ${s.end === 'ganhou' ? `${s.tries.length} tentativa(s)` : 'não descobriu'}`);
      } else return null;
      return s;
    },
    view(st, ctx) {
      const rows = Array.from({ length: 6 }, (_, r) => { const t = st.tries[r]; return `<div class="bq-wd-r">${Array.from({ length: 5 }, (_, i) => `<i class="${t ? `c-${t[1][i]}` : ''}" style="--i:${i}">${t ? t[0][i] : ''}</i>`).join('')}</div>`; }).join('');
      const kb = {}; for (const [g, r] of st.tries) for (let i = 0; i < 5; i++) { const o = kb[g[i]]; const v = r[i]; if (o !== 'g' && (v === 'g' || o !== 'y')) kb[g[i]] = v; }
      return `<div class="bq-wd">${rows}</div>
        ${st.end ? `<p class="bq-res">${st.end === 'ganhou' ? 'Descobriu! 🎉' : `A palavra era <b>${esc(st.w)}</b>.`}</p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'new' })}">Outra palavra</button></p>`
          : `<form class="bq-add bq-wd-f" data-af="${A({ t: 'guess' })}"><input name="w" maxlength="5" placeholder="5 letras" autocomplete="off" autocapitalize="characters" data-keep><button class="bq-btn">Tentar</button></form>${st.err ? `<p class="bq-qz-fb no">${st.err}</p>` : ''}`}
        <div class="bq-wd-k">${'QWERTYUIOPASDFGHJKLZXCVBNM'.split('').map((l) => `<span class="${kb[l] ? `c-${kb[l]}` : ''}">${l}</span>`).join('')}</div>
        <p class="bq-muted bq-center">🟩 letra no lugar certo · 🟨 a letra existe, mas em outro lugar · ⬜ não tem</p>`;
    },
    mascot: (st) => (st.end === 'ganhou' ? { t: `Em ${st.tries.length} tentativa(s)! Mente afiada! 🎉`, mood: 'yay' } : st.end ? { t: 'Essa foi difícil! Quer tentar outra?', mood: 'care' } : !st.tries.length ? { t: 'Escreva qualquer palavra de 5 letras para começar. As cores dão as pistas!', mood: 'hi' } : st.tries.length >= 4 ? { t: 'Use as letras verdes e amarelas para pensar na próxima.', mood: 'think' } : null),
    summary: (st) => (st.games.length || st.tries.length ? `Palavra Escondida: ${st.games.length ? st.games.join('; ') : `em andamento (${st.tries.length} tentativa(s))`}.` : ''),
  };

  // ======================================================================
  // Letras Escondidas (caça-palavras): toque na primeira e na última letra
  // ======================================================================
  const TEMAS = { animais: ['GATO', 'SAPO', 'LEAO', 'PATO', 'URSO', 'TATU', 'COBRA', 'ZEBRA', 'GIRAFA', 'MACACO'], frutas: ['UVA', 'KIWI', 'PERA', 'MANGA', 'BANANA', 'MELAO', 'LIMAO', 'CAJU', 'AMORA', 'GOIABA'],
    escola: ['LAPIS', 'LIVRO', 'COLA', 'MESA', 'SALA', 'AULA', 'CADERNO', 'RECREIO', 'LOUSA', 'MOCHILA'], esporte: ['BOLA', 'GOL', 'TIME', 'JUIZ', 'CHUTE', 'CAMPO', 'TORCIDA', 'APITO', 'TRAVE', 'CRAQUE'],
    emocoes: ['ALEGRIA', 'RAIVA', 'MEDO', 'CALMA', 'AMOR', 'NOJO', 'CORAGEM', 'SUSTO', 'ORGULHO', 'PAZ'] };
  const TEMA_L = { animais: 'Bichos', frutas: 'Frutas', escola: 'Escola', esporte: 'Esporte', emocoes: 'Emoções' };
  function wsearch(tema, hard) {
    const N = hard ? 10 : 8; const dirs = hard ? [[0, 1], [1, 0], [1, 1], [0, -1], [-1, 0], [-1, 1]] : [[0, 1], [1, 0]];
    for (let g = 0; g < 50; g++) {
      const grid = Array(N * N).fill(''); const words = [];
      for (const w of shuffle(TEMAS[tema]).filter((x) => x.length <= N)) {
        if (words.length >= (hard ? 8 : 6)) break;
        for (let t = 0; t < 120; t++) {
          const [dr, dc] = pick(dirs); const r = rnd(N); const c = rnd(N); const cells = [];
          for (let k = 0; k < w.length; k++) { const rr = r + dr * k; const cc = c + dc * k; if (!on2(rr, cc, N)) { cells.length = 0; break; } const i = rr * N + cc; if (grid[i] && grid[i] !== w[k]) { cells.length = 0; break; } cells.push(i); }
          if (cells.length !== w.length) continue;
          cells.forEach((i, k) => { grid[i] = w[k]; }); words.push({ w, cells }); break;
        }
      }
      if (words.length >= (hard ? 7 : 5)) { const AB = 'ABCDEFGHIJLMNOPRSTUV'; return { N, grid: grid.map((x) => x || AB[rnd(AB.length)]).join(''), words }; }
    }
    return null;
  }
  const on2 = (r, c, N) => r >= 0 && c >= 0 && r < N && c < N;
  G.letras = {
    options: [{ k: 'tema', label: 'Tema', type: 'select', choices: Object.entries(TEMA_L), def: 'animais' }, { k: 'nivel', label: 'Nível', type: 'select', choices: [['facil', 'Fácil (deitado e em pé)'], ['dificil', 'Difícil (diagonal e de trás para frente)']], def: 'facil' }],
    init(o = {}) { const tema = TEMAS[o.tema] ? o.tema : 'animais'; return { tema, hard: o.nivel === 'dificil', ...wsearch(tema, o.nivel === 'dificil'), found: {}, first: { C: null, T: null }, miss: 0 }; },
    reduce(st, a, by) {
      if (a.t !== 'tap') return null;
      const i = Number(a.i); const s = clone(st); const f = s.first[by];
      if (f == null) { s.first[by] = i; return s; }
      s.first[by] = null; if (f === i) return s;
      const N = s.N; const r1 = Math.floor(f / N); const c1 = f % N; const r2 = Math.floor(i / N); const c2 = i % N; const dr = Math.sign(r2 - r1); const dc = Math.sign(c2 - c1);
      const len = Math.max(Math.abs(r2 - r1), Math.abs(c2 - c1)) + 1;
      if ((r1 !== r2 && c1 !== c2 && Math.abs(r2 - r1) !== Math.abs(c2 - c1))) { s.miss++; return s; }
      const cells = Array.from({ length: len }, (_, k) => (r1 + dr * k) * N + c1 + dc * k);
      const key = cells.join(','); const rev = [...cells].reverse().join(',');
      const w = s.words.find((x) => !s.found[x.w] && (x.cells.join(',') === key || x.cells.join(',') === rev));
      if (w) s.found[w.w] = by; else s.miss++;
      return s;
    },
    view(st, ctx) {
      const me = ctx.role === 'local' ? null : ctx.me; const cellBy = {};
      for (const x of st.words) if (st.found[x.w]) for (const i of x.cells) cellBy[i] = st.found[x.w];
      const firsts = new Set(Object.values(st.first).filter((x) => x != null));
      const done = st.words.every((x) => st.found[x.w]);
      return `<p class="bq-muted bq-center">Tema: ${TEMA_L[st.tema]} · toque na primeira e depois na última letra da palavra</p>
        <div class="bq-ws" style="--n:${st.N}">${st.grid.split('').map((l, i) => `<button type="button" class="${cellBy[i] ? `f p-${cellBy[i]}` : ''}${firsts.has(i) ? ' sel' : ''}${me && st.first[me] === i ? ' mine' : ''}" data-a="${A({ t: 'tap', i })}">${l}</button>`).join('')}</div>
        <p class="bq-ws-l">${st.words.map((x) => `<span class="${st.found[x.w] ? `ok p-${st.found[x.w]}` : ''}">${x.w}</span>`).join('')}</p>
        ${done ? `<p class="bq-res">Achou todas! 🎉</p>` : ''}`;
    },
    mascot: (st) => (st.words.every((x) => st.found[x.w]) ? { t: 'Todas encontradas! Olhos de águia! 🦅', mood: 'yay' } : !Object.keys(st.found).length ? { t: `São ${st.words.length} palavras escondidas. Comece procurando a primeira letra!`, mood: 'hi' } : null),
    summary: (st, ctx) => (Object.keys(st.found).length || st.miss ? `Letras Escondidas (${TEMA_L[st.tema]}${st.hard ? ', difícil' : ''}): ${Object.keys(st.found).length} de ${st.words.length} palavra(s) — ${ctx.names.C}: ${Object.values(st.found).filter((x) => x === 'C').length}, ${ctx.names.T}: ${Object.values(st.found).filter((x) => x === 'T').length}; ${st.miss} seleção(ões) errada(s).` : ''),
  };

  // ======================================================================
  // Cruzadinha: escolha a dica e escreva a palavra
  // ======================================================================
  const CRUZ = [
    { t: 'Bichos', w: [['GATO', 0, 0, 'h', 'Mia e gosta de caçar ratinhos'], ['GALO', 0, 0, 'v', 'Canta bem cedinho de manhã'], ['OVELHA', 0, 3, 'v', 'Dá a lã para fazer blusas'], ['ABELHA', 5, 3, 'h', 'Voa de flor em flor e faz mel']] },
    { t: 'Frutas', w: [['BANANA', 0, 0, 'h', 'Amarela, o macaco adora'], ['ABACAXI', 0, 1, 'v', 'Tem coroa e é espinhoso por fora'], ['AMORA', 0, 5, 'v', 'Frutinha escura que mancha a boca'], ['LIMAO', 6, 0, 'h', 'Azedinho, vira limonada (sem acento)']] },
    { t: 'Escola', w: [['LAPIS', 0, 0, 'h', 'Serve para escrever e dá para apagar (sem acento)'], ['LIVRO', 0, 0, 'v', 'Tem páginas cheias de histórias'], ['PAPEL', 0, 2, 'v', 'Folha onde a gente escreve e desenha'], ['SALA', 0, 4, 'v', 'Lugar onde acontece a aula']] },
    { t: 'Esporte', w: [['CHUTE', 0, 0, 'h', 'Bater na bola com o pé'], ['CAMPO', 0, 0, 'v', 'Lugar onde se joga futebol'], ['EQUIPE', 0, 4, 'v', 'Grupo de jogadores do mesmo lado'], ['JUIZ', 2, 3, 'h', 'Quem apita o jogo']] },
  ];
  const cellsOf = ([w, r, c, d]) => w.split('').map((l, k) => [d === 'h' ? r : r + k, d === 'h' ? c + k : c, l]);
  G.cruzadinha = {
    init: () => ({ p: rnd(CRUZ.length), ok: {}, sel: 0, err: 0, bad: null, done: [] }),
    prepare: (st, a) => (a.t === 'new' ? { ...a, p: (st.p + 1 + rnd(CRUZ.length - 1)) % CRUZ.length } : a),
    reduce(st, a, by) {
      const s = clone(st); const P = CRUZ[s.p];
      if (a.t === 'new') Object.assign(s, { p: a.p, ok: {}, sel: 0, bad: null });
      else if (a.t === 'sel' && P.w[a.k]) { s.sel = Number(a.k); s.bad = null; }
      else if (a.t === 'try' && P.w[s.sel] && !s.ok[s.sel]) {
        if (norm(a.w || '').replace(/[^A-Z]/g, '') === P.w[s.sel][0]) { s.ok[s.sel] = by; s.bad = null; const nx = P.w.findIndex((_, k) => !s.ok[k]); if (nx >= 0) s.sel = nx; else s.done.push(P.t); }
        else { s.err++; s.bad = String(a.w || '').slice(0, 20); }
      } else return null;
      return s;
    },
    view(st) {
      const P = CRUZ[st.p]; const map = {}; let R = 0; let C = 0;
      P.w.forEach((w, k) => cellsOf(w).forEach(([r, c, l], j) => { const key = `${r}_${c}`; map[key] ||= { l, ks: [], n: null }; map[key].ks.push(k); if (j === 0) map[key].n = map[key].n || k + 1; R = Math.max(R, r + 1); C = Math.max(C, c + 1); }));
      const grid = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const m = map[`${r}_${c}`];
        grid.push(m ? `<i class="cw${m.ks.includes(st.sel) ? ' cur' : ''}">${m.n ? `<sup>${m.n}</sup>` : ''}${m.ks.some((k) => st.ok[k]) ? m.l : ''}</i>` : '<i></i>'); }
      const allOk = P.w.every((_, k) => st.ok[k]);
      const clue = (w, k) => `<button type="button" class="bq-cw-c${st.sel === k ? ' on' : ''}${st.ok[k] ? ' ok' : ''}" data-a="${A({ t: 'sel', k })}"><b>${k + 1}</b> ${esc(w[4])} <small>(${w[0].length} letras)</small>${st.ok[k] ? ' ✓' : ''}</button>`;
      return `<p class="bq-muted bq-center">Tema: ${P.t}</p><div class="bq-cw" style="--c:${C}">${grid.join('')}</div>
        <div class="bq-cw-l"><div><h4>➡️ Deitadas</h4>${P.w.map((w, k) => (w[3] === 'h' ? clue(w, k) : '')).join('')}</div><div><h4>⬇️ Em pé</h4>${P.w.map((w, k) => (w[3] === 'v' ? clue(w, k) : '')).join('')}</div></div>
        ${allOk ? `<p class="bq-res">Cruzadinha completa! 🎉</p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'new' })}">Outra cruzadinha</button></p>`
          : `<form class="bq-add" data-af="${A({ t: 'try' })}"><input name="w" maxlength="12" placeholder="Palavra ${st.sel + 1}" autocomplete="off" data-keep><button class="bq-btn">Escrever</button></form>${st.bad ? `<p class="bq-qz-fb no">“${esc(st.bad)}” não cabe aqui. Tente de novo!</p>` : ''}`}`;
    },
    mascot: (st) => (CRUZ[st.p].w.every((_, k) => st.ok[k]) ? { t: 'Completou a cruzadinha! Que vocabulário! 🎉', mood: 'yay' } : st.bad ? { t: 'Conte as letras e veja as letrinhas que já cruzaram.', mood: 'think' } : !Object.keys(st.ok).length ? { t: 'Escolha uma dica e escreva a palavra.', mood: 'hi' } : null),
    summary: (st, ctx) => { const n = Object.keys(st.ok).length; return n || st.err ? `Cruzadinha (${CRUZ[st.p].t}): ${n} de ${CRUZ[st.p].w.length} palavra(s) — ${ctx.names.C}: ${Object.values(st.ok).filter((x) => x === 'C').length}; ${st.err} tentativa(s) errada(s)${st.done.length ? `; completas: ${st.done.join(', ')}` : ''}.` : ''; },
  };

  // ======================================================================
  // Junta Frutas: deslize e junte frutas iguais até a melancia
  // ======================================================================
  const FR = ['', '🫐', '🍒', '🍓', '🍋', '🍊', '🍎', '🍐', '🍑', '🥭', '🍍', '🍉'];
  function slide(g, dir) {
    const out = g.slice(); let pts = 0; let moved = false; let top = 0;
    for (let k = 0; k < 4; k++) {
      const idx = [0, 1, 2, 3].map((j) => (dir === 'L' ? k * 4 + j : dir === 'R' ? k * 4 + 3 - j : dir === 'U' ? j * 4 + k : (3 - j) * 4 + k));
      const vals = idx.map((i) => g[i]).filter(Boolean); const res = [];
      for (let j = 0; j < vals.length; j++) { if (vals[j] === vals[j + 1]) { const v = vals[j] + 1; res.push(v); pts += 2 ** v; top = Math.max(top, v); j++; } else res.push(vals[j]); }
      idx.forEach((i, j) => { const v = res[j] || 0; if (out[i] !== v) moved = true; out[i] = v; });
    }
    return { g: out, pts, moved, top };
  }
  const canSlide = (g) => ['L', 'R', 'U', 'D'].some((d) => slide(g, d).moved);
  G.junta = {
    init() { const g = Array(16).fill(0); const a = rnd(16); let b = rnd(16); if (b === a) b = (a + 5) % 16; g[a] = 1; g[b] = 1; return { g, pts: 0, best: 1, moves: 0, over: false, won: false, n: 0 }; },
    prepare: (st, a) => (a.t === 'mv' || a.t === 'new' ? { ...a, r1: Math.random(), r2: Math.random(), r3: Math.random() } : a),
    reduce(st, a) {
      if (a.t === 'new') { const g = Array(16).fill(0); const x = Math.floor(a.r1 * 16); g[x] = 1; g[(x + 1 + Math.floor(a.r2 * 15)) % 16] = 1; return { ...clone(st), g, pts: 0, best: 1, moves: 0, over: false, won: false, n: st.n + 1 }; }
      if (a.t !== 'mv' || st.over || !['L', 'R', 'U', 'D'].includes(a.d)) return null;
      const m = slide(st.g, a.d); if (!m.moved) return null;
      const s = clone(st); s.g = m.g; s.pts += m.pts; s.moves++;
      const empty = s.g.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      if (empty.length) s.g[empty[Math.floor(a.r1 * empty.length)]] = a.r2 < 0.85 ? 1 : 2;
      s.best = Math.max(s.best, ...s.g); if (s.best >= 11) s.won = true;
      if (!canSlide(s.g)) s.over = true;
      return s;
    },
    view(st) {
      return `<p class="bq-junta-chain">${FR.slice(1).map((f, i) => `<span class="${i + 1 <= st.best ? 'got' : ''}">${f}</span>`).join('<i>›</i>')}</p>
        <div class="bq-2048" data-swipe>${st.g.map((v) => `<i class="${v ? `l${v}` : ''}">${v ? `<span>${FR[v]}</span>` : ''}</i>`).join('')}</div>
        <p class="bq-score">⭐ ${st.pts} pontos · ${st.moves} jogada(s)</p>
        ${st.over ? `<p class="bq-res">Não há mais jogadas. Chegou até ${FR[st.best]}!</p>` : ''}
        <div class="bq-pad">${[['U', '⬆️'], ['L', '⬅️'], ['D', '⬇️'], ['R', '➡️']].map(([d, l]) => `<button type="button" class="bq-hb" data-a="${A({ t: 'mv', d })}" ${st.over ? 'disabled' : ''} aria-label="Mover">${l}</button>`).join('')}</div>
        <p class="bq-row"><button type="button" class="bq-hb" data-a="${A({ t: 'new' })}">Nova partida</button></p>`;
    },
    mount(root, st, ctx) {
      G.junta.cur = ctx;
      if (!G.junta.keys) { G.junta.keys = true; document.addEventListener('keydown', (e) => { const d = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D' }[e.key]; if (!d || !document.querySelector('.bq-junta [data-swipe]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return; e.preventDefault(); G.junta.cur?.act({ t: 'mv', d }); }); }
      const el = root.querySelector('[data-swipe]'); let p0 = null;
      el.addEventListener('pointerdown', (e) => { p0 = [e.clientX, e.clientY]; });
      el.addEventListener('pointerup', (e) => { if (!p0) return; const dx = e.clientX - p0[0]; const dy = e.clientY - p0[1]; p0 = null; if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return; ctx.act({ t: 'mv', d: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U') }); });
    },
    mascot: (st) => (st.won && st.best === 11 && !st.over ? { t: 'Chegou na melancia! 🍉 Você é demais!', mood: 'yay' } : st.over ? { t: `Fim de jogo! Você chegou até ${FR[st.best]}. Bora tentar de novo?`, mood: 'care' } : !st.moves ? { t: 'Deslize para os lados: duas frutas iguais viram a próxima fruta!', mood: 'hi' } : null),
    summary: (st) => (st.moves ? `Junta Frutas: ${st.pts} pontos em ${st.moves} jogada(s); maior fruta ${FR[st.best]} (nível ${st.best} de 11)${st.over ? '' : ' — partida não terminada'}.` : ''),
  };

  // ======================================================================
  // Pênalti Certeiro: o batedor escolhe o canto, o goleiro tenta adivinhar
  // ======================================================================
  const ZONAS = ['Esquerda', 'Meio', 'Direita'];
  const penDone = (k) => { const c = k.C.length; const t = k.T.length; const gc = k.C.filter(Boolean).length; const gt = k.T.filter(Boolean).length;
    if (c <= 5 && t <= 5) { if (gc + (5 - c) < gt || gt + (5 - t) < gc) return gc > gt ? 'C' : 'T'; if (c === 5 && t === 5 && gc !== gt) return gc > gt ? 'C' : 'T'; return null; }
    if (c === t && gc !== gt) return gc > gt ? 'C' : 'T'; return null; };
  G.penalti = {
    turn: true,
    init: () => ({ kick: 'C', turn: 'C', ph: 'aim', aim: null, dive: null, k: { C: [], T: [] }, win: null, id: 0 }),
    reduce(st, a, by) {
      const s = clone(st);
      if (a.t === 'aim' && s.ph === 'aim' && by === s.kick && !s.win) { s.aim = Number(a.z); s.ph = 'dive'; s.turn = other(by); }
      else if (a.t === 'dive' && s.ph === 'dive' && by === other(s.kick)) { s.dive = Number(a.z); s.ph = 'res'; s.k[s.kick].push(s.aim !== s.dive); s.win = penDone(s.k); s.id++; }
      else if (a.t === 'next' && s.ph === 'res' && !s.win && a.id === s.id) { s.kick = other(s.kick); s.turn = s.kick; s.ph = 'aim'; s.aim = null; s.dive = null; }
      else return null;
      return s;
    },
    view(st, ctx) {
      const keeper = other(st.kick); const zb = (t) => ZONAS.map((z, k) => `<button type="button" class="bq-pz" data-a="${A({ t, z: k })}">${['↖️', '⬆️', '↗️'][k]}<small>${z}</small></button>`).join('');
      const goal = st.ph === 'res' ? st.aim !== st.dive : null;
      const msg = st.ph === 'aim' ? `⚽ ${ctx.who(st.kick)} vai bater: escolha o canto (o goleiro não vê).` : st.ph === 'dive' ? `🧤 ${ctx.who(keeper)} é o goleiro: para onde pular?` : goal ? 'GOOOL! ⚽🎉' : 'DEFENDEU! 🧤';
      const marks = (p) => Array.from({ length: Math.max(5, st.k.C.length, st.k.T.length) }, (_, i) => `<i class="${st.k[p][i] == null ? '' : st.k[p][i] ? 'g' : 'x'}"></i>`).join('');
      return `<div class="bq-goal${st.ph === 'res' ? ` res a${st.aim} d${st.dive}` : ''}"><div class="net"></div>${st.ph === 'res' ? '<span class="ball">⚽</span><span class="gk">🧤</span>' : '<span class="gk mid">🧤</span>'}</div>
        <p class="bq-res">${msg}</p>
        ${st.ph === 'aim' && !st.win ? `<div class="bq-pzs">${zb('aim')}</div>` : st.ph === 'dive' ? `<div class="bq-pzs">${zb('dive')}</div>` : ''}
        <div class="bq-pen-t"><p><i class="bq-dot p-C"></i> ${esc(ctx.names.C)} <span>${marks('C')}</span> <b>${st.k.C.filter(Boolean).length}</b></p><p><i class="bq-dot p-T"></i> ${esc(ctx.names.T)} <span>${marks('T')}</span> <b>${st.k.T.filter(Boolean).length}</b></p></div>
        ${st.win ? `<p class="bq-res">${ctx.who(st.win)} venceu a disputa! 🏆</p>` : ''}`;
    },
    mount(root, st, ctx) { if (ctx.auth && st.ph === 'res' && !st.win) K.plan?.(ctx, `pen:${st.id}`, 2200, { t: 'next', id: st.id }); },
    mascot: (st, ctx) => winMsg(st, ctx, 'Campeão nos pênaltis! 🏆') || (st.ph === 'res' ? (st.aim !== st.dive ? { t: 'Que chute! ⚽', mood: st.kick === 'C' ? 'yay' : 'care' } : { t: 'Que defesa! 🧤', mood: st.kick === 'C' ? 'care' : 'yay' }) : !st.k.C.length ? { t: 'Cinco cobranças para cada um. Tente adivinhar o que o outro vai pensar!', mood: 'hi' } : null),
    summary: (st, ctx) => (st.k.C.length ? `Pênalti Certeiro: ${st.win ? `vitória de ${ctx.names[st.win]}` : 'disputa não terminada'} — ${ctx.names.C} ${st.k.C.filter(Boolean).length} gol(s) em ${st.k.C.length}; ${ctx.names.T} ${st.k.T.filter(Boolean).length} em ${st.k.T.length}.` : ''),
  };

  // ======================================================================
  // Rota do Robô: monte a sequência de comandos e veja o robô andar
  // ======================================================================
  const FASES = [{ s: 20, g: 23, w: [] }, { s: 20, g: 0, w: [] }, { s: 20, g: 4, w: [] }, { s: 20, g: 24, w: [21, 22, 23] }, { s: 0, g: 24, w: [6, 7, 8, 16, 17, 18] },
    { s: 22, g: 2, w: [11, 12, 13, 7] }, { s: 12, g: 0, w: [6, 7, 8, 11, 16, 17, 18] }, { s: 20, g: 4, w: [1, 6, 11, 16, 8, 13, 18, 23] }];
  const DIRS = { U: [-1, 0, '⬆️'], D: [1, 0, '⬇️'], L: [0, -1, '⬅️'], R: [0, 1, '➡️'] };
  const robo = { id: 0 };
  G.robo = {
    prepare: (st, a) => (a.t === 'run' ? { ...a, id: Date.now() } : a),
    init: () => ({ f: 0, prog: [], run: null, best: {}, tries: 0 }),
    reduce(st, a) {
      const s = clone(st); const F = FASES[s.f];
      if (a.t === 'add' && DIRS[a.d] && s.prog.length < 20) { s.prog.push(a.d); s.run = null; }
      else if (a.t === 'del' && s.prog.length) { s.prog.pop(); s.run = null; }
      else if (a.t === 'clear') { s.prog = []; s.run = null; }
      else if (a.t === 'fase' && FASES[a.k]) Object.assign(s, { f: Number(a.k), prog: [], run: null });
      else if (a.t === 'run' && s.prog.length) {
        let p = F.s; const path = [p]; let out = 'short';
        for (const d of s.prog) { const [dr, dc] = DIRS[d]; const r = Math.floor(p / 5) + dr; const c = (p % 5) + dc; if (r < 0 || r > 4 || c < 0 || c > 4 || F.w.includes(r * 5 + c)) { out = 'bump'; break; } p = r * 5 + c; path.push(p); if (p === F.g) { out = 'ok'; break; } }
        s.tries++; s.run = { path, out, id: a.id };
        if (out === 'ok') s.best[s.f] = Math.min(s.best[s.f] || 99, s.prog.length);
      } else return null;
      return s;
    },
    view(st) {
      const F = FASES[st.f];
      return `<p class="bq-row">${FASES.map((_, k) => `<button type="button" class="bq-hb${st.f === k ? ' on' : ''}" data-a="${A({ t: 'fase', k })}">${st.best[k] ? '⭐' : ''}Fase ${k + 1}</button>`).join('')}</p>
        <div class="bq-rgrid">${Array.from({ length: 25 }, (_, i) => `<i class="${F.w.includes(i) ? 'w' : ''}">${i === F.g ? '⭐' : F.w.includes(i) ? '🪨' : ''}</i>`).join('')}<span class="bot" data-bot style="--r:${Math.floor(F.s / 5)};--c:${F.s % 5}">🤖</span></div>
        <div class="bq-prog">${st.prog.length ? st.prog.map((d) => `<span>${DIRS[d][2]}</span>`).join('') : '<small>Monte o caminho com as setas abaixo</small>'}</div>
        <div class="bq-pad">${['U', 'L', 'D', 'R'].map((d) => `<button type="button" class="bq-hb" data-a="${A({ t: 'add', d })}">${DIRS[d][2]}</button>`).join('')}<button type="button" class="bq-hb" data-a="${A({ t: 'del' })}">⌫</button></div>
        <p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'run' })}" ${st.prog.length ? '' : 'disabled'}>▶ Rodar</button><button type="button" class="bq-hb" data-a="${A({ t: 'clear' })}">Limpar</button></p>
        <p class="bq-res" data-robo-res hidden>${st.run ? (st.run.out === 'ok' ? `Chegou na estrela! 🎉${st.f < FASES.length - 1 ? ` <button type="button" class="bq-btn" data-a="${A({ t: 'fase', k: st.f + 1 })}">Próxima fase →</button>` : ' Você terminou todas as fases! 🏆'}` : st.run.out === 'bump' ? 'Ops! O robô bateu. Onde o caminho deu errado?' : 'O robô parou antes da estrela. Faltam comandos!') : ''}</p>`;
    },
    mount(root, st) {
      if (!st.run) return; const bot = root.querySelector('[data-bot]'); const res = root.querySelector('[data-robo-res]');
      const put = (p) => { bot.style.setProperty('--r', Math.floor(p / 5)); bot.style.setProperty('--c', p % 5); };
      const end = () => { put(st.run.path[st.run.path.length - 1]); res.hidden = false; if (st.run.out === 'bump') bot.classList.add('bump'); };
      if (robo.id === st.run.id) { end(); return; }
      robo.id = st.run.id; let k = 0;
      const step = () => { if (!bot.isConnected) return; k++; if (k >= st.run.path.length) { end(); return; } put(st.run.path[k]); setTimeout(step, 380); };
      setTimeout(step, 250);
    },
    mascot: (st) => (st.run?.out === 'ok' ? { t: 'Programou certinho! 🤖⭐', mood: 'yay' } : st.run?.out === 'bump' ? { t: 'Tudo bem errar: programadores testam e consertam!', mood: 'care' } : !st.prog.length ? { t: 'Planeje todo o caminho antes de apertar Rodar!', mood: 'hi' } : null),
    summary: (st) => (st.tries ? `Rota do Robô: ${Object.keys(st.best).length} fase(s) concluída(s) de ${FASES.length} em ${st.tries} tentativa(s)${Object.keys(st.best).length ? ` (${Object.entries(st.best).map(([k, n]) => `fase ${Number(k) + 1}: ${n} comandos`).join(', ')})` : ''}.` : ''),
  };

  // ======================================================================
  // Céu Estrelado (blocos de Corsi): repita a ordem em que as estrelas brilham
  // ======================================================================
  const POS = [[14, 18], [44, 10], [78, 20], [26, 46], [58, 38], [86, 54], [12, 78], [46, 72], [74, 84]];
  const STAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6l13 29 31 3-23 21 7 31-28-16-28 16 7-31L6 38l31-3z" fill="currentColor"/></svg>';
  const sky = { id: 0 };
  G.ceu = {
    options: [{ k: 'modo', label: 'Ordem', type: 'select', choices: [['dir', 'Mesma ordem'], ['inv', 'Ordem inversa (mais difícil)']], def: 'dir' }],
    init: (o = {}) => ({ inv: o.modo === 'inv', seq: [], pos: 0, ph: 'idle', best: 0, show: 0, rounds: 0, fails: 0 }),
    prepare: (st, a) => (a.t === 'start' || a.t === 'tap' ? { ...a, n: rnd(9), m: rnd(9), show: Date.now() } : a),
    reduce(st, a) {
      const s = clone(st);
      const add = (seq, n) => { let x = n; if (x === seq[seq.length - 1]) x = (x + 1 + (a.m % 8)) % 9; seq.push(x); };
      if (a.t === 'start') { s.seq = []; add(s.seq, a.n); add(s.seq, a.m); s.pos = 0; s.ph = 'show'; s.show = a.show; s.rounds++; s.fails = 0; }
      else if (a.t === 'input' && s.ph === 'show' && a.show === s.show) s.ph = 'input';
      else if (a.t === 'tap' && s.ph === 'input') {
        const want = s.inv ? s.seq[s.seq.length - 1 - s.pos] : s.seq[s.pos];
        if (want !== Number(a.k)) { s.fails++; s.miss = Number(a.k); if (s.fails >= 2) { s.ph = 'fail'; } else { s.pos = 0; s.ph = 'show'; s.show = a.show; s.retry = true; } }
        else { s.pos++; if (s.pos === s.seq.length) { s.best = Math.max(s.best, s.seq.length); s.fails = 0; s.retry = false; add(s.seq, a.n); s.pos = 0; s.ph = 'show'; s.show = a.show; } }
      } else return null;
      return s;
    },
    view(st) {
      const msg = st.ph === 'idle' ? `As estrelas vão brilhar uma de cada vez. Depois, toque nelas ${st.inv ? 'na ordem <b>inversa</b> (da última para a primeira)' : 'na mesma ordem'}.` : st.ph === 'show' ? (st.retry ? 'Vamos ver de novo… 👀' : 'Observe… 👀') : st.ph === 'input' ? `Sua vez! (${st.pos} de ${st.seq.length})` : `Você lembrou de ${st.best} estrela(s) seguidas! 🌟`;
      return `<div class="bq-sky">${POS.map(([x, y], k) => `<button type="button" class="bq-st" style="left:${x}%;top:${y}%" data-k="${k}" data-a="${A({ t: 'tap', k })}" ${st.ph === 'input' ? '' : 'disabled'} aria-label="Estrela ${k + 1}">${STAR}</button>`).join('')}</div>
        <p class="bq-res">${msg}</p>
        <p class="bq-row">${st.ph === 'idle' || st.ph === 'fail' ? `<button type="button" class="bq-btn" data-a="${A({ t: 'start' })}">${st.ph === 'fail' ? 'Jogar de novo' : 'Começar'}</button>` : ''}</p>
        <p class="bq-muted bq-center">Maior sequência: ${st.best}</p>`;
    },
    mount(root, st, ctx) {
      if (st.ph !== 'show' || sky.id === st.show) return;
      sky.id = st.show; const id = st.show; const seq = st.seq.slice(); let i = 0;
      const step = () => {
        if (sky.id !== id) return;
        if (i >= seq.length) { if (ctx.auth) ctx.later('ceu-input', 150, { t: 'input', show: id }); return; }
        const b = root.querySelector(`.bq-st[data-k="${seq[i]}"]`); b?.classList.add('lit'); setTimeout(() => { b?.classList.remove('lit'); i++; setTimeout(step, 260); }, 650);
      };
      setTimeout(step, 700);
    },
    patch(root, st, a) { if (a.t !== 'tap') return false; const b = root.querySelector(`.bq-st[data-k="${a.k}"]`); if (b) { b.classList.add('lit'); setTimeout(() => b.classList.remove('lit'), 240); } return false; },
    mascot: (st) => (st.ph === 'idle' ? { t: 'Olhe bem o céu: cada estrela brilha numa ordem!', mood: 'hi' } : st.ph === 'fail' ? { t: `Você chegou a ${st.best}! Sua memória está trabalhando muito.`, mood: st.best >= 4 ? 'yay' : 'care' } : st.retry && st.ph === 'show' ? { t: 'Sem problema, vou mostrar de novo!', mood: 'care' } : st.ph === 'input' && st.pos === 0 && st.seq.length > 2 ? { t: 'Acertou! Agora tem uma estrela a mais.', mood: 'yay' } : null),
    summary: (st) => (st.rounds ? `Céu Estrelado (${st.inv ? 'ordem inversa' : 'ordem direta'}): maior sequência ${st.best} em ${st.rounds} rodada(s).` : ''),
  };

  // ======================================================================
  // Bandeiras do Mundo (desenhadas em SVG)
  // ======================================================================
  const hs = (cs) => cs.map((c, i) => `<rect y="${(20 / cs.length) * i}" width="30" height="${20 / cs.length + 0.05}" fill="${c}"/>`).join('');
  const vs = (cs) => cs.map((c, i) => `<rect x="${(30 / cs.length) * i}" width="${30 / cs.length + 0.05}" height="20" fill="${c}"/>`).join('');
  const nord = (bg, c1, c2) => `<rect width="30" height="20" fill="${bg}"/><rect x="8" width="${c2 ? 5 : 4}" height="20" fill="${c1}"/><rect y="${c2 ? 7.5 : 8}" width="30" height="${c2 ? 5 : 4}" fill="${c1}"/>${c2 ? `<rect x="9.25" width="2.5" height="20" fill="${c2}"/><rect y="8.75" width="30" height="2.5" fill="${c2}"/>` : ''}`;
  const star = (x, y, r, c) => `<path d="${Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + (k * Math.PI) / 5; const rr = k % 2 ? r * 0.4 : r; return `${k ? 'L' : 'M'}${(x + rr * Math.cos(a)).toFixed(2)} ${(y + rr * Math.sin(a)).toFixed(2)}`; }).join('')}z" fill="${c}"/>`;
  const FLAGS = [
    ['Brasil', 'América do Sul', '<rect width="30" height="20" fill="#009c3b"/><path d="M15 2L28 10 15 18 2 10z" fill="#ffdf00"/><circle cx="15" cy="10" r="4.6" fill="#002776"/><path d="M10.6 9.2q4.4-1.4 8.8 1.6" stroke="#fff" stroke-width=".8" fill="none"/>', 1],
    ['Japão', 'Ásia', '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#bc002d"/>', 1],
    ['França', 'Europa', vs(['#0055a4', '#fff', '#ef4135']), 1], ['Itália', 'Europa', vs(['#009246', '#fff', '#ce2b37']), 1],
    ['Alemanha', 'Europa', hs(['#000', '#dd0000', '#ffce00']), 1], ['Argentina', 'América do Sul', `${hs(['#74acdf', '#fff', '#74acdf'])}<circle cx="15" cy="10" r="2.2" fill="#f6b40e"/>`, 1],
    ['Portugal', 'Europa', '<rect width="30" height="20" fill="#da291c"/><rect width="12" height="20" fill="#046a38"/><circle cx="12" cy="10" r="3.6" fill="#ffe900"/><circle cx="12" cy="10" r="2" fill="#da291c"/>', 1],
    ['Espanha', 'Europa', `${hs(['#aa151b', '#f1bf00', '#f1bf00', '#aa151b'])}`, 1],
    ['Estados Unidos', 'América do Norte', `${hs(Array.from({ length: 13 }, (_, i) => (i % 2 ? '#fff' : '#b22234')))}<rect width="13" height="10.8" fill="#3c3b6e"/>${Array.from({ length: 12 }, (_, k) => `<circle cx="${1.6 + (k % 4) * 3.2}" cy="${1.8 + Math.floor(k / 4) * 3.4}" r=".6" fill="#fff"/>`).join('')}`, 1],
    ['Canadá', 'América do Norte', `${vs(['#d80621', '#fff', '#fff', '#d80621'])}${star(15, 10.3, 4.4, '#d80621')}<rect x="14.5" y="12" width="1" height="4" fill="#d80621"/>`, 1],
    ['Reino Unido', 'Europa', '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="1.4"/><path d="M15 0v20M0 10h30" stroke="#fff" stroke-width="6"/><path d="M15 0v20M0 10h30" stroke="#c8102e" stroke-width="3.4"/>', 1],
    ['China', 'Ásia', `<rect width="30" height="20" fill="#de2910"/>${star(6, 6, 3.4, '#ffde00')}${[[11, 2.4], [13, 4.6], [13, 7.6], [11, 9.6]].map(([x, y]) => star(x, y, 1.1, '#ffde00')).join('')}`, 1],
    ['México', 'América do Norte', `${vs(['#006847', '#fff', '#ce1126'])}<circle cx="15" cy="10" r="2.4" fill="#8c5a2b"/>`, 1],
    ['Uruguai', 'América do Sul', `${hs(Array.from({ length: 9 }, (_, i) => (i % 2 ? '#0038a8' : '#fff')))}<rect width="11" height="11.1" fill="#fff"/><circle cx="5.5" cy="5.5" r="3" fill="#fcd116"/>`, 0],
    ['Chile', 'América do Sul', `<rect width="30" height="20" fill="#d52b1e"/><rect width="30" height="10" fill="#fff"/><rect width="10" height="10" fill="#0039a6"/>${star(5, 5, 2.8, '#fff')}`, 0],
    ['Colômbia', 'América do Sul', '<rect width="30" height="20" fill="#ce1126"/><rect width="30" height="15" fill="#003893"/><rect width="30" height="10" fill="#fcd116"/>', 0],
    ['Peru', 'América do Sul', vs(['#d91023', '#fff', '#d91023']), 0], ['Bolívia', 'América do Sul', hs(['#d52b1e', '#f9e300', '#007934']), 0],
    ['Paraguai', 'América do Sul', `${hs(['#d52b1e', '#fff', '#0038a8'])}<circle cx="15" cy="10" r="1.8" fill="none" stroke="#0038a8" stroke-width=".5"/>`, 0],
    ['Irlanda', 'Europa', vs(['#169b62', '#fff', '#ff883e']), 0], ['Bélgica', 'Europa', vs(['#000', '#fdda24', '#ef3340']), 0], ['Holanda', 'Europa', hs(['#ae1c28', '#fff', '#21468b']), 0],
    ['Rússia', 'Europa', hs(['#fff', '#0039a6', '#d52b1e']), 0], ['Áustria', 'Europa', hs(['#ed2939', '#fff', '#ed2939']), 0], ['Ucrânia', 'Europa', hs(['#0057b7', '#ffd700']), 0],
    ['Polônia', 'Europa', hs(['#fff', '#dc143c']), 0], ['Suécia', 'Europa', nord('#006aa7', '#fecc00'), 0], ['Noruega', 'Europa', nord('#ba0c2f', '#fff', '#00205b'), 0],
    ['Dinamarca', 'Europa', nord('#c8102e', '#fff'), 0], ['Finlândia', 'Europa', nord('#fff', '#002f6c'), 0],
    ['Suíça', 'Europa', '<rect width="30" height="20" fill="#da291c"/><rect x="13" y="4" width="4" height="12" fill="#fff"/><rect x="9" y="8" width="12" height="4" fill="#fff"/>', 0],
    ['Nigéria', 'África', vs(['#008751', '#fff', '#008751']), 0], ['Índia', 'Ásia', `${hs(['#ff9933', '#fff', '#138808'])}<circle cx="15" cy="10" r="2.4" fill="none" stroke="#000080" stroke-width=".6"/>`, 0],
    ['Turquia', 'Ásia e Europa', `<rect width="30" height="20" fill="#e30a17"/><circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.3" cy="10" r="4" fill="#e30a17"/>${star(17.6, 10, 2.2, '#fff')}`, 0],
    ['Jamaica', 'América Central', '<rect width="30" height="20" fill="#009b3a"/><path d="M0 0L15 10 0 20zM30 0L15 10 30 20z" fill="#000"/><path d="M0 0L30 20M30 0L0 20" stroke="#fed100" stroke-width="2.6"/>', 0],
    ['Coreia do Sul', 'Ásia', '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="4.4" fill="#cd2e3a"/><path d="M10.6 10a2.2 2.2 0 0 0 4.4 0a2.2 2.2 0 0 1 4.4 0a4.4 4.4 0 0 1-8.8 0z" fill="#0047a0"/>', 0],
  ];
  const flagSvg = (f) => `<svg class="bq-flag" viewBox="0 0 30 20" aria-label="Bandeira">${f[2]}</svg>`;
  if (K.quiz) G.bandeiras = K.quiz({ title: 'Bandeiras do Mundo', rounds: 10, manual: true, unit: 'Bandeira', unitPl: 'bandeira(s)', intro: 'Olhe a bandeira e descubra de que país ela é.', hi: 'Vamos dar a volta ao mundo pelas bandeiras? 🌍',
    gen: (o) => { const pool = FLAGS.filter((f) => o.nivel === 'todas' || f[3]); const f = pick(pool); const wrong = shuffle(pool.filter((x) => x !== f)).slice(0, 3).map((x) => x[0]); const c = K.choices(f[0], wrong);
      return { q: flagSvg(f), ...c, cols: 2, rec: f[0], why: `Fica na ${f[1]}.` }; } });
  if (G.bandeiras) G.bandeiras.options = [{ k: 'nivel', label: 'Bandeiras', type: 'select', choices: [['faceis', 'As mais conhecidas'], ['todas', `Todas (${FLAGS.length})`]], def: 'faceis' }];

  // ======================================================================
  // Memória do Esporte: o Jogo da Memória com cartas de esportes
  // ======================================================================
  const ESPORTES = ['⚽', '🏀', '🏐', '🎾', '🏓', '🏸', '🥊', '🛹', '🏊', '🚴', '⛸️', '🏄'];
  if (H.G.memoria) G.memesporte = { ...H.G.memoria,
    init(o) { const s = H.G.memoria.init(o); const n = s.cards.length / 2; const pk = shuffle(ESPORTES).slice(0, n); s.cards = shuffle([...pk, ...pk]); return s; },
    summary: (st, ctx) => (H.G.memoria.summary(st, ctx) || '').replace('Jogo da Memória', 'Memória do Esporte') };

  // ======================================================================
  // Vulcão da Raiva: medir a raiva, achar o que esquentou e esfriar
  // ======================================================================
  const VG = ['Perdi no jogo', 'Me provocaram', 'Não me ouviram', 'Tive que parar de brincar', 'Me chamaram de nome feio', 'Achei injusto', 'Estava cansado ou com fome', 'Brigaram comigo'];
  const VC = ['Rosto quente', 'Mão fechada', 'Coração disparado', 'Vontade de gritar', 'Dente apertado', 'Barriga dura', 'Choro'];
  const VE = ['Respirar fundo', 'Contar até 10', 'Beber água', 'Pedir um tempo', 'Abraçar algo macio', 'Falar o que sinto', 'Apertar uma bolinha', 'Desenhar a raiva', 'Sair de perto um pouco'];
  G.vulcao = {
    init: () => ({ lvl: 0, peak: 0, gat: [], corpo: [], acoes: [], cool: 0 }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'lvl') { s.lvl = Math.max(0, Math.min(10, Number(a.v) || 0)); s.peak = Math.max(s.peak, s.lvl); }
      else if (a.t === 'tg' && ['gat', 'corpo', 'acoes'].includes(a.k)) { const l = s[a.k]; const v = String(a.v).slice(0, 60); const i = l.indexOf(v); if (i >= 0) l.splice(i, 1); else if (l.length < 12) l.push(v); }
      else if (a.t === 'addg') { const v = String(a.g || '').trim().slice(0, 60); if (!v || s.gat.includes(v)) return null; s.gat.push(v); }
      else if (a.t === 'cool' && s.lvl > 0) { s.lvl--; s.cool++; }
      else return null;
      return s;
    },
    view(st) {
      const lava = 10 + st.lvl * 7; const hot = st.lvl >= 8;
      const chips = (k, list, sel) => `<p class="bq-vc">${[...list, ...sel.filter((x) => !list.includes(x))].map((x) => `<button type="button" class="${sel.includes(x) ? 'on' : ''}" data-a="${A({ t: 'tg', k, v: x })}">${esc(x)}</button>`).join('')}</p>`;
      return `<div class="bq-vul${hot ? ' hot' : ''}" style="--lv:${st.lvl}"><svg viewBox="0 0 200 150" aria-hidden="true"><defs><clipPath id="vulc"><path d="M30 145L80 45h40l50 100z"/></clipPath></defs>
          <path d="M30 145L80 45h40l50 100z" fill="#8d6e63"/><rect x="0" y="${145 - lava}" width="200" height="${lava}" fill="#ff7043" clip-path="url(#vulc)" class="lava"/>
          <path d="M80 45h40l-6 10H86z" fill="#5d4037"/>${hot ? '<g class="erupt"><circle cx="92" cy="30" r="7" fill="#ff5722"/><circle cx="108" cy="22" r="9" fill="#ff9800"/><circle cx="100" cy="10" r="6" fill="#ffc107"/></g>' : st.lvl >= 5 ? '<g class="smoke"><circle cx="96" cy="32" r="6" fill="#bdbdbd"/><circle cx="106" cy="24" r="5" fill="#e0e0e0"/></g>' : ''}</svg></div>
        <p class="bq-center"><b>Quanto o vulcão está quente agora?</b></p>
        <div class="bq-vlv">${Array.from({ length: 11 }, (_, v) => `<button type="button" class="${st.lvl === v ? 'on' : ''}" style="--h:${120 - v * 12}" data-a="${A({ t: 'lvl', v })}">${v}</button>`).join('')}</div>
        <h4 class="bq-vh">🔥 O que esquentou o vulcão?</h4>${chips('gat', VG, st.gat)}
        <form class="bq-add" data-af="${A({ t: 'addg' })}"><input name="g" maxlength="60" placeholder="Outra coisa que esquentou…" autocomplete="off" data-keep><button class="bq-btn">Pôr</button></form>
        <h4 class="bq-vh">🫀 Onde a raiva aparece no corpo?</h4>${chips('corpo', VC, st.corpo)}
        <h4 class="bq-vh">🧊 O que ajuda a esfriar?</h4>${chips('acoes', VE, st.acoes)}
        <p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'cool' })}" ${st.lvl ? '' : 'disabled'}>🌬️ Respirei fundo: esfriar um pouco</button></p>`;
    },
    mascot: (st) => (st.lvl >= 8 ? { t: 'Uau, o vulcão está fervendo! Tudo bem sentir raiva. Vamos esfriar juntos?', mood: 'care' } : st.cool && st.lvl <= 3 ? { t: 'Olha só: você conseguiu esfriar o vulcão! 🧊', mood: 'yay' } : !st.peak ? { t: 'Lembre de uma vez em que você ficou bravo. Quanto o vulcão esquentou?', mood: 'hi' } : null),
    summary: (st) => (st.peak || st.gat.length ? `Vulcão da Raiva: nível mais alto ${st.peak}/10, terminou em ${st.lvl}/10${st.cool ? ` depois de ${st.cool} respiração(ões)` : ''}.${st.gat.length ? `\nO que esquentou: ${st.gat.join(', ')}.` : ''}${st.corpo.length ? `\nNo corpo: ${st.corpo.join(', ')}.` : ''}${st.acoes.length ? `\nO que ajuda: ${st.acoes.join(', ')}.` : ''}` : ''),
  };

  // ======================================================================
  // Mapa da Família: quem está perto e quem está longe do coração
  // ======================================================================
  const RELS = ['Mãe', 'Pai', 'Irmão', 'Irmã', 'Avó', 'Avô', 'Tio ou tia', 'Primo ou prima', 'Madrasta', 'Padrasto', 'Amigo ou amiga', 'Professor(a)', 'Bichinho', 'Outra pessoa'];
  const SENT = [['💛', 'Carinho'], ['🙂', 'Bem'], ['😐', 'Mais ou menos'], ['😟', 'Preocupação'], ['😠', 'Briga']];
  const RING = ['', 'Bem pertinho', 'Perto', 'Mais longe'];
  G.familia = {
    init: () => ({ ps: [] }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'add') { const n = String(a.n || '').trim().slice(0, 24); if (!n || s.ps.length >= 16) return null; s.ps.push({ n, rel: RELS.includes(a.rel) ? a.rel : 'Outra pessoa', d: [1, 2, 3].includes(Number(a.d)) ? Number(a.d) : 2, f: SENT.some(([e]) => e === a.f) ? a.f : '🙂' }); }
      else if (a.t === 'del' && s.ps[a.i]) s.ps.splice(a.i, 1);
      else if (a.t === 'd' && s.ps[a.i]) s.ps[a.i].d = Math.max(1, Math.min(3, s.ps[a.i].d + Number(a.v)));
      else return null;
      return s;
    },
    view(st) {
      const R = [0, 52, 92, 130];
      const dots = [1, 2, 3].flatMap((d) => { const list = st.ps.map((p, i) => [p, i]).filter(([p]) => p.d === d); return list.map(([p, i], k) => { const ang = -Math.PI / 2 + (k / list.length) * Math.PI * 2 + d * 0.5; const x = 150 + R[d] * Math.cos(ang); const y = 150 + R[d] * Math.sin(ang);
        return `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="17" fill="#fff" stroke="#e5d5c0"/><text x="${x.toFixed(1)}" y="${(y + 6).toFixed(1)}" text-anchor="middle" font-size="17">${p.f}</text><text x="${x.toFixed(1)}" y="${(y + 30).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#374151">${esc(p.n)}</text></g>`; }); }).join('');
      return `<div class="bq-fam"><svg viewBox="0 0 300 300" role="img" aria-label="Mapa da família">${[3, 2, 1].map((d) => `<circle cx="150" cy="150" r="${R[d] + 20}" fill="${['', '#fde7d9', '#fef3e6', '#fffaf2'][d]}" stroke="#efe2cf"/>`).join('')}
          <circle cx="150" cy="150" r="24" fill="var(--bq-a)"/><text x="150" y="156" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">EU</text>${dots}</svg></div>
        <form class="bq-add bq-fam-f" data-af="${A({ t: 'add' })}"><input name="n" maxlength="24" placeholder="Nome" autocomplete="off" data-keep>
          <select name="rel">${RELS.map((r) => `<option>${r}</option>`).join('')}</select>
          <select name="d">${[1, 2, 3].map((d) => `<option value="${d}" ${d === 2 ? 'selected' : ''}>${RING[d]}</option>`).join('')}</select>
          <select name="f">${SENT.map(([e, l]) => `<option value="${e}">${e} ${l}</option>`).join('')}</select><button class="bq-btn">Pôr no mapa</button></form>
        ${st.ps.length ? `<ul class="bq-fam-l">${st.ps.map((p, i) => `<li><span>${p.f} <b>${esc(p.n)}</b> <small>${esc(p.rel)} · ${RING[p.d]}</small></span><span><button type="button" data-a="${A({ t: 'd', i, v: -1 })}" ${p.d === 1 ? 'disabled' : ''} title="Mais perto">➖</button><button type="button" data-a="${A({ t: 'd', i, v: 1 })}" ${p.d === 3 ? 'disabled' : ''} title="Mais longe">➕</button><button type="button" data-a="${A({ t: 'del', i })}" title="Tirar">✕</button></span></li>`).join('')}</ul>` : ''}`;
    },
    mascot: (st) => (!st.ps.length ? { t: 'Quem faz parte da sua vida? Coloque cada pessoa perto ou longe de você.', mood: 'hi' } : st.ps.length >= 3 ? { t: 'Que mapa bonito! Quer contar sobre alguém daqui?', mood: 'think' } : null),
    summary: (st) => (st.ps.length ? `Mapa da Família: ${st.ps.length} pessoa(s).\n${[1, 2, 3].map((d) => { const l = st.ps.filter((p) => p.d === d); return l.length ? `${RING[d]}: ${l.map((p) => `${p.n} (${p.rel.toLowerCase()}, ${SENT.find(([e]) => e === p.f)?.[1].toLowerCase() || ''})`).join(', ')}` : ''; }).filter(Boolean).join('\n')}` : ''),
  };

  // ======================================================================
  // Quebra-cabeça Tranquilo: troque as peças de lugar, sem relógio
  // ======================================================================
  const SCENES = {
    praia: ['Pôr do sol na praia', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="a" x2="0" y2="1"><stop offset="0" stop-color="#ffb199"/><stop offset=".55" stop-color="#ffd8a8"/></linearGradient></defs><rect width="300" height="300" fill="url(#a)"/><circle cx="150" cy="160" r="48" fill="#ff8a5b"/><rect y="165" width="300" height="80" fill="#5fa8d3"/><path d="M0 180q40-8 80 0t80 0 80 0 60 0" stroke="#9fd3f0" stroke-width="3" fill="none"/><path d="M0 205q40-8 80 0t80 0 80 0 60 0" stroke="#9fd3f0" stroke-width="3" fill="none"/><path d="M0 245q150-35 300 0v55H0z" fill="#f4d9a0"/><path d="M240 250q-4-60 18-95" stroke="#7a5230" stroke-width="7" fill="none"/><path d="M258 155q-30-10-48 6m48-6q-8-28-36-30m36 30q18-24 42-18m-42 18q30 2 40 26" stroke="#3f8f4f" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M60 70q10-8 20 0q10-8 20 0M120 50q8-6 16 0q8-6 16 0" stroke="#7a5c6b" stroke-width="3" fill="none"/></svg>'],
    montanha: ['Montanhas e lago', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="#bfe3f5"/><circle cx="235" cy="60" r="26" fill="#fff3b0"/><path d="M0 190L70 80l50 70 40-60 70 100 70-70v70z" fill="#7b9acc"/><path d="M70 80l18 28-18-6-14 8zM160 90l20 30-20-8-16 10z" fill="#fff"/><path d="M0 200L60 140l60 50 60-40 60 40 60-30v40z" fill="#5c9e6b"/><rect y="210" width="300" height="50" fill="#6fbfe0"/><path d="M30 228h60M150 240h80M110 222h30" stroke="#cdeefa" stroke-width="3"/><path d="M0 255q150-20 300 0v45H0z" fill="#79b86d"/><g fill="#2f6b3d"><path d="M40 262l12-34 12 34z"/><path d="M255 266l12-36 12 36z"/></g><g fill="#ff8fab"><circle cx="120" cy="275" r="5"/><circle cx="140" cy="282" r="5"/><circle cx="190" cy="276" r="5"/></g></svg>'],
    jardim: ['Jardim com borboletas', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="#e3f4ff"/><circle cx="60" cy="55" r="28" fill="#ffd84d"/><path d="M180 70q15-20 35 0 20-10 30 8-5 15-30 10-25 8-35-18z" fill="#fff"/><rect y="190" width="300" height="110" fill="#8fd18a"/><g stroke="#3d8b3d" stroke-width="4"><path d="M50 300v-90M110 300v-70M170 300v-95M230 300v-75M280 300v-60"/></g><g><circle cx="50" cy="205" r="16" fill="#ff7aa2"/><circle cx="110" cy="225" r="14" fill="#ffb347"/><circle cx="170" cy="200" r="18" fill="#b38bfa"/><circle cx="230" cy="220" r="15" fill="#ff6f61"/><circle cx="280" cy="235" r="12" fill="#ffd84d"/></g><g fill="#fff59d"><circle cx="50" cy="205" r="5"/><circle cx="110" cy="225" r="5"/><circle cx="170" cy="200" r="6"/><circle cx="230" cy="220" r="5"/></g><g><path d="M120 120q-20-22-28 0 8 18 28 0q20-22 28 0-8 18-28 0z" fill="#ff9ecd"/><path d="M220 140q-14-16-20 0 6 13 20 0q14-16 20 0-6 13-20 0z" fill="#8ecbff"/></g></svg>'],
  };
  const sceneUrl = (k) => `url('data:image/svg+xml,${encodeURIComponent(SCENES[k][1])}')`;
  G.quebra = {
    options: [{ k: 'cena', label: 'Imagem', type: 'select', choices: Object.entries(SCENES).map(([k, v]) => [k, v[0]]), def: 'praia' }, { k: 'n', label: 'Peças', type: 'select', choices: [['3', '9 peças'], ['4', '16 peças']], def: '3' }],
    init(o = {}) { const n = o.n === '4' ? 4 : 3; const cena = SCENES[o.cena] ? o.cena : 'praia'; let p; do { p = shuffle(Array.from({ length: n * n }, (_, i) => i)); } while (p.every((v, i) => v === i)); return { cena, n, p, sel: null, moves: 0, done: false }; },
    reduce(st, a) {
      if (a.t !== 'tap' || st.done) return null;
      const i = Number(a.i); if (!(i >= 0 && i < st.p.length)) return null;
      const s = clone(st);
      if (s.sel == null) { s.sel = i; return s; }
      if (s.sel !== i) { [s.p[s.sel], s.p[i]] = [s.p[i], s.p[s.sel]]; s.moves++; }
      s.sel = null; s.done = s.p.every((v, k) => v === k);
      return s;
    },
    view(st) {
      const n = st.n; const pos = (v) => `${((v % n) / (n - 1)) * 100}% ${(Math.floor(v / n) / (n - 1)) * 100}%`;
      return `<div class="bq-jig${st.done ? ' done' : ''}" style="--n:${n};--img:${sceneUrl(st.cena)}">${st.p.map((v, i) => `<button type="button" class="${st.sel === i ? 'sel' : ''}${v === i ? ' ok' : ''}" style="background-position:${pos(v)}" data-a="${A({ t: 'tap', i })}" aria-label="Peça ${i + 1}"></button>`).join('')}</div>
        <p class="bq-muted bq-center">${st.done ? `Pronto em ${st.moves} troca(s)! Respire e aprecie a imagem. 🌿` : 'Toque numa peça e depois em outra para trocar as duas de lugar. Sem pressa.'}</p>
        <p class="bq-center"><img class="bq-jig-ref" src="data:image/svg+xml,${encodeURIComponent(SCENES[st.cena][1])}" alt="Imagem completa (modelo)"></p>`;
    },
    mascot: (st) => (st.done ? { t: 'Que lugar tranquilo! Como você se sente olhando para ele?', mood: 'yay' } : !st.moves ? { t: 'Aqui não tem relógio. Vá no seu ritmo, respirando devagar.', mood: 'care' } : null),
    summary: (st) => (st.moves ? `Quebra-cabeça Tranquilo (${SCENES[st.cena][0].toLowerCase()}, ${st.n * st.n} peças): ${st.done ? `completo em ${st.moves} troca(s)` : `em andamento (${st.moves} troca(s))`}.` : ''),
  };

  // ======================================================================
  // Imaginei × Aconteceu: comparar a previsão ansiosa com o que de fato aconteceu
  // ======================================================================
  const NOTA = (name, def) => `<select name="${name}">${Array.from({ length: 11 }, (_, v) => `<option value="${v}" ${v === def ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  const bar = (v) => `<span class="bq-ia-bar" style="--v:${v}"><i></i></span><b>${v}/10</b>`;
  G.imaginei = {
    init: () => ({ list: [] }),
    reduce(st, a) {
      const s = clone(st); const t = (x, n) => String(x || '').trim().slice(0, n);
      if (a.t === 'add') { const sit = t(a.sit, 80); const im = t(a.im, 160); if (!sit || !im || s.list.length >= 10) return null; s.list.push({ sit, im, wi: Math.max(0, Math.min(10, Number(a.n) || 0)), re: '', wr: null }); }
      else if (a.t === 'real' && s.list[a.i] && s.list[a.i].wr == null) { const re = t(a[`re${a.i}`], 160); if (!re) return null; Object.assign(s.list[a.i], { re, wr: Math.max(0, Math.min(10, Number(a.n) || 0)) }); }
      else if (a.t === 'del' && s.list[a.i]) s.list.splice(a.i, 1);
      else return null;
      return s;
    },
    view(st, ctx) {
      const card = (x, i) => `<article class="bq-ia"><header><b>📍 ${esc(x.sit)}</b>${ctx.role !== 'pac' ? `<button type="button" class="bq-x" data-a="${A({ t: 'del', i })}" aria-label="Tirar">×</button>` : ''}</header>
        <div class="bq-ia-cols"><section><h4>💭 O que eu imaginei</h4><p>${esc(x.im)}</p><p class="bq-ia-n">Preocupação ${bar(x.wi)}</p></section>
        <section>${x.wr == null ? `<h4>✅ O que aconteceu de verdade</h4><form class="bq-add bq-ia-f" data-af="${A({ t: 'real', i })}"><input name="re${i}" maxlength="160" placeholder="Depois que passou, o que aconteceu?" autocomplete="off" data-keep><label>Quão ruim foi (0 a 10) ${NOTA('n', 3)}</label><button class="bq-btn">Guardar</button></form>`
          : `<h4>✅ O que aconteceu</h4><p>${esc(x.re)}</p><p class="bq-ia-n">Quão ruim foi ${bar(x.wr)}</p>`}</section></div>
        ${x.wr != null ? `<p class="bq-ia-cmp ${x.wr < x.wi ? 'menos' : x.wr > x.wi ? 'mais' : ''}">${x.wr < x.wi ? `Foi ${x.wi - x.wr} ponto(s) menos difícil do que eu imaginei! 💪` : x.wr > x.wi ? 'Foi mais difícil do que eu imaginei. E mesmo assim eu passei por isso. 💛' : 'Foi do jeito que eu imaginei. E eu dei conta.'}</p>` : ''}</article>`;
      return `<p class="bq-qz-intro">Antes de algo que dá medo ou preocupação, escreva o que você <b>imagina</b> que vai acontecer. Depois que passar, conte o que <b>aconteceu de verdade</b> e compare.</p>
        <form class="bq-add bq-ia-new" data-af="${A({ t: 'add' })}"><input name="sit" maxlength="80" placeholder="Situação (ex.: apresentar trabalho)" autocomplete="off" data-keep>
          <input name="im" maxlength="160" placeholder="O que eu imagino que vai acontecer…" autocomplete="off" data-keep><label>Preocupação (0 a 10) ${NOTA('n', 7)}</label><button class="bq-btn">Guardar previsão</button></form>
        ${st.list.map(card).reverse().join('')}`;
    },
    mascot: (st) => { const done = st.list.filter((x) => x.wr != null); if (!st.list.length) return { t: 'A preocupação adora exagerar. Vamos conferir se ela acerta?', mood: 'hi' }; if (!done.length) return { t: 'Previsão guardada! Depois a gente volta para ver o que aconteceu.', mood: 'think' }; const l = done[done.length - 1]; return l.wr < l.wi ? { t: 'Viu? A preocupação tinha aumentado as coisas!', mood: 'yay' } : { t: 'Foi difícil, e você passou por isso. Isso é coragem!', mood: 'care' }; },
    summary: (st) => (st.list.length ? `Imaginei × Aconteceu: ${st.list.length} situação(ões).\n${st.list.map((x) => `• ${x.sit}: imaginou “${x.im}” (${x.wi}/10)${x.wr != null ? `; aconteceu “${x.re}” (${x.wr}/10)` : '; ainda não aconteceu'}`).join('\n')}` : ''),
  };

  // conferência das cruzadinhas (letras que se cruzam precisam bater)
  for (const P of CRUZ) { const m = {}; for (const w of P.w) for (const [r, c, l] of cellsOf(w)) { const k = `${r}_${c}`; if (m[k] && m[k] !== l) console.warn('Cruzadinha inconsistente:', P.t, k); m[k] = l; } }
  return G;
});
