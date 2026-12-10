// Painel → Integrações → Assinatura em nuvem: cadastro da Mentez como aplicação na Soluti (BirdID), na Valid (VIDaaS e certificado do CFM)
// e na Safeweb (SafeID). As clínicas passam a usar esse cadastro sem pedir credenciais próprias.
// Também o retorno central da certificadora (/assinatura/retorno no endereço da plataforma), que repassa para a clínica certa.
import { html, raw } from '../lib/html.js';
import { send } from '../lib/router.js';
import * as T from '../lib/tenancy.js';
import * as Cloud from '../lib/icpcloud.js';

const sel = (v) => (v ? raw('selected') : '');
const pubPage = (title, body) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#F5F7FC;font-family:Helvetica,Arial,sans-serif;color:#0D2246}main{max-width:480px;margin:48px auto;background:#fff;border:1px solid #D9E0EC;border-radius:16px;overflow:hidden}
header{background:#071936;color:#F5F7FC;font-weight:800;font-size:20px;padding:18px 24px}div{padding:24px;line-height:1.6}@media (max-width:520px){main{margin:16px}}</style></head><body><main><header>mentez</header><div>${body}</div></main></body></html>`;

export function mount(handle, { layout, need, log }) {
  // Retorno da certificadora (público: a pessoa ainda está logada no endereço da clínica, para onde é repassada)
  handle.get('/assinatura/retorno', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const slug = Cloud.slugOfState(req.query.state);
    const t = slug ? await T.bySlug(slug).catch(() => null) : null;
    if (!t || t.status !== 'ativa') return res.status(400).send(pubPage('Assinatura', '<p>Não encontramos o pedido de assinatura. Volte ao documento no sistema e tente de novo.</p>'));
    const qs = new URLSearchParams();
    for (const k of ['code', 'state', 'error', 'error_description']) if (req.query[k]) qs.set(k, String(req.query[k]).slice(0, 2000));
    res.redirect(`${t.env.PUBLIC_URL}/assinatura/retorno?${qs}`);
  });

  handle.get('/assinatura-nuvem', need, async (req, res) => {
    const pc = await Cloud.platConfig();
    const on = Cloud.PLAT_KEYS.filter((k) => Cloud.platReady(pc, k));
    send(res, layout(req, 'Assinatura em nuvem', html`<header class="ph"><div><p class="eyebrow">Integrações</p><h1>Assinatura em nuvem (ICP-Brasil)</h1>
        <p class="muted">Cadastro da Mentez como aplicação nas certificadoras. Com ele, os profissionais de todas as clínicas assinam documentos com o certificado em nuvem (BirdID, VIDaaS, SafeID e o certificado do CFM), aprovando no celular, sem a clínica pedir credenciais.</p></div></header>
      ${on.length ? html`<div class="flash ok">✓ Ligado para as clínicas: ${on.map((k) => Cloud.PROVIDERS[k].label).join(', ')}${on.includes('vidaas') ? ' e certificado do CFM' : ''}.</div>` : html`<div class="flash info">Nenhuma certificadora cadastrada ainda. Siga o passo a passo abaixo.</div>`}
      <section class="card"><h2>Endereço de retorno (redirect URI)</h2><p class="muted small">Informe este endereço à certificadora no cadastro da aplicação (é o mesmo para todas as clínicas):</p>
        <p><code>${Cloud.platRedirect()}</code> <button type="button" class="btn ghost btn-sm" data-copy-text="${Cloud.platRedirect()}">Copiar</button></p></section>
      <form method="post" action="/assinatura-nuvem" class="stack">
        ${Cloud.PLAT_KEYS.map((k) => { const p = Cloud.PROVIDERS[k]; const x = pc.providers[k]; const ok = Cloud.platReady(pc, k); return html`<fieldset class="card stack"><legend><b>${p.label}</b> <small class="muted">${p.company}${k === 'vidaas' ? ' · vale também para o certificado do CFM' : ''}</small> ${ok ? html`<span class="badge b-realizada">ligado</span>` : x.clientId || x.secret ? html`<span class="badge b-agendada">incompleto</span>` : ''}</legend>
          <div class="form-grid">
            <label class="fld"><span>Ambiente</span><select name="${k}_env"><option value="prod" ${sel(x.env === 'prod')}>Produção</option><option value="hom" ${sel(x.env === 'hom')}>Homologação (testes)</option></select></label>
            <label class="fld"><span>Endereço da API <small class="muted">(vazio = padrão)</small></span><input name="${k}_base" value="${x.customBase ? x.base : ''}" placeholder="${p[x.env]}" maxlength="300"></label>
            <label class="fld"><span>client_id</span><input name="${k}_clientId" value="${x.clientId}" maxlength="200" autocomplete="off"></label>
            <label class="fld"><span>client_secret ${x.secret ? html`<small class="muted">(cadastrado; preencha só para trocar)</small>` : ''}</span><input name="${k}_secret" type="password" maxlength="300" autocomplete="new-password"></label>
          </div>
          ${x.secret ? html`<label class="fld check"><input type="checkbox" name="${k}_secret_remove" value="1"><span>Remover o client_secret (desliga ${p.label} para as clínicas que usam o cadastro da Mentez)</span></label>` : ''}
        </fieldset>`; })}
        <div class="actions"><button class="btn">Salvar</button></div>
      </form>
      <details class="card tv-tips" open><summary>Como cadastrar a Mentez em cada certificadora</summary><ol>
        <li><b>Soluti (BirdID):</b> peça o cadastro de aplicação para a API de assinatura em nuvem (PSC) no canal de parceiros/desenvolvedores da Soluti. <b>Valid (VIDaaS):</b> o mesmo pedido no canal de integração do VIDaaS. O cadastro na Valid vale também para o certificado do CFM.</li>
        <li>Informe o <b>endereço de retorno</b> acima, o nome “Mentez” e o CNPJ da empresa. Normalmente eles liberam primeiro a <b>homologação</b> (testes) e, depois do teste, a <b>produção</b>.</li>
        <li>Cole aqui o <b>client_id</b> e o <b>client_secret</b>, escolha o ambiente e salve. Em homologação, teste com um certificado de testes da própria certificadora; depois troque para produção com as credenciais de produção.</li>
        <li>Pronto: em todas as clínicas, cada profissional escolhe o certificado em <b>Minha conta → Certificado digital</b> e assina os documentos aprovando no celular. A clínica pode desligar uma certificadora em Configurações → Assinatura digital.</li>
      </ol></details>`));
  });
  handle.post('/assinatura-nuvem', need, async (req, res) => {
    await Cloud.savePlatConfig(req.body, await Cloud.platConfig());
    await log(req, 'plataforma-assinatura-nuvem');
    res.flash('Assinatura em nuvem salva.').redirect('/assinatura-nuvem');
  });
}
