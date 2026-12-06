// Marketing → Google Ads: tag e conversões no site, sufixo do URL final, assistente de anúncios (normas do CFP), campanhas pela API (Etapa 2),
// guia do Perfil da Empresa no Google e resultados (oportunidades do CRM vindas de anúncio e quantas viraram pacientes).
import express from 'express';
import { audit } from '../lib/db.js';
import { page, html, raw, brDate } from '../lib/html.js';
import { router, send } from '../lib/router.js';
import * as Gads from '../lib/gads.js';
import * as Sites from '../lib/sites.js';
import * as GAA from '../lib/gadsapi.js';
import * as Auto from '../lib/gadsauto.js';
import * as Perf from '../lib/gadsperf.js';
import { q } from '../lib/db.js';
import { int } from '../lib/router.js';

const r = router();
const BRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtN = (v) => Number(v || 0).toLocaleString('pt-BR');

// ---------- Etapa 2: conta do Google Ads da clínica e campanhas ----------
async function adsSection(req) {
  if (!(await GAA.available())) return '';
  const a = await GAA.config();
  if (!a.refresh_enc || a.error) return html`<section class="card gads-acc" id="campanhas"><h2>Campanhas no Google Ads</h2>
    <p class="muted small">Conecte a conta do Google Ads da clínica para criar campanhas de pesquisa e acompanhar custo, cliques e pacientes por aqui. O pagamento continua direto ao Google.</p>
    ${a.error ? html`<p class="flash err">${a.error}</p>` : ''}
    <a class="btn" href="/marketing/google-ads/conectar">Conectar Google Ads</a></section>`;
  if (!a.customerId) {
    let accs = []; let err = '';
    try { accs = await GAA.listAccounts(); } catch (e) { err = e.message; }
    const closed = (x) => !GAA.usable(x);
    const usable = accs.filter((x) => !x.manager && !x.error && !closed(x));
    const other = accs.filter((x) => !usable.includes(x));
    const why = (x) => (x.error ? x.error : closed(x) ? 'conta encerrada' : x.manager ? 'conta de administrador (não veicula anúncios)' : '');
    return html`<section class="card gads-acc" id="campanhas"><h2>Escolha a conta do Google Ads</h2>
      <p class="muted small">Conectado como ${a.email || 'conta Google'}.</p>
      ${err ? html`<p class="flash err">${err}</p>` : ''}
      ${usable.length ? html`<form method="post" action="/marketing/google-ads/conta" class="gads-accs">${usable.map((x) => html`<label class="gbp-item"><input type="radio" name="id" value="${x.id}" required><span><b>${x.name}</b><small>${GAA.fmtId(x.id)} · ${x.currency || ''}${x.test ? ' · conta de teste' : ''}${x.via ? ` · pela conta de administrador ${GAA.fmtId(x.via)}` : ''}</small></span></label>`)}
        <div class="actions"><button class="btn">Usar esta conta</button></div></form>` : !err ? html`<p>Nenhuma conta comum e ativa do Google Ads nesta conta Google. Crie em ads.google.com (ou peça acesso à conta da clínica) e conecte de novo.</p>
        ${accs.some((x) => x.manager) ? html`<p class="muted small">Só há conta de administrador (ela não veicula anúncios). Entre nela em ads.google.com, vá em <b>Contas → + → Criar nova conta</b> e crie uma conta comum dentro dela; depois recarregue esta página.</p>` : ''}` : ''}
      <p class="muted small">As campanhas e o bloco <b>Automático</b> aparecem depois que você escolhe uma conta comum.</p>
      ${other.length ? html`<details class="small"><summary>Contas encontradas que não podem ser usadas (${other.length})</summary><ul>${other.map((x) => html`<li><b>${x.name}</b> ${GAA.fmtId(x.id)}${x.test ? ' · teste' : ''}: ${why(x)}</li>`)}</ul></details>` : ''}
      <form method="post" action="/marketing/google-ads/desconectar"><button class="btn ghost btn-sm">Desconectar</button></form></section>`;
  }
  const days = [7, 30, 90].includes(int(req.query.periodo)) ? int(req.query.periodo) : 30;
  let camps = []; let err = '';
  try { camps = await GAA.campaigns(days); } catch (e) { err = e.message; }
  const crm = await q(`SELECT ad_campaign, COUNT(*) leads, SUM((SELECT COUNT(*) FROM appointments x WHERE x.patient_id = c.patient_id AND x.status = 'realizada') > 0) pats
    FROM crm_cards c WHERE ad_at >= DATE_SUB(CURDATE(), INTERVAL ${days - 1} DAY) AND ad_campaign IS NOT NULL GROUP BY ad_campaign`).catch(() => []);
  const byId = new Map(crm.map((x) => [String(x.ad_campaign), { leads: Number(x.leads), pats: Number(x.pats || 0) }]));
  const tot = camps.reduce((o, x) => { const k = byId.get(x.id) || { leads: 0, pats: 0 }; o.cost += x.cost; o.clicks += x.clicks; o.leads += k.leads; o.pats += k.pats; return o; }, { cost: 0, clicks: 0, leads: 0, pats: 0 });
  const pages = await q("SELECT path, kind FROM sites WHERE published IS NOT NULL ORDER BY kind = 'site' DESC, path").catch(() => []);
  const base = await Sites.siteUrl().catch(() => '');
  const g = await Gads.config();
  return html`<section class="card gads-acc" id="campanhas">
    <div class="gads-acc-h"><div><h2>Campanhas no Google Ads</h2><p class="muted small">${a.customerName} · ${GAA.fmtId(a.customerId)}${a.test ? ' · conta de teste' : ''} · conectado como ${a.email || '—'}</p></div>
      <div class="gads-acc-act"><a class="btn btn-sm" href="/marketing/google-ads/desempenho">Desempenho e recomendações</a>${Gads.on(g) && Object.keys(g.conv).length === 3 ? '' : html`<form method="post" action="/marketing/google-ads/conversoes"><button class="btn ghost btn-sm" title="Cria as 3 conversões no Google Ads e liga a tag no site">Configurar conversões automaticamente</button></form>`}
        <form method="post" action="/marketing/google-ads/desconectar" data-confirm="Desconectar a conta do Google Ads? As campanhas continuam no Google; só deixam de aparecer aqui."><button class="btn ghost btn-sm">Desconectar</button></form></div></div>
    ${err ? html`<p class="flash err">${err}</p>` : ''}
    <div class="filters">${[7, 30, 90].map((d) => html`<a class="chip ${d === days ? 'on' : ''}" href="?periodo=${d}#campanhas">${d} dias</a>`)}</div>
    <section class="kpis">
      <div class="kpi"><span>Investido (${days} dias)</span><b>${BRL(tot.cost)}</b><small>${fmtN(tot.clicks)} cliques</small></div>
      <div class="kpi"><span>Contatos</span><b>${tot.leads}</b><small>${tot.leads ? `${BRL(tot.cost / tot.leads)} por contato` : 'formulário ou WhatsApp'}</small></div>
      <div class="kpi"><span>Pacientes</span><b>${tot.pats}</b><small>${tot.pats ? `${BRL(tot.cost / tot.pats)} por paciente` : 'com sessão realizada'}</small></div>
    </section>
    ${await autoCard(g, camps)}
    ${camps.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Campanha</th><th>Situação</th><th class="num">Orçamento/dia</th><th class="num">Cliques</th><th class="num">Custo</th><th class="num">Contatos</th><th class="num">Pacientes</th><th class="num">Custo/paciente</th><th></th></tr></thead><tbody>
      ${camps.map((x) => { const k = byId.get(x.id) || { leads: 0, pats: 0 }; return html`<tr><td>${x.name}${x.type && x.type !== 'SEARCH' ? html` <small class="muted">· ${x.type.toLowerCase()}</small>` : ''}</td>
        <td><span class="badge ${x.status === 'ENABLED' ? 'b-realizada' : 'b-falta'}">${GAA.STATUS[x.status] || x.status}</span></td>
        <td class="num"><form method="post" action="/marketing/google-ads/campanhas/${x.id}/orcamento" class="gads-budget"><input name="daily" value="${String(x.budget.toFixed(2)).replace('.', ',')}" inputmode="decimal" aria-label="Orçamento diário" size="6"><button class="btn ghost btn-sm" title="Salvar orçamento">OK</button></form></td>
        <td class="num">${fmtN(x.clicks)}</td><td class="num">${BRL(x.cost)}</td><td class="num">${k.leads}</td><td class="num">${k.pats}</td><td class="num">${k.pats ? BRL(x.cost / k.pats) : '—'}</td>
        <td class="gads-row-act"><a class="btn ghost btn-sm" href="/marketing/google-ads/campanhas/${x.id}/editar">Editar</a>${x.status === 'ENABLED' ? html`<form method="post" action="/marketing/google-ads/campanhas/${x.id}/status"><input type="hidden" name="s" value="PAUSED"><button class="btn ghost btn-sm">Pausar</button></form>`
          : html`<form method="post" action="/marketing/google-ads/campanhas/${x.id}/status" data-confirm="Ativar a campanha “${x.name}”? O Google começa a veicular e a cobrar até ${BRL(x.budget)} por dia (em média) no pagamento cadastrado na conta do Google Ads."><input type="hidden" name="s" value="ENABLED"><button class="btn btn-sm">Ativar</button></form>`}</td></tr>`; })}</tbody></table></div>` : !err ? html`<p class="muted small">Nenhuma campanha ainda. Crie a primeira abaixo.</p>` : ''}

    <details class="gads-new" ${camps.length ? '' : raw('open')} data-gads-new><summary class="btn ghost">+ Nova campanha de pesquisa</summary>
      <form method="post" action="/marketing/google-ads/campanhas" class="form-grid">
        <p class="muted small span2">A campanha é criada <b>pausada</b>: revise no Google Ads se quiser e clique em <b>Ativar</b> aqui. Use o assistente abaixo e clique em <b>Usar na nova campanha</b> para preencher os textos.</p>
        <label class="fld span2"><span>Nome da campanha</span><input name="name" required maxlength="120" placeholder="Psicoterapia · Campinas"></label>
        <label class="fld"><span>Orçamento diário (R$)</span><input name="daily" required inputmode="decimal" value="20" aria-describedby="gads-daily-h"><small id="gads-daily-h" class="muted">O Google pode gastar até 2× num dia, mas no mês fica dentro de 30,4× o valor.</small></label>
        <label class="fld"><span>Estratégia de lance</span><select name="bidding"><option value="cliques">Maximizar cliques (para começar)</option><option value="conversoes" ${Object.keys(g.conv).length ? raw('selected') : ''}>Maximizar conversões (com conversões ligadas)</option></select></label>
        <div class="fld span2 gads-geo" data-gads-geo><span>Cidades ou regiões</span><input type="search" placeholder="Digite a cidade e escolha" data-geo-q autocomplete="off" aria-label="Buscar cidade ou região"><ul class="gads-geo-list" data-geo-list></ul><div class="gads-geo-sel" data-geo-sel></div><textarea name="geo" hidden data-geo-val></textarea></div>
        <label class="fld span2"><span>Página de destino</span><select name="finalUrl">${pages.map((p) => html`<option value="${base}/${p.path}">${base}/${p.path}${p.kind === 'landing' ? ' (landing page)' : ' (site)'}</option>`)}</select></label>
        <label class="fld"><span>Caminho exibido 1 <small class="muted">(opcional)</small></span><input name="path1" maxlength="15" placeholder="psicologia"></label>
        <label class="fld"><span>Caminho exibido 2 <small class="muted">(opcional)</small></span><input name="path2" maxlength="15" placeholder="ansiedade"></label>
        <label class="fld"><span>Palavras-chave <small class="muted">(uma por linha)</small></span><textarea name="keywords" rows="6" required data-fill="keywords"></textarea></label>
        <label class="fld"><span>Palavras negativas <small class="muted">(uma por linha)</small></span><textarea name="negatives" rows="6" data-fill="negatives"></textarea></label>
        <label class="fld"><span>Títulos <small class="muted">(3 a 15, até 30 caracteres)</small></span><textarea name="headlines" rows="8" required data-fill="headlines" data-max="30"></textarea></label>
        <label class="fld"><span>Descrições <small class="muted">(2 a 4, até 90 caracteres)</small></span><textarea name="descriptions" rows="8" required data-fill="descriptions" data-max="90"></textarea></label>
        <p class="muted small span2">Antes de enviar, o Mentez confere os limites de caracteres e as normas do CFP e do Google (sem promessa de resultado, preço como chamariz, depoimentos ou superlativos). Remarketing e públicos por condição de saúde não são usados.</p>
        <div class="actions span2"><button class="btn" data-confirm="Criar a campanha no Google Ads? Ela nasce pausada e não gera custo até você ativar.">Criar campanha (pausada)</button></div>
      </form></details>
  </section>`;
}

// ---------- Automático: conversões + uma campanha por página (site e landing pages) ----------
async function autoCard(g, camps) {
  const pgs = await Auto.pages();
  const made = await Auto.created();
  const geo = await Auto.defaultGeo().catch(() => []);
  const convOn = Gads.on(g) && Object.keys(g.conv).length === 3;
  const byPath = new Map(); for (const m of made) if (camps.some((x) => x.id === m.id && x.status !== 'REMOVED') && !byPath.has(m.path)) byPath.set(m.path, m);
  return html`<section class="gads-auto" id="automatico">
    <h3>Automático: anúncios para o site e as landing pages</h3>
    <p class="muted small">O Mentez faz tudo de uma vez: cria as conversões no Google Ads (WhatsApp, formulário e agendamento), pega as etiquetas e liga a tag no site, ativa a marcação automática da conta e cria <b>uma campanha de pesquisa por página</b>, com palavras-chave, títulos e descrições gerados pela IA a partir do texto da própria página, dentro das normas do CFP e do Google. As campanhas nascem <b>pausadas</b>: revise e clique em <b>Ativar</b>.</p>
    <ul class="gads-auto-st"><li class="${convOn ? 'ok' : ''}">${convOn ? html`Conversões ligadas: tag ${g.tagId}, 3 etiquetas` : 'Conversões: serão criadas e as etiquetas, salvas aqui'}</li><li>Marcação automática (gclid): conferida e ligada se precisar</li></ul>
    ${pgs.length ? html`<form class="form-grid" data-gads-auto>
      <fieldset class="fld span2"><legend>Páginas para anunciar</legend><div class="gads-auto-pgs">${pgs.map((p) => html`<label class="gbp-item"><input type="checkbox" data-auto-page value="${p.path}" data-name="${p.name}" ${!p.path && !byPath.has('') ? raw('checked') : ''}><span><b>${p.name}</b><small>${p.url}${p.kind === 'landing' ? ' · landing page' : ''}${byPath.has(p.path) ? html` · já tem campanha automática: ${byPath.get(p.path).name}` : ''}</small></span></label>`)}</div></fieldset>
      <label class="fld"><span>Orçamento diário por campanha (R$)</span><input name="daily" inputmode="decimal" value="20" required></label>
      <label class="fld"><span>Destaques <small class="muted">(opcional)</small></span><input name="extra" maxlength="300" placeholder="Ex.: ansiedade, terapia de casal, atendimento on-line"></label>
      <div class="fld span2 gads-geo" data-gads-geo data-geo-init="${JSON.stringify(geo)}"><span>Cidades ou regiões</span><input type="search" placeholder="Digite a cidade e escolha" data-geo-q autocomplete="off" aria-label="Buscar cidade ou região"><ul class="gads-geo-list" data-geo-list></ul><div class="gads-geo-sel" data-geo-sel></div><textarea name="geo" hidden data-geo-val></textarea></div>
      <div class="actions span2"><button class="btn">Criar tudo automaticamente</button></div>
      <ol class="gads-auto-log span2" data-auto-log aria-live="polite"></ol>
    </form>` : html`<p class="muted small">Publique o site ou uma landing page em <a href="/marketing/site">Marketing → Site</a> para anunciar.</p>`}
    ${made.length ? html`<details class="small"><summary>Anúncios criados automaticamente (${made.length})</summary><ul class="gads-auto-made">${made.map((m) => html`<li><b>${m.name}</b> <small class="muted">${m.url}</small><small>Títulos: ${m.headlines.join(' · ')}</small><small>Descrições: ${m.descriptions.join(' · ')}</small><small class="muted">Palavras-chave: ${m.keywords.join(', ')}</small></li>`)}</ul></details>` : ''}
  </section>`;
}

const tabs = html`<nav class="tabs"><a href="/marketing">Reativação de pacientes</a><a href="/marketing/aniversarios">Aniversários</a><a href="/marketing/cartao">Cartão digital</a><a href="/marketing/links">Link na bio</a><a href="/marketing/bem-estar">Bem-Estar Mental</a><a href="/marketing/site">Site</a><a href="/marketing/google-ads" class="on">Google Ads</a><a href="/marketing/perfil-google">Perfil no Google</a></nav>`;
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
      <a class="kpi" href="/marketing/perfil-google"><span>Perfil da Empresa</span><b>${gbpDone}/${Gads.GBP.length}</b><small>passos concluídos</small></a>
    </section>
    ${await adsSection(req)}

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

    <section class="card" id="perfil">
      <h2>5. Perfil da Empresa no Google (gratuito)</h2>
      <p class="muted small">O cartão do consultório no Google Maps. Não precisa de anúncio e costuma trazer muitos contatos. Dados prontos para copiar, textos gerados com IA e o passo a passo ficam em <b>Perfil no Google</b> (${gbpDone}/${Gads.GBP.length} passos concluídos).</p>
      <div class="actions"><a class="btn ghost" href="/marketing/perfil-google">Abrir Perfil no Google</a></div>
    </section>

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
// ---------- Etapa 2: conexão e campanhas ----------
const back = (res, msg, kind = 'ok', hash = '#campanhas') => res.flash(msg, kind).redirect(`/marketing/google-ads${hash}`);
const guard = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { back(res, e.message, 'err'); } };
r.get('/conectar', guard(async (req, res) => {
  if (!(await GAA.available())) return back(res, 'A integração com o Google Ads ainda não está disponível.', 'err');
  res.redirect(await GAA.authUrl(req, req.user.id));
}));
export async function oauthReturn(req, res) {
  if (req.query.error) return back(res, req.query.error === 'access_denied' ? 'Conexão cancelada.' : `Google: ${String(req.query.error).slice(0, 80)}`, 'warn');
  try {
    const email = await GAA.connect(req, String(req.query.code || '').slice(0, 2000));
    await audit(req, 'gads-conectar', email);
    back(res, `Google Ads conectado${email ? ` (${email})` : ''}. Escolha a conta.`);
  } catch (e) { back(res, `Falha ao conectar o Google Ads: ${e.message}`, 'err'); }
}
r.post('/conta', guard(async (req, res) => { const a = await GAA.chooseAccount(req.body.id); await audit(req, 'gads-conta', a.id); back(res, `Conta “${a.name}” conectada.`); }));
r.post('/desconectar', guard(async (req, res) => { await GAA.disconnect(); await audit(req, 'gads-desconectar'); back(res, 'Google Ads desconectado. As campanhas continuam na sua conta do Google.'); }));
r.post('/conversoes', guard(async (req, res) => { const o = await GAA.setupConversions(); await audit(req, 'gads-conversoes', o.tagId); back(res, `Conversões criadas no Google Ads e tag ${o.tagId} ligada no site.`); }));
r.post('/campanhas', guard(async (req, res) => {
  const o = await GAA.createCampaign(req.body || {});
  await audit(req, 'gads-campanha-criar', `${o.id} ${o.name}`);
  back(res, `Campanha “${o.name}” criada (pausada). Revise e clique em Ativar quando quiser começar.`);
}));
r.post('/campanhas/:id/status', guard(async (req, res) => {
  const s = req.body.s === 'ENABLED' ? 'ENABLED' : 'PAUSED';
  await GAA.setStatus(req.params.id, s); await audit(req, `gads-campanha-${s === 'ENABLED' ? 'ativar' : 'pausar'}`, req.params.id);
  back(res, s === 'ENABLED' ? 'Campanha ativada. O Google pode levar até 1 dia útil para revisar os anúncios.' : 'Campanha pausada.');
}));
r.post('/campanhas/:id/orcamento', guard(async (req, res) => { await GAA.setBudget(req.params.id, req.body.daily); await audit(req, 'gads-orcamento', `${req.params.id} ${req.body.daily}`); back(res, 'Orçamento atualizado.'); }));
r.post('/auto/preparar', async (req, res) => {
  try { const o = await Auto.prepare(); await audit(req, 'gads-auto-preparar'); res.json({ ok: true, ...o }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
r.post('/auto/pagina', express.json({ limit: '8kb' }), async (req, res) => {
  const b = req.body || {};
  try { const o = await Auto.forPage({ path: b.path, daily: b.daily, geo: b.geo, extra: b.extra, userId: req.user.id }); await audit(req, 'gads-auto-campanha', `${o.id} ${o.name}`); res.json({ ok: true, ...o }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
// ---------- editar campanha ----------
const lines = (a) => a.join('\n');
r.get('/campanhas/:id/editar', guard(async (req, res) => editPage(req, res, await GAA.campaignDetail(req.params.id))));
// com “over” (o que foi enviado e recusado), o formulário volta preenchido com o texto da pessoa
async function editPage(req, res, c, over = null, err = '') {
  const split = (v) => String(v || '').split(/\n/).map((x) => x.trim()).filter(Boolean);
  if (over) c = { ...c, name: over.name ?? c.name, daily: Number(String(over.daily || c.daily).replace(',', '.')) || c.daily, finalUrl: over.finalUrl || c.finalUrl, path1: over.path1 ?? c.path1, path2: over.path2 ?? c.path2,
    keywords: split(over.keywords).map((text) => ({ text })), negatives: split(over.negatives).map((text) => ({ text })), headlines: split(over.headlines), descriptions: split(over.descriptions) };
  const pgs = await Auto.pages().catch(() => []);
  const urls = pgs.map((p) => [p.url, `${p.url}${p.kind === 'landing' ? ' (landing page)' : ' (site)'}`]);
  if (c.finalUrl && !urls.some(([u]) => u === c.finalUrl)) urls.unshift([c.finalUrl, `${c.finalUrl} (atual)`]);
  send(res, page(req, { title: 'Google Ads · Editar campanha', active: 'marketing', body: html`<header class="ph"><div><p class="eyebrow"><a href="/marketing/google-ads#campanhas">Google Ads</a></p><h1>Editar campanha</h1>
      <p class="muted">${c.name} · ${GAA.STATUS[c.status] || c.status}${c.approval ? ` · anúncio: ${({ APPROVED: 'aprovado', APPROVED_LIMITED: 'aprovado com limitações', DISAPPROVED: 'reprovado', AREA_OF_INTEREST_ONLY: 'aprovado só para área de interesse', UNKNOWN: 'em análise' })[c.approval] || c.approval.toLowerCase()}` : ''}</p></div></header>
    ${err ? html`<p class="flash err">${err}</p>` : ''}
    ${c.editable ? html`<form method="post" class="card form-grid" action="/marketing/google-ads/campanhas/${c.id}/editar">
      <p class="muted small span2">Ao salvar, o Mentez confere os limites de caracteres e as normas do CFP e do Google e envia só o que mudou, de uma vez (se algo for recusado, nada muda). Anúncio alterado volta para a revisão do Google, que costuma levar até 1 dia útil.</p>
      <label class="fld span2"><span>Nome da campanha</span><input name="name" required maxlength="120" value="${c.name}"></label>
      <label class="fld"><span>Orçamento diário (R$)</span><input name="daily" required inputmode="decimal" value="${String(c.daily.toFixed(2)).replace('.', ',')}"></label>
      <label class="fld"><span>Página de destino</span><select name="finalUrl">${urls.map(([u, l]) => html`<option value="${u}" ${u === c.finalUrl ? raw('selected') : ''}>${l}</option>`)}</select></label>
      <div class="fld span2 gads-geo" data-gads-geo data-geo-init="${JSON.stringify(c.geo.map((x) => ({ id: x.geo, name: x.name })))}"><span>Cidades ou regiões</span><input type="search" placeholder="Digite a cidade e escolha" data-geo-q autocomplete="off" aria-label="Buscar cidade ou região"><ul class="gads-geo-list" data-geo-list></ul><div class="gads-geo-sel" data-geo-sel></div><textarea name="geo" hidden data-geo-val></textarea></div>
      <label class="fld"><span>Caminho exibido 1 <small class="muted">(opcional)</small></span><input name="path1" maxlength="15" value="${c.path1}"></label>
      <label class="fld"><span>Caminho exibido 2 <small class="muted">(opcional)</small></span><input name="path2" maxlength="15" value="${c.path2}"></label>
      <label class="fld"><span>Palavras-chave <small class="muted">(uma por linha)</small></span><textarea name="keywords" rows="10" required>${lines(c.keywords.map((k) => k.text))}</textarea></label>
      <label class="fld"><span>Palavras negativas <small class="muted">(uma por linha)</small></span><textarea name="negatives" rows="10">${lines(c.negatives.map((k) => k.text))}</textarea></label>
      <label class="fld"><span>Títulos <small class="muted">(3 a 15, até 30 caracteres)</small></span><textarea name="headlines" rows="10" required data-max="30">${lines(c.headlines)}</textarea></label>
      <label class="fld"><span>Descrições <small class="muted">(2 a 4, até 90 caracteres)</small></span><textarea name="descriptions" rows="10" required data-max="90">${lines(c.descriptions)}</textarea></label>
      <div class="actions span2"><button class="btn">Salvar no Google Ads</button><a class="btn ghost" href="/marketing/google-ads#campanhas">Cancelar</a></div>
    </form>` : html`<section class="card"><p>Esta campanha tem ${c.groups} grupos de anúncios e ${c.ads} anúncios responsivos. O editor do Mentez cuida de campanhas com 1 grupo e 1 anúncio (o formato que o Mentez cria). Edite esta pelo Google Ads.</p><a class="btn ghost" href="/marketing/google-ads#campanhas">Voltar</a></section>`}` }));
}
r.post('/campanhas/:id/editar', async (req, res) => {
  try {
    const o = await GAA.updateCampaign(req.params.id, req.body || {});
    await audit(req, 'gads-campanha-editar', `${o.id} ${o.name}`);
    back(res, o.changes ? `Campanha “${o.name}” atualizada no Google Ads.` : 'Nada mudou na campanha.');
  } catch (e) {
    try { await editPage(req, res, await GAA.campaignDetail(req.params.id), req.body || {}, e.message); } catch (e2) { back(res, e2.message, 'err'); }
  }
});

// ---------- painel de desempenho ----------
const pctf = (v) => `${(Number(v || 0) * 100).toFixed(1).replace('.', ',')}%`;
const LEVEL = { alta: 'Importante', media: 'Sugestão', baixa: 'Ajuste fino', info: 'Para saber' };
function recAction(x) {
  const a = x.action; if (!a) return '';
  if (a.kind === 'link') return html`<a class="btn btn-sm" href="${a.href}">${a.label}</a>`;
  if (a.kind === 'edit') return html`<a class="btn ghost btn-sm" href="/marketing/google-ads/campanhas/${a.id}/editar">${a.label}</a>`;
  const hid = Object.entries({ kind: a.kind, id: a.id, res: a.res, term: a.term, daily: a.daily }).filter(([, v]) => v != null).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`);
  return html`<form method="post" action="/marketing/google-ads/desempenho/acao" data-confirm="${a.confirm || 'Confirmar?'}">${hid}<button class="btn btn-sm">${a.label}</button></form>`;
}
r.get('/desempenho', guard(async (req, res) => {
  const a = await GAA.config();
  if (!a.customerId) return back(res, 'Conecte e escolha a conta do Google Ads para ver o desempenho.', 'warn');
  const days = [7, 30, 90].includes(int(req.query.periodo)) ? int(req.query.periodo) : 30;
  let d; let err = '';
  try { d = await Perf.dashboard(days); } catch (e) { err = e.message; }
  const t = d?.totals || {};
  const max = Math.max(1, ...(d?.campaigns || []).map((c) => c.cost));
  send(res, page(req, { title: 'Google Ads · Desempenho', active: 'marketing', body: html`<header class="ph"><div><p class="eyebrow"><a href="/marketing/google-ads#campanhas">Google Ads</a></p><h1>Desempenho e recomendações</h1>
      <p class="muted">${a.customerName} · ${GAA.fmtId(a.customerId)}${a.test ? ' · conta de teste' : ''}. Custo e cliques vêm do Google Ads; contatos e pacientes, do CRM do Mentez.</p></div></header>
    <div class="filters">${[7, 30, 90].map((n) => html`<a class="chip ${n === days ? 'on' : ''}" href="?periodo=${n}">${n} dias</a>`)}</div>
    ${err ? html`<p class="flash err">${err}</p>` : html`
    <section class="kpis gads-dash-kpis">
      <div class="kpi"><span>Investido</span><b>${BRL(t.cost)}</b><small>${fmtN(t.impressions)} exibições</small></div>
      <div class="kpi"><span>Cliques</span><b>${fmtN(t.clicks)}</b><small>${t.impressions ? `${pctf(t.clicks / t.impressions)} de quem viu` : '—'} · ${t.clicks ? `${BRL(t.cost / t.clicks)} por clique` : ''}</small></div>
      <div class="kpi"><span>Contatos</span><b>${t.leads}</b><small>${t.leads ? `${BRL(t.cost / t.leads)} por contato` : `${fmtN(Math.round(t.conversions))} conversões no Google`}</small></div>
      <div class="kpi"><span>Pacientes</span><b>${t.pats}</b><small>${t.pats ? `${BRL(t.cost / t.pats)} por paciente` : 'com sessão realizada'}</small></div>
    </section>
    ${d.partial ? html`<p class="muted small">Parte dos detalhes não veio do Google agora; os números principais estão completos.</p>` : ''}

    <section class="card"><h2>Recomendações</h2>
      <p class="muted small">Regras simples e explicadas, com limites conservadores. Nada é pausado sozinho: você decide em cada uma.</p>
      ${d.recs.length ? html`<ul class="gads-recs">${d.recs.map((x) => html`<li class="rec-${x.level}"><div><span class="rec-lv">${LEVEL[x.level]}</span><b>${x.title}</b><p class="small">${x.text}</p></div><div class="rec-act">${recAction(x)}</div></li>`)}</ul>`
        : html`<p class="muted">Nenhuma recomendação agora: as campanhas estão dentro do esperado para o período.</p>`}
    </section>

    <section class="card"><h2>Campanhas (da melhor para a pior)</h2>
      <p class="muted small">Ordem: pacientes, depois contatos, depois custo por contato.</p>
      ${d.campaigns.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Campanha</th><th>Situação</th><th class="num">Investido</th><th class="num">Cliques</th><th class="num">Taxa de clique</th><th class="num">Custo/clique</th><th class="num">Contatos</th><th class="num">Pacientes</th><th class="num">Custo/contato</th><th class="num">Aparece em</th><th></th></tr></thead><tbody>
        ${d.campaigns.map((c, i) => html`<tr><td>${i === 0 && (c.leads || c.pats) ? html`<span class="ktag pac">melhor</span> ` : ''}${c.name}<div class="gads-bar"><i style="width:${Math.round((c.cost / max) * 100)}%"></i></div></td>
          <td><span class="badge ${c.status === 'ENABLED' ? 'b-realizada' : 'b-falta'}">${GAA.STATUS[c.status] || c.status}</span></td>
          <td class="num">${BRL(c.cost)}</td><td class="num">${fmtN(c.clicks)}</td><td class="num">${pctf(c.ctr)}</td><td class="num">${c.clicks ? BRL(c.cpc) : '—'}</td>
          <td class="num">${c.leads}</td><td class="num">${c.pats}</td><td class="num">${c.leads ? BRL(c.cost / c.leads) : '—'}</td><td class="num">${c.is ? pctf(c.is) : '—'}</td>
          <td><a class="btn ghost btn-sm" href="/marketing/google-ads/campanhas/${c.id}/editar">Editar</a></td></tr>`)}</tbody></table></div>` : html`<p class="muted">Nenhuma campanha.</p>`}
      <p class="muted small">“Aparece em” é a parcela das buscas elegíveis em que o anúncio apareceu.</p>
    </section>

    <section class="card"><h2>Palavras-chave</h2>
      ${d.keywords.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Palavra-chave</th><th>Campanha</th><th class="num">Cliques</th><th class="num">Taxa de clique</th><th class="num">Investido</th><th class="num">Conversões</th><th class="num">Contatos</th><th></th></tr></thead><tbody>
        ${d.keywords.slice(0, 40).map((k) => html`<tr><td>${k.text}${k.status === 'PAUSED' ? html` <small class="muted">(pausada)</small>` : ''}</td><td>${k.campaignName}</td><td class="num">${fmtN(k.clicks)}</td><td class="num">${pctf(k.ctr)}</td><td class="num">${BRL(k.cost)}</td><td class="num">${fmtN(Math.round(k.conversions))}</td><td class="num">${k.leads}</td>
          <td>${k.status === 'ENABLED' ? html`<form method="post" action="/marketing/google-ads/desempenho/acao" data-confirm="Pausar a palavra-chave “${k.text}”?"><input type="hidden" name="kind" value="pause-kw"><input type="hidden" name="res" value="${k.res}"><button class="btn ghost btn-sm">Pausar</button></form>` : ''}</td></tr>`)}</tbody></table></div>` : html`<p class="muted small">Sem dados de palavras-chave no período.</p>`}
    </section>

    <section class="card"><h2>O que as pessoas pesquisaram</h2>
      <p class="muted small">Buscas reais que mostraram o anúncio. Buscas sem relação com o atendimento (vagas, curso, grátis…) devem virar palavra negativa.</p>
      ${d.terms.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Busca</th><th>Campanha</th><th class="num">Cliques</th><th class="num">Investido</th><th class="num">Conversões</th><th></th></tr></thead><tbody>
        ${d.terms.slice(0, 40).map((x) => html`<tr><td>${x.term}</td><td>${x.campaignName}</td><td class="num">${fmtN(x.clicks)}</td><td class="num">${BRL(x.cost)}</td><td class="num">${fmtN(Math.round(x.conversions))}</td>
          <td>${x.status === 'EXCLUDED' ? html`<small class="muted">negativada</small>` : html`<form method="post" action="/marketing/google-ads/desempenho/acao" data-confirm="Adicionar “${x.term}” como palavra negativa em “${x.campaignName}”?"><input type="hidden" name="kind" value="neg"><input type="hidden" name="id" value="${x.campaign}"><input type="hidden" name="term" value="${x.term}"><button class="btn ghost btn-sm">Negativar</button></form>`}</td></tr>`)}</tbody></table></div>` : html`<p class="muted small">Sem buscas registradas no período.</p>`}
    </section>

    ${d.assets.length ? html`<section class="card"><h2>Títulos e descrições</h2><p class="muted small">Avaliação do próprio Google para cada texto do anúncio responsivo (aparece depois de algumas centenas de exibições).</p>
      <ul class="gads-assets">${d.assets.map((x) => html`<li><span class="badge ${x.label === 'BEST' ? 'b-realizada' : x.label === 'LOW' ? 'b-falta' : ''}">${({ BEST: 'Ótimo', GOOD: 'Bom', LOW: 'Baixo', LEARNING: 'Aprendendo', PENDING: 'Aguardando', UNKNOWN: 'Sem dados' })[x.label] || 'Sem dados'}</span> ${x.text} <small class="muted">${x.field === 'HEADLINE' ? 'título' : 'descrição'}</small></li>`)}</ul></section>` : ''}
    `}` }));
}));
r.post('/desempenho/acao', guard(async (req, res) => {
  const b = req.body || {}; const go = (m) => res.flash(m).redirect('/marketing/google-ads/desempenho');
  if (b.kind === 'pause-kw') { await GAA.pauseKeyword(b.res); await audit(req, 'gads-palavra-pausar', String(b.res).slice(0, 120)); return go('Palavra-chave pausada.'); }
  if (b.kind === 'neg') { const t = await GAA.addNegative(b.id, b.term); await audit(req, 'gads-negativa', `${b.id} ${t}`); return go(`“${t}” virou palavra negativa.`); }
  if (b.kind === 'pause-camp') { await GAA.setStatus(b.id, 'PAUSED'); await audit(req, 'gads-campanha-pausar', String(b.id)); return go('Campanha pausada.'); }
  if (b.kind === 'budget') { await GAA.setBudget(b.id, b.daily); await audit(req, 'gads-orcamento', `${b.id} ${b.daily}`); return go('Orçamento atualizado.'); }
  go('Ação desconhecida.');
}));
r.get('/locais', async (req, res) => { try { res.json({ ok: true, items: await GAA.geoSuggest(req.query.q) }); } catch (e) { res.json({ ok: false, error: e.message }); } });
export default r;
