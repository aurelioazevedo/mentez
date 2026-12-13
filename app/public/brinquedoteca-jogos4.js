// Jogos — quarto lote: ferramentas terapêuticas para adolescentes e adultos (TCC, DBT, ACT, entrevista motivacional).
// Carregado depois de brinquedoteca-jogos3.js e antes de brinquedoteca.js. Mesmo contrato dos outros jogos: init (só do
// lado da terapeuta), prepare (sorteios e horário), reduce, view, mount, patch e summary. Sem mascote: o público é
// adolescente e adulto. Todo o conteúdo (frases, valores, perguntas) é original da Mentez.
(window.MZPlayExtra = window.MZPlayExtra || []).push((H) => {
  const { esc, rnd, shuffle, clone, A } = H;
  const G = {};
  const T = (x, n = 200) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const num = (x, lo, hi) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
  const SEL = (name, vals, def, lbl) => `<select name="${name}"${lbl ? ` aria-label="${esc(lbl)}"` : ''}>${vals.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(def) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const range = (lo, hi, step) => { const r = []; for (let v = lo; v <= hi; v += step) r.push([v, String(v)]); return r; };
  const X = (a, lbl = 'Tirar') => `<button type="button" class="ad-x" aria-label="${lbl}" title="${lbl}" data-a="${A(a)}">×</button>`;
  const INP = (name, ph, max = 160, val = '') => `<input name="${name}" maxlength="${max}" placeholder="${esc(ph)}" autocomplete="off" value="${esc(val)}" data-keep>`;
  const whoA = (ctx, p) => (p === 'C' ? `🙂 ${esc(ctx.names?.C && ctx.names.C !== 'Criança' ? ctx.names.C : 'Paciente')}` : `🧑‍⚕️ ${esc(ctx.names?.T || 'Terapeuta')}`);

  // ======================================================================
  // Formulário por etapas (Registro de Pensamentos e Ensaio de Conversa)
  // ======================================================================
  function wizard({ steps, intro, saveLabel, max = 12, cardTitle, extra, cardExtra }) {
    const val = (f, v) => `${v.x ? esc(v.x) : ''}${f.num ? `${v.x ? ' · ' : ''}<b>${v.n}${f.num.unit || ''}</b>` : ''}`;
    return {
      init: () => ({ cur: {}, list: [], prev: null }),
      reduce(st, a) {
        const s = clone(st);
        if (a.t === 'set') {
          const f = steps.find((x) => x.k === a.k); if (!f) return null;
          const x = f.text ? T(a[`x_${f.k}`], f.text.max || 220) : '';
          if (f.text && !x && !f.text.opt) return null;
          const v = { x }; if (f.num) v.n = num(a[`n_${f.k}`], 0, f.num.max);
          s.cur[f.k] = v; s.prev = null;
        } else if (a.t === 'edit' && s.cur[a.k]) { s.prev = { k: a.k, v: s.cur[a.k] }; delete s.cur[a.k]; }
        else if (a.t === 'save' && steps.every((f) => s.cur[f.k])) { if (s.list.length >= max) return null; s.list.push({ ...s.cur }); s.cur = {}; s.prev = null; }
        else if (a.t === 'clear') { s.cur = {}; s.prev = null; }
        else if (a.t === 'del' && s.list[a.i]) s.list.splice(a.i, 1);
        else if (!extra || !extra(s, a)) return null;
        return s;
      },
      view(st, ctx) {
        const next = steps.find((f) => !st.cur[f.k]);
        const form = (f) => { const pv = st.prev?.k === f.k ? st.prev.v : null;
          return `<form class="ad-step-f" data-af="${A({ t: 'set', k: f.k })}">${f.text ? INP(`x_${f.k}`, f.text.ph, f.text.max || 220, pv?.x || '') : ''}${f.num ? `<label>${esc(f.num.label)} ${SEL(`n_${f.k}`, range(0, f.num.max, f.num.step || 1), pv ? pv.n : f.num.def)}</label>` : ''}<button class="bq-btn">OK</button></form>`; };
        const rows = steps.map((f, i) => { const v = st.cur[f.k]; const on = next === f;
          return `<li class="ad-step${v ? ' done' : on ? ' on' : ''}"><span class="ad-step-n">${v ? '✓' : i + 1}</span><div><b>${esc(f.title)}</b>${on && f.help ? `<small>${esc(f.help)}</small>` : ''}
            ${v ? `<p>${val(f, v)} <button type="button" class="bq-link" data-a="${A({ t: 'edit', k: f.k })}">editar</button></p>` : on ? form(f) : ''}</div></li>`; }).join('');
        const any = Object.keys(st.cur).length;
        const card = (x, i) => `<article class="ad-card"><header><b>${cardTitle(x, i)}</b>${X({ t: 'del', i }, 'Apagar')}</header>
          <dl>${steps.map((f) => (x[f.k] && (x[f.k].x || f.num) ? `<dt>${esc(f.short || f.title)}</dt><dd>${val(f, x[f.k])}</dd>` : '')).join('')}</dl>${cardExtra ? cardExtra(x, i, ctx) : ''}</article>`;
        return `<div class="ad">${intro ? `<p class="ad-intro">${intro}</p>` : ''}
          <ol class="ad-steps">${rows}</ol>
          <p class="bq-row">${!next ? `<button type="button" class="bq-btn" data-a="${A({ t: 'save' })}">${esc(saveLabel)}</button>` : ''}${any ? `<button type="button" class="bq-link" data-a="${A({ t: 'clear' })}">limpar e começar de novo</button>` : ''}</p>
          ${st.list.map(card).reverse().join('')}</div>`;
      },
    };
  }

  // ---------- Registro de Pensamentos ----------
  const REG = [
    { k: 'sit', title: 'Situação', short: 'Situação', help: 'Onde você estava, o que aconteceu, com quem. Só os fatos.', text: { ph: 'Ex.: meu chefe pediu para conversar no fim do dia' } },
    { k: 'pen', title: 'Pensamento automático', short: 'Pensamento', help: 'O que passou pela sua cabeça naquela hora? E quanto você acreditou nele?', text: { ph: 'Ex.: vou ser demitido' }, num: { label: 'Quanto acredito', max: 100, step: 10, def: 80, unit: '%' } },
    { k: 'emo', title: 'Emoção', short: 'Emoção', help: 'Que emoção apareceu e com que intensidade?', text: { ph: 'Ex.: ansiedade, medo, tristeza, raiva', max: 80 }, num: { label: 'Intensidade', max: 100, step: 10, def: 70, unit: '%' } },
    { k: 'pro', title: 'Evidências a favor do pensamento', short: 'A favor', help: 'Fatos (não impressões) que apoiam o pensamento.', text: { ph: 'Ex.: ele estava sério' } },
    { k: 'con', title: 'Evidências contra o pensamento', short: 'Contra', help: 'Fatos que não combinam com o pensamento. O que você diria a um amigo nessa situação?', text: { ph: 'Ex.: semana passada ele elogiou meu trabalho' } },
    { k: 'alt', title: 'Pensamento alternativo', short: 'Alternativo', help: 'Um jeito mais equilibrado e realista de ver a situação. Quanto você acredita nele?', text: { ph: 'Ex.: pode ser um assunto de trabalho comum; vou ouvir antes de concluir' }, num: { label: 'Quanto acredito', max: 100, step: 10, def: 60, unit: '%' } },
    { k: 'dep', title: 'E agora?', short: 'Depois', help: 'Quanto a emoção está forte agora? Se quiser, escreva o que vai fazer.', text: { ph: 'O que vou fazer (opcional)', opt: true }, num: { label: 'Intensidade da emoção agora', max: 100, step: 10, def: 40, unit: '%' } },
  ];
  G.registro = {
    ...wizard({ steps: REG, saveLabel: 'Salvar este registro', cardTitle: (x) => `📍 ${esc(x.sit.x)}`,
      intro: 'Preencham juntos, uma etapa por vez. O objetivo não é “pensar positivo”, e sim olhar o pensamento com mais cuidado.',
      cardExtra: (x) => { const d = x.emo.n - x.dep.n; return `<p class="ad-cmp ${d > 0 ? 'menos' : ''}">${esc(x.emo.x)}: ${x.emo.n}% → ${x.dep.n}%${d > 0 ? ` (${d} pontos a menos)` : ''}</p>`; } }),
    summary: (st) => (st.list.length ? `Registro de Pensamentos: ${st.list.length} registro(s).\n${st.list.map((x) => `• Situação: ${x.sit.x}\n  Pensamento: ${x.pen.x} (${x.pen.n}%) · Emoção: ${x.emo.x} ${x.emo.n}%\n  A favor: ${x.pro.x} · Contra: ${x.con.x}\n  Alternativo: ${x.alt.x} (${x.alt.n}%) · Emoção depois: ${x.dep.n}%${x.dep.x ? ` · Plano: ${x.dep.x}` : ''}`).join('\n')}` : ''),
  };

  // ---------- Ensaio de Conversa (DESC) ----------
  const DESCS = [
    { k: 'quem', title: 'Com quem e sobre o quê', short: 'Conversa', help: 'Quem é a pessoa e qual é o assunto?', text: { ph: 'Ex.: minha irmã, sobre dividir os cuidados com a mãe', max: 140 } },
    { k: 'd', title: 'D · Descrever', short: 'Descrever', help: 'Os fatos, sem acusar nem generalizar (evite “você sempre”, “você nunca”).', text: { ph: 'Ex.: nas últimas três semanas, eu levei a mãe a todas as consultas' } },
    { k: 'e', title: 'E · Expressar', short: 'Expressar', help: 'O que você sente, começando por “eu”.', text: { ph: 'Ex.: eu me sinto sobrecarregada e sozinha nisso' } },
    { k: 's', title: 'S · Especificar', short: 'Pedir', help: 'Um pedido claro, possível e concreto.', text: { ph: 'Ex.: eu gostaria que você ficasse com as consultas de quinta' } },
    { k: 'c', title: 'C · Consequências', short: 'Consequências', help: 'O que melhora para os dois se o pedido for atendido.', text: { ph: 'Ex.: assim eu consigo trabalhar melhor e a gente briga menos' } },
    { k: 'conf', title: 'Confiança para ter essa conversa', short: 'Confiança antes', help: 'De 0 a 10, antes de ensaiar.', num: { label: 'Confiança', max: 10, def: 4 } },
  ];
  const script = (x) => `${x.d.x.replace(/[.!]$/, '')}. ${x.e.x.replace(/[.!]$/, '')}. ${x.s.x.replace(/[.!]$/, '')}. ${x.c.x.replace(/[.!]$/, '')}.`;
  G.desc = {
    ...wizard({ steps: DESCS, saveLabel: 'Montar o roteiro', max: 8, cardTitle: (x) => `💬 ${esc(x.quem.x)}`,
      intro: 'Monte o roteiro de uma conversa difícil em quatro partes. Depois ensaiem: a terapeuta faz o papel da outra pessoa, e vocês trocam de papel se quiserem.',
      extra(s, a) {
        const x = s.list[a.i]; if (!x) return false;
        if (a.t === 'ens') { x.ens = (x.ens || 0) + 1; return true; }
        if (a.t === 'conf2') { x.conf2 = num(a[`c2_${a.i}`], 0, 10); return true; }
        return false;
      },
      cardExtra: (x, i) => `<blockquote class="ad-script">“${esc(script(x))}”</blockquote>
        <p class="ad-tips">Na hora: fale com calma, olhe para a pessoa, repita o pedido se a conversa desviar (“disco arranhado”) e esteja aberto(a) a negociar.</p>
        <div class="ad-inline"><button type="button" class="bq-btn ghost" data-a="${A({ t: 'ens', i })}">🎭 Ensaiamos${x.ens ? ` (${x.ens})` : ''}</button>
          <form class="ad-mini" data-af="${A({ t: 'conf2', i })}"><label>Confiança depois ${SEL(`c2_${i}`, range(0, 10, 1), x.conf2 ?? x.conf.n)}</label><button class="bq-btn ghost">Guardar</button></form></div>
        ${x.conf2 != null ? `<p class="ad-cmp ${x.conf2 > x.conf.n ? 'menos' : ''}">Confiança: ${x.conf.n} → ${x.conf2}</p>` : ''}` }),
    summary: (st) => (st.list.length ? `Ensaio de Conversa (DESC): ${st.list.length} roteiro(s).\n${st.list.map((x) => `• ${x.quem.x}\n  Roteiro: “${script(x)}”\n  Ensaios: ${x.ens || 0} · Confiança: ${x.conf.n}/10${x.conf2 != null ? ` → ${x.conf2}/10` : ''}`).join('\n')}` : ''),
  };

  // ======================================================================
  // Detetive das Distorções
  // ======================================================================
  const DIST = {
    tudo: ['Tudo ou nada', 'Ver as coisas em extremos, sem meio-termo.'],
    catastrofe: ['Catastrofização', 'Esperar o pior e achar que não vai dar conta.'],
    leitura: ['Leitura mental', 'Ter certeza do que os outros estão pensando.'],
    futuro: ['Previsão do futuro', 'Prever que vai dar errado, como se fosse fato.'],
    generaliza: ['Generalização', 'Um acontecimento vira “sempre”, “nunca”, “tudo”, “ninguém”.'],
    filtro: ['Filtro negativo', 'Só enxergar o que deu errado e ignorar o que deu certo.'],
    deveria: ['Regras rígidas (“deveria”)', 'Cobranças de “tenho que”, “não posso”, “deveria” sobre si e os outros.'],
    rotulo: ['Rotulação', 'Dar um rótulo para a pessoa inteira por causa de um comportamento.'],
    personaliza: ['Personalização', 'Tomar para si a culpa de algo que não depende só de você.'],
    emocional: ['Raciocínio emocional', 'Achar que, se eu sinto, então é verdade.'],
  };
  const FRASES = [
    ['tudo', 'Se eu não tirar nota máxima, fui um fracasso completo.'], ['tudo', 'Ou a festa sai perfeita ou nem vale a pena fazer.'], ['tudo', 'Comi um doce, então a dieta do dia já está perdida.'],
    ['catastrofe', 'Essa dor de cabeça só pode ser uma doença grave.'], ['catastrofe', 'Se eu gaguejar na reunião, minha carreira acaba.'], ['catastrofe', 'Meu filho não atendeu o celular; com certeza aconteceu uma tragédia.'],
    ['leitura', 'Ela olhou para o relógio; deve estar me achando chato.'], ['leitura', 'Todo mundo percebeu que eu estava nervoso e me achou ridículo.'], ['leitura', 'Ele não respondeu minha mensagem porque está bravo comigo.'],
    ['futuro', 'Nem vou me inscrever: eles nunca vão me chamar.'], ['futuro', 'Essa viagem vai dar errado, eu tenho certeza.'], ['futuro', 'Vou ficar sozinho pelo resto da vida.'],
    ['generaliza', 'Levei um fora; ninguém nunca vai gostar de mim.'], ['generaliza', 'O ônibus atrasou de novo. Nada dá certo para mim.'], ['generaliza', 'Fui mal em uma prova; eu sempre me dou mal em tudo.'],
    ['filtro', 'Recebi cinco elogios e uma crítica, e só consigo pensar na crítica.'], ['filtro', 'A viagem foi ótima, mas o barulho do hotel estragou tudo.'], ['filtro', 'Elogiaram a apresentação, mas eu só lembro da parte em que esqueci uma frase.'],
    ['deveria', 'Eu tenho que dar conta de tudo sozinha, sem pedir ajuda.'], ['deveria', 'As pessoas deveriam saber do que eu preciso sem eu falar.'], ['deveria', 'Eu não deveria ficar triste; tenho tudo para ser feliz.'],
    ['rotulo', 'Esqueci o aniversário dele. Sou uma pessoa horrível.'], ['rotulo', 'Ele chegou atrasado: é um irresponsável.'], ['rotulo', 'Não entendi a matéria. Eu sou burro.'],
    ['personaliza', 'Meus pais brigaram; a culpa deve ser minha.'], ['personaliza', 'O time perdeu porque eu estava assistindo.'], ['personaliza', 'Minha amiga está triste; devo ter feito alguma coisa errada.'],
    ['emocional', 'Eu me sinto inútil, então eu sou inútil.'], ['emocional', 'Estou com muito medo de avião, então voar deve ser perigoso.'], ['emocional', 'Me sinto culpado, então devo ter feito algo errado.'],
  ];
  G.distorcoes = {
    options: [{ k: 'qtd', label: 'Quantas frases', type: 'select', choices: [['10', '10 frases'], ['20', '20 frases'], ['30', 'Todas (30)']], def: '10' }],
    init(o = {}) {
      const n = [10, 20, 30].includes(Number(o.qtd)) ? Number(o.qtd) : 10; const keys = Object.keys(DIST);
      const items = shuffle(FRASES).slice(0, n).map(([k, s]) => ({ k, s, op: shuffle([k, ...shuffle(keys.filter((x) => x !== k)).slice(0, 3)]) }));
      return { items, i: 0, ans: [] };
    },
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'ans' && s.i < s.items.length && s.ans[s.i] == null && DIST[a.k]) s.ans[s.i] = a.k;
      else if (a.t === 'next' && s.ans[s.i] != null && s.i < s.items.length) { s.i++; if (s.i >= s.items.length) s.over = true; }
      else return null;
      return s;
    },
    view(st) {
      const ok = st.ans.filter((k, j) => k === st.items[j].k).length;
      if (st.over) return `<div class="ad"><p class="ad-big">🕵️ Você analisou ${st.items.length} frases e acertou ${ok}.</p><p class="ad-intro">Mais importante que acertar o nome é perceber o padrão quando ele aparece no seu dia a dia. Quais dessas armadilhas você reconhece em você?</p>
        <ul class="ad-list">${st.items.map((x, j) => `<li>${st.ans[j] === x.k ? '✅' : '🔸'} “${esc(x.s)}” — <b>${esc(DIST[x.k][0])}</b></li>`).join('')}</ul></div>`;
      const x = st.items[st.i]; const an = st.ans[st.i];
      return `<div class="ad"><p class="ad-prog">Frase ${st.i + 1} de ${st.items.length} · acertos ${ok}</p>
        <blockquote class="ad-quote">“${esc(x.s)}”</blockquote><p class="ad-q">Que armadilha do pensamento aparece aqui?</p>
        <div class="ad-opts">${x.op.map((k) => `<button type="button" class="ad-opt${an ? (k === x.k ? ' right' : k === an ? ' wrong' : ' off') : ''}" ${an ? 'disabled' : `data-a="${A({ t: 'ans', k })}"`}><b>${esc(DIST[k][0])}</b><small>${esc(DIST[k][1])}</small></button>`).join('')}</div>
        ${an ? `<div class="ad-exp ${an === x.k ? 'ok' : ''}"><p>${an === x.k ? 'Isso mesmo!' : 'Quase.'} É <b>${esc(DIST[x.k][0])}</b>: ${esc(DIST[x.k][1].toLowerCase())}</p><p>Como ficaria esse pensamento de um jeito mais equilibrado?</p></div>
          <p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'next' })}">${st.i + 1 < st.items.length ? 'Próxima frase' : 'Ver resultado'}</button></p>` : ''}</div>`;
    },
    summary: (st) => { const done = st.ans.length; if (!done) return ''; const ok = st.ans.filter((k, j) => k === st.items[j].k).length;
      const miss = st.ans.map((k, j) => (k !== st.items[j].k ? DIST[st.items[j].k][0] : null)).filter(Boolean);
      return `Detetive das Distorções: ${done} frase(s), ${ok} acerto(s).${miss.length ? `\nConfundiu: ${[...new Set(miss)].join(', ')}.` : ''}`; },
  };

  // ======================================================================
  // Balança da Decisão
  // ======================================================================
  const QD = { pm: ['👍', 'Vantagens de mudar'], cm: ['👎', 'Desvantagens de mudar'], pc: ['👍', 'Vantagens de continuar como está'], cc: ['👎', 'Desvantagens de continuar como está'] };
  const balSvg = (L, R) => {
    const ang = Math.max(-14, Math.min(14, (R - L) * 2)); const rad = ang * Math.PI / 180;
    const end = (s) => [160 + s * 120 * Math.cos(rad), 70 + s * 120 * Math.sin(rad)];
    const pan = ([x, y], lbl, w, c) => `<path d="M${x} ${y}L${x - 46} ${y + 64}M${x} ${y}L${x + 46} ${y + 64}" stroke="#9aa3b2" stroke-width="2"/><path d="M${x - 54} ${y + 64}h108q-8 22-54 22t-54-22z" fill="${c}"/><text x="${x}" y="${y + 112}" text-anchor="middle" font-size="15" font-weight="700" fill="#1f2430">${lbl}</text><text x="${x}" y="${y + 80}" text-anchor="middle" font-size="16" font-weight="800" fill="#fff">${w}</text>`;
    return `<svg class="ad-bal" viewBox="-40 0 400 210" role="img" aria-label="Balança: mudar ${L}, continuar ${R}"><path d="M160 70v120M120 196h80" stroke="#6b7280" stroke-width="6" stroke-linecap="round"/>
      <line x1="${end(-1)[0]}" y1="${end(-1)[1]}" x2="${end(1)[0]}" y2="${end(1)[1]}" stroke="#4b5563" stroke-width="8" stroke-linecap="round"/><circle cx="160" cy="70" r="9" fill="#374151"/>
      ${pan(end(-1), 'Mudar', L, '#22a06b')}${pan(end(1), 'Continuar', R, '#d97706')}</svg>`;
  };
  G.balanca = {
    options: [{ k: 'tema', label: 'Sobre o que é a decisão? (ex.: diminuir a bebida, mudar de emprego)', type: 'text' }],
    init: (o = {}) => ({ tema: T(o.tema, 80), items: [], nid: 1 }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'add') { const x = T(a.x, 120); if (!x || !QD[a.q] || s.items.length >= 40) return null; s.items.push({ id: s.nid++, x, q: a.q, w: num(a.w, 1, 5) }); }
      else if (a.t === 'del') s.items = s.items.filter((x) => x.id !== a.id);
      else if (a.t === 'tema') { s.tema = T(a.tema, 80); }
      else return null;
      return s;
    },
    view(st) {
      const sum = (q) => st.items.filter((x) => x.q === q).reduce((n, x) => n + x.w, 0);
      const L = sum('pm') + sum('cc'); const R = sum('cm') + sum('pc');
      const box = (q) => `<section class="ad-q4 q-${q}"><h4>${QD[q][0]} ${QD[q][1]}</h4><ul>${st.items.filter((x) => x.q === q).map((x) => `<li><span>${esc(x.x)}</span><i class="ad-w" title="peso ${x.w}">${'●'.repeat(x.w)}</i>${X({ t: 'del', id: x.id })}</li>`).join('') || '<li class="ad-empty">—</li>'}</ul></section>`;
      return `<div class="ad">${st.tema ? `<p class="ad-big">⚖️ ${esc(st.tema)}</p>` : `<form class="ad-row-f" data-af="${A({ t: 'tema' })}">${INP('tema', 'Sobre o que é a decisão? (ex.: diminuir a bebida)', 80)}<button class="bq-btn ghost">OK</button></form>`}
        ${balSvg(L, R)}
        <p class="ad-intro">Do lado de <b>mudar</b> pesam as vantagens de mudar e as desvantagens de continuar; do lado de <b>continuar</b>, o contrário. Dê um peso de 1 a 5 a cada item: alguns pesam mais que outros.</p>
        <form class="ad-row-f" data-af="${A({ t: 'add' })}">${INP('x', 'Escreva um item', 120)}${SEL('q', Object.entries(QD).map(([k, v]) => [k, v[1]]), 'pm', 'Onde entra')}${SEL('w', [[1, 'peso 1'], [2, 'peso 2'], [3, 'peso 3'], [4, 'peso 4'], [5, 'peso 5']], 3, 'Peso')}<button class="bq-btn">Colocar</button></form>
        <div class="ad-grid4">${['pm', 'cm', 'pc', 'cc'].map(box).join('')}</div></div>`;
    },
    summary: (st) => { if (!st.items.length) return ''; const of = (q) => st.items.filter((x) => x.q === q).map((x) => `${x.x} (${x.w})`).join('; ') || '—';
      const sum = (q) => st.items.filter((x) => x.q === q).reduce((n, x) => n + x.w, 0);
      return `Balança da Decisão${st.tema ? ` — ${st.tema}` : ''}: mudar ${sum('pm') + sum('cc')} × continuar ${sum('cm') + sum('pc')}.\n• Vantagens de mudar: ${of('pm')}\n• Desvantagens de mudar: ${of('cm')}\n• Vantagens de continuar: ${of('pc')}\n• Desvantagens de continuar: ${of('cc')}`; },
  };

  // ======================================================================
  // Surfando a Onda (intensidade de uma vontade ou emoção ao longo do tempo)
  // ======================================================================
  const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const waveSvg = (pts) => {
    const W = 560; const Hh = 220; const P = 34; const tmax = Math.max(300, ...(pts.map((p) => p.s + 30)));
    const x = (s) => P + (s / tmax) * (W - P - 12); const y = (v) => Hh - 26 - (v / 10) * (Hh - 50);
    const grid = [0, 5, 10].map((v) => `<path d="M${P} ${y(v)}H${W - 12}" stroke="#ece3d6"/><text x="${P - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6b7280">${v}</text>`).join('');
    const mins = Array.from({ length: Math.floor(tmax / 60) + 1 }, (_, m) => `<text x="${x(m * 60)}" y="${Hh - 8}" text-anchor="middle" font-size="11" fill="#6b7280">${m}min</text>`).join('');
    const line = pts.length > 1 ? `<path d="M${pts.map((p) => `${x(p.s).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L')}L${x(pts.at(-1).s).toFixed(1)} ${y(0)}L${x(pts[0].s).toFixed(1)} ${y(0)}Z" fill="#38bdf8" opacity=".18"/><path d="M${pts.map((p) => `${x(p.s).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L')}" fill="none" stroke="#0284c7" stroke-width="3" stroke-linejoin="round"/>` : '';
    return `<svg class="ad-wave" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Gráfico da intensidade ao longo do tempo">${grid}${mins}${line}${pts.map((p) => `<circle cx="${x(p.s).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="5" fill="#0284c7"/>`).join('')}</svg>`;
  };
  let ondaTimer = 0;
  G.onda = {
    init: () => ({ what: '', run: 0, pts: [], end: false }),
    prepare: (st, a) => (a.t === 'mark' ? { ...a, now: Date.now() } : a),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'what') { const w = T(a.what, 80); if (!w) return null; s.what = w; }
      else if (a.t === 'mark' && !s.end && Number.isFinite(a.now)) { if (s.pts.length >= 120) return null; if (!s.run) s.run = a.now; s.pts.push({ s: Math.round((a.now - s.run) / 1000), v: num(a.v, 0, 10) }); }
      else if (a.t === 'stop' && s.run && !s.end) s.end = true;
      else if (a.t === 'undo' && s.pts.length && !s.end) { s.pts.pop(); if (!s.pts.length) s.run = 0; }
      else return null;
      return s;
    },
    view(st) {
      const peak = st.pts.length ? Math.max(...st.pts.map((p) => p.v)) : 0; const last = st.pts.at(-1);
      const btns = Array.from({ length: 11 }, (_, v) => `<button type="button" class="ad-n" style="--h:${200 - v * 18}" data-a="${A({ t: 'mark', v })}">${v}</button>`).join('');
      return `<div class="ad">${st.what ? `<p class="ad-big">🌊 ${esc(st.what)}</p>` : `<form class="ad-row-f" data-af="${A({ t: 'what' })}">${INP('what', 'O que vamos observar? (ex.: vontade de beber, raiva, vontade de checar o celular)', 80)}<button class="bq-btn ghost">OK</button></form>`}
        <p class="ad-intro">Uma vontade ou emoção forte funciona como uma onda: sobe, chega ao pico e desce, mesmo sem você fazer o que ela pede. Respire devagar, observe onde ela aparece no corpo e marque a intensidade de tempos em tempos (por exemplo, a cada minuto).</p>
        ${st.end ? '' : `<p class="ad-q">Quanto está agora? (0 a 10)</p><div class="ad-ns">${btns}</div>`}
        <p class="ad-prog">${st.run ? `⏱️ <span data-ad-clock>${st.end ? mmss((last?.s || 0) * 1000) : '0:00'}</span>` : 'O relógio começa na primeira marcação.'}${st.pts.length ? ` · pico ${peak} · agora ${last.v}` : ''}</p>
        ${waveSvg(st.pts)}
        <p class="bq-row">${st.pts.length && !st.end ? `<button type="button" class="bq-link" data-a="${A({ t: 'undo' })}">desfazer a última marcação</button><button type="button" class="bq-btn ghost" data-a="${A({ t: 'stop' })}">Terminar</button>` : ''}</p>
        ${st.end && st.pts.length > 1 ? `<p class="ad-cmp ${last.v < peak ? 'menos' : ''}">${last.v < peak ? `A onda subiu até ${peak} e desceu para ${last.v}, sem você precisar obedecer a ela. 🌊` : 'A onda ainda estava alta. Tudo bem: o que ajudou a atravessar esse tempo?'}</p>` : ''}</div>`;
    },
    mount(body, st) {
      clearInterval(ondaTimer); if (!st.run || st.end) return;
      const tick = () => { const el = body.querySelector('[data-ad-clock]'); if (!el || !el.isConnected) { clearInterval(ondaTimer); return; } el.textContent = mmss(Date.now() - st.run); };
      tick(); ondaTimer = setInterval(tick, 1000);
    },
    over: (st) => st.end,
    summary: (st) => (st.pts.length ? `Surfando a Onda${st.what ? ` — ${st.what}` : ''}: ${st.pts.length} marcação(ões) em ${mmss((st.pts.at(-1).s) * 1000)} min; começou em ${st.pts[0].v}, pico ${Math.max(...st.pts.map((p) => p.v))}, terminou em ${st.pts.at(-1).v}.\nSequência: ${st.pts.map((p) => `${mmss(p.s * 1000)}=${p.v}`).join(', ')}` : ''),
  };

  // ======================================================================
  // Caixa de Ferramentas da Crise (plano de segurança)
  // ======================================================================
  const CRISE = [
    ['sinais', '⚠️', 'Sinais de que uma crise está chegando', 'Pensamentos, emoções, situações ou comportamentos', ['Ficar isolado(a) no quarto', 'Não conseguir dormir', 'Pensar que sou um peso', 'Beber mais do que o normal', 'Brigar com quem está perto']],
    ['sozinho', '🧘', 'O que eu faço sozinho(a) para me acalmar', 'Coisas que dependem só de mim', ['Respirar devagar, soltando o ar bem lentamente', 'Tomar um banho', 'Ouvir uma música calma', 'Caminhar', 'Segurar gelo na mão', 'Escrever o que estou sentindo']],
    ['distrair', '👥', 'Pessoas e lugares que me ajudam a mudar o foco', 'Sem precisar falar da crise', ['Ligar para um amigo', 'Ir à casa de alguém da família', 'Ir a uma praça, igreja ou lugar movimentado']],
    ['ajuda', '📞', 'Pessoas a quem posso pedir ajuda', 'Nome e telefone', []],
    ['servicos', '🏥', 'Profissionais e serviços', 'Para urgência', []],
    ['seguro', '🔒', 'Como deixar o ambiente mais seguro', 'O que tirar de perto nos momentos difíceis', ['Pedir para alguém guardar os remédios', 'Tirar de perto objetos que possam me machucar', 'Não ficar sozinho(a) nos momentos mais difíceis']],
    ['motivo', '💛', 'O que me faz querer seguir em frente', 'Pessoas, planos, coisas que importam', []],
  ];
  const CRISE_K = Object.fromEntries(CRISE.map((c) => [c[0], c]));
  const crisePrint = (st) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Meu plano de segurança</title><style>body{font:15px/1.5 system-ui,sans-serif;color:#1f2430;max-width:720px;margin:24px auto;padding:0 16px}h1{font-size:22px}h2{font-size:16px;margin:18px 0 4px}ul{margin:0;padding-left:20px}.u{background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:10px 14px;margin-top:18px}</style>
    <h1>🧰 Meu plano de segurança</h1>${CRISE.map(([k, e, t]) => `<h2>${e} ${esc(t)}</h2><ul>${(st.sec[k] || []).map((x) => `<li>${esc(x)}</li>`).join('') || '<li>—</li>'}</ul>`).join('')}
    <p class="u"><b>Em risco imediato:</b> SAMU 192 · Polícia 190 · CVV 188 (24 horas, ligação gratuita, ou chat em cvv.org.br). Ou vá ao pronto-socorro mais próximo.</p></html>`;
  G.crise = {
    init: () => ({ sec: { servicos: ['CVV — 188 (24 horas, ligação gratuita, ou chat em cvv.org.br)', 'SAMU — 192', 'Pronto-socorro mais próximo'] } }),
    reduce(st, a) {
      const s = clone(st); const c = CRISE_K[a.sec]; if (!c) return null;
      if (a.t === 'add') { const x = T(a.txt ?? a[`x_${a.sec}`], 140); const l = (s.sec[a.sec] ||= []); if (!x || l.length >= 15 || l.includes(x)) return null; l.push(x); }
      else if (a.t === 'del' && s.sec[a.sec]?.[a.i] != null) s.sec[a.sec].splice(a.i, 1);
      else return null;
      return s;
    },
    view(st) {
      return `<div class="ad"><p class="ad-intro">Montem juntos o plano para os momentos mais difíceis. Ele funciona de cima para baixo: perceber os sinais, tentar se acalmar, buscar pessoas e, se precisar, pedir ajuda profissional. No fim, salve ou imprima.</p>
        <div class="ad-crise">${CRISE.map(([k, e, t, h, sug]) => { const l = st.sec[k] || [];
          return `<section class="ad-cs"><h4>${e} ${esc(t)}</h4><small>${esc(h)}</small><ul>${l.map((x, i) => `<li><span>${esc(x)}</span>${X({ t: 'del', sec: k, i })}</li>`).join('')}</ul>
            <form class="ad-row-f" data-af="${A({ t: 'add', sec: k })}">${INP(`x_${k}`, k === 'ajuda' ? 'Nome e telefone' : 'Escrever…', 140)}<button class="bq-btn ghost">+</button></form>
            ${sug.filter((x) => !l.includes(x)).length ? `<p class="ad-sug">${sug.filter((x) => !l.includes(x)).map((x) => `<button type="button" data-a="${A({ t: 'add', sec: k, txt: x })}">+ ${esc(x)}</button>`).join('')}</p>` : ''}</section>`; }).join('')}</div>
        <p class="ad-urg"><b>Em risco imediato:</b> SAMU 192 · Polícia 190 · CVV 188 (24 horas). Não espere a próxima sessão.</p>
        <p class="bq-row"><button type="button" class="bq-btn ghost" data-ad-print>🖨️ Salvar ou imprimir o plano</button></p></div>`;
    },
    mount(body, st) {
      body.querySelector('[data-ad-print]')?.addEventListener('click', () => {
        const w = window.open('', '_blank'); if (!w) return;
        w.document.write(crisePrint(st)); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
      });
    },
    summary: (st) => { const ks = CRISE.filter(([k]) => (st.sec[k] || []).length && k !== 'servicos'); if (!ks.length) return '';
      return `Caixa de Ferramentas da Crise (plano de segurança):\n${CRISE.filter(([k]) => (st.sec[k] || []).length).map(([k, , t]) => `• ${t}: ${st.sec[k].join('; ')}`).join('\n')}`; },
  };

  // ======================================================================
  // Folhas no Rio (desfusão, ACT)
  // ======================================================================
  const leafEl = (l, speed) => `<div class="ad-leaf" style="--y:${12 + ((l.id * 37) % 58)}%;--d:${speed}s"><span>🍃</span><p>${esc(l.x)}</p></div>`;
  G.folhas = {
    options: [{ k: 'vel', label: 'Velocidade do rio', type: 'select', choices: [['18', 'Devagar'], ['12', 'Normal'], ['26', 'Bem devagar']], def: '18' }],
    init: (o = {}) => ({ leaves: [], nid: 1, vel: [12, 18, 26].includes(Number(o.vel)) ? Number(o.vel) : 18 }),
    reduce(st, a) {
      if (a.t !== 'add') return null;
      const x = T(a.x, 90); if (!x || st.leaves.length >= 80) return null;
      const s = clone(st); s.leaves.push({ id: s.nid++, x }); return s;
    },
    view(st) {
      return `<div class="ad"><p class="ad-intro">Imagine que você está sentado(a) na beira de um rio calmo. Cada pensamento que aparecer, escreva e coloque numa folha. Observe a folha descer o rio, sem empurrar e sem segurar. Se o mesmo pensamento voltar, tudo bem: coloque de novo.</p>
        <div class="ad-river" data-ad-river aria-live="polite"></div>
        <form class="ad-row-f" data-af="${A({ t: 'add' })}">${INP('x', 'Um pensamento que apareceu agora…', 90)}<button class="bq-btn">Colocar na folha 🍃</button></form>
        <p class="ad-prog" data-ad-count>${st.leaves.length ? `${st.leaves.length} pensamento(s) já passaram pelo rio.` : 'Nenhuma folha ainda.'}</p></div>`;
    },
    patch(root, st, a) {
      if (a.t !== 'add') return false;
      const river = root.querySelector('[data-ad-river]'); if (!river) return false;
      const l = st.leaves.at(-1); river.insertAdjacentHTML('beforeend', leafEl(l, st.vel));
      const el = river.lastElementChild; el.addEventListener('animationend', () => el.remove());
      const c = root.querySelector('[data-ad-count]'); if (c) c.textContent = `${st.leaves.length} pensamento(s) já passaram pelo rio.`;
      return true;
    },
    summary: (st) => (st.leaves.length ? `Folhas no Rio: ${st.leaves.length} pensamento(s) observados.\n${st.leaves.map((l) => `• ${l.x}`).join('\n')}` : ''),
  };

  // ======================================================================
  // Classificação de Valores
  // ======================================================================
  const VAL = [['Amor', 'Dar e receber afeto'], ['Família', 'Estar perto e cuidar dos meus'], ['Amizade', 'Ter amigos e estar com eles'], ['Saúde', 'Cuidar do corpo e da mente'],
    ['Liberdade', 'Fazer as minhas próprias escolhas'], ['Segurança', 'Sentir que estou protegido(a)'], ['Aventura', 'Viver coisas novas e emocionantes'], ['Criatividade', 'Criar, inventar, me expressar'],
    ['Aprender', 'Conhecer e entender coisas novas'], ['Honestidade', 'Ser verdadeiro(a) comigo e com os outros'], ['Justiça', 'Tratar e ser tratado(a) de forma justa'], ['Gentileza', 'Ser bom(boa) com as pessoas'],
    ['Espiritualidade', 'Fé, sentido maior ou conexão com algo além de mim'], ['Natureza', 'Estar em contato com a natureza e cuidar dela'], ['Humor', 'Rir e levar a vida com leveza'], ['Coragem', 'Enfrentar o que dá medo'],
    ['Independência', 'Resolver as coisas por conta própria'], ['Reconhecimento', 'Ter o meu esforço valorizado'], ['Ajudar', 'Contribuir para a vida dos outros'], ['Estabilidade financeira', 'Ter dinheiro suficiente, com tranquilidade'],
    ['Arte e beleza', 'Apreciar música, arte e coisas belas'], ['Paz', 'Ter calma e tranquilidade'], ['Lealdade', 'Ser fiel a quem eu gosto'], ['Respeito', 'Respeitar e ser respeitado(a)'],
    ['Crescimento', 'Evoluir como pessoa'], ['Diversão', 'Brincar, jogar e aproveitar'], ['Competência', 'Fazer bem o que eu faço'], ['Autocuidado', 'Olhar para as minhas necessidades'],
    ['Pertencer', 'Fazer parte de um grupo ou comunidade'], ['Tradição', 'Manter costumes e raízes']];
  const BIN = { m: '⭐ Muito importante', i: 'Importante', p: 'Pouco importante' };
  G.valores = {
    init: () => ({ order: shuffle(VAL.map((_, i) => i)), pos: 0, bin: {}, top: [], live: {}, phase: 'sort' }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'put' && s.phase === 'sort' && BIN[a.b] && s.pos < s.order.length) { s.bin[s.order[s.pos]] = a.b; s.pos++; if (s.pos >= s.order.length) s.phase = 'top'; }
      else if (a.t === 'back' && s.pos > 0 && s.phase !== 'live') { s.phase = 'sort'; s.pos--; delete s.bin[s.order[s.pos]]; s.top = []; }
      else if (a.t === 'top' && s.phase === 'top' && s.bin[a.k] && s.bin[a.k] !== 'p') { const i = s.top.indexOf(a.k); if (i >= 0) s.top.splice(i, 1); else if (s.top.length < 5) s.top.push(a.k); else return null; }
      else if (a.t === 'done' && s.phase === 'top' && s.top.length) s.phase = 'live';
      else if (a.t === 'edit' && s.phase === 'live') s.phase = 'top';
      else if (a.t === 'live' && s.phase === 'live' && s.top.includes(a.k)) s.live[a.k] = num(a.n, 0, 10);
      else return null;
      return s;
    },
    view(st) {
      if (st.phase === 'sort') { const v = VAL[st.order[st.pos]];
        return `<div class="ad"><p class="ad-prog">Valor ${st.pos + 1} de ${VAL.length}</p>
          <div class="ad-val"><b>${esc(v[0])}</b><span>${esc(v[1])}</span></div><p class="ad-q">Para a minha vida, isso é…</p>
          <div class="ad-opts three">${Object.entries(BIN).map(([b, l]) => `<button type="button" class="ad-opt" data-a="${A({ t: 'put', b })}"><b>${esc(l)}</b></button>`).join('')}</div>
          <p class="bq-row">${st.pos ? `<button type="button" class="bq-link" data-a="${A({ t: 'back' })}">voltar ao anterior</button>` : ''}</p></div>`; }
      const cand = Object.keys(st.bin).filter((k) => st.bin[k] === 'm').map(Number); const pool = cand.length >= 5 ? cand : [...cand, ...Object.keys(st.bin).filter((k) => st.bin[k] === 'i').map(Number)];
      if (st.phase === 'top') return `<div class="ad"><p class="ad-q">Escolha até 5 valores que mais importam para você agora (${st.top.length}/5)</p>
        <div class="ad-chips">${pool.map((k) => `<button type="button" class="ad-chip${st.top.includes(k) ? ' on' : ''}" data-a="${A({ t: 'top', k })}" title="${esc(VAL[k][1])}">${st.bin[k] === 'm' ? '⭐ ' : ''}${esc(VAL[k][0])}</button>`).join('')}</div>
        <p class="bq-row"><button type="button" class="bq-link" data-a="${A({ t: 'back' })}">voltar à classificação</button><button type="button" class="bq-btn" data-a="${A({ t: 'done' })}" ${st.top.length ? '' : 'disabled'}>Pronto</button></p></div>`;
      return `<div class="ad"><p class="ad-q">Meus valores principais. Quanto eu tenho vivido cada um, de 0 a 10?</p>
        ${st.top.map((k) => `<div class="ad-live"><div><b>${esc(VAL[k][0])}</b><small>${esc(VAL[k][1])}</small></div><div class="ad-ns sm">${Array.from({ length: 11 }, (_, n) => `<button type="button" class="ad-n${st.live[k] === n ? ' on' : ''}" data-a="${A({ t: 'live', k, n })}">${n}</button>`).join('')}</div></div>`).join('')}
        <p class="ad-intro">Valores com nota baixa podem virar metas pequenas: o que você pode fazer nesta semana que tenha a ver com esse valor?</p>
        <p class="bq-row"><button type="button" class="bq-link" data-a="${A({ t: 'edit' })}">trocar os valores escolhidos</button></p></div>`;
    },
    summary: (st) => { if (!st.pos) return ''; const of = (b) => Object.keys(st.bin).filter((k) => st.bin[k] === b).map((k) => VAL[k][0]).join(', ') || '—';
      return `Classificação de Valores (${st.pos} de ${VAL.length} classificados):\n• Muito importantes: ${of('m')}\n• Importantes: ${of('i')}${st.top.length ? `\n• Principais: ${st.top.map((k) => `${VAL[k][0]}${st.live[k] != null ? ` (vivendo ${st.live[k]}/10)` : ''}`).join(', ')}` : ''}`; },
  };

  // ======================================================================
  // Roda da Vida
  // ======================================================================
  const AREAS = [['Saúde física', '#ef4444'], ['Saúde emocional', '#f97316'], ['Família', '#eab308'], ['Vida amorosa', '#ec4899'], ['Amizades', '#22c55e'], ['Trabalho/estudos', '#06b6d4'], ['Dinheiro', '#3b82f6'], ['Lazer', '#a855f7']];
  const wheel = (st) => {
    const C = 170; const R0 = 18; const DR = 13.5; const n = AREAS.length; const sz = (2 * Math.PI) / n;
    const P = (r, a) => `${(C + r * Math.cos(a - Math.PI / 2)).toFixed(1)} ${(C + r * Math.sin(a - Math.PI / 2)).toFixed(1)}`;
    const seg = (r0, r1, a0, a1) => `M${P(r0, a0)}L${P(r1, a0)}A${r1} ${r1} 0 0 1 ${P(r1, a1)}L${P(r0, a1)}A${r0} ${r0} 0 0 0 ${P(r0, a0)}Z`;
    let out = '';
    AREAS.forEach(([nm, c], i) => { const a0 = i * sz + 0.015; const a1 = (i + 1) * sz - 0.015; const v = st.now[i] ?? 0;
      for (let k = 1; k <= 10; k++) out += `<path d="${seg(R0 + (k - 1) * DR, R0 + k * DR - 1, a0, a1)}" fill="${k <= v ? c : '#f1ece4'}" opacity="${k <= v ? 0.35 + k * 0.065 : 1}" data-a="${A({ t: 'set', i, n: k })}" style="cursor:pointer"><title>${esc(nm)}: ${k}</title></path>`;
      const am = (a0 + a1) / 2; const [lx, ly] = P(R0 + 10 * DR + 18, am).split(' ').map(Number);
      out += `<text x="${lx}" y="${ly}" text-anchor="${lx > C + 8 ? 'start' : lx < C - 8 ? 'end' : 'middle'}" dominant-baseline="middle" font-size="14" font-weight="700" fill="#1f2430">${esc(nm)} ${st.now[i] ?? '–'}</text>`;
    });
    const goal = AREAS.map((_, i) => (st.goal[i] != null ? P(R0 + st.goal[i] * DR, (i + 0.5) * sz) : null));
    if (goal.every(Boolean)) out += `<path d="M${goal.join('L')}Z" fill="none" stroke="#1f2430" stroke-width="2.5" stroke-dasharray="6 5"/>`;
    goal.forEach((g) => { if (g) { const [x, y] = g.split(' '); out += `<circle cx="${x}" cy="${y}" r="4" fill="#1f2430"/>`; } });
    return `<svg class="ad-roda" viewBox="-130 -12 600 364" role="img" aria-label="Roda da Vida">${out}<circle cx="${C}" cy="${C}" r="${R0 - 3}" fill="#fff"/></svg>`;
  };
  G.roda = {
    init: () => ({ now: {}, goal: {}, layer: 'now' }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'set' && AREAS[a.i]) { const n = num(a.n, 0, 10); if (s.layer === 'now') s.now[a.i] = n; else s.goal[a.i] = n; }
      else if (a.t === 'layer' && ['now', 'goal'].includes(a.l)) s.layer = a.l;
      else return null;
      return s;
    },
    view(st) {
      const lay = (l, t) => `<button type="button" class="ad-tab${st.layer === l ? ' on' : ''}" data-a="${A({ t: 'layer', l })}">${t}</button>`;
      const rows = AREAS.map(([nm, c], i) => `<div class="ad-rrow"><span style="--c:${c}">${esc(nm)}</span><div class="ad-ns sm">${Array.from({ length: 11 }, (_, n) => `<button type="button" class="ad-n${(st.layer === 'now' ? st.now[i] : st.goal[i]) === n ? ' on' : ''}" data-a="${A({ t: 'set', i, n })}">${n}</button>`).join('')}</div></div>`).join('');
      return `<div class="ad"><p class="ad-intro">Dê uma nota de 0 a 10 para a sua satisfação com cada área, tocando nos anéis da roda ou nos números. Depois marque a meta para daqui a alguns meses: ela aparece como a linha tracejada.</p>
        <p class="ad-tabs">${lay('now', '📍 Como está hoje')}${lay('goal', '🎯 Minha meta')}</p>${wheel(st)}
        <details class="ad-det"><summary>Marcar pelos números (${st.layer === 'now' ? 'hoje' : 'meta'})</summary>${rows}</details></div>`;
    },
    summary: (st) => (Object.keys(st.now).length || Object.keys(st.goal).length ? `Roda da Vida:\n${AREAS.map(([nm], i) => `• ${nm}: ${st.now[i] ?? '–'}${st.goal[i] != null ? ` (meta ${st.goal[i]})` : ''}`).join('\n')}` : ''),
  };

  // ======================================================================
  // Escada de Exposição
  // ======================================================================
  G.escada = {
    init: () => ({ items: [], nid: 1 }),
    reduce(st, a) {
      const s = clone(st); const it = s.items.find((x) => x.id === a.id);
      if (a.t === 'add') { const x = T(a.x, 120); if (!x || s.items.length >= 15) return null; s.items.push({ id: s.nid++, x, u: num(a.u, 0, 100), done: false }); }
      else if (a.t === 'del' && it) s.items = s.items.filter((y) => y !== it);
      else if (a.t === 'done' && it) { it.done = !it.done; if (!it.done) delete it.after; }
      else if (a.t === 'after' && it && it.done) it.after = num(a[`af_${a.id}`], 0, 100);
      else return null;
      return s;
    },
    view(st) {
      const l = st.items.slice().sort((a, b) => b.u - a.u); const nn = l.length;
      return `<div class="ad"><p class="ad-intro">Liste situações que você evita por medo ou ansiedade e dê uma nota de 0 a 100 para o quanto cada uma assusta. A escada se monta sozinha, da mais leve (embaixo) para a mais difícil (em cima). A ideia é subir um degrau de cada vez, ficando na situação até a ansiedade baixar.</p>
        <form class="ad-row-f" data-af="${A({ t: 'add' })}">${INP('x', 'Situação (ex.: pedir informação a um desconhecido)', 120)}<label class="ad-lbl">Medo ${SEL('u', range(0, 100, 10), 50)}</label><button class="bq-btn">Colocar</button></form>
        <ol class="ad-esc">${l.map((x, j) => `<li class="${x.done ? 'done' : ''}" style="--k:${nn - 1 - j};--u:${x.u}"><span class="ad-u">${x.u}</span><div><b>${esc(x.x)}</b>
          ${x.done ? (x.after != null ? `<small>Enfrentei ✓ · na hora: ${x.after}</small>` : `<form class="ad-mini" data-af="${A({ t: 'after', id: x.id })}"><label>Quanto foi na hora? ${SEL(`af_${x.id}`, range(0, 100, 10), x.u)}</label><button class="bq-btn ghost">Guardar</button></form>`) : ''}</div>
          <button type="button" class="ad-done" data-a="${A({ t: 'done', id: x.id })}">${x.done ? '↺' : 'Enfrentei ✓'}</button>${X({ t: 'del', id: x.id })}</li>`).join('') || '<li class="ad-empty">A escada aparece aqui.</li>'}</ol></div>`;
    },
    summary: (st) => (st.items.length ? `Escada de Exposição (${st.items.filter((x) => x.done).length} de ${st.items.length} degraus enfrentados):\n${st.items.slice().sort((a, b) => a.u - b.u).map((x) => `• ${x.u} — ${x.x}${x.done ? ` ✓${x.after != null ? ` (na hora: ${x.after})` : ''}` : ''}`).join('\n')}` : ''),
  };

  // ======================================================================
  // Mapa de Vínculos (ecomapa)
  // ======================================================================
  const TP = { forte: ['Apoio forte', '#16a34a', 6, ''], apoio: ['Apoio', '#22c55e', 3, ''], neutro: ['Neutro', '#9ca3af', 2, '2 5'], amb: ['Ambivalente', '#f59e0b', 3, '8 5'], conflito: ['Conflito', '#dc2626', 3, '3 4'], rompido: ['Rompido', '#7f1d1d', 2, '14 8'] };
  const GRP = { familia: '👪', par: '💞', amigos: '🤝', trabalho: '💼', saude: '🩺', comunidade: '🏘️', pet: '🐾' };
  const GRP_L = { familia: 'Família', par: 'Parceiro(a)', amigos: 'Amigos', trabalho: 'Trabalho ou escola', saude: 'Saúde', comunidade: 'Comunidade ou fé', pet: 'Animal de estimação' };
  const RING_L = { 1: 'Bem perto', 2: 'Perto', 3: 'Mais longe' };
  const ecoSvg = (st, me) => {
    const C = 190; const RR = { 1: 70, 2: 120, 3: 168 }; let out = '';
    out += [3, 2, 1].map((r) => `<circle cx="${C}" cy="${C}" r="${RR[r] + 22}" fill="${r === 1 ? '#f0fdf4' : r === 2 ? '#f7fbf3' : '#fbfaf6'}" stroke="#e5e0d6"/>`).join('');
    const nodes = [];
    [1, 2, 3].forEach((r) => { const l = st.people.filter((p) => p.r === r); l.forEach((p, j) => { const a = (j / l.length) * 2 * Math.PI + r * 0.6 - Math.PI / 2; nodes.push([p, C + RR[r] * Math.cos(a), C + RR[r] * Math.sin(a)]); }); });
    out += nodes.map(([p, x, y]) => { const t = TP[p.tp] || TP.apoio; return `<line x1="${C}" y1="${C}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${t[1]}" stroke-width="${t[2]}" ${t[3] ? `stroke-dasharray="${t[3]}"` : ''} stroke-linecap="round"/>`; }).join('');
    out += `<circle cx="${C}" cy="${C}" r="28" fill="#6c5ce7"/><text x="${C}" y="${C + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">${esc(me)}</text>`;
    out += nodes.map(([p, x, y]) => `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="19" fill="#fff" stroke="${(TP[p.tp] || TP.apoio)[1]}" stroke-width="2.5"/><text x="${x.toFixed(1)}" y="${(y + 6).toFixed(1)}" text-anchor="middle" font-size="17">${GRP[p.g] || '🙂'}</text><text x="${x.toFixed(1)}" y="${(y + 33).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#1f2430" paint-order="stroke" stroke="#fff" stroke-width="4">${esc(p.nm)}</text></g>`).join('');
    return `<svg class="ad-eco" viewBox="-10 -10 400 400" role="img" aria-label="Mapa de vínculos">${out}</svg>`;
  };
  G.vinculos = {
    init: () => ({ people: [], nid: 1 }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'add') { const nm = T(a.nm, 24); if (!nm || s.people.length >= 24 || !TP[a.tp] || !GRP[a.g]) return null; s.people.push({ id: s.nid++, nm, r: num(a.r, 1, 3), tp: a.tp, g: a.g }); }
      else if (a.t === 'del') s.people = s.people.filter((p) => p.id !== a.id);
      else return null;
      return s;
    },
    view(st) {
      return `<div class="ad"><p class="ad-intro">Coloque no mapa as pessoas, grupos e serviços da sua vida: quanto mais perto do centro, mais próximo(a). A linha mostra como é a relação.</p>
        <form class="ad-row-f wrap" data-af="${A({ t: 'add' })}">${INP('nm', 'Nome ou grupo', 24)}${SEL('g', Object.entries(GRP_L).map(([k, l]) => [k, `${GRP[k]} ${l}`]), 'familia', 'Tipo')}${SEL('r', Object.entries(RING_L), 2, 'Proximidade')}${SEL('tp', Object.entries(TP).map(([k, v]) => [k, v[0]]), 'apoio', 'Relação')}<button class="bq-btn">Colocar</button></form>
        ${ecoSvg(st, 'Eu')}
        <p class="ad-leg">${Object.values(TP).map(([l, c, w, d]) => `<span><svg width="34" height="10"><line x1="2" y1="5" x2="32" y2="5" stroke="${c}" stroke-width="${Math.min(w, 5)}" ${d ? `stroke-dasharray="${d}"` : ''}/></svg>${l}</span>`).join('')}</p>
        ${st.people.length ? `<p class="ad-chips">${st.people.map((p) => `<span class="ad-chip">${GRP[p.g]} ${esc(p.nm)} <button type="button" class="ad-x in" aria-label="Tirar ${esc(p.nm)}" data-a="${A({ t: 'del', id: p.id })}">×</button></span>`).join('')}</p>` : ''}</div>`;
    },
    summary: (st) => (st.people.length ? `Mapa de Vínculos:\n${[1, 2, 3].map((r) => { const l = st.people.filter((p) => p.r === r); return l.length ? `• ${RING_L[r]}: ${l.map((p) => `${p.nm} (${GRP_L[p.g]}; ${TP[p.tp][0].toLowerCase()})`).join(', ')}` : ''; }).filter(Boolean).join('\n')}` : ''),
  };

  // ======================================================================
  // Desafio das Perguntas (quebra-gelo para adolescentes e adultos, por turno)
  // ======================================================================
  const TEMAS = {
    leve: ['🎈', 'Leve', '#22c55e', ['Qual música você poderia ouvir mil vezes sem enjoar?', 'Se pudesse jantar com qualquer pessoa, viva ou não, quem seria?', 'Qual comida te deixa feliz na hora?', 'Que série, filme ou livro você recomendaria para todo mundo?', 'Se ganhasse um dia de folga surpresa amanhã, o que faria?', 'Qual aplicativo você mais usa? E o que faz nele?', 'Que lugar do mundo você gostaria de conhecer?', 'Qual é a habilidade inútil de que você mais se orgulha?', 'Se a sua vida fosse um filme, qual seria o gênero?', 'Que emoji resume a sua semana?']],
    eu: ['🙂', 'Sobre mim', '#3b82f6', ['O que as pessoas costumam errar sobre você na primeira impressão?', 'Do que você se orgulha e quase nunca conta?', 'Em que você é diferente de quando tinha 10 anos?', 'Qual é o seu jeito de mostrar que gosta de alguém?', 'O que te tira do sério com mais facilidade?', 'Em que momento do dia você se sente mais você?', 'Que elogio já te marcou?', 'Qual hábito seu você gostaria de mudar?', 'O que te dá energia e o que te cansa?', 'Que conselho você daria para você de um ano atrás?']],
    pessoas: ['🤝', 'Pessoas', '#f59e0b', ['Quem é a pessoa que mais te entende hoje?', 'O que você mais valoriza numa amizade?', 'Você prefere poucos amigos próximos ou muitos conhecidos? Por quê?', 'Como você costuma agir depois de uma briga?', 'Com quem você gostaria de ter mais contato?', 'Que pessoa te ensinou algo importante sem perceber?', 'O que é difícil de falar com as pessoas da sua casa?', 'Como você sabe que pode confiar em alguém?', 'Você já se afastou de alguém que te fazia mal? Como foi?', 'Que pessoa você gostaria de agradecer? Por quê?']],
    futuro: ['🚀', 'Futuro', '#8b5cf6', ['Onde você se imagina daqui a cinco anos?', 'Que sonho você ainda não contou para quase ninguém?', 'O que você quer aprender nos próximos meses?', 'Que medo aparece quando você pensa no futuro?', 'Qual seria um trabalho dos sonhos para você?', 'Que tipo de pessoa você quer se tornar?', 'O que precisa acontecer para este ser um bom ano?', 'Que pequeno passo você pode dar esta semana em direção a algo que quer?', 'Se dinheiro não fosse problema, o que faria da vida?', 'O que você quer manter igual, aconteça o que acontecer?']],
    ese: ['🤔', 'E se…?', '#06b6d4', ['E se você pudesse apagar uma lembrança: apagaria? Qual?', 'E se você pudesse ler pensamentos por um dia: usaria? Com quem?', 'E se tivesse que viver um mês sem celular: o que mudaria?', 'E se pudesse voltar no tempo e mudar uma decisão?', 'E se acordasse amanhã sem nenhum medo: o que faria primeiro?', 'E se todo mundo pudesse ouvir o que você pensa por uma hora?', 'E se tivesse que escolher entre ser muito famoso ou muito tranquilo?', 'E se pudesse trocar de vida com alguém por uma semana?', 'E se pudesse falar com o seu eu do futuro: o que perguntaria?', 'E se tivesse um dia inteiro só para você, sem nenhuma obrigação?']],
    fundo: ['🌌', 'Mais fundo', '#e11d48', ['O que tem pesado no seu coração ultimamente?', 'Quando foi a última vez que você chorou? O que estava acontecendo?', 'Do que você sente falta?', 'O que você gostaria que alguém percebesse em você sem você precisar falar?', 'Que pensamento sobre você mesmo(a) aparece quando as coisas dão errado?', 'Em que momento você se sentiu realmente sozinho(a)?', 'O que te ajuda a continuar nos dias difíceis?', 'Existe algo que você nunca contou e gostaria de contar um dia?', 'O que você precisaria ouvir hoje?', 'O que você perdoaria em você mesmo(a), se pudesse?']],
  };
  const NIVEL = { todas: Object.keys(TEMAS), leves: ['leve', 'eu', 'ese', 'futuro'], fundo: ['eu', 'pessoas', 'futuro', 'fundo'] };
  const NIVEL_L = { todas: 'Todos os temas', leves: 'Mais leves (bom para começar)', fundo: 'Mais profundas' };
  G.desafio = {
    turn: true,
    options: [{ k: 'nivel', label: 'Perguntas', type: 'select', choices: Object.entries(NIVEL_L), def: 'todas' }],
    init: (o = {}) => ({ nivel: NIVEL[o.nivel] ? o.nivel : 'todas', used: [], cur: null, turn: 'C', hist: [], skips: 0 }),
    prepare(st, a) {
      if (a.t !== 'draw' && a.t !== 'skip') return a;
      const all = NIVEL[st.nivel].flatMap((k) => TEMAS[k][3].map((_, i) => `${k}.${i}`)).filter((x) => !st.used.includes(x));
      return { ...a, q: all.length ? all[rnd(all.length)] : null };
    },
    reduce(st, a, by) {
      if ((a.t !== 'draw' && a.t !== 'skip') || by !== st.turn || !a.q) return null;
      const [k, i] = String(a.q).split('.'); if (!TEMAS[k]?.[3][+i] || st.used.includes(a.q)) return null;
      if (a.t === 'skip' && !st.cur) return null;
      const s = clone(st); s.used.push(a.q);
      if (a.t === 'skip') { s.skips++; s.hist.pop(); } else if (st.cur) s.turn = st.turn === 'C' ? 'T' : 'C';
      s.cur = { q: a.q, by: s.turn }; s.hist.push(s.cur);
      return s;
    },
    view(st, ctx) {
      const q = st.cur ? st.cur.q.split('.') : null; const tm = q ? TEMAS[q[0]] : null;
      const left = NIVEL[st.nivel].reduce((n, k) => n + TEMAS[k][3].length, 0) - st.used.length;
      return `<div class="ad"><div class="ad-temas">${NIVEL[st.nivel].map((k) => `<span style="--c:${TEMAS[k][2]}" class="${q && q[0] === k ? 'on' : ''}">${TEMAS[k][0]} ${TEMAS[k][1]}</span>`).join('')}</div>
        <div class="ad-qcard${tm ? ' up' : ''}" style="--c:${tm ? tm[2] : '#9ca3af'}">${tm ? `<small>${tm[0]} ${tm[1]} · para ${whoA(ctx, st.cur.by)}</small><p>${esc(tm[3][+q[1]])}</p>` : '<p>⏱️</p><small>Sorteie a primeira pergunta</small>'}</div>
        <p class="bq-row">${left ? `${st.cur ? `<button type="button" class="bq-btn ghost" data-a="${A({ t: 'skip' })}">Trocar a pergunta</button>` : ''}<button type="button" class="bq-btn" data-a="${A({ t: 'draw' })}">${st.cur ? 'Respondi! Próxima' : 'Sortear pergunta'}</button>` : '<b>Acabaram as perguntas! 🎉</b>'}</p>
        <p class="bq-muted">Cada um responde na sua vez. Vale trocar a pergunta se não quiser responder.</p></div>`;
    },
    summary: (st, ctx) => (st.hist.length ? `Desafio das Perguntas: ${st.hist.length} pergunta(s)${st.skips ? `, ${st.skips} trocada(s)` : ''}.\n${st.hist.map((h) => { const [k, i] = h.q.split('.'); return `• [${TEMAS[k][1]}] ${TEMAS[k][3][+i]} (${whoA(ctx, h.by).replace(/&amp;/g, '&')})`; }).join('\n')}` : ''),
  };

  return G;
});
