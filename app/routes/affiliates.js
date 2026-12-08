// Programa de afiliados: páginas do Painel (Painel → Afiliados) e páginas públicas em app.mentez.com.br
// (/seja-afiliado: inscrição; /afiliado: área do afiliado com acesso por código enviado ao e-mail/WhatsApp).
import crypto from 'node:crypto';
import { html, raw, money, brDate, brDateTime, bare, VERSION } from '../lib/html.js';
import { send, str } from '../lib/router.js';
import { parseCookies } from '../lib/auth.js';
import * as T from '../lib/tenancy.js';
import * as A from '../lib/affiliates.js';
import * as AC from '../lib/affcontract.js';
import * as Billing from '../lib/billing.js';
import * as PlatComm from '../lib/platcomm.js';
import * as PlatPush from '../lib/platpush.js';
import * as RL from '../lib/ratelimit.js';

const enc = encodeURIComponent;
const pctTxt = (v) => `${String(Number(v)).replace('.', ',')}%`;
const chip = (map, k) => { const [c, l] = map[k] || ['agendada', k]; return html`<span class="badge b-${c}">${l}</span>`; };
const KIND = { venda: 'Venda (1ª mensalidade)', residual: 'Residual', ajuste: 'Ajuste' };
const CL_STATE = { ativa: ['realizada', 'Assinante'], teste: ['confirmada', 'Em teste grátis'], pendente: ['agendada', 'Aguardando o 1º pagamento'], atrasada: ['falta', 'Mensalidade em aberto'], cancelada: ['cancelada', 'Cancelou'], cortesia: ['cancelada', 'Cortesia'] };
const rulesTxt = (R) => `${A.describe(R).text}. Comissões ficam ${R.holdDays} dias em carência (estornos) e são pagas por Pix a partir de ${money(R.minPayout)}.`;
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
    <td class="num">${money(c.base_value)}</td><td class="num">${c.mode === 'fixo' ? 'fixo' : pctTxt(c.pct)}</td><td class="num"><b>${money(c.value)}</b></td><td>${chip(A.CSTATUS, c.status)}${c.status === 'pendente' && c.release_at ? html`<br><small class="muted">libera em ${brDate(c.release_at)}</small>` : ''}</td></tr>`)}</tbody></table></div>`
  : html`<p class="pad muted">Nenhuma comissão ainda.</p>`);
const payTable = (rows) => (rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th class="num">Valor</th><th>Observação</th></tr></thead><tbody>
  ${rows.map((p) => html`<tr><td>${brDateTime(p.created_at)}</td><td class="num"><b>${money(p.total)}</b></td><td>${p.note || ''}</td></tr>`)}</tbody></table></div>` : html`<p class="pad muted">Nenhum pagamento ainda.</p>`);

export function mountAdmin(handle, { layout, need, log }) {
  handle.get('/afiliados', need, async (req, res) => {
    const c = await A.config(true); const rows = await A.list(); const close = await A.closing();
    const pend = rows.filter((r) => r.status === 'pendente');
    send(res, layout(req, 'Afiliados', html`<header class="ph"><div><p class="eyebrow">Painel</p><h1>Afiliados</h1>
        <p class="muted">Pessoas aprovadas pela Mentez divulgam um link próprio e ganham comissão em dinheiro pelas clínicas que assinam: ${rulesTxt(c)} Afiliados com condição especial têm regras próprias, no cadastro de cada um.</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/afiliados/fechamento">Fechamento${close.length ? ` (${close.length})` : ''}</a><a class="btn" href="/afiliados/novo">Novo afiliado</a></div></header>
      ${!c.enabled ? html`<p class="flash warn">O programa está desligado: links não registram clínicas novas e não há comissões novas.</p>` : ''}
      ${pend.length ? html`<p class="flash info">${pend.length} inscrição(ões) aguardando aprovação.</p>` : ''}
      <section class="card flush"><h2 class="pad">Afiliados</h2>
        ${rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Afiliado</th><th>Código</th><th>Situação</th><th class="num">Clínicas</th><th class="num">Assinantes</th><th class="num">Em carência</th><th class="num">Liberado</th><th class="num">Pago</th></tr></thead><tbody>
          ${rows.map((a) => html`<tr><td><a href="/afiliados/${a.id}"><b>${a.name}</b></a><br><small class="muted">${a.email}</small></td><td><code>${a.code}</code>${a.split_on ? html` <span class="badge b-confirmada">split</span>` : ''}${A.hasDeal(a) ? html` <span class="badge b-realizada">condição especial</span>` : ''}</td><td>${chip(A.STATUS, a.status)}</td>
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
        <div class="span2 actions"><button class="btn">Salvar regras</button></div></form>
      ${contractCfg(await AC.config())}`));
  });
  handle.post('/afiliados/contrato-config', need, async (req, res) => {
    const k = await AC.saveConfig(req.body);
    await log(req, 'afiliados-contrato-config', null, `${k.company} ${k.cnpj}`);
    res.flash('Dados do contrato salvos.').redirect('/afiliados#contrato');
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
      ${dealForm(a)}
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
    const [s, cl, cm, py, cts, kc] = await Promise.all([A.stats(a.id), A.clinicsOf(a.id), A.commissionsOf(a.id), A.payoutsOf(a.id), AC.list(a.id), AC.config()]);
    send(res, layout(req, a.name, html`<header class="ph"><div><p class="eyebrow">Afiliado · ${chip(A.STATUS, a.status)}</p><h1>${a.name}</h1>
        <p class="muted">${a.email}${a.phone ? ` · ${a.phone}` : ''} · inscrito em ${brDate(a.created_at)}${a.approved_at ? ` · aprovado em ${brDate(a.approved_at)}` : ''}</p>
        <p class="small">Regras: ${rulesTxt(R)}${R.special ? html` <span class="badge b-realizada">condição especial${R.until ? ` até ${brDate(R.until)}` : ''}</span>` : R.expired ? html` <span class="badge b-cancelada">condição especial vencida: valem as regras gerais</span>` : ''}</p></div>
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
        <p class="span2 small">${a.pix_key ? html`Chave ${A.PIX_TYPES[a.pix_type] || ''}: <code>${a.pix_key}</code> <button type="button" class="btn ghost sm" data-copy-text="${a.pix_key}">Copiar</button>` : html`<span class="muted">O afiliado ainda não informou a chave Pix.</span>`}${s.available < R.minPayout ? html` <span class="muted">(abaixo do mínimo de ${money(R.minPayout)})</span>` : ''}</p>
        <label class="fld span2"><span>Identificação do Pix (opcional)</span><input name="note" maxlength="300"></label>
        <div class="span2 actions"><button class="btn">Registrar pagamento</button></div></form>` : ''}
      <section class="card flush"><h2 class="pad">Clínicas que vieram pelo link</h2>
        ${cl.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Clínica</th><th>Desde</th><th>Situação</th></tr></thead><tbody>${cl.map((t) => { const st = t.status !== 'ativa' ? ['cancelada', 'Inativa'] : CL_STATE[t.billing_status] || ['agendada', t.billing_status]; return html`<tr><td><a href="/clinicas/${t.id}">${t.name}</a></td><td>${brDate(t.affiliate_at || t.created_at)}</td><td><span class="badge b-${st[0]}">${st[1]}</span></td></tr>`; })}</tbody></table></div>` : html`<p class="pad muted">Nenhuma clínica ainda.</p>`}</section>
      <section class="card flush"><h2 class="pad">Comissões</h2>${commTable(cm, { admin: true })}</section>
      <section class="card flush"><h2 class="pad">Pagamentos por Pix</h2>${payTable(py)}</section>
      ${contractCard(a, cts, kc)}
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
  // ---------- contrato ----------
  handle.post('/afiliados/:id(\\d+)/contrato', need, async (req, res) => {
    const a = await A.get(Number(req.params.id)); if (!a) return res.redirect('/afiliados');
    const send = req.body.enviar === '1' && a.status === 'aprovado';
    const r = await AC.generate(a, { by: req.admin.email, send });
    if (r.error) return res.flash(r.error, 'err').redirect(`/afiliados/${a.id}#contrato`);
    await log(req, 'afiliado-contrato', null, `${a.code} v${r.version} ${AC.codeOf(r.hash)}`);
    if (send) contractNotice(a).catch(() => {});
    res.flash(send ? `Contrato v${r.version} gerado e enviado para o aceite do afiliado (e-mail e WhatsApp).` : `Contrato v${r.version} gerado como rascunho. Confira o PDF e envie para o aceite.`).redirect(`/afiliados/${a.id}#contrato`);
  });
  handle.post('/afiliados/:id(\\d+)/contrato/:cid(\\d+)/enviar', need, async (req, res) => {
    const a = await A.get(Number(req.params.id)); const ct = a && await AC.get(Number(req.params.cid), a.id);
    if (!ct || !['rascunho', 'enviado'].includes(ct.status)) return res.flash('Este contrato não pode mais ser enviado.', 'err').redirect(`/afiliados/${req.params.id}#contrato`);
    if (a.status !== 'aprovado') return res.flash('Aprove o afiliado antes de enviar o contrato: o aceite é feito na área do afiliado.', 'err').redirect(`/afiliados/${a.id}#contrato`);
    await AC.markSent(ct.id); await log(req, 'afiliado-contrato-enviar', null, `${a.code} v${ct.version}`);
    contractNotice(a).catch(() => {});
    res.flash('Contrato enviado para o aceite (e-mail e WhatsApp).').redirect(`/afiliados/${a.id}#contrato`);
  });
  handle.get('/afiliados/:id(\\d+)/contrato/:cid(\\d+).pdf', need, async (req, res) => {
    const a = await A.get(Number(req.params.id)); const ct = a && await AC.get(Number(req.params.cid), a.id); if (!ct) return res.sendStatus(404);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="contrato-afiliado-${a.code}-v${ct.version}.pdf"`, 'Cache-Control': 'private, no-store' }).send(await AC.pdf(ct, a));
  });
}

// ---------- condição especial e contrato (Painel) ----------
const num = (v) => (v != null ? String(Number(v)).replace('.', ',') : '');
function dealForm(a) {
  const fm = a.first_fixed != null ? 'fixo' : 'pct'; const rm = a.rec_fixed != null ? 'fixo' : 'pct';
  return html`<h3 class="span2">Condição especial <small class="muted">(em branco = regras gerais)</small></h3>
    <p class="span2 small muted">Use para combinar uma tratativa diferente com este afiliado: valor fixo em vez de percentual, residual enquanto a clínica pagar, carência ou pagamento mínimo próprios e uma data de fim. Vale para as próximas mensalidades pagas. Depois de mudar, gere um novo contrato.</p>
    <label class="fld"><span>Venda (1ª mensalidade)</span><select name="first_mode"><option value="pct" ${fm === 'pct' ? raw('selected') : ''}>Percentual (%)</option><option value="fixo" ${fm === 'fixo' ? raw('selected') : ''}>Valor fixo (R$)</option></select></label>
    <div class="fld af-pair"><label><span>%</span><input name="pct_first" inputmode="decimal" value="${num(a.pct_first)}" placeholder="geral"></label><label><span>R$</span><input name="first_fixed" inputmode="decimal" value="${num(a.first_fixed)}" placeholder="0,00"></label></div>
    <label class="fld"><span>Residual (mensalidades seguintes)</span><select name="rec_mode"><option value="pct" ${rm === 'pct' ? raw('selected') : ''}>Percentual (%)</option><option value="fixo" ${rm === 'fixo' ? raw('selected') : ''}>Valor fixo (R$)</option></select></label>
    <div class="fld af-pair"><label><span>%</span><input name="pct_rec" inputmode="decimal" value="${num(a.pct_rec)}" placeholder="geral"></label><label><span>R$</span><input name="rec_fixed" inputmode="decimal" value="${num(a.rec_fixed)}" placeholder="0,00"></label></div>
    <label class="fld"><span>Residual por (meses)</span><input type="number" name="months" min="0" max="120" value="${a.months ?? ''}" placeholder="geral"></label>
    <label class="fld check"><input type="checkbox" name="rec_life" value="1" ${a.rec_life ? raw('checked') : ''}><span><b>Residual enquanto a clínica pagar</b><small class="muted"> (sem limite de meses)</small></span></label>
    <label class="fld"><span>Carência (dias)</span><input type="number" name="hold_days" min="0" max="120" value="${a.hold_days ?? ''}" placeholder="geral"></label>
    <label class="fld"><span>Pagamento mínimo por Pix (R$)</span><input name="min_payout" inputmode="decimal" value="${num(a.min_payout)}" placeholder="geral"></label>
    <label class="fld"><span>Condição especial válida até <small class="muted">(opcional)</small></span><input type="date" name="deal_until" value="${a.deal_until ? String(a.deal_until).slice(0, 10) : ''}"><small class="muted">Depois dessa data, valem as regras gerais.</small></label>
    <label class="fld span2"><span>Outros combinados <small class="muted">(entram no contrato)</small></span><textarea name="deal_terms" rows="3" maxlength="2000" placeholder="Ex.: bônus de R$ 300 ao atingir 10 clínicas assinantes, pago no fechamento seguinte.">${a.deal_terms || ''}</textarea></label>
    <p class="span2 small muted">Valor fixo nunca passa do que a clínica pagou na mensalidade e é pago sempre por Pix (o split do Asaas só funciona com percentual). Outros combinados não são calculados pelo sistema: registre-os à parte no pagamento.</p>`;
}
function contractCfg(k) {
  const miss = AC.missing(k);
  return html`<form method="post" action="/afiliados/contrato-config" class="card form-grid" id="contrato"><h2 class="span2">Contrato dos afiliados</h2>
    <p class="span2 muted small">Dados da Mentez que entram no contrato gerado para cada afiliado (no cadastro do afiliado → Contrato). O contrato traz as regras que valem para ele, gerais ou a condição especial, e o afiliado aceita na área do afiliado.${miss.length ? html` <b>Falta: ${miss.join(', ')}.</b>` : ''}</p>
    <label class="fld span2"><span>Razão social</span><input name="company" value="${k.company}" maxlength="160"></label>
    <label class="fld"><span>CNPJ</span><input name="cnpj" value="${k.cnpj}" maxlength="20" inputmode="numeric"></label>
    <label class="fld"><span>Aviso para encerrar ou mudar regras (dias)</span><input type="number" name="notice" min="0" max="180" value="${k.notice}"></label>
    <label class="fld span2"><span>Endereço</span><input name="address" value="${k.address}" maxlength="240" placeholder="Rua, número, bairro, CEP"></label>
    <label class="fld"><span>Cidade (e foro)</span><input name="city" value="${k.city}" maxlength="80"></label>
    <label class="fld"><span>UF</span><input name="uf" value="${k.uf}" maxlength="2"></label>
    <label class="fld span2"><span>Cláusulas adicionais <small class="muted">(opcional; um parágrafo por linha)</small></span><textarea name="extra" rows="4" maxlength="6000">${k.extra}</textarea></label>
    <p class="span2 small muted">Modelo preparado pela Mentez. Vale pedir a revisão de um advogado antes do primeiro uso.</p>
    <div class="span2 actions"><button class="btn">Salvar dados do contrato</button></div></form>`;
}
function contractCard(a, cts, k) {
  const miss = AC.missing(k);
  return html`<section class="card" id="contrato"><h2>Contrato</h2>
    <p class="small muted">Gera o contrato com as regras que valem hoje para ${a.name.split(' ')[0]}${A.hasDeal(a) ? ' (condição especial)' : ' (regras gerais)'}. O afiliado lê e aceita na área do afiliado; o aceite registra data, hora, IP e o código do texto. Gerar uma nova versão substitui a que ainda não foi aceita.</p>
    ${miss.length ? html`<p class="flash warn">Antes, preencha os dados da Mentez em <a class="link" href="/afiliados#contrato">Afiliados → Contrato dos afiliados</a> (${miss.join(', ')}).</p>` : ''}
    ${!a.doc ? html`<p class="flash warn">O afiliado ainda não tem CPF ou CNPJ no cadastro.</p>` : ''}
    <form method="post" action="/afiliados/${a.id}/contrato" class="af-status">
      ${a.status === 'aprovado' ? html`<label class="check"><input type="checkbox" name="enviar" value="1" checked> <span>Enviar para o aceite agora (e-mail e WhatsApp)</span></label>` : html`<span class="small muted">O envio para aceite fica disponível depois da aprovação.</span>`}
      <button class="btn">Gerar contrato</button></form>
    ${cts.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Versão</th><th>Gerado</th><th>Situação</th><th>Código</th><th></th></tr></thead><tbody>
      ${cts.map((ct) => html`<tr><td>v${ct.version}</td><td>${brDateTime(ct.created_at)}${ct.created_by ? html`<br><small class="muted">${ct.created_by}</small>` : ''}</td>
        <td>${chip(AC.CSTATUS, ct.status)}${ct.status === 'aceito' ? html`<br><small class="muted">${brDateTime(ct.accepted_at)} · IP ${ct.accepted_ip || '—'}</small>` : ct.sent_at && ct.status === 'enviado' ? html`<br><small class="muted">enviado em ${brDateTime(ct.sent_at)}</small>` : ''}</td>
        <td><code>${AC.codeOf(ct.hash)}</code></td>
        <td class="af-ct-act"><a class="btn ghost sm" href="/afiliados/${a.id}/contrato/${ct.id}.pdf" target="_blank">PDF</a>${['rascunho', 'enviado'].includes(ct.status) && a.status === 'aprovado' ? html`<form method="post" action="/afiliados/${a.id}/contrato/${ct.id}/enviar" class="inline"><button class="btn ghost sm">${ct.status === 'enviado' ? 'Reenviar' : 'Enviar para aceite'}</button></form>` : ''}</td></tr>`)}</tbody></table></div>` : html`<p class="small muted">Nenhum contrato gerado ainda.</p>`}</section>`;
}
async function contractNotice(a) {
  await Billing.notifyAffiliate(a, `A Mentez preparou o seu contrato do programa de afiliados, com as condições combinadas.\n\nPara ler e aceitar, entre na área do afiliado: https://app.${T.baseDomain()}/afiliado (use este e-mail: ${a.email}; enviamos um código de acesso na hora).`);
}

// Boas-vindas com o link do afiliado e o endereço da área
async function welcome(a) {
  const c = await A.config(); const R = A.rulesOf(c, a);
  await Billing.notifyAffiliate(a, `Sua inscrição no programa de afiliados da Mentez foi aprovada! 🎉\n\nSeu link para divulgar: ${A.shortUrl(a.code)}\n\nVocê ganha ${rulesTxt(R)}\n\nPara entrar na área do afiliado, use este e-mail (${a.email}): enviamos um código de acesso na hora.`);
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
  handle.get('/seja-afiliado', async (req, res) => send(res, await landing(req)));
  handle.post('/seja-afiliado', RL.limit({ name: 'afiliado-inscricao', windowMs: 3600e3, max: 5 }), RL.botGuard, async (req, res) => {
    if (!req.body.terms) return res.flash('É preciso aceitar as regras do programa.', 'err').redirect('/seja-afiliado#inscricao');
    if (!String(req.body.doc || '').replace(/\D/g, '')) return res.flash('Informe o CPF ou CNPJ.', 'err').redirect('/seja-afiliado#inscricao');
    const r = await A.create(req.body, { status: 'pendente' });
    if (r.error) return res.flash(r.error, 'err').redirect(r.dup && r.dup.status === 'aprovado' ? '/afiliado' : '/seja-afiliado#inscricao');
    await T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', [str(req.body.email, 190), 'afiliado-inscricao', null, r.code]).catch(() => {});
    PlatPush.notify('cadastros', { title: 'Nova inscrição de afiliado', body: str(req.body.name, 120), url: `/afiliados/${r.id}` });
    send(res, await landing(req, { done: str(req.body.name, 120).split(' ')[0] || 'tudo certo' }));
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
    const [s, cl, cm, py, ctPend, ctOk] = await Promise.all([A.stats(a.id), A.clinicsOf(a.id), A.commissionsOf(a.id, 100), A.payoutsOf(a.id), AC.pendingOf(a.id), AC.acceptedOf(a.id)]);
    const D = A.describe(R);
    const link = A.shortUrl(a.code);
    const msg = `Conheça a Mentez, o sistema para psicólogos com agenda, prontuário, financeiro e atendente no WhatsApp. Teste grátis: ${link}`;
    send(res, layout(req, 'Área do afiliado', html`<header class="ph"><div><p class="eyebrow">Programa de afiliados da Mentez</p><h1>Olá, ${a.name.split(' ')[0]}!</h1><p class="muted">${rulesTxt(R)}</p></div>
        <div class="ph-actions"><form method="post" action="/afiliado/sair"><button class="btn ghost">Sair</button></form></div></header>
      ${ctPend ? html`<section class="card af-contract" id="contrato"><h2>Seu contrato para aceite</h2>
        <p class="small">A Mentez preparou o contrato do programa${R.special ? ' com as condições especiais combinadas com você' : ''}. Leia com atenção; para aceitar, digite o seu nome completo e confirme.</p>
        <div class="af-ct-text">${String(ctPend.body).split('\n').map((l) => (l.startsWith('# ') ? html`<h3>${l.slice(2)}</h3>` : l.startsWith('## ') ? html`<h4>${l.slice(3)}</h4>` : html`<p>${l}</p>`))}</div>
        <p class="small muted">Versão ${ctPend.version} · código de verificação <code>${AC.codeOf(ctPend.hash)}</code> · <a class="link" href="/afiliado/contrato/${ctPend.id}.pdf" target="_blank">baixar PDF</a></p>
        <form method="post" action="/afiliado/contrato/${ctPend.id}/aceitar" class="form-grid">
          <label class="fld span2"><span>Seu nome completo</span><input name="name" required maxlength="120" autocomplete="name" placeholder="${a.name}"></label>
          <label class="fld check span2"><input type="checkbox" name="ok" value="1" required><span>Li e aceito o contrato de parceria do programa de afiliados da Mentez.</span></label>
          <div class="span2 actions"><button class="btn">Aceitar contrato</button></div></form></section>`
      : ctOk ? html`<p class="small muted">Contrato aceito em ${brDateTime(ctOk.accepted_at)} (versão ${ctOk.version}) · <a class="link" href="/afiliado/contrato/${ctOk.id}.pdf" target="_blank">baixar PDF</a></p>` : ''}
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
        <li>Venda: ${D.first}. Residual: ${D.rec}.${R.special && R.until ? ` Condição especial válida para mensalidades pagas até ${brDate(R.until)}; depois, valem as regras gerais.` : ''}</li>
        ${R.terms ? html`<li>Combinado com você: ${R.terms}</li>` : ''}
        <li>A comissão é calculada sobre o valor efetivamente pago, já com descontos e sem as taxas do meio de pagamento.</li>
        <li>Cada comissão fica ${R.holdDays} dias em carência. Estornos e contestações cancelam a comissão; se ela já tiver sido paga, o valor é descontado do próximo pagamento.</li>
        <li>Pagamento por Pix quando o saldo liberado chega a ${money(R.minPayout)}. Saldo menor passa para o fechamento seguinte.</li>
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
  handle.get('/afiliado/contrato/:cid(\\d+).pdf', async (req, res) => {
    const a = await me(req); const ct = a && await AC.get(Number(req.params.cid), a.id);
    if (!ct || !['enviado', 'aceito', 'substituido'].includes(ct.status) || (ct.status === 'substituido' && !ct.accepted_at)) return res.sendStatus(404);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="contrato-afiliado-mentez-v${ct.version}.pdf"`, 'Cache-Control': 'private, no-store' }).send(await AC.pdf(ct, a));
  });
  handle.post('/afiliado/contrato/:cid(\\d+)/aceitar', RL.limit({ name: 'afiliado-contrato', windowMs: 600e3, max: 10 }), async (req, res) => {
    const a = await me(req); if (!a) return res.redirect('/afiliado');
    if (!req.body.ok) return res.flash('Marque que leu e aceita o contrato.', 'err').redirect('/afiliado#contrato');
    const r = await AC.accept(a, req.params.cid, { name: str(req.body.name, 120), ip: req.ip, ua: req.get('user-agent') });
    if (r.error) return res.flash(r.error, 'err').redirect('/afiliado#contrato');
    await T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', [a.email, 'afiliado-contrato-aceite', null, `${a.code} v${r.contract.version} ${AC.codeOf(r.contract.hash)} IP ${req.ip}`]).catch(() => {});
    PlatPush.notify('cadastros', { title: 'Contrato de afiliado aceito', body: `${a.name} · v${r.contract.version}`, url: `/afiliados/${a.id}#contrato` });
    res.flash('Contrato aceito. Obrigado! Você pode baixar o PDF quando quiser.').redirect('/afiliado');
  });
  handle.post('/afiliado/dados', async (req, res) => {
    const a = await me(req); if (!a) return res.redirect('/afiliado');
    const r = await A.updateSelf(a.id, req.body);
    if (r.error) return res.flash(r.error, 'err').redirect('/afiliado');
    await T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', [a.email, 'afiliado-dados', null, a.code]).catch(() => {});
    res.flash('Dados salvos.').redirect('/afiliado#dados');
  });
}

// ---------- landing page do programa (app.mentez.com.br/seja-afiliado), no estilo do site mentez.com.br ----------
const SV = (d, w = 1.9) => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
const CK = SV('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 2.6);
const ARROW = SV('<path d="M5 12h14M13 6l6 6-6 6"/>', 2.2);
const brl = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
async function landing(req, { done = null } = {}) {
  const c = await A.config();
  const info = await Billing.publicInfo().catch(() => ({ plans: [], trialDays: 14 }));
  const plans = info.plans.filter((p) => Number(p.price) > 0);
  const hot = plans.find((p) => p.highlight) || plans[Math.floor(plans.length / 2)] || { name: 'Profissional', price: 0 };
  const sale = (Number(hot.price) * c.pctFirst) / 100; const rec = (Number(hot.price) * c.pctRec) / 100;
  const flash = req.flash ? html`<div class="lp-flash ${req.flash.type || 'ok'}" role="alert">${req.flash.text}</div>` : '';
  const steps = [
    ['Inscreva-se', 'Preencha o formulário com seus dados, chave Pix e onde você fala com psicólogos.'],
    ['Aprovação', 'A Mentez analisa cada inscrição e responde por e-mail e WhatsApp.'],
    ['Divulgue seu link', 'Compartilhe nas redes, em aulas, grupos e supervisões. O link vale por ' + c.cookieDays + ' dias.'],
    ['Receba por Pix', 'A cada mensalidade paga, sua comissão entra no extrato. Pix a partir de ' + money(c.minPayout) + '.'],
  ];
  const who = [
    [SV('<path d="M3 8l9-4 9 4-9 4-9-4z"/><path d="M7 10v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5"/>'), 'Professores e cursos', 'Quem forma e atualiza psicólogos e indica ferramentas para a rotina do consultório.'],
    [SV('<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2c2.4.2 4.2 1.9 5 4.8"/>'), 'Supervisores e mentores', 'Quem acompanha a carreira de colegas e ajuda a organizar o consultório.'],
    [SV('<rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="12" cy="12" r="3.6"/><path d="M17 7.5v.01"/>'), 'Criadores de conteúdo', 'Perfis, podcasts e canais sobre psicologia, carreira e gestão de consultório.'],
    [SV('<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 7h8M8 11h2M12 11h2M16 11v.01M8 15h2M12 15h2M16 15v2"/>'), 'Contadores e consultores', 'Quem atende psicólogos e sabe o quanto uma gestão organizada faz diferença.'],
  ];
  const why = [
    ['Teste grátis de ' + (info.trialDays || 14) + ' dias', 'Sem cartão de crédito. Quem clica no seu link experimenta tudo antes de pagar.'],
    ['Zelo, atendente de IA no WhatsApp', 'Marca, remarca e confirma sessões enquanto o psicólogo atende. É o que mais encanta.'],
    ['Feito para psicologia', 'Prontuário no padrão do CFP, documentos, escalas, teleconsulta e app do paciente.'],
    ['Gestão completa', 'Agenda, cobrança por Pix, NFS-e, convênios, site e marketing num só lugar.'],
  ];
  const faq = [
    ['Preciso ser cliente da Mentez?', 'Não. O programa é para quem fala com psicólogos. Clientes que querem indicar colegas também podem usar o “Indique e ganhe”, que dá desconto na mensalidade.'],
    ['Quanto eu ganho?', `${pctTxt(c.pctFirst)} da primeira mensalidade paga por cada clínica que vier pelo seu link e ${pctTxt(c.pctRec)} das mensalidades dos ${c.months} meses seguintes, enquanto ela pagar. A comissão é calculada sobre o valor efetivamente pago, já com descontos e sem as taxas do meio de pagamento.`],
    ['Quando e como recebo?', `Cada comissão fica ${c.holdDays} dias em carência (prazo de estornos) e depois é liberada. Quando o saldo liberado chega a ${money(c.minPayout)}, a Mentez paga por Pix e avisa você. Se você tiver conta no Asaas, dá para receber pelo split automático, direto a cada mensalidade.`],
    ['Como sei quem veio pelo meu link?', 'Na área do afiliado você vê os cliques, as clínicas cadastradas, quem já assinou e o extrato de cada comissão — em carência, liberada ou paga.'],
    ['E se a pessoa clicar no link e assinar dias depois?', `O link fica guardado por ${c.cookieDays} dias no navegador de quem clicou. Vale o primeiro link usado.`],
    ['O que não é permitido?', 'Indicar a própria clínica, anunciar usando a marca “Mentez” (Google, Meta e outras plataformas) ou prometer o que o sistema não faz. Nesses casos a Mentez pode suspender o afiliado.'],
  ];
  const form = done ? html`<div class="lp-form af-done" id="inscricao" role="status"><span class="af-done-ic">${CK}</span><b>Inscrição recebida, ${done}!</b>
      <p>Vamos analisar e responder por e-mail e WhatsApp. Quando aprovada, você recebe o seu link e o acesso à área do afiliado.</p>
      <a class="lp-btn" href="https://${T.baseDomain()}">Conhecer a Mentez ${ARROW}</a></div>`
    : !c.enabled ? html`<div class="lp-form af-done" id="inscricao"><b>Inscrições fechadas no momento</b><p>Volte em breve ou fale com a gente: <a href="mailto:${info.contact || 'contato@mentez.com.br'}">${info.contact || 'contato@mentez.com.br'}</a>.</p></div>`
      : html`<form method="post" action="/seja-afiliado" class="lp-form" id="inscricao">
      <div class="lp-form-h"><b>Quero ser afiliado</b><small>Gratuito · leva 2 minutos · sujeito a aprovação</small></div>
      ${flash}${RL.botFields()}
      <label class="lp-fld"><span>Nome completo</span><input name="name" required maxlength="120" autocomplete="name" placeholder="Ana Souza"></label>
      <div class="lp-row"><label class="lp-fld"><span>E-mail</span><input type="email" name="email" required maxlength="190" autocomplete="email" placeholder="voce@email.com"></label>
        <label class="lp-fld"><span>WhatsApp</span><input name="phone" required maxlength="40" inputmode="tel" autocomplete="tel" placeholder="(62) 99999-9999"></label></div>
      <div class="lp-row"><label class="lp-fld"><span>CPF ou CNPJ</span><input name="doc" required maxlength="18" inputmode="numeric" placeholder="000.000.000-00"></label>
        <label class="lp-fld"><span>Tipo da chave Pix</span><select name="pix_type"><option value="">—</option>${pixOpts('')}</select></label></div>
      <label class="lp-fld"><span>Chave Pix <small>(para receber as comissões)</small></span><input name="pix_key" maxlength="140"></label>
      <label class="lp-fld"><span>Onde você vai divulgar?</span><textarea name="channel" rows="2" maxlength="500" required placeholder="Ex.: Instagram @…, curso para psicólogos, grupo de supervisão"></textarea></label>
      <label class="lp-terms"><input type="checkbox" name="terms" value="1" required> <span>Li e aceito as <a href="#regras">regras do programa</a> e os <a href="/termos-de-uso" target="_blank">Termos de Uso</a>.</span></label>
      <button class="lp-btn lp-btn-big">Enviar minha inscrição ${ARROW}</button>
      <p class="lp-secure">Já é afiliado? <a href="/afiliado">Entrar na área do afiliado</a></p>
    </form>`;
  return bare('Programa de afiliados', html`<div class="lp af-lp">
    <header class="lp-top"><div class="lp-wrap"><a class="lp-brand" href="https://${T.baseDomain()}" aria-label="Mentez — site"><img src="/static/img/site/simbolo-claro.png" alt="" width="32" height="32">mentez</a>
      <nav><span class="lp-hide-s">Já é afiliado?</span> <a href="/afiliado">Entrar</a></nav></div></header>

    <section class="lp-hero">
      <div class="lp-bg" aria-hidden="true"><span class="lp-orb o1"></span><span class="lp-orb o2"></span><span class="lp-orb o3"></span><span class="lp-grid"></span></div>
      <div class="lp-wrap lp-hero-in">
        <div class="lp-pitch">
          <span class="lp-kick">Programa de afiliados</span>
          <h1>Indique a Mentez. <em>Ganhe em dinheiro.</em></h1>
          <p class="lp-lede">Você fala com psicólogos? Divulgue o seu link e ganhe comissão a cada clínica que assina o sistema mais completo para a psicologia — com o Zelo, atendente de IA no WhatsApp.</p>
          <div class="af-nums"><div><b>${pctTxt(c.pctFirst)}</b><span>da 1ª mensalidade paga</span></div><div><b>+${pctTxt(c.pctRec)}</b><span>por ${c.months} meses, enquanto ela pagar</span></div><div><b>Pix</b><span>ou split automático no Asaas</span></div></div>
          <ul class="lp-checks"><li>${CK}<span><b>Sem custo</b> para participar</span></li><li>${CK}<span><b>Área própria</b> com cliques e extrato</span></li><li>${CK}<span><b>Teste grátis</b> para quem você indicar</span></li><li>${CK}<span><b>Material</b> e mensagem prontos</span></li></ul>
          <div class="af-mock lp-hide-m" aria-hidden="true">
            <div class="af-mock-card"><small>Liberado para receber</small><b>R$ ${brl(sale * 3 + rec * 5)}</b><div class="af-bars">${[38, 52, 46, 64, 58, 76, 70, 88].map((h) => html`<i style="--h:${h}%"></i>`)}</div><span>3 vendas · 5 mensalidades residuais</span></div>
            <div class="lp-float f1">${CK}<div><b>Nova clínica pelo seu link</b><small>começou o teste grátis</small></div></div>
            <div class="lp-float f2">${CK}<div><b>Comissão de venda · R$ ${brl(sale)}</b><small>1ª mensalidade do plano ${hot.name}</small></div></div>
          </div>
        </div>
        ${form}
      </div>
    </section>

    <section class="lp-strip"><div class="lp-wrap"><span>Professores e cursos</span><span>Supervisores e mentores</span><span>Criadores de conteúdo</span><span>Contadores de psicólogos</span></div></section>

    <section class="lp-sec"><div class="lp-wrap">
      <span class="lp-kick dark">Como funciona</span><h2>Do link ao Pix em <em>quatro passos.</em></h2>
      <ol class="lp-steps af-steps">${steps.map(([t, d], i) => html`<li><b>${i + 1}</b><h3>${t}</h3><p>${d}</p></li>`)}</ol>
    </div></section>

    ${plans.length ? html`<section class="lp-sec lp-alt"><div class="lp-wrap af-calc-w">
      <div class="af-calc-t"><span class="lp-kick dark">Simulador</span><h2>Quanto você pode <em>ganhar?</em></h2>
        <p class="lp-muted">Escolha o plano e quantas clínicas você indica por mês. A conta usa os preços atuais da Mentez e as regras do programa.</p>
        <p class="af-note">Estimativa sobre o preço cheio do plano, considerando que todas continuam assinando. A comissão real é calculada sobre o valor efetivamente pago.</p></div>
      <div class="af-calc" data-af-calc data-first="${c.pctFirst}" data-rec="${c.pctRec}" data-months="${c.months}">
        <div class="af-plans" role="radiogroup" aria-label="Plano">${plans.map((p) => html`<label><input type="radio" name="afp" value="${p.price}" ${p === hot ? raw('checked') : ''}><span><b>${p.name}</b><small>R$ ${brl(p.price)}/mês</small></span></label>`)}</div>
        <label class="af-range"><span>Clínicas indicadas por mês <b data-af-n>3</b></span><input type="range" min="1" max="20" value="3" data-af-range aria-label="Clínicas indicadas por mês"></label>
        <div class="af-res"><div><small>No primeiro mês</small><b data-af-m1>—</b></div><div><small>Por mês, depois de 1 ano</small><b data-af-m12>—</b></div><div class="hi"><small>Total em 12 meses</small><b data-af-y>—</b></div></div>
      </div>
    </div></section>` : ''}

    <section class="lp-sec"><div class="lp-wrap">
      <span class="lp-kick dark">Para quem é</span><h2>Para quem já fala com <em>psicólogos.</em></h2>
      <div class="lp-cards af-who">${who.map(([ic, t, d]) => html`<article class="lp-card"><span class="lp-ic">${ic}</span><h3>${t}</h3><p>${d}</p></article>`)}</div>
    </div></section>

    <section class="lp-sec lp-alt"><div class="lp-wrap lp-split">
      <figure class="lp-photo"><img src="/static/img/site/profissional-sorrindo.webp" alt="Psicóloga sorrindo no consultório" width="900" height="1100" loading="lazy"></figure>
      <div><span class="lp-kick dark">Fácil de indicar</span><h2>Um produto que <em>se vende</em> no teste.</h2>
        <ul class="lp-guar">${why.map(([t, d]) => html`<li><b>${t}.</b> ${d}</li>`)}</ul>
        <a class="lp-btn" href="#inscricao">Quero ser afiliado ${ARROW}</a></div>
    </div></section>

    <section class="lp-sec" id="regras"><div class="lp-wrap lp-faq-w">
      <div><span class="lp-kick dark">Regras e dúvidas</span><h2>Tudo às claras.</h2><p class="lp-muted">Ficou alguma dúvida? Escreva para <a href="mailto:${info.contact || 'contato@mentez.com.br'}">${info.contact || 'contato@mentez.com.br'}</a>.</p></div>
      <div class="lp-faq">${faq.map(([q, a2], i) => html`<details ${i < 2 ? raw('open') : ''}><summary>${q}</summary><p>${a2}</p></details>`)}</div>
    </div></section>

    <section class="lp-final"><div class="lp-bg" aria-hidden="true"><span class="lp-orb o1"></span><span class="lp-orb o2"></span></div><div class="lp-wrap">
      <h2>Seu link pode virar <em>renda.</em></h2><p>Inscrição gratuita, aprovação pela Mentez e pagamento por Pix.</p><a class="lp-btn lp-btn-big" href="#inscricao">Fazer minha inscrição ${ARROW}</a></div></section>

    <footer class="lp-foot"><div class="lp-wrap"><span>© Mentez · Inteligência para cuidar de quem cuida</span><nav><a href="https://${T.baseDomain()}">Site</a><a href="/afiliado">Área do afiliado</a><a href="/termos-de-uso">Termos de Uso</a><a href="/privacidade">Privacidade</a></nav></div></footer>
  </div>`, 'lp-body', req, { suffix: 'Mentez', css: ['https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@500;600&display=swap', `/static/signup.css?v=${VERSION}`], desc: `Programa de afiliados da Mentez: ${pctTxt(c.pctFirst)} da primeira mensalidade e ${pctTxt(c.pctRec)} por ${c.months} meses a cada clínica que assinar pelo seu link.` });
}
