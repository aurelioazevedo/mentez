// Painel → Marketing → Campanha de boas-vindas (e-mails dos 14 dias de teste + convite de indicação após assinar)
// e a página pública de descadastro (/emails/sair/:token), sem login.
import { html, raw, brDateTime } from '../lib/html.js';
import { send } from '../lib/router.js';
import * as T from '../lib/tenancy.js';
import * as O from '../lib/onboarding.js';
import * as PC from '../lib/platcomm.js';
import * as Referral from '../lib/referral.js';

const STEP_L = (c, key) => (key === O.REF_KEY ? 'Indique e ganhe' : (() => { const s = c.steps.find((x) => x.key === key); return s ? `Dia ${s.day}` : key; })());
// clínica usada na prévia e no teste: a escolhida, ou a mais recente
async function sampleTenant(id) {
  const all = await T.all();
  return all.find((t) => t.id === Number(id)) || [...all].filter((t) => t.status === 'ativa').sort((a, b) => b.id - a.id)[0] || null;
}
function stepOf(c, key) { return key === O.REF_KEY ? { ...c.ref, key: O.REF_KEY } : c.steps.find((s) => s.key === key) || null; }

const pubPage = (title, body) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#F5F7FC;font-family:Helvetica,Arial,sans-serif;color:#0D2246}main{max-width:480px;margin:48px auto;background:#fff;border:1px solid #D9E0EC;border-radius:16px;overflow:hidden}
header{background:#071936;color:#F5F7FC;font-weight:800;font-size:20px;padding:18px 24px}div{padding:24px;line-height:1.6}button{background:#07C6BC;color:#071936;border:0;border-radius:12px;padding:12px 22px;font-weight:700;font-size:15px;cursor:pointer}
@media (max-width:520px){main{margin:16px}}</style></head><body><main><header>mentez</header><div>${body}</div></main></body></html>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);

export function mount(handle, { layout, need, log }) {
  // Descadastro (público). POST também atende o “cancelar inscrição” de um clique do Gmail/Outlook.
  handle.get('/emails/sair/:tok', async (req, res) => {
    const email = O.emailOfToken(req.params.tok);
    res.set('Cache-Control', 'no-store');
    if (!email) return res.status(404).send(pubPage('Link inválido', '<p>Este link não é válido.</p>'));
    res.send(pubPage('Não receber mais', `<p>Parar de receber as dicas e novidades da Mentez em <b>${esc(email)}</b>?</p><p style="font-size:14px;color:#4F5E74">Avisos importantes da sua conta (senha, cobrança) continuam chegando.</p>
      <form method="post"><button>Não quero mais receber</button></form>`));
  });
  handle.post('/emails/sair/:tok', async (req, res) => {
    const email = O.emailOfToken(req.params.tok);
    if (!email) return res.status(404).send(pubPage('Link inválido', '<p>Este link não é válido.</p>'));
    await O.optOut(email);
    res.set('Cache-Control', 'no-store').send(pubPage('Pronto', `<p>Pronto: <b>${esc(email)}</b> não recebe mais as dicas da Mentez.</p><p style="font-size:14px;color:#4F5E74">Mudou de ideia? Fale com a gente pelo suporte dentro do sistema.</p>`));
  });

  handle.get('/campanha', need, async (req, res) => {
    const c = await O.config(); const mc = await PC.mailConfig(); const ready = PC.mailReady(mc);
    const st = await O.stats(); const hist = await O.history(); const rc = await Referral.config(true);
    const tenants = (await T.all()).filter((t) => t.status === 'ativa').sort((a, b) => b.id - a.id).slice(0, 60);
    const pick = tenants.find((t) => t.id === Number(req.query.clinic)) || tenants[0] || null; const cq = pick ? `&clinic=${pick.id}` : '';
    const steps = [...c.steps, { key: '', day: '', subject: '', body: '', button: '', url: '', trialOnly: false, active: true }];
    const stepForm = (s, i) => html`<details class="card onb-step">
      <summary><b>${s.key ? `Dia ${s.day}` : '+ Adicionar e-mail'}</b> ${s.key ? html`<span>${s.subject}</span>${!s.active ? html` <span class="badge b-cancelada">pausado</span>` : ''}${s.trialOnly ? html` <span class="badge b-agendada">só em teste</span>` : ''}` : ''}</summary>
      <input type="hidden" name="s${i}_key" value="${s.key}">
      <div class="form-grid">
        <label class="fld"><span>Dia (contado do cadastro)</span><input type="number" name="s${i}_day" value="${s.day}" min="0" max="60"></label>
        <div class="fld"><label class="check"><input type="checkbox" name="s${i}_active" value="1" ${s.active ? raw('checked') : ''}> Ativo</label>
          <label class="check"><input type="checkbox" name="s${i}_trial" value="1" ${s.trialOnly ? raw('checked') : ''}> Só para quem ainda não assinou</label></div>
        <label class="fld span2"><span>Assunto</span><input name="s${i}_subject" value="${s.subject}" maxlength="160"></label>
        <label class="fld span2"><span>Texto</span><textarea name="s${i}_body" rows="12" maxlength="6000">${s.body}</textarea></label>
        <label class="fld"><span>Botão (texto)</span><input name="s${i}_button" value="${s.button}" maxlength="60"></label>
        <label class="fld"><span>Botão (link)</span><input name="s${i}_url" value="${s.url}" maxlength="300" placeholder="{link}/agenda"></label>
        ${s.key ? html`<p class="span2 small muted" style="margin:0">Para remover este e-mail, apague o assunto ou o texto e salve.</p>
        <div class="span2 actions"><a class="btn ghost btn-sm" href="/campanha/previa?step=${s.key}${cq}" target="_blank" rel="noopener">Ver prévia</a>
          <button class="btn ghost btn-sm" formaction="/campanha/teste?step=${s.key}${cq}" ${ready ? '' : raw('disabled')}>Enviar teste para mim</button></div>` : ''}
      </div></details>`;
    send(res, layout(req, 'Campanha de boas-vindas', html`<header class="ph"><div><p class="eyebrow">Marketing da Mentez</p><h1>Campanha de boas-vindas</h1>
      <p class="muted">E-mails automáticos com o visual da Mentez que acompanham cada clínica nova durante os ${Number(process.env.MENTEZ_TRIAL_DAYS || 14)} dias de teste: orientações de uso e canais para tirar dúvidas. Depois que a clínica assina, ela recebe o convite do “Indique e ganhe” com as regras de desconto que estiverem valendo no momento do envio.</p></div></header>
      ${!ready ? html`<p class="flash warn">O e-mail da Mentez ainda não está configurado: nada é enviado até preencher <a href="/comunicacao">Integrações → WhatsApp e e-mail</a>.</p>` : ''}
      <section class="ref-kpis onb-kpis"><div class="card ref-kpi"><span>Situação</span><b>${c.enabled ? 'Ligada' : 'Desligada'}</b></div><div class="card ref-kpi"><span>Enviados (30 dias)</span><b>${st.sent30}</b></div>
        <div class="card ref-kpi"><span>Clínicas acompanhadas</span><b>${st.clinics}</b></div><div class="card ref-kpi"><span>Com erro</span><b>${st.errs}</b></div><div class="card ref-kpi"><span>Descadastrados</span><b>${st.optouts}</b></div></section>
      <form method="get" action="/campanha" class="card onb-clinic"><label class="fld"><span>Clínica usada na prévia e no teste</span>
        <select name="clinic" data-autosubmit>${tenants.map((t) => html`<option value="${t.id}" ${pick?.id === t.id ? raw('selected') : ''}>${t.name}</option>`)}</select></label>
        <noscript><button class="btn ghost btn-sm">Usar</button></noscript></form>
      <form method="post" action="/campanha">
        <section class="card form-grid"><h2 class="span2">Configuração</h2>
          <label class="check span2"><input type="checkbox" name="enabled" value="1" ${c.enabled ? raw('checked') : ''}> Campanha ligada (os e-mails saem sozinhos, das 8h às 20h, conferidos a cada hora)</label>
          <label class="fld"><span>Quem recebe os e-mails do teste</span><select name="to"><option value="admins" ${c.to === 'admins' ? raw('selected') : ''}>Administradores da clínica</option><option value="todos" ${c.to === 'todos' ? raw('selected') : ''}>Todos os usuários ativos da clínica</option></select></label>
          <p class="fld small muted" style="margin:0">Cada e-mail sai uma única vez para cada pessoa. Um e-mail atrasado mais de 2 dias (por exemplo, ao ligar a campanha) não é enviado, para não chegar fora de hora.</p>
          <label class="fld span2"><span>Canais de ajuda (entra no lugar de {canais})</span><textarea name="channels" rows="6" maxlength="2000">${c.channels}</textarea></label>
          <details class="span2 small"><summary>Variáveis que podem ser usadas nos textos</summary><ul class="onb-vars">${O.VARS.map(([k, d]) => html`<li><code>${k}</code> ${d}</li>`)}</ul></details>
        </section>
        <h2 style="margin:22px 0 8px">Sequência do teste grátis</h2>
        <p class="small muted" style="margin:0 0 10px">Prévia e teste com os dados de: <b>${pick ? pick.name : '—'}</b> (troque no seletor acima).</p>
        <div class="onb-steps">${steps.map(stepForm)}</div>
        <section class="card form-grid" id="indique"><h2 class="span2">Depois de assinar: Indique e ganhe</h2>
          <label class="check span2"><input type="checkbox" name="ref_enabled" value="1" ${c.ref.enabled ? raw('checked') : ''}> Enviar o convite de indicação aos administradores depois do 1º pagamento</label>
          ${!rc.enabled ? html`<p class="span2 flash warn">O programa de indicação está desligado em <a href="/indicacoes">Planos e cobrança → Indicações</a>: o convite não sai enquanto ele estiver desligado.</p>` : ''}
          <label class="fld"><span>Dias depois do 1º pagamento</span><input type="number" name="ref_delay" value="${c.ref.delayDays}" min="0" max="30"></label><span></span>
          <label class="fld span2"><span>Assunto</span><input name="ref_subject" value="${c.ref.subject}" maxlength="160"></label>
          <label class="fld span2"><span>Texto</span><textarea name="ref_body" rows="14" maxlength="6000">${c.ref.body}</textarea></label>
          <label class="fld"><span>Botão (texto)</span><input name="ref_button" value="${c.ref.button}" maxlength="60"></label>
          <label class="fld"><span>Botão (link)</span><input name="ref_url" value="${c.ref.url}" maxlength="300"></label>
          <div class="span2"><p class="small muted" style="margin:0 0 6px">Regras que entram hoje no lugar de <code>{regras_indicacao}</code> (lidas de <a href="/indicacoes">Indicações</a> na hora do envio):</p><pre class="onb-pre">${O.rulesText(rc)}</pre></div>
          <div class="span2 actions"><a class="btn ghost btn-sm" href="/campanha/previa?step=${O.REF_KEY}${cq}" target="_blank" rel="noopener">Ver prévia</a>
            <button class="btn ghost btn-sm" formaction="/campanha/teste?step=${O.REF_KEY}${cq}" ${ready ? '' : raw('disabled')}>Enviar teste para mim</button></div>
        </section>
        <div class="actions" style="margin:16px 0"><button class="btn">Salvar campanha</button>
          <button class="btn ghost" formaction="/campanha/padrao" data-confirm="Voltar todos os textos para o padrão da Mentez?">Restaurar textos padrão</button></div>
      </form>
      <section class="card flush"><h2 class="pad">Últimos envios</h2>${hist.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Clínica</th><th>E-mail</th><th>Para</th><th>Quando</th><th>Situação</th></tr></thead><tbody>
        ${hist.map((h) => html`<tr><td>${h.tenant_id ? html`<a href="/clinicas/${h.tenant_id}">${h.name || h.tenant_id}</a>` : '—'}</td><td>${STEP_L(c, h.step)}</td><td>${h.email}</td><td>${brDateTime(h.sent_at)}</td>
          <td>${h.status === 'enviado' ? html`<span class="badge b-realizada">Enviado</span>` : html`<span class="badge b-cancelada" title="${h.error || ''}">Erro</span>`}</td></tr>`)}</tbody></table></div>` : html`<p class="pad muted">Nenhum e-mail enviado ainda.</p>`}</section>`));
  });
  handle.post('/campanha', need, async (req, res) => {
    const r = await O.saveConfig(req.body);
    if (r.error) return res.flash(r.error, 'err').redirect('/campanha');
    await log(req, 'campanha-boas-vindas', null, req.body.enabled ? 'ligada' : 'desligada');
    res.flash('Campanha salva.').redirect('/campanha');
  });
  handle.post('/campanha/padrao', need, async (req, res) => { await O.resetTexts(); await log(req, 'campanha-textos-padrao'); res.flash('Textos padrão restaurados.').redirect('/campanha'); });
  handle.get('/campanha/previa', need, async (req, res) => {
    const c = await O.config(); const s = stepOf(c, String(req.query.step || '')); const t = await sampleTenant(req.query.clinic);
    if (!s || !t) return res.status(404).send('E-mail ou clínica não encontrados.');
    const u = (await O.recipients(t, 'admins'))[0] || { name: t.ownerName || '', email: t.ownerEmail || 'exemplo@clinica.com.br' };
    const m = await O.render(s, t, u, c.channels);
    res.set('Cache-Control', 'no-store').send(PC.mailHtml(m.body, m.button, { unsubUrl: O.unsubUrl(u.email || 'exemplo@clinica.com.br') })
      .replace(/<body([^>]*)>/, `<body$1><div style="max-width:560px;margin:0 auto 10px;font-size:13px;color:#4F5E74">Prévia para <b>${esc(t.name)}</b> · Assunto: <b>${esc(m.subject)}</b></div>`));
  });
  handle.post('/campanha/teste', need, async (req, res) => {
    const c = await O.config(); const s = stepOf(c, String(req.query.step || '')); const t = await sampleTenant(req.query.clinic || req.body.clinic);
    if (!s || !t) return res.flash('E-mail ou clínica não encontrados.', 'err').redirect('/campanha');
    if (!req.admin?.email) return res.flash('Seu usuário do Painel não tem e-mail.', 'err').redirect('/campanha');
    try { await O.sendTest(s, t, req.admin.email, c.channels); await log(req, 'campanha-teste', t.id, s.key); res.flash(`Teste enviado para ${req.admin.email} (com os dados de ${t.name}). Lembre de salvar se mudou algum texto.`); } catch (e) { res.flash(`Não enviou: ${e.message}`, 'err'); }
    res.redirect(`/campanha?clinic=${t.id}`);
  });
}
