// Programa de afiliados: páginas do Painel (Painel → Afiliados) e páginas públicas em app.mentez.com.br
// (/seja-afiliado: inscrição; /afiliado: área do afiliado com acesso por código enviado ao e-mail/WhatsApp).
import crypto from 'node:crypto';
import { html, raw, money, brDate, brDateTime } from '../lib/html.js';
import { send, str } from '../lib/router.js';
import { parseCookies } from '../lib/auth.js';
import * as T from '../lib/tenancy.js';
import * as A from '../lib/affiliates.js';
import * as Billing from '../lib/billing.js';
import * as PlatComm from '../lib/platcomm.js';
import * as PlatPush from '../lib/platpush.js';
import * as RL from '../lib/ratelimit.js';

const enc = encodeURIComponent;
const pctTxt = (v) => `${String(Number(v)).replace('.', ',')}%`;
const chip = (map, k) => { const [c, l] = map[k] || ['agendada', k]; return html`<span class="badge b-${c}">${l}</span>`; };
const KIND = { venda: 'Venda (1ª mensalidade)', residual: 'Residual', ajuste: 'Ajuste' };
const CL_STATE = { ativa: ['realizada', 'Assinante'], teste: ['confirmada', 'Em teste grátis'], pendente: ['agendada', 'Aguardando o 1º pagamento'], atrasada: ['falta', 'Mensalidade em aberto'], cancelada: ['cancelada', 'Cancelou'], cortesia: ['cancelada', 'Cortesia'] };
const rulesTxt = (R, c) => `${pctTxt(R.pctFirst)} da 1ª mensalidade paga e ${pctTxt(R.pctRec)} das mensalidades dos ${R.months} meses seguintes. Comissões ficam ${c.holdDays} dias em carência (estornos) e são pagas por Pix a partir de ${money(c.minPayout)}.`;
const pixOpts = (sel) => Object.entries(A.PIX_TYPES).map(([k, l]) => html`<option value="${k}" ${sel === k ? raw('selected') : ''}>${l}</option>`);

// ---------- números (cartões) ----------
const tiles = (s) => html`<div class="af-tiles">
  <div class="af-tile"><small>Cliques no link</small><b>${s.clicks}</b><span>${s.clicks30} nos últimos 30 dias</span></div>
  <div class="af-tile"><small>Clínicas cadastradas</small><b>${s.signups}</b><span>${s.trials} em teste grátis</span></div>
  <div class="af-tile"><small>Assinantes</small><b>${s.paying}</b><span>pagando a mensalidade</span></div>
  <div class="af-tile hi"><small>Liberado para receber</small><b>${money(s.available)}</b><span>${money(s.pending)} em carência</span></div>
  <div class="af-tile"><small>Já recebido</small><b>${money(s.paid)}</b><span>Pix e split</span></div></div>`;
const commTable = (rows, { admin = false } = {}) => (rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Clínica</th><th>Tipo</th><th class="num">Base</th><th class="num">%</th><th class="num">Comissão</th><th>Situação</th></tr></thead><tbody>
  ${rows.map((c) => html`<tr><td>${brDate(c.ref_date)}</td><td>${admin ? html`<a href="/clinicas/${c.tenant_id}">${c.tenant_name || '—'}</a>` : c.tenant_name || '—'}</td><td>${KIND[c.kind] || c.kind}${c.note ? html`<br><small class="muted">${c.note}</small>` : ''}</td>
    <td class="num">${money(c.base_value)}</td><td class="num">${pctTxt(c.pct)}</td><td class="num"><b>${money(c.value)}</b></td><td>${chip(A.CSTATUS, c.status)}${c.status === 'pendente' && c.release_at ? html`<br><small class="muted">libera em ${brDate(c.release_at)}</small>` : ''}</td></tr>`)}</tbody></table></div>`
  : html`<p class="pad muted">Nenhuma comissão ainda.</p>`);
const payTable = (rows) => (rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th class="num">Valor</th><th>Observação</th></tr></thead><tbody>
  ${rows.map((p) => html`<tr><td>${brDateTime(p.created_at)}</td><td class="num"><b>${money(p.total)}</b></td><td>${p.note || ''}</td></tr>`)}</tbody></table></div>` : html`<p class="pad muted">Nenhum pagamento ainda.</p>`);

export function mountAdmin(handle, { layout, need, log }) {
  handle.get('/afiliados', need, async (req, res) => {
    const c = await A.config(true); const rows = await A.list(); const close = await A.closing();
    const pend = rows.filter((r) => r.status === 'pendente');
    send(res, layout(req, 'Afiliados', html`<header class="ph"><div><p class="eyebrow">Painel</p><h1>Afiliados</h1>
        <p class="muted">Pessoas aprovadas pela Mentez divulgam um link próprio e ganham comissão em dinheiro pelas clínicas que assinam: ${rulesTxt(c, c)}</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/afiliados/fechamento">Fechamento${close.length ? ` (${close.length})` : ''}</a><a class="btn" href="/afiliados/novo">Novo afiliado</a></div></header>
      ${!c.enabled ? html`<p class="flash warn">O programa está desligado: links não registram clínicas novas e não há comissões novas.</p>` : ''}
      ${pend.length ? html`<p class="flash info">${pend.length} inscrição(ões) aguardando aprovação.</p>` : ''}
      <section class="card flush"><h2 class="pad">Afiliados</h2>
        ${rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Afiliado</th><th>Código</th><th>Situação</th><th class="num">Clínicas</th><th class="num">Assinantes</th><th class="num">Em carência</th><th class="num">Liberado</th><th class="num">Pago</th></tr></thead><tbody>
          ${rows.map((a) => html`<tr><td><a href="/afiliados/${a.id}"><b>${a.name}</b></a><br><small class="muted">${a.email}</small></td><td><code>${a.code}</code>${a.split_on ? html` <span class="badge b-confirmada">split</span>` : ''}</td><td>${chip(A.STATUS, a.status)}</td>
            <td class="num">${a.n_clinics}</td><td class="num">${a.n_paying}</td><td class="num">${money(a.pending)}</td><td class="num"><b>${money(a.available)}</b></td><td class="num">${money(a.paid)}</td></tr>`)}</tbody></table></div>`
        : html`<p class="pad muted">Nenhum afiliado ainda. As inscrições chegam por <a class="link" href="/seja-afiliado" target="_blank">app.${T.baseDomain()}/seja-afiliado</a>, ou cadastre em “Novo afiliado”.</p>`}
      </section>
      <form method="post" action="/afiliados/regras" class="card form-grid"><h2 class="span2">Regras gerais</h2>
        <p class="span2 muted small">Valem para todos os afiliados, a não ser que o afiliado tenha regras próprias. Mudanças valem para as próximas mensalidades pagas.</p>
        <label class="fld check span2"><input type="checkbox" name="enabled" value="1" ${c.enabled ? raw('checked') : ''}><span><b>Programa de afiliados ligado</b></span></label>
        <label class="fld"><span>Comissão de venda (1ª mensalidade paga), %</span><input name="pctFirst" inputmode="decimal" value="${String(c.pctFirst).replace('.', ',')}"></label>
        <label class="fld"><span>Comissão residual, %</span><input name="pctRec" inputmode="decimal" value="${String(c.pctRec).replace('.', ',')}"></label>
        <label class="fld"><span>Residual por quantos meses depois da venda</span><input type="number" name="months" min="0" max="120" value="${c.months}"></label>
        <label class="fld"><span>Carência antes de liberar (dias)</span><input type="number" name="holdDays" min="0" max="120" value="${c.holdDays}"><small class="muted">Prazo para estornos e contestações.</small></label>
        <label class="fld"><span>Pagamento mínimo por Pix (R$)</span><input name="minPayout" inputmode="decimal" value="${String(c.minPayout).replace('.', ',')}"></label>
        <label class="fld"><span>Validade do link no navegador (dias)</span><input type="number" name="cookieDays" min="1" max="365" value="${c.cookieDays}"></label>
        <label class="fld check span2"><input type="checkbox" name="split" value="1" ${c.split ? raw('checked') : ''}><span><b>Permitir split automático do Asaas</b> <small class="muted">— para afiliados com conta Asaas (walletId) e split ligado no cadastro deles, a comissão sai direto de cada cobrança, sem Pix manual. No Mercado Pago não existe split em assinaturas: essas comissões vão para o Pix.</small></span></label>
        <div class="span2 actions"><button class="btn">Salvar regras</button></div></form>`));
  });
  handle.post('/afiliados/regras', need, async (req, res) => {
    const c = await A.saveConfig(req.body);
    await log(req, 'afiliados-regras', null, JSON.stringify(c));
    res.flash('Regras dos afiliados salvas.').redirect('/afiliados');
  });

  const form = (a = {}, { admin = true, action }) => html`<form method="post" action="${action}" class="card form-grid">
    <h2 class="span2">Dados do afiliado</h2>
    <label class="fld"><span>Nome completo</span><input name="name" value="${a.name || ''}" required maxlength="120"></label>
    <label class="fld"><span>E-mail</span><input type="email" name="email" value="${a.email || ''}" required maxlength="190"></label>
    <label class="fld"><span>WhatsApp</span><input name="phone" value="${a.phone || ''}" inputmode="tel" maxlength="40"></label>
    <label class="fld"><span>CPF ou CNPJ</span><input name="doc" value="${a.doc || ''}" inputmode="numeric" maxlength="18"></label>
    <label class="fld"><span>Tipo da chave Pix</span><select name="pix_type"><option value="">—</option>${pixOpts(a.pix_type)}</select></label>
    <label class="fld"><span>Chave Pix</span><input name="pix_key" value="${a.pix_key || ''}" maxlength="140"></label>
    <label class="fld span2"><span>Onde divulga</span><input name="channel" value="${a.channel || ''}" maxlength="500" placeholder="Instagram, curso, grupo de supervisão…"></label>
    ${admin && a.id ? html`<h3 class="span2">Split do Asaas</h3>
      <label class="fld"><span>Carteira Asaas do afiliado (walletId)</span><input name="asaas_wallet" value="${a.asaas_wallet || ''}" maxlength="60" placeholder="00000000-0000-0000-0000-000000000000"><small class="muted">Fica na conta Asaas do afiliado: Integrações → Chave da API → walletId.</small></label>
      <label class="fld check"><input type="checkbox" name="split_on" value="1" ${a.split_on ? raw('checked') : ''}><span><b>Receber pelo split do Asaas</b><small class="muted"> (precisa do split permitido nas regras gerais)</small></span></label>
      <h3 class="span2">Regras próprias <small class="muted">(em branco = regras gerais)</small></h3>
      <label class="fld"><span>Venda, %</span><input name="pct_first" inputmode="decimal" value="${a.pct_first != null ? String(Number(a.pct_first)).replace('.', ',') : ''}"></label>
      <label class="fld"><span>Residual, %</span><input name="pct_rec" inputmode="decimal" value="${a.pct_rec != null ? String(Number(a.pct_rec)).replace('.', ',') : ''}"></label>
      <label class="fld"><span>Residual por (meses)</span><input type="number" name="months" min="0" max="120" value="${a.months ?? ''}"></label>
      <label class="fld span2"><span>Anotações internas</span><textarea name="notes" rows="2" maxlength="1000">${a.notes || ''}</textarea></label>` : ''}
    <div class="span2 actions"><button class="btn">${a.id ? 'Salvar' : 'Cadastrar e aprovar'}</button></div></form>`;

  handle.get('/afiliados/novo', need, (req, res) => send(res, layout(req, 'Novo afiliado', html`<header class="ph"><div><p class="eyebrow">Afiliados</p><h1>Novo afiliado</h1><p class="muted">Cadastrado aqui, o afiliado já entra aprovado e recebe o link de acesso por e-mail e WhatsApp.</p></div><div class="ph-actions"><a class="btn ghost" href="/afiliados">Voltar</a></div></header>
    ${form({}, { action: '/afiliados/novo' })}`)));
  handle.post('/afiliados/novo', need, async (req, res) => {
    const r = await A.create(req.body, { status: 'aprovado' });
    if (r.error) return res.flash(r.error, 'err').redirect('/afiliados/novo');
    await log(req, 'afiliado-criar', null, r.code);
    welcome(await A.get(r.id)).catch(() => {});
    res.flash('Afiliado cadastrado e aprovado. Enviamos o acesso por e-mail e WhatsApp.').redirect(`/afiliados/${r.id}`);
  });

  handle.get('/afiliados/fechamento', need, async (req, res) => {
    const c = await A.config(); const all = req.query.todos === '1'; const rows = await A.closing({ all });
    const total = rows.reduce((s, r) => s + r.total, 0);
    send(res, layout(req, 'Fechamento dos afiliados', html`<header class="ph"><div><p class="eyebrow">Afiliados</p><h1>Fechamento</h1>
        <p class="muted">Comissões liberadas (fora da carência) a pagar por Pix${all ? '' : `, a partir de ${money(c.minPayout)}`}. Faça o Pix pelo banco e clique em “Registrar pagamento”: as comissões viram pagas e o afiliado é avisado.</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/afiliados">Voltar</a><a class="btn ghost" href="/afiliados/fechamento.csv${all ? '?todos=1' : ''}">Exportar CSV</a></div></header>
      <p class="small">${all ? html`<a class="link" href="/afiliados/fechamento">Mostrar só quem atingiu o mínimo</a>` : html`<a class="link" href="/afiliados/fechamento?todos=1">Mostrar também saldos abaixo do mínimo</a>`}</p>
      <section class="card flush"><h2 class="pad">A pagar · ${money(total)}</h2>
      ${rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Afiliado</th><th>CPF/CNPJ</th><th>Chave Pix</th><th class="num">Comissões</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${rows.map((r) => html`<tr><td><a href="/afiliados/${r.id}"><b>${r.name}</b></a>${r.status !== 'aprovado' ? html` ${chip(A.STATUS, r.status)}` : ''}</td><td>${r.doc || '—'}</td><td>${r.pix_key ? html`${A.PIX_TYPES[r.pix_type] || ''} <code>${r.pix_key}</code> <button type="button" class="btn ghost sm" data-copy-text="${r.pix_key}">Copiar</button>` : html`<span class="muted">sem chave Pix</span>`}</td>
          <td class="num">${r.n}</td><td class="num"><b>${money(r.total)}</b></td>
          <td><form method="post" action="/afiliados/${r.id}/pagar" class="inline" data-confirm="Confirmar o Pix de ${money(r.total)} para ${r.name}?"><input type="hidden" name="volta" value="fechamento"><input name="note" placeholder="Identificação do Pix (opcional)" maxlength="300"><button class="btn sm">Registrar pagamento</button></form></td></tr>`)}</tbody></table></div>`
        : html`<p class="pad muted">Nada a pagar agora.</p>`}</section>`));
  });
  handle.get('/afiliados/fechamento.csv', need, async (req, res) => {
    const rows = await A.closing({ all: req.query.todos === '1' });
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['afiliado;email;cpf_cnpj;tipo_pix;chave_pix;comissoes;total', ...rows.map((r) => [r.name, r.email, r.doc, A.PIX_TYPES[r.pix_type] || '', r.pix_key, r.n, r.total.toFixed(2).replace('.', ',')].map(q).join(';'))].join('\r\n');
    await log(req, 'afiliados-fechamento-csv', null, `${rows.length} afiliado(s)`);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="afiliados-fechamento-${new Date().toISOString().slice(0, 10)}.csv"` }).send(`﻿${csv}`);
  });

  handle.get('/afiliados/:id(\\d+)', need, async (req, res) => {
    const a = await A.get(Number(req.params.id)); if (!a) return res.redirect('/afiliados');
    const c = await A.config(); const R = A.rulesOf(c, a);
    const [s, cl, cm, py] = await Promise.all([A.stats(a.id), A.clinicsOf(a.id), A.commissionsOf(a.id), A.payoutsOf(a.id)]);
    send(res, layout(req, a.name, html`<header class="ph"><div><p class="eyebrow">Afiliado · ${chip(A.STATUS, a.status)}</p><h1>${a.name}</h1>
        <p class="muted">${a.email}${a.phone ? ` · ${a.phone}` : ''} · inscrito em ${brDate(a.created_at)}${a.approved_at ? ` · aprovado em ${brDate(a.approved_at)}` : ''}</p>
        <p class="small">Regras: ${rulesTxt(R, c)}${a.pct_first != null || a.pct_rec != null || a.months != null ? ' (regras próprias)' : ''}</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/afiliados">Voltar</a></div></header>
      <section class="card"><div class="af-status">
        ${a.status !== 'aprovado' ? html`<form method="post" action="/afiliados/${a.id}/situacao"><input type="hidden" name="s" value="aprovado"><button class="btn">${a.status === 'pendente' ? 'Aprovar' : 'Reativar'}</button></form>` : ''}
        ${a.status === 'pendente' ? html`<form method="post" action="/afiliados/${a.id}/situacao" data-confirm="Recusar a inscrição de ${a.name}?"><input type="hidden" name="s" value="recusado"><button class="btn ghost">Recusar</button></form>` : ''}
        ${a.status === 'aprovado' ? html`<form method="post" action="/afiliados/${a.id}/situacao" data-confirm="Suspender ${a.name}? O link para de registrar clínicas e não há comissões novas."><input type="hidden" name="s" value="suspenso"><button class="btn ghost">Suspender</button></form>
          <form method="post" action="/afiliados/${a.id}/acesso"><button class="btn ghost">Reenviar acesso</button></form>` : ''}
        <span class="muted small">Link: <code>${A.shortUrl(a.code)}</code> <button type="button" class="btn ghost sm" data-copy-text="${A.shortUrl(a.code)}">Copiar</button></span></div>
        ${a.channel ? html`<p class="small"><b>Onde divulga:</b> ${a.channel}</p>` : ''}</section>
      ${tiles(s)}
      ${s.available > 0 ? html`<form method="post" action="/afiliados/${a.id}/pagar" class="card form-grid" data-confirm="Confirmar o Pix de ${money(s.available)} para ${a.name}?"><h2 class="span2">Pagar ${money(s.available)} por Pix</h2>
        <p class="span2 small">${a.pix_key ? html`Chave ${A.PIX_TYPES[a.pix_type] || ''}: <code>${a.pix_key}</code> <button type="button" class="btn ghost sm" data-copy-text="${a.pix_key}">Copiar</button>` : html`<span class="muted">O afiliado ainda não informou a chave Pix.</span>`}${s.available < c.minPayout ? html` <span class="muted">(abaixo do mínimo de ${money(c.minPayout)})</span>` : ''}</p>
        <label class="fld span2"><span>Identificação do Pix (opcional)</span><input name="note" maxlength="300"></label>
        <div class="span2 actions"><button class="btn">Registrar pagamento</button></div></form>` : ''}
      <section class="card flush"><h2 class="pad">Clínicas que vieram pelo link</h2>
        ${cl.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Clínica</th><th>Desde</th><th>Situação</th></tr></thead><tbody>${cl.map((t) => { const st = t.status !== 'ativa' ? ['cancelada', 'Inativa'] : CL_STATE[t.billing_status] || ['agendada', t.billing_status]; return html`<tr><td><a href="/clinicas/${t.id}">${t.name}</a></td><td>${brDate(t.affiliate_at || t.created_at)}</td><td><span class="badge b-${st[0]}">${st[1]}</span></td></tr>`; })}</tbody></table></div>` : html`<p class="pad muted">Nenhuma clínica ainda.</p>`}</section>
      <section class="card flush"><h2 class="pad">Comissões</h2>${commTable(cm, { admin: true })}</section>
      <section class="card flush"><h2 class="pad">Pagamentos por Pix</h2>${payTable(py)}</section>
      ${form(a, { action: `/afiliados/${a.id}` })}`));
  });
  handle.post('/afiliados/:id(\\d+)', need, async (req, res) => {
    const id = Number(req.params.id);
    const r = await A.update(id, req.body);
    if (r.error) return res.flash(r.error, 'err').redirect(`/afiliados/${id}`);
    await log(req, 'afiliado-editar', null, `afiliado ${id}`);
    // mudou split ou regras: ajusta o split das assinaturas Asaas das clínicas dele
    for (const t of await A.clinicsOf(id)) Billing.syncSplit(t.id).catch((e) => console.error('afiliado (split):', e.message));
    res.flash('Dados do afiliado salvos.').redirect(`/afiliados/${id}`);
  });
  handle.post('/afiliados/:id(\\d+)/situacao', need, async (req, res) => {
    const id = Number(req.params.id); const before = await A.get(id); if (!before) return res.redirect('/afiliados');
    const s = String(req.body.s || '');
    await A.setStatus(id, s);
    await log(req, `afiliado-${s}`, null, `${before.code}`);
    const a = await A.get(id);
    if (s === 'aprovado' && before.status !== 'aprovado') welcome(a).catch(() => {});
    if (s === 'recusado') { PlatComm.mailSend(a.email, 'Mentez — programa de afiliados', `Olá, ${a.name.split(' ')[0]}! Obrigado pelo interesse no programa de afiliados da Mentez. No momento não vamos seguir com a sua inscrição.`).catch(() => {}); }
    for (const t of await A.clinicsOf(id)) Billing.syncSplit(t.id).catch(() => {});
    res.flash(s === 'aprovado' ? 'Afiliado aprovado. Enviamos o link de acesso por e-mail e WhatsApp.' : s === 'suspenso' ? 'Afiliado suspenso.' : 'Inscrição recusada.').redirect(`/afiliados/${id}`);
  });
  handle.post('/afiliados/:id(\\d+)/acesso', need, async (req, res) => {
    const a = await A.get(Number(req.params.id)); if (a) await welcome(a).catch(() => {});
    res.flash('Acesso reenviado por e-mail e WhatsApp.').redirect(`/afiliados/${req.params.id}`);
  });
  handle.post('/afiliados/:id(\\d+)/pagar', need, async (req, res) => {
    const id = Number(req.params.id); const a = await A.get(id);
    const back = req.body.volta === 'fechamento' ? '/afiliados/fechamento' : `/afiliados/${id}`;
    const r = await A.pay(id, { note: str(req.body.note, 300) || null, by: req.admin.email });
    if (r.error) return res.flash(r.error, 'err').redirect(back);
    await log(req, 'afiliado-pagamento', null, `${a.code} · R$ ${r.total.toFixed(2)} · ${r.n} comissão(ões)`);
    Billing.notifyAffiliate(a, `A Mentez enviou um Pix de R$ ${r.total.toFixed(2).replace('.', ',')} referente a ${r.n} comissão(ões) do programa de afiliados.`).catch(() => {});
    res.flash(`Pagamento de ${money(r.total)} registrado. O afiliado foi avisado.`).redirect(back);
  });
}

// Boas-vindas com o link do afiliado e o endereço da área
async function welcome(a) {
  const c = await A.config(); const R = A.rulesOf(c, a);
  await Billing.notifyAffiliate(a, `Sua inscrição no programa de afiliados da Mentez foi aprovada! 🎉\n\nSeu link para divulgar: ${A.shortUrl(a.code)}\n\nVocê ganha ${rulesTxt(R, c)}\n\nPara entrar na área do afiliado, use este e-mail (${a.email}): enviamos um código de acesso na hora.`);
}

// ---------- páginas públicas ----------
const KEY = () => crypto.createHash('sha256').update(`mentez-afiliado|${process.env.MENTEZ_MASTER_KEY || ''}`).digest();
const signS = (o) => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${b}.${crypto.createHmac('sha256', KEY()).update(b).digest('base64url')}`; };
function unsignS(v) {
  if (!v || !v.includes('.')) return null;
  const [b, m] = v.split('.'); const good = crypto.createHmac('sha256', KEY()).update(b).digest('base64url');
  if (m.length !== good.length || !crypto.timingSafeEqual(Buffer.from(m), Buffer.from(good))) return null;
  try { const o = JSON.parse(Buffer.from(b, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
}
const COOKIE = 'mz_afs';
const setS = (res, v, age) => res.append('Set-Cookie', `${COOKIE}=${v}; Path=/afiliado; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
async function me(req) {
  const s = unsignS(parseCookies(req)[COOKIE]); if (!s) return null;
  const a = await A.get(s.id);
  return a && a.status === 'aprovado' && a.session_version === s.sv ? a : null;
}

export function mountPublic(handle, { layout }) {
  handle.get('/seja-afiliado', async (req, res) => {
    const c = await A.config();
    if (!c.enabled) return send(res, layout(req, 'Programa de afiliados', html`<section class="card center-card"><h1>Programa de afiliados</h1><p>As inscrições estão fechadas no momento.</p></section>`));
    send(res, layout(req, 'Seja afiliado da Mentez', html`<section class="af-pub">
      <div class="af-intro"><p class="eyebrow">Programa de afiliados</p><h1>Indique a Mentez e ganhe em dinheiro</h1>
        <p>Para quem fala com psicólogos: professores, supervisores, mentores, criadores de conteúdo, contadores. Você divulga o seu link e ganha a cada clínica que assina.</p>
        <ul class="af-points"><li><b>${pctTxt(c.pctFirst)}</b> da primeira mensalidade paga</li><li><b>${pctTxt(c.pctRec)}</b> das mensalidades dos <b>${c.months} meses</b> seguintes</li><li>Pagamento por <b>Pix</b> (ou split automático, se você tiver conta Asaas)</li><li>Área própria com cliques, clínicas e comissões</li></ul>
        <p class="muted small">Comissões ficam ${c.holdDays} dias em carência (estornos) e são pagas a partir de ${money(c.minPayout)}. Não vale indicar a própria clínica. É proibido anunciar no Google ou em outras plataformas usando a marca “Mentez”. As inscrições passam por aprovação.</p></div>
      <form method="post" action="/seja-afiliado" class="card form-grid af-form"><h2 class="span2">Quero ser afiliado</h2>
        <label class="fld span2"><span>Nome completo</span><input name="name" required maxlength="120" autocomplete="name"></label>
        <label class="fld"><span>E-mail</span><input type="email" name="email" required maxlength="190" autocomplete="email"></label>
        <label class="fld"><span>WhatsApp</span><input name="phone" required inputmode="tel" maxlength="40" autocomplete="tel"></label>
        <label class="fld"><span>CPF ou CNPJ</span><input name="doc" required inputmode="numeric" maxlength="18"></label>
        <label class="fld"><span>Tipo da chave Pix</span><select name="pix_type"><option value="">—</option>${pixOpts('')}</select></label>
        <label class="fld span2"><span>Chave Pix</span><input name="pix_key" maxlength="140"></label>
        <label class="fld span2"><span>Onde você vai divulgar?</span><textarea name="channel" rows="3" maxlength="500" required placeholder="Ex.: perfil no Instagram (@…), curso para psicólogos, grupo de supervisão…"></textarea></label>
        <label class="fld check span2"><input type="checkbox" name="terms" value="1" required><span>Li e aceito as regras do programa (acima) e os <a href="/termos-de-uso" target="_blank" class="link">Termos de Uso</a>.</span></label>
        ${RL.botFields()}
        <div class="span2 actions"><button class="btn">Enviar inscrição</button></div>
        <p class="span2 muted small">Já é afiliado? <a class="link" href="/afiliado">Entrar na área do afiliado</a>.</p></form></section>`));
  });
  handle.post('/seja-afiliado', RL.limit({ name: 'afiliado-inscricao', windowMs: 3600e3, max: 5 }), RL.botGuard, async (req, res) => {
    if (!req.body.terms) return res.flash('É preciso aceitar as regras do programa.', 'err').redirect('/seja-afiliado');
    if (!String(req.body.doc || '').replace(/\D/g, '')) return res.flash('Informe o CPF ou CNPJ.', 'err').redirect('/seja-afiliado');
    const r = await A.create(req.body, { status: 'pendente' });
    if (r.error) return res.flash(r.error, 'err').redirect(r.dup ? '/afiliado' : '/seja-afiliado');
    await T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', [str(req.body.email, 190), 'afiliado-inscricao', null, r.code]).catch(() => {});
    PlatPush.notify('cadastros', { title: 'Nova inscrição de afiliado', body: str(req.body.name, 120), url: `/afiliados/${r.id}` });
    send(res, layout(req, 'Inscrição recebida', html`<section class="card center-card"><h1>Inscrição recebida! 🙌</h1><p>Vamos analisar e responder por e-mail e WhatsApp. Quando aprovada, você recebe o seu link e o acesso à área do afiliado.</p><p><a class="btn ghost" href="https://${T.baseDomain()}">Voltar ao site</a></p></section>`));
  });

  // área do afiliado: entra com o e-mail + código enviado por e-mail/WhatsApp
  handle.get('/afiliado', async (req, res) => {
    const a = await me(req);
    if (!a) {
      const email = str(req.query.e, 190);
      return send(res, layout(req, 'Área do afiliado', html`<section class="card center-card af-login"><h1>Área do afiliado</h1>
        ${email ? html`<p>Enviamos um código de 6 números para <b>${email}</b>${req.query.w ? ' e para o seu WhatsApp' : ''}. Ele vale por 10 minutos.</p>
          <form method="post" action="/afiliado/entrar" class="form-grid"><input type="hidden" name="email" value="${email}"><label class="fld span2"><span>Código</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required autofocus></label><div class="span2 actions"><button class="btn">Entrar</button></div></form>
          <p class="small"><a class="link" href="/afiliado">Usar outro e-mail</a></p>`
        : html`<p>Informe o e-mail do seu cadastro de afiliado. Enviamos um código de acesso.</p>
          <form method="post" action="/afiliado/codigo" class="form-grid"><label class="fld span2"><span>E-mail</span><input type="email" name="email" required autocomplete="email" autofocus></label><div class="span2 actions"><button class="btn">Receber o código</button></div></form>
          <p class="small muted">Ainda não é afiliado? <a class="link" href="/seja-afiliado">Faça a sua inscrição</a>.</p>`}</section>`));
    }
    const c = await A.config(); const R = A.rulesOf(c, a);
    const [s, cl, cm, py] = await Promise.all([A.stats(a.id), A.clinicsOf(a.id), A.commissionsOf(a.id, 100), A.payoutsOf(a.id)]);
    const link = A.shortUrl(a.code);
    const msg = `Conheça a Mentez, o sistema para psicólogos com agenda, prontuário, financeiro e atendente no WhatsApp. Teste grátis: ${link}`;
    send(res, layout(req, 'Área do afiliado', html`<header class="ph"><div><p class="eyebrow">Programa de afiliados da Mentez</p><h1>Olá, ${a.name.split(' ')[0]}!</h1><p class="muted">${rulesTxt(R, c)}</p></div>
        <div class="ph-actions"><form method="post" action="/afiliado/sair"><button class="btn ghost">Sair</button></form></div></header>
      <section class="card"><h2>Seu link</h2>
        <div class="ref-link"><input id="af-link" value="${link}" readonly aria-label="Seu link de afiliado"><button type="button" class="btn" data-copy="#af-link">Copiar</button></div>
        <p class="muted small">Também funciona: ${A.shareUrl(a.code)} · código <b>${a.code}</b>. O link fica guardado ${c.cookieDays} dias no navegador de quem clicou.</p>
        <div class="ref-share"><a class="ref-btn" href="https://wa.me/?text=${enc(msg)}" target="_blank" rel="noopener"><span>WhatsApp</span></a><a class="ref-btn" href="https://www.linkedin.com/sharing/share-offsite/?url=${enc(link)}" target="_blank" rel="noopener"><span>LinkedIn</span></a><a class="ref-btn" href="https://www.facebook.com/sharer/sharer.php?u=${enc(link)}" target="_blank" rel="noopener"><span>Facebook</span></a><button type="button" class="ref-btn" data-copy-text="${msg}"><span>Copiar mensagem</span></button></div></section>
      ${tiles(s)}
      <section class="card flush"><h2 class="pad">Clínicas que vieram pelo seu link</h2>
        ${cl.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Clínica</th><th>Desde</th><th>Situação</th></tr></thead><tbody>${cl.map((t) => { const st = t.status !== 'ativa' ? ['cancelada', 'Inativa'] : CL_STATE[t.billing_status] || ['agendada', t.billing_status]; return html`<tr><td>${t.name}</td><td>${brDate(t.affiliate_at || t.created_at)}</td><td><span class="badge b-${st[0]}">${st[1]}</span></td></tr>`; })}</tbody></table></div>` : html`<p class="pad muted">Nenhuma clínica ainda. Que tal compartilhar o link agora?</p>`}</section>
      <section class="card flush"><h2 class="pad">Extrato de comissões</h2>${commTable(cm)}</section>
      <section class="card flush"><h2 class="pad">Pagamentos recebidos por Pix</h2>${payTable(py)}</section>
      <form method="post" action="/afiliado/dados" class="card form-grid"><h2 class="span2">Dados para pagamento</h2>
        <label class="fld"><span>WhatsApp</span><input name="phone" value="${a.phone || ''}" inputmode="tel" maxlength="40"></label>
        <label class="fld"><span>CPF ou CNPJ</span><input name="doc" value="${a.doc || ''}" inputmode="numeric" maxlength="18"></label>
        <label class="fld"><span>Tipo da chave Pix</span><select name="pix_type"><option value="">—</option>${pixOpts(a.pix_type)}</select></label>
        <label class="fld"><span>Chave Pix</span><input name="pix_key" value="${a.pix_key || ''}" maxlength="140"></label>
        ${a.split_on ? html`<p class="span2 small muted">Você recebe pelo split do Asaas: a sua parte cai direto na sua conta Asaas a cada mensalidade paga.</p>` : ''}
        <p class="span2 small muted">Para trocar o e-mail ou o nome, fale com a Mentez.</p>
        <div class="span2 actions"><button class="btn">Salvar</button></div></form>
      <section class="card"><h2>Regras</h2><ul class="ref-rules">
        <li>Vale para clínicas novas que se cadastram pelo seu link. O primeiro link usado vale: quem chegou pela indicação de outra clínica não conta.</li>
        <li>Venda: ${pctTxt(R.pctFirst)} da primeira mensalidade paga. Residual: ${pctTxt(R.pctRec)} das mensalidades pagas nos ${R.months} meses seguintes, enquanto a clínica pagar.</li>
        <li>A comissão é calculada sobre o valor efetivamente pago, já com descontos e sem as taxas do meio de pagamento.</li>
        <li>Cada comissão fica ${c.holdDays} dias em carência. Estornos e contestações cancelam a comissão; se ela já tiver sido paga, o valor é descontado do próximo pagamento.</li>
        <li>Pagamento por Pix quando o saldo liberado chega a ${money(c.minPayout)}. Saldo menor passa para o fechamento seguinte.</li>
        <li>Não vale indicar a própria clínica. É proibido anunciar usando a marca “Mentez” (Google, Meta e outras plataformas).</li></ul></section>`));
  });
  handle.post('/afiliado/codigo', RL.limit({ name: 'afiliado-codigo', windowMs: 600e3, max: 8 }), async (req, res) => {
    const email = str(req.body.email, 190).toLowerCase();
    const r = await A.startLogin(email).catch(() => null);
    let wa = false;
    if (r) {
      const text = `Seu código de acesso à área do afiliado da Mentez: ${r.code}\n\nEle vale por 10 minutos. Se não foi você, ignore esta mensagem.`;
      await PlatComm.mailSend(r.a.email, `Mentez — código de acesso: ${r.code}`, text).catch((e) => console.error('afiliado (e-mail):', e.message));
      if (r.a.phone) wa = await PlatComm.waSend(r.a.phone, text, { kind: 'afiliado' }).then(() => true, () => false);
    }
    // mesma resposta com ou sem cadastro (não revela quem é afiliado)
    res.redirect(`/afiliado?e=${enc(email)}${wa ? '&w=1' : ''}`);
  });
  handle.post('/afiliado/entrar', RL.limit({ name: 'afiliado-entrar', windowMs: 600e3, max: 15 }), async (req, res) => {
    const email = str(req.body.email, 190).toLowerCase();
    const a = await A.finishLogin(email, str(req.body.code, 10));
    if (!a) return res.flash('Código inválido ou vencido. Peça um novo.', 'err').redirect(`/afiliado?e=${enc(email)}`);
    setS(res, signS({ id: a.id, sv: a.session_version, exp: Date.now() + 30 * 864e5 }), 30 * 86400);
    res.redirect('/afiliado');
  });
  handle.post('/afiliado/sair', (req, res) => { setS(res, '', 0); res.redirect('/afiliado'); });
  handle.post('/afiliado/dados', async (req, res) => {
    const a = await me(req); if (!a) return res.redirect('/afiliado');
    const r = await A.updateSelf(a.id, req.body);
    if (r.error) return res.flash(r.error, 'err').redirect('/afiliado');
    await T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', [a.email, 'afiliado-dados', null, a.code]).catch(() => {});
    res.flash('Dados salvos.').redirect('/afiliado#dados');
  });
}
