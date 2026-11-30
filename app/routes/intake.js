// Pré-anamnese: página pública (/pre/:token), envio e leitura na ficha do paciente (/pre-anamnese) e modelos
// editáveis (Configurações → Formulários).
import * as I from '../lib/intake.js';
import * as Brand from '../lib/brand.js';
import * as Rec from '../lib/records.js';
import { q, one, audit } from '../lib/db.js';
import { page, bare, html, raw, brDateTime, logoTag } from '../lib/html.js';
import { router, send, int, str } from '../lib/router.js';
import { canSeePatient, forbidden, can } from '../lib/perm.js';
import { todayLocal } from '../lib/time.js';

const ipOf = (req) => String(req.get('cf-connecting-ip') || req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();
const arr = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

// ---------- página pública ----------
export function formPage(l, { action, title, done, saved, alerts = [] }) {
  const b = Brand.get();
  return html`<main class="legal pre-pub">
    ${logoTag('legal-logo-img', 150)}
    <h1>${title || l.title}</h1>
    ${done ? html`<div class="flash ok">Recebemos suas respostas${l.answered_at ? ` em ${brDateTime(l.answered_at)}` : ''}. Obrigado! Elas vão só para o(a) profissional que vai te atender.</div>
      ${alerts.length ? html`<div class="flash err"><b>Obrigado por contar.</b> Se você está passando por um momento muito difícil, não precisa esperar a sessão: ligue <a href="tel:188">188</a> (CVV, 24 horas, gratuito) ou <a href="tel:192">192</a> (SAMU). O(a) profissional foi avisado(a).</div>` : ''}`
    : l.expired ? html`<div class="flash err">Este link expirou. Peça um novo ao consultório.</div>`
      : html`<p class="muted">Leva cerca de 5 minutos. Responda só o que se sentir à vontade — nenhuma pergunta é obrigatória, e o que preferir vocês conversam na sessão. Este formulário não substitui a conversa com o(a) profissional.</p>
      ${saved ? html`<div class="flash ok">Rascunho salvo. Você pode continuar depois pelo mesmo link.</div>` : ''}
      <form method="post" action="${action}" class="card stack pre-form">
        ${I.renderForm(l)}
        <p class="muted small">🔒 Suas respostas são confidenciais e ficam protegidas (criptografia). Só o(a) profissional responsável pelo seu atendimento tem acesso.</p>
        <div class="actions"><button class="btn" name="acao" value="enviar">Enviar respostas</button><button class="btn ghost" name="acao" value="rascunho" formnovalidate>Salvar e continuar depois</button></div>
      </form>`}
    <p class="muted small">Em crise ou emergência, ligue 188 (CVV) ou 192 (SAMU).${b.phone ? ` Dúvidas: WhatsApp ${b.phone}.` : ''}</p>
  </main>`;
}
export async function publicView(req, res) {
  const l = await I.byToken(req.params.token);
  if (!l || l.status === 'cancelado') return res.status(404).send(String(bare('Link inválido', html`<main class="legal"><h1>Link inválido</h1><p>Este link não existe ou foi cancelado. Peça um novo ao consultório.</p></main>`)));
  if (!l.opened_at) await q('UPDATE intake_links SET opened_at = NOW() WHERE id = ?', [l.id]);
  res.set('Cache-Control', 'no-store');
  send(res, bare(l.title, formPage(l, { action: `/pre/${encodeURIComponent(req.params.token)}`, done: l.status === 'respondido', saved: !!req.query.salvo, alerts: req.query.alerta ? ['1'] : [] })));
}
export async function publicSave(req, res) {
  const l = await I.byToken(req.params.token);
  const back = `/pre/${encodeURIComponent(req.params.token)}`;
  if (!l || l.status === 'respondido' || l.status === 'cancelado' || l.expired) return res.redirect(back);
  const final = req.body.acao !== 'rascunho';
  const r = await I.save(l, req.body, final, { ip: ipOf(req), ua: req.get('user-agent') });
  res.redirect(`${back}${final ? (r.alerts.length ? '?alerta=1' : '') : '?salvo=1'}`);
}

// ---------- na ficha do paciente ----------
export const internal = router();
async function patientOf(req, id) {
  const p = await one('SELECT * FROM patients WHERE id = ?', [id]);
  if (!p) return null;
  if (!canSeePatient(req.user, p)) throw forbidden();
  return p;
}
// respostas: só o profissional responsável pelo paciente (ou quem enviou, se for profissional) — como o prontuário
export const canRead = (user, p, l) => user.id === p.owner_id || (l.created_by === user.id && can(user, 'prontuario'));

internal.post('/enviar/:pid', async (req, res, next) => {
  const p = await patientOf(req, int(req.params.pid)); if (!p) return next();
  const out = await I.sendLink(p, int(req.body.template) || null, req.user.id);
  if (!out) return res.flash('Nenhum formulário ativo. Crie um em Configurações → Formulários.', 'err').redirect(`/pacientes/${p.id}?aba=termos`);
  await audit(req, 'pre-anamnese-enviar', `patient:${p.id} wa:${out.wa?.ok ? 1 : 0} email:${out.email?.ok ? 1 : 0}`);
  const ok = out.wa?.ok || out.email?.ok;
  res.flash(ok ? `Formulário enviado${out.wa?.ok ? ' pelo WhatsApp' : ''}${out.wa?.ok && out.email?.ok ? ' e' : ''}${out.email?.ok ? ' por e-mail' : ''}.` : `Link criado, mas não foi possível enviar (${out.wa?.error || out.email?.error}). Copie o link: ${out.url}`, ok ? 'ok' : 'warn').redirect(`/pacientes/${p.id}?aba=termos`);
});
internal.get('/:id', async (req, res, next) => {
  const row = await one('SELECT patient_id FROM intake_links WHERE id = ?', [int(req.params.id)]); if (!row) return next();
  const p = await patientOf(req, row.patient_id); const l = await I.byId(int(req.params.id), p.id);
  if (!canRead(req.user, p, l)) return send(res, page(req, { title: 'Pré-anamnese', active: 'pacientes', body: html`<section class="card"><h1>Pré-anamnese</h1><p>As respostas são vistas só pelo(a) profissional responsável pelo paciente, como o prontuário.</p><p><a href="/pacientes/${p.id}?aba=termos">Voltar à ficha</a></p></section>` }));
  await audit(req, 'pre-anamnese-ver', `link:${l.id}`);
  send(res, page(req, { title: `Pré-anamnese · ${p.social_name || p.name}`, active: 'pacientes', body: html`
    <header class="ph"><div><p class="eyebrow"><a href="/pacientes/${p.id}?aba=termos">${p.social_name || p.name}</a></p><h1>${l.title}</h1>
      <p class="muted">${l.status === 'respondido' ? `Respondida em ${brDateTime(l.answered_at)}` : l.status === 'rascunho' ? 'Em preenchimento (rascunho do paciente)' : 'Ainda não respondida'} · respondida pelo paciente ou responsável, não substitui a entrevista.</p></div>
      ${l.status === 'respondido' ? html`<div class="ph-actions"><form method="post" action="/pre-anamnese/${l.id}/prontuario"><button class="btn">Copiar para o prontuário como anamnese</button></form></div>` : ''}</header>
    ${l.alert ? html`<div class="flash err">Uma resposta marcada como alerta foi dada. Veja abaixo.</div>` : ''}
    <section class="card">${I.answersHtml(l)}</section>` }));
});
internal.post('/:id/prontuario', async (req, res, next) => {
  const row = await one('SELECT patient_id FROM intake_links WHERE id = ?', [int(req.params.id)]); if (!row) return next();
  const p = await patientOf(req, row.patient_id); const l = await I.byId(int(req.params.id), p.id);
  if (!canRead(req.user, p, l) || l.status !== 'respondido') return res.redirect(`/pacientes/${p.id}?aba=termos`);
  const text = `Pré-anamnese respondida pelo paciente em ${brDateTime(l.answered_at)} (${l.title}).\n\n${I.answersText(l)}`;
  const id = await Rec.create(p.id, req.user.id, { kind: 'anamnese', content: text, format: 'texto', demand: '', diagnosis: null }, { date: todayLocal() });
  await audit(req, 'pre-anamnese-prontuario', `link:${l.id} record:${id}`);
  res.flash('Copiada para o prontuário como anamnese. Você pode editar e completar por lá.').redirect(`/pacientes/${p.id}?aba=prontuario`);
});
internal.post('/:id/cancelar', async (req, res, next) => {
  const row = await one('SELECT patient_id FROM intake_links WHERE id = ?', [int(req.params.id)]); if (!row) return next();
  const p = await patientOf(req, row.patient_id);
  await I.cancel(int(req.params.id), p.id); await audit(req, 'pre-anamnese-cancelar', `link:${req.params.id}`);
  res.flash('Link cancelado.').redirect(`/pacientes/${p.id}?aba=termos`);
});

// cartão na aba "Termos" da ficha
export async function patientCard(req, p) {
  const [links, tpls] = await Promise.all([I.forPatient(p.id), I.templates()]);
  const act = tpls.filter((t) => t.active);
  const ST = { pendente: ['agendada', 'Aguardando'], rascunho: ['agendada', 'Em preenchimento'], respondido: ['realizada', 'Respondida'], cancelado: ['cancelada', 'Cancelado'] };
  return html`<section class="card"><h2>Pré-anamnese</h2>
    <p class="muted small sub-h">Formulário de primeira consulta que o paciente (ou o responsável) responde antes da 1ª sessão. As respostas vão só para o(a) profissional responsável.</p>
    ${act.length ? html`<form method="post" action="/pre-anamnese/enviar/${p.id}" class="actions"><label class="fld"><span>Formulário</span><select name="template">${act.map((t) => html`<option value="${t.id}" ${t.is_default ? raw('selected') : ''}>${t.name}</option>`)}</select></label><button class="btn">Enviar por WhatsApp e e-mail</button>${can(req.user, 'usuarios') ? html`<a class="link small" href="/configuracoes/formularios">Editar formulários</a>` : ''}</form>`
      : html`<p class="muted">Nenhum formulário ativo. ${can(req.user, 'usuarios') ? html`<a href="/configuracoes/formularios">Criar em Configurações → Formulários</a>` : ''}</p>`}
    ${links.length ? html`<ul class="list">${links.map((l) => html`<li><div class="maint-bk"><span><b>${l.title}</b> <span class="badge b-${ST[l.status][0]}">${ST[l.status][1]}</span>${l.alert ? html` <span class="badge b-falta">alerta</span>` : ''}<br>
      <small class="muted">Enviado ${brDateTime(l.created_at)}${l.who ? ` por ${l.who}` : ' pelo Zelo'}${l.opened_at ? ` · aberto ${brDateTime(l.opened_at)}` : ''}${l.answered_at ? ` · respondido ${brDateTime(l.answered_at)}` : ''}</small></span>
      ${['respondido', 'rascunho'].includes(l.status) ? html`<a class="chip" href="/pre-anamnese/${l.id}">Ver respostas</a>` : ''}
      ${['pendente', 'rascunho'].includes(l.status) ? html`<form method="post" action="/pre-anamnese/${l.id}/cancelar" data-confirm="Cancelar este link?"><button class="chip">Cancelar link</button></form>` : ''}</div></li>`)}</ul>` : ''}
  </section>`;
}

// ---------- Configurações → Formulários ----------
export const settings = router();
const qRow = (f = {}) => html`<li class="qrow" data-qrow data-type="${f.type || 'texto'}">
  <div class="qrow-h"><select name="type" aria-label="Tipo">${Object.entries(I.TYPES).map(([k, v]) => html`<option value="${k}" ${f.type === k ? raw('selected') : ''}>${v}</option>`)}</select>
    <span class="qrow-acts"><button type="button" class="chip" data-q="up" aria-label="Subir">↑</button><button type="button" class="chip" data-q="down" aria-label="Descer">↓</button><button type="button" class="chip" data-q="del" aria-label="Remover">✕</button></span></div>
  <input name="label" value="${f.label || ''}" maxlength="300" placeholder="Pergunta (ou título da seção)" aria-label="Pergunta">
  <input class="q-opts" name="opts" value="${f.type === 'escala' ? [f.left, f.right].filter(Boolean).join(' | ') : (f.options || []).join(' | ')}" maxlength="1200" placeholder="Opções separadas por | (uma opção, várias opções) · extremos da escala: Nada | Muito" aria-label="Opções">
  <input class="q-help" name="help" value="${f.help || ''}" maxlength="300" placeholder="Texto de ajuda (opcional)" aria-label="Ajuda">
  <input class="q-alert" name="alert" value="${f.alert || ''}" maxlength="120" placeholder="Resposta que gera alerta ao profissional (opcional, ex.: Sim)" aria-label="Alerta">
</li>`;
settings.get('/', async (req, res) => {
  const list = await I.templates();
  send(res, page(req, { title: 'Formulários', active: 'config', body: html`
    <header class="ph"><div><p class="eyebrow">Configurações</p><h1>Formulários de primeira consulta</h1>
      <p class="muted">A pré-anamnese que o paciente responde antes da 1ª sessão. O Zelo envia o formulário padrão depois do primeiro agendamento (se ligado no atendente virtual), e você pode enviar qualquer um pela ficha do paciente.</p></div>
      <div class="ph-actions"><a class="btn" href="/configuracoes/formularios/novo">Novo formulário</a></div></header>
    <section class="card flush"><ul class="list">${list.map((t) => html`<li><div class="maint-bk"><span><a href="/configuracoes/formularios/${t.id}"><b>${t.name}</b></a> ${t.is_default ? html`<span class="badge b-realizada">padrão</span>` : ''} ${t.active ? '' : html`<span class="badge b-cancelada">desligado</span>`}<br><small class="muted">${I.AUDIENCES[t.audience] || ''} · ${t.schema.filter((f) => f.type !== 'secao').length} perguntas</small></span>
      <a class="chip" href="/configuracoes/formularios/${t.id}">Editar</a></div></li>`)}</ul></section>
    <p class="muted small">Boas práticas: perguntas abertas e opcionais, sem pedir detalhes que o paciente prefira contar pessoalmente. Evite perguntas sobre risco; se incluir alguma, marque a resposta de alerta para o profissional ser avisado na hora.</p>` }));
});
const editor = (req, t) => page(req, { title: t?.id ? t.name : 'Novo formulário', active: 'config', body: html`
  <header class="ph"><div><p class="eyebrow"><a href="/configuracoes/formularios">Formulários</a></p><h1>${t?.id ? t.name : 'Novo formulário'}</h1></div></header>
  <form method="post" action="/configuracoes/formularios/${t?.id || 'novo'}" class="stack">
    <section class="card form-grid">
      <label class="fld"><span>Nome</span><input name="name" value="${t?.name || ''}" required maxlength="120"></label>
      <label class="fld"><span>Para quem</span><select name="audience">${Object.entries(I.AUDIENCES).map(([k, v]) => html`<option value="${k}" ${t?.audience === k ? raw('selected') : ''}>${v}</option>`)}</select></label>
      <label class="fld check"><input type="checkbox" name="active" value="1" ${!t || t.active ? raw('checked') : ''}><span>Ativo</span></label>
      <label class="fld check"><input type="checkbox" name="is_default" value="1" ${t?.is_default ? raw('checked') : ''}><span>Padrão (o Zelo envia este depois do 1º agendamento)</span></label>
    </section>
    <section class="card"><h2>Perguntas</h2><ol class="qrows" data-qrows>${(t?.schema?.length ? t.schema : [{ type: 'texto' }]).map(qRow)}</ol>
      <template data-qtpl>${qRow({ type: 'texto' })}</template>
      <p><button type="button" class="btn ghost" data-q="add">+ Adicionar pergunta</button></p></section>
    <div class="actions"><button class="btn">Salvar formulário</button>${t?.id ? html`<a class="btn ghost" href="/configuracoes/formularios/${t.id}/previa" target="_blank" rel="noopener">Ver como o paciente vê</a>` : ''}</div>
  </form>
  ${t?.id ? html`<form method="post" action="/configuracoes/formularios/${t.id}/apagar" data-confirm="Apagar este formulário? Os links já enviados continuam valendo."><button class="btn ghost danger">Apagar formulário</button></form>` : ''}
  <script src="/static/intake-editor.js" defer></script>` });
settings.get('/novo', (req, res) => send(res, editor(req, null)));
settings.get('/:id', async (req, res, next) => { const t = await I.template(int(req.params.id)); if (!t) return next(); send(res, editor(req, t)); });
settings.get('/:id/previa', async (req, res, next) => {
  const t = await I.template(int(req.params.id)); if (!t) return next();
  send(res, bare(t.name, formPage({ title: t.name, schema: t.schema, answers: {}, expired: false }, { action: '#', title: t.name })));
});
function schemaFromBody(b) {
  const types = arr(b.type); const labels = arr(b.label); const opts = arr(b.opts); const helps = arr(b.help); const alerts = arr(b.alert);
  return types.map((type, i) => {
    const o = String(opts[i] || ''); const parts = o.split(/\s*\|\s*/).filter(Boolean);
    return { type, label: labels[i], options: parts, left: parts[0], right: parts[1], help: helps[i], alert: alerts[i] };
  });
}
settings.post('/:id', async (req, res) => {
  const id = req.params.id === 'novo' ? 0 : int(req.params.id);
  try {
    const nid = await I.saveTemplate(id, { name: str(req.body.name, 120), audience: req.body.audience, active: !!req.body.active, is_default: !!req.body.is_default, schema: schemaFromBody(req.body) });
    await audit(req, 'formulario-salvar', String(nid)); res.flash('Formulário salvo.').redirect(`/configuracoes/formularios/${nid}`);
  } catch (e) { res.flash(e.message, 'err').redirect(id ? `/configuracoes/formularios/${id}` : '/configuracoes/formularios/novo'); }
});
settings.post('/:id/apagar', async (req, res) => { await I.removeTemplate(int(req.params.id)); await audit(req, 'formulario-apagar', req.params.id); res.flash('Formulário apagado.').redirect('/configuracoes/formularios'); });
