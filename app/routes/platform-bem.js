// Painel → Bem-Estar Mental: perfis do diretório (conferir CRP, destaque, ocultar) e pedidos de destaque.
import * as T from '../lib/tenancy.js';
import * as Dir from '../lib/directory.js';
import * as BemF from '../lib/bemfunnel.js';
import * as Inv from '../lib/beminvite.js';
import * as RF from '../lib/rfleads.js';
import { html, raw } from '../lib/html.js';
import { send, str } from '../lib/router.js';
import { mount as mountBlog } from './platform-bemblog.js';

const portal = () => `https://${[...Dir.hosts()][0] || 'bemestarmental.com.br'}`;
const ST = { pendente: ['Aguardando CRP', 'agendada'], ativo: ['No ar', 'realizada'], oculto: ['Oculto', 'cancelada'], suspenso: ['Suspenso', 'falta'] };
export function mount(handle, { need, layout, log }) {
  handle.use(/^\/diretorio(\/|$)/, (req, res, next) => { Dir.migrate().then(() => next(), next); });
  mountBlog(handle, { need, layout, log }); // antes de /diretorio/:id
  handle.get('/diretorio', need, async (req, res) => {
    const f = { st: str(req.query.st, 12), q: str(req.query.q, 80) };
    const where = ['1=1']; const args = [];
    if (f.st) { where.push('p.status = ?'); args.push(f.st); }
    if (f.q) { where.push('(p.name LIKE ? OR p.email LIKE ? OR p.crp LIKE ? OR p.city LIKE ?)'); args.push(...Array(4).fill(`%${f.q}%`)); }
    const rows = await T.pq(`SELECT p.*, t.name tenant_name FROM dir_profiles p LEFT JOIN tenants t ON t.id = p.tenant_id WHERE ${where.join(' AND ')} ORDER BY p.status = 'pendente' DESC, p.created_at DESC LIMIT 300`, args);
    for (const p of rows) p.tierEff = await Dir.tierOf(p);
    const reqs = await T.pq("SELECT r.*, p.name, p.slug FROM dir_requests r JOIN dir_profiles p ON p.id = r.profile_id WHERE r.status = 'novo' ORDER BY r.id DESC LIMIT 50");
    const count = (s) => rows.filter((x) => x.status === s).length;
    const fu = await BemF.funnel(90).catch(() => null);
    send(res, layout(req, 'Bem-Estar Mental', html`<header class="ph"><div><p class="eyebrow">Painel</p><h1>Bem-Estar Mental</h1><p class="muted">Diretório de psicólogos em <a href="${portal()}" target="_blank" rel="noopener">${portal().replace('https://', '')}</a>. Confira o CRP no cadastro do Conselho (cadastro.cfp.org.br) antes de liberar os perfis grátis.</p></div><div class="ph-actions"><a class="btn" href="/diretorio/blog">Blog do portal</a></div></header>
      <section class="tk-kpis"><div class="card"><span>Aguardando CRP</span><b>${count('pendente')}</b></div><div class="card"><span>No ar</span><b>${count('ativo')}</b></div><div class="card"><span>Pedidos de destaque</span><b>${reqs.length}</b></div></section>
      ${fu ? html`<section class="card"><h2>Funil: Bem-Estar Mental → Mentez <small class="muted">· últimos ${fu.days} dias</small></h2>
        <div class="tk-kpis"><div class="card"><span>Perfis grátis no ar</span><b>${fu.free}</b></div><div class="card"><span>Contatos nos perfis grátis</span><b>${fu.attempts}</b><br><small class="muted">pacientes que eles poderiam ter agendado</small></div>
          <div class="card"><span>Contas criadas pelo portal</span><b>${fu.trials.bem || 0}</b><br><small class="muted">${fu.converted} perfil(is) grátis viraram Mentez</small></div><div class="card"><span>Clientes pagantes vindos do portal</span><b>${fu.paying.bem || 0}</b></div></div>
        <p class="muted small">Contas novas por origem (${fu.days} dias): ${Object.entries(fu.trials).map(([k, v]) => `${BemF.SOURCES[k] || k}: ${v}`).join(' · ') || 'nenhuma'}. Pagantes por origem: ${Object.entries(fu.paying).map(([k, v]) => `${BemF.SOURCES[k] || k}: ${v}`).join(' · ') || 'nenhum'}.</p>
        <p class="muted small">Os perfis grátis veem em “Meu perfil” quantos pacientes tentaram falar com eles e o botão para ativar a Mentez com a conta já preenchida. Todo dia 1º, às 9h, recebem por e-mail o relatório do mês com o mesmo convite.</p></section>` : ''}
      ${reqs.length ? html`<section class="card"><h2>Pedidos de destaque</h2><ul class="list">${reqs.map((r) => html`<li class="site-dom"><span><a href="/diretorio/${r.profile_id}"><b>${r.name}</b></a> quer o <b>${Dir.TIERS[r.tier]?.name}</b> (R$ ${Dir.TIERS[r.tier]?.price}/mês)<br><small class="muted">${new Date(r.created_at).toLocaleString('pt-BR')}</small></span>
        <form method="post" action="/diretorio/pedido/${r.id}"><button class="btn btn-sm ghost">Marcar como tratado</button></form></li>`)}</ul><p class="muted small">Com a cobrança da Mentez configurada (Painel → Cobrança), o profissional assina e paga sozinho e o destaque liga automaticamente; estes pedidos manuais só aparecem quando a cobrança não está disponível.</p></section>` : ''}
      <form method="get" class="card tk-filters"><label class="fld"><span>Situação</span><select name="st"><option value="">Todas</option>${Object.entries(ST).map(([k, [l]]) => html`<option value="${k}" ${f.st === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="fld"><span>Buscar</span><input name="q" value="${f.q}" placeholder="nome, e-mail, CRP, cidade"></label><button class="btn btn-sm">Filtrar</button></form>
      <section class="card flush">${rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Profissional</th><th>CRP</th><th>Cidade</th><th>Origem</th><th>Destaque</th><th>Situação</th></tr></thead><tbody>
        ${rows.map((p) => html`<tr data-href="/diretorio/${p.id}"><td><a href="/diretorio/${p.id}">${p.name}</a><br><small class="muted">${p.email || ''}</small></td><td>${p.crp || '—'}${p.crp_uf ? `/${p.crp_uf}` : ''} ${p.crp_ok ? html`<span class="badge b-realizada">conferido</span>` : ''}</td>
          <td>${p.city ? `${p.city} - ${p.uf}` : ''}${p.online ? ' · on-line' : ''}</td><td>${p.kind === 'mentez' ? html`Mentez · ${p.tenant_name || ''}` : 'Perfil grátis'}</td><td>${Dir.TIERS[p.tierEff].name}${p.tier !== 'gratis' && p.tier_until ? html`<br><small class="muted">pago até ${new Date(p.tier_until).toLocaleDateString('pt-BR')}</small>` : ''}${p.bill_sub ? html`<br><small class="muted">assinatura ${Dir.TIERS[p.bill_tier]?.name || ''}: ${p.bill_status}</small>` : ''}</td>
          <td><span class="badge b-${ST[p.status]?.[1] || 'agendada'}">${ST[p.status]?.[0] || p.status}</span></td></tr>`)}</tbody></table></div>` : html`<p class="pad muted">Nenhum perfil ainda.</p>`}</section>`));
  });
  // ---------- Convidar psicólogos (convite em massa, sempre com aceite da pessoa) ----------
  handle.get('/diretorio/convites', need, async (req, res) => {
    const [st, rows] = await Promise.all([Inv.stats(), Inv.list(300)]);
    const n = (k) => st[k] || 0;
    const opened = n('aberto') + n('publicado') + n('recusado');
    const sentTot = n('enviado') + opened;
    const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
    send(res, layout(req, 'Convidar psicólogos', html`<header class="ph"><div><p class="eyebrow"><a href="/diretorio">Bem-Estar Mental</a></p><h1>Convidar psicólogos</h1>
        <p class="muted">Cada pessoa recebe um convite com o perfil já preenchido. Nada vai ao ar sem ela revisar e aceitar, e o CRP é conferido pela equipe. Os envios saem aos poucos (até 8 por minuto); quem não responder recebe um único lembrete depois de 5 dias; quem pedir para não receber nunca mais é contatado.</p></div></header>
      <section class="tk-kpis"><div class="card"><span>Convidados</span><b>${st.total || 0}</b><br><small class="muted">${n('fila')} na fila</small></div><div class="card"><span>Abriram</span><b>${opened}</b><br><small class="muted">${pct(opened, sentTot)} dos enviados</small></div>
        <div class="card"><span>Criaram o perfil</span><b>${n('publicado')}</b><br><small class="muted">${pct(n('publicado'), sentTot)} dos enviados</small></div><div class="card"><span>Viraram clientes Mentez</span><b>${st.mentez || 0}</b></div>
        <div class="card"><span>Não querem receber</span><b>${n('recusado')}</b></div>${n('erro') ? html`<div class="card"><span>Erro no envio</span><b>${n('erro')}</b><form method="post" action="/diretorio/convites/reenviar"><button class="btn ghost btn-sm">Reenviar</button></form></div>` : ''}</section>
      <form method="post" action="/diretorio/convites" class="card form-grid">
        <h2 class="span2">Novo convite</h2>
        <label class="fld span2"><span>Lista: uma pessoa por linha, separando com ponto e vírgula: <b>nome; e-mail; WhatsApp; CRP; cidade; UF</b> (pode colar direto de uma planilha)</span>
          <textarea name="list" rows="8" required placeholder="Ana Souza; ana@email.com; 62 99999-0000; 09/12345; Goiânia; GO"></textarea></label>
        <label class="fld"><span>Enviar por</span><select name="channel"><option value="email">E-mail</option><option value="whatsapp">WhatsApp da Mentez</option><option value="ambos">E-mail e WhatsApp</option></select></label>
        <label class="fld"><span>Origem da lista (só para você)</span><input name="batch" maxlength="60" placeholder="Ex.: Congresso de Psicologia GO 2026"></label>
        <label class="fld span2"><span>Mensagem ({nome} vira o primeiro nome; o link do perfil e o “não quero receber” entram sozinhos)</span><textarea name="message" rows="4" maxlength="1200">${Inv.DEFAULT_MSG}</textarea></label>
        <p class="muted small span2">Use só contatos profissionais obtidos de forma legítima (eventos, parcerias, quem pediu informações). Não use listas compradas.</p>
        <div class="span2 actions"><button class="btn">Adicionar à fila de envio</button></div></form>
      <section class="card flush">${rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pessoa</th><th>Canal</th><th>Situação</th><th>Enviado</th><th>Origem</th></tr></thead><tbody>
        ${rows.map((r) => html`<tr><td>${r.profile_id ? html`<a href="/diretorio/${r.profile_id}">${r.name}</a>` : r.name}<br><small class="muted">${[r.email, r.phone].filter(Boolean).join(' · ')}</small></td>
          <td>${{ email: 'E-mail', whatsapp: 'WhatsApp', ambos: 'E-mail e WhatsApp' }[r.channel] || r.channel}</td><td>${Inv.ST[r.status] || r.status}${r.error ? html`<br><small class="muted">${r.error}</small>` : ''}${r.reminded_at ? html`<br><small class="muted">lembrete enviado</small>` : ''}</td>
          <td>${r.sent_at ? new Date(r.sent_at).toLocaleDateString('pt-BR') : '—'}</td><td>${r.batch || ''}</td></tr>`)}</tbody></table></div>` : html`<p class="pad muted">Nenhum convite ainda.</p>`}</section>`));
  });
  handle.post('/diretorio/convites/reenviar', need, async (req, res) => { const n = await Inv.retry(); res.flash(`${n} convite(s) de volta à fila.`).redirect('/diretorio/convites'); });
  handle.post('/diretorio/convites', need, async (req, res) => {
    try {
      const list = Inv.parseList(req.body.list);
      if (!list.length) throw new Error('Cole ao menos uma linha com nome e e-mail ou WhatsApp.');
      if (list.length > 1000) throw new Error('Envie até 1.000 pessoas por vez.');
      const r = await Inv.create(list, { channel: String(req.body.channel || 'email'), message: String(req.body.message || ''), batch: String(req.body.batch || ''), by: req.admin?.email || '' });
      await log(req, 'bem-convites', null, `${r.added} na fila`);
      res.flash(`${r.added} convite(s) na fila de envio.${r.skipped.length ? ` Ficaram de fora ${r.skipped.length}: ${r.skipped.slice(0, 6).join('; ')}${r.skipped.length > 6 ? '…' : ''}` : ''}`, r.skipped.length ? 'warn' : 'ok');
    } catch (e) { res.flash(e.message, 'err'); }
    res.redirect('/diretorio/convites');
  });
  // ---------- Base da Receita Federal (CNAE 8650-0/03: psicologia e psicanálise) ----------
  const rfFilter = (src) => ({ uf: /^[A-Z]{2}$/.test(String(src.uf || '')) ? src.uf : '', city: str(src.city, 60), kind: RF.KIND[src.kind] ? src.kind : '', st: RF.LST[src.st] ? src.st : '',
    email: src.email === '1' ? '1' : '', mobile: src.mobile === '1' ? '1' : '', person: src.person === '1' ? '1' : '', since: /^\d{4}$/.test(String(src.since || '')) ? src.since : '', q: str(src.q, 80) });
  const rfQs = (f) => new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  handle.get('/diretorio/receita', need, async (req, res) => {
    await Inv.migrate(); await RF.migrate();
    const f = rfFilter(req.query); const pg = Math.max(1, Number(req.query.p) || 1);
    const [sm, runs, r] = await Promise.all([RF.summary(), RF.runs(3), RF.search(f, { limit: 100, offset: (pg - 1) * 100 })]);
    const live = RF.live(); const last = runs[0];
    const pages = Math.ceil(r.total / 100);
    const yrs = []; for (let y = new Date().getFullYear(); y >= 2015; y--) yrs.push(y);
    send(res, layout(req, 'Base da Receita', html`<header class="ph"><div><p class="eyebrow"><a href="/diretorio">Bem-Estar Mental</a></p><h1>Base da Receita Federal</h1>
        <p class="muted">Empresas <b>ativas</b> com a atividade 8650-0/03 (psicologia e psicanálise) nos Dados Abertos do CNPJ. Psicólogo(a)/consultório = atividade principal; clínica = atividade secundária. A Receita atualiza a base todo mês.</p></div>
      <div class="ph-actions">${r.total ? html`<a class="btn ghost" href="/diretorio/receita.csv?${rfQs(f)}">Baixar planilha (CSV)</a>` : ''}</div></header>
      <section class="card rf-run">${RF.isRunning() || last?.status === 'rodando' ? html`<p><b>⏳ Importando a base ${last?.month || ''}…</b> ${live?.text || last?.step || ''} · ${live?.found ?? last?.found ?? 0} encontrada(s) até agora</p><p class="muted small">Leva de 30 a 90 minutos (são ~7 GB de arquivos da Receita, baixados e apagados um por vez). Pode sair desta página; atualize para ver o andamento.</p>`
        : html`<form method="post" action="/diretorio/receita/importar" data-confirm="Baixar e processar a base mais recente da Receita? Leva de 30 a 90 minutos."><p>${last ? html`Última importação: <b>${last.month}</b> · ${{ concluido: 'concluída', erro: 'com erro', interrompido: 'interrompida (o servidor reiniciou)', rodando: 'em andamento' }[last.status] || last.status} em ${new Date(last.finished_at || last.started_at).toLocaleString('pt-BR')}${last.error ? html` · <span class="danger-text">${last.error}</span>` : ''}` : 'A base ainda não foi importada.'}</p>
          <button class="btn">${last ? 'Atualizar com a base mais recente' : 'Importar a base da Receita'}</button></form>`}</section>
      ${sm.total ? html`<section class="tk-kpis"><div class="card"><span>Empresas ativas</span><b>${sm.total.toLocaleString('pt-BR')}</b><br><small class="muted">${sm.psi.toLocaleString('pt-BR')} com psicologia como atividade principal</small></div>
        <div class="card"><span>Com e-mail próprio</span><b>${sm.email.toLocaleString('pt-BR')}</b><br><small class="muted">sem os de contador</small></div><div class="card"><span>Com celular</span><b>${sm.mobile.toLocaleString('pt-BR')}</b></div>
        <div class="card"><span>Prontos para convidar</span><b>${sm.invitable.toLocaleString('pt-BR')}</b><br><small class="muted">psicólogos com nome da pessoa + e-mail próprio</small></div><div class="card"><span>Já convidados</span><b>${sm.invited.toLocaleString('pt-BR')}</b></div></section>
      <form method="get" class="card tk-filters rf-f">
        <label class="fld"><span>UF</span><select name="uf"><option value="">Todas</option>${sm.ufs.map((u) => html`<option value="${u.uf}" ${f.uf === u.uf ? raw('selected') : ''}>${u.uf} (${u.n})</option>`)}</select></label>
        <label class="fld"><span>Cidade</span><input name="city" value="${f.city}" placeholder="Ex.: Goiânia"></label>
        <label class="fld"><span>Tipo</span><select name="kind"><option value="">Todos</option>${Object.entries(RF.KIND).map(([k, l]) => html`<option value="${k}" ${f.kind === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="fld"><span>Situação</span><select name="st"><option value="">Todas</option>${Object.entries(RF.LST).map(([k, l]) => html`<option value="${k}" ${f.st === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="fld"><span>Aberta desde</span><select name="since"><option value="">Qualquer ano</option>${yrs.map((y) => html`<option ${f.since === String(y) ? raw('selected') : ''}>${y}</option>`)}</select></label>
        <label class="fld"><span>Buscar</span><input name="q" value="${f.q}" placeholder="nome, e-mail ou CNPJ"></label>
        <label class="chk"><input type="checkbox" name="person" value="1" ${f.person ? raw('checked') : ''}> com nome da pessoa</label><label class="chk"><input type="checkbox" name="email" value="1" ${f.email ? raw('checked') : ''}> com e-mail próprio</label><label class="chk"><input type="checkbox" name="mobile" value="1" ${f.mobile ? raw('checked') : ''}> com celular</label>
        <button class="btn btn-sm">Filtrar</button></form>
      <form method="post" action="/diretorio/receita/acao" class="card flush">
        <input type="hidden" name="filtro" value="${rfQs(f)}">
        <div class="rf-bar"><span class="muted small">${r.total.toLocaleString('pt-BR')} resultado(s)${pages > 1 ? ` · página ${pg} de ${pages}` : ''}</span>
          <span class="actions"><button class="btn btn-sm" name="acao" value="convidar" data-confirm="Convidar por e-mail os selecionados?">✉️ Convidar selecionados</button>
          <button class="btn ghost btn-sm" name="acao" value="convidar_filtro" data-confirm="Convidar por e-mail até 300 pessoas deste filtro (só psicologia como atividade principal, com nome e e-mail próprio, e ainda não convidadas)?">Convidar até 300 do filtro</button>
          <button class="btn ghost btn-sm" name="acao" value="descartar">Descartar selecionados</button></span></div>
        ${r.rows.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th><input type="checkbox" data-check-all="rf" aria-label="Selecionar todos da página"></th><th>Pessoa / empresa</th><th>Contato</th><th>Cidade</th><th>Aberta em</th><th>Situação</th></tr></thead><tbody>
          ${r.rows.map((l) => html`<tr><td><input type="checkbox" name="cnpj" value="${l.cnpj}" data-recon-item="rf" aria-label="Selecionar"></td>
            <td>${l.person ? html`<b>${l.person}</b><br>` : ''}<small class="${l.person ? 'muted' : ''}">${l.fantasia || l.razao || ''}${l.fantasia && l.razao && l.fantasia !== l.razao ? ` · ${l.razao}` : ''}</small><br><small class="muted">CNPJ ${RF.fmtCnpj(l.cnpj)} · ${l.kind === 'psicologo' ? 'psicologia principal' : 'clínica'}</small></td>
            <td>${l.email ? html`${l.email}${!l.email_ok ? html` <span class="badge b-cancelada" title="Parece e-mail do contador ou repetido em várias empresas">contador?</span>` : ''}<br>` : ''}<small>${[l.mobile && `📱 ${RF.fmtPhone(l.mobile)}`, l.phone1 && l.phone1 !== l.mobile && RF.fmtPhone(l.phone1)].filter(Boolean).join(' · ')}</small></td>
            <td>${l.city || ''}${l.uf ? ` - ${l.uf}` : ''}</td><td>${l.opened ? new Date(l.opened).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : ''}</td>
            <td><span class="badge b-${l.status === 'novo' ? 'agendada' : l.status === 'convidado' ? 'realizada' : 'cancelada'}">${RF.LST[l.status] || l.status}</span>${l.inv_status ? html`<br><small class="muted">${Inv.ST[l.inv_status] || l.inv_status}</small>` : ''}</td></tr>`)}</tbody></table></div>`
          : html`<p class="pad muted">Nada com esses filtros.</p>`}
        ${pages > 1 ? html`<p class="pad rf-pg">${pg > 1 ? html`<a class="btn ghost btn-sm" href="?${rfQs(f)}&p=${pg - 1}">← Anterior</a>` : ''} ${pg < pages ? html`<a class="btn ghost btn-sm" href="?${rfQs(f)}&p=${pg + 1}">Próxima →</a>` : ''}</p>` : ''}
      </form>
      <section class="card"><h2>Como usar com segurança (LGPD)</h2><ul class="small">
        <li>São dados públicos de empresas (CNPJ), usados para um convite profissional ligado à atividade delas. Cada pessoa recebe <b>um</b> convite e no máximo <b>um</b> lembrete, sempre com “não quero receber”; quem recusar nunca mais é contatado.</li>
        <li>Os convites saem <b>só por e-mail</b>. Mensagem de WhatsApp para quem não pediu pode bloquear o número da Mentez (regras do WhatsApp). O celular fica aqui para o contato individual da equipe.</li>
        <li>E-mails que parecem do contador (ou repetidos em 3 ou mais empresas) ficam marcados e não recebem convite.</li>
        <li>A planilha (CSV) tem dados de contato: guarde em local seguro e apague quando não precisar mais. Cada download fica no histórico.</li></ul></section>` : ''}`));
  });
  handle.post('/diretorio/receita/importar', need, async (req, res) => {
    try { const r = await RF.start(req.admin?.email || ''); await log(req, 'bem-receita-importar', null, r.month); res.flash(`Importação da base ${r.month} iniciada. Leva de 30 a 90 minutos.`); }
    catch (e) { res.flash(e.message, 'err'); }
    res.redirect('/diretorio/receita');
  });
  handle.post('/diretorio/receita/acao', need, async (req, res) => {
    const back = `/diretorio/receita?${String(req.body.filtro || '').replace(/[^\w=&%.+-]/g, '')}`;
    try {
      await Inv.migrate();
      const sel = [].concat(req.body.cnpj || []).map((c) => String(c).replace(/\D/g, '')).filter((c) => c.length === 14).slice(0, 500);
      if (req.body.acao === 'descartar') { const n = await RF.discard(sel); await log(req, 'bem-receita-descartar', null, String(n)); res.flash(`${n} descartado(s).`); return res.redirect(back); }
      let leads;
      if (req.body.acao === 'convidar_filtro') leads = await RF.invitable(rfFilter(Object.fromEntries(new URLSearchParams(String(req.body.filtro || '')))), 300);
      else { if (!sel.length) throw new Error('Selecione ao menos uma linha.'); leads = await RF.byCnpjs(sel); }
      const ready = leads.filter((l) => l.person && l.email && l.email_ok && l.status === 'novo');
      const out = leads.length - ready.length;
      if (!ready.length) throw new Error('Nenhum dos selecionados pode ser convidado: é preciso ter o nome da pessoa e e-mail próprio, e ainda não ter sido convidado.');
      const sm = await RF.summary();
      const r = await Inv.create(ready.map((l) => ({ name: l.person, email: l.email, phone: l.mobile || '', crp: '', city: l.city || '', uf: l.uf || '' })), { channel: 'email', batch: `Receita ${sm.month || ''}`.trim(), by: req.admin?.email || '' });
      await RF.syncStatus();
      await log(req, 'bem-receita-convidar', null, `${r.added} na fila`);
      res.flash(`${r.added} convite(s) por e-mail na fila.${out ? ` ${out} sem nome ou e-mail próprio ficaram de fora.` : ''}${r.skipped.length ? ` ${r.skipped.length} pulado(s): ${r.skipped.slice(0, 4).join('; ')}${r.skipped.length > 4 ? '…' : ''}` : ''}`, out || r.skipped.length ? 'warn' : 'ok');
    } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(back);
  });
  handle.get('/diretorio/receita.csv', need, async (req, res) => {
    await Inv.migrate();
    const f = rfFilter(req.query); const r = await RF.search(f, { limit: 20000 });
    await log(req, 'bem-receita-csv', null, `${r.rows.length} linhas`);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['CNPJ', 'Tipo', 'Nome da pessoa', 'Nome fantasia', 'Razão social', 'E-mail', 'E-mail próprio', 'Celular', 'Telefone', 'Cidade', 'UF', 'Aberta em', 'Situação'].map(q).join(';'),
      ...r.rows.map((l) => [RF.fmtCnpj(l.cnpj), l.kind === 'psicologo' ? 'Psicologia principal' : 'Clínica', l.person, l.fantasia, l.razao, l.email, l.email_ok ? 'sim' : 'não', RF.fmtPhone(l.mobile), RF.fmtPhone(l.phone1), l.city, l.uf, l.opened ? new Date(l.opened).toISOString().slice(0, 10) : '', RF.LST[l.status]].map(q).join(';'))];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="receita-psicologia${f.uf ? `-${f.uf}` : ''}.csv"`);
    res.send(`﻿${lines.join('\r\n')}`);
  });
  handle.get('/diretorio/:id', need, async (req, res, next) => {
    const p = await Dir.byId(Number(req.params.id)); if (!p) return next();
    const tier = await Dir.tierOf(p); const st = await Dir.statsOf(p.id);
    send(res, layout(req, p.name, html`<header class="ph"><div><p class="eyebrow"><a href="/diretorio">Bem-Estar Mental</a></p><h1>${p.name}</h1>
      <p class="muted">${p.kind === 'mentez' ? 'Profissional de clínica Mentez' : 'Perfil grátis'} · ${p.email || ''} ${p.phone ? `· ${p.phone}` : ''}</p></div>
      <div class="ph-actions">${p.status === 'ativo' ? html`<a class="btn ghost" href="${portal()}/p/${p.slug}" target="_blank" rel="noopener">Ver perfil</a>` : ''}</div></header>
      <div class="grid2">
        <section class="card"><h2>CRP</h2><p><b>${p.crp || '—'}</b>${p.crp_uf ? ` · ${p.crp_uf}` : ''} ${p.epsi ? '· diz ter cadastro e-Psi' : ''}</p>
          <p>${p.crp_ok ? html`<span class="badge b-realizada">Conferido em ${new Date(p.crp_ok).toLocaleDateString('pt-BR')}</span>` : html`<span class="badge b-agendada">Não conferido</span>`}</p>
          <p class="muted small">Confira em <a href="https://cadastro.cfp.org.br" target="_blank" rel="noopener">cadastro.cfp.org.br</a> se o nome e o número batem e se o registro está ativo.</p>
          <form method="post" action="/diretorio/${p.id}/crp" class="actions"><button class="btn" name="ok" value="1">CRP conferido · liberar perfil</button><button class="btn ghost" name="ok" value="0">Desfazer conferência</button></form></section>
        <section class="card"><h2>Situação e destaque</h2>
          <form method="post" action="/diretorio/${p.id}/ajustes" class="form-grid">
            <label class="fld"><span>Situação</span><select name="status">${Object.entries(ST).map(([k, [l]]) => html`<option value="${k}" ${p.status === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
            <label class="fld"><span>Destaque pago</span><select name="tier">${Object.entries(Dir.TIERS).map(([k, t]) => html`<option value="${k}" ${p.tier === k ? raw('selected') : ''}>${t.name}${t.price ? ` · R$ ${t.price}` : ''}</option>`)}</select></label>
            <label class="fld"><span>Pago até</span><input type="date" name="until" value="${p.tier_until ? new Date(p.tier_until).toISOString().slice(0, 10) : ''}"></label>
            <p class="fld muted small">Em uso agora: <b>${Dir.TIERS[tier].name}</b>${p.kind === 'mentez' ? ' (o maior entre o pago e o incluído no plano da clínica)' : ''}.</p>
            <label class="fld span2"><span>Cidades extras no destaque (Prata: 1, Ouro: 3) — ex.: goiania-go, anapolis-go</span><input name="extra_cities" value="${p.extra_cities || ''}" maxlength="300"></label>
            <label class="fld span2"><span>Temas extras no destaque (Prata: 3, Ouro: 10) — chaves separadas por vírgula</span><input name="extra_temas" value="${p.extra_temas || ''}" maxlength="600" placeholder="${Object.keys(Dir.TEMAS).slice(0, 4).join(', ')}"></label>
            <div class="span2 actions"><button class="btn">Salvar</button></div></form></section>
        <section class="card"><h2>Últimos 30 dias</h2><p>Visitas: <b>${st.view}</b> · WhatsApp: <b>${st.wa}</b> · Agendar: <b>${st.book}</b> · Site: <b>${st.site}</b></p></section>
        ${p.kind === 'gratis' ? html`<section class="card"><h2>Acesso</h2><p class="muted small">Se o link de acesso não chegou (e-mail ou WhatsApp), gere um link e envie você mesmo.</p>
          <form method="post" action="/diretorio/${p.id}/link"><button class="btn ghost">Gerar link de acesso (24 h)</button></form>${req.query.link ? html`<p><input class="bk-url" readonly value="${req.query.link}"> <button class="chip" type="button" data-copy-text="${req.query.link}">Copiar</button></p>` : ''}</section>` : ''}
      </div>`));
  });
  handle.post('/diretorio/:id/crp', need, async (req, res) => {
    const ok = req.body.ok === '1';
    await T.pq(`UPDATE dir_profiles SET crp_ok = ${ok ? 'NOW()' : 'NULL'}, status = IF(? AND status = 'pendente', 'ativo', status) WHERE id = ?`, [ok ? 1 : 0, Number(req.params.id)]);
    await log(req, 'bem-crp', null, `${req.params.id} ${ok ? 'conferido' : 'desfeito'}`); res.flash(ok ? 'CRP conferido. O perfil está no ar.' : 'Conferência desfeita.').redirect(`/diretorio/${req.params.id}`);
  });
  handle.post('/diretorio/:id/ajustes', need, async (req, res) => {
    const tier = Dir.TIERS[req.body.tier] ? req.body.tier : 'gratis'; const status = ST[req.body.status] ? req.body.status : 'pendente';
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.until || '')) ? req.body.until : null;
    const lim = (v, n, ok) => String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(ok).slice(0, n).join(',') || null;
    await T.pq('UPDATE dir_profiles SET status = ?, tier = ?, tier_until = ?, extra_cities = ?, extra_temas = ? WHERE id = ?', [status, tier, tier === 'gratis' ? null : until, lim(req.body.extra_cities, Dir.TIERS[tier].cities, (x) => /^[a-z0-9-]+-[a-z]{2}$/.test(x)), lim(req.body.extra_temas, Dir.TIERS[tier].temas, (x) => !!Dir.TEMAS[x]), Number(req.params.id)]);
    await log(req, 'bem-ajustes', null, `${req.params.id} ${status} ${tier} ${until || ''}`); res.flash('Perfil atualizado.').redirect(`/diretorio/${req.params.id}`);
  });
  handle.post('/diretorio/:id/link', need, async (req, res) => {
    const tok = await Dir.newToken(Number(req.params.id));
    await log(req, 'bem-link', null, req.params.id);
    res.redirect(`/diretorio/${req.params.id}?link=${encodeURIComponent(`${portal()}/acesso/${tok}`)}`);
  });
  handle.post('/diretorio/pedido/:id', need, async (req, res) => { await T.pq("UPDATE dir_requests SET status = 'feito' WHERE id = ?", [Number(req.params.id)]); res.redirect('/diretorio'); });
}
