// Painel → Anúncios no Google: contas de anúncio da própria Mentez (Mentez e Bem-Estar Mental), conversões importadas
// pelo servidor (cadastro, assinatura, perfil, destaque, contato e agendamento) e a origem dos cadastros.
import crypto from 'node:crypto';
import express from 'express';
import { html, raw, money, brDateTime } from '../lib/html.js';
import { send, str } from '../lib/router.js';
import * as T from '../lib/tenancy.js';
import * as G from '../lib/google.js';
import * as GAA from '../lib/gadsapi.js';
import * as PA from '../lib/platads.js';
import * as Dash from '../lib/platadsdash.js';
import * as Alerts from '../lib/platalerts.js';
import * as Comm from '../lib/platcomm.js';
import * as Img from '../lib/platadsimg.js';

const DEST = {
  mentez: [['Site', 'https://mentez.com.br/'], ['Preços', 'https://mentez.com.br/precos/'], ['Recursos', 'https://mentez.com.br/recursos/'], ['Teste grátis (cadastro)', `https://app.${T.baseDomain()}/criar-conta`]],
  bem: [['Início (pacientes)', 'https://bemestarmental.com.br/'], ['Busca de psicólogos', 'https://bemestarmental.com.br/psicologos'], ['Para profissionais', 'https://bemestarmental.com.br/para-profissionais'], ['Cadastro de profissional', 'https://bemestarmental.com.br/cadastro']],
};
const nonceKey = 'plat_ads_nonce';
// “state” do login do Google assinado com a chave da plataforma (o das clínicas usa a chave de cada clínica)
const skey = () => crypto.createHash('sha256').update(`mentez-pads|${process.env.MENTEZ_MASTER_KEY || ''}`).digest();
const mac = (b) => crypto.createHmac('sha256', skey()).update(b).digest('base64url');
function makeState(o) { const b = `pads.${Buffer.from(JSON.stringify(o)).toString('base64url')}`; return `${b}.${mac(b)}`; }
export function readState(st) {
  const m = /^(pads\.[A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(st || '')); if (!m) return null;
  const good = mac(m[1]); if (good.length !== m[2].length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(m[2]))) return null;
  try { const o = JSON.parse(Buffer.from(m[1].slice(5), 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
}
export const isPadsState = (st) => String(st || '').startsWith('pads.');
const chip = ([c, l]) => html`<span class="badge b-${c}">${l}</span>`;

// Retorno do login do Google (chamado pelo /google/retorno central antes de repassar às clínicas).
// O cookie do Painel não vem nesse retorno (SameSite=Strict): vale o “state” assinado + o código único guardado ao clicar em Conectar.
export async function oauthReturn(req, res) {
  const st = readState(req.query.state);
  const m = st && PA.BRANDS[st.brand] ? [null, st.brand, String(st.admin)] : null;
  const saved = await T.pone('SELECT v FROM platform_settings WHERE k = ?', [nonceKey]).then((r) => JSON.parse(r?.v || 'null')).catch(() => null);
  await T.pq('DELETE FROM platform_settings WHERE k = ?', [nonceKey]).catch(() => {});
  const back = (msg, ok = false) => res.redirect(`/anuncios?${ok ? 'ok' : 'erro'}=${encodeURIComponent(msg)}`);
  if (!m || !saved || saved.n !== st.n || saved.brand !== m[1] || Date.now() - saved.at > 15 * 60e3) return back('O retorno do Google não conferiu (link vencido ou aberto em outra aba). Clique em Conectar de novo.');
  if (req.query.error) return back(req.query.error === 'access_denied' ? 'A conexão foi cancelada no Google.' : `O Google respondeu: ${str(req.query.error, 80)}`);
  try {
    const email = await GAA.asPlatform(m[1], () => GAA.connect(req, String(req.query.code || '')));
    await T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', [`admin:${m[2]}`, 'anuncios-conectar', null, `${m[1]} · ${email || ''}`]).catch(() => {});
    return back(`Conta Google conectada (${PA.BRANDS[m[1]]}${email ? ` · ${email}` : ''}). Agora escolha a conta de anúncio.`, true);
  } catch (e) { return back(e.message); }
}

export function mount(handle, { layout, need, log }) {
  handle.get('/anuncios', need, async (req, res) => {
    const plat = await GAA.platConfig(true).catch(() => null); const cred = await G.centralConfig(true).catch(() => null);
    const ready = !!(plat?.devToken && cred);
    const cards = [];
    for (const b of Object.keys(PA.BRANDS)) cards.push(await brandCard(b, ready, plat));
    const flash = req.query.ok ? html`<p class="flash ok">${str(req.query.ok, 300)}</p>` : req.query.erro ? html`<p class="flash err">${str(req.query.erro, 400)}</p>` : '';
    send(res, layout(req, 'Anúncios no Google', html`<header class="ph"><div><p class="eyebrow">Marketing da Mentez</p><h1>Anúncios no Google</h1>
      <p class="muted">Contas de anúncio da própria Mentez: uma para o sistema (psicólogos e clínicas) e outra para o portal Bem-Estar Mental (pacientes e profissionais). O sistema registra de qual anúncio veio cada cadastro e envia as conversões ao Google sozinho, para as campanhas otimizarem por resultado.</p></div></header>
      ${flash}
      ${!ready ? html`<p class="flash warn">Falta configurar ${!cred ? html`a <a href="/google">credencial do Google da Mentez</a>` : ''}${!cred && !plat?.devToken ? ' e ' : ''}${!plat?.devToken ? html`o <a href="/google">token de desenvolvedor do Google Ads</a>` : ''}.</p>` : ''}
      ${ready && !plat.basic ? html`<p class="flash warn">O token de desenvolvedor está marcado como <b>acesso de teste</b> em <a href="/google">Google</a>: só funciona com contas de teste. Para anunciar de verdade, o Google precisa aprovar o acesso Básico.</p>` : ''}
      <div class="pads-grid">${cards}</div>
      ${await alertsCard()}
      <section class="card"><h2>Como a origem é registrada</h2>
        <ul class="pads-how">
          <li><b>Anúncios do Google:</b> deixe a <b>marcação automática</b> ligada (o sistema liga ao configurar as conversões). O clique chega com o identificador do Google e fica guardado por 90 dias no navegador.</li>
          <li><b>Mentez:</b> o site mentez.com.br leva a origem até o cadastro do teste grátis. Conversões: cadastro, 1º pagamento (com o valor) e 2ª mensalidade.</li>
          <li><b>Bem-Estar Mental:</b> profissional que cria perfil ou assina destaque, e paciente que clica em WhatsApp ou Agendar num perfil.</li>
          <li><b>Outros links</b> (Instagram, e-mail…): use parâmetros UTM (ex.: <code>?utm_source=instagram&amp;utm_campaign=lancamento</code>); aparecem em “Cadastros por origem”, mas só cliques em anúncios do Google viram conversão no Google.</li>
          <li>Conversões são enviadas a cada hora. Cliques com mais de 90 dias não entram mais.</li>
        </ul></section>`));
  });

  const typeTabs = (b, cur) => html`<nav class="tabs pads-types" aria-label="Tipo de campanha">${[['search', 'Pesquisa', `/anuncios/${b}/nova`], ['pmax', 'Performance Max', `/anuncios/${b}/nova-pmax`], ['video', 'Vídeo no YouTube', `/anuncios/${b}/nova-video`]].map(([k, l, u]) => html`<a href="${u}" class="${k === cur ? 'on' : ''}">${l}</a>`)}</nav>`;
  // passo a passo de cada marca (n = passo atual) e botões de campanhas/painel sempre visíveis
  const steps = (b, n) => html`<ol class="pads-steps">${['Conectar a conta Google', 'Escolher a conta de anúncio', 'Criar as conversões', 'Criar campanhas e acompanhar o painel'].map((t, i) => html`<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'now' : ''}">${t}</li>`)}</ol>
    ${n < 4 ? html`<p class="actions pads-locked"><span class="btn disabled" aria-disabled="true">Campanhas de ${PA.BRANDS[b]}</span><span class="btn ghost disabled" aria-disabled="true">Painel completo</span></p><p class="muted small">Campanhas e painel liberam depois de escolher a conta de anúncio.</p>` : ''}`;
  // ---------- alertas no WhatsApp ----------
  async function alertsCard() {
    const c = await Alerts.config(); const log = await Alerts.recentLog(10);
    const wa = await Comm.waStatus().catch(() => ({ state: 'indisponivel' }));
    const fmt = (n) => { const d = String(n); return d.length === 13 ? `(${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}` : d.length === 12 ? `(${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}` : d; };
    const ST = { enviado: ['realizada', 'enviado'], parcial: ['agendada', 'parcial'], erro: ['cancelada', 'erro'] };
    return html`<section class="card pads-alerts" id="alertas"><div class="pads-h"><h2>Alertas no WhatsApp</h2>${c.on ? chip(['realizada', 'Ligados']) : chip(['cancelada', 'Desligados'])}</div>
      <p class="muted small">O sistema confere os anúncios a cada hora e manda aviso pelo WhatsApp da Mentez (e notificação no celular de quem ativou “Alertas dos anúncios”). Cada alerta é enviado uma vez; entre 21h e 7h nada é enviado e os avisos saem na manhã seguinte.</p>
      ${wa.state !== 'open' ? html`<p class="flash warn">O WhatsApp da Mentez não está conectado: os alertas só saem depois de conectar em <a href="/comunicacao">WhatsApp e e-mail</a>.</p>` : ''}
      <form method="post" action="/anuncios/alertas" class="form-grid">
        <label class="fld check span2"><input type="checkbox" name="on" value="1" ${c.on ? raw('checked') : ''}><span><b>Ligar os alertas</b></span></label>
        <label class="fld"><span>Números que recebem <small class="muted">(um por linha, até 5)</small></span><textarea name="phones" rows="3" placeholder="62 99999-0000">${c.phones.map(fmt).join('\n')}</textarea></label>
        <fieldset class="fld pads-accs"><legend>Marcas</legend>${Object.entries(PA.BRANDS).map(([k, n]) => html`<label class="check"><input type="checkbox" name="b_${k}" value="1" ${c.brands[k] ? raw('checked') : ''}> <span>${n}</span></label>`)}</fieldset>
        <fieldset class="fld span2 pads-accs"><legend>O que avisar</legend>${Object.entries(Alerts.KINDS).map(([k, x]) => html`<label class="check"><input type="checkbox" name="k_${k}" value="1" ${c.kinds[k] ? raw('checked') : ''}> <span><b>${x.label}</b> <small class="muted">· ${x.hint}</small></span></label>`)}</fieldset>
        <div class="actions span2"><button class="btn">Salvar alertas</button><button class="btn ghost" formaction="/anuncios/alertas/teste" data-confirm="Enviar agora uma mensagem de teste e o resumo da semana para os números salvos?">Enviar teste</button></div>
      </form>
      <p class="muted small">O alerta de gasto fora do ritmo usa a <b>verba do mês</b> definida no Painel completo de cada marca.</p>
      ${log.length ? html`<details class="pads-rec"><summary>Últimos alertas</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Marca</th><th>Alerta</th><th>Situação</th></tr></thead><tbody>
        ${log.map((r) => html`<tr><td>${brDateTime(r.created_at)}</td><td>${PA.BRANDS[r.brand] || r.brand}</td><td>${Alerts.KINDS[r.kind]?.label || (r.kind === 'teste' ? 'Teste' : r.kind)}<br><small class="muted">${String(r.text || '').replace(/\*/g, '').split('\n')[0]}</small></td><td>${chip(ST[r.status] || ['agendada', r.status])}${r.error ? html`<br><small class="muted">${r.error}</small>` : ''}</td></tr>`)}
      </tbody></table></div></details>` : ''}
    </section>`;
  }
  handle.post('/anuncios/alertas', need, async (req, res) => {
    try { const c = await Alerts.saveConfig(req.body || {}); await log(req, 'anuncios-alertas', null, `${c.on ? 'ligados' : 'desligados'} · ${c.phones.length} número(s)`); res.redirect(`/anuncios?ok=${encodeURIComponent(c.on ? 'Alertas salvos e ligados.' : 'Alertas salvos (desligados).')}#alertas`); }
    catch (e) { res.redirect(`/anuncios?erro=${encodeURIComponent(e.message)}#alertas`); }
  });
  handle.post('/anuncios/alertas/teste', need, async (req, res) => {
    try { await Alerts.saveConfig(req.body || {}); await Alerts.test(); await log(req, 'anuncios-alertas-teste', null, ''); res.redirect(`/anuncios?ok=${encodeURIComponent('Teste enviado. Confira o WhatsApp e a lista “Últimos alertas”.')}#alertas`); }
    catch (e) { res.redirect(`/anuncios?erro=${encodeURIComponent(e.message)}#alertas`); }
  });

  async function brandCard(b, ready, plat) {
    const c = await PA.configOf(b).catch(() => ({}));
    const name = PA.BRANDS[b]; const defs = PA.CONVS[b];
    const head = html`<div class="pads-h"><h2>${name}</h2>${GAA.connected(c) && c.customerId ? chip(['realizada', c.test ? 'Conectada · conta de teste' : 'Conectada']) : GAA.connected(c) ? chip(['agendada', 'Escolha a conta']) : chip(['cancelada', 'Não conectada'])}</div>`;
    if (!ready) return html`<section class="card pads-card">${head}<p class="muted">Disponível depois de configurar a credencial e o token.</p></section>`;
    if (!c.refresh_enc || c.error) return html`<section class="card pads-card">${head}
      ${c.error ? html`<p class="flash err">${c.error}</p>` : ''}
      <p class="muted small">Entre com a conta Google que administra a conta de anúncio de ${name} (pode ser a mesma para as duas marcas).</p>
      <p><a class="btn" href="/anuncios/${b}/conectar">Conectar conta Google</a></p>${steps(b, 1)}</section>`;
    if (!c.customerId) {
      let accs = []; let err = '';
      let all = [];
      try { all = await GAA.asPlatform(b, () => GAA.listAccounts()); } catch (e) { err = e.message; }
      accs = all.filter((a) => !a.manager && !a.error && GAA.usable(a));
      const blocked = all.filter((a) => a.error); const mgrs = all.filter((a) => a.manager && !a.error);
      const why = (e) => (/DEVELOPER_TOKEN|developer token|test account|not approved|only approved for use with test|modo de teste|contas de teste/i.test(e) ? (plat?.basic ? 'o Google recusou o token de desenvolvedor' : 'conta real: o token está em acesso de teste') : /PERMISSION|not have permission|USER_PERMISSION/i.test(e) ? 'esta conta Google não tem permissão nela' : /CUSTOMER_NOT_ENABLED|not enabled|deactivated/i.test(e) ? 'conta desativada ou com cadastro incompleto' : e.slice(0, 140));
      const other = b === 'mentez' ? 'bem' : 'mentez'; const oc = await PA.configOf(other).catch(() => ({}));
      return html`<section class="card pads-card">${head}<p class="small muted">Conta Google: ${c.email || '—'}</p>
        ${err ? html`<p class="flash err">${err}</p>` : ''}
        ${accs.length ? html`<form method="post" action="/anuncios/${b}/conta" class="stack">
          <fieldset class="pads-accs"><legend>Conta de anúncio de ${name}</legend>${accs.map((a) => html`<label class="check"><input type="radio" name="id" value="${a.id}" required ${oc.customerId === a.id ? raw('disabled') : ''}> <span><b>${a.name}</b> <small class="muted">${GAA.fmtId(a.id)}${a.test ? ' · teste' : ''}${a.via ? ` · pela administradora ${GAA.fmtId(a.via)}` : ''}${oc.customerId === a.id ? ` · já usada em ${PA.BRANDS[other]}` : ''}</small></span></label>`)}</fieldset>
          <div class="actions"><button class="btn">Usar esta conta</button></div></form>`
          : !err ? html`${blocked.length ? ''
              : html`<p class="muted">Nenhuma conta de anúncio encontrada nesta conta Google${mgrs.length ? ` (só ${mgrs.length === 1 ? 'a conta de administrador' : 'contas de administrador'} ${mgrs.map((m) => GAA.fmtId(m.id)).join(', ')}, sem contas comuns dentro)` : ''}. Crie a conta de anúncio em ads.google.com (de preferência dentro da conta de administrador da Mentez) e recarregue esta página.</p>`}
            <p><a class="btn ghost btn-sm" href="/anuncios">Procurar contas de novo</a></p>` : ''}
        ${blocked.length && !err ? html`<div class="flash warn"><b>${blocked.length === 1 ? 'Achei 1 conta de anúncio, mas o Google não liberou o acesso:' : `Achei ${blocked.length} contas de anúncio, mas o Google não liberou o acesso:`}</b>
              <ul class="pads-blocked">${blocked.map((a) => html`<li>${GAA.fmtId(a.id)} · ${why(a.error)}</li>`)}</ul>
              ${!plat?.basic ? html`<p class="small">Com o token em <b>acesso de teste</b>, o Google só deixa usar contas de teste. Para usar estas contas, peça o <b>acesso Básico</b>: no Google Ads, entre na conta de administrador (MCC) da Mentez → <b>Administrador → Central de API</b> → solicitar acesso Básico. A aprovação costuma levar de 1 a 5 dias úteis; depois, marque “O Google aprovou o acesso básico” em <a href="/google">Google</a> e recarregue esta página.</p>` : ''}</div>` : ''}
        ${steps(b, 2)}
        <form method="post" action="/anuncios/${b}/desconectar"><button class="btn ghost danger-text" data-confirm="Desconectar a conta Google de ${name}?">Desconectar</button></form></section>`;
    }
    const st = await PA.stats(b, 30); const rec = await PA.recent(b, 15); const orig = await PA.originSummary(b, 30);
    const convOk = c.conv && Object.keys(defs).every((k) => c.conv[k]);
    return html`<section class="card pads-card">${head}
      <p class="small muted">Conta de anúncio: <b>${c.customerName || ''}</b> ${GAA.fmtId(c.customerId)} · Google: ${c.email || '—'}</p>
      ${convOk ? html`<p class="small">${chip(['realizada', 'Conversões configuradas'])} ${Number.isFinite(Date.parse(c.convAt)) ? html`<span class="muted">em ${brDateTime(new Date(Date.parse(c.convAt) - 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 16))}</span>` : ''}</p>`
        : html`<p class="flash warn">Falta criar as conversões no Google Ads. Isso também liga a marcação automática dos cliques.</p>`}
      <form method="post" action="/anuncios/${b}/conversoes" class="inline"><button class="btn ${convOk ? 'ghost' : ''}">${convOk ? 'Conferir conversões' : 'Criar conversões no Google Ads'}</button></form>
      <h3>Conversões (30 dias)</h3>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Conversão</th><th class="num">Enviadas</th><th class="num">Aguardando</th><th class="num">Recusadas</th><th class="num">Valor</th></tr></thead><tbody>
        ${Object.entries(defs).map(([k, d]) => { const x = st[k] || {}; return html`<tr><td>${d.label}${!d.primary ? html` <small class="muted">(só acompanhamento)</small>` : ''}</td><td class="num">${x.enviada || 0}</td><td class="num">${(x.pendente || 0) + (x.sem_conta || 0)}</td><td class="num">${(x.erro || 0) + (x.expirada || 0)}</td><td class="num">${x.value ? money(x.value) : '—'}</td></tr>`; })}
      </tbody></table></div>
      <h3>Cadastros por origem (30 dias)</h3>
      ${orig.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Origem · campanha</th><th class="num">Cadastros</th><th class="num">De anúncio</th><th class="num">${b === 'mentez' ? 'Assinantes' : 'Com destaque'}</th></tr></thead><tbody>
        ${orig.map((o) => html`<tr><td>${o.label}</td><td class="num">${o.n}</td><td class="num">${o.click}</td><td class="num">${o.paid}</td></tr>`)}</tbody></table></div>`
        : html`<p class="muted small">Nenhum cadastro com origem registrada nos últimos 30 dias.</p>`}
      ${rec.length ? html`<details class="pads-rec"><summary>Últimas conversões</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Conversão</th><th>Campanha</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>
        ${rec.map((r) => html`<tr><td>${brDateTime(r.conv_at)}</td><td>${defs[r.kind]?.label || r.kind}</td><td>${r.campaign || '—'}</td><td class="num">${Number(r.value) ? money(r.value) : '—'}</td><td>${chip(PA.CSTATUS[r.status] || ['agendada', r.status])}${r.error ? html`<br><small class="muted">${r.error}</small>` : ''}</td></tr>`)}</tbody></table></div></details>` : ''}
      <details class="pads-rec"><summary>Endereços para usar nos anúncios</summary><ul class="pads-dest">${DEST[b].map(([l, u]) => html`<li><b>${l}:</b> <code>${u}</code></li>`)}</ul>
        <p class="muted small">Qualquer página do site ou do portal funciona: o identificador do clique é guardado ao chegar.</p></details>
      <p class="actions"><a class="btn" href="/anuncios/${b}/campanhas">Campanhas de ${name}</a><a class="btn ghost" href="/anuncios/${b}/painel">Painel completo</a></p>
      ${convOk ? '' : html`<p class="muted small">Dá para criar campanhas já; sem as conversões, o Google não sabe quais cliques viraram ${b === 'mentez' ? 'cadastro' : 'perfil ou contato'}.</p>`}
      <div class="actions"><form method="post" action="/anuncios/${b}/enviar" class="inline"><button class="btn ghost">Enviar conversões agora</button></form>
        <form method="post" action="/anuncios/${b}/trocar" class="inline"><button class="btn ghost">Trocar conta de anúncio</button></form>
        <form method="post" action="/anuncios/${b}/desconectar" class="inline"><button class="btn ghost danger-text" data-confirm="Desconectar ${name}? As conversões ficam guardadas e são enviadas quando reconectar (até 90 dias do clique).">Desconectar</button></form></div>
    </section>`;
  }

  const brandOk = (req, res) => { const b = req.params.b; if (!PA.BRANDS[b]) { res.redirect('/anuncios'); return null; } return b; };
  const back = (res, msg, ok = true) => res.redirect(`/anuncios?${ok ? 'ok' : 'erro'}=${encodeURIComponent(msg)}`);
  handle.get('/anuncios/:b/conectar', need, async (req, res) => {
    const b = brandOk(req, res); if (!b) return;
    const n = crypto.randomBytes(12).toString('hex');
    const url = await GAA.asPlatform(b, () => GAA.authUrl(req, '', makeState({ brand: b, admin: req.admin.id, n, exp: Date.now() + 15 * 60e3 })));
    if (!url) return back(res, 'Configure a credencial do Google da Mentez primeiro.', false);
    await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [nonceKey, JSON.stringify({ n, brand: b, at: Date.now() })]);
    res.redirect(url);
  });
  handle.post('/anuncios/:b/conta', need, async (req, res) => {
    const b = brandOk(req, res); if (!b) return;
    try {
      const other = b === 'mentez' ? 'bem' : 'mentez';
      if ((await PA.configOf(other)).customerId === String(req.body.id || '').replace(/\D/g, '')) throw new Error(`Esta conta já é usada em ${PA.BRANDS[other]}. Use uma conta de anúncio para cada marca.`);
      const a = await GAA.asPlatform(b, () => GAA.chooseAccount(req.body.id));
      await log(req, 'anuncios-conta', null, `${b} · ${a.id}`);
      back(res, `${PA.BRANDS[b]}: conta ${a.name} escolhida. Agora crie as conversões.`);
    } catch (e) { back(res, e.message, false); }
  });
  handle.post('/anuncios/:b/conversoes', need, async (req, res) => {
    const b = brandOk(req, res); if (!b) return;
    try {
      const r = await PA.setupConversions(b);
      await log(req, 'anuncios-conversoes', null, b);
      back(res, `${PA.BRANDS[b]}: ${r.created ? `${r.created} conversão(ões) criada(s) no Google Ads` : 'conversões conferidas'}${r.tagging ? '; marcação automática ligada' : ''}. As do Google aceitam envios cerca de 6 horas depois de criadas.`);
    } catch (e) { back(res, e.message, false); }
  });
  handle.post('/anuncios/:b/enviar', need, async (req, res) => {
    const b = brandOk(req, res); if (!b) return;
    try { const r = await PA.upload(b); back(res, r.skipped ? 'Conecte a conta e crie as conversões primeiro.' : `${r.sent} enviada(s)${r.failed ? `, ${r.failed} recusada(s) ou para tentar de novo` : ''}.`, !r.skipped); } catch (e) { back(res, e.message, false); }
  });
  handle.post('/anuncios/:b/trocar', need, async (req, res) => {
    const b = brandOk(req, res); if (!b) return;
    await GAA.asPlatform(b, () => GAA.saveConfig({ customerId: null, customerName: null, loginId: '', conv: null, convAt: null }));
    await log(req, 'anuncios-trocar-conta', null, b); res.redirect('/anuncios');
  });
  handle.post('/anuncios/:b/desconectar', need, async (req, res) => {
    const b = brandOk(req, res); if (!b) return;
    await GAA.asPlatform(b, () => GAA.disconnect()).catch(() => {});
    await log(req, 'anuncios-desconectar', null, b); back(res, `${PA.BRANDS[b]} desconectada.`);
  });

  // ---------- Etapa 2: campanhas ----------
  const pre = (b) => async (req, res, next) => {
    if (!PA.BRANDS[b]) return res.redirect('/anuncios');
    const c = await PA.configOf(b).catch(() => ({}));
    if (!GAA.connected(c) || !c.customerId) return back(res, `Conecte a conta de anúncio de ${PA.BRANDS[b]} primeiro.`, false);
    req.adsCfg = c; next();
  };
  const withBrand = (fn) => async (req, res) => { const b = req.params.b; if (!PA.BRANDS[b]) return res.redirect('/anuncios'); return pre(b)(req, res, () => fn(req, res, b)); };
  const BRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const nf = (v) => Number(v || 0).toLocaleString('pt-BR');
  const crumbs = (b, t) => html`<p class="eyebrow"><a href="/anuncios">Anúncios no Google</a> · <a href="/anuncios/${b}/campanhas">${PA.BRANDS[b]}</a></p><h1>${t}</h1>`;
  const cBack = (res, b, msg, ok = true) => res.redirect(`/anuncios/${b}/campanhas?${ok ? 'ok' : 'erro'}=${encodeURIComponent(msg)}`);

  handle.get('/anuncios/:b/campanhas', need, withBrand(async (req, res, b) => {
    const days = [7, 30, 90].includes(Number(req.query.d)) ? Number(req.query.d) : 30;
    let camps = []; let err = '';
    try { camps = await GAA.asPlatform(b, () => GAA.campaigns(days)); } catch (e) { err = e.message; }
    const st = await PA.stats(b, days);
    const tot = camps.reduce((o, x) => ({ cost: o.cost + x.cost, clicks: o.clicks + x.clicks, impr: o.impr + x.impressions, conv: o.conv + x.conversions }), { cost: 0, clicks: 0, impr: 0, conv: 0 });
    const prim = Object.entries(PA.CONVS[b]).filter(([, d]) => d.primary).reduce((n, [k]) => n + (st[k]?.enviada || 0) + (st[k]?.pendente || 0), 0);
    const flash = req.query.ok ? html`<p class="flash ok">${str(req.query.ok, 300)}</p>` : req.query.erro ? html`<p class="flash err">${str(req.query.erro, 400)}</p>` : '';
    send(res, layout(req, `Campanhas · ${PA.BRANDS[b]}`, html`<header class="ph"><div>${crumbs(b, `Campanhas · ${PA.BRANDS[b]}`)}
        <p class="muted">Conta ${req.adsCfg.customerName || ''} ${GAA.fmtId(req.adsCfg.customerId)}${req.adsCfg.test ? ' · conta de teste' : ''}. Campanhas novas nascem pausadas: revise e ative quando quiser começar a gastar.</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/anuncios/${b}/painel">Painel completo</a><a class="btn" href="/anuncios/${b}/nova">Nova campanha</a></div></header>
      ${flash}${err ? html`<p class="flash err">${err}</p>` : ''}
      <nav class="tabs">${[7, 30, 90].map((d) => html`<a href="?d=${d}" class="${d === days ? 'on' : ''}">${d} dias</a>`)}</nav>
      <section class="af-tiles"><div class="af-tile"><small>Investimento</small><b>${BRL(tot.cost)}</b><span>${days} dias</span></div>
        <div class="af-tile"><small>Cliques</small><b>${nf(tot.clicks)}</b><span>${nf(tot.impr)} impressões</span></div>
        <div class="af-tile"><small>Custo por clique</small><b>${tot.clicks ? BRL(tot.cost / tot.clicks) : '—'}</b><span>média</span></div>
        <div class="af-tile hi"><small>Conversões (Google)</small><b>${nf(Math.round(tot.conv * 10) / 10)}</b><span>${prim} registradas pelo sistema</span></div></section>
      <section class="card flush">${camps.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Campanha</th><th>Situação</th><th class="num">Orçamento/dia</th><th class="num">Impressões</th><th class="num">Cliques</th><th class="num">Custo</th><th class="num">Conversões</th><th class="num">Custo/conv.</th><th></th></tr></thead><tbody>
        ${camps.map((x) => html`<tr><td class="pads-name"><b>${x.name}</b>${x.type && x.type !== 'SEARCH' ? html` <span class="badge pads-type">${GAA.TYPES[x.type] || x.type.toLowerCase()}</span>` : ''}</td>
          <td><span class="badge b-${x.status === 'ENABLED' ? 'realizada' : 'cancelada'}">${GAA.STATUS[x.status] || x.status}</span></td>
          <td class="num"><form method="post" action="/anuncios/${b}/campanhas/${x.id}/orcamento" class="inline pads-bud"><input name="daily" inputmode="decimal" value="${String(x.budget.toFixed(2)).replace('.', ',')}" aria-label="Orçamento diário de ${x.name}"><button class="chip" data-confirm="Mudar o orçamento diário de “${x.name}”?">OK</button></form></td>
          <td class="num">${nf(x.impressions)}</td><td class="num">${nf(x.clicks)}</td><td class="num">${BRL(x.cost)}</td><td class="num">${nf(Math.round(x.conversions * 10) / 10)}</td><td class="num">${x.conversions ? BRL(x.cost / x.conversions) : '—'}</td>
          <td class="pads-act">${!x.type || x.type === 'SEARCH' ? html`<a class="btn ghost btn-sm" href="/anuncios/${b}/campanhas/${x.id}">Editar</a>` : html`<a class="btn ghost btn-sm" href="https://ads.google.com/" target="_blank" rel="noopener" title="Textos, imagens e vídeo desta campanha são editados no Google Ads">Editar no Google Ads</a>`}
            <form method="post" action="/anuncios/${b}/campanhas/${x.id}/situacao" class="inline"><input type="hidden" name="status" value="${x.status === 'ENABLED' ? 'PAUSED' : 'ENABLED'}"><button class="btn btn-sm ${x.status === 'ENABLED' ? 'ghost' : ''}" data-confirm="${x.status === 'ENABLED' ? `Pausar “${x.name}”? Os anúncios param de aparecer.` : `Ativar “${x.name}”? Os anúncios passam a aparecer e a gastar até ${BRL(x.budget)} por dia.`}">${x.status === 'ENABLED' ? 'Pausar' : 'Ativar'}</button></form></td></tr>`)}
        </tbody></table></div>` : html`<p class="pad muted">${err ? '' : 'Nenhuma campanha ainda. Clique em “Nova campanha”.'}</p>`}</section>`));
  }));

  // formulário (nova e editar). v = valores atuais; gen = resultado da IA
  async function campForm(req, res, b, { id = null, v = {}, gen = null, err = '' } = {}) {
    const aud = PA.AUDIENCES[b][v.aud] ? v.aud : Object.keys(PA.AUDIENCES[b])[0]; const A = PA.AUDIENCES[b][aud];
    const lines = (x) => (Array.isArray(x) ? x : String(x || '').split(/\n/)).map((t) => String(t).trim()).filter(Boolean).join('\n');
    const val = { name: v.name || A.name, daily: v.daily || '30', finalUrl: v.finalUrl || A.url, path1: v.path1 || '', path2: v.path2 || '', bidding: v.bidding || 'cliques',
      keywords: gen ? gen.keywords : v.keywords, negatives: gen ? gen.negatives : v.negatives, headlines: gen ? gen.headlines : v.headlines, descriptions: gen ? gen.descriptions : v.descriptions };
    let geo = v.geoList; if (!geo) { try { geo = JSON.parse(v.geoJson || 'null'); } catch { geo = null; } }
    if (!geo || !geo.length) geo = [PA.BRASIL];
    const dest = DEST[b]; const act = id ? `/anuncios/${b}/campanhas/${id}` : `/anuncios/${b}/nova`;
    send(res, layout(req, id ? 'Editar campanha' : 'Nova campanha', html`<header class="ph"><div>${crumbs(b, id ? 'Editar campanha' : 'Nova campanha')}
        <p class="muted">${id ? 'Ao salvar, só o que mudou é enviado ao Google, de uma vez. Anúncio alterado volta para a revisão do Google (até 1 dia útil).' : 'Pesquisa: o anúncio de texto aparece para quem pesquisa no Google. A campanha é criada pausada, com 1 grupo de anúncios, palavras-chave em correspondência de frase e 1 anúncio responsivo.'}</p></div></header>
      ${!id ? typeTabs(b, 'search') : ''}
      ${err ? html`<p class="flash err">${err}</p>` : ''}
      <form method="post" action="${act}" class="card form-grid pads-form">
        ${!id ? html`<div class="span2 pads-aud" role="radiogroup" aria-label="Público"><b class="pads-aud-t">Público</b>${Object.entries(PA.AUDIENCES[b]).map(([k, a]) => html`<label class="check"><input type="radio" name="aud" value="${k}" ${k === aud ? raw('checked') : ''}> <span>${a.label}</span></label>`)}
          <button class="btn ghost btn-sm" formaction="/anuncios/${b}/nova/publico" formnovalidate>Aplicar público</button></div>` : html`<input type="hidden" name="aud" value="${aud}">`}
        <label class="fld span2"><span>Nome da campanha</span><input name="name" required maxlength="120" value="${val.name}"></label>
        <label class="fld"><span>Orçamento diário (R$)</span><input name="daily" required inputmode="decimal" value="${String(val.daily).replace('.', ',')}"></label>
        <label class="fld"><span>Lance</span><select name="bidding"><option value="cliques" ${val.bidding !== 'conversoes' ? raw('selected') : ''}>Maximizar cliques (para começar)</option><option value="conversoes" ${val.bidding === 'conversoes' ? raw('selected') : ''}>Maximizar conversões (com histórico)</option></select></label>
        <label class="fld span2"><span>Página de destino</span><input name="finalUrl" required type="url" value="${val.finalUrl}" list="pads-dest-${b}"><datalist id="pads-dest-${b}">${dest.map(([l, u]) => html`<option value="${u}">${l}</option>`)}</datalist><small class="muted">Só endereços de ${b === 'mentez' ? 'mentez.com.br' : 'bemestarmental.com.br'}.</small></label>
        <div class="fld span2 gads-geo" data-gads-geo data-geo-url="/anuncios/${b}/locais" data-geo-init="${JSON.stringify(geo)}"><span>Onde anunciar</span><input type="search" placeholder="Digite um estado ou cidade e escolha (ou mantenha Brasil)" data-geo-q autocomplete="off" aria-label="Buscar cidade ou região"><ul class="gads-geo-list" data-geo-list></ul><div class="gads-geo-sel" data-geo-sel></div><textarea name="geo" hidden data-geo-val></textarea><input type="hidden" name="geoJson" value="${JSON.stringify(geo)}" data-geo-json></div>
        <section class="span2 pads-ai"><b>Assistente de IA</b> <span class="muted small">Gera palavras-chave, negativas, 15 títulos e 4 descrições para o público e a página escolhidos. Você revisa antes de criar.</span>
          <label class="fld"><span>Observações para a IA <small class="muted">(opcional)</small></span><input name="extra" maxlength="400" value="${v.extra || ''}" placeholder="Ex.: destacar o Zelo no WhatsApp; foco em clínicas com vários profissionais"></label>
          <button class="btn ghost" formaction="/anuncios/${b}/ia${id ? `?id=${id}` : ''}" formnovalidate>${gen || val.headlines ? 'Gerar de novo com IA' : 'Gerar textos com IA'}</button>
          ${gen?.tips?.length ? html`<ul class="small muted">${gen.tips.map((t) => html`<li>${t}</li>`)}</ul>` : ''}</section>
        <label class="fld"><span>Palavras-chave <small class="muted">(uma por linha)</small></span><textarea name="keywords" rows="10" required>${lines(val.keywords)}</textarea></label>
        <label class="fld"><span>Palavras negativas <small class="muted">(uma por linha)</small></span><textarea name="negatives" rows="10">${lines(val.negatives)}</textarea></label>
        <label class="fld"><span>Títulos <small class="muted">(3 a 15, até 30 caracteres)</small></span><textarea name="headlines" rows="12" required data-max="30">${lines(val.headlines)}</textarea></label>
        <label class="fld"><span>Descrições <small class="muted">(2 a 4, até 90 caracteres)</small></span><textarea name="descriptions" rows="12" required data-max="90">${lines(val.descriptions)}</textarea></label>
        <label class="fld"><span>Caminho exibido 1 <small class="muted">(opcional)</small></span><input name="path1" maxlength="15" value="${val.path1}"></label>
        <label class="fld"><span>Caminho exibido 2 <small class="muted">(opcional)</small></span><input name="path2" maxlength="15" value="${val.path2}"></label>
        <div class="actions span2"><button class="btn">${id ? 'Salvar no Google Ads' : 'Criar campanha (pausada)'}</button><a class="btn ghost" href="/anuncios/${b}/campanhas">Cancelar</a></div>
      </form>`));
  }
  const geoOf = (body) => { try { const j = JSON.parse(body.geoJson || '[]'); const ids = String(body.geo || '').split(/\n/).map((x) => x.trim()).filter(Boolean); return ids.length ? ids.map((x) => j.find((g) => String(g.id) === x) || { id: x, name: `Local ${x}` }) : j; } catch { return null; } };
  const checkUrl = (b, u) => { if (!PA.okUrl(b, u)) throw new Error(`A página de destino precisa ser de ${b === 'mentez' ? 'mentez.com.br' : 'bemestarmental.com.br'}.`); };

  handle.get('/anuncios/:b/nova', need, withBrand((req, res, b) => campForm(req, res, b, { v: { aud: req.query.aud } })));
  handle.post('/anuncios/:b/nova/publico', need, withBrand((req, res, b) => { const a = PA.AUDIENCES[b][req.body.aud]; return campForm(req, res, b, { v: { ...req.body, aud: req.body.aud, name: a?.name, finalUrl: a?.url, geoList: geoOf(req.body) } }); }));
  handle.post('/anuncios/:b/ia', need, withBrand(async (req, res, b) => {
    const id = /^\d+$/.test(String(req.query.id || '')) ? req.query.id : null;
    const v = { ...req.body, geoList: geoOf(req.body) };
    const g = await PA.generateAds(b, req.body.aud, { finalUrl: req.body.finalUrl, extra: req.body.extra }).catch((e) => ({ ok: false, error: e.message }));
    return campForm(req, res, b, { id, v, gen: g.ok ? g : null, err: g.ok ? '' : g.error });
  }));
  handle.post('/anuncios/:b/nova', need, withBrand(async (req, res, b) => {
    try {
      checkUrl(b, req.body.finalUrl);
      const o = await GAA.asPlatform(b, () => GAA.createCampaign(req.body));
      await log(req, 'anuncios-campanha-criar', null, `${b} · ${o.id} ${o.name}`);
      cBack(res, b, `Campanha “${o.name}” criada pausada. Revise e clique em Ativar quando quiser começar.`);
    } catch (e) { campForm(req, res, b, { v: { ...req.body, geoList: geoOf(req.body) }, err: e.message }); }
  }));
  handle.get('/anuncios/:b/campanhas/:id', need, withBrand(async (req, res, b) => {
    try {
      const c = await GAA.asPlatform(b, () => GAA.campaignDetail(req.params.id));
      if (!c.editable) return cBack(res, b, c.groups ? `“${c.name}” tem ${c.groups} grupos e ${c.ads} anúncios: edite pelo Google Ads.` : `“${c.name}” é Performance Max ou vídeo: textos, imagens e vídeo são editados no Google Ads. Orçamento e pausa funcionam aqui.`, false);
      const aud = Object.entries(PA.AUDIENCES[b]).find(([, a]) => c.name.startsWith(a.name))?.[0];
      return campForm(req, res, b, { id: c.id, v: { aud, name: c.name, daily: c.daily.toFixed(2), finalUrl: c.finalUrl, path1: c.path1, path2: c.path2, bidding: /CONVERSION/.test(c.bidding) ? 'conversoes' : 'cliques',
        keywords: c.keywords.map((k) => k.text), negatives: c.negatives.map((k) => k.text), headlines: c.headlines, descriptions: c.descriptions, geoList: c.geo.map((g) => ({ id: g.geo, name: g.name })) } });
    } catch (e) { cBack(res, b, e.message, false); }
  }));
  handle.post('/anuncios/:b/campanhas/:id', need, withBrand(async (req, res, b) => {
    try {
      checkUrl(b, req.body.finalUrl);
      const o = await GAA.asPlatform(b, () => GAA.updateCampaign(req.params.id, req.body));
      await log(req, 'anuncios-campanha-editar', null, `${b} · ${o.id} ${o.name}`);
      cBack(res, b, o.changes ? `Campanha “${o.name}” atualizada no Google Ads.` : 'Nada mudou na campanha.');
    } catch (e) { campForm(req, res, b, { id: req.params.id, v: { ...req.body, geoList: geoOf(req.body) }, err: e.message }); }
  }));
  handle.post('/anuncios/:b/campanhas/:id/situacao', need, withBrand(async (req, res, b) => {
    try {
      const s = req.body.status === 'ENABLED' ? 'ENABLED' : 'PAUSED';
      await GAA.asPlatform(b, () => GAA.setStatus(req.params.id, s));
      await log(req, 'anuncios-campanha-situacao', null, `${b} · ${req.params.id} ${s}`);
      cBack(res, b, s === 'ENABLED' ? 'Campanha ativada.' : 'Campanha pausada.');
    } catch (e) { cBack(res, b, e.message, false); }
  }));
  handle.post('/anuncios/:b/campanhas/:id/orcamento', need, withBrand(async (req, res, b) => {
    try {
      await GAA.asPlatform(b, () => GAA.setBudget(req.params.id, req.body.daily));
      await log(req, 'anuncios-campanha-orcamento', null, `${b} · ${req.params.id} ${str(req.body.daily, 20)}`);
      cBack(res, b, 'Orçamento atualizado.');
    } catch (e) { cBack(res, b, e.message, false); }
  }));
  handle.get('/anuncios/:b/locais', need, withBrand(async (req, res, b) => {
    try { res.json({ ok: true, items: await GAA.asPlatform(b, () => GAA.geoSuggest(req.query.q)) }); } catch (e) { res.json({ ok: false, error: e.message }); }
  }));


  // ---------- Etapa 4: painel completo ----------
  const pctf = (v) => `${(Number(v || 0) * 100).toFixed(1).replace('.', ',')}%`;
  const LEVEL = { alta: 'Importante', media: 'Sugestão', baixa: 'Ajuste fino', info: 'Para saber' };
  const QL = { BELOW_AVERAGE: ['abaixo', 'b-falta'], AVERAGE: ['na média', ''], ABOVE_AVERAGE: ['acima', 'b-realizada'] };
  const qb = (v) => (QL[v] ? html`<span class="badge ${QL[v][1]}">${QL[v][0]}</span>` : html`<span class="muted">—</span>`);
  const mname = (m) => { const [y, mm] = m.split('-'); return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(mm) - 1]}/${y.slice(2)}`; };
  const recBtn = (b, x) => {
    const a = x.action; if (!a) return '';
    if (a.kind === 'link') return html`<a class="btn btn-sm" href="${a.href}">${a.label}</a>`;
    if (a.kind === 'edit') return html`<a class="btn ghost btn-sm" href="/anuncios/${b}/campanhas/${a.id}">${a.label}</a>`;
    const hid = Object.entries({ kind: a.kind, id: a.id, res: a.res, term: a.term, daily: a.daily }).filter(([, v]) => v != null).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`);
    return html`<form method="post" action="/anuncios/${b}/painel/acao" class="inline">${hid}<button class="btn btn-sm" data-confirm="${a.confirm || 'Confirmar?'}">${a.label}</button></form>`;
  };

  handle.get('/anuncios/:b/painel', need, withBrand(async (req, res, b) => {
    const days = [7, 30, 90].includes(Number(req.query.d)) ? Number(req.query.d) : 30;
    let d; let err = '';
    try { d = await Dash.dashboard(b, days); } catch (e) { err = e.message; }
    const M = Dash.MODEL[b]; const name = PA.BRANDS[b];
    const flash = req.query.ok ? html`<p class="flash ok">${str(req.query.ok, 300)}</p>` : req.query.erro ? html`<p class="flash err">${str(req.query.erro, 400)}</p>` : '';
    const head = html`<header class="ph"><div>${crumbs(b, `Painel · ${name}`)}
        <p class="muted">Custo, cliques e qualidade vêm do Google Ads; ${b === 'mentez' ? 'cadastros, assinaturas e receita' : 'perfis, contatos de pacientes e destaques'} vêm do sistema (só quem chegou por clique em anúncio).</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/anuncios/${b}/campanhas">Campanhas</a></div></header>
      ${flash}<nav class="tabs">${[7, 30, 90].map((n) => html`<a href="?d=${n}" class="${n === days ? 'on' : ''}">${n} dias</a>`)}</nav>`;
    if (err) return send(res, layout(req, `Painel · ${name}`, html`${head}<p class="flash err">${err}</p>`));
    const t = d.totals; const u = d.unit; const pc = d.pacing;
    const ratioCls = u.ratio == null ? '' : u.ratio >= 3 ? 'good' : u.ratio >= 1 ? 'warn' : 'bad';
    const fmax = Math.max(1, ...d.funnel.slice(1).map(([, v]) => v));
    const pmax = Math.max(1, pc.goal, pc.projected);
    send(res, layout(req, `Painel · ${name}`, html`${head}
      <section class="af-tiles pdash-kpis">
        <div class="af-tile"><small>Investimento</small><b>${BRL(t.cost)}</b><span>${nf(t.impressions)} impressões</span></div>
        <div class="af-tile"><small>Cliques</small><b>${nf(t.clicks)}</b><span>${t.clicks ? `${BRL(t.cost / t.clicks)} por clique · ${pctf(t.clicks / (t.impressions || 1))}` : '—'}</span></div>
        <div class="af-tile"><small>${M.leadName}</small><b>${nf(t.leads)}</b><span>${t.leads ? `${BRL(t.cost / t.leads)} cada` : 'nenhum no período'}</span></div>
        <div class="af-tile"><small>${M.buyName}</small><b>${nf(t.pats)}</b><span>${u.cac != null ? `CAC ${BRL(u.cac)}` : 'CAC aparece com o 1º cliente'}</span></div>
        <div class="af-tile hi pdash-ratio ${ratioCls}"><small>LTV/CAC</small><b>${u.ratio != null ? u.ratio.toFixed(1).replace('.', ',') : '—'}</b><span>${u.ratio != null ? (u.ratio >= 3 ? 'saudável (3 ou mais)' : u.ratio >= 1 ? 'paga, mas abaixo de 3' : 'custa mais do que rende') : `LTV estimado ${BRL(u.ltv)}`}</span></div>
      </section>
      ${d.partial ? html`<p class="muted small">Parte dos detalhes não veio do Google agora; os números principais estão completos.</p>` : ''}

      <div class="pdash-grid">
        <section class="card"><h2>Funil</h2><p class="muted small">Últimos ${d.days} dias. A porcentagem compara com a etapa anterior${b === 'bem' ? ' (pacientes e profissionais comparados aos cliques)' : ''}.</p>
          <ol class="pdash-funnel">${d.funnel.map(([l, v], i) => { const prev = i === 0 ? null : (b === 'bem' && i >= 2 && i <= 4) ? d.funnel[1][1] : d.funnel[i - 1][1];
            return html`<li><div class="pf-top"><span>${l}</span><b>${nf(v)}</b>${prev ? html`<small>${pctf(v / prev)}</small>` : ''}</div>${i ? html`<div class="pf-bar"><i style="width:${Math.max(2, Math.round((v / fmax) * 100))}%"></i></div>` : ''}</li>`; })}</ol></section>

        <section class="card"><h2>Ritmo do mês</h2>
          <p class="muted small">Dia ${pc.day} de ${pc.dim}. Projeção = gasto até agora + orçamentos ativos (${BRL(pc.dailyOn)}/dia) até o fim do mês.</p>
          <div class="pdash-pace"><div><small>Gasto no mês</small><b>${BRL(pc.spent)}</b></div><div><small>Projeção</small><b>${BRL(pc.projected)}</b></div><div><small>Verba do mês</small><b>${pc.goal ? BRL(pc.goal) : '—'}</b></div></div>
          <div class="pdash-pbar" role="img" aria-label="Gasto ${BRL(pc.spent)}, projeção ${BRL(pc.projected)}${pc.goal ? `, verba ${BRL(pc.goal)}` : ''}"><i class="sp" style="width:${Math.round((pc.spent / pmax) * 100)}%"></i><i class="pj ${pc.goal && pc.projected > pc.goal * 1.05 ? 'over' : ''}" style="width:${Math.round((Math.max(0, pc.projected - pc.spent) / pmax) * 100)}%"></i>${pc.goal ? html`<b class="gl" style="left:${Math.round((pc.goal / pmax) * 100)}%"></b>` : ''}</div>
          <form method="post" action="/anuncios/${b}/painel/metas" class="pdash-goal"><label class="fld"><span>Verba do mês (R$)</span><input name="monthBudget" inputmode="decimal" value="${pc.goal ? String(pc.goal).replace('.', ',') : ''}" placeholder="ex.: 1500"></label>
            <label class="fld"><span>Permanência média (meses)</span><input name="lifeMonths" inputmode="numeric" value="${d.goals.lifeMonths || ''}" placeholder="automático"></label><button class="btn ghost btn-sm">Salvar</button></form>
        </section>
      </div>

      <section class="card"><h2>Recomendações</h2><p class="muted small">Regras explicadas e conservadoras. Nada muda sozinho: você decide em cada uma.</p>
        ${d.recs.length ? html`<ul class="gads-recs">${d.recs.map((x) => html`<li class="rec-${x.level}"><div><span class="rec-lv">${LEVEL[x.level]}</span><b>${x.title}</b><p class="small">${x.text}</p></div><div class="rec-act">${recBtn(b, x)}</div></li>`)}</ul>` : html`<p class="muted">Nenhuma recomendação agora.</p>`}
      </section>

      <section class="card"><h2>Quanto vale um cliente</h2>
        <div class="pdash-unit">
          <div><small>Receita média por mês</small><b>${BRL(u.arpa)}</b><span>${u.arpaFrom}</span></div>
          <div><small>Permanência</small><b>${u.life.toFixed(1).replace('.', ',').replace(',0', '')} meses</b><span>${u.lifeFrom}</span></div>
          <div><small>LTV (receita ao longo do tempo)</small><b>${BRL(u.ltv)}</b><span>receita × permanência</span></div>
          <div><small>CAC (custo por cliente)</small><b>${u.cac != null ? BRL(u.cac) : '—'}</b><span>investimento ÷ ${M.buyName.toLowerCase()} no período</span></div>
          <div><small>Retorno do investimento</small><b>${u.payback != null ? `${u.payback.toFixed(1).replace('.', ',')} meses` : '—'}</b><span>tempo para o cliente pagar o CAC</span></div>
        </div><p class="muted small">LTV considera a receita, sem descontar impostos e custos. Para usar outra permanência, preencha “Permanência média” em Ritmo do mês.</p>
      </section>

      <section class="card flush"><div class="pad"><h2>Coortes por mês de cadastro</h2><p class="muted small">Quem chegou por clique em anúncio, agrupado pelo mês em que se cadastrou${b === 'bem' ? ' (profissionais)' : ''}. O retorno compara a receita já recebida dessas pessoas com o investimento daquele mês.</p></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mês</th><th class="num">Cadastros</th><th class="num">Pagaram</th><th class="num">Conversão</th><th class="num">Ativos hoje</th><th class="num">Investido no mês</th><th class="num">CAC</th><th class="num">Receita até hoje</th><th class="num">Retorno</th></tr></thead><tbody>
        ${d.cohorts.slice().reverse().map((c) => html`<tr><td>${mname(c.month)}</td><td class="num">${nf(c.n)}</td><td class="num">${nf(c.paid)}</td><td class="num">${c.n ? pctf(c.paid / c.n) : '—'}</td><td class="num">${nf(c.active)}</td><td class="num">${BRL(c.cost)}</td><td class="num">${c.cac != null ? BRL(c.cac) : '—'}</td><td class="num">${BRL(c.rev)}</td><td class="num">${c.roi != null ? html`<span class="${c.roi >= 1 ? 'pdash-pos' : ''}">${pctf(c.roi)}</span>` : '—'}</td></tr>`)}
        </tbody></table></div></section>

      <section class="card flush"><div class="pad"><h2>Campanhas</h2></div>
        ${d.campaigns.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Campanha</th><th class="num">Investido</th><th class="num">Cliques</th><th class="num">CTR</th><th class="num">${M.leadName}</th><th class="num">Custo por ${M.words.lead}</th><th class="num">${M.buyName}</th><th class="num">CAC</th><th class="num">Aparece em</th><th class="num">Ritmo no mês</th></tr></thead><tbody>
          ${d.campaigns.map((c) => html`<tr><td class="pads-name"><a href="/anuncios/${b}/campanhas/${c.id}">${c.name}</a>${c.status !== 'ENABLED' ? html` <small class="muted">· ${GAA.STATUS[c.status] || c.status}</small>` : ''}</td>
            <td class="num">${BRL(c.cost)}</td><td class="num">${nf(c.clicks)}</td><td class="num">${pctf(c.ctr)}</td><td class="num">${nf(c.leads)}</td><td class="num">${c.leads ? BRL(c.cost / c.leads) : '—'}</td><td class="num">${nf(c.pats)}</td><td class="num">${c.pats ? BRL(c.cost / c.pats) : '—'}</td><td class="num">${c.is ? pctf(c.is) : '—'}</td><td class="num">${c.pace != null ? pctf(c.pace) : '—'}</td></tr>`)}
        </tbody></table></div>` : html`<p class="pad muted">Nenhuma campanha.</p>`}
        <p class="pad muted small">“Aparece em” é a parcela das buscas elegíveis em que o anúncio apareceu. “Ritmo no mês” é o gasto do mês dividido pelo orçamento diário × dias corridos.</p></section>

      <section class="card flush"><div class="pad"><h2>Índice de qualidade</h2><p class="muted small">Nota do Google de 1 a 10 por palavra-chave. Nota baixa encarece o clique. Aparece depois de algumas buscas.</p></div>
        ${d.quality.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Palavra-chave</th><th>Campanha</th><th class="num">Nota</th><th>Chance de clique</th><th>Anúncio</th><th>Página</th><th></th></tr></thead><tbody>
          ${d.quality.slice(0, 50).map((k) => html`<tr><td>${k.text}${k.status === 'PAUSED' ? html` <small class="muted">(pausada)</small>` : ''}</td><td>${k.campaignName}</td><td class="num"><b class="pdash-qs ${k.qs == null ? '' : k.qs <= 4 ? 'bad' : k.qs >= 7 ? 'good' : 'warn'}">${k.qs ?? '—'}</b></td><td>${qb(k.ctr)}</td><td>${qb(k.ad)}</td><td>${qb(k.lp)}</td>
            <td>${k.status === 'ENABLED' ? html`<form method="post" action="/anuncios/${b}/painel/acao" class="inline"><input type="hidden" name="kind" value="pause-kw"><input type="hidden" name="res" value="${k.res}"><button class="btn ghost btn-sm" data-confirm="Pausar a palavra-chave “${k.text}”?">Pausar</button></form>` : ''}</td></tr>`)}
        </tbody></table></div>` : html`<p class="pad muted small">Sem palavras-chave avaliadas ainda.</p>`}</section>

      <section class="card flush"><div class="pad"><h2>O que as pessoas pesquisaram</h2><p class="muted small">Buscas reais que mostraram o anúncio. O que não tem relação com ${M.words.badWhat} (ex.: ${M.words.bad}) deve virar palavra negativa.</p></div>
        ${d.terms.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Busca</th><th>Campanha</th><th class="num">Cliques</th><th class="num">Investido</th><th class="num">Conversões</th><th></th></tr></thead><tbody>
          ${d.terms.slice(0, 60).map((x) => html`<tr><td>${x.term}</td><td>${x.campaignName}</td><td class="num">${nf(x.clicks)}</td><td class="num">${BRL(x.cost)}</td><td class="num">${nf(Math.round(x.conversions * 10) / 10)}</td>
            <td>${x.status === 'EXCLUDED' ? html`<small class="muted">negativada</small>` : x.status === 'ADDED' ? html`<small class="muted">é palavra-chave</small>` : html`<form method="post" action="/anuncios/${b}/painel/acao" class="inline"><input type="hidden" name="kind" value="neg"><input type="hidden" name="id" value="${x.campaign}"><input type="hidden" name="term" value="${x.term}"><button class="btn ghost btn-sm" data-confirm="Adicionar “${x.term}” como palavra negativa em “${x.campaignName}”?">Negativar</button></form>`}</td></tr>`)}
        </tbody></table></div>` : html`<p class="pad muted small">Sem buscas registradas no período.</p>`}</section>

      ${d.assets.length ? html`<section class="card"><h2>Títulos e descrições</h2><p class="muted small">Avaliação do Google para cada texto do anúncio responsivo.</p>
        <ul class="gads-assets">${d.assets.map((x) => html`<li><span class="badge ${x.label === 'BEST' ? 'b-realizada' : x.label === 'LOW' ? 'b-falta' : ''}">${({ BEST: 'Ótimo', GOOD: 'Bom', LOW: 'Baixo', LEARNING: 'Aprendendo', PENDING: 'Aguardando', UNKNOWN: 'Sem dados' })[x.label] || 'Sem dados'}</span> ${x.text} <small class="muted">${x.field === 'HEADLINE' ? 'título' : 'descrição'}</small></li>`)}</ul></section>` : ''}
    `));
  }));
  const dBack = (res, b, msg, ok = true) => res.redirect(`/anuncios/${b}/painel?${ok ? 'ok' : 'erro'}=${encodeURIComponent(msg)}`);
  handle.post('/anuncios/:b/painel/acao', need, withBrand(async (req, res, b) => {
    const x = req.body || {};
    try {
      if (x.kind === 'pause-kw') { await GAA.asPlatform(b, () => GAA.pauseKeyword(x.res)); await log(req, 'anuncios-palavra-pausar', null, `${b} · ${str(x.res, 120)}`); return dBack(res, b, 'Palavra-chave pausada.'); }
      if (x.kind === 'neg') { const t = await GAA.asPlatform(b, () => GAA.addNegative(x.id, x.term)); await log(req, 'anuncios-negativa', null, `${b} · ${x.id} ${t}`); return dBack(res, b, `“${t}” virou palavra negativa.`); }
      if (x.kind === 'pause-camp') { await GAA.asPlatform(b, () => GAA.setStatus(x.id, 'PAUSED')); await log(req, 'anuncios-campanha-situacao', null, `${b} · ${x.id} PAUSED`); return dBack(res, b, 'Campanha pausada.'); }
      if (x.kind === 'budget') { await GAA.asPlatform(b, () => GAA.setBudget(x.id, x.daily)); await log(req, 'anuncios-campanha-orcamento', null, `${b} · ${x.id} ${str(x.daily, 20)}`); return dBack(res, b, 'Orçamento atualizado.'); }
      dBack(res, b, 'Ação desconhecida.', false);
    } catch (e) { dBack(res, b, e.message, false); }
  }));
  handle.post('/anuncios/:b/painel/metas', need, withBrand(async (req, res, b) => {
    const num = (v) => { const s = String(v ?? '').trim(); if (!s) return 0; const n = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : NaN; };
    const mb = num(req.body.monthBudget); const lm = num(req.body.lifeMonths);
    if (Number.isNaN(mb) || mb > 1e6) return dBack(res, b, 'Verba do mês inválida.', false);
    if (Number.isNaN(lm) || lm > 120) return dBack(res, b, 'Permanência entre 1 e 120 meses (ou vazio para automático).', false);
    await GAA.asPlatform(b, () => GAA.saveConfig({ goals: { monthBudget: Math.round(mb * 100) / 100, lifeMonths: Math.round(lm * 10) / 10 } }));
    await log(req, 'anuncios-metas', null, `${b} · verba ${mb} · permanência ${lm || 'auto'}`);
    dBack(res, b, 'Metas salvas.');
  }));


  // ---------- Etapa 5: Performance Max e vídeo no YouTube ----------
  const KIND = { pmax: 'Performance Max', video: 'Vídeo no YouTube' };
  const lineOf = (x) => (Array.isArray(x) ? x : String(x || '').split(/\n/)).map((t) => String(t).trim()).filter(Boolean).join('\n');
  const idsOf = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).join(',').split(',').map(Number).filter(Boolean);

  async function richForm(req, res, b, kind, { v = {}, gen = null, err = '' } = {}) {
    const video = kind === 'video';
    const aud = PA.AUDIENCES[b][v.aud] ? v.aud : Object.keys(PA.AUDIENCES[b])[0]; const A = PA.AUDIENCES[b][aud];
    const val = { name: v.name || `${A.name} · ${video ? 'Vídeo' : 'PMax'}`, daily: v.daily || (video ? '30' : '50'), finalUrl: v.finalUrl || A.url, bidding: v.bidding || 'conversoes', video: v.video || '',
      businessName: gen?.businessName || v.businessName || PA.BRANDS[b], headlines: gen ? gen.headlines : v.headlines, longHeadlines: gen ? gen.longHeadlines : v.longHeadlines, descriptions: gen ? gen.descriptions : v.descriptions };
    let geo = v.geoList; if (!geo) { try { geo = JSON.parse(v.geoJson || 'null'); } catch { geo = null; } }
    if (!geo || !geo.length) geo = [PA.BRASIL];
    const imgs = await Img.list(b).catch(() => []);
    const chosen = new Set(idsOf(v.imgs)); const fresh = !v.imgs;
    const photos = new Map(); for (const i of imgs.filter((x) => x.kind !== 'logo')) { const g = photos.get(i.grp) || { label: i.label, ids: [] }; g.ids.push(i.id); g[i.kind] = i.id; photos.set(i.grp, g); }
    const logos = imgs.filter((x) => x.kind === 'logo');
    const isOn = (ids, def) => (fresh ? def : ids.some((x) => chosen.has(x)));
    const H = video ? 40 : 30; const act = `/anuncios/${b}/nova-${kind}`;
    send(res, layout(req, `Nova campanha · ${KIND[kind]}`, html`<header class="ph"><div>${crumbs(b, 'Nova campanha')}
        <p class="muted">${video ? 'Vídeo no YouTube: o seu vídeo aparece antes e durante vídeos, no Feed e no Shorts (e também no Discover e no Gmail). O vídeo precisa já estar publicado no YouTube (público ou não listado).' : 'Performance Max: o Google combina textos, imagens e (se tiver) vídeo e mostra o anúncio na Pesquisa, YouTube, Discover, Gmail, Maps e sites parceiros, buscando o melhor resultado.'} A campanha é criada pausada.</p></div></header>
      ${typeTabs(b, kind)}
      ${err ? html`<p class="flash err">${err}</p>` : ''}
      ${!video ? html`<p class="flash warn small">O Performance Max otimiza pelas conversões: só vale ativar com as conversões da marca criadas e chegando (cartão da marca em Anúncios no Google).</p>` : ''}
      <form method="post" action="${act}" class="card form-grid pads-form">
        <div class="span2 pads-aud" role="radiogroup" aria-label="Público"><b class="pads-aud-t">Público</b>${Object.entries(PA.AUDIENCES[b]).map(([k, a]) => html`<label class="check"><input type="radio" name="aud" value="${k}" ${k === aud ? raw('checked') : ''}> <span>${a.label}</span></label>`)}
          <button class="btn ghost btn-sm" formaction="${act}/publico" formnovalidate>Aplicar público</button></div>
        <label class="fld span2"><span>Nome da campanha</span><input name="name" required maxlength="120" value="${val.name}"></label>
        <label class="fld"><span>Orçamento diário (R$)</span><input name="daily" required inputmode="decimal" value="${String(val.daily).replace('.', ',')}"></label>
        <label class="fld"><span>Lance</span><select name="bidding">${(video ? [['conversoes', 'Maximizar conversões'], ['cliques', 'Maximizar cliques (para começar)']] : [['conversoes', 'Maximizar conversões'], ['valor', 'Maximizar valor das conversões (Mentez: assinaturas)']]).map(([k, l]) => html`<option value="${k}" ${val.bidding === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="fld span2"><span>Página de destino</span><input name="finalUrl" required type="url" value="${val.finalUrl}" list="pads-dest-${b}"><datalist id="pads-dest-${b}">${DEST[b].map(([l, u]) => html`<option value="${u}">${l}</option>`)}</datalist></label>
        <label class="fld span2"><span>Vídeo no YouTube ${video ? '' : html`<small class="muted">(opcional; sem vídeo, o Google pode montar um com as imagens)</small>`}</span><input name="video" ${video ? raw('required') : ''} value="${val.video}" placeholder="https://youtu.be/…"></label>
        <div class="fld span2 gads-geo" data-gads-geo data-geo-url="/anuncios/${b}/locais" data-geo-init="${JSON.stringify(geo)}"><span>Onde anunciar</span><input type="search" placeholder="Digite um estado ou cidade e escolha (ou mantenha Brasil)" data-geo-q autocomplete="off" aria-label="Buscar cidade ou região"><ul class="gads-geo-list" data-geo-list></ul><div class="gads-geo-sel" data-geo-sel></div><textarea name="geo" hidden data-geo-val></textarea><input type="hidden" name="geoJson" value="${JSON.stringify(geo)}" data-geo-json></div>
        <section class="span2 pads-ai"><b>Assistente de IA</b> <span class="muted small">Gera ${video ? '5 títulos (até 40 caracteres)' : '15 títulos (até 30 caracteres)'}, 5 títulos longos, 5 descrições e o nome da empresa. Você revisa antes de criar.</span>
          <label class="fld"><span>Observações para a IA <small class="muted">(opcional)</small></span><input name="extra" maxlength="400" value="${v.extra || ''}"></label>
          <button class="btn ghost" formaction="/anuncios/${b}/ia-${kind}" formnovalidate>${gen || val.headlines ? 'Gerar de novo com IA' : 'Gerar textos com IA'}</button>
          ${gen?.tips?.length ? html`<ul class="small muted">${gen.tips.map((t) => html`<li>${t}</li>`)}</ul>` : ''}</section>
        <label class="fld"><span>Títulos <small class="muted">(${video ? '1 a 5' : '3 a 15'}, até ${H} caracteres)</small></span><textarea name="headlines" rows="${video ? 6 : 12}" required data-max="${H}">${lineOf(val.headlines)}</textarea></label>
        <label class="fld"><span>Títulos longos <small class="muted">(1 a 5, até 90 caracteres)</small></span><textarea name="longHeadlines" rows="6" required data-max="90">${lineOf(val.longHeadlines)}</textarea></label>
        <label class="fld"><span>Descrições <small class="muted">(${video ? '1 a 5' : '2 a 5; uma com até 60'}, até 90 caracteres)</small></span><textarea name="descriptions" rows="6" required data-max="90">${lineOf(val.descriptions)}</textarea></label>
        <label class="fld"><span>Nome da empresa <small class="muted">(até 25 caracteres)</small></span><input name="businessName" required maxlength="25" value="${val.businessName}"></label>
        ${!video ? html`<fieldset class="fld span2 pads-imgs"><legend>Imagens <small class="muted">(cada foto vira uma versão horizontal e uma quadrada; escolha de 1 a 10)</small></legend>
          <div class="pads-igrid" data-pads-photos>${[...photos.entries()].map(([g, x], i) => html`<label class="pads-img"><input type="checkbox" name="imgs" value="${x.ids.join(',')}" ${isOn(x.ids, i < 5) ? raw('checked') : ''}><img src="/anuncios/${b}/imagens/${x.square || x.landscape}" alt="${x.label || 'Foto'}" loading="lazy"><span>${x.label || 'Foto'}</span></label>`)}</div>
          ${!photos.size ? html`<p class="muted small" data-pads-empty>Nenhuma foto ainda. Envie fotos de pessoas, do sistema ou do consultório (sem texto por cima), de preferência 1200×1200 ou maiores.</p>` : ''}
          <label class="btn ghost btn-sm">Enviar fotos<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden data-pads-upload="/anuncios/${b}/imagens" data-kind="foto" data-target="[data-pads-photos]"></label></fieldset>` : ''}
        <fieldset class="fld span2 pads-imgs"><legend>Logotipo</legend>
          <div class="pads-igrid" data-pads-logos>${logos.map((x, i) => html`<label class="pads-img logo"><input type="radio" name="logo" value="${x.id}" ${(fresh ? i === logos.length - 1 || x.grp === 'padrao' : idsOf(v.logo).includes(x.id)) ? raw('checked') : ''} required><img src="/anuncios/${b}/imagens/${x.id}" alt="${x.label || 'Logotipo'}" loading="lazy"><span>${x.label || 'Logotipo'}</span></label>`)}</div>
          <label class="btn ghost btn-sm">Enviar outro logotipo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden data-pads-upload="/anuncios/${b}/imagens" data-kind="logo" data-target="[data-pads-logos]"></label></fieldset>
        <div class="actions span2"><button class="btn">Criar campanha (pausada)</button><a class="btn ghost" href="/anuncios/${b}/campanhas">Cancelar</a></div>
      </form>`));
  }
  const richBody = (body) => ({ ...body, geoList: geoOf(body) });
  for (const kind of Object.keys(KIND)) {
    handle.get(`/anuncios/:b/nova-${kind}`, need, withBrand((req, res, b) => richForm(req, res, b, kind, { v: { aud: req.query.aud } })));
    handle.post(`/anuncios/:b/nova-${kind}/publico`, need, withBrand((req, res, b) => { const a = PA.AUDIENCES[b][req.body.aud]; return richForm(req, res, b, kind, { v: { ...richBody(req.body), name: a ? `${a.name} · ${kind === 'video' ? 'Vídeo' : 'PMax'}` : req.body.name, finalUrl: a?.url } }); }));
    handle.post(`/anuncios/:b/ia-${kind}`, need, withBrand(async (req, res, b) => {
      const g = await PA.generateAds(b, req.body.aud, { finalUrl: req.body.finalUrl, extra: req.body.extra, format: kind }).catch((e) => ({ ok: false, error: e.message }));
      return richForm(req, res, b, kind, { v: richBody(req.body), gen: g.ok ? g : null, err: g.ok ? '' : g.error });
    }));
    handle.post(`/anuncios/:b/nova-${kind}`, need, withBrand(async (req, res, b) => {
      try {
        checkUrl(b, req.body.finalUrl);
        const vid = GAA.youtubeId(req.body.video);
        if (vid) { const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null); if (r && (r.status === 401 || r.status === 403 || r.status === 404)) throw new Error('Não achei esse vídeo no YouTube, ou ele está privado. Use um vídeo público ou não listado.'); }
        const buf = await Img.buffers(b, [...idsOf(req.body.imgs), ...idsOf(req.body.logo)]);
        if (kind === 'pmax' && buf.landscape.length > 10) throw new Error('Escolha no máximo 10 fotos.');
        const o = await GAA.asPlatform(b, () => GAA.createRich(kind, req.body, buf));
        await log(req, `anuncios-campanha-criar-${kind}`, null, `${b} · ${o.id} ${o.name}`);
        cBack(res, b, `Campanha ${KIND[kind]} “${o.name}” criada pausada. Revise no Google Ads e clique em Ativar quando quiser começar.`);
      } catch (e) { richForm(req, res, b, kind, { v: richBody(req.body), err: e.message }); }
    }));
  }
  // imagens: envio (JSON com a imagem em base64), exibição e remoção
  handle.post('/anuncios/:b/imagens', express.json({ limit: '15mb' }), need, async (req, res) => {
    const b = req.params.b; if (!PA.BRANDS[b]) return res.status(404).json({ ok: false, error: 'Marca inválida.' });
    try {
      const items = await Img.add(b, req.body?.data, req.body?.kind === 'logo' ? 'logo' : 'foto', str(req.body?.label, 120));
      await log(req, 'anuncios-imagem', null, `${b} · ${items.map((x) => x.id).join(',')}`);
      res.json({ ok: true, items: items.map((x) => ({ ...x, url: `/anuncios/${b}/imagens/${x.id}` })) });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
  });
  handle.get('/anuncios/:b/imagens/:id', need, async (req, res) => {
    const r = PA.BRANDS[req.params.b] ? await Img.get(req.params.b, req.params.id) : null;
    if (!r) return res.status(404).end();
    res.set({ 'Content-Type': r.mime, 'Cache-Control': 'private, max-age=86400' }).send(Buffer.from(r.data));
  });

}
