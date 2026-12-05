// Brinquedoteca — jogos do catálogo ampliado. Carregado antes de brinquedoteca.js, que chama esta função com as
// ferramentas do motor (esc, sorteio, rostinhos…) e junta os jogos daqui aos dele. Cada jogo segue o mesmo contrato:
// init, prepare (sorteio só do lado da terapeuta), reduce, view, mount, mascot e summary.
(window.MZPlayExtra = window.MZPlayExtra || []).push((H) => {
  const { esc, rnd, shuffle, other, clone, A, face, animal } = H;
  const pick = (a) => a[rnd(a.length)];
  const G = {};
  const planned = new Set(); // temporizadores já marcados (para não reiniciar a cada redesenho)
  const plan = (ctx, key, ms, a) => { if (planned.has(key)) return; planned.add(key); if (planned.size > 400) planned.clear(); ctx.later(key.split(':')[0], ms, a); };
  const PRAISE = ['Isso! 🎉', 'Muito bem! ⭐', 'Acertou! 💪', 'Mandou bem! ✨', 'Show! 🙌'];
  const OOPS = ['Quase! Vamos para a próxima.', 'Tudo bem errar: é assim que a gente aprende. 💛', 'Ops! Na próxima você pega.'];

  // ======================================================================
  // Família 1 — perguntas com alternativas (com tempo, com “piscar” e sem resposta certa no vai/não vai)
  // ======================================================================
  function quiz(c) {
    return {
      options: c.options,
      init: (o = {}) => ({ o, i: 0, n: Number(o.n) || c.rounds || 10, cur: null, pick: null, ok: 0, miss: [], done: false, hid: false, id: 0 }),
      prepare: (st, a) => (a.t === 'start' || a.t === 'next' ? { ...a, q: c.gen(st.o || {}, st), id: Date.now() * 10 + rnd(10) } : a),
      reduce(st, a) {
        const s = clone(st);
        if (a.t === 'start') Object.assign(s, { i: 1, ok: 0, miss: [], done: false, cur: a.q, pick: null, hid: false, id: a.id });
        else if (a.t === 'next' && s.cur && s.pick != null) { if (s.i >= s.n) { s.done = true; s.cur = null; } else Object.assign(s, { i: s.i + 1, cur: a.q, pick: null, hid: false, id: a.id }); }
        else if ((a.t === 'pick' || (a.t === 'timeout' && a.id === s.id)) && s.cur && s.pick == null) {
          s.pick = a.t === 'pick' ? String(a.k) : '__none';
          if (s.pick === String(s.cur.ans)) s.ok++; else s.miss.push(s.cur.rec || '');
        } else if (a.t === 'hide' && a.id === s.id && s.cur) s.hid = true;
        else return null;
        return s;
      },
      view(st) {
        if (!st.cur) {
          const end = st.done ? `<div class="bq-qz-end"><b>${st.ok}</b><span>de ${st.n}</span></div><p class="bq-res">${st.ok === st.n ? 'Gabaritou! 🏆' : st.ok >= st.n * 0.6 ? 'Muito bem! 🌟' : 'Bom treino! Vamos de novo? 💪'}</p>` : `<p class="bq-qz-intro">${c.intro}</p>`;
          return `${end}<p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'start' })}">${st.done ? 'Jogar de novo' : 'Começar'}</button></p>`;
        }
        const q = st.cur; const done = st.pick != null;
        const right = done && st.pick === String(q.ans);
        const opts = q.opts.map((o) => { const k = String(o.k); const cls = done ? (k === String(q.ans) ? ' ok' : k === st.pick ? ' no' : ' off') : '';
          return `<button type="button" class="bq-qz-o${cls}" data-a="${A({ t: 'pick', k })}" ${done ? 'disabled' : ''}>${o.h}</button>`; }).join('');
        const fb = !done ? '' : right ? `<p class="bq-qz-fb ok">${pick(PRAISE)}${q.why ? ` <span>${q.why}</span>` : ''}</p>`
          : `<p class="bq-qz-fb no">${q.ans === '__none' ? 'Era para não tocar desta vez.' : st.pick === '__none' ? 'O tempo acabou!' : 'Não era essa.'} ${q.ans !== '__none' ? `<span>Resposta: ${q.opts.find((o) => String(o.k) === String(q.ans))?.l || ''}</span>` : ''}${q.why ? ` <span>${q.why}</span>` : ''}</p>`;
        return `<p class="bq-qz-top"><span>${c.unit || 'Pergunta'} ${st.i} de ${st.n}</span><span>✓ ${st.ok}</span></p>
          ${q.timed && !done ? `<div class="bq-qz-bar" style="--d:${q.timed + (q.flash || 0)}ms"></div>` : ''}
          <div class="bq-qz-q${q.big ? ' big' : ''}">${st.hid ? (q.after || '<span class="bq-qz-hid">👀 E agora?</span>') : q.q}</div>
          <div class="bq-qz-os c${q.cols || (q.opts.length > 4 ? 4 : q.opts.length)}">${opts}</div>${fb}
          ${done && c.manual ? `<p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'next' })}">${st.i >= st.n ? 'Ver resultado' : 'Próxima →'}</button></p>` : ''}`;
      },
      mount(root, st, ctx) {
        if (!ctx.auth || !st.cur) return;
        if (st.pick != null) { if (!c.manual) plan(ctx, `qnext:${st.id}`, c.wait || 1500, { t: 'next' }); return; }
        if (st.cur.flash && !st.hid) plan(ctx, `qhide:${st.id}`, st.cur.flash, { t: 'hide', id: st.id });
        if (st.cur.timed) plan(ctx, `qto:${st.id}`, st.cur.timed + (st.cur.flash || 0), { t: 'timeout', id: st.id });
      },
      mascot(st) {
        if (st.done) return { t: st.ok >= st.n * 0.6 ? `Você fez ${st.ok} de ${st.n}! Que orgulho! 🎉` : `Você fez ${st.ok} de ${st.n}. Cada rodada deixa o cérebro mais forte!`, mood: st.ok >= st.n * 0.6 ? 'yay' : 'care' };
        if (!st.cur) return { t: c.hi || 'Vamos jogar? Quando quiser, aperte Começar.', mood: 'hi' };
        if (st.pick == null) return null;
        return st.pick === String(st.cur.ans) ? { t: pick(PRAISE), mood: 'yay' } : { t: pick(OOPS), mood: 'oops' };
      },
      summary: (st) => (st.i ? `${c.title}: ${st.ok} acerto(s) em ${st.done ? st.n : st.i - (st.pick == null ? 1 : 0)} ${c.unitPl || 'pergunta(s)'}${st.done ? '' : ' (não terminou)'}.${st.miss.filter(Boolean).length ? `\nErros: ${st.miss.filter(Boolean).slice(0, 12).join('; ')}.` : ''}` : ''),
    };
  }
  // alternativas a partir de textos (embaralhadas), com a certa marcada
  const choices = (right, wrong, fmt = esc) => { const all = shuffle([right, ...wrong.filter((w) => w !== right)].slice(0, 1 + wrong.length)); return { opts: all.map((x, i) => ({ k: i, h: fmt(x), l: esc(x) })), ans: all.indexOf(right) }; };
  const nums = (right, spread = 3, n = 4, min = 0) => { const s = new Set([right]); let g = 0; while (s.size < n && g++ < 50) { const v = right + rnd(spread * 2 + 1) - spread; if (v >= min) s.add(v); } return [...s].filter((v) => v !== right); };

  // ---------- Emoções ----------
  const EMOS = ['feliz', 'triste', 'bravo', 'medo', 'calmo', 'ansioso', 'envergonhado', 'surpreso', 'cansado', 'nojo'];
  const EL = { feliz: 'Feliz', triste: 'Triste', bravo: 'Bravo', medo: 'Com medo', calmo: 'Calmo', ansioso: 'Ansioso', envergonhado: 'Envergonhado', surpreso: 'Surpreso', cansado: 'Cansado', nojo: 'Com nojo' };
  const faceOpts = (right, n = 4) => { const all = shuffle([right, ...shuffle(EMOS.filter((e) => e !== right)).slice(0, n - 1)]); return { opts: all.map((e) => ({ k: e, h: `${face(e, 56)}<small>${EL[e]}</small>`, l: EL[e] })), ans: right, cols: n }; };

  G.carinhas = quiz({ title: 'Que Carinha é Essa?', rounds: 8, manual: true, intro: 'Olhe a carinha e descubra qual emoção ela está mostrando.', hi: 'Vamos descobrir o que cada carinha está sentindo?',
    gen: () => { const e = pick(EMOS); const wrong = shuffle(EMOS.filter((x) => x !== e)).slice(0, 3); const c2 = choices(EL[e], wrong.map((w) => EL[w]));
      return { q: `<div class="bq-qz-face">${face(e, 150)}</div>`, ...c2, rec: EL[e], why: 'O que deixa alguém assim?' }; } });

  const SIT_EMO = [['Ganhou um presente surpresa de aniversário.', 'feliz'], ['O cachorrinho dele se perdeu.', 'triste'], ['Um colega rasgou o desenho dela de propósito.', 'bravo'], ['Ouviu um barulho estranho no escuro.', 'medo'],
    ['Está deitado na rede ouvindo música.', 'calmo'], ['Amanhã tem prova e ainda não estudou tudo.', 'ansioso'], ['Tropeçou e caiu na frente da turma.', 'envergonhado'], ['Abriu a porta e todos gritaram “surpresa!”.', 'surpreso'],
    ['Brincou o dia inteiro e já é noite.', 'cansado'], ['Achou um cabelo na comida.', 'nojo'], ['Ficou de fora da brincadeira no recreio.', 'triste'], ['Conseguiu andar de bicicleta sem rodinha.', 'feliz'],
    ['Furaram a fila na frente dele.', 'bravo'], ['Vai dormir pela primeira vez na casa da avó.', 'ansioso'], ['A professora leu a redação dela em voz alta.', 'envergonhado'], ['Viu um trovão bem forte.', 'medo'],
    ['Respirou fundo depois de uma briga e se acalmou.', 'calmo'], ['Descobriu que a tia vai ter gêmeos.', 'surpreso'], ['Pisou em algo grudento e fedido.', 'nojo'], ['O melhor amigo mudou de cidade.', 'triste']];
  G.emocena = quiz({ title: 'Que Emoção é Essa?', rounds: 8, manual: true, intro: 'Leia a situação e escolha como a pessoa provavelmente se sente. Depois conte: já aconteceu com você?', hi: 'Como será que a pessoa se sentiu? Vamos pensar juntos!',
    gen: () => { const [t, e] = pick(SIT_EMO); return { q: `<p class="bq-qz-txt">${esc(t)}</p>`, ...faceOpts(e), rec: `${t} → ${EL[e]}`, why: 'Já aconteceu algo parecido com você?' }; } });

  const SIT_JOGO = [['O time fez gol no último minuto.', 'feliz'], ['Perdeu o pênalti decisivo.', 'triste'], ['O juiz marcou uma falta que não existiu.', 'bravo'], ['Vai jogar a final num estádio lotado.', 'ansioso'],
    ['Escorregou e caiu sozinho no meio do campo.', 'envergonhado'], ['O goleiro defendeu com a ponta dos dedos.', 'surpreso'], ['Correu os dois tempos inteiros.', 'cansado'], ['O time adversário é muito maior e mais forte.', 'medo'],
    ['Ficou no banco o jogo todo.', 'triste'], ['Fez o primeiro gol da vida.', 'feliz'], ['Respirou fundo antes de bater a falta.', 'calmo'], ['Um colega chutou a bola na cara dele sem querer.', 'bravo']];
  G.emojogo = quiz({ title: 'Emoções no Jogo', rounds: 8, manual: true, intro: 'Situações do esporte: como o jogador se sente? E o que ele pode fazer com essa emoção?', hi: 'No esporte a gente sente de tudo. Bora ver?',
    gen: () => { const [t, e] = pick(SIT_JOGO); return { q: `<p class="bq-qz-txt">⚽ ${esc(t)}</p>`, ...faceOpts(e), rec: `${t} → ${EL[e]}`, why: 'O que ajuda o jogador nessa hora?' }; } });

  // ---------- Atenção e funções executivas ----------
  const dots = (n) => { const pos = shuffle(Array.from({ length: 25 }, (_, i) => i)).slice(0, n); return `<svg class="bq-qz-dots" viewBox="0 0 100 100">${pos.map((p) => `<circle cx="${12 + (p % 5) * 19 + rnd(5)}" cy="${12 + Math.floor(p / 5) * 19 + rnd(5)}" r="6.5" fill="${pick(['#F2675A', '#6CA8F0', '#5CCB8F', '#FFC93C', '#A88BEB'])}"/>`).join('')}</svg>`; };
  G.pontinhos = quiz({ title: 'Quantos Pontinhos?', rounds: 10, unit: 'Rodada', unitPl: 'rodada(s)', intro: 'Os pontinhos aparecem bem rápido. Diga quantos eram!',
    options: [{ k: 'max', label: 'Até quantos pontinhos', type: 'select', choices: [['5', 'Até 5'], ['8', 'Até 8'], ['12', 'Até 12']], def: '8' }],
    gen: (o) => { const max = Number(o.max) || 8; const n = 1 + rnd(max); const w = nums(n, 2, 4, 1); const all = shuffle([n, ...w]);
      return { q: dots(n), flash: max <= 5 ? 900 : 1300, after: '<span class="bq-qz-hid">Quantos eram? 🤔</span>', opts: all.map((v) => ({ k: v, h: `<b class="bq-qz-n">${v}</b>`, l: String(v) })), ans: n, rec: `${n} pontos` }; } });

  const SHAPES = { estrela: 'M50 8l12 27 29 3-22 19 7 29-26-15-26 15 7-29-22-19 29-3z', circulo: 'M50 10a40 40 0 1 0 .1 0z', quadrado: 'M14 14h72v72H14z', triangulo: 'M50 10l42 76H8z', coracao: 'M50 86C20 64 8 46 8 32a20 20 0 0 1 42-8 20 20 0 0 1 42 8c0 14-12 32-42 54z' };
  const COLS = { amarelo: '#FFC93C', azul: '#4F8FEA', vermelho: '#F2675A', verde: '#4CC38A', roxo: '#A88BEB' };
  const shp = (s, c, size = 44) => `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><path d="${SHAPES[s]}" fill="${COLS[c]}" stroke="rgba(0,0,0,.15)" stroke-width="3"/></svg>`;
  const SHL = { estrela: 'estrela', circulo: 'círculo', quadrado: 'quadrado', triangulo: 'triângulo', coracao: 'coração' };
  const CLM = { amarelo: 'amarelo', azul: 'azul', vermelho: 'vermelho', verde: 'verde', roxo: 'roxo' };
  const CL = { amarelo: 'amarela', azul: 'azul', vermelho: 'vermelha', verde: 'verde', roxo: 'roxa' };
  G.achaestrela = quiz({ title: 'Ache o Alvo', rounds: 8, unit: 'Rodada', unitPl: 'rodada(s)', intro: 'Procure a figura pedida no meio das outras e toque nela o mais rápido que puder.',
    options: [{ k: 'n', label: 'Figuras na tela', type: 'select', choices: [['9', '9 (mais fácil)'], ['16', '16'], ['25', '25 (mais difícil)']], def: '16' }],
    gen: (o) => { const total = Number(o.n) || 16; const ts = pick(Object.keys(SHAPES)); const tc = pick(Object.keys(COLS));
      const items = [[ts, tc]]; while (items.length < total) { const d = rnd(2) ? [ts, pick(Object.keys(COLS).filter((c) => c !== tc))] : [pick(Object.keys(SHAPES).filter((s) => s !== ts)), rnd(2) ? tc : pick(Object.keys(COLS))]; items.push(d); }
      const order = shuffle(items.map((_, i) => i));
      return { q: `<p class="bq-qz-txt">Ache: <b>${SHL[ts]} ${ts === 'estrela' ? CL[tc] : CLM[tc]}</b> ${shp(ts, tc, 34)}</p>`,
        opts: order.map((i) => ({ k: i, h: shp(items[i][0], items[i][1], 40), l: 'a figura' })), ans: 0, cols: Math.sqrt(total), rec: `${SHL[ts]}` }; } });

  G.muda = quiz({ title: 'Muda a Regra', rounds: 12, unit: 'Carta', unitPl: 'carta(s)', wait: 1100, intro: 'Junte a carta pela regra da vez: às vezes pela COR, às vezes pela FORMA. Fique de olho, porque a regra muda!',
    gen: (o, st) => { const rule = Math.floor((st.i || 0) / 3) % 2 ? 'forma' : 'cor'; const ks = shuffle(Object.keys(SHAPES)).slice(0, 3); const cs = shuffle(Object.keys(COLS)).slice(0, 3);
      const card = [ks[0], cs[1]]; const opts = [[ks[0], cs[2]], [ks[1], cs[1]], [ks[2], cs[0]]];
      const ans = rule === 'cor' ? 1 : 0; const ord = shuffle([0, 1, 2]);
      return { q: `<p class="bq-qz-rule r-${rule}">Regra: <b>${rule === 'cor' ? '🎨 mesma COR' : '🔷 mesma FORMA'}</b></p><div class="bq-qz-card">${shp(card[0], card[1], 90)}</div>`,
        opts: ord.map((i) => ({ k: i, h: shp(opts[i][0], opts[i][1], 60), l: rule === 'cor' ? 'a da mesma cor' : 'a da mesma forma' })), ans, cols: 3, rec: `regra ${rule}` }; } });

  const arrow = (dir, c = '#4F8FEA') => `<svg viewBox="0 0 100 100" width="96" height="96" style="transform:rotate(${dir === 'dir' ? 0 : 180}deg)"><path d="M14 40h44V20l30 30-30 30V60H14z" fill="${c}"/></svg>`;
  G.setas = quiz({ title: 'Setas Espertas', rounds: 12, unit: 'Seta', unitPl: 'seta(s)', wait: 900, intro: 'Seta AZUL: toque no lado para onde ela aponta. Seta LARANJA: toque no lado CONTRÁRIO!',
    gen: () => { const dir = rnd(2) ? 'dir' : 'esq'; const inv = rnd(3) === 0; const ans = inv ? (dir === 'dir' ? 'esq' : 'dir') : dir;
      return { q: arrow(dir, inv ? '#FF9F43' : '#4F8FEA'), timed: 3000, big: true, opts: [{ k: 'esq', h: '⬅️ Esquerda', l: 'esquerda' }, { k: 'dir', h: 'Direita ➡️', l: 'direita' }], ans, cols: 2, rec: inv ? 'seta laranja (contrário)' : 'seta azul' }; } });

  const LIGHT = (c) => `<svg viewBox="0 0 60 150" width="60" height="150"><rect x="4" y="4" width="52" height="142" rx="16" fill="#2B2340"/>${['#F2675A', '#FFC93C', '#4CC38A'].map((col, i) => `<circle cx="30" cy="${30 + i * 45}" r="17" fill="${col}" opacity="${(c === 'r' && i === 0) || (c === 'g' && i === 2) ? 1 : 0.15}"/>`).join('')}</svg>`;
  G.semaforo = quiz({ title: 'Sinal Verde, Sinal Vermelho', rounds: 15, unit: 'Sinal', unitPl: 'sinal(is)', wait: 700, intro: 'Quando o sinal ficar VERDE, toque no botão bem rápido. No VERMELHO, segure a mão e não toque!',
    gen: () => { const go = rnd(10) < 7; return { q: LIGHT(go ? 'g' : 'r'), timed: 1400, big: true, opts: [{ k: 'tap', h: '👆 Tocar!', l: 'tocar' }], ans: go ? 'tap' : '__none', cols: 1, rec: go ? 'verde (não tocou a tempo)' : 'vermelho (tocou)' }; } });

  const BALL = (side) => `<div class="bq-gol"><span class="bq-gol-b s-${side}">⚽</span></div>`;
  G.goleiro = quiz({ title: 'Goleiro Ligeiro', rounds: 12, unit: 'Chute', unitPl: 'chute(s)', wait: 700, intro: 'A bola vem! Toque no lado em que ela está para defender. Se aparecer a bola de praia 🏖️, não defenda!',
    gen: () => { const side = pick(['esq', 'meio', 'dir']); const fake = rnd(5) === 0;
      return { q: fake ? `<div class="bq-gol"><span class="bq-gol-b s-${side}">🏐</span></div>` : BALL(side), timed: 1600, opts: [{ k: 'esq', h: '🧤 Esquerda', l: 'esquerda' }, { k: 'meio', h: '🧤 Meio', l: 'meio' }, { k: 'dir', h: '🧤 Direita', l: 'direita' }], ans: fake ? '__none' : side, cols: 3, rec: fake ? 'bola de praia (defendeu)' : `bola na ${side}` }; } });

  // ---------- Números ----------
  const op = (lvl) => { const L = Number(lvl) || 1; const a = 1 + rnd(L === 1 ? 9 : L === 2 ? 20 : 50); const b = 1 + rnd(L === 1 ? 9 : L === 2 ? 20 : 50);
    if (rnd(2)) return [`${a} + ${b}`, a + b]; const [x, y] = a >= b ? [a, b] : [b, a]; return [`${x} − ${y}`, x - y]; };
  const lvlOpt = [{ k: 'lvl', label: 'Nível', type: 'select', choices: [['1', 'Até 10'], ['2', 'Até 20'], ['3', 'Até 50']], def: '1' }];
  G.contarapida = quiz({ title: 'Conta Relâmpago', rounds: 10, unit: 'Conta', unitPl: 'conta(s)', wait: 1000, options: lvlOpt, intro: 'Resolva a conta antes de a barrinha acabar!',
    gen: (o) => { const [t, r] = op(o.lvl); const all = shuffle([r, ...nums(r, 4, 4, 0)]); return { q: `<b class="bq-qz-math">${t} = ?</b>`, timed: Number(o.lvl) === 3 ? 12000 : 8000, opts: all.map((v) => ({ k: v, h: `<b class="bq-qz-n">${v}</b>`, l: String(v) })), ans: r, rec: `${t} = ${r}` }; } });
  G.tabuada = quiz({ title: 'Tabuada Turbo', rounds: 10, unit: 'Conta', unitPl: 'conta(s)', wait: 1000, intro: 'Vamos treinar a tabuada! Escolha a tabuada nas opções.',
    options: [{ k: 't', label: 'Tabuada', type: 'select', choices: [['mix', 'Misturada (2 a 9)'], ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => [String(n), `Do ${n}`])], def: 'mix' }],
    gen: (o) => { const a = o.t && o.t !== 'mix' ? Number(o.t) : 2 + rnd(8); const b = 1 + rnd(10); const r = a * b; const w = new Set(); while (w.size < 3) { const v = pick([r + a, r - a, a * (b + 1) + 1, r + 1, r - 1, r + 10, (a + 1) * b]); if (v !== r && v > 0) w.add(v); }
      const all = shuffle([r, ...w]); return { q: `<b class="bq-qz-math">${a} × ${b} = ?</b>`, opts: all.map((v) => ({ k: v, h: `<b class="bq-qz-n">${v}</b>`, l: String(v) })), ans: r, rec: `${a}×${b}=${r}` }; } });
  const PROB = [() => { const a = 2 + rnd(7), b = 1 + rnd(6); return [`Lia tinha ${a} figurinhas e ganhou mais ${b}. Com quantas ficou?`, a + b]; },
    () => { const a = 6 + rnd(9), b = 1 + rnd(5); return [`Havia ${a} balões na festa. ${b} estouraram. Quantos sobraram?`, a - b]; },
    () => { const a = 2 + rnd(4), b = 2 + rnd(4); return [`Cada caixa tem ${b} lápis. Quantos lápis há em ${a} caixas?`, a * b]; },
    () => { const b = 2 + rnd(3), r = 2 + rnd(5); return [`${b * r} biscoitos foram divididos igualmente entre ${b} amigos. Quantos cada um ganhou?`, r]; },
    () => { const a = 3 + rnd(6), b = 2 + rnd(5); return [`No ônibus havia ${a} crianças. Subiram ${b} e desceram 2. Quantas ficaram?`, a + b - 2]; },
    () => { const a = 5 + rnd(10); return [`O gato dorme ${a} horas e o cachorro 3 horas a menos. Quantas horas dorme o cachorro?`, a - 3]; }];
  G.probleminhas = quiz({ title: 'Probleminhas', rounds: 6, manual: true, intro: 'Leia o probleminha com calma, pense em como resolver e escolha a resposta.',
    gen: () => { const [t, r] = pick(PROB)(); const all = shuffle([r, ...nums(r, 3, 4, 0)]); return { q: `<p class="bq-qz-txt">${esc(t)}</p>`, opts: all.map((v) => ({ k: v, h: `<b class="bq-qz-n">${v}</b>`, l: String(v) })), ans: r, rec: t, why: 'Como você pensou?' }; } });
  G.placar = quiz({ title: 'Placar da Partida', rounds: 8, intro: 'Olhe o placar e responda: quantos gols, quem ganhou e por quanto?',
    gen: () => { const a = rnd(6), b = rnd(6); const ty = rnd(3); const sc = `<div class="bq-placar"><span>🔵 Azuis <b>${a}</b></span><i>×</i><span><b>${b}</b> Vermelhos 🔴</span></div>`;
      if (ty === 0) { const r = a + b; const all = shuffle([r, ...nums(r, 3, 4, 0)]); return { q: `${sc}<p class="bq-qz-txt">Quantos gols teve o jogo?</p>`, opts: all.map((v) => ({ k: v, h: `<b class="bq-qz-n">${v}</b>`, l: String(v) })), ans: r, rec: `${a}+${b}` }; }
      if (ty === 1 || a === b) { const r = a === b ? 'Empate' : a > b ? 'Azuis' : 'Vermelhos'; return { q: `${sc}<p class="bq-qz-txt">Quem ganhou?</p>`, opts: ['Azuis', 'Vermelhos', 'Empate'].map((v) => ({ k: v, h: esc(v), l: v })), ans: r, cols: 3, rec: `placar ${a}×${b}` }; }
      const r = Math.abs(a - b); const all = shuffle([r, ...nums(r, 2, 4, 0)]); return { q: `${sc}<p class="bq-qz-txt">Quem ganhou venceu por quantos gols de diferença?</p>`, opts: all.map((v) => ({ k: v, h: `<b class="bq-qz-n">${v}</b>`, l: String(v) })), ans: r, rec: `diferença ${a}×${b}` }; } });

  // ---------- Letras e palavras ----------
  const SIL = [['ca', 'ma'], ['bo', 'la'], ['pa', 'to'], ['ga', 'to'], ['me', 'sa'], ['ca', 'sa'], ['sa', 'po'], ['bo', 'ne', 'ca'], ['ja', 'ne', 'la'], ['ca', 'va', 'lo'], ['ma', 'ca', 'co'], ['sa', 'pa', 'to'], ['bo', 'li', 'nho'], ['pe', 'te', 'ca'],
    ['ba', 'na', 'na'], ['ta', 'pe', 'te'], ['tar', 'ta', 'ru', 'ga'], ['bor', 'bo', 'le', 'ta'], ['ma', 'ca', 'ri', 'rão'], ['bi', 'ci', 'cle', 'ta'], ['sol'], ['mar'], ['flor'], ['pão'], ['ca', 'me', 'lo'], ['es', 'co', 'la'], ['pi', 'po', 'ca'], ['te', 'le', 'fo', 'ne'], ['jo', 'a', 'ni', 'nha'], ['hi', 'po', 'pó', 'ta', 'mo']];
  G.silabas = quiz({ title: 'Palmas das Sílabas', rounds: 10, unit: 'Palavra', unitPl: 'palavra(s)', manual: true, intro: 'Fale a palavra batendo palmas em cada pedacinho. Quantas palmas (sílabas) ela tem?',
    gen: () => { const w = pick(SIL); const r = w.length; return { q: `<b class="bq-qz-word">${esc(w.join(''))}</b>`, opts: [1, 2, 3, 4, 5].map((v) => ({ k: v, h: `${'👏'.repeat(v)}<small>${v}</small>`, l: `${v} (${w.join('-')})` })), ans: r, cols: 5, rec: w.join('-'), why: w.join(' - ') }; } });
  G.montapalavra = quiz({ title: 'Monta a Palavra', rounds: 10, unit: 'Palavra', unitPl: 'palavra(s)', intro: 'Falta um pedacinho! Escolha a sílaba que completa a palavra.',
    gen: () => { const w = pick(SIL.filter((x) => x.length >= 2)); const i = rnd(w.length); const pool = [...new Set(SIL.flat())].filter((s) => s !== w[i]);
      const c2 = choices(w[i], shuffle(pool).slice(0, 3)); return { q: `<b class="bq-qz-word">${w.map((s, j) => (j === i ? '<u>___</u>' : esc(s))).join('')}</b>`, ...c2, cols: 4, rec: w.join('') }; } });
  const RIMAS = [['mão', 'pão', ['sol', 'casa', 'pé']], ['gato', 'pato', ['bola', 'mesa', 'flor']], ['janela', 'panela', ['carro', 'livro', 'peixe']], ['cola', 'bola', ['dente', 'lua', 'vaso']], ['anel', 'papel', ['nariz', 'ovo', 'sapo']],
    ['limão', 'feijão', ['árvore', 'boné', 'meia']], ['chapéu', 'céu', ['banco', 'terra', 'fogo']], ['rato', 'sapato', ['rua', 'mel', 'chave']], ['cadeira', 'geladeira', ['bolo', 'vento', 'cama']], ['caneca', 'boneca', ['fruta', 'lápis', 'trem']],
    ['leão', 'avião', ['cobra', 'sino', 'rosa']], ['sorvete', 'foguete', ['planta', 'pente', 'urso']], ['estrela', 'janela', ['nuvem', 'pato', 'mão']], ['coração', 'balão', ['mesa', 'dedo', 'tatu']]];
  G.rimas = quiz({ title: 'Caça-Rimas', rounds: 8, unit: 'Rima', unitPl: 'rima(s)', intro: 'Qual palavra termina com o mesmo som? Fale as duas em voz alta para conferir!',
    gen: () => { const [a, b, w] = pick(RIMAS); const c2 = choices(b, w); return { q: `<p class="bq-qz-txt">O que rima com</p><b class="bq-qz-word">${esc(a)}</b>`, ...c2, rec: `${a} / ${b}` }; } });
  const ERROS = [['casa', 'caza'], ['menino', 'minino'], ['escola', 'iscola'], ['cachorro', 'caxorro'], ['passarinho', 'pasarinho'], ['chuva', 'xuva'], ['girafa', 'jirafa'], ['professora', 'profesora'], ['bicicleta', 'bisicleta'],
    ['banheiro', 'banhero'], ['sorvete', 'sorveti'], ['jogar', 'jogá'], ['fazendo', 'fazeno'], ['amigo', 'amiguo'], ['travesseiro', 'traveseiro'], ['exemplo', 'ezemplo'], ['cebola', 'sebola'], ['feliz', 'felis']];
  G.cacaerro = quiz({ title: 'Detetive da Escrita', rounds: 8, unit: 'Pista', unitPl: 'pista(s)', intro: 'Uma das palavras está escrita errado! Encontre a palavra com erro.',
    gen: () => { const sel = shuffle(ERROS).slice(0, 3); const wrong = sel[0][1]; const all = shuffle([wrong, sel[1][0], sel[2][0]]);
      return { q: '<p class="bq-qz-txt">Qual palavra está escrita errado? 🔎</p>', opts: all.map((x, i) => ({ k: i, h: `<b>${esc(x)}</b>`, l: esc(x) })), ans: all.indexOf(wrong), cols: 3, rec: `${wrong} → ${sel[0][0]}`, why: `O certo é “${sel[0][0]}”.` }; } });
  const FLASHW = ['bola', 'bolo', 'mala', 'mola', 'gato', 'gado', 'pato', 'prato', 'casa', 'caça', 'sapo', 'sopa', 'lua', 'rua', 'mel', 'mal', 'pena', 'cena', 'faca', 'vaca', 'dado', 'lado', 'tia', 'dia', 'mão', 'pão', 'leite', 'peito', 'chave', 'chuva'];
  const near = (w) => FLASHW.filter((x) => x !== w && (x.length === w.length || x[0] === w[0] || x.slice(-2) === w.slice(-2)));
  G.palavraflash = quiz({ title: 'Palavra Relâmpago', rounds: 10, unit: 'Palavra', unitPl: 'palavra(s)', intro: 'Uma palavra vai aparecer rapidinho. Leia de uma vez só e depois escolha qual era!',
    options: [{ k: 'ms', label: 'Tempo na tela', type: 'select', choices: [['1200', 'Devagar (1,2 s)'], ['800', 'Médio (0,8 s)'], ['500', 'Rápido (0,5 s)']], def: '800' }],
    gen: (o) => { const w = pick(FLASHW); const c2 = choices(w, shuffle(near(w)).slice(0, 3), (x) => `<b>${esc(x)}</b>`); return { q: `<b class="bq-qz-word">${esc(w)}</b>`, flash: Number(o.ms) || 800, after: '<span class="bq-qz-hid">Qual palavra era? ⚡</span>', ...c2, rec: w }; } });
  const TEXTOS = [
    ['Bia levou o guarda-chuva para a escola, mas voltou toda molhada porque esqueceu de abri-lo.', [['Por que Bia ficou molhada?', 'Esqueceu de abrir o guarda-chuva', ['Não levou guarda-chuva', 'Caiu na piscina', 'Choveu dentro da escola']], ['O que estava acontecendo no caminho?', 'Estava chovendo', ['Estava fazendo sol', 'Era noite', 'Estava nevando']]]],
    ['Teo ficou acordado até tarde jogando. Na aula, bocejava e não conseguia prestar atenção.', [['Por que Teo bocejava?', 'Dormiu pouco', ['Estava com fome', 'A aula era curta', 'Estava com frio']], ['O que poderia ajudar Teo?', 'Dormir mais cedo', ['Jogar mais', 'Faltar na aula', 'Comer doce']]]],
    ['Lu guardou o último pedaço de bolo para a irmã, que chegou cansada do treino.', [['Como a irmã deve ter se sentido?', 'Feliz e cuidada', ['Brava', 'Com medo', 'Com nojo']], ['O que a atitude mostra sobre Lu?', 'Ela é gentil', ['Ela é egoísta', 'Ela não gosta de bolo', 'Ela estava com sono']]]],
    ['O cachorro de Caio latiu sem parar quando ouviu os fogos. Caio o abraçou e o levou para o quarto.', [['Como o cachorro se sentia?', 'Com medo', ['Feliz', 'Com sono', 'Com fome']], ['Por que Caio levou o cachorro para o quarto?', 'Para ele ficar mais calmo', ['Para dormir', 'Para brincar de bola', 'Para dar banho']]]],
    ['Nina treinou o salto todos os dias. No festival, caiu na primeira vez, respirou fundo e tentou de novo.', [['O que Nina fez depois de cair?', 'Tentou de novo', ['Desistiu', 'Chorou e foi embora', 'Brigou com a professora']], ['Que palavra combina com Nina?', 'Persistente', ['Preguiçosa', 'Medrosa', 'Desatenta']]]],
  ];
  G.leitor = quiz({ title: 'Leitor Detetive', rounds: 6, manual: true, intro: 'Leia o textinho com atenção. Depois responda: algumas respostas estão escritas, outras você descobre pelas pistas!',
    gen: () => { const [t, qs] = pick(TEXTOS); const [qq, r, w] = pick(qs); const c2 = choices(r, w); return { q: `<p class="bq-qz-story">${esc(t)}</p><p class="bq-qz-txt"><b>${esc(qq)}</b></p>`, ...c2, cols: 2, rec: qq }; } });
  const FLORESTA = [
    ['A coruja Olívia ficava acordada a noite toda. De dia, os outros bichos a chamavam para brincar, mas ela sempre dizia que estava com sono.', 'Por que Olívia tinha sono de dia?', 'Porque ficava acordada à noite', ['Porque estava doente', 'Porque não gostava dos bichos', 'Porque comia muito']],
    ['O esquilo Fubá escondeu nozes em vários buracos. No inverno, achou só metade delas.', 'O que aconteceu com Fubá?', 'Esqueceu onde guardou algumas nozes', ['Comeu tudo no verão', 'Deu as nozes para o urso', 'Não gostava de nozes']],
    ['A tartaruga Dora chegou atrasada na festa, mas trouxe o bolo mais bonito. Todos esperaram para cantar parabéns.', 'Por que todos esperaram?', 'Porque Dora trazia o bolo', ['Porque estava chovendo', 'Porque a música parou', 'Porque estavam com sono']],
    ['O ursinho Tito viu a raposa sozinha no canto e foi até ela com duas maçãs.', 'O que Tito queria?', 'Fazer amizade e dividir', ['Brigar com a raposa', 'Vender as maçãs', 'Esconder as maçãs']],
    ['O sapo Zeca pulou na lagoa e todos os peixinhos fugiram. Zeca ficou triste, pois só queria brincar.', 'Por que os peixinhos fugiram?', 'Ficaram assustados com o pulo', ['Estavam com fome', 'Não sabiam nadar', 'Queriam dormir']],
  ];
  G.floresta = quiz({ title: 'Contos da Floresta', rounds: 5, manual: true, intro: 'Histórias curtinhas da floresta. Leia (ou ouça a terapeuta ler) e descubra o que está por trás de cada uma.',
    gen: () => { const [t, qq, r, w] = pick(FLORESTA); const c2 = choices(r, w); return { q: `<p class="bq-qz-story">🌲 ${esc(t)}</p><p class="bq-qz-txt"><b>${esc(qq)}</b></p>`, ...c2, cols: 2, rec: qq, why: 'E você, o que faria no lugar dele?' }; } });

  // ======================================================================
  // Família 2 — cartas de situação (conversar ou escolher uma saída e ver a consequência)
  // ======================================================================
  function cards(c) {
    return {
      turn: !!c.turn,
      init: () => ({ order: c.ordered ? c.deck.map((_, i) => i) : shuffle(c.deck.map((_, i) => i)), pos: 0, cur: null, pick: null, turn: 'C', log: [] }),
      reduce(st, a, by) {
        const s = clone(st);
        if (a.t === 'draw') { if ((c.turn && by !== s.turn) || s.pos >= s.order.length) return null; s.cur = s.order[s.pos++]; s.pick = null; s.log.push({ i: s.cur, by }); if (c.turn) s.turn = other(by); }
        else if (a.t === 'pick' && s.cur != null && s.pick == null) { s.pick = Number(a.k); s.log[s.log.length - 1].pick = s.pick; }
        else if (a.t === 'note' && s.cur != null) { const t = String(a.text || '').trim().slice(0, 200); if (!t) return null; s.log[s.log.length - 1].note = t; }
        else return null;
        return s;
      },
      view(st, ctx) {
        const k = st.cur != null ? c.deck[st.cur] : null; const left = st.order.length - st.pos;
        const last = st.log[st.log.length - 1];
        const ch = k?.ch ? `<div class="bq-ch">${k.ch.map((o, i) => `<button type="button" class="bq-ch-o${st.pick === i ? (o[2] === false ? ' no' : ' ok') : st.pick != null ? ' off' : ''}" data-a="${A({ t: 'pick', k: i })}" ${st.pick != null ? 'disabled' : ''}>${esc(o[0])}</button>`).join('')}</div>${st.pick != null ? `<p class="bq-ch-fb${k.ch[st.pick][2] === false ? ' no' : ''}">${esc(k.ch[st.pick][1])}</p>` : ''}` : '';
        const note = k && c.write ? (last?.note ? `<p class="bq-ch-note">✍️ ${esc(last.note)}</p>` : `<form class="bq-add" data-af="${A({ t: 'note' })}"><input name="text" maxlength="200" placeholder="${esc(c.write)}" autocomplete="off" data-keep><button class="bq-btn">Anotar</button></form>`) : '';
        return `<div class="bq-sc${k ? ' up' : ''}" style="--sc:${c.color || '#6c5ce7'}">${k ? `<span class="bq-sc-e">${k.e || c.emoji || '🃏'}</span>${k.h ? `<small>${esc(k.h)}</small>` : ''}<p>${esc(k.t)}</p>${k.q ? `<em>${esc(k.q)}</em>` : c.ask ? `<em>${esc(c.ask)}</em>` : ''}` : `<span class="bq-sc-e">${c.emoji || '🃏'}</span><p>${esc(c.intro)}</p>`}</div>
          ${ch}${note}
          <p class="bq-row">${left ? `<button type="button" class="bq-btn${k && k.ch && st.pick == null ? ' ghost' : ''}" data-a="${A({ t: 'draw' })}">${k ? (c.next || 'Próxima carta') : (c.first || 'Virar a primeira carta')}${c.turn ? ` (${ctx.who(st.turn)})` : ''}</button>` : '<b>Acabaram as cartas! 🎉</b>'}</p>
          <p class="bq-muted">${left} carta(s) no monte</p>`;
      },
      mascot(st) {
        if (st.cur == null) return { t: c.hi || 'Vamos virar uma carta?', mood: 'hi' };
        const k = c.deck[st.cur];
        if (k.ch && st.pick != null) return k.ch[st.pick][2] === false ? { t: 'Hum… o que poderia acontecer se fosse diferente?', mood: 'think' } : { t: 'Boa escolha! Conta: por que você escolheu essa?', mood: 'yay' };
        return st.pos >= st.order.length ? { t: 'Ufa, fomos até o fim! Qual carta você mais gostou?', mood: 'yay' } : null;
      },
      summary: (st, ctx) => (st.log.length ? `${c.title}: ${st.log.length} carta(s).\n${st.log.map((l) => { const k = c.deck[l.i]; return `• ${k.t}${l.pick != null && k.ch ? ` → ${k.ch[l.pick][0]}` : ''}${l.note ? ` — “${l.note}”` : ''}${c.turn ? ` (${ctx.names[l.by]})` : ''}`; }).join('\n')}` : ''),
    };
  }
  const ok = (l, f) => [l, f, true]; const no = (l, f) => [l, f, false];

  G.gentis = cards({ title: 'Palavrinhas Gentis', emoji: '✨', color: '#f78fb3', intro: 'Em cada situação, qual palavrinha gentil combina?', hi: 'Palavras gentis abrem portas! Vamos treinar?', deck: [
    { e: '🍪', t: 'Você quer um biscoito que está com a sua mãe.', ch: [ok('Por favor, posso pegar um?', 'Pedir com “por favor” deixa o outro feliz em ajudar.'), no('Me dá!', 'Assim parece uma ordem. Como dá para pedir de outro jeito?')] },
    { e: '🎁', t: 'Sua avó te deu um presente.', ch: [ok('Obrigado, vó!', 'Agradecer mostra que você percebeu o carinho.'), no('Só isso?', 'Será que a vovó ficou chateada?')] },
    { e: '💥', t: 'Você esbarrou num colega sem querer e ele derrubou o lanche.', ch: [ok('Desculpa! Quer ajuda?', 'Pedir desculpas e ajudar conserta a situação.'), no('Ué, saiu da frente!', 'Como o colega deve ter se sentido?')] },
    { e: '🚪', t: 'Você precisa passar e duas pessoas estão conversando na porta.', ch: [ok('Com licença!', 'Assim as pessoas abrem espaço com boa vontade.'), no('Empurrar e passar', 'Empurrar pode machucar ou irritar.')] },
    { e: '🌅', t: 'Você chega na escola e encontra a professora.', ch: [ok('Bom dia, prô!', 'Cumprimentar faz o dia começar bem para os dois.'), no('Passar direto', 'Ela pode achar que você está chateado.')] },
    { e: '✏️', t: 'Um colega te emprestou o lápis de cor.', ch: [ok('Valeu, obrigado!', 'Agradecer deixa o colega com vontade de emprestar de novo.'), no('Devolver jogando na mesa', 'Será que ele empresta da próxima vez?')] },
    { e: '🗣️', t: 'Você quer falar, mas sua mãe está no telefone.', ch: [ok('Esperar e depois dizer: “com licença, posso falar?”', 'Esperar a vez é uma forma de respeito.'), no('Puxar o braço dela e gritar', 'Ela vai conseguir te ouvir assim?')] },
    { e: '😢', t: 'Seu amigo está triste porque perdeu o jogo.', ch: [ok('Quer brincar comigo? Você jogou bem!', 'Palavras gentis também consolam.'), no('Você é ruim mesmo!', 'Como ele vai se sentir?')] },
  ] });
  G.empatia = cards({ title: 'No Lugar do Outro', emoji: '💞', color: '#e77f67', intro: 'Leia a situação e imagine: como a outra pessoa se sente? O que você faria?', hi: 'Vamos calçar o sapato do outro por um instantinho?', write: 'Como ela se sente? O que você faria?', ask: 'Como essa pessoa se sente? O que ajudaria?', deck: [
    { e: '🧒', t: 'Um aluno novo está sozinho no recreio, olhando os outros brincarem.' }, { e: '🎂', t: 'Ninguém lembrou do aniversário da sua amiga.' }, { e: '🏃', t: 'Seu irmão perdeu a corrida da escola e chegou em último.' },
    { e: '👓', t: 'Riram do óculos novo de um colega.' }, { e: '🐶', t: 'O cachorro do vizinho fugiu e ele está procurando pela rua.' }, { e: '🖍️', t: 'A sua amiga se esforçou no desenho, mas ele borrou.' },
    { e: '👵', t: 'Sua avó está doente e não pode sair de casa.' }, { e: '🙋', t: 'Um colega errou a resposta e a turma riu.' }, { e: '📦', t: 'Sua prima vai mudar de cidade e de escola.' }, { e: '⚽', t: 'Ninguém escolheu um menino para o time.' },
  ] });
  G.missoes = cards({ title: 'Missões do Bem', emoji: '🌟', color: '#20bf6b', intro: 'Sorteie uma missão para cumprir até a próxima sessão!', hi: 'Missão dada é missão cumprida! Qual vai ser a sua?', next: 'Sortear outra', first: 'Sortear missão', write: 'Quando e com quem vou cumprir?', deck: [
    { e: '🤝', t: 'Convidar alguém que está sozinho para brincar.' }, { e: '💌', t: 'Fazer um bilhete ou desenho para alguém de quem você gosta.' }, { e: '🧹', t: 'Ajudar em uma tarefa de casa sem ninguém pedir.' },
    { e: '🙏', t: 'Agradecer três pessoas diferentes num mesmo dia.' }, { e: '👂', t: 'Perguntar a alguém “como foi o seu dia?” e ouvir até o fim.' }, { e: '😊', t: 'Elogiar um colega por algo que ele fez bem.' },
    { e: '🧸', t: 'Emprestar um brinquedo ou material.' }, { e: '🌱', t: 'Cuidar de uma planta ou de um bichinho por uma semana.' }, { e: '🫶', t: 'Pedir desculpas a alguém com quem você brigou.' }, { e: '📚', t: 'Ajudar um colega que está com dificuldade numa lição.' },
  ] });
  G.cenas = cards({ title: 'Resolve a Cena', emoji: '🎭', color: '#8854d0', intro: 'Um conflito em cena! Escolha uma saída e veja o que acontece. Dá para encenar também!', hi: 'Toda briga tem mais de uma saída. Vamos procurar a melhor?', deck: [
    { e: '🛝', t: 'Dois amigos querem o balanço ao mesmo tempo.', ch: [ok('Combinar a vez: cada um 5 minutos', 'Os dois brincam e ninguém fica bravo.'), no('Empurrar o outro', 'Alguém pode se machucar e a brincadeira acaba.'), ok('Brincar juntos de outra coisa', 'Boa ideia: criar uma saída nova!')] },
    { e: '📺', t: 'Você e sua irmã querem ver programas diferentes na TV.', ch: [ok('Tirar no par ou ímpar e o outro escolhe depois', 'Justo para os dois!'), no('Esconder o controle', 'Vira briga e ninguém assiste.'), ok('Procurar algo que os dois gostem', 'Conversar ajuda a achar um meio-termo.')] },
    { e: '⚽', t: 'No jogo, um colega diz que a bola não saiu, mas você viu que saiu.', ch: [ok('Pedir para um terceiro ajudar a decidir', 'Alguém de fora pode ser justo.'), no('Pegar a bola e ir embora', 'O jogo acaba para todo mundo.'), ok('Explicar com calma o que você viu', 'Falar sem gritar ajuda o outro a ouvir.')] },
    { e: '🎨', t: 'Um colega pegou seu lápis sem pedir.', ch: [ok('“Esse lápis é meu, pode me pedir quando precisar?”', 'Você protege o que é seu e ensina um jeito melhor.'), no('Pegar o estojo dele de volta', 'Isso pode virar uma briga maior.'), ok('Contar à professora se continuar', 'Pedir ajuda a um adulto também é uma saída.')] },
    { e: '🎮', t: 'Seu amigo perdeu no videogame e ficou bravo com você.', ch: [ok('Dar um tempo e depois conversar', 'Quando a raiva baixa, fica mais fácil conversar.'), no('Rir da cara dele', 'Ele vai ficar ainda mais bravo.'), ok('Dizer: “foi um jogo legal, vamos de novo?”', 'Mostra que a amizade é maior que o jogo.')] },
    { e: '🍕', t: 'Sobrou um pedaço de pizza e três pessoas querem.', ch: [ok('Dividir em três pedaços', 'Todo mundo come um pouquinho.'), no('Pegar correndo antes de todos', 'Os outros vão se sentir passados para trás.'), ok('Deixar para quem comeu menos', 'Pensar no outro também é justo.')] },
  ] });
  G.juiz = cards({ title: 'Juiz Justo', emoji: '⚖️', color: '#3867d6', intro: 'Você é o juiz! Leia o dilema e decida o que é mais justo. Depois explique por quê.', hi: 'Ser justo nem sempre é fácil. Vamos pensar como um juiz?', write: 'Por que essa é a decisão mais justa?', deck: [
    { e: '⚽', t: 'Um jogador fez gol com a mão, e só você viu.', ch: [ok('Contar a verdade, mesmo sendo do seu time', 'Justiça vale para os dois times.'), no('Ficar quieto porque o gol foi do seu time', 'Será que o outro time acharia justo?')] },
    { e: '🏅', t: 'Só uma medalha para dois que empataram.', ch: [ok('Pedir outra medalha ou fazer desempate combinado', 'As regras valem para os dois.'), no('Dar para o seu amigo', 'Seria justo com o outro?')] },
    { e: '🍫', t: 'Sua turma ganhou chocolates, mas um colega faltou.', ch: [ok('Guardar a parte dele', 'Ele também faz parte da turma.'), no('Dividir a parte dele entre quem veio', 'Como ele vai se sentir quando souber?')] },
    { e: '🎒', t: 'Um colega tirou nota baixa porque o irmão rasgou a lição dele.', ch: [ok('Dar outra chance para entregar', 'Ele não teve culpa do que aconteceu.'), no('A nota fica, regra é regra', 'Toda regra precisa olhar o motivo também?')] },
    { e: '🙊', t: 'Seu melhor amigo xingou alguém, e a professora pergunta quem foi.', ch: [ok('Conversar com o amigo para ele assumir', 'Ajuda o amigo a fazer o certo.'), no('Dizer que foi outro colega', 'Um inocente levaria a culpa.')] },
    { e: '🎲', t: 'No jogo de tabuleiro, seu irmão menor não entende uma regra.', ch: [ok('Explicar e deixar ele tentar de novo', 'Justo é dar as mesmas chances.'), no('Aproveitar para ganhar', 'Ganhar assim tem graça?')] },
  ] });
  G.escolhas = cards({ title: 'Trilha das Escolhas', emoji: '🛤️', color: '#0fb9b1', intro: 'Toda escolha leva a um caminho. Escolha e descubra a consequência!', hi: 'Vamos ver aonde cada caminho leva?', deck: [
    { e: '📱', t: 'Está na hora de dormir e você quer jogar mais um pouco.', ch: [ok('Desligar e dormir', 'No dia seguinte você acorda disposto.'), no('Jogar escondido até tarde', 'De manhã: sono, mau humor e cansaço na escola.')] },
    { e: '📝', t: 'Tem lição de casa e seus amigos chamam para brincar.', ch: [ok('Fazer a lição primeiro e brincar depois', 'Você brinca tranquilo, sem preocupação.'), no('Brincar e deixar a lição para depois', 'À noite, cansado, a lição fica difícil e corrida.')] },
    { e: '😡', t: 'Seu irmão estragou o seu castelo de blocos.', ch: [ok('Respirar, contar até 10 e falar o que sentiu', 'Vocês conversam e montam outro juntos.'), no('Quebrar o brinquedo dele', 'Os dois ficam tristes e de castigo.')] },
    { e: '🍬', t: 'Achou um dinheiro caído na sala de aula.', ch: [ok('Entregar à professora', 'O dono fica aliviado e confia em você.'), no('Guardar e comprar doces', 'O dono fica triste, e você, preocupado se descobrirem.')] },
    { e: '🥦', t: 'No almoço, tem um legume que você nunca provou.', ch: [ok('Provar um pedacinho', 'Pode ser que você descubra um sabor novo!'), no('Jogar fora sem provar', 'Você nunca vai saber se gostaria.')] },
    { e: '🧩', t: 'O quebra-cabeça está difícil.', ch: [ok('Pedir ajuda ou fazer uma pausa', 'Com calma, as peças vão se encaixando.'), no('Jogar as peças no chão', 'Peças somem e o quebra-cabeça fica impossível.')] },
    { e: '🗑️', t: 'Você terminou o lanche no parque.', ch: [ok('Jogar o lixo na lixeira', 'O parque fica limpo para todos.'), no('Deixar na grama', 'Os bichos podem comer o lixo e passar mal.')] },
  ] });
  G.campeao = cards({ title: 'Trilha do Campeão', emoji: '🏆', color: '#f7b731', ordered: true, intro: 'Acompanhe a jornada de um atleta até a final. Em cada fase, decida o que ele faz!', hi: 'Todo campeão já errou muitas vezes. Vamos nessa jornada?', first: 'Começar a jornada', next: 'Próxima fase', deck: [
    { e: '🌅', h: 'Fase 1', t: 'Primeiro treino: os outros parecem muito melhores.', ch: [ok('Treinar mesmo assim e prestar atenção', 'Todo mundo começa do começo!'), no('Desistir no primeiro dia', 'E se ele tivesse tentado mais um pouco?')] },
    { e: '🤕', h: 'Fase 2', t: 'Ele se machuca e precisa ficar parado duas semanas.', ch: [ok('Descansar e torcer pelos colegas', 'Cuidar do corpo também é treino.'), no('Treinar escondido com dor', 'A lesão piora e ele fica mais tempo parado.')] },
    { e: '😞', h: 'Fase 3', t: 'O time perde de muito no primeiro jogo.', ch: [ok('Ver o que dá para melhorar', 'Errar mostra o caminho do treino.'), no('Culpar os colegas', 'O time fica dividido.')] },
    { e: '🤝', h: 'Fase 4', t: 'Um colega novo está com dificuldade.', ch: [ok('Ajudar o colega a treinar', 'O time todo fica mais forte.'), no('Rir dele', 'O colega se sente sozinho e o time perde.')] },
    { e: '😰', h: 'Fase 5', t: 'Na semifinal, o coração dispara antes do pênalti.', ch: [ok('Respirar fundo três vezes e lembrar do treino', 'O corpo acalma e o chute sai firme.'), no('Pedir para sair correndo', 'O medo diminui quando a gente enfrenta com ajuda.')] },
    { e: '🏆', h: 'Final', t: 'Fim da jornada! Ganhando ou perdendo, o que ele aprendeu?', q: 'E na sua vida, qual é o seu “campeonato” agora?' },
  ] });
  G.historias = cards({ title: 'Fábrica de Histórias', emoji: '📖', color: '#4b7bec', intro: 'Sorteie uma carta com personagem, lugar e problema. Inventem juntos o começo, o meio e o fim!', hi: 'Era uma vez… vamos inventar uma história?', first: 'Sortear história', next: 'Sortear outra', write: 'Como a história termina?',
    deck: (() => { const P = ['🦊 Uma raposa medrosa', '🤖 Um robô que não sabia sorrir', '👧 Uma menina que falava com plantas', '🐉 Um dragão que tinha medo de fogo', '🧙 Um mago aprendiz', '🐢 Uma tartaruga apressada'];
      const L = ['numa escola nas nuvens', 'no fundo do mar', 'numa cidade de doces', 'num castelo abandonado', 'numa floresta que fala', 'numa nave espacial'];
      const X = ['perdeu o melhor amigo de vista', 'precisa fazer uma prova muito difícil', 'quebrou algo importante', 'tem que dividir o quarto', 'quer entrar no time, mas não foi escolhida', 'está com saudade de casa'];
      // fixo (mesmo baralho nas duas telas): o sorteio é a ordem, feita do lado da terapeuta
      return P.flatMap((p, i) => L.map((l, j) => ({ e: '📖', t: `${p}, ${l}, ${X[(i * 5 + j * 7) % X.length]}.`, q: 'Como começa? O que acontece no meio? E o final?' }))); })() });
  G.calma = cards({ title: 'Cantinho da Calma', emoji: '🧘', color: '#45aaf2', ordered: true, intro: 'Cinco passos para o corpo e a cabeça se acalmarem. Façam juntos, devagar.', hi: 'Vamos desacelerar juntos? Um passo de cada vez.', first: 'Começar', next: 'Próximo passo', deck: [
    { e: '🌬️', h: 'Passo 1', t: 'Respire fundo pelo nariz contando até 4… e solte pela boca contando até 6. Três vezes.' },
    { e: '👀', h: 'Passo 2', t: 'Olhe em volta e diga 5 coisas que você está vendo.' },
    { e: '✋', h: 'Passo 3', t: 'Toque em 4 coisas e diga como elas são: lisas, macias, geladas…' },
    { e: '👂', h: 'Passo 4', t: 'Fique em silêncio e escute: quais 3 sons você ouve?' },
    { e: '👃', h: 'Passo 5', t: 'Que 2 cheiros você sente? E 1 gosto na boca?' },
    { e: '💛', h: 'Pronto', t: 'Como está o seu corpo agora? De 1 a 5, quanto você está calmo?', q: 'Quando você pode usar esses passos?' },
  ] });

  // ======================================================================
  // Família 3 — coleções ilustradas (árvore, pote, brasão, estrela, espelho)
  // ======================================================================
  const LEAF = [[50, 10], [33, 15], [67, 15], [20, 27], [80, 27], [40, 25], [60, 25], [12, 42], [88, 42], [30, 38], [50, 36], [70, 38], [22, 53], [78, 53], [42, 49], [58, 49]];
  const LEAF_C = ['#4CC38A', '#7BD389', '#3FAF7A', '#A8D86A', '#5DBB63', '#9ADE7B'];
  const DRAW = {
    arvore: (it) => `<div class="bq-tree"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M44 100l2-34q-10-6-16-14l3-2q7 7 13 9V52q-6-8-7-16l3-1q2 9 6 13 2-8 7-14l3 2q-6 8-6 16v10q7-3 13-10l3 2q-6 9-16 14l2 32z" fill="#9B6B43"/><ellipse cx="50" cy="34" rx="46" ry="30" fill="#DFF5E3"/></svg>
      ${it.map((x, i) => { const [l, t] = LEAF[i % LEAF.length]; return `<span class="bq-leaf" style="left:${l}%;top:${t}%;--lc:${LEAF_C[i % LEAF_C.length]}" title="${esc(x.text)}">${esc(x.text)}</span>`; }).join('')}</div>`,
    pote: (it) => `<div class="bq-jar"><svg viewBox="0 0 120 150" aria-hidden="true"><rect x="30" y="6" width="60" height="16" rx="6" fill="#C9A47E"/><path d="M26 26h68q8 0 8 10v96q0 12-12 12H30q-12 0-12-12V36q0-10 8-10z" fill="#EAF6FF" stroke="#9CC9EA" stroke-width="3"/>
      ${it.map((_, i) => { const r = i % 5, row = Math.floor(i / 5); return `<g class="bq-coin${i === it.length - 1 ? ' new' : ''}"><circle cx="${32 + r * 14 + (row % 2) * 6}" cy="${132 - row * 12}" r="8" fill="#FFC93C" stroke="#E0A800" stroke-width="2"/><text x="${32 + r * 14 + (row % 2) * 6}" y="${136 - row * 12}" font-size="9" text-anchor="middle" fill="#9A6B00" font-weight="800">♥</text></g>`; }).join('')}</svg></div>`,
    estrela: (it) => { const s = Math.min(1, 0.35 + it.length * 0.08); return `<div class="bq-star"><svg viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(50 52) scale(${s}) translate(-50 -52)"><path d="${SHAPES.estrela}" fill="#FFC93C" stroke="#F0A500" stroke-width="3"/><circle cx="40" cy="48" r="3.4" fill="${'#2B2340'}"/><circle cx="60" cy="48" r="3.4" fill="#2B2340"/><path d="M42 58q8 7 16 0" stroke="#2B2340" stroke-width="2.6" fill="none" stroke-linecap="round"/></g></svg><b>${it.length ? `Minha estrela já cresceu ${it.length} vez(es)!` : 'Cada tentativa faz a estrela crescer'}</b></div>`; },
    espelho: (it) => `<div class="bq-mirror"><div>${it.length ? it.map((x) => `<p>✨ ${esc(x.text)}</p>`).join('') : '<p class="bq-muted">Olhe no espelho e diga algo bom sobre você…</p>'}</div></div>`,
  };
  function collect(c) {
    return {
      init: () => ({ items: [], nid: 1, ask: null }),
      prepare: (st, a) => (a.t === 'ask' ? { ...a, q: pick(c.prompts) } : a),
      reduce(st, a) {
        const s = clone(st);
        if (a.t === 'add') { const t = String(a.text || '').trim().slice(0, 80); if (!t || s.items.length >= (c.max || 16)) return null; s.items.push({ id: s.nid++, text: t, slot: c.slots ? Math.min(c.slots.length - 1, Math.max(0, Number(a.slot) || 0)) : 0 }); }
        else if (a.t === 'del') s.items = s.items.filter((x) => x.id !== a.id);
        else if (a.t === 'ask') s.ask = a.q;
        else return null;
        return s;
      },
      view(st) {
        const art = c.slots ? `<div class="bq-shield">${c.slots.map(([e, l], i) => `<div class="bq-shield-q q${i}"><b>${e} ${esc(l)}</b>${st.items.filter((x) => x.slot === i).map((x) => `<span>${esc(x.text)}</span>`).join('')}</div>`).join('')}</div>` : DRAW[c.theme](st.items);
        const form = `<form class="bq-add" data-af="${A({ t: 'add' })}">${c.slots ? `<select name="slot">${c.slots.map(([e, l], i) => `<option value="${i}">${e} ${esc(l)}</option>`).join('')}</select>` : ''}<input name="text" maxlength="80" placeholder="${esc(c.ph)}" autocomplete="off" data-keep><button class="bq-btn">${esc(c.btn || 'Colocar')}</button></form>`;
        return `${art}${st.ask ? `<p class="bq-ask">💭 ${esc(st.ask)}</p>` : ''}${form}
          <p class="bq-row"><button type="button" class="bq-btn ghost" data-a="${A({ t: 'ask' })}">💡 Me dá uma ideia</button></p>
          ${st.items.length ? `<ul class="bq-chips">${st.items.map((x) => `<li>${c.slots ? `${c.slots[x.slot][0]} ` : ''}${esc(x.text)}<button type="button" class="bq-x" title="Tirar" data-a="${A({ t: 'del', id: x.id })}">×</button></li>`).join('')}</ul>` : ''}`;
      },
      mascot: (st) => (st.items.length ? { t: c.yay(st.items.length), mood: 'yay' } : { t: c.hi, mood: 'hi' }),
      summary: (st) => (st.items.length ? `${c.title}: ${st.items.length} item(ns).\n${st.items.map((x) => `• ${c.slots ? `${c.slots[x.slot][1]}: ` : ''}${x.text}`).join('\n')}` : ''),
    };
  }
  G.arvore = collect({ title: 'Árvore das Qualidades', theme: 'arvore', ph: 'Uma qualidade sua (ex.: corajoso)', btn: 'Pendurar folha', hi: 'Cada qualidade sua vira uma folha. Vamos encher essa árvore?', yay: (n) => `Já são ${n} folha(s)! Que árvore bonita você tem. 🌳`,
    prompts: ['O que seus amigos gostam em você?', 'Em que você é bom?', 'Conte uma vez em que você ajudou alguém.', 'O que a sua família elogia em você?', 'Qual coisa difícil você já conseguiu fazer?', 'O que te deixa orgulhoso de si?', 'Que qualidade você usa na escola?'] });
  G.pote = collect({ title: 'Pote da Gratidão', theme: 'pote', ph: 'Algo pelo qual você agradece hoje', btn: 'Pôr no pote', max: 25, hi: 'Cada coisa boa vira uma moedinha no pote. O que de bom aconteceu?', yay: (n) => `${n} moedinha(s) de gratidão! Seu pote está ficando cheio. 💛`,
    prompts: ['Uma pessoa que te ajudou esta semana.', 'Algo gostoso que você comeu.', 'Um momento em que você riu muito.', 'Uma coisa do seu corpo que funciona bem.', 'Um lugar onde você se sente bem.', 'Algo que você aprendeu.', 'Um bichinho ou brinquedo especial.'] });
  G.brasao = collect({ title: 'Brasão de Mim', ph: 'Escreva aqui', btn: 'Colocar no brasão', hi: 'Vamos montar o seu brasão? Cada parte conta algo sobre você.', yay: (n) => `Seu brasão já tem ${n} coisa(s). Ele é único, como você! 🛡️`,
    slots: [['💪', 'Sou bom em'], ['❤️', 'Pessoas que amo'], ['🌈', 'Meus sonhos'], ['⭐', 'Do que me orgulho']],
    prompts: ['Qual é um talento seu?', 'Quem está sempre do seu lado?', 'O que você quer ser ou fazer quando crescer?', 'Qual conquista sua você quer lembrar?', 'O que te faz único?'] });
  G.espelho = collect({ title: 'Espelho Gentil', theme: 'espelho', ph: 'Uma frase boa sobre você (ex.: eu sou capaz)', btn: 'Pôr no espelho', max: 10, hi: 'Este espelho só mostra coisas boas. O que ele vê em você?', yay: (n) => `${n} frase(s) gentil(is)! Leia em voz alta, olhando para você. ✨`,
    prompts: ['Eu sou capaz de aprender coisas novas.', 'Eu mereço carinho.', 'Eu posso errar e tentar de novo.', 'Eu sou um bom amigo.', 'Meu jeito é especial.', 'Eu consigo me acalmar.', 'Eu sou corajoso.'] });
  G.estrela = collect({ title: 'Estrela que Cresce', theme: 'estrela', ph: 'Algo que você tentou (mesmo sem conseguir ainda)', btn: 'Fazer a estrela crescer', max: 10, hi: 'Aqui vale tentar! Cada tentativa faz a estrela crescer.', yay: (n) => (n >= 9 ? 'Sua estrela está gigante! Tentar é o que faz a gente crescer. 🌟' : 'A estrela cresceu! O que mais você tentou?'),
    prompts: ['Uma lição difícil que você tentou fazer.', 'Algo que você ainda não sabe, mas está aprendendo.', 'Uma vez em que você errou e tentou de novo.', 'Algo novo que você teve coragem de experimentar.', 'Uma coisa que ficou mais fácil com treino.'] });

  // ======================================================================
  // Família 4 — pôr em ordem (histórias em quadrinhos embaralhados)
  // ======================================================================
  const SEQS = [
    { t: 'Plantar uma flor', s: [['🕳️', 'Cavar um buraco'], ['🌰', 'Colocar a semente'], ['💧', 'Regar todo dia'], ['🌷', 'A flor nasce']] },
    { t: 'Fazer um bolo', s: [['🥚', 'Misturar os ingredientes'], ['🍰', 'Pôr na forma'], ['🔥', 'Assar no forno'], ['🎂', 'Comer com a família']] },
    { t: 'Ir para a escola', s: [['⏰', 'Acordar'], ['🪥', 'Escovar os dentes'], ['🎒', 'Pegar a mochila'], ['🏫', 'Chegar na escola']] },
    { t: 'Dia de chuva', s: [['☁️', 'O céu fica escuro'], ['🌧️', 'Começa a chover'], ['☂️', 'Abrir o guarda-chuva'], ['🌈', 'Aparece o arco-íris']] },
    { t: 'A briga e as pazes', s: [['🧱', 'Os amigos montam um castelo'], ['💥', 'Um derruba sem querer'], ['😠', 'Os dois brigam'], ['🤝', 'Pedem desculpas e montam de novo']] },
    { t: 'A borboleta', s: [['🥚', 'O ovo na folha'], ['🐛', 'A lagarta come muito'], ['🛌', 'Vira casulo'], ['🦋', 'Sai a borboleta']] },
    { t: 'Banho do cachorro', s: [['🐕', 'O cachorro se suja na lama'], ['🛁', 'Vai para o banho'], ['🧴', 'Esfrega com sabão'], ['😄', 'Fica limpinho e cheiroso']] },
    { t: 'Primeiro dia na escola nova', s: [['😟', 'Chega com frio na barriga'], ['👋', 'A professora dá oi'], ['🧩', 'Brinca com um colega'], ['😊', 'Volta para casa feliz']] },
  ];
  G.ordem = {
    options: [{ k: 'n', label: 'Quadrinhos', type: 'select', choices: [['3', '3 (mais fácil)'], ['4', '4']], def: '4' }],
    init: (o = {}) => ({ n: Number(o.n) === 3 ? 3 : 4, set: null, mix: [], got: [], done: false, rounds: 0, perfect: 0, errs: 0, log: [] }),
    prepare: (st, a) => (a.t === 'new' ? { ...a, k: rnd(SEQS.length), mix: shuffle(Array.from({ length: st.n }, (_, i) => i)) } : a),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'new') Object.assign(s, { set: a.k, mix: a.mix, got: [], done: false, rounds: s.rounds + 1, miss: 0 });
      else if (a.t === 'tap' && s.set != null && !s.done) {
        const k = Number(a.k); if (s.got.includes(k)) return null;
        if (k !== s.got.length) { s.errs++; s.miss = (s.miss || 0) + 1; s.bad = k; s.badAt = Date.now(); return s; }
        s.got.push(k); s.bad = null;
        if (s.got.length === s.n) { s.done = true; if (!s.miss) s.perfect++; s.log.push(`${SEQS[s.set].t}${s.miss ? ` (${s.miss} tentativa(s) errada(s))` : ' (de primeira)'}`); }
      } else return null;
      return s;
    },
    view(st) {
      if (st.set == null) return `<p class="bq-qz-intro">Os quadrinhos da história estão embaralhados! Toque neles na ordem certa: o que aconteceu primeiro, depois, e no final.</p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'new' })}">Começar</button></p>`;
      const seq = SEQS[st.set].s.slice(0, st.n);
      return `<p class="bq-qz-txt"><b>${esc(SEQS[st.set].t)}</b></p>
        <div class="bq-ord">${st.mix.map((k) => { const pos = st.got.indexOf(k); return `<button type="button" class="bq-ord-c${pos >= 0 ? ' ok' : ''}${st.bad === k ? ' no' : ''}" data-a="${A({ t: 'tap', k })}" ${pos >= 0 || st.done ? 'disabled' : ''}>${pos >= 0 ? `<i>${pos + 1}</i>` : ''}<span>${seq[k][0]}</span><small>${esc(seq[k][1])}</small></button>`; }).join('')}</div>
        ${st.done ? `<p class="bq-res">História em ordem! 🎉 <span>Agora conte a história com as suas palavras.</span></p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'new' })}">Outra história</button></p>` : `<p class="bq-muted">Toque no quadrinho ${st.got.length + 1}.</p>`}`;
    },
    mascot: (st) => (st.set == null ? { t: 'Toda história tem começo, meio e fim. Vamos arrumar?', mood: 'hi' } : st.done ? { t: 'Perfeito! E o que poderia acontecer depois do fim?', mood: 'yay' } : st.bad != null ? { t: 'Hum, será que esse vem agora? Pense no que acontece antes.', mood: 'think' } : null),
    summary: (st) => (st.rounds ? `Ordena a História: ${st.log.length} história(s) completa(s), ${st.perfect} de primeira, ${st.errs} tentativa(s) fora de ordem.${st.log.length ? `\n${st.log.map((l) => `• ${l}`).join('\n')}` : ''}` : ''),
  };

  // ======================================================================
  // Família 5 — separar em grupos (cestas)
  // ======================================================================
  const CESTAS = [
    { t: 'Frutas, bichos ou brinquedos?', bins: [['🍎', 'Frutas'], ['🐾', 'Bichos'], ['🧸', 'Brinquedos']], items: [['banana', 0], ['uva', 0], ['manga', 0], ['laranja', 0], ['gato', 1], ['girafa', 1], ['peixe', 1], ['coruja', 1], ['bola', 2], ['pipa', 2], ['boneca', 2], ['peteca', 2]] },
    { t: 'Coisas da casa ou da escola?', bins: [['🏠', 'Casa'], ['🏫', 'Escola']], items: [['cama', 0], ['fogão', 0], ['sofá', 0], ['geladeira', 0], ['lousa', 1], ['carteira', 1], ['diretora', 1], ['recreio', 1]] },
    { t: 'Quente ou frio?', bins: [['🔥', 'Quente'], ['❄️', 'Frio']], items: [['sol', 0], ['sopa', 0], ['fogueira', 0], ['chá', 0], ['sorvete', 1], ['neve', 1], ['gelo', 1], ['picolé', 1]] },
    { t: 'Vive na água, na terra ou voa?', bins: [['🌊', 'Água'], ['🌳', 'Terra'], ['☁️', 'Voa']], items: [['tubarão', 0], ['polvo', 0], ['baleia', 0], ['cavalo', 1], ['elefante', 1], ['minhoca', 1], ['águia', 2], ['borboleta', 2], ['beija-flor', 2]] },
    { t: 'O que é para comer, vestir ou brincar?', bins: [['🍽️', 'Comer'], ['👕', 'Vestir'], ['🎲', 'Brincar']], items: [['arroz', 0], ['pão', 0], ['cenoura', 0], ['meia', 1], ['casaco', 1], ['boné', 1], ['dominó', 2], ['carrinho', 2], ['quebra-cabeça', 2]] },
    { t: 'Ajuda a acalmar ou deixa agitado?', bins: [['😌', 'Acalma'], ['⚡', 'Agita']], items: [['respirar fundo', 0], ['abraço', 0], ['música calma', 0], ['desenhar', 0], ['gritaria', 1], ['muito açúcar', 1], ['tela antes de dormir', 1], ['correria', 1]] },
  ];
  const TIME = { t: 'Monte o time: quem fica em cada posição?', bins: [['🧤', 'Goleiro'], ['🛡️', 'Defesa'], ['⚡', 'Ataque']], items: [['Defende com as mãos', 0], ['Fica embaixo da trave', 0], ['Protege a área', 1], ['Rouba a bola do atacante', 1], ['Marca o adversário', 1], ['Chuta para o gol', 2], ['Corre para a área do outro time', 2], ['Faz o gol', 2]] };
  function separar(c) {
    return {
      init: () => ({ set: null, order: [], put: {}, errs: 0, rounds: 0, log: [], wrong: null }),
      prepare: (st, a) => (a.t === 'new' ? { ...a, k: rnd(c.sets.length), ord: shuffle(c.sets[0] ? Array.from({ length: 12 }, (_, i) => i) : []) } : a),
      reduce(st, a) {
        const s = clone(st);
        if (a.t === 'new') { const set = c.sets[a.k]; Object.assign(s, { set: a.k, order: a.ord.filter((i) => i < set.items.length), put: {}, wrong: null, rounds: s.rounds + 1, miss: 0 }); }
        else if (a.t === 'put' && s.set != null) {
          const set = c.sets[s.set]; const it = Number(a.i); const bin = Number(a.b); if (!set.items[it] || s.put[it] != null) return null;
          if (set.items[it][1] !== bin) { s.errs++; s.miss++; s.wrong = { i: it, b: bin, at: Date.now() }; return s; }
          s.put[it] = bin; s.wrong = null;
          if (Object.keys(s.put).length === s.order.length) s.log.push(`${set.t} (${s.miss} erro(s))`);
        } else return null;
        return s;
      },
      view(st) {
        if (st.set == null) return `<p class="bq-qz-intro">${c.intro}</p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'new' })}">Começar</button></p>`;
        const set = c.sets[st.set]; const left = st.order.filter((i) => st.put[i] == null); const cur = left[0];
        return `<p class="bq-qz-txt"><b>${esc(set.t)}</b></p>
          ${cur != null ? `<div class="bq-sep-item${st.wrong?.i === cur ? ' no' : ''}">${esc(set.items[cur][0])}</div>` : '<p class="bq-res">Tudo no lugar! 🎉</p>'}
          <div class="bq-bins c${set.bins.length}">${set.bins.map(([e, l], b) => `<button type="button" class="bq-bin${st.wrong?.i === cur && st.wrong?.b === b ? ' no' : ''}" data-a="${A({ t: 'put', i: cur, b })}" ${cur == null ? 'disabled' : ''}><b>${e} ${esc(l)}</b><span>${st.order.filter((i) => st.put[i] === b).map((i) => `<i>${esc(set.items[i][0])}</i>`).join('')}</span></button>`).join('')}</div>
          ${cur == null ? `<p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'new' })}">Outro desafio</button></p>` : `<p class="bq-muted">Faltam ${left.length}.</p>`}`;
      },
      mascot: (st) => (st.set == null ? { t: c.hi, mood: 'hi' } : st.wrong ? { t: 'Hum, será que é nessa cesta? Tente outra!', mood: 'think' } : st.order.every((i) => st.put[i] != null) ? { t: 'Tudo separadinho! Você é muito organizado!', mood: 'yay' } : null),
      summary: (st) => (st.rounds ? `${c.title}: ${st.log.length} desafio(s) completo(s), ${st.errs} erro(s).${st.log.length ? `\n${st.log.map((l) => `• ${l}`).join('\n')}` : ''}` : ''),
    };
  }
  G.cestas = separar({ title: 'Cestas de Palavras', sets: CESTAS, intro: 'Cada palavra tem a sua cesta! Leia a palavra e toque na cesta certa.', hi: 'Vamos arrumar as palavras nas cestas?' });
  G.time = separar({ title: 'Monte o Time', sets: [TIME, { t: 'Antes, durante ou depois do jogo?', bins: [['👟', 'Antes'], ['⚽', 'Durante'], ['🧊', 'Depois']], items: [['Amarrar a chuteira', 0], ['Aquecer', 0], ['Ouvir o técnico', 0], ['Passar a bola', 1], ['Respeitar o juiz', 1], ['Comemorar o gol', 1], ['Alongar', 2], ['Tomar banho', 2], ['Cumprimentar o outro time', 2]] }],
    intro: 'Organize o time como um técnico: cada cartão vai para o lugar certo.', hi: 'Técnico, o time está esperando suas ordens!' });

  // ======================================================================
  // Nomeia Rápido (nomeação rápida): grade de figuras para dizer em voz alta, com cronômetro
  // ======================================================================
  const RANSETS = { cores: [['vermelho', '#F2675A'], ['azul', '#4F8FEA'], ['verde', '#4CC38A'], ['amarelo', '#FFC93C'], ['roxo', '#A88BEB']], bichos: ['gato', 'cachorro', 'sapo', 'panda', 'leao'] };
  G.nomeia = {
    options: [{ k: 'tipo', label: 'Figuras', type: 'select', choices: [['cores', 'Cores'], ['bichos', 'Bichos']], def: 'cores' }],
    init: (o = {}) => ({ tipo: RANSETS[o.tipo] ? o.tipo : 'cores', grid: [], t0: 0, t1: 0, runs: [] }),
    prepare: (st, a) => (a.t === 'start' ? { ...a, grid: Array.from({ length: 20 }, () => rnd(5)), now: Date.now() } : a.t === 'stop' ? { ...a, now: Date.now() } : a),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'start') Object.assign(s, { grid: a.grid, t0: a.now, t1: 0 });
      else if (a.t === 'stop' && s.t0 && !s.t1) { s.t1 = a.now; s.runs.push(Math.round((s.t1 - s.t0) / 100) / 10); }
      else return null;
      return s;
    },
    view(st) {
      const cell = (k) => (st.tipo === 'cores' ? `<i class="bq-ran-c" style="background:${RANSETS.cores[k][1]}"></i>` : `<i class="bq-ran-a">${animal(RANSETS.bichos[k])}</i>`);
      const legend = st.tipo === 'cores' ? RANSETS.cores.map(([l, c]) => `<span><i class="bq-ran-c sm" style="background:${c}"></i>${l}</span>`).join('') : '';
      if (!st.t0) return `<p class="bq-qz-intro">Quando começar, diga em voz alta o nome de cada figura, da esquerda para a direita, linha por linha, o mais rápido que conseguir. A terapeuta para o cronômetro no fim.</p><p class="bq-row">${legend}</p><p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'start' })}">Começar</button></p>${st.runs.length ? `<p class="bq-muted">Tempos: ${st.runs.join(' s · ')} s</p>` : ''}`;
      return `<div class="bq-ran">${st.grid.map(cell).join('')}</div>
        <p class="bq-res" data-ran-clock>${st.t1 ? `⏱️ ${((st.t1 - st.t0) / 1000).toFixed(1)} s` : '⏱️ valendo!'}</p>
        <p class="bq-row">${st.t1 ? `<button type="button" class="bq-btn" data-a="${A({ t: 'start' })}">De novo</button>` : `<button type="button" class="bq-btn" data-a="${A({ t: 'stop' })}">Parar ⏹</button>`}</p>
        ${st.runs.length ? `<p class="bq-muted">Tempos: ${st.runs.join(' s · ')} s</p>` : ''}`;
    },
    mount(root, st) { if (!st.t0 || st.t1) return; const el = root.querySelector('[data-ran-clock]'); const iv = setInterval(() => { if (!el.isConnected) return clearInterval(iv); el.textContent = `⏱️ ${((Date.now() - st.t0) / 1000).toFixed(1)} s`; }, 100); },
    mascot: (st) => (st.t1 ? { t: st.runs.length > 1 && st.runs[st.runs.length - 1] < st.runs[st.runs.length - 2] ? 'Mais rápido que da outra vez! 🚀' : 'Muito bem! Quer tentar bater o seu tempo?', mood: 'yay' } : st.t0 ? null : { t: 'Prepare a voz! Vamos ver quão rápido você fala os nomes.', mood: 'hi' }),
    summary: (st) => (st.runs.length ? `Nomeia Rápido (${st.tipo}): 20 figuras; tempos ${st.runs.join(' s, ')} s.` : ''),
  };

  // Rabisco Mágico: a terapeuta faz um rabisco e a criança transforma em desenho (usa o quadro do Desenhando Juntos)
  if (H.G.desenho) G.rabisco = { ...H.G.desenho, view: (st, ctx) => `<p class="bq-ask">✏️ Um faz um rabisco qualquer; o outro transforma o rabisco em um desenho. Depois, deem um nome e contem a história dele!</p>${H.G.desenho.view(st, ctx)}`,
    summary: (st, ctx) => (H.G.desenho.summary(st, ctx) || '').replace('Desenhando Juntos', 'Rabisco Mágico') };

  // ferramentas para o segundo arquivo de jogos (brinquedoteca-jogos2.js)
  window.MZPlayKit = { quiz, choices, plan, PRAISE, OOPS };
  return G;
});
