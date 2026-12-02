// Tela “Evolução do paciente” (/pacientes/:id/evolucao): só com os dados do próprio profissional.
import { html, raw, brDate, brDateTime } from '../lib/html.js';
import * as SMap from '../lib/sessionmap.js';
import * as Evol from '../lib/patientevol.js';

const COLORS = Object.fromEntries(SMap.TYPES.map(([k, , c]) => [k, c]));
const LABELS = Object.fromEntries(SMap.TYPES.map(([k, l]) => [k, l]));
const INST_C = { phq9: '#D1495B', gad7: '#8065E8' };
const TONE_C = { pos: '#17915A', dif: '#D9822B', neu: '#8A90A0' };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = (d) => (d ? d.split('-').reverse().join('/') : '');
const TEND = { novo: ['Novo', 'b-confirmada'], recorrente: ['Recorrente', 'b-agendada'], diminuindo: ['Diminuindo', 'b-realizada'], resolvido: ['Resolvido', 'b-realizada'] };

// Linha do tempo em SVG (desenhada no servidor): sessões, escalas e humor no mesmo eixo de datas
function timelineSvg(d) {
  const dates = [...d.recs.map((r) => String(r.record_date instanceof Date ? r.record_date.toISOString() : r.record_date).slice(0, 10)), ...d.scales.map((s) => s.date), ...d.mood.map((m) => m.date)].filter(Boolean).sort();
  if (!dates.length) return '';
  const t0 = new Date(`${dates[0]}T12:00:00Z`).getTime(); const t1 = Math.max(new Date(`${dates[dates.length - 1]}T12:00:00Z`).getTime(), t0 + 14 * 864e5);
  const W = 980; const L = 92; const Rr = 20; const x = (s) => L + ((new Date(`${s}T12:00:00Z`).getTime() - t0) / (t1 - t0)) * (W - L - Rr);
  const H = 330; const parts = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`);
  // faixas
  const lanes = [[44, 'Sessões'], [160, 'Escalas'], [290, 'Humor']];
  for (const [y, l] of lanes) parts.push(`<text x="8" y="${y + 4}" font-size="12.5" font-weight="600" fill="#6B7280" font-family="system-ui,sans-serif">${l}</text>`);
  parts.push(`<line x1="${L}" x2="${W - Rr}" y1="44" y2="44" stroke="#E6E8ED"/><line x1="${L}" x2="${W - Rr}" y1="235" y2="235" stroke="#E6E8ED"/><line x1="${L}" x2="${W - Rr}" y1="85" y2="85" stroke="#F0F1F4" stroke-dasharray="3 4"/><line x1="${L}" x2="${W - Rr}" y1="290" y2="290" stroke="#E6E8ED"/>`);
  // meses
  const d0 = new Date(t0); const m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1));
  for (; m.getTime() <= t1; m.setUTCMonth(m.getUTCMonth() + 1)) { const xx = L + ((m.getTime() - t0) / (t1 - t0)) * (W - L - Rr); parts.push(`<line x1="${xx}" x2="${xx}" y1="30" y2="300" stroke="#EEF0F3"/><text x="${xx + 3}" y="318" font-size="11.5" fill="#8A90A0" font-family="system-ui,sans-serif">${MES[m.getUTCMonth()]}/${String(m.getUTCFullYear()).slice(2)}</text>`); }
  // sessões
  const mapIds = new Set(d.maps.map((mm) => mm.recordId));
  for (const r of d.recs) { const s = String(r.record_date instanceof Date ? r.record_date.toISOString() : r.record_date).slice(0, 10); const hasMap = mapIds.has(r.id); parts.push(`<a href="/pacientes/${r.patient_id}/registros/${r.id}${hasMap ? '/mapa' : ''}"><circle cx="${x(s)}" cy="44" r="${hasMap ? 8 : 6}" fill="${hasMap ? '#04857E' : '#fff'}" stroke="#04857E" stroke-width="2.5"><title>${esc(`${br(s)} · ${r.demand || (r.kind === 'anamnese' ? 'Anamnese' : 'Registro')}${hasMap ? ' · tem mapa' : ''}`)}</title></circle></a>`); }
  // escalas (pontuação proporcional ao máximo de cada instrumento)
  const byI = {}; for (const s of d.scales) (byI[s.inst] = byI[s.inst] || []).push(s);
  for (const [inst, list] of Object.entries(byI)) {
    const c = INST_C[inst] || '#3D7FD9'; const y = (s) => 235 - (s.score / s.max) * 150;
    if (list.length > 1) parts.push(`<polyline fill="none" stroke="${c}" stroke-width="2.5" points="${list.map((s) => `${x(s.date)},${y(s)}`).join(' ')}"/>`);
    for (const s of list) parts.push(`<circle cx="${x(s.date)}" cy="${y(s)}" r="5" fill="${c}"><title>${esc(`${s.short} ${br(s.date)}: ${s.score} pontos (${s.band})`)}</title></circle><text x="${x(s.date)}" y="${y(s) - 9}" text-anchor="middle" font-size="11" fill="${c}" font-weight="700" font-family="system-ui,sans-serif">${s.score}</text>`);
  }
  if (!d.scales.length) parts.push(`<text x="${L + 8}" y="165" font-size="12" fill="#9AA0AC" font-family="system-ui,sans-serif">Nenhuma escala respondida (PHQ-9, GAD-7)</text>`);
  if (!d.mood.length) parts.push(`<text x="${L + 8}" y="280" font-size="12" fill="#9AA0AC" font-family="system-ui,sans-serif">Nenhum check-in de humor no app</text>`);
  // humor
  for (const mo of d.mood) parts.push(`<circle cx="${x(mo.date)}" cy="290" r="${3 + mo.intensity / 3}" fill="${TONE_C[mo.tone] || '#8A90A0'}" fill-opacity=".75"><title>${esc(`${br(mo.date)}: ${mo.label} (${mo.intensity}/10)`)}</title></circle>`);
  return `<svg viewBox="0 0 ${W} ${H}" class="ev-svg" role="img" aria-label="Linha do tempo de sessões, escalas e humor" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

export function evolPage(p, d, { consent, base, ask = null }) {
  const pr = d.prep; const ov = d.overview;
  const insts = [...new Set(d.scales.map((s) => s.inst))];
  const SUG = ['Quando o sono apareceu pela primeira vez?', 'O que já foi combinado sobre a ansiedade?', 'O que mudou desde o início do acompanhamento?', 'Quais pessoas aparecem com mais frequência?'];
  return html`
  <section class="card ev-ask" id="perguntar"><header class="ev-h"><h2>🔎 Pergunte ao prontuário <small class="muted">(IA)</small></h2><small class="muted">Responde só com o que está nos seus registros, com as datas</small></header>
    ${consent.ok ? html`<form method="post" action="${base}/perguntar" class="ev-askf" data-busy="Procurando nos registros…"><input name="pergunta" maxlength="400" required placeholder="Ex.: Quando o paciente falou do pai pela última vez?" value="${ask?.q || ''}"><button class="btn">Perguntar</button></form>
      ${!ask ? html`<p class="ev-sug">${SUG.map((x) => html`<button type="button" class="chip" data-ask="${x}">${x}</button>`)}</p>` : ''}`
    : html`<p class="flash warn small">Precisa da autorização do paciente para uso de IA (aba Termos).</p>`}
    ${ask ? (ask.ok ? html`<div class="ev-ans"><p>${ask.resposta}</p>
        ${ask.fontes.length ? html`<ul class="ev-src">${ask.fontes.map((f) => html`<li>${f.recordId ? html`<a href="/pacientes/${p.id}/registros/${f.recordId}">${f.data}</a>` : html`<b>${f.data}</b>`} <q>${f.trecho}</q></li>`)}</ul>` : ''}
        <p class="muted small">Consultou ${ask.n} registro(s). A resposta não fica guardada. Confira nos registros antes de usar: a IA pode errar.</p></div>`
      : html`<p class="flash err small">${ask.error}</p>`) : ''}
  </section>

  <section class="card ev-prep" id="preparar"><header class="ev-h"><h2>Preparar a próxima sessão</h2>${pr.last ? html`<small class="muted">Último registro: ${brDate(pr.last.date)}${pr.last.demand ? ` · ${pr.last.demand.slice(0, 90)}` : ''}</small>` : ''}</header>
    <div class="ev-prep-g">
      <div><h3>Combinados da última sessão</h3>${pr.combinados.length ? html`<ul>${pr.combinados.map((t) => html`<li>${t}</li>`)}</ul>` : html`<p class="muted small">${pr.lastMapDate ? 'Nenhum combinado no último mapa.' : 'Monte o mapa da última sessão para ver os combinados aqui.'}</p>`}</div>
      <div><h3>Pontos de atenção</h3>${pr.atencao.length ? html`<ul class="ev-att">${pr.atencao.map((t) => html`<li>${t}</li>`)}</ul>` : html`<p class="muted small">Nenhum no último mapa.</p>`}</div>
      <div><h3>Escalas</h3>${pr.scaleChanges.length ? html`<ul>${pr.scaleChanges.map((s) => html`<li><b>${s.short}</b>: ${s.score} (${s.band.toLowerCase()})${s.delta != null ? html` <span class="${s.relevant ? (s.delta < 0 ? 'ev-up' : 'ev-down') : 'muted'}">${s.delta > 0 ? '+' : ''}${s.delta} desde ${'a anterior'}${s.relevant ? ' · mudança relevante' : ''}</span>` : ''} <small class="muted">${brDate(s.date)}</small></li>`)}</ul>` : html`<p class="muted small">Sem escalas respondidas.</p>`}</div>
      <div><h3>Humor desde a última sessão</h3>${pr.moodSince.length ? html`<p class="ev-mood">${pr.moodSince.slice(-10).map((m) => html`<span title="${br(m.date)}: ${m.label} (${m.intensity}/10)">${m.emoji}</span>`)}</p><p class="muted small">${pr.moodSince.length} check-in(s) · ${pr.hard} com emoções difíceis</p>` : html`<p class="muted small">Nenhum check-in no app desde a última sessão.</p>`}</div>
    </div>
    ${pr.goals.length ? html`<p class="small"><b>Objetivos em andamento:</b> ${pr.goals.map((g) => `${g.title} (${g.progress}%)`).join(' · ')}</p>` : ''}
  </section>

  <div class="ev-grid">
    <section class="card"><header class="ev-h"><h2>Objetivos terapêuticos</h2><small class="muted">Definidos por você · só você vê</small></header>
      ${d.goals.length ? html`<ul class="ev-goals">${d.goals.map((g) => html`<li class="ev-goal st-${g.status}">
          <form method="post" action="${base}/objetivos/${g.id}" class="ev-goal-f"><b>${g.title}</b>
            <div class="ev-goal-r"><input type="range" name="progress" min="0" max="100" step="10" value="${g.progress}" aria-label="Progresso de ${g.title}"><output>${g.progress}%</output>
              <select name="status" aria-label="Situação">${Object.entries(Evol.GOAL_ST).map(([k, l]) => html`<option value="${k}" ${g.status === k ? raw('selected') : ''}>${l}</option>`)}</select></div>
            <input name="note" value="${g.note || ''}" maxlength="600" placeholder="Anotação (opcional)">
            <span class="ev-goal-a"><button class="btn btn-sm">Salvar</button><button class="btn ghost btn-sm danger-text" formaction="${base}/objetivos/${g.id}/apagar" data-confirm="Apagar este objetivo?">Apagar</button><small class="muted">atualizado ${brDateTime(g.updated_at)}</small></span></form></li>`)}</ul>` : html`<p class="muted small">Nenhum objetivo ainda. Ex.: “Reduzir a evitação no trabalho”, “Retomar a rotina de sono”.</p>`}
      <form method="post" action="${base}/objetivos" class="ev-add"><input name="title" maxlength="200" required placeholder="Novo objetivo terapêutico"><button class="btn ghost btn-sm">Adicionar</button></form>
    </section>

    <section class="card"><header class="ev-h"><h2>Temas recorrentes</h2><small class="muted">Dos seus mapas de sessão · ${d.maps.length} mapa(s)</small></header>
      ${d.recurring.length ? html`<ul class="ev-themes">${d.recurring.map((g) => html`<li><span class="ev-dot" style="background:${COLORS[g.type]}" title="${LABELS[g.type]}"></span><span class="ev-t"><b>${g.label}</b><small>${LABELS[g.type]} · em ${g.count} de ${g.total} sessões · ${g.hits.map((h) => br(h.date).slice(0, 5)).join(', ')}</small></span>${g.still ? html`<span class="badge b-agendada">na última</span>` : ''}</li>`)}</ul>`
        : html`<p class="muted small">${d.maps.length < 2 ? 'Os temas aparecem quando houver pelo menos 2 mapas de sessão. Use “🧠 mapa” nos registros do prontuário.' : 'Nenhum tema se repetiu entre os mapas até aqui.'}</p>`}
    </section>
  </div>

  <section class="card"><header class="ev-h"><h2>Linha do tempo</h2>
      <small class="ev-leg"><span><i style="background:#04857E"></i>sessão com mapa</span><span><i style="background:#fff;border:2px solid #04857E"></i>sessão</span>${insts.map((k) => html`<span><i style="background:${INST_C[k] || '#3D7FD9'}"></i>${d.scales.find((s) => s.inst === k).short}</span>`)}<span><i style="background:#17915A"></i>humor bom</span><span><i style="background:#D9822B"></i>humor difícil</span></small></header>
    ${d.recs.length || d.scales.length || d.mood.length ? html`<div class="ev-tl">${raw(timelineSvg(d))}</div><p class="muted small">Passe o mouse nos pontos para ver detalhes. Escalas na mesma altura proporcional ao máximo de cada uma (quanto mais alto, mais sintomas).</p>` : html`<p class="muted small">Ainda não há sessões, escalas ou check-ins de humor.</p>`}
  </section>

  <section class="card ev-ov" id="panorama"><header class="ev-h"><h2>Panorama do processo <small class="muted">(IA)</small></h2>
      <span>${ov ? html`<small class="muted">Gerado ${brDateTime(ov.at)} com ${ov.sessions} registro(s)</small>` : ''}
        ${consent.ok ? html`<form method="post" action="${base}/panorama" data-busy="Montando o panorama… até 1 minuto"><button class="btn ${ov ? 'ghost ' : ''}btn-sm">${ov ? 'Atualizar' : '✨ Gerar panorama'}</button></form>` : ''}</span></header>
    ${!consent.ok ? html`<p class="flash warn small">O panorama com IA precisa da autorização do paciente para uso de IA (aba Termos).</p>` : ''}
    ${ov ? html`<p class="ev-pan">${ov.panorama}</p>
      ${ov.temas.length ? html`<h3>Temas</h3><ul class="ev-ovt">${ov.temas.map((t) => html`<li><b>${t.tema}</b> <span class="badge ${TEND[t.tendencia][1]}">${TEND[t.tendencia][0]}</span> <small class="muted">${t.datas.join(', ')}</small></li>`)}</ul>` : ''}
      ${ov.padroes.length ? html`<h3>Padrões</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Situação</th><th>Emoção</th><th>Comportamento</th><th>Quando</th></tr></thead><tbody>${ov.padroes.map((x) => html`<tr><td>${x.situacao}</td><td>${x.emocao}</td><td>${x.comportamento}</td><td><small>${x.datas.join(', ')}</small></td></tr>`)}</tbody></table></div>` : ''}
      ${ov.mudancas.length ? html`<h3>Mudanças relatadas</h3><ul class="ev-chg">${ov.mudancas.map((x) => html`<li><time>${x.data}</time> ${x.texto}</li>`)}</ul>` : ''}
      <div class="ev-grid">${ov.pendencias.length ? html`<div><h3>Em aberto</h3><ul>${ov.pendencias.map((x) => html`<li>${x}</li>`)}</ul></div>` : ''}${ov.proxima.length ? html`<div><h3>Para retomar</h3><ul>${ov.proxima.map((x) => html`<li>${x}</li>`)}</ul></div>` : ''}</div>
      <p class="muted small">Organizado pela IA só a partir dos seus registros (sem nome, CPF, telefone e com nomes de terceiros trocados). Não é diagnóstico nem orientação clínica: revise com o seu julgamento.</p>
      <form method="post" action="${base}/panorama/apagar" data-confirm="Apagar o panorama?"><button class="btn ghost btn-sm danger-text">Apagar o panorama</button></form>`
    : html`<p class="muted small">Um resumo do percurso a partir dos seus últimos registros: temas e tendência, padrões (situação → emoção → comportamento), mudanças relatadas, o que ficou em aberto e o que retomar.</p>`}
  </section>`;
}
