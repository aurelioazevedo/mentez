// Marketing → Google Ads (Etapa 1): tag e conversões no site, sufixo do URL final, assistente de anúncios (normas do CFP),
// guia do Perfil da Empresa no Google e resultados (oportunidades do CRM vindas de anúncio e quantas viraram pacientes).
import express from 'express';
import { audit } from '../lib/db.js';
import { page, html, raw, brDate } from '../lib/html.js';
import { router, send } from '../lib/router.js';
import * as Gads from '../lib/gads.js';
import * as Sites from '../lib/sites.js';

const r = router();
const tabs = html`<nav class="tabs"><a href="/marketing">Reativação de pacientes</a><a href="/marketing/aniversarios">Aniversários</a><a href="/marketing/cartao">Cartão digital</a><a href="/marketing/links">Link na bio</a><a href="/marketing/bem-estar">Bem-Estar Mental</a><a href="/marketing/site">Site</a><a href="/marketing/google-ads" class="on">Google Ads</a></nav>`;
const table = (rows, head) => (rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${head}</th><th class="num">Contatos</th><th class="num">Viraram pacientes</th></tr></thead>
  <tbody>${rows.map(([k, v]) => html`<tr><td>${k}</td><td class="num">${v.leads}</td><td class="num">${v.patients}</td></tr>`)}</tbody></table></div>` : html`<p class="muted small">Ainda sem contatos vindos de anúncio.</p>`);

r.get('/', async (req, res) => {
  const c = await Gads.config();
  const rep = await Gads.report(req.query.dias);
  const site = await Sites.siteUrl().catch(() => '');
  const gbpDone = Gads.GBP.filter((x) => c.gbp[x.key]).length;
  send(res, page(req, { title: 'Marketing · Google Ads', active: 'marketing', body: html`<header class="ph"><div><p class="eyebrow">Marketing</p><h1>Google Ads</h1>
      <p class="muted">Anuncie o consultório na pesquisa do Google com a sua própria conta. O Mentez instala a tag nas páginas do site, mede os contatos que vieram do anúncio e mostra no CRM quem virou paciente.</p></div></header>
    ${tabs}
    <section class="kpis">
      <div class="kpi"><span>Tag no site</span><b>${Gads.on(c) ? 'Ligada' : 'Desligada'}</b><small>${Gads.on(c) ? `${c.tagId} · ${Object.keys(c.conv).length} de 3 conversões` : 'configure abaixo'}</small></div>
      <div class="kpi"><span>Contatos de anúncio (${rep.days} dias)</span><b>${rep.total}</b><small>formulário ou WhatsApp</small></div>
      <div class="kpi"><span>Viraram pacientes</span><b>${rep.patients}</b><small>${rep.total ? `${Math.round((rep.patients / rep.total) * 100)}% dos contatos` : 'com pelo menos 1 sessão realizada'}</small></div>
      <div class="kpi"><span>Perfil da Empresa</span><b>${gbpDone}/${Gads.GBP.length}</b><small>passos concluídos</small></div>
    </section>

    <section class="card">
      <h2>1. Antes de começar</h2>
      <ol class="gads-steps">
        <li>Crie a conta em <a href="https://ads.google.com" target="_blank" rel="noopener">ads.google.com</a> com o e-mail Google da clínica. O pagamento é feito direto ao Google, no cartão ou boleto da clínica: o Mentez não cobra pelo anúncio.</li>
        <li>${site ? html`Tenha o site publicado (${site}) em <a href="/marketing/site">Marketing → Site</a>; ele é o destino do anúncio.` : html`Publique o site em <a href="/marketing/site">Marketing → Site</a>; ele é o destino do anúncio.`}</li>
        <li>O Google classifica psicologia como “saúde”: não é permitido remarketing nem público por condição de saúde. Anuncie por <strong>palavra-chave e local</strong>, na Rede de Pesquisa.</li>
      </ol>
    </section>

    <form method="post" action="/marketing/google-ads" class="card form-grid">
      <h2 class="span2">2. Tag e conversões</h2>
      <p class="muted small span2">No Google Ads: <strong>Metas → Conversões → Nova ação de conversão → Site</strong>, informe o endereço do site e escolha <strong>configurar manualmente</strong>. Crie três ações (categoria “Contato” ou “Agendamento”) e, em “Configuração da tag → Usar a tag do Google”, copie o ID (AW-…) e a etiqueta de cada uma (o trecho depois da barra em <code>send_to</code>). Pode colar o <code>AW-…/etiqueta</code> inteiro.</p>
      <label class="fld span2"><span>ID da tag do Google Ads</span><input name="tagId" value="${c.tagId}" placeholder="AW-123456789" pattern="[Aa][Ww]-?\\d{6,12}" maxlength="15" autocomplete="off"></label>
      ${Object.entries(Gads.CONVS).map(([k, l]) => html`<label class="fld"><span>Etiqueta: ${l}</span><input name="conv_${k}" value="${c.conv[k] || ''}" maxlength="60" placeholder="AbC1dEfGhIjK" autocomplete="off"></label>`)}
      <label class="fld span2"><span>Nomes das campanhas <small class="muted">(opcional: ID = nome, um por linha)</small></span><textarea name="names" rows="3" placeholder="21334455 = Ansiedade Campinas">${Object.entries(c.names).map(([k, v]) => `${k} = ${v}`).join('\n')}</textarea></label>
      <p class="muted small span2">Com a tag ligada, o site mostra um aviso de cookies (LGPD) e só carrega a tag do Google depois do aceite. A política de privacidade do site é atualizada automaticamente. Para desligar, apague o ID e salve.</p>
      <div class="actions span2"><button class="btn">Salvar</button></div>
    </form>

    <section class="card">
      <h2>3. Sufixo do URL final</h2>
      <p class="muted small">No Google Ads: <strong>Administrador → Configurações da conta → Opções de URL do anúncio → Sufixo do URL final</strong>. Assim a campanha e a palavra-chave chegam ao site e à oportunidade do CRM. Ative também a <strong>codificação automática (gclid)</strong> em Configurações da conta.</p>
      <div class="copy-row"><input id="gads-suffix" value="${Gads.SUFFIX}" readonly aria-label="Sufixo do URL final"><button type="button" class="btn ghost btn-sm" data-copy="#gads-suffix">Copiar</button></div>
      <p class="muted small">Quem chega pelo anúncio e clica no WhatsApp leva um “Código do site” no fim da mensagem pronta: quando a mensagem chega, o Mentez liga a conversa à campanha.</p>
    </section>

    <section class="card gads-ai" data-gads-ai>
      <h2>4. Assistente de anúncios</h2>
      <p class="muted small">Gera palavras-chave, palavras negativas, 15 títulos (até 30 caracteres) e 4 descrições (até 90) para um anúncio responsivo de pesquisa, seguindo o Código de Ética e a Resolução CFP nº 3/2007: sem promessa de resultado, sem preço como chamariz, sem depoimentos e sem superlativos. Revise antes de usar: a responsabilidade pelo anúncio é do profissional.</p>
      <div class="form-grid">
        <label class="fld span2"><span>Serviços ou temas</span><input data-g="services" maxlength="300" placeholder="psicoterapia para ansiedade, terapia de casal, atendimento a adolescentes"></label>
        <label class="fld"><span>Cidade ou região</span><input data-g="city" maxlength="80" placeholder="Campinas - SP"></label>
        <label class="fld"><span>Modalidade</span><select data-g="modality">${Object.entries(Gads.MODALITIES).map(([k, l]) => html`<option value="${k}" ${k === 'ambos' ? raw('selected') : ''}>${l[0].toUpperCase() + l.slice(1)}</option>`)}</select></label>
        <label class="fld span2"><span>Observações <small class="muted">(opcional)</small></span><input data-g="extra" maxlength="300" placeholder="abordagem TCC, atendo convênio, horário noturno"></label>
      </div>
      <div class="actions"><button type="button" class="btn" data-g-go>Gerar anúncio</button></div>
      <div class="gads-out" data-g-out aria-live="polite"></div>
    </section>

    <form method="post" action="/marketing/google-ads/perfil" class="card" id="perfil">
      <h2>5. Perfil da Empresa no Google (gratuito)</h2>
      <p class="muted small">É o cartão do consultório no Google Maps e na pesquisa. Não precisa de anúncio e costuma trazer muitos contatos. Marque o que já fez:</p>
      <ul class="gbp-list">${Gads.GBP.map((x) => html`<li><label class="gbp-item"><input type="checkbox" name="done" value="${x.key}" ${c.gbp[x.key] ? raw('checked') : ''}><span><b>${x.title}</b><small>${x.text}</small></span></label></li>`)}</ul>
      <div class="actions"><button class="btn ghost">Salvar progresso</button></div>
    </form>

    <section class="card">
      <h2>6. Resultados</h2>
      <div class="filters">${[30, 90, 180, 365].map((d) => html`<a class="chip ${d === rep.days ? 'on' : ''}" href="?dias=${d}">${d} dias</a>`)}</div>
      <p class="muted small">Contatos (oportunidades do CRM) cujo primeiro contato veio de anúncio. “Viraram pacientes” = com pelo menos uma sessão realizada. O custo e os cliques ficam no próprio Google Ads.</p>
      <div class="grid2"><div><h3>Por campanha</h3>${table(rep.byCampaign, 'Campanha')}</div><div><h3>Por palavra-chave</h3>${table(rep.byKeyword, 'Palavra-chave')}</div></div>
      ${rep.recent.length ? html`<h3>Últimos contatos</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Contato</th><th>Campanha</th><th>Palavra-chave</th><th>Por</th><th></th></tr></thead><tbody>
        ${rep.recent.map((x) => html`<tr><td>${brDate(x.ad_at)}</td><td><a href="/crm/${x.id}">${x.name}</a></td><td>${x.ad_campaign ? c.names[x.ad_campaign] || x.ad_campaign : '—'}</td><td>${x.ad_keyword || '—'}</td><td>${x.ad_via === 'whatsapp' ? 'WhatsApp' : 'Formulário'}</td><td>${Number(x.done) > 0 ? html`<span class="ktag pac">paciente</span>` : ''}</td></tr>`)}</tbody></table></div>` : ''}
    </section>` }));
});

r.post('/', async (req, res) => {
  try { await Gads.saveConfig(req.body || {}); } catch (e) { return res.flash(e.message, 'err').redirect('/marketing/google-ads'); }
  await audit(req, 'gads-config');
  res.flash('Configuração do Google Ads salva. As páginas do site já foram atualizadas.').redirect('/marketing/google-ads');
});
r.post('/perfil', async (req, res) => {
  const d = req.body?.done; await Gads.saveChecklist(Array.isArray(d) ? d : d ? [d] : []);
  res.flash('Progresso salvo.').redirect('/marketing/google-ads#perfil');
});
r.post('/ia', express.json({ limit: '8kb' }), async (req, res) => {
  const b = req.body || {};
  const out = await Gads.generateAds({ services: b.services, city: b.city, modality: b.modality, extra: b.extra, userId: req.user.id });
  await audit(req, 'gads-ia');
  res.json(out);
});
export default r;
