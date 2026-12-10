// Tela da Sessão (gravação, editor com formatação, rascunho salvo sozinho, hipótese diagnóstica com CID-10/CID-11,
// finalizar com pagamento) e a linha do tempo do prontuário. Usadas pela ficha do paciente (routes/patients.js).
import { one } from '../lib/db.js';
import { html, raw, brDate, brDateTime, label, weekday, money } from '../lib/html.js';
import { todayLocal } from '../lib/time.js';
import { can } from '../lib/perm.js';
import * as CID from '../lib/cid.js';
import * as RT from '../lib/richtext.js';
import * as Rec from '../lib/records.js';
import * as Tele from '../lib/tele.js';
import { panel as sessionAiPanel } from './sessionai.js';
import { FEATURES } from '../lib/html.js';
import * as Play from '../lib/play.js';
import * as Notes from '../lib/sessnotes.js';

const nm = (p) => p.social_name || p.name;
const hm = (dt) => (dt ? String(dt).slice(11, 16) : '');
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// ---------- campos ----------
export function editor(name, value, { placeholder = '' } = {}) {
  return html`<div class="rte" data-rte>
    <div class="rte-bar" role="toolbar" aria-label="Formatação do texto">
      <button type="button" data-cmd="bold" title="Negrito (Ctrl+B)" aria-label="Negrito"><b>N</b></button>
      <button type="button" data-cmd="italic" title="Itálico (Ctrl+I)" aria-label="Itálico"><i>I</i></button>
      <button type="button" data-cmd="underline" title="Sublinhado (Ctrl+U)" aria-label="Sublinhado"><u>S</u></button>
      <span class="rte-sep" aria-hidden="true"></span>
      <select data-size aria-label="Tamanho da fonte" title="Tamanho da fonte"><option value="">Tamanho</option><option value="2">Pequeno</option><option value="3">Normal</option><option value="5">Grande</option><option value="6">Muito grande</option></select>
      <span class="rte-sep" aria-hidden="true"></span>
      <button type="button" data-cmd="insertUnorderedList" title="Lista com marcadores" aria-label="Lista com marcadores">• Lista</button>
      <button type="button" data-cmd="insertOrderedList" title="Lista numerada" aria-label="Lista numerada">1. Lista</button>
      <span class="rte-sep" aria-hidden="true"></span>
      <button type="button" data-cmd="removeFormat" title="Tirar a formatação do trecho selecionado" aria-label="Limpar formatação">Limpar</button>
      <button type="button" data-cmd="undo" title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
      <button type="button" data-cmd="redo" title="Refazer" aria-label="Refazer">↷</button>
    </div>
    <div class="rte-area" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Registro da sessão" data-placeholder="${placeholder}" data-rte-area>${raw(RT.sanitize(value || ''))}</div>
    <input type="hidden" name="${name}" value="">
  </div>`;
}
const chip = (kind, code) => html`<span class="cid-chip" data-code="${code}"><b>${code}</b><span>${CID.nameOf(kind, code)}</span><input type="hidden" name="${kind}" value="${code}"><button type="button" data-cid-del aria-label="Remover ${code}">×</button></span>`;
function cidField(kind, codes) {
  const list = kind === 'cid10' ? CID.CID10 : CID.CID11;
  return html`<div class="fld cid-field" data-cid="${kind}">
    <span>${kind === 'cid10' ? 'CID-10' : 'CID-11'} <small class="muted">(opcional · pode ter mais de um)</small></span>
    <div class="cid-box"><span class="cid-chips" data-cid-chips>${codes.map((c) => chip(kind, c))}</span>
      <input list="${kind}-list" data-cid-input placeholder="${kind === 'cid10' ? 'Ex.: F41.1 ou “ansiedade”' : 'Ex.: 6B00 ou “ansiedade”'}" autocomplete="off" aria-label="Adicionar ${kind === 'cid10' ? 'CID-10' : 'CID-11'}"></div>
    <datalist id="${kind}-list">${list.map(([c, n]) => html`<option value="${c}" label="${c} · ${n}">${n}</option>`)}</datalist>
  </div>`;
}
export function diagnosisFields(d = {}) {
  const has = d.hypothesis || (d.cid10 || []).length || (d.cid11 || []).length;
  return html`<details class="dx-box" ${has ? raw('open') : ''}><summary><b>Hipótese diagnóstica</b> <small class="muted">e CID-10 / CID-11 (opcional)</small></summary>
    <label class="fld"><span>Hipótese diagnóstica</span><textarea name="hypothesis" rows="2" maxlength="2000" placeholder="Hipótese em investigação, critérios observados…">${d.hypothesis || ''}</textarea></label>
    <div class="form-grid">${cidField('cid10', d.cid10 || [])}${cidField('cid11', d.cid11 || [])}</div>
    <p class="muted small">Digite o código ou parte do nome e escolha na lista; códigos fora da lista também são aceitos.</p>
  </details>`;
}
const dxView = (r) => (r.hypothesis || r.cid10.length || r.cid11.length ? html`<div class="ptl-dx"><span class="ptl-lbl">Hipótese diagnóstica</span>
  ${r.hypothesis ? html`<p>${r.hypothesis}</p>` : ''}
  <p class="cid-tags">${r.cid10.map((c) => html`<span class="cid-tag" title="${CID.nameOf('cid10', c)}">CID-10 ${c}</span>`)}${r.cid11.map((c) => html`<span class="cid-tag c11" title="${CID.nameOf('cid11', c)}">CID-11 ${c}</span>`)}</p></div>` : '');

// Formulário do registro (tela da sessão e edição)
export function recordForm({ action, rec = {}, apptId = null, saiRec = '', draftUrl = '', submit = 'Salvar no prontuário', cancelHref = '' }) {
  return html`<form method="post" action="${action}" class="card ses-form" data-rec-form ${draftUrl ? raw(`data-draft-url="${draftUrl}"`) : ''} id="novo-registro">
    <input type="hidden" name="sai_rec" value="${saiRec || ''}"><input type="hidden" name="appt" value="${apptId || ''}">
    <header class="ses-form-h"><h2>Registro da sessão</h2>${draftUrl ? html`<small class="muted ses-saved" data-draft-state aria-live="polite">${rec.updated_at ? `Rascunho recuperado (salvo ${brDateTime(rec.updated_at)})` : 'O rascunho é salvo automaticamente enquanto você escreve'}</small>` : ''}</header>
    <div class="form-grid">
      <label class="fld"><span>Data</span><input type="date" name="record_date" value="${String(rec.record_date || todayLocal()).slice(0, 10)}" required></label>
      <label class="fld"><span>Tipo</span><select name="kind">${Rec.KINDS.map((k) => html`<option value="${k}" ${k === (rec.kind || 'evolucao') ? raw('selected') : ''}>${label(k)}</option>`)}</select></label>
    </div>
    <label class="fld"><span>Demanda trazida <small class="muted">(aparece na linha do tempo do prontuário)</small></span><textarea name="demand" rows="2" maxlength="3000" placeholder="O que o paciente trouxe para a sessão">${rec.demand || ''}</textarea></label>
    <div class="fld"><span>Registro <small class="muted">(criptografado)</small></span>${editor('content_html', rec.html ?? rec.content_html ?? '', { placeholder: 'Procedimentos e técnicas, observações clínicas, evolução, encaminhamentos…' })}</div>
    ${diagnosisFields(rec)}
    <div class="actions"><button class="btn">${submit}</button>${cancelHref ? html`<a class="btn ghost" href="${cancelHref}">Cancelar</a>` : ''}
      ${draftUrl ? html`<button type="button" class="btn ghost danger-text" data-draft-drop>Descartar rascunho</button>` : ''}</div>
  </form>`;
}

// Sessão do dia para esta tela: a indicada (?a=) ou a de hoje em andamento
export async function currentAppt(pid, apptId) {
  if (apptId) {
    const a = await one('SELECT * FROM appointments WHERE id = ? AND patient_id = ?', [apptId, pid]);
    if (a) return a;
  }
  return one(`SELECT * FROM appointments WHERE patient_id = ? AND DATE(starts_at) = CURDATE() AND status IN ('aguardando','em_atendimento','agendada','confirmada','realizada')
    ORDER BY status = 'em_atendimento' DESC, status = 'aguardando' DESC, ABS(TIMESTAMPDIFF(MINUTE, starts_at, NOW())) LIMIT 1`, [pid]);
}

// ---------- página da sessão ----------
// Brinquedoteca: jogos registrados nesta sessão (ou hoje), para colocar no texto da evolução
// Anotações feitas na teleconsulta: inserir no registro ou redigir a evolução com a IA a partir delas
async function notesBlock(req, p, a) {
  if (!a) return '';
  const n = await Notes.get(a.id, req.user.id);
  if (Notes.isEmpty(n)) return '';
  const S = await import('../lib/sessionai.js'); const c = await S.config();
  const ai = S.allowed(c, req.user) && (await S.consentOf(p)).ok;
  return html`<section class="card ses-notes"><header class="row-head"><h2>📝 Anotações da sessão</h2><small class="muted">feitas na teleconsulta${n.updatedAt ? ` · ${brDateTime(n.updatedAt)}` : ''} · só você vê</small></header>
    ${n.text.trim() ? html`<p class="pre">${n.text}</p>` : ''}
    ${n.links.length ? html`<p class="ses-notes-l"><b>Links e materiais:</b></p><ul class="ses-notes-links">${n.links.map((l) => html`<li><a class="link" href="${l.url}" target="_blank" rel="noopener">${l.title}</a> <small class="muted">${l.url}</small></li>`)}</ul>` : ''}
    <div class="actions"><button type="button" class="btn ghost sm" data-bq-insert="${Notes.asText(n)}">Inserir no registro</button>
      ${ai ? html`<button type="button" class="btn sm" data-notes-ai="${p.id}" data-appt="${a.id}" title="A IA redige a evolução no modelo do consultório usando só as anotações (quando a sessão foi gravada, elas já entram no rascunho)">Redigir a evolução com IA</button>` : ''}</div>
  </section>`;
}
// Mensagem para o paciente com o que foi combinado: monta (com IA ou sem), revisa e envia; guarda o histórico
async function msgBlock(req, p, a) {
  if (!a) return '';
  const PM = await import('../lib/patmsg.js');
  const WA = await import('../lib/whatsapp.js'); const N = await import('../lib/notify.js');
  const waOk = WA.ready(await WA.config()) && !!p.whatsapp_optin && !!p.phone;
  const mailOk = N.emailReady(await N.config()) && !!p.email;
  const PD = await import('../lib/psydocs.js');
  const aiOk = !(await PD.aiKeyFor(await PD.aiConfig(), req.user.id)).error;
  const hist = await PM.history(p.id, req.user.id, 5);
  const cat = await PM.catalog();
  const CH = { wa: 'WhatsApp', email: 'e-mail', copiada: 'copiada' };
  return html`<section class="card pm" id="mensagem" data-pm data-pid="${p.id}" data-appt="${a.id}" data-ai="${aiOk ? '1' : ''}">
    <header class="row-head"><h2>💬 Mensagem para o paciente</h2><small class="muted">o que foi combinado, com os links dos exercícios</small></header>
    <div class="pm-start" data-pm-start>
      <p class="muted small">Monta a mensagem a partir das anotações da sessão. Os exercícios citados viram links pessoais na hora do envio. Você revisa antes de enviar.</p>
      <div class="actions">${aiOk ? html`<button type="button" class="btn sm" data-pm-make="1">✨ Preparar com IA</button>` : ''}<button type="button" class="btn ${aiOk ? 'ghost' : ''} sm" data-pm-make="0">Montar sem IA</button></div>
    </div>
    <form class="pm-edit stack" data-pm-form hidden>
      <label>Mensagem<textarea name="text" rows="10" maxlength="4000" data-pm-text></textarea></label>
      <p class="muted small" data-pm-note></p>
      <fieldset class="pm-ex"><legend>Exercícios (link pessoal, válido por 14 dias)</legend>
        <div data-pm-exlist></div>
        ${cat.length ? html`<select data-pm-add aria-label="Adicionar exercício"><option value="">+ Adicionar exercício…</option>${cat.map((e) => html`<option value="${e.key}">${e.title}</option>`)}</select>` : html`<p class="muted small">Nenhum exercício aprovado no catálogo da clínica (Exercícios → Modelos).</p>`}
      </fieldset>
      <fieldset class="pm-ch"><legend>Enviar por</legend>
        <label class="${waOk ? '' : 'na'}"><input type="checkbox" name="wa" ${waOk ? raw('checked') : raw('disabled')}> WhatsApp${waOk ? '' : html` <small class="muted">(${!p.whatsapp_optin ? 'paciente sem autorização' : !p.phone ? 'sem telefone' : 'WhatsApp da clínica desconectado'})</small>`}</label>
        <label class="${mailOk ? '' : 'na'}"><input type="checkbox" name="email" ${mailOk && !waOk ? raw('checked') : ''} ${mailOk ? '' : raw('disabled')}> E-mail${mailOk ? '' : html` <small class="muted">(${!p.email ? 'sem e-mail cadastrado' : 'envio de e-mail não configurado'})</small>`}</label>
      </fieldset>
      <div class="actions"><button class="btn" data-pm-send>Enviar</button><button type="button" class="btn ghost" data-pm-copy title="Cria os links dos exercícios e copia a mensagem pronta">Copiar mensagem</button><button type="button" class="btn ghost" data-pm-cancel>Cancelar</button></div>
      <p class="small" data-pm-msg aria-live="polite"></p>
    </form>
    ${hist.length ? html`<details class="pm-hist"><summary>Enviadas (${hist.length})</summary><ul>${hist.map((h) => html`<li><small class="muted">${brDateTime(h.created_at)} · ${String(h.channels).split(',').map((c) => CH[c] || c).join(' e ')}${h.ex.length ? ` · ${h.ex.length} exercício(s)` : ''}</small><p class="pre">${h.text}</p></li>`)}</ul></details>` : ''}
  </section>`;
}
async function playBlock(req, p, a) {
  if (!FEATURES.brinquedoteca) return '';
  const logs = await Play.forSession(req.user.id, p.id, a?.id || null).catch(() => []);
  const href = `/jogos?p=${p.id}${a ? `&a=${a.id}` : ''}`;
  // sessão on-line pelo Meet, Zoom ou outro link: os jogos abrem numa página à parte, com link para a criança
  const ext = a && a.modality === 'online' && !(a.tele_used === 'propria' || /\/tc\//.test(a.meeting_link || ''));
  const links = html`${ext ? html`<a class="btn sm" href="/jogos/online/${a.id}">🎲 Jogos pelo Meet/Zoom</a> ` : ''}<a class="btn ghost sm" href="${href}">Abrir os Jogos</a>`;
  if (!logs.length) {
    return ext ? html`<p class="bq-ses-link muted small">🎲 Sessão pelo Meet ou Zoom: <a href="/jogos/online/${a.id}">abrir os jogos e enviar o link para a criança</a>.</p>`
      : html`<p class="bq-ses-link muted small">🎲 <a href="${href}">Abrir os Jogos</a> para jogar com a criança no consultório${a?.modality === 'online' ? ' (na teleconsulta, use o botão “Jogos” da sala)' : ''}.</p>`;
  }
  return html`<section class="card bq-ses"><header><h2>🎲 Jogos nesta sessão</h2><span>${links}</span></header>
    <ul>${logs.map((l) => html`<li><div><b>${l.g.emoji} ${l.g.title}</b> <small class="muted">${hm(l.created_at)} · ${l.mode === 'presencial' ? 'consultório' : 'on-line'}</small><p>${l.summary}</p></div>
      <div class="bq-ses-a"><button type="button" class="btn ghost sm" data-bq-insert="${l.summary}">Inserir no registro</button>
      <form method="post" action="/jogos/registro/${l.id}/apagar" data-confirm="Apagar este registro do jogo?"><input type="hidden" name="back" value="/pacientes/${p.id}/sessao${a ? `?a=${a.id}` : ''}"><button class="btn ghost sm danger" title="Apagar">Apagar</button></form></div></li>`)}</ul></section>`;
}
export async function sessionPage(req, p, { apptId, auto, rec: recPick, fim }) {
  const a = await currentAppt(p.id, apptId);
  const draft = await Rec.draftOf(req.user.id, p.id);
  const dx = await Rec.latestDiagnosis(p.id, req.user.id);
  const live = a && ['aguardando', 'em_atendimento'].includes(a.status);
  const tel = a && a.modality === 'online' ? Tele.staffLink(a) : null;
  const rec = draft ? { ...draft, html: draft.content_html } : { hypothesis: dx?.hypothesis || '', cid10: dx?.cid10 || [], cid11: dx?.cid11 || [] };
  const canFinish = live && can(req.user, 'agenda');
  return html`<header class="ph ses-ph"><div><p class="eyebrow">Sessão${a ? ` · ${weekday(String(a.starts_at).slice(0, 10))}, ${brDate(a.starts_at)} às ${hm(a.starts_at)} · ${a.modality === 'online' ? 'on-line' : 'presencial'}` : ` · ${brDate(todayLocal())}`}</p>
      <h1>${nm(p)}</h1>
      ${a ? html`<p class="ses-st ses-${a.status}"><i aria-hidden="true"></i><span ${a.status === 'em_atendimento' && a.started_at ? raw(`data-since="${a.started_at}" data-tpl="Em atendimento há {m} min"`) : ''}>${a.status === 'em_atendimento' ? 'Em atendimento' : a.status === 'realizada' ? `Finalizado${a.finished_at ? ` às ${hm(a.finished_at)}` : ''}` : label(a.status)}</span></p>` : ''}</div>
    <div class="ph-actions">
      ${tel && live ? html`<a class="btn ghost" href="${tel}" ${/^\//.test(tel) ? '' : raw('target="_blank" rel="noopener"')}>Abrir a chamada</a>` : ''}
      <a class="btn ghost" href="/pacientes/${p.id}?aba=prontuario">Prontuário</a><a class="btn ghost" href="/pacientes/${p.id}/evolucao#preparar">📈 Preparar</a>
      ${canFinish ? html`<button type="button" class="btn" data-ses-finish="${a.id}">■ Finalizar sessão</button>` : ''}
    </div></header>
  <div class="ses-wrap" data-ses="${p.id}" data-ses-appt="${a?.id || ''}" data-ses-fim="${fim && a ? '1' : ''}">
    ${await sessionAiPanel(req, p, { auto, rec: recPick, appt: a?.id })}
    ${await notesBlock(req, p, a)}
    ${await msgBlock(req, p, a)}
    ${await playBlock(req, p, a)}
    ${recordForm({ action: `/pacientes/${p.id}/registros`, rec, apptId: a?.id, saiRec: draft?.sai_rec || '', draftUrl: `/pacientes/${p.id}/rascunho` })}
  </div>
  <dialog class="ask-dlg fc-dlg" data-fc-dlg aria-labelledby="fc-t"><div class="ask-box" data-fc-box></div></dialog>`;
}

// ---------- prontuário em linha do tempo ----------
export async function timeline(req, p) {
  const recs = await Rec.forPatient(p.id, req.user.id);
  const maps = await (await import('../lib/sessionmap.js')).idsFor(p.id, req.user.id).catch(() => new Set());
  const draft = await Rec.draftOf(req.user.id, p.id);
  const dx = await Rec.latestDiagnosis(p.id, req.user.id);
  // jogos da Brinquedoteca entram na linha do tempo, agrupados por dia (só os de quem está vendo)
  const plays = FEATURES.brinquedoteca ? await Play.history(req.user.id, p.id, 200).catch(() => []) : [];
  const byDay = new Map();
  for (const l of plays) { const d = String(l.created_at).slice(0, 10); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(l); }
  const entries = [...recs.map((r) => ({ d: String(r.record_date).slice(0, 10), r })), ...[...byDay].map(([d, logs]) => ({ d, logs }))]
    .sort((x, y) => (x.d < y.d ? 1 : x.d > y.d ? -1 : x.r ? -1 : 1));
  let lastMonth = '';
  const playItem = (d, logs) => html`<li class="ptl-item k-jogo">
      <span class="ptl-dot" aria-hidden="true"></span>
      <article class="ptl-card">
        <header class="ptl-h">
          <time class="ptl-date" datetime="${d}"><b>${brDate(d).slice(0, 5)}</b><small>${weekday(d)}</small></time>
          <div class="ptl-meta"><span class="ptl-type">🎲 Jogos</span><span class="badge b-agendada">${logs.length} ${logs.length === 1 ? 'jogo' : 'jogos'}</span></div>
        </header>
        <ul class="ptl-play">${logs.slice().reverse().map((l) => html`<li><b>${l.g.emoji} ${l.g.title}</b> <small class="muted">${String(l.created_at).slice(11, 16)} · ${l.mode === 'presencial' ? 'consultório' : 'on-line'}</small><p class="pre">${l.summary}</p></li>`)}</ul>
      </article></li>`;
  const items = entries.map(({ d, r, logs }) => {
    const ym = d.slice(0, 7);
    if (!r) {
      const sep = ym !== lastMonth ? html`<li class="ptl-month"><span>${MONTHS[Number(ym.slice(5, 7)) - 1]} de ${ym.slice(0, 4)}</span></li>` : '';
      lastMonth = ym;
      return html`${sep}${playItem(d, logs)}`;
    }
    const sep = ym !== lastMonth ? html`<li class="ptl-month"><span>${MONTHS[Number(ym.slice(5, 7)) - 1]} de ${ym.slice(0, 4)}</span></li>` : '';
    lastMonth = ym;
    const type = Rec.sessionType(r);
    const more = r.text.trim() !== r.demand.trim() || r.hypothesis || r.cid10.length || r.cid11.length;
    return html`${sep}<li class="ptl-item k-${r.kind}">
      <span class="ptl-dot" aria-hidden="true"></span>
      <article class="ptl-card">
        <header class="ptl-h">
          <time class="ptl-date" datetime="${String(r.record_date).slice(0, 10)}"><b>${brDate(r.record_date).slice(0, 5)}</b><small>${weekday(String(r.record_date).slice(0, 10))}</small></time>
          <div class="ptl-meta"><span class="ptl-type">${type ? html`<i class="ptl-ic t-${type === 'Presencial' ? 'pres' : 'on'}" aria-hidden="true"></i>${type}` : ''}</span><span class="badge b-${r.kind === 'evolucao' ? 'realizada' : 'confirmada'}">${label(r.kind)}</span>${r.appt_at ? html`<small class="muted">sessão das ${hm(r.appt_at)}</small>` : ''}</div>
          <span class="ptl-acts"><a class="link small" href="/pacientes/${p.id}/registros/${r.id}/mapa" title="Mapa mental da sessão">${maps.has(r.id) ? '🧠 ver mapa' : '🧠 mapa'}</a><a class="link small ptl-edit" href="/pacientes/${p.id}/registros/${r.id}">editar</a></span>
        </header>
        <div class="ptl-demand"><span class="ptl-lbl">Demanda trazida</span><p class="pre">${r.demand || '—'}</p></div>
        ${more ? html`<details class="ptl-more"><summary><span class="ptl-open">Ver mais</span><span class="ptl-close">Ver menos</span></summary>
          <div class="rt ptl-body">${raw(r.html)}</div>${dxView(r)}
          <p class="muted small">Registrado por ${r.autor || '—'}${r.crp ? ` (CRP ${r.crp})` : ''} · ${brDateTime(r.created_at)}${String(r.updated_at) !== String(r.created_at) ? ` · alterado ${brDateTime(r.updated_at)}` : ''}</p>
        </details>` : ''}
      </article></li>`;
  });
  return html`<section class="card pr-head">
      <div><h2>Prontuário</h2><p class="muted small">Linha do tempo das suas sessões e registros. Só você vê o que escreveu aqui — nenhum outro profissional, mesmo se o paciente for transferido.</p></div>
      <div class="actions"><a class="btn" href="/pacientes/${p.id}/sessao">${draft ? 'Continuar registro' : '+ Nova sessão / registro'}</a>${recs.length ? html`<a class="btn ghost" href="/pacientes/${p.id}/evolucao">📈 Evolução do processo</a>` : ''}${recs.length ? html`<a class="btn ghost" href="/pacientes/${p.id}/prontuario" target="_blank">Imprimir ou assinar</a>` : ''}</div>
    </section>
    ${draft ? html`<div class="flash info">Há um registro em rascunho (salvo ${brDateTime(draft.updated_at)}). <a class="link" href="/pacientes/${p.id}/sessao">Continuar</a></div>` : ''}
    ${dx ? html`<section class="card dx-now"><span class="ptl-lbl">Hipótese diagnóstica atual <small class="muted">(registro de ${brDate(dx.date)})</small></span>${dx.hypothesis ? html`<p>${dx.hypothesis}</p>` : ''}
      <p class="cid-tags">${dx.cid10.map((c) => html`<span class="cid-tag" title="${CID.nameOf('cid10', c)}">CID-10 ${c}${CID.nameOf('cid10', c) ? ` · ${CID.nameOf('cid10', c)}` : ''}</span>`)}${dx.cid11.map((c) => html`<span class="cid-tag c11" title="${CID.nameOf('cid11', c)}">CID-11 ${c}${CID.nameOf('cid11', c) ? ` · ${CID.nameOf('cid11', c)}` : ''}</span>`)}</p></section>` : ''}
    ${entries.length ? html`<ol class="ptl">${items}</ol>` : html`<p class="muted pad">Nenhum registro seu ainda para este paciente.</p>`}`;
}

// Resposta da finalização para a tela da sessão: situação do pagamento e se esta pessoa pode registrá-lo
export async function payInfo(req, apptId) {
  const x = await one("SELECT * FROM payments WHERE appointment_id = ? AND origin IN ('sessao','falta') ORDER BY id DESC LIMIT 1", [apptId]);
  if (!x || (x.fee_type === 'voluntario' && !(Number(x.amount) > 0))) return null; // voluntário: nada a cobrar
  return { id: x.id, amount: Number(x.amount), amountText: money(x.amount), receiver: x.receiver, paid: !!x.paid_at, method: x.method ? label(x.method) : '' };
}
