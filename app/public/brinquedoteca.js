// Brinquedoteca: jogos terapêuticos para crianças.
// Modos: "pro" (terapeuta na teleconsulta: quem manda no estado do jogo), "pac" (criança na teleconsulta: envia as
// jogadas e recebe o estado) e "local" (consultório ou estudo: as duas pessoas na mesma tela).
// Cada jogo é um "redutor": recebe o estado e uma jogada e devolve o estado novo. O sorteio acontece só do lado da
// terapeuta (prepare), então as duas telas chegam sempre ao mesmo resultado.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnd = (n) => Math.floor(Math.random() * n);
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const other = (p) => (p === 'T' ? 'C' : 'T');
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const A = (o) => esc(JSON.stringify(o));
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

  const EMO = [['feliz', 'Feliz', '😊', '#FDE68A'], ['triste', 'Triste', '😢', '#BFDBFE'], ['bravo', 'Bravo', '😠', '#FECACA'], ['medo', 'Com medo', '😨', '#DDD6FE'],
    ['calmo', 'Calmo', '😌', '#BBF7D0'], ['ansioso', 'Ansioso', '😰', '#C7D2FE'], ['envergonhado', 'Envergonhado', '😳', '#FBCFE8'], ['surpreso', 'Surpreso', '😲', '#FED7AA'],
    ['cansado', 'Cansado', '😴', '#E5E7EB'], ['nojo', 'Com nojo', '🤢', '#D9F99D']];
  const emo = Object.fromEntries(EMO.map(([k, l, e, c]) => [k, { k, l, e, c }]));
  const LVL = ['um pouquinho', 'pouco', 'médio', 'forte', 'muito forte'];


  // ======================================================================
  // Ilustrações (vetor, desenhadas aqui: iguais em qualquer aparelho)
  // ======================================================================
  const FACE_C = { feliz: '#FFC93C', triste: '#6CA8F0', bravo: '#F2675A', medo: '#A88BEB', calmo: '#5CCB8F', ansioso: '#8E9CF5', envergonhado: '#F59BC4', surpreso: '#FFA45B', cansado: '#B8BCC8', nojo: '#A8D86A' };
  const dk = (hex, f = 0.25) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - f))); return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`; };
  const INK = '#2B2340';
  const eye = (x, y, r = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.32}" fill="#fff"/>`;
  const line = (d, w = 3.2) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const cheeks = (o = 0.45) => `<ellipse cx="27" cy="60" rx="7" ry="4.5" fill="#FF7A9C" opacity="${o}"/><ellipse cx="73" cy="60" rx="7" ry="4.5" fill="#FF7A9C" opacity="${o}"/>`;
  const FACES = {
    feliz: () => line('M33 42q5-6 10 0M57 42q5-6 10 0') + `<path d="M32 58q18 20 36 0z" fill="${INK}"/><path d="M40 66q10 6 20 0q-10-3-20 0z" fill="#FF7A9C"/>` + cheeks(0.5),
    triste: () => line('M30 36l12-4M70 36l-12-4', 2.6) + eye(38, 46, 4.6) + eye(62, 46, 4.6) + line('M38 70q12-10 24 0') + '<path d="M66 52q3 6 0 9q-3-3 0-9z" fill="#BFE3FF" stroke="#5B9BE0" stroke-width="1.2"/>',
    bravo: () => line('M29 34l14 7M71 34l-14 7', 3.6) + eye(38, 47, 4.4) + eye(62, 47, 4.4) + line('M37 70q13-8 26 0', 3.6) + '<path d="M78 18l4 6M84 22l-6 2" stroke="#C0392B" stroke-width="2.4" stroke-linecap="round"/>',
    medo: () => line('M30 33q8-6 14-1M70 33q-8-6-14-1', 2.6) + `<circle cx="38" cy="46" r="8" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="62" cy="46" r="8" fill="#fff" stroke="${INK}" stroke-width="2"/>` + eye(38, 47, 3.6) + eye(62, 47, 3.6) + line('M36 70q4-5 7 0t7 0t7 0t7 0', 2.8),
    calmo: () => line('M32 46q6 5 12 0M56 46q6 5 12 0') + line('M38 62q12 9 24 0') + cheeks(0.4),
    ansioso: () => line('M30 34l12 3M70 34l-12 3', 2.6) + eye(38, 46, 4.2) + eye(62, 46, 4.2) + line('M34 67q4-4 8 0t8 0t8 0t8 0', 2.8) + '<path d="M76 30q4 7 0 10q-4-3 0-10z" fill="#BFE3FF" stroke="#5B9BE0" stroke-width="1.2"/>',
    envergonhado: () => eye(42, 47, 4.4) + eye(64, 47, 4.4) + line('M44 64q7 5 14 0', 2.8) + `<ellipse cx="27" cy="59" rx="10" ry="6" fill="#FF5C8A" opacity=".55"/><ellipse cx="74" cy="59" rx="10" ry="6" fill="#FF5C8A" opacity=".55"/>` + line('M24 56l4 4M28 55l4 4M70 56l4 4M74 55l4 4', 1.4),
    surpreso: () => line('M30 30q7-6 13 0M57 30q7-6 13 0', 2.6) + eye(38, 44, 5.4) + eye(62, 44, 5.4) + `<ellipse cx="50" cy="66" rx="7" ry="9" fill="${INK}"/>`,
    cansado: () => line('M31 47h13M56 47h13', 3.2) + line('M33 44q5 3 10 0M57 44q5 3 10 0', 2) + line('M42 66q8-3 16 0', 2.8) + `<text x="70" y="26" font-size="13" font-weight="800" fill="${INK}" font-family="system-ui">z</text><text x="78" y="17" font-size="10" font-weight="800" fill="${INK}" font-family="system-ui">z</text>`,
    nojo: () => line('M31 45l11-3M69 45l-11-3', 3) + line('M33 49q4 2 8 0M59 49q4 2 8 0', 2.4) + line('M36 64q7-5 14 0t14 0', 3) + '<path d="M50 65q3 9 8 4q1-5-8-4z" fill="#FF7A9C"/>',
  };
  // rostinho de uma emoção (rosto redondo com brilho e sombra)
  const face = (k, size) => { const c = FACE_C[k] || '#FFC93C';
    return `<svg class="bq-face" viewBox="0 0 100 100" ${size ? `width="${size}" height="${size}"` : ''} aria-hidden="true"><circle cx="50" cy="54" r="42" fill="${dk(c, 0.18)}"/><circle cx="50" cy="50" r="42" fill="${c}"/><ellipse cx="36" cy="24" rx="14" ry="7" fill="#fff" opacity=".35" transform="rotate(-20 36 24)"/>${(FACES[k] || FACES.feliz)()}</svg>`; };

  // a turma de bichinhos (Jogo da Memória)
  const ANIMAIS = {
    cachorro: () => `<ellipse cx="22" cy="48" rx="11" ry="22" fill="#8A5A33" transform="rotate(18 22 48)"/><ellipse cx="78" cy="48" rx="11" ry="22" fill="#8A5A33" transform="rotate(-18 78 48)"/><circle cx="50" cy="54" r="32" fill="#D59A62"/><ellipse cx="62" cy="40" rx="10" ry="8" fill="#F3D9B8"/><ellipse cx="50" cy="68" rx="17" ry="13" fill="#F3D9B8"/>${eye(39, 50)}${eye(61, 50)}<ellipse cx="50" cy="62" rx="6" ry="4.5" fill="${INK}"/>${line('M44 70q6 5 12 0', 2.4)}<path d="M48 73q2 8 6 0z" fill="#FF7A9C"/>`,
    gato: () => `<path d="M20 44L24 14L44 30Z" fill="#F4A259"/><path d="M80 44L76 14L56 30Z" fill="#F4A259"/><path d="M25 36L27 22L37 30Z" fill="#FFB4C0"/><path d="M75 36L73 22L63 30Z" fill="#FFB4C0"/><circle cx="50" cy="55" r="31" fill="#F4A259"/><path d="M36 30q4 6 0 10M50 26v10M64 30q-4 6 0 10" stroke="#D97F33" stroke-width="3" fill="none" stroke-linecap="round"/>${eye(39, 52)}${eye(61, 52)}<path d="M46 61h8l-4 4z" fill="#FF7A9C"/>${line('M44 68q3 3 6 0q3 3 6 0', 2.2)}${line('M22 62h12M22 68l12-2M78 62H66M78 68l-12-2', 1.6)}`,
    panda: () => `<circle cx="25" cy="28" r="11" fill="${INK}"/><circle cx="75" cy="28" r="11" fill="${INK}"/><circle cx="50" cy="54" r="33" fill="#fff" stroke="#E6E2EE" stroke-width="2"/><ellipse cx="38" cy="50" rx="8" ry="10" fill="${INK}" transform="rotate(25 38 50)"/><ellipse cx="62" cy="50" rx="8" ry="10" fill="${INK}" transform="rotate(-25 62 50)"/><circle cx="39" cy="49" r="3" fill="#fff"/><circle cx="61" cy="49" r="3" fill="#fff"/><ellipse cx="50" cy="63" rx="5" ry="3.5" fill="${INK}"/>${line('M45 70q5 4 10 0', 2.2)}${cheeks(0.35)}`,
    raposa: () => `<path d="M18 46L24 12L44 32Z" fill="#F07C2E"/><path d="M82 46L76 12L56 32Z" fill="#F07C2E"/><path d="M23 22L24 12L31 18Z" fill="${INK}"/><path d="M77 22L76 12L69 18Z" fill="${INK}"/><circle cx="50" cy="54" r="31" fill="#F07C2E"/><path d="M19 56q15 2 31 24q16-22 31-24q-6 28-31 30q-25-2-31-30z" fill="#FFF4E8"/>${eye(39, 50)}${eye(61, 50)}<ellipse cx="50" cy="70" rx="5" ry="4" fill="${INK}"/>`,
    sapo: () => `<circle cx="32" cy="30" r="13" fill="#6CC46A"/><circle cx="68" cy="30" r="13" fill="#6CC46A"/><ellipse cx="50" cy="60" rx="38" ry="27" fill="#6CC46A"/><circle cx="32" cy="29" r="8" fill="#fff"/><circle cx="68" cy="29" r="8" fill="#fff"/>${eye(33, 30, 4.4)}${eye(67, 30, 4.4)}${line('M28 64q22 18 44 0', 3)}<ellipse cx="22" cy="58" rx="6" ry="4" fill="#FF7A9C" opacity=".5"/><ellipse cx="78" cy="58" rx="6" ry="4" fill="#FF7A9C" opacity=".5"/><circle cx="46" cy="54" r="1.6" fill="${INK}"/><circle cx="54" cy="54" r="1.6" fill="${INK}"/>`,
    macaco: () => `<circle cx="18" cy="52" r="12" fill="#8B5E3C"/><circle cx="82" cy="52" r="12" fill="#8B5E3C"/><circle cx="18" cy="52" r="7" fill="#F1C79A"/><circle cx="82" cy="52" r="7" fill="#F1C79A"/><circle cx="50" cy="52" r="32" fill="#8B5E3C"/><path d="M50 40q-8-10-16-4q-8 8 0 18q-6 10 4 20q12 8 24 0q10-10 4-20q8-10 0-18q-8-6-16 4z" fill="#F1C79A"/>${eye(41, 50, 4.6)}${eye(59, 50, 4.6)}<circle cx="47" cy="62" r="1.6" fill="${INK}"/><circle cx="53" cy="62" r="1.6" fill="${INK}"/>${line('M42 68q8 7 16 0', 2.4)}`,
    leao: () => `${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<circle cx="${(50 + 31 * Math.cos(a)).toFixed(1)}" cy="${(52 + 31 * Math.sin(a)).toFixed(1)}" r="12" fill="#D9822B"/>`; }).join('')}<circle cx="50" cy="52" r="32" fill="#D9822B"/><circle cx="30" cy="32" r="7" fill="#F5C35C"/><circle cx="70" cy="32" r="7" fill="#F5C35C"/><circle cx="50" cy="55" r="26" fill="#F5C35C"/>${eye(41, 50)}${eye(59, 50)}<ellipse cx="50" cy="62" rx="9" ry="7" fill="#FFF1D0"/><path d="M46 59h8l-4 4z" fill="${INK}"/>${line('M45 67q5 4 10 0', 2.2)}`,
    coelho: () => `<ellipse cx="38" cy="22" rx="8" ry="20" fill="#F1EDE8" stroke="#E2DAD0" stroke-width="2"/><ellipse cx="62" cy="22" rx="8" ry="20" fill="#F1EDE8" stroke="#E2DAD0" stroke-width="2"/><ellipse cx="38" cy="24" rx="4" ry="14" fill="#FFB4C0"/><ellipse cx="62" cy="24" rx="4" ry="14" fill="#FFB4C0"/><circle cx="50" cy="60" r="28" fill="#F1EDE8" stroke="#E2DAD0" stroke-width="2"/>${eye(40, 56)}${eye(60, 56)}<path d="M46 65h8l-4 4z" fill="#FF7A9C"/><rect x="46" y="70" width="8" height="7" rx="2" fill="#fff" stroke="#D8CFC4" stroke-width="1.4"/><path d="M50 70v7" stroke="#D8CFC4" stroke-width="1.2"/>${cheeks(0.4)}`,
    coala: () => `<circle cx="20" cy="40" r="16" fill="#A7AEB8"/><circle cx="80" cy="40" r="16" fill="#A7AEB8"/><circle cx="20" cy="40" r="9" fill="#E3E6EB"/><circle cx="80" cy="40" r="9" fill="#E3E6EB"/><circle cx="50" cy="56" r="31" fill="#A7AEB8"/>${eye(38, 52, 4.4)}${eye(62, 52, 4.4)}<ellipse cx="50" cy="63" rx="8" ry="11" fill="${INK}"/><ellipse cx="47" cy="59" rx="2.2" ry="3" fill="#fff" opacity=".5"/>`,
    tigre: () => `<circle cx="26" cy="30" r="10" fill="#F59A3A"/><circle cx="74" cy="30" r="10" fill="#F59A3A"/><circle cx="26" cy="30" r="5" fill="#FFE2C2"/><circle cx="74" cy="30" r="5" fill="#FFE2C2"/><circle cx="50" cy="55" r="32" fill="#F59A3A"/><path d="M44 26l2 9M50 24v11M56 26l-2 9M19 50h9M20 58h8M81 50h-9M80 58h-8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><ellipse cx="50" cy="68" rx="16" ry="12" fill="#FFF4E8"/>${eye(39, 50)}${eye(61, 50)}<path d="M45 61h10l-5 5z" fill="#FF7A9C"/>${line('M44 70q6 4 12 0', 2.2)}`,
    porco: () => `<path d="M22 40L24 18L40 30Z" fill="#EF8AA2"/><path d="M78 40L76 18L60 30Z" fill="#EF8AA2"/><circle cx="50" cy="55" r="31" fill="#F6A5B7"/>${eye(38, 48)}${eye(62, 48)}<ellipse cx="50" cy="64" rx="13" ry="9" fill="#EF8AA2"/><ellipse cx="45" cy="64" rx="2.6" ry="3.4" fill="#B5536D"/><ellipse cx="55" cy="64" rx="2.6" ry="3.4" fill="#B5536D"/>${line('M44 77q6 3 12 0', 2.2)}`,
    polvo: () => `${[20, 32, 44, 56, 68, 80].map((x, i) => `<path d="M${x} 62q${i % 2 ? 4 : -4} 14 ${i % 2 ? -2 : 2} 26" stroke="#9B7BE0" stroke-width="9" stroke-linecap="round" fill="none"/>`).join('')}<path d="M16 64q0-48 34-48t34 48z" fill="#9B7BE0"/>${eye(40, 46)}${eye(60, 46)}${line('M44 56q6 5 12 0', 2.4)}${cheeks(0.45)}<circle cx="34" cy="28" r="3" fill="#fff" opacity=".4"/><circle cx="42" cy="24" r="2" fill="#fff" opacity=".4"/>`,
  };
  const animal = (k) => `<svg viewBox="0 0 100 100" aria-hidden="true">${(ANIMAIS[k] || ANIMAIS.cachorro)()}</svg>`;
  const ANIMAL_L = { cachorro: 'cachorro', gato: 'gato', panda: 'panda', raposa: 'raposa', sapo: 'sapo', macaco: 'macaco', leao: 'leão', coelho: 'coelho', coala: 'coala', tigre: 'tigre', porco: 'porquinho', polvo: 'polvo' };
  // verso das cartas: cores da clínica com estrelinhas
  const cardBack = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z" fill="#fff" opacity=".9"/><circle cx="22" cy="78" r="4" fill="#fff" opacity=".45"/><circle cx="80" cy="22" r="3" fill="#fff" opacity=".45"/><circle cx="78" cy="80" r="2.4" fill="#fff" opacity=".45"/></svg>';
  // termômetro desenhado: enche até o nível escolhido
  const LVL_C = ['#5CCB8F', '#A8D86A', '#FFC93C', '#FF9F43', '#F2675A'];
  const thermo = (lvl) => { const c = lvl ? LVL_C[lvl - 1] : '#E5E7EB'; const h = lvl ? 26 + (lvl - 1) * 31 : 0;
    return `<svg class="bq-thermo-svg" viewBox="0 0 80 240" aria-hidden="true"><rect x="22" y="10" width="36" height="180" rx="18" fill="#fff" stroke="#E2D8CB" stroke-width="4"/>${[1, 2, 3, 4, 5].map((n) => `<path d="M58 ${174 - (n - 1) * 31}h10" stroke="#CDBFAE" stroke-width="3" stroke-linecap="round"/>`).join('')}<rect class="bq-thermo-fill" x="31" y="${182 - h}" width="18" height="${h + 20}" rx="9" fill="${c}" style="transform-origin:40px 200px"/><circle cx="40" cy="206" r="26" fill="#fff" stroke="#E2D8CB" stroke-width="4"/><circle cx="40" cy="206" r="18" fill="${c}"/><circle cx="33" cy="199" r="5" fill="#fff" opacity=".5"/></svg>`; };
  // Zelo, o mascote dos jogos (fala com a criança)
  const MASCOT = '/static/img/mentez/assistente.png';
  const mascot = (m) => (m ? `<div class="bq-mascot" data-mood="${m.mood || 'hi'}" aria-live="polite"><img src="${MASCOT}" alt="Zelo" width="72" height="72" draggable="false"><p>${esc(m.t)}</p></div>` : '');

  // balão, estouro e caixa (jogos da primeira leva)
  const BAL_C = ['#F2675A', '#4F8FEA', '#4CC38A', '#FFC93C', '#A88BEB', '#FF9F43'];
  const BALLOON = (c, size) => `<svg viewBox="0 0 100 130" width="${size}" height="${Math.round(size * 1.3)}" aria-hidden="true"><path d="M50 96q-4 14 4 30" stroke="#9aa3b2" stroke-width="2" fill="none"/><path d="M50 8C26 8 12 28 12 48c0 24 22 42 38 48 16-6 38-24 38-48C88 28 74 8 50 8z" fill="${c}"/><path d="M44 94h12l-6 7z" fill="${dk(c, 0.15)}"/><ellipse cx="34" cy="34" rx="9" ry="14" fill="#fff" opacity=".35" transform="rotate(20 34 34)"/></svg>`;
  const POP = '<svg viewBox="0 0 100 100" width="34" height="44" aria-hidden="true"><path d="M50 18l6 18 18-8-8 18 18 6-18 6 8 18-18-8-6 18-6-18-18 8 8-18-18-6 18-6-8-18 18 8z" fill="#FFC93C" stroke="#F0A500" stroke-width="3"/></svg>';
  const BOX = '<svg viewBox="0 0 120 110" width="110" aria-hidden="true"><path d="M14 40l46-18 46 18v52l-46 16-46-16z" fill="#E0A96D"/><path d="M60 58v50l46-16V40z" fill="#C98A4B"/><path d="M14 40l46 18 46-18-46-18z" fill="#F2C48D"/><path d="M14 40l-8 14 46 18 8-14z" fill="#EBB678"/><path d="M106 40l8 14-46 18-8-14z" fill="#D69A5C"/><path d="M50 82q10 8 20 0" stroke="#7a4b23" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="48" cy="72" r="3" fill="#7a4b23"/><circle cx="72" cy="72" r="3" fill="#7a4b23"/><path d="M30 26q4-12 10 0M84 22q4-12 10 0" stroke="#F2675A" stroke-width="3" fill="none"/></svg>';

  const G = {};
  const ageL = (g) => (!g.ages ? '' : g.ages[1] >= 99 ? `a partir de ${g.ages[0]} anos` : `${g.ages[0]}–${g.ages[1]} anos`);

  // ---------- Termômetro das Emoções ----------
  G.termometro = {
    init: () => ({ emo: null, lvl: 0, regs: [] }),
    reduce(st, a, by) {
      const s = clone(st);
      if (a.t === 'emo' && emo[a.k]) s.emo = a.k;
      else if (a.t === 'lvl' && a.n >= 1 && a.n <= 5) s.lvl = a.n;
      else if (a.t === 'ok' && s.emo && s.lvl) { s.regs.push({ emo: s.emo, lvl: s.lvl, by }); s.emo = null; s.lvl = 0; }
      else if (a.t === 'undo' && s.regs.length) s.regs.pop();
      else return null;
      return s;
    },
    view(st) {
      return `<p class="bq-q">Como você está se sentindo agora?</p>
        <div class="bq-emos">${EMO.map(([k, l]) => `<button type="button" class="bq-emo${st.emo === k ? ' on' : ''}" style="--c:${FACE_C[k]}" data-a="${A({ t: 'emo', k })}">${face(k)}<span>${l}</span></button>`).join('')}</div>
        <div class="bq-thermo-wrap"><p class="bq-q sm">${st.emo ? `${emo[st.emo].l}… quanto?` : 'Quanto?'}</p><div class="bq-thermo2">${thermo(st.lvl)}<div class="bq-lvs">${[5, 4, 3, 2, 1].map((n) => `<button type="button" class="bq-lv${st.lvl === n ? ' on' : ''}" style="--c:${LVL_C[n - 1]}" data-a="${A({ t: 'lvl', n })}"><b>${n}</b>${LVL[n - 1]}</button>`).join('')}</div></div></div>
        <p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'ok' })}" ${st.emo && st.lvl ? '' : 'disabled'}>Pronto ✓</button></p>
        ${st.regs.length ? `<p class="bq-chips">${st.regs.map((r, i) => `<span class="bq-chip">${i ? '<i>→</i>' : ''}${face(r.emo, 22)} ${emo[r.emo].l} · ${r.lvl}/5</span>`).join('')} <button type="button" class="bq-link" data-a="${A({ t: 'undo' })}">desfazer</button></p>` : ''}`;
    },
    mascot(st) {
      const last = st.regs[st.regs.length - 1];
      if (st.emo && !st.lvl) return { t: `${emo[st.emo].l}. E esse sentimento está forte ou fraquinho? Pinte o termômetro.`, mood: 'think' };
      if (st.emo && st.lvl) return { t: 'Quando estiver certo, toque em Pronto.', mood: 'hi' };
      if (last && last.lvl >= 4) return { t: 'Obrigado por contar. Sentir isso tão forte não é fácil. Vamos conversar sobre isso?', mood: 'care' };
      if (last) return { t: 'Obrigado por contar como você está! 💛', mood: 'yay' };
      return { t: 'Oi! Eu sou o Zelo. Escolha o rostinho que mais parece com você agora.', mood: 'hi' };
    },
    summary: (st) => (st.regs.length ? `Termômetro das Emoções: ${st.regs.map((r) => `${emo[r.emo].l} (${r.lvl}/5 — ${LVL[r.lvl - 1]})`).join(' → ')}.` : ''),
  };

  // ---------- Roleta das Emoções ----------
  const WHEEL = ['feliz', 'triste', 'bravo', 'medo', 'calmo', 'ansioso', 'envergonhado', 'surpreso'];
  const wheelSvg = (rot, anim) => {
    const n = WHEEL.length; const sz = 360 / n; const P = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [110 + r * Math.cos(a), 110 + r * Math.sin(a)]; };
    const segs = WHEEL.map((k, i) => { const [x0, y0] = P(i * sz, 100); const [x1, y1] = P((i + 1) * sz, 100); const [tx, ty] = P(i * sz + sz / 2, 66);
      return `<path d="M110 110 L${x0} ${y0} A100 100 0 0 1 ${x1} ${y1}Z" fill="${emo[k].c}" stroke="#fff" stroke-width="2"/><g transform="translate(${tx - 17} ${ty - 17}) rotate(${i * sz + sz / 2} 17 17)"><svg width="34" height="34" viewBox="0 0 100 100">${face(k).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></g>`; }).join('');
    return `<svg class="bq-wheel" viewBox="0 0 220 220" style="transform:rotate(${rot}deg);${anim ? '' : 'transition:none'}" data-wheel>${segs}<circle cx="110" cy="110" r="14" fill="#fff" stroke="#e5e7eb"/></svg>`;
  };
  G.roleta = {
    init: () => ({ rot: 0, res: null, hist: [], rots: [] }),
    prepare: (st, a) => (a.t === 'spin' ? { t: 'spin', i: rnd(WHEEL.length), x: 3 + rnd(3) } : a),
    reduce(st, a, by) {
      if (a.t === 'undo') { // terapeuta volta para a posição anterior (a rodada desfeita sai do registro)
        if (!st.hist.length) return null;
        const s = clone(st); s.rots = [...(st.rots || [])]; s.rot = s.rots.pop() ?? 0; s.hist.pop();
        const last = s.hist.at(-1); s.res = last ? WHEEL.indexOf(last.k) : null; s.spinAt = (st.spinAt || 0) + 1; return s;
      }
      if (a.t !== 'spin') return null;
      const s = clone(st); const sz = 360 / WHEEL.length; const target = (360 - (a.i * sz + sz / 2)) % 360;
      s.rots = [...(st.rots || []), st.rot].slice(-50);
      s.rot = st.rot + a.x * 360 + ((target - (st.rot % 360)) + 360) % 360; s.res = a.i; s.hist.push({ k: WHEEL[a.i], by }); s.spinAt = (st.spinAt || 0) + 1;
      return s;
    },
    view(st, ctx) {
      const r = st.res != null ? emo[WHEEL[st.res]] : null;
      return `<div class="bq-wheel-box"><span class="bq-pointer">▼</span>${wheelSvg(st.rot, false)}</div>
        <p class="bq-row"><button type="button" class="bq-btn" data-wheel-spin data-a="${A({ t: 'spin' })}">Girar a roleta 🎡</button>${ctx?.auth && st.hist.length ? `<button type="button" class="bq-btn ghost bq-undo" data-a="${A({ t: 'undo' })}" title="Voltar para a posição anterior (só você vê este botão)">↶ Voltar</button>` : ''}</p>
        <p class="bq-res" data-res>${r ? `${face(WHEEL[st.res], 44)}<br><b>${r.l}</b><br><span>Conte uma vez em que você se sentiu ${r.l.toLowerCase()}. O que aconteceu? O que o seu corpo sentiu?</span>` : 'Gire e descubra a emoção!'}</p>`;
    },
    patch(root, st, a, ctx) {
      if (a.t !== 'spin') return false;
      const svg = root.querySelector('[data-wheel]'); const res = root.querySelector('[data-res]'); if (!svg) return false;
      const spinBtn = root.querySelector('[data-wheel-spin]');
      if (ctx?.auth && spinBtn && !root.querySelector('.bq-undo')) spinBtn.insertAdjacentHTML('afterend', `<button type="button" class="bq-btn ghost bq-undo" data-a="${A({ t: 'undo' })}" title="Voltar para a posição anterior (só você vê este botão)">↶ Voltar</button>`);
      svg.style.transition = ''; svg.style.transform = `rotate(${st.rot}deg)`;
      if (res) res.innerHTML = 'Girando…';
      const r = emo[WHEEL[st.res]]; const n = st.spinAt;
      setTimeout(() => { if (res && st.spinAt === n) res.innerHTML = `${face(WHEEL[st.res], 44)}<br><b>${r.l}</b><br><span>Conte uma vez em que você se sentiu ${r.l.toLowerCase()}. O que aconteceu? O que o seu corpo sentiu?</span>`; }, 3100);
      return true;
    },
    summary: (st) => (st.hist.length ? `Roleta das Emoções: ${st.hist.length} rodada(s) — ${st.hist.map((h) => emo[h.k].l).join(', ')}.` : ''),
  };

  // ---------- Cartas de Perguntas ----------
  const DECKS = {
    quebragelo: ['Qual é a sua comida preferida?', 'Se você tivesse um superpoder, qual seria?', 'Qual bicho você seria? Por quê?', 'O que você mais gosta de fazer no fim de semana?', 'Qual é o seu desenho ou filme favorito?', 'Se pudesse viajar para qualquer lugar, para onde iria?', 'O que te faz dar muita risada?', 'Qual brincadeira você inventaria?', 'Qual é a melhor parte do seu dia?', 'O que você queria aprender a fazer?', 'Qual é o seu lugar preferido da casa?', 'Se você mandasse no mundo por um dia, o que faria?'],
    escola: ['O que você mais gosta na escola?', 'Qual matéria é a mais difícil? Por quê?', 'Com quem você brinca no recreio?', 'Conte uma coisa legal que aconteceu na escola.', 'Teve algo chato na escola esta semana?', 'Como é a sua professora ou o seu professor?', 'O que você faz quando não entende alguma coisa na aula?', 'Se você pudesse mudar uma coisa na escola, o que seria?', 'Como você se sente antes de uma prova?', 'Quem te ajuda com a lição de casa?'],
    familia: ['Quem mora na sua casa?', 'O que vocês gostam de fazer juntos?', 'Com quem você conversa quando está triste?', 'Qual é uma regra da sua casa?', 'O que deixa a sua família feliz?', 'Conte uma lembrança boa com a sua família.', 'O que acontece quando alguém fica bravo em casa?', 'Se você pudesse pedir uma coisa para a sua família, o que seria?', 'Quem te dá carinho? Como?', 'Como é a hora de dormir na sua casa?'],
    amigos: ['Quem é o seu melhor amigo ou amiga?', 'O que faz alguém ser um bom amigo?', 'Já brigou com um amigo? Como resolveram?', 'Como você faz um amigo novo?', 'O que você faz quando alguém fica de fora da brincadeira?', 'Já se sentiu sozinho no meio de outras crianças?', 'Qual é a brincadeira preferida com os amigos?', 'O que você faz quando alguém te provoca?', 'Como você mostra que gosta de alguém?', 'Já ajudou um amigo? Como?'],
    sentimentos: ['O que te deixa muito feliz?', 'O que te deixa com medo?', 'O que você faz quando fica com raiva?', 'Onde no corpo você sente a tristeza?', 'Quem você procura quando está preocupado?', 'O que te acalma quando você está nervoso?', 'Conte uma vez em que você sentiu orgulho de si.', 'Qual emoção é a mais difícil de sentir?', 'O que você gostaria que as pessoas soubessem sobre você?', 'Do que você sente saudade?'],
  };
  const DECK_L = { quebragelo: 'Quebra-gelo', escola: 'Escola', familia: 'Família', amigos: 'Amigos', sentimentos: 'Sentimentos', proprio: 'Minhas perguntas' };
  G.perguntas = {
    turn: true,
    options: [{ k: 'deck', label: 'Baralho', type: 'select', choices: Object.entries(DECK_L), def: 'quebragelo' },
      { k: 'mine', label: 'Minhas perguntas (uma por linha, para o baralho “Minhas perguntas”)', type: 'textarea' }],
    init(o) {
      const deck = DECK_L[o.deck] ? o.deck : 'quebragelo';
      let list = deck === 'proprio' ? String(o.mine || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 60) : DECKS[deck];
      if (!list.length) list = DECKS.quebragelo;
      return { deck, list, order: shuffle(list.map((_, i) => i)), pos: 0, cur: null, turn: 'C', drawn: [] };
    },
    reduce(st, a, by) {
      if (a.t !== 'draw' || by !== st.turn || st.pos >= st.order.length) return null;
      const s = clone(st); s.cur = { q: s.list[s.order[s.pos]], by }; s.pos++; s.drawn.push(s.cur); s.turn = other(by);
      return s;
    },
    view(st, ctx) {
      const left = st.order.length - st.pos;
      return `<div class="bq-card-q${st.cur ? ' up' : ''}">${st.cur ? `<small>Carta de ${ctx.who(st.cur.by)}</small><p>${esc(st.cur.q)}</p>` : '<p>❓</p><small>Vire a primeira carta</small>'}</div>
        <p class="bq-row">${left ? `<button type="button" class="bq-btn" data-a="${A({ t: 'draw' })}">Virar carta (${ctx.who(st.turn)})</button>` : '<b>Acabaram as cartas! 🎉</b>'}</p>
        <p class="bq-muted">${DECK_L[st.deck]} · ${left} carta(s) no monte</p>`;
    },
    summary: (st, ctx) => (st.drawn.length ? `Cartas de Perguntas (${DECK_L[st.deck]}): ${st.drawn.length} carta(s).\n${st.drawn.map((d) => `• ${d.q} (${ctx.who(d.by)})`).join('\n')}` : ''),
  };

  // ---------- Caixa das Preocupações ----------
  G.preocupacoes = {
    init: () => ({ items: [], boxed: false, nid: 1 }),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'add') { const t = String(a.text || '').trim().slice(0, 140); if (!t || s.items.length >= 20 || s.boxed) return null; s.items.push({ id: s.nid++, text: t, cat: null }); }
      else if (a.t === 'cat') { const it = s.items.find((x) => x.id === a.id); if (!it || !['posso', 'nao'].includes(a.c)) return null; it.cat = a.c; }
      else if (a.t === 'del') s.items = s.items.filter((x) => x.id !== a.id);
      else if (a.t === 'box' && s.items.length) s.boxed = true;
      else if (a.t === 'open') s.boxed = false;
      else return null;
      return s;
    },
    view(st) {
      if (st.boxed) return `<div class="bq-box closed"><span class="bq-box-art">${BOX}</span><p><b>${st.items.length} preocupação(ões) guardada(s).</b><br>Elas ficam aqui dentro. Quando precisar, a gente abre a caixa e conversa sobre elas.</p></div>
        <p class="bq-row"><button type="button" class="bq-btn ghost" data-a="${A({ t: 'open' })}">Abrir a caixa</button></p>`;
      const note = (x) => `<li class="bq-note"><span>${esc(x.text)}</span>${x.cat ? '' : `<span class="bq-note-a"><button type="button" data-a="${A({ t: 'cat', id: x.id, c: 'posso' })}">💪 Posso fazer algo</button><button type="button" data-a="${A({ t: 'cat', id: x.id, c: 'nao' })}">🍃 Não depende de mim</button></span>`}<button type="button" class="bq-x" title="Tirar" data-a="${A({ t: 'del', id: x.id })}">×</button></li>`;
      const col = (c, t) => `<div class="bq-col"><h4>${t}</h4><ul>${st.items.filter((x) => x.cat === c).map(note).join('') || '<li class="bq-muted">—</li>'}</ul></div>`;
      return `<form class="bq-add" data-af="${A({ t: 'add' })}"><input name="text" maxlength="140" placeholder="Escreva uma preocupação" autocomplete="off" data-keep><button class="bq-btn">Colocar</button></form>
        <ul class="bq-notes">${st.items.filter((x) => !x.cat).map(note).join('')}</ul>
        <div class="bq-cols">${col('posso', '💪 Posso fazer algo')}${col('nao', '🍃 Não depende de mim')}</div>
        <p class="bq-row"><button type="button" class="bq-btn" data-a="${A({ t: 'box' })}" ${st.items.length ? '' : 'disabled'}>Guardar tudo na caixa 📦</button></p>`;
    },
    summary(st) {
      if (!st.items.length) return '';
      const of = (c) => st.items.filter((x) => x.cat === c).map((x) => x.text);
      return ['Caixa das Preocupações:', of('posso').length ? `• Posso fazer algo: ${of('posso').join('; ')}` : '', of('nao').length ? `• Não depende de mim: ${of('nao').join('; ')}` : '', of(null).length ? `• Sem separar: ${of(null).join('; ')}` : ''].filter(Boolean).join('\n');
    },
  };

  // ---------- Respiração do Balão ----------
  const RITMO = { lento: [4, 2, 6], medio: [4, 2, 4], curto: [3, 1, 3] };
  const RITMO_L = { lento: 'Lento (4-2-6)', medio: 'Médio (4-2-4)', curto: 'Curto (3-1-3)' };
  const seenRun = { id: 0, t0: 0 };
  G.balao = {
    options: [{ k: 'cycles', label: 'Ciclos', type: 'select', choices: [['3', '3 ciclos'], ['5', '5 ciclos'], ['8', '8 ciclos']], def: '3' },
      { k: 'ritmo', label: 'Ritmo (inspirar-segurar-soltar, em segundos)', type: 'select', choices: Object.entries(RITMO_L), def: 'medio' }],
    init: (o) => ({ cycles: [3, 5, 8].includes(Number(o.cycles)) ? Number(o.cycles) : 3, ritmo: RITMO[o.ritmo] ? o.ritmo : 'medio', run: 0, done: 0 }),
    prepare: (st, a) => (a.t === 'start' ? { t: 'start', run: Date.now() } : a),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'start' && !s.run) s.run = a.run;
      else if (a.t === 'stop' && s.run) s.run = 0;
      else if (a.t === 'end' && s.run && s.run === a.run) { s.done += s.cycles; s.run = 0; }
      else return null;
      return s;
    },
    view(st) {
      return `<div class="bq-ball-box"><div class="bq-ball" data-ball>${BALLOON('#F2675A', 150)}</div></div>
        <p class="bq-res" data-ball-t>${st.run ? 'Vamos lá…' : 'Siga o balão: quando ele enche, puxe o ar pelo nariz; quando esvazia, solte devagar pela boca.'}</p>
        <p class="bq-row">${st.run ? `<button type="button" class="bq-btn ghost" data-a="${A({ t: 'stop' })}">Parar</button>` : `<button type="button" class="bq-btn" data-a="${A({ t: 'start' })}">Começar (${st.cycles} ciclos)</button>`}</p>
        <p class="bq-muted">Ritmo ${RITMO_L[st.ritmo]}${st.done ? ` · ciclos feitos: ${st.done}` : ''}</p>`;
    },
    mount(root, st, ctx) {
      if (!st.run) return;
      if (seenRun.id !== st.run) { seenRun.id = st.run; seenRun.t0 = performance.now(); }
      const [i, h, o] = RITMO[st.ritmo]; const per = i + h + o; const total = per * st.cycles;
      const ball = root.querySelector('[data-ball]'); const tx = root.querySelector('[data-ball-t]'); const run = st.run;
      const tick = () => {
        if (!document.contains(ball) || seenRun.id !== run) return;
        const t = (performance.now() - seenRun.t0) / 1000;
        if (t >= total) { tx.textContent = 'Muito bem! Como o seu corpo está agora? 🌿'; ball.style.transform = 'scale(.8)'; if (ctx.auth) ctx.later('balao-end', 0, { t: 'end', run }); return; }
        const c = Math.floor(t / per); const x = t - c * per; let sc; let msg;
        if (x < i) { sc = 0.7 + 0.8 * (x / i); msg = `Encha o balão… puxe o ar pelo nariz (${Math.ceil(i - x)})`; }
        else if (x < i + h) { sc = 1.5; msg = `Segure… (${Math.ceil(i + h - x)})`; }
        else { sc = 1.5 - 0.8 * ((x - i - h) / o); msg = `Solte devagar pela boca… (${Math.ceil(per - x)})`; }
        ball.style.transform = `scale(${sc.toFixed(3)})`; tx.textContent = `${msg} · ciclo ${c + 1} de ${st.cycles}`;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    summary: (st) => (st.done ? `Respiração do Balão: ${st.done} ciclo(s) de respiração, ritmo ${RITMO_L[st.ritmo].toLowerCase()}.` : ''),
  };

  // ---------- Jogo da Memória ----------
  const BICHOS = Object.keys(ANIMAIS);
  G.memoria = {
    turn: true,
    options: [{ k: 'pairs', label: 'Cartas', type: 'select', choices: [['4', '8 cartas'], ['6', '12 cartas'], ['8', '16 cartas']], def: '6' }],
    init(o) { const n = [4, 6, 8].includes(Number(o.pairs)) ? Number(o.pairs) : 6; const pick = shuffle(BICHOS).slice(0, n); return { cards: shuffle([...pick, ...pick]), open: [], done: {}, turn: 'C', score: { T: 0, C: 0 }, moves: 0, wait: false }; },
    reduce(st, a, by) {
      const s = clone(st);
      if (a.t === 'flip') {
        if (by !== s.turn || s.wait || s.done[a.i] || s.open.includes(a.i) || a.i < 0 || a.i >= s.cards.length) return null;
        s.open.push(a.i); s.fl = a.i; s.hid = null;
        if (s.open.length === 2) {
          s.moves++;
          const [x, y] = s.open;
          if (s.cards[x] === s.cards[y]) { s.done[x] = by; s.done[y] = by; s.score[by]++; s.open = []; s.last = { ok: true, k: s.cards[x], by }; } else { s.wait = true; s.last = { ok: false, by }; }
        }
      } else if (a.t === 'hide' && s.wait) { s.hid = s.open; s.fl = null; s.open = []; s.wait = false; s.turn = other(s.turn); }
      else return null;
      return s;
    },
    view(st, ctx) {
      const end = Object.keys(st.done).length === st.cards.length;
      const cols = st.cards.length > 12 ? 4 : st.cards.length > 8 ? 4 : 4;
      return `<div class="bq-mem" style="--cols:${cols}">${st.cards.map((e, i) => { const up = st.open.includes(i) || st.done[i];
        return `<button type="button" class="bq-mc${up ? ' up' : ''}${st.fl === i ? ' fl' : ''}${st.hid?.includes(i) ? ' unfl' : ''}${st.done[i] ? ` ok by-${st.done[i]}` : ''}" data-a="${A({ t: 'flip', i })}" ${up ? 'disabled' : ''} aria-label="${up ? ANIMAL_L[e] || 'carta' : 'carta virada'}"><span class="bq-mc-in"><span class="bq-mc-back">${cardBack}</span><span class="bq-mc-front">${ANIMAIS[e] ? animal(e) : esc(e)}</span></span></button>`; }).join('')}</div>
        <p class="bq-score">🧒 ${esc(ctx.names.C)}: <b>${st.score.C}</b> · 🧑‍⚕️ ${esc(ctx.names.T)}: <b>${st.score.T}</b> · ${st.moves} jogada(s)</p>
        ${end ? `<p class="bq-res">${st.score.C === st.score.T ? 'Empate! 🤝' : `${st.score.C > st.score.T ? '🧒 ' + esc(ctx.names.C) : '🧑‍⚕️ ' + esc(ctx.names.T)} achou mais pares! 🎉`}</p>` : ''}`;
    },
    mount(root, st, ctx) { if (ctx.auth && st.wait) ctx.later('mem-hide', 1300, { t: 'hide' }); },
    mascot(st, ctx) {
      const end = Object.keys(st.done).length === st.cards.length;
      if (end) return { t: st.score.C === st.score.T ? 'Empate! Vocês dois têm memória de elefante! 🐘' : `Fim de jogo! ${st.score.C > st.score.T ? ctx.names.C : ctx.names.T} achou mais pares. Que partida!`, mood: 'yay' };
      if (st.last?.ok) return { t: `Achou o par do ${ANIMAL_L[st.last.k] || 'bichinho'}! Pode jogar de novo. 🎉`, mood: 'yay' };
      if (st.last && !st.last.ok) return { t: 'Quase! Tente lembrar onde cada bichinho estava.', mood: 'oops' };
      return { t: 'Vire duas cartas e encontre os bichinhos iguais!', mood: 'hi' };
    },
    summary(st, ctx) {
      if (!st.moves) return '';
      const end = Object.keys(st.done).length === st.cards.length;
      return `Jogo da Memória (${st.cards.length} cartas): ${ctx.names.C} ${st.score.C} par(es), ${ctx.names.T} ${st.score.T} par(es), ${st.moves} jogada(s)${end ? '' : ' — partida não terminada'}.`;
    },
  };

  // ---------- Sequência Luminosa ----------
  const LUZ_P = ['M50 12a38 38 0 1 0 .1 0z', 'M16 16h68v68H16z', 'M50 10l42 76H8z', 'M50 8l12 27 29 3-22 19 7 29-26-15-26 15 7-29-22-19 29-3z'];
  const LUZ = [[0, '#ef4444'], [1, '#3b82f6'], [2, '#22c55e'], [3, '#eab308']].map(([k, c]) => [`<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${LUZ_P[k]}" fill="currentColor"/></svg>`, c]);
  const showing = { id: 0 };
  G.sequencia = {
    init: () => ({ seq: [], pos: 0, ph: 'idle', best: 0, show: 0, rounds: 0 }),
    prepare: (st, a) => (a.t === 'start' || a.t === 'tap' ? { ...a, n: rnd(4), show: Date.now() } : a),
    reduce(st, a) {
      const s = clone(st);
      if (a.t === 'start') { s.seq = [a.n]; s.pos = 0; s.ph = 'show'; s.show = a.show; s.rounds++; }
      else if (a.t === 'input' && s.ph === 'show' && a.show === s.show) s.ph = 'input';
      else if (a.t === 'tap' && s.ph === 'input') {
        if (s.seq[s.pos] !== a.k) { s.ph = 'fail'; s.best = Math.max(s.best, s.seq.length - 1); s.miss = a.k; }
        else { s.pos++; if (s.pos === s.seq.length) { s.best = Math.max(s.best, s.seq.length); s.seq.push(a.n); s.pos = 0; s.ph = 'show'; s.show = a.show; } }
      } else return null;
      return s;
    },
    view(st) {
      const msg = st.ph === 'idle' ? 'Observe as formas que acendem e repita na mesma ordem.' : st.ph === 'show' ? 'Observe… 👀' : st.ph === 'input' ? `Sua vez! (${st.pos} de ${st.seq.length})` : `Ops! Você chegou a ${st.seq.length - 1}. Maior sequência: ${st.best} 🌟`;
      return `<div class="bq-luz">${LUZ.map(([s, c], k) => `<button type="button" class="bq-lz" style="--c:${c}" data-k="${k}" data-a="${A({ t: 'tap', k })}" ${st.ph === 'input' ? '' : 'disabled'}>${s}</button>`).join('')}</div>
        <p class="bq-res">${msg}</p>
        <p class="bq-row">${st.ph === 'idle' || st.ph === 'fail' ? `<button type="button" class="bq-btn" data-a="${A({ t: 'start' })}">${st.ph === 'fail' ? 'Jogar de novo' : 'Começar'}</button>` : ''}</p>
        <p class="bq-muted">Maior sequência: ${st.best}</p>`;
    },
    mount(root, st, ctx) {
      if (st.ph !== 'show' || showing.id === st.show) return;
      showing.id = st.show; const id = st.show; const seq = st.seq.slice();
      const btn = (k) => root.querySelector(`.bq-lz[data-k="${k}"]`);
      let i = 0;
      const step = () => {
        if (showing.id !== id) return;
        if (i >= seq.length) { if (ctx.auth) ctx.later('seq-input', 150, { t: 'input', show: id }); return; }
        const b = btn(seq[i]); b?.classList.add('lit'); setTimeout(() => { b?.classList.remove('lit'); i++; setTimeout(step, 220); }, 520);
      };
      setTimeout(step, 600);
    },
    patch(root, st, a) {
      if (a.t !== 'tap') return false;
      const b = root.querySelector(`.bq-lz[data-k="${a.k}"]`); if (b) { b.classList.add('lit'); setTimeout(() => b.classList.remove('lit'), 220); }
      return false;
    },
    summary: (st) => (st.rounds ? `Sequência Luminosa: maior sequência ${st.best} (${st.rounds} rodada(s)).` : ''),
  };

  // ---------- Desenhando Juntos ----------
  const CORES = ['#111827', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#92400e'];
  const pen = { c: '#111827', w: 10, erase: false, big: false };
  G.desenho = {
    init: () => ({ strokes: [], n: 0, W: 1600, H: 900 }), // quadro 16:9 (estados antigos, sem W/H, seguem em 1000 × 680)
    reduce(st, a, by) {
      if (a.t === 's') {
        const pts = Array.isArray(a.pts) ? a.pts.filter((v) => Number.isFinite(v)).slice(0, 400) : [];
        if (pts.length < 2 || st.n + pts.length > 40000) return null;
        let s = st.strokes.find((x) => x.id === a.id);
        if (!s) { s = { id: String(a.id).slice(0, 40), by, c: CORES.includes(a.c) || a.c === '#ffffff' ? a.c : '#111827', w: Math.min(70, Math.max(2, Number(a.w) || 6)), pts: [] }; st.strokes.push(s); }
        s.pts.push(...pts); st.n += pts.length; return st; // muda no lugar: o desenho pode ter muitos pontos
      }
      if (a.t === 'clear') return { strokes: [], n: 0, W: st.W, H: st.H };
      if (a.t === 'undo') { const s = clone(st); for (let i = s.strokes.length - 1; i >= 0; i--) if (s.strokes[i].by === by) { s.n -= s.strokes[i].pts.length; s.strokes.splice(i, 1); break; } return s; }
      return null;
    },
    view(st, ctx) {
      const W = st.W || 1000; const H = st.H || 680; const k = W / 1000;
      return `<div class="bq-board${pen.big ? ' big' : ''}" data-board style="--bq-arn:${(W / H).toFixed(4)}"><div class="bq-tools"><button type="button" class="bq-tool bq-bigbtn" data-bigboard title="${pen.big ? 'Voltar ao tamanho normal' : 'Lousa grande: o quadro ocupa a tela toda'}">${pen.big ? '✕ Sair da lousa grande' : '⛶ Lousa grande'}</button>
          ${CORES.map((c) => `<button type="button" class="bq-cor${!pen.erase && pen.c === c ? ' on' : ''}" style="--c:${c}" data-pen="${c}" title="Cor"></button>`).join('')}
          <button type="button" class="bq-tool${pen.erase ? ' on' : ''}" data-pen="erase" title="Borracha">🧽</button>
          <select data-penw aria-label="Espessura">${[[3, 'Fino'], [6, 'Médio'], [12, 'Grosso']].map(([w, l]) => `<option value="${Math.round(w * k)}" ${pen.w === Math.round(w * k) ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <button type="button" class="bq-tool" data-a="${A({ t: 'undo' })}" title="Desfazer o meu último traço">↶</button>
          <button type="button" class="bq-tool" data-a="${A({ t: 'clear' })}" title="Limpar o quadro">🗑️</button>
          ${ctx.role !== 'pac' ? '<button type="button" class="bq-tool" data-png title="Baixar o desenho">⬇️</button>' : ''}
</div>
        <div class="bq-cvbox"><canvas class="bq-canvas" width="${W}" height="${H}" data-canvas></canvas></div>
        ${pen.big ? '<p class="bq-bighint">Gire o celular para desenhar na horizontal.</p>' : ''}</div>`;
    },
    mount(root, st, ctx) {
      const cv = root.querySelector('[data-canvas]'); const g = cv.getContext('2d');
      // redesenha a partir do estado atual (desfazer e limpar trocam o objeto do estado)
      const redraw = (cur = st) => { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); for (const s of cur.strokes) line(s, 0); };
      const line = (s, from) => { const p = s.pts; if (p.length < 4) { if (p.length === 2) { g.fillStyle = s.c; g.beginPath(); g.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); g.fill(); } return; }
        g.strokeStyle = s.c; g.lineWidth = s.w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); const f = Math.max(0, from - 2); g.moveTo(p[f], p[f + 1]); for (let i = f + 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
      cv._line = line; cv._redraw = redraw; redraw();
      let cur = null; let buf = []; let last = null; let timer = null;
      // lousa grande no celular em pé: o quadro aparece girado 90° (deitado), e o toque é convertido de volta
      const turned = () => { const b = cv.closest('.bq-board.big'); return !!b && getComputedStyle(b).getPropertyValue('--bq-rot').trim() === '1'; };
      const pos = (e) => { const r = cv.getBoundingClientRect(); if (turned()) return [Math.round((e.clientY - r.top) * cv.width / r.height), Math.round((r.right - e.clientX) * cv.height / r.width)]; return [Math.round((e.clientX - r.left) * cv.width / r.width), Math.round((e.clientY - r.top) * cv.height / r.height)]; };
      const flush = () => { if (cur && buf.length >= 2) { const pts = last ? [...last, ...buf] : buf; ctx.act({ t: 's', id: cur.id, c: cur.c, w: cur.w, pts: last ? pts.slice(2) : pts }); last = buf.slice(-2); buf = []; } };
      cv.addEventListener('pointerdown', (e) => { if (ctx.locked()) return; cv.setPointerCapture(e.pointerId); cur = { id: `${ctx.me}${Date.now().toString(36)}${rnd(999)}`, c: pen.erase ? '#ffffff' : pen.c, w: pen.erase ? Math.round(28 * cv.width / 1000) : Math.min(pen.w, Math.round(12 * cv.width / 1000)) }; last = null; const p = pos(e); buf = [...p]; g.fillStyle = cur.c; g.beginPath(); g.arc(p[0], p[1], cur.w / 2, 0, Math.PI * 2); g.fill(); timer = setInterval(flush, ctx.flushMs || 45); });
      cv.addEventListener('pointermove', (e) => { if (!cur) return; const p = pos(e); const prev = buf.length >= 2 ? buf.slice(-2) : last; buf.push(...p); if (prev) { g.strokeStyle = cur.c; g.lineWidth = cur.w; g.lineCap = 'round'; g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(p[0], p[1]); g.stroke(); } });
      const up = () => { if (!cur) return; clearInterval(timer); if (buf.length >= 2) { const pts = buf; ctx.act({ t: 's', id: cur.id, c: cur.c, w: cur.w, pts }); } cur = null; buf = []; last = null; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      root.querySelector('[data-penw]')?.addEventListener('change', (e) => { pen.w = Number(e.target.value) || 6; });
    },
    patch(root, st, a) {
      const cv = root.querySelector('[data-canvas]'); if (!cv?._line) return false;
      if (a.t === 's') { const s = st.strokes.find((x) => x.id === a.id); if (s) cv._line(s, Math.max(0, s.pts.length - a.pts.length)); return true; }
      cv._redraw(st); return true;
    },
    summary: (st) => (st.strokes.length ? `Desenhando Juntos: desenho feito em conjunto (${st.strokes.length} traço(s)).` : ''),
  };

  // ---------- Adivinhe a Palavra ----------
  const PALAVRAS = {
    animais: ['GATO', 'CACHORRO', 'GIRAFA', 'ELEFANTE', 'TARTARUGA', 'BORBOLETA', 'COELHO', 'PINGUIM', 'JACARÉ', 'MACACO', 'BALEIA', 'CORUJA'],
    frutas: ['BANANA', 'MORANGO', 'ABACAXI', 'MELANCIA', 'LARANJA', 'UVA', 'MANGA', 'PERA', 'MAÇÃ', 'GOIABA'],
    escola: ['LÁPIS', 'CADERNO', 'MOCHILA', 'PROFESSORA', 'RECREIO', 'BORRACHA', 'ESTOJO', 'LOUSA', 'LANCHE', 'TESOURA'],
    emocoes: ['ALEGRIA', 'TRISTEZA', 'RAIVA', 'MEDO', 'CALMA', 'CORAGEM', 'SAUDADE', 'CARINHO', 'VERGONHA', 'CIÚME'],
  };
  const PAL_L = { animais: 'Animais', frutas: 'Frutas', escola: 'Escola', emocoes: 'Emoções' };
  G.palavra = {
    options: [{ k: 'cat', label: 'Tema', type: 'select', choices: Object.entries(PAL_L), def: 'animais' },
      { k: 'word', label: 'Ou escreva a palavra secreta (a criança não vê)', type: 'text' }],
    init(o) {
      const own = String(o.word || '').trim().toUpperCase().replace(/[^A-ZÀ-Ü -]/g, '').slice(0, 20);
      const cat = PAL_L[o.cat] ? o.cat : 'animais';
      return { w: own.length >= 2 ? own : PALAVRAS[cat][rnd(PALAVRAS[cat].length)], cat: own.length >= 2 ? 'propria' : cat, g: [], miss: 0, max: 6, end: null };
    },
    reduce(st, a) {
      const l = String(a.l || '').toUpperCase();
      if (a.t !== 'g' || st.end || !/^[A-Z]$/.test(l) || st.g.includes(l)) return null;
      const s = clone(st); s.g.push(l); const w = norm(s.w);
      if (!w.includes(l)) { s.miss++; if (s.miss >= s.max) s.end = 'perdeu'; }
      else if ([...w].every((ch) => !/[A-Z]/.test(ch) || s.g.includes(ch))) s.end = 'ganhou';
      return s;
    },
    view(st) {
      const w = norm(st.w);
      const slots = [...st.w].map((ch, i) => (/[A-Z]/.test(w[i]) ? `<span class="bq-slot">${st.g.includes(w[i]) || st.end ? esc(ch) : ''}</span>` : `<span class="bq-slot sp">${esc(ch)}</span>`)).join('');
      const balls = Array.from({ length: st.max }, (_, i) => `<span class="${i < st.miss ? 'pop' : ''}">${i < st.miss ? POP : BALLOON(BAL_C[i % BAL_C.length], 34)}</span>`).join('');
      return `<p class="bq-muted">Tema: ${st.cat === 'propria' ? 'palavra da terapeuta' : PAL_L[st.cat]} · ${st.w.replace(/[^A-ZÀ-Ü]/g, '').length} letras</p>
        <div class="bq-slots">${slots}</div><div class="bq-balls">${balls}</div>
        ${st.end ? `<p class="bq-res">${st.end === 'ganhou' ? 'Você descobriu! 🎉' : `A palavra era <b>${esc(st.w)}</b>. Vamos de novo? 💪`}</p>` : ''}
        <div class="bq-keys">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `<button type="button" class="${st.g.includes(l) ? (w.includes(l) ? 'hit' : 'miss') : ''}" data-a="${A({ t: 'g', l })}" ${st.g.includes(l) || st.end ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
    },
    summary: (st) => (st.g.length ? `Adivinhe a Palavra: “${st.w}” — ${st.end === 'ganhou' ? `descobriu com ${st.miss} erro(s)` : st.end === 'perdeu' ? `não descobriu (${st.miss} erros)` : `em andamento (${st.miss} erro(s))`}.` : ''),
  };

  // ---------- Quatro em Linha ----------
  G.quatro = {
    turn: true,
    init: () => ({ g: Array(42).fill(''), turn: 'C', win: null, line: [], moves: 0 }),
    reduce(st, a, by) {
      if (a.t !== 'drop' || st.win || by !== st.turn || a.c < 0 || a.c > 6) return null;
      let r = 5; while (r >= 0 && st.g[r * 7 + a.c]) r--; if (r < 0) return null;
      const s = clone(st); const i = r * 7 + a.c; s.g[i] = by; s.moves++; s.last = i;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const cells = [i];
        for (const k of [1, -1]) { let rr = r + dr * k; let cc = a.c + dc * k; while (rr >= 0 && rr < 6 && cc >= 0 && cc < 7 && s.g[rr * 7 + cc] === by) { cells.push(rr * 7 + cc); rr += dr * k; cc += dc * k; } }
        if (cells.length >= 4) { s.win = by; s.line = cells; break; }
      }
      if (!s.win && s.moves === 42) s.win = 'empate';
      if (!s.win) s.turn = other(by);
      return s;
    },
    view(st, ctx) {
      return `<div class="bq-c4">${Array.from({ length: 7 }, (_, c) => `<button type="button" class="bq-c4col" data-a="${A({ t: 'drop', c })}" ${st.win ? 'disabled' : ''} aria-label="Coluna ${c + 1}">${Array.from({ length: 6 }, (_, r) => { const v = st.g[r * 7 + c]; const i = r * 7 + c; return `<i class="${v ? `p-${v}` : ''}${st.line.includes(i) ? ' w' : ''}${st.last === i ? ' drop' : ''}"></i>`; }).join('')}</button>`).join('')}</div>
        <p class="bq-score"><i class="bq-dot p-C"></i> ${esc(ctx.names.C)} · <i class="bq-dot p-T"></i> ${esc(ctx.names.T)}</p>
        ${st.win ? `<p class="bq-res">${st.win === 'empate' ? 'Empate! 🤝' : `${ctx.who(st.win)} venceu! 🎉`}</p>` : ''}`;
    },
    summary: (st, ctx) => (st.moves ? `Quatro em Linha: ${st.win ? (st.win === 'empate' ? 'empate' : `vitória de ${ctx.names[st.win]}`) : 'partida não terminada'} em ${st.moves} jogada(s).` : ''),
  };

  // ---------- Damas (regras simplificadas) ----------
  const own = (p) => (p ? (p.toLowerCase() === 'c' ? 'C' : 'T') : null);
  const isKing = (p) => p && p === p.toUpperCase();
  function dmoves(b, i) {
    const p = b[i]; if (!p) return { steps: [], caps: [] };
    const r = Math.floor(i / 8); const c = i % 8; const who = own(p); const fwd = who === 'C' ? -1 : 1;
    const steps = []; const caps = [];
    for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const r1 = r + dr; const c1 = c + dc; if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
      const j = r1 * 8 + c1;
      if (!b[j]) { if (isKing(p) || dr === fwd) steps.push(j); }
      else if (own(b[j]) !== who) { const r2 = r1 + dr; const c2 = c1 + dc; if (r2 >= 0 && r2 <= 7 && c2 >= 0 && c2 <= 7 && !b[r2 * 8 + c2]) caps.push({ to: r2 * 8 + c2, over: j }); }
    }
    return { steps, caps };
  }
  const canMove = (b, who) => b.some((p, i) => own(p) === who && (dmoves(b, i).steps.length || dmoves(b, i).caps.length));
  G.damas = {
    turn: true,
    init() { const b = Array(64).fill(''); for (let i = 0; i < 64; i++) { const r = Math.floor(i / 8); if ((r + i % 8) % 2 === 1) { if (r < 3) b[i] = 't'; else if (r > 4) b[i] = 'c'; } } return { b, turn: 'C', sel: null, must: null, win: null, cap: { T: 0, C: 0 }, moves: 0 }; },
    reduce(st, a, by) {
      if (st.win || by !== st.turn) return null;
      const s = clone(st);
      if (a.t === 'sel') { if (own(s.b[a.i]) !== by || (s.must != null && a.i !== s.must)) return null; s.sel = a.i; return s; }
      if (a.t !== 'mv' || s.sel == null) return null;
      const m = dmoves(s.b, s.sel); const cap = m.caps.find((x) => x.to === a.to);
      if (!cap && (s.must != null || !m.steps.includes(a.to))) return null;
      const p = s.b[s.sel]; s.b[a.to] = p; s.b[s.sel] = ''; s.moves++;
      if (cap) { s.b[cap.over] = ''; s.cap[by]++; }
      const row = Math.floor(a.to / 8); let promoted = false;
      if (!isKing(p) && ((by === 'C' && row === 0) || (by === 'T' && row === 7))) { s.b[a.to] = p.toUpperCase(); promoted = true; }
      if (cap && !promoted && dmoves(s.b, a.to).caps.length) { s.must = a.to; s.sel = a.to; return s; }
      s.sel = null; s.must = null; s.turn = other(by);
      if (!s.b.some((x) => own(x) === s.turn) || !canMove(s.b, s.turn)) s.win = by;
      return s;
    },
    view(st, ctx) {
      const tg = st.sel != null ? dmoves(st.b, st.sel) : { steps: [], caps: [] };
      const targets = new Set([...(st.must != null ? [] : tg.steps), ...tg.caps.map((x) => x.to)]);
      return `<div class="bq-dm">${st.b.map((p, i) => { const dark = (Math.floor(i / 8) + i % 8) % 2 === 1;
        const act = targets.has(i) ? { t: 'mv', to: i } : own(p) ? { t: 'sel', i } : null;
        return `<button type="button" class="${dark ? 'dk' : 'lt'}${targets.has(i) ? ' tg' : ''}${st.sel === i ? ' sel' : ''}" ${act ? `data-a="${A(act)}"` : 'disabled'}>${p ? `<i class="pc p-${own(p)}">${isKing(p) ? '👑' : ''}</i>` : ''}</button>`; }).join('')}</div>
        <p class="bq-score"><i class="bq-dot p-C"></i> ${esc(ctx.names.C)}: ${st.cap.C} captura(s) · <i class="bq-dot p-T"></i> ${esc(ctx.names.T)}: ${st.cap.T}</p>
        ${st.must != null ? '<p class="bq-muted">Pode capturar de novo com a mesma peça!</p>' : ''}
        ${st.win ? `<p class="bq-res">${ctx.who(st.win)} venceu! 🎉</p>` : ''}`;
    },
    summary: (st, ctx) => (st.moves ? `Damas: ${st.win ? `vitória de ${ctx.names[st.win]}` : 'partida não terminada'}; capturas — ${ctx.names.C}: ${st.cap.C}, ${ctx.names.T}: ${st.cap.T}; ${st.moves} jogada(s).` : ''),
  };

  // Zelo nos jogos da primeira leva
  G.desenho.fluid = true;
  G.memoria.over = (st) => Object.keys(st.done || {}).length >= st.cards.length;
  G.perguntas.over = (st) => !!st.cur && st.pos >= st.order.length;
  G.perguntas.mascot = (st, ctx) => (!st.cur ? { t: 'Cada um vira uma carta na sua vez. Não existe resposta errada!', mood: 'hi' } : st.pos >= st.order.length ? { t: 'Acabaram as cartas! Qual pergunta foi a mais legal?', mood: 'yay' } : { t: `Sua vez de responder, ${st.cur.by === 'C' ? ctx.names.C : ctx.names.T}! Pode pensar com calma.`, mood: 'think' });
  G.preocupacoes.mascot = (st) => (st.boxed ? { t: 'Pronto, guardadas! Elas ficam aqui e a gente abre quando precisar. 💛', mood: 'care' } : !st.items.length ? { t: 'O que anda ocupando a sua cabeça? Pode escrever aqui.', mood: 'hi' } : st.items.some((x) => !x.cat) ? { t: 'Essa preocupação depende de você ou não? Vamos separar.', mood: 'think' } : { t: 'Muito bem! Quer guardar tudo na caixa?', mood: 'yay' });
  G.balao.mascot = (st) => (st.run ? null : st.done ? { t: 'Muito bem! Como está o seu corpo agora? 🌿', mood: 'yay' } : { t: 'Vamos respirar junto com o balão? Devagarinho.', mood: 'care' });
  G.sequencia.mascot = (st) => (st.ph === 'idle' ? { t: 'Olhe bem as formas que acendem e repita na mesma ordem!', mood: 'hi' } : st.ph === 'fail' ? { t: `Você chegou a ${st.seq.length - 1}! Seu recorde é ${st.best}. Mais uma?`, mood: st.seq.length - 1 >= st.best ? 'yay' : 'care' } : st.ph === 'input' && st.pos === 0 && st.seq.length > 1 ? { t: 'Acertou! Agora a sequência cresceu.', mood: 'yay' } : null);
  G.desenho.mascot = (st) => (st.strokes.length ? null : { t: 'Que tal desenhar um lugar onde você se sente bem?', mood: 'hi' });
  G.palavra.mascot = (st) => (st.end === 'ganhou' ? { t: 'Descobriu! Que detetive das letras! 🎉', mood: 'yay' } : st.end ? { t: 'Essa era difícil! Vamos tentar outra?', mood: 'care' } : !st.g.length ? { t: 'Dica: comece pelas vogais A, E, I, O, U!', mood: 'hi' } : st.miss >= st.max - 2 ? { t: 'Calma, ainda dá! Pense nas letras que mais aparecem.', mood: 'think' } : null);
  G.quatro.mascot = (st, ctx) => (st.win === 'empate' ? { t: 'Empate! Os dois jogaram muito bem. 🤝', mood: 'yay' } : st.win ? { t: st.win === 'C' ? `${ctx.names.C} venceu! Que jogada! 🎉` : 'Dessa vez não deu. Perder faz parte, quer a revanche?', mood: st.win === 'C' ? 'yay' : 'care' } : !st.moves ? { t: 'Alinhe quatro peças em pé, deitado ou na diagonal!', mood: 'hi' } : null);
  G.damas.mascot = (st, ctx) => (st.win ? { t: st.win === 'C' ? `${ctx.names.C} venceu! Grande estrategista! 🎉` : 'Boa partida! Quer jogar de novo?', mood: st.win === 'C' ? 'yay' : 'care' } : st.must != null ? { t: 'Pode capturar de novo com a mesma peça!', mood: 'think' } : !st.moves ? { t: 'Ande na diagonal e pule as peças do outro para capturar.', mood: 'hi' } : null);

  // jogos do catálogo ampliado (public/brinquedoteca-jogos.js, carregado antes deste arquivo)
  for (const f of window.MZPlayExtra || []) { try { Object.assign(G, f({ esc, rnd, shuffle, other, clone, A, norm, face, animal, emo, EMO, LVL, G })); } catch (e) { console.error('Brinquedoteca:', e); } }

  // ---------- Baralhos terapêuticos (conteudo/baralhos/*.md, carregados por /static/baralhos.js) ----------
  // Adolescentes e adultos: sem mascote. Qualquer um vira a carta (a terapeuta decide se o paciente pode mexer).
  const DECK_C = ['#4F7CDB', '#D9675B', '#3E9E74', '#9466CC', '#D98A2B', '#2F9AB0'];
  for (const d of window.MZDecks || []) {
    const cats = Array.isArray(d.cats) ? d.cats : [];
    if (!d.id || !cats.length) continue;
    const colOf = (c) => DECK_C[c.c % DECK_C.length];
    const back = `<span class="bq-dk-emo">${esc(d.emoji || '🃏')}</span><b>${esc(d.title)}</b>`;
    const front = (c, st) => `<small class="bq-deck-cat">${esc(cats[c.c]?.name || '')}</small><p>${esc(c.t)}</p><small class="bq-deck-n">${st.pos} de ${st.list.length}</small>`;
    G[d.id] = {
      options: [{ k: 'cat', label: 'Categoria', type: 'select', choices: [['', 'Todas as categorias'], ...cats.map((c, i) => [String(i), c.name])], def: '' }],
      init(o = {}) {
        const one = o.cat !== undefined && o.cat !== '' && cats[+o.cat] ? +o.cat : null;
        const sel = one === null ? cats.map((_, i) => i) : [one];
        return { cat: one, list: shuffle(sel.flatMap((ci) => cats[ci].cards.map((t) => ({ c: ci, t })))), pos: 0, cur: null, drawn: [] };
      },
      reduce(st, a) {
        if (a.t === 'undo') { // terapeuta volta a carta anterior (ela volta para o monte)
          if (!st.pos) return null;
          const s = clone(st); s.pos--; s.drawn.pop(); s.cur = s.pos ? s.list[s.pos - 1] : null; return s;
        }
        if (a.t !== 'draw' || st.pos >= st.list.length) return null;
        const s = clone(st); s.cur = s.list[s.pos]; s.pos++; s.drawn.push(s.cur); return s;
      },
      view(st, ctx) {
        const left = st.list.length - st.pos; const c = st.cur;
        const undo = ctx?.auth && st.pos ? `<button type="button" class="bq-btn ghost bq-undo" data-a="${A({ t: 'undo' })}" title="Voltar a carta anterior (só você vê este botão)">↶ Carta anterior</button>` : '';
        return `<div class="bq-dk-wrap"><div class="bq-dk" data-dk>
            <div class="bq-dk-col"><div class="bq-dk-pile${left ? '' : ' empty'}" data-dk-pile ${left ? `data-a="${A({ t: 'draw' })}" role="button" tabindex="0" aria-label="Virar a próxima carta"` : ''}>
              ${Array.from({ length: Math.min(4, left) }, (_, i) => `<div class="bq-dk-card bq-dk-back" style="--i:${Math.min(4, left) - 1 - i}">${back}</div>`).join('') || '<div class="bq-dk-slot">vazio</div>'}
            </div><small class="bq-dk-lbl">Monte · ${left}</small></div>
            <div class="bq-dk-col"><div class="bq-dk-up" data-dk-up>
              ${st.pos > 2 ? '<div class="bq-dk-card bq-dk-under" style="--r:-4deg"></div>' : ''}${st.pos > 1 ? '<div class="bq-dk-card bq-dk-under" style="--r:3deg"></div>' : ''}
              ${c ? `<div class="bq-dk-card bq-dk-front" style="--dc:${colOf(c)}">${front(c, st)}</div>` : '<div class="bq-dk-slot">Toque no monte para virar a primeira carta</div>'}
            </div><small class="bq-dk-lbl">${st.pos ? `Viradas · ${st.pos}` : '&nbsp;'}</small></div>
          </div></div>
          <p class="bq-row">${undo}${left ? `<button type="button" class="bq-btn" data-a="${A({ t: 'draw' })}" data-dk-btn>${c ? 'Próxima carta' : 'Virar carta'}</button>` : '<b>Fim do baralho. Bom trabalho!</b>'}</p>
          <p class="bq-muted">${st.cat === null ? 'Todas as categorias' : esc(cats[st.cat]?.name || '')} · use ⚙️ Opções para escolher a categoria</p>`;
      },
      // carta sai do monte, vira no ar e pousa no monte das viradas (nas duas telas)
      patch(root, st, a, ctx) {
        if (a.t === 'undo') { const f = root.querySelector('[data-bq-fit]'); if (f?.__dkFly) f.__dkSt = st; return false; } // carta voando: termina no estado novo
        if (a.t !== 'draw' || !st.cur) return false;
        const fw = root.querySelector('[data-bq-fit]'); const box = root.querySelector('[data-dk]');
        const pile = box?.querySelector('[data-dk-pile]'); const up = box?.querySelector('[data-dk-up]');
        if (!fw || !pile || !up || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        fw.__dkSt = st; fw.__dkCtx = ctx;
        const done = () => { const f = fw.__dkFly; fw.__dkFly = null; f?.remove(); fw.innerHTML = this.view(fw.__dkSt, fw.__dkCtx); };
        if (fw.__dkFly) { fw.__dkFly.__anim?.cancel(); }
        const b = box.getBoundingClientRect(); const p = (pile.querySelector('.bq-dk-card:last-child') || pile).getBoundingClientRect(); const u = up.getBoundingClientRect();
        const fly = document.createElement('div'); fly.className = 'bq-dk-fly';
        Object.assign(fly.style, { left: `${u.left - b.left}px`, top: `${u.top - b.top}px`, width: `${u.width}px`, height: `${u.height}px` });
        fly.innerHTML = `<div class="bq-dk-in"><div class="bq-dk-card bq-dk-front bq-dk-face" style="--dc:${colOf(st.cur)}">${front(st.cur, st)}</div><div class="bq-dk-card bq-dk-back bq-dk-face bq-dk-flip">${back}</div></div>`;
        box.appendChild(fly); fw.__dkFly = fly;
        box.querySelectorAll('[data-dk-btn], [data-dk-pile]').forEach((x) => { x.setAttribute('aria-disabled', 'true'); if (x.tagName === 'BUTTON') x.disabled = true; });
        const top = pile.querySelector('.bq-dk-card:last-child'); if (top) top.style.visibility = 'hidden';
        const sx = p.width / u.width; const dx = p.left - u.left; const dy = p.top - u.top;
        const anim = fly.animate([
          { transform: `translate(${dx}px, ${dy}px) scale(${sx})` },
          { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 40}px) scale(${(sx + 1) / 2 * 1.06})`, offset: 0.5 },
          { transform: 'translate(0, 0) scale(1)' }], { duration: 720, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'forwards' });
        fly.firstElementChild.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.15 }, { transform: 'rotateY(0deg)' }], { duration: 720, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'forwards' });
        fly.__anim = anim; anim.onfinish = done; anim.oncancel = () => { if (fw.__dkFly === fly) done(); else fly.remove(); };
        return true;
      },
      over: (st) => !!st.cur && st.pos >= st.list.length,
      summary: (st) => (st.drawn.length ? `${d.title}: ${st.drawn.length} carta(s) trabalhada(s).\n${st.drawn.map((x) => `• [${cats[x.c]?.name || ''}] ${x.t}`).join('\n')}` : ''),
    };
  }

  // ======================================================================
  // Motor: catálogo, cabeçalho, sincronização e registro
  // ======================================================================
  function mount(root, cfg) {
    // montar de novo na mesma área (ex.: trocar o paciente) desliga os ouvintes da montagem anterior:
    // sem isso cada clique e cada “Salvar na sessão” valiam em dobro
    root.__bqOff?.abort(); const off = new AbortController(); root.__bqOff = off; const L = { signal: off.signal };
    const role = cfg.role; const auth = role !== 'pac';
    const catalog = cfg.catalog || []; const meta = Object.fromEntries(catalog.map((g) => [g.id, g]));
    const names = { T: cfg.proName || 'Terapeuta', C: cfg.kid || 'Criança' };
    const send = cfg.send || (() => {});
    let S = null; let ages = 'todas'; let cond = ''; let showConds = false; let panel = ''; const timers = {};
    const later = (k, ms, a) => { clearTimeout(timers[k]); timers[k] = setTimeout(() => { delete timers[k]; act(a, true); }, ms); };
    const clearTimers = () => { for (const k of Object.keys(timers)) clearTimeout(timers[k]); };
    off.signal.addEventListener('abort', clearTimers);
    const who = (p) => (p === 'C' ? `🧒 ${esc(names.C)}` : `🧑‍⚕️ ${esc(names.T)}`);
    const me = () => (role === 'pro' ? 'T' : role === 'pac' ? 'C' : (S?.st.turn || 'C'));
    const ctx = () => ({ role, auth, names, who, me: me(), later, flushMs: cfg.flushMs, act: (a) => act(a), locked: () => role === 'pac' && S?.lock });
    // avisos do jogo: com ícone e tipo (ok, vez, trava, erro), nas cores da identidade visual da clínica
    const ICO = { ok: '✓', turn: '⏳', lock: '🔒', go: '🎉', err: '!', info: '💬' };
    const toast = (t, kind = 'info') => { const el = root.querySelector('[data-bq-toast]'); if (!el) return; el.className = `bq-toast bq-t-${kind}`; el.innerHTML = `<i aria-hidden="true">${ICO[kind] || ICO.info}</i><span>${esc(t)}</span>`; el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 2800); };

    function openGame(id, opts = {}) {
      if (!G[id]) { toast('Este jogo ainda não carregou nesta tela. Atualize a página para usar a versão mais nova.', 'err'); return; }
      if (pen.big) bigBoard(false);
      clearTimers(); S = { id, st: G[id].init(opts), seq: 0, lock: S?.lock || false, opts }; panel = '';
      if (role === 'pro') send({ op: 'open', id, st: S.st, seq: 0, lock: S.lock, names });
      render();
      // quadro de desenho e jogos de blocos na página: leva o jogo para o alto da tela (o quadro é medido pela altura da janela)
      if ((G[id].fluid || G[id].toTop) && !fitOn()) requestAnimationFrame(() => {
        const tb = document.querySelector('.topbar'); const off = tb && getComputedStyle(tb).position === 'sticky' ? tb.getBoundingClientRect().bottom : 0;
        const top = (root.querySelector('[data-bq-turn]') || root).getBoundingClientRect().top - off - 6;
        if (Math.abs(top) > 8) window.scrollBy({ top, behavior: 'smooth' });
      });
    }
    // lousa grande (Desenhando Juntos e Rabisco Mágico): o quadro cobre a tela; no celular tenta tela cheia deitada
    let bigFs = false;
    function bigBoard(on) {
      if (pen.big === on) return;
      pen.big = on;
      document.documentElement.classList.toggle('bq-bigon', on);
      const touch = window.matchMedia('(pointer: coarse)').matches;
      if (on && touch && !isFull() && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { bigFs = true; return screen.orientation?.lock?.('landscape'); }).catch(() => {});
      } else if (!on && bigFs) { bigFs = false; try { screen.orientation?.unlock?.(); } catch { /* ignora */ } if (isFull()) document.exitFullscreen?.().catch(() => {}); }
      if (S) render();
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pen.big) bigBoard(false); }, L);
    document.addEventListener('fullscreenchange', () => { if (bigFs && !isFull()) { bigFs = false; bigBoard(false); } }, L);
    off.signal.addEventListener('abort', () => { if (pen.big) { pen.big = false; document.documentElement.classList.remove('bq-bigon'); } });
    function closeGame() { if (pen.big) bigBoard(false); clearTimers(); S = null; panel = ''; if (role === 'pro') send({ op: 'close' }); render(); }
    function act(a, fromTimer = false) {
      if (!S) return;
      if (role === 'pac') {
        if (S.lock) { toast('Espere um pouquinho: agora quem mexe é a terapeuta', 'lock'); return; }
        if (G[S.id].turn && S.st.turn === 'T' && !over(S.st)) { toast(`Espere: agora é a vez de ${names.T}.`, 'turn'); return; }
        send({ op: 'act', a }); return;
      }
      apply(a, fromTimer ? 'T' : me());
    }
    function apply(a, by) {
      const g = G[S.id];
      if (role === 'pro' && by === 'C' && S.lock) return;
      const a2 = g.prepare ? g.prepare(S.st, a, by) : a;
      const st2 = g.reduce(S.st, a2, by);
      if (!st2) { if (g.turn && by !== S.st.turn && a.t !== 'hide') toast(`Agora é a vez de ${names[S.st.turn]}.`, 'turn'); return; }
      S.st = st2; S.seq++;
      if (role === 'pro') send({ op: 'apply', a: a2, by, seq: S.seq });
      update(a2);
    }
    // mensagens da outra tela
    function onMsg(m) {
      if (!m || typeof m !== 'object') return;
      if (role === 'pro') {
        if (m.op === 'act' && S && m.a?.t !== 'undo') apply(m.a, 'C'); // “voltar” é só da terapeuta
        else if (m.op === 'hello' && S) send({ op: 'open', id: S.id, st: S.st, seq: S.seq, lock: S.lock, names });
        return;
      }
      if (m.op === 'open' && G[m.id]) { if (pen.big) bigBoard(false); clearTimers(); if (m.names) { names.T = String(m.names.T || names.T).slice(0, 40); names.C = String(m.names.C || names.C).slice(0, 40); } S = { id: m.id, st: m.st, seq: m.seq, lock: !!m.lock }; cfg.onShow?.(true); render(); }
      else if (m.op === 'apply' && S) {
        if (m.seq !== S.seq + 1) { send({ op: 'hello' }); return; }
        const st2 = G[S.id].reduce(S.st, m.a, m.by); if (st2) S.st = st2; S.seq = m.seq; update(m.a);
      } else if (m.op === 'lock' && S) { S.lock = !!m.lock; render(); toast(S.lock ? 'A terapeuta vai mexer agora' : 'Pode jogar!', S.lock ? 'lock' : 'go'); }
      else if (m.op === 'close') { if (pen.big) bigBoard(false); clearTimers(); S = null; cfg.onShow?.(false); render(); }
      else if (m.op === 'ping') send({ op: 'hello' });
    }

    // ---------- desenho da tela ----------
    function header() {
      const g = meta[S.id] || {}; const turn = '';
      const tools = role === 'pac' ? ''
        : `${role === 'pro' ? `<button type="button" class="bq-hb${S.lock ? ' on' : ''}" data-cmd="lock" title="${S.lock ? 'A criança só olha. Clique para deixar a criança jogar.' : 'A criança pode jogar. Clique para só você mexer.'}">${S.lock ? '🔒 Só eu mexo' : '🔓 Criança joga'}</button>` : ''}
          ${G[S.id].options ? '<button type="button" class="bq-hb" data-cmd="opts">⚙️ Opções</button>' : ''}
          <button type="button" class="bq-hb" data-cmd="restart">↺ Recomeçar</button>
          <button type="button" class="bq-hb bq-info${panel === 'sheet' ? ' on' : ''}" data-cmd="sheet" title="Ficha clínica do jogo" aria-label="Ficha clínica do jogo">i</button>
          ${cfg.canLog ? '<button type="button" class="bq-hb" data-cmd="log">📝 Registrar</button>' : ''}
          <button type="button" class="bq-hb" data-cmd="back">← Jogos</button>`;
      return `<header class="bq-h"><b class="bq-title"><span>${esc(g.emoji || '🎲')}</span>${esc(g.title || S.id)}</b>${turn}<span class="bq-sp"></span>${tools}${fullBtn()}</header>`;
    }
    // faixa grande com a vez de quem joga (em todos os jogos: por turno, juntos ou só a terapeuta)
    const over = (st) => !!(G[S.id].over ? G[S.id].over(st) : (st.win || st.end || st.over));
    function turnbar() {
      const st = S.st; const turnG = !!G[S.id].turn && (st.turn === 'C' || st.turn === 'T');
      if (over(st)) return '<div class="bq-turnbar end" data-bq-turn><span>🏁</span><b>Fim de jogo!</b></div>';
      if (S.lock && role !== 'local') return role === 'pac' ? '<div class="bq-turnbar who-T wait" data-bq-turn><span>🔒</span><b>Agora quem mexe é a terapeuta.</b><small>Espere um pouquinho e olhe a tela.</small></div>'
        : '<div class="bq-turnbar who-T" data-bq-turn><span>🔒</span><b>Só você mexe agora</b><small>A criança está só olhando.</small></div>';
      if (!turnG) return role === 'pac' ? '<div class="bq-turnbar both me" data-bq-turn><span>🤝</span><b>Pode jogar!</b><small>Vocês dois podem mexer.</small></div>'
        : '<div class="bq-turnbar both" data-bq-turn><span>🤝</span><b>Vocês dois podem jogar</b></div>';
      const t = st.turn; const mine = role === 'local' ? true : t === me();
      const nm = esc(names[t]); const ico = t === 'C' ? '🧒' : '🧑‍⚕️';
      if (role === 'pac') return mine ? `<div class="bq-turnbar who-C me" data-bq-turn><span>👉</span><b>Sua vez, ${nm}!</b><small>Pode jogar.</small></div>`
        : `<div class="bq-turnbar who-T wait" data-bq-turn><span>⏳</span><b>Vez de ${nm}</b><small>Espere a sua vez.</small></div>`;
      if (role === 'pro') return mine ? `<div class="bq-turnbar who-T me" data-bq-turn><span>👉</span><b>Sua vez</b><small>${ico} ${nm}</small></div>`
        : `<div class="bq-turnbar who-C wait" data-bq-turn><span>⏳</span><b>Vez de ${ico} ${nm}</b><small>Aguardando a jogada.</small></div>`;
      return `<div class="bq-turnbar who-${t} me" data-bq-turn><span>${ico}</span><b>Vez de ${nm}</b></div>`;
    }
    function refreshTurn() { const el = root.querySelector('[data-bq-turn]'); const h = turnbar(); if (el && el.outerHTML !== h) el.outerHTML = h; }
    // centraliza o jogo na área disponível (sala de vídeo, link da criança e tela cheia), sem mudar a escala:
    // o tamanho fica estável durante a partida; se não couber, rola na vertical
    const fitOn = () => root.matches('.tele-play, [data-bq-online="pac"]') || (isFull() && root.matches(':fullscreen, .bq-page'));
    let fitRaf = 0;
    function fit() {
      cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(() => {
        root.classList.toggle('bq-fitmode', fitOn());
        const body = root.querySelector('[data-bq-body]'); if (!body) return;
        body.classList.toggle('bq-fluid', !!(S && G[S.id]?.fluid));
      });
    }
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(root);
    // teclado do celular: mede a altura que ele cobre, reserva esse espaço no fim do jogo (--bq-kb)
    // e traz o campo em foco para a área visível
    const vv = window.visualViewport;
    const typing = (el) => !!el && root.contains(el) && el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select');
    const reveal = () => { const a = document.activeElement; if (typing(a)) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
    function kbd() {
      const h = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      const v = h > 80 ? h : 0; // abaixo disso é só a barra do navegador
      if (root.style.getPropertyValue('--bq-kb') !== `${v}px`) root.style.setProperty('--bq-kb', `${v}px`);
      return v;
    }
    if (vv) {
      vv.addEventListener('resize', () => { kbd(); requestAnimationFrame(reveal); }, L);
      vv.addEventListener('scroll', kbd, L);
    }
    root.addEventListener('focusin', (e) => { if (typing(e.target)) { setTimeout(() => { kbd(); reveal(); }, 300); } }, L);
    root.addEventListener('focusout', () => setTimeout(() => { if (!typing(document.activeElement)) kbd(); }, 250), L);
    function panelHtml() {
      if (!S || role === 'pac') return '';
      const g = meta[S.id] || {};
      if (panel === 'sheet') return `<div class="bq-panel bq-sheet-pop"><header><b>Ficha clínica</b><button type="button" class="bq-x" data-cmd="sheet" aria-label="Fechar">×</button></header>${sheetHtml(g, true)}</div>`;
      if (panel === 'opts') {
        const o = S.opts || {};
        return `<form class="bq-panel bq-opts" data-optsf>${G[S.id].options.map((f) => `<label><span>${esc(f.label)}</span>${f.type === 'select' ? `<select name="${f.k}">${f.choices.map(([v, l]) => `<option value="${esc(v)}" ${String(o[f.k] ?? f.def) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
          : f.type === 'textarea' ? `<textarea name="${f.k}" rows="4">${esc(o[f.k] || '')}</textarea>` : `<input name="${f.k}" value="${esc(o[f.k] || '')}" autocomplete="off">`}</label>`).join('')}
          <button class="bq-btn">Começar com essas opções</button></form>`;
      }
      if (panel === 'log') {
        const text = G[S.id].summary(S.st, ctx());
        return `<form class="bq-panel" data-logf><label><span>O que vai para a sessão (pode editar)</span><textarea name="summary" rows="5">${esc(text || `${g.title}: `)}</textarea></label>
          ${cfg.needPatient && !cfg.patient?.() ? '<p class="bq-warn">Escolha o paciente no alto da página para registrar.</p>' : ''}<button class="bq-btn">Salvar na sessão</button></form>`;
      }
      return '';
    }
    // ficha clínica completa do jogo
    function sheetHtml(g, card) {
      const chips = (a, cls) => (a || []).map((x) => `<span class="${cls}">${esc(x)}</span>`).join('');
      return `${card ? `<header class="bq-sh-h"><span>${esc(g.emoji)}</span><div><h3>${esc(g.title)}</h3><small>${esc(g.groupLabel || '')}</small></div></header>` : ''}
        <p class="bq-sh-tags"><span class="bq-sh-age">${ageL(g)}</span>${g.lvl ? `<span>Intensidade ${esc(String(g.lvl).toLowerCase())}</span>` : ''}</p>
        ${g.mod ? `<h4>🎯 Modalidade</h4><p>${esc(g.mod)}</p>` : ''}
        <h4>✨ Objetivo terapêutico</h4><p>${esc(g.goal)}</p>
        ${g.condL?.length ? `<h4>🩺 Condições em que ajuda</h4><p class="bq-sh-cond">${chips(g.condL.map((c) => c[1]), 'c')}</p>` : ''}
        ${g.aims?.length ? `<ul class="bq-sh-aims">${g.aims.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${g.fe?.length ? `<h4>🧠 Funções trabalhadas</h4><p class="bq-sh-fe">${chips(g.fe, 'f')}</p>` : ''}
        <h4>🕹️ Como usar</h4><p>${esc(g.how)}</p>
        <h4>👀 O que observar</h4><p>${esc(g.observe)}</p>
        ${g.tip ? `<div class="bq-sh-tip"><b>🩺 Observação clínica</b><p>${esc(g.tip)}</p></div>` : ''}`;
    }
    function catalogHtml() {
      const fitAge = (g) => ages === 'todas' || (ages === '3' ? g.ages[0] <= 5 : ages === '6' ? g.ages[0] <= 8 && g.ages[1] >= 6 : ages === '9' ? g.ages[0] <= 12 && g.ages[1] >= 9 : ages === '13' ? g.ages[0] <= 17 && g.ages[1] >= 13 : g.ages[1] >= 18);
      const fit = (g) => fitAge(g) && (!cond || (g.cond || []).includes(cond));
      const conds = [...new Map(catalog.flatMap((g) => g.condL || [])).entries()];
      const groups = {}; for (const g of catalog.filter(fit)) (groups[g.groupLabel] ||= []).push(g);
      return `<div class="bq-cat"><header class="bq-h"><b class="bq-title"><span>🎲</span>Jogos</b><span class="bq-sp"></span>
          <span class="bq-ages">${[['todas', 'Todas as idades'], ['3', '3–5'], ['6', '6–8'], ['9', '9–12'], ['13', 'Adolescentes'], ['18', 'Adultos']].map(([v, l]) => `<button type="button" class="${ages === v ? 'on' : ''}" data-cmd="ages" data-v="${v}">${l}</button>`).join('')}</span>
          ${role !== 'pac' ? `<button type="button" class="bq-hb bq-info${showConds || cond ? ' on' : ''}" data-cmd="conds" title="Filtrar por demanda clínica" aria-label="Filtrar por demanda clínica">i</button>` : ''}${fullBtn()}${role === 'pro' ? '<button type="button" class="bq-hb" data-cmd="hide">✕ Fechar</button>' : ''}</header>
        ${conds.length && role !== 'pac' && (showConds || cond) ? `<p class="bq-conds"><span>Para:</span><button type="button" class="${cond ? '' : 'on'}" data-cmd="cond" data-v="">Todas as demandas</button>${conds.map(([k, l]) => `<button type="button" class="${cond === k ? 'on' : ''}" data-cmd="cond" data-v="${esc(k)}">${esc(l)}</button>`).join('')}</p>` : ''}
        ${role === 'pro' ? '<p class="bq-muted">Escolha um jogo: ele abre na tela do paciente também. Você decide se o paciente pode mexer.</p>' : ''}
        ${Object.entries(groups).map(([gl, list]) => `<h3 class="bq-gl">${esc(gl)}</h3><div class="bq-grid">${list.map((g) => `<button type="button" class="bq-gc" data-cmd="pick" data-v="${g.id}"><span>${esc(g.emoji)}</span><b>${esc(g.title)}</b><small>${ageL(g)}</small></button>`).join('')}</div>`).join('')}</div>`;
    }
    // jogo + Zelo (o mascote só reaparece animado quando muda a fala)
    let lastSay = '';
    function view() {
      const g = G[S.id]; const m = g.mascot?.(S.st, ctx());
      const html = g.view(S.st, ctx()) + mascot(m);
      if (m) { const key = `${m.mood}|${m.t}`; const same = key === lastSay; lastSay = key; return same ? html.replace('class="bq-mascot"', 'class="bq-mascot still"') : html; }
      return html;
    }
    // tela cheia (consultório, estudo e a página da criança; na sala de vídeo usa a tela cheia da própria sala)
    const fsEl = () => root.closest('.bq-page') || (role === 'pac' && !document.querySelector('[data-tele]') ? root : null);
    const canFull = () => !!fsEl() && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const fullBtn = () => (canFull() ? `<button type="button" class="bq-hb" data-cmd="full" title="Tela cheia">${isFull() ? '🗗 Sair da tela cheia' : '⛶ Tela cheia'}</button>` : '');
    const toggleFull = () => { const el = fsEl(); if (!el) return; if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {}); };
    document.addEventListener('fullscreenchange', () => { root.querySelectorAll('[data-cmd="full"]').forEach((b) => { b.textContent = isFull() ? '🗗 Sair da tela cheia' : '⛶ Tela cheia'; }); fit(); }, L);
    function keepInputs() { const k = {}; root.querySelectorAll('[data-keep]').forEach((i) => { k[i.name] = { v: i.value, f: document.activeElement === i }; }); return k; }
    function restoreInputs(k) { root.querySelectorAll('[data-keep]').forEach((i) => { if (k[i.name]) { i.value = k[i.name].v; if (k[i.name].f) i.focus(); } }); }
    function render() {
      if (!S) { root.innerHTML = role === 'pac' ? '' : `${catalogHtml()}<div class="bq-toast" data-bq-toast hidden role="status" aria-live="polite"></div>`; fit(); return; }
      const k = keepInputs();
      root.innerHTML = `<div class="bq bq-${S.id}${S.lock && role === 'pac' ? ' locked' : ''}">${header()}${panelHtml()}${turnbar()}<div class="bq-body" data-bq-body><div class="bq-fit" data-bq-fit>${view()}</div></div><div class="bq-toast" data-bq-toast hidden role="status" aria-live="polite"></div></div>`;
      restoreInputs(k);
      G[S.id].mount?.(root.querySelector('[data-bq-body]'), S.st, ctx());
      fit();
    }
    function update(a) {
      const body = root.querySelector('[data-bq-body]'); const fw = body?.querySelector('[data-bq-fit]');
      refreshTurn();
      if (body && G[S.id].patch?.(body, S.st, a, ctx())) { fit(); return; }
      const k = keepInputs();
      const h = root.querySelector('.bq-h'); if (h) h.outerHTML = header();
      if (fw) { fw.innerHTML = view(); restoreInputs(k); G[S.id].mount?.(body, S.st, ctx()); fit(); } else render();
    }

    // ---------- cliques ----------
    const ask = (m, o) => (window.MZConfirm ? window.MZConfirm(m, { simple: true, ...o }) : Promise.resolve(window.confirm(m)));
    root.addEventListener('click', async (e) => {
      const pb = e.target.closest('[data-pen]'); if (pb) { const v = pb.dataset.pen; if (v === 'erase') pen.erase = true; else { pen.erase = false; pen.c = v; } root.querySelectorAll('[data-pen]').forEach((x) => x.classList.toggle('on', x === pb)); return; }
      if (e.target.closest('[data-bigboard]')) { bigBoard(!pen.big); return; }
      if (e.target.closest('[data-png]')) { const cv = root.querySelector('[data-canvas]'); if (cv) { const l = document.createElement('a'); l.href = cv.toDataURL('image/png'); l.download = 'desenho.png'; l.click(); } return; }
      const ab = e.target.closest('[data-a]'); if (ab && !ab.disabled) { try { act(JSON.parse(ab.dataset.a)); } catch { /* ignora */ } return; }
      const cb = e.target.closest('[data-cmd]'); if (!cb) return;
      const c = cb.dataset.cmd;
      if (c === 'full') toggleFull();
      else if (c === 'pick') openGame(cb.dataset.v);
      else if (c === 'ages') { ages = cb.dataset.v; render(); }
      else if (c === 'cond') { cond = cb.dataset.v; render(); }
      else if (c === 'conds') { showConds = !showConds; if (!showConds) cond = ''; render(); }
      else if (c === 'back') closeGame();
      else if (c === 'hide') { closeGame(); cfg.onHide?.(); }
      else if (c === 'restart') { const id = S.id; const o = S.opts; if (await ask('A partida atual será perdida.', { title: 'Recomeçar o jogo?', ok: 'Recomeçar' })) openGame(id, o); }
      else if (c === 'lock') { S.lock = !S.lock; send({ op: 'lock', lock: S.lock }); const h = root.querySelector('.bq-h'); if (h) h.outerHTML = header(); refreshTurn(); }
      else if (['sheet', 'opts', 'log'].includes(c)) { panel = panel === c ? '' : c; render(); }
    });
    root.addEventListener('submit', async (e) => {
      const f = e.target; e.preventDefault();
      if (f.matches('[data-af]')) { const a = JSON.parse(f.dataset.af); for (const [k, v] of new FormData(f)) a[k] = v; f.querySelectorAll('input').forEach((i) => { i.value = ''; }); act(a); root.querySelector('[data-af] input')?.focus(); }
      else if (f.matches('[data-optsf]')) openGame(S.id, Object.fromEntries(new FormData(f)));
      else if (f.matches('[data-logf]')) {
        const summary = String(new FormData(f).get('summary') || '').trim(); if (!summary) return;
        const b = f.querySelector('button'); if (f.__busy) return; f.__busy = true; b.disabled = true;
        try { const ok = await cfg.onLog?.(S.id, summary); if (ok) { panel = ''; render(); toast('Registrado na sessão', 'ok'); } else b.disabled = false; } catch (err) { toast(err.message || 'Não foi possível registrar.', 'err'); b.disabled = false; } finally { f.__busy = false; }
      }
    });
    render();
    if (role === 'pac') send({ op: 'hello' });
    return { onMsg, active: () => !!S, hello: () => { if (role === 'pac') send({ op: 'hello' }); else if (S) send({ op: 'open', id: S.id, st: S.st, seq: S.seq, lock: S.lock, names }); }, open: (id) => openGame(id), close: closeGame };
  }
  window.MZPlay = { mount, games: Object.keys(G), art: { face, animal, animals: Object.keys(ANIMAIS), emotions: Object.keys(FACE_C) } };

  // ---------- página da Brinquedoteca (consultório e estudo) ----------
  const page = document.querySelector('[data-bq-page]');
  if (page) {
    const cfg = JSON.parse(document.getElementById('bq-cfg').textContent);
    const sel = document.querySelector('[data-bq-patient]');
    const kidOf = () => sel?.selectedOptions?.[0]?.dataset.kid || 'Criança';
    let eng = null;
    const start = () => {
      eng = mount(page, { role: 'local', catalog: cfg.catalog, kid: kidOf(), proName: cfg.proName, canLog: !!cfg.canLog, needPatient: true,
        patient: () => sel?.value || '',
        onLog: async (game, summary) => {
          if (!sel?.value) throw new Error('Escolha o paciente no alto da página.');
          const [pid, appt] = String(sel.value).split(':');
          const r = await fetch(cfg.logUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patient: Number(pid), appt: Number(appt) || null, game, summary, mode: 'presencial' }) });
          const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Não foi possível registrar.');
          return true;
        } });
      if (cfg.open) eng.open(cfg.open);
    };
    sel?.addEventListener('change', () => { cfg.open = null; start(); });
    start();
  }

  // ---------- na teleconsulta ----------
  const tele = document.querySelector('[data-tele]');
  const box = tele?.querySelector('[data-play]');
  if (tele && box) {
    const tcfg = JSON.parse(document.getElementById('tele-cfg').textContent);
    const P = tcfg.play || {}; const role = tcfg.role;
    const btn = tele.querySelector('[data-play-toggle]');
    const show = (on) => { box.hidden = !on; tele.dataset.playing = on ? 'on' : ''; btn?.classList.toggle('on', on); };
    const send = (g) => window.MZTeleGame?.send(g);
    const eng = mount(box, { role, catalog: P.catalog, kid: P.kid, proName: P.proName, canLog: role === 'pro', send,
      onShow: show, onHide: () => show(false),
      onLog: async (game, summary) => {
        const r = await fetch(P.logUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patient: P.patient, appt: P.appt, game, summary, mode: 'online' }) });
        const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Não foi possível registrar.');
        return true;
      } });
    document.addEventListener('mz-game', (e) => eng.onMsg(e.detail));
    document.addEventListener('mz-game-ready', () => eng.hello());
    document.addEventListener('mz-tele-end', () => show(false)); // sessão encerrada: o jogo sai da tela
    btn?.addEventListener('click', () => { if (box.hidden) show(true); else { eng.close(); show(false); } });
  }

  // ---------- com Meet ou Zoom: jogo numa página à parte, com as jogadas passando pelo servidor ----------
  const online = document.querySelector('[data-bq-online]');
  if (online) {
    const ocfg = JSON.parse(document.getElementById('bq-cfg').textContent);
    const role = online.dataset.bqOnline;
    let chain = Promise.resolve();
    const send = (g) => { chain = chain.then(() => fetch(ocfg.sigUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ g }) }).catch(() => {})); };
    const wait = document.querySelector('[data-bq-wait]'); const peer = document.querySelector('[data-bq-peer]');
    const eng = mount(online, { role, catalog: ocfg.catalog, kid: ocfg.kid, proName: ocfg.proName, canLog: role === 'pro', send, flushMs: 120,
      onShow: (on) => { online.hidden = !on; if (wait) wait.hidden = on; },
      onLog: async (game, summary) => {
        const r = await fetch(ocfg.logUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patient: ocfg.patient, appt: ocfg.appt, game, summary, mode: 'online' }) });
        const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Não foi possível registrar.');
        return true;
      } });
    const es = new EventSource(ocfg.sigUrl);
    es.onopen = () => { eng.hello(); if (role === 'pro') send({ op: 'ping' }); }; // reconectou: pede (criança) ou reenvia (terapeuta) o jogo aberto
    es.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (role === 'pro' && peer && m.g?.op === 'hello') { peer.textContent = 'Criança conectada ✓'; peer.classList.add('on'); }
      eng.onMsg(m.g);
    };
  }
})();
