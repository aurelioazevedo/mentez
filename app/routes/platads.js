// Painel → Anúncios no Google: contas de anúncio da própria Mentez (Mentez e Bem-Estar Mental), conversões importadas
// pelo servidor (cadastro, assinatura, perfil, destaque, contato e agendamento) e a origem dos cadastros.
import crypto from 'node:crypto';
import { html, raw, money, brDateTime } from '../lib/html.js';
import { send, str } from '../lib/router.js';
import * as T from '../lib/tenancy.js';
import * as G from '../lib/google.js';
import * as GAA from '../lib/gadsapi.js';
import * as PA from '../lib/platads.js';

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
      <section class="card"><h2>Como a origem é registrada</h2>
        <ul class="pads-how">
          <li><b>Anúncios do Google:</b> deixe a <b>marcação automática</b> ligada (o sistema liga ao configurar as conversões). O clique chega com o identificador do Google e fica guardado por 90 dias no navegador.</li>
          <li><b>Mentez:</b> o site mentez.com.br leva a origem até o cadastro do teste grátis. Conversões: cadastro, 1º pagamento (com o valor) e 2ª mensalidade.</li>
          <li><b>Bem-Estar Mental:</b> profissional que cria perfil ou assina destaque, e paciente que clica em WhatsApp ou Agendar num perfil.</li>
          <li><b>Outros links</b> (Instagram, e-mail…): use parâmetros UTM (ex.: <code>?utm_source=instagram&amp;utm_campaign=lancamento</code>); aparecem em “Cadastros por origem”, mas só cliques em anúncios do Google viram conversão no Google.</li>
          <li>Conversões são enviadas a cada hora. Cliques com mais de 90 dias não entram mais.</li>
        </ul></section>`));
  });

  async function brandCard(b, ready, plat) {
    const c = await PA.configOf(b).catch(() => ({}));
    const name = PA.BRANDS[b]; const defs = PA.CONVS[b];
    const head = html`<div class="pads-h"><h2>${name}</h2>${GAA.connected(c) && c.customerId ? chip(['realizada', c.test ? 'Conectada · conta de teste' : 'Conectada']) : GAA.connected(c) ? chip(['agendada', 'Escolha a conta']) : chip(['cancelada', 'Não conectada'])}</div>`;
    if (!ready) return html`<section class="card pads-card">${head}<p class="muted">Disponível depois de configurar a credencial e o token.</p></section>`;
    if (!c.refresh_enc || c.error) return html`<section class="card pads-card">${head}
      ${c.error ? html`<p class="flash err">${c.error}</p>` : ''}
      <p class="muted small">Entre com a conta Google que administra a conta de anúncio de ${name} (pode ser a mesma para as duas marcas).</p>
      <p><a class="btn" href="/anuncios/${b}/conectar">Conectar conta Google</a></p></section>`;
    if (!c.customerId) {
      let accs = []; let err = '';
      try { accs = (await GAA.asPlatform(b, () => GAA.listAccounts())).filter((a) => !a.manager && !a.error && GAA.usable(a)); } catch (e) { err = e.message; }
      const other = b === 'mentez' ? 'bem' : 'mentez'; const oc = await PA.configOf(other).catch(() => ({}));
      return html`<section class="card pads-card">${head}<p class="small muted">Conta Google: ${c.email || '—'}</p>
        ${err ? html`<p class="flash err">${err}</p>` : ''}
        ${accs.length ? html`<form method="post" action="/anuncios/${b}/conta" class="stack">
          <fieldset class="pads-accs"><legend>Conta de anúncio de ${name}</legend>${accs.map((a) => html`<label class="check"><input type="radio" name="id" value="${a.id}" required ${oc.customerId === a.id ? raw('disabled') : ''}> <span><b>${a.name}</b> <small class="muted">${GAA.fmtId(a.id)}${a.test ? ' · teste' : ''}${a.via ? ` · pela administradora ${GAA.fmtId(a.via)}` : ''}${oc.customerId === a.id ? ` · já usada em ${PA.BRANDS[other]}` : ''}</small></span></label>`)}</fieldset>
          <div class="actions"><button class="btn">Usar esta conta</button></div></form>`
          : !err ? html`<p class="muted">Nenhuma conta de anúncio encontrada nesta conta Google. Crie em ads.google.com (de preferência dentro da conta de administrador da Mentez) e recarregue esta página.</p>` : ''}
        <form method="post" action="/anuncios/${b}/desconectar"><button class="btn ghost danger-text" data-confirm="Desconectar a conta Google de ${name}?">Desconectar</button></form></section>`;
    }
    const st = await PA.stats(b, 30); const rec = await PA.recent(b, 15); const orig = await PA.originSummary(b, 30);
    const convOk = c.conv && Object.keys(defs).every((k) => c.conv[k]);
    return html`<section class="card pads-card">${head}
      <p class="small muted">Conta de anúncio: <b>${c.customerName || ''}</b> ${GAA.fmtId(c.customerId)} · Google: ${c.email || '—'}</p>
      ${convOk ? html`<p class="small">${chip(['realizada', 'Conversões configuradas'])} <span class="muted">em ${brDateTime(new Date(Date.parse(c.convAt) - 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 16))}</span></p>`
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
}
