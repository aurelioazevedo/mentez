// Painel → Bem-Estar Mental → Blog: chave e modelo da IA, pauta, escrita, revisão e agenda de publicação.
import * as Blog from '../lib/bemblog.js';
import * as Audio from '../lib/bemaudio.js';
import * as Dir from '../lib/directory.js';
import * as Agent from '../lib/agent.js';
import * as Stock from '../lib/stock.js';
import * as BI from '../lib/bemimages.js';
import { md } from '../lib/siteblog.js';
import { html, raw } from '../lib/html.js';
import { send } from '../lib/router.js';

const P = '/diretorio/blog';
const portal = () => `https://${[...Dir.hosts()][0] || 'bemestarmental.com.br'}`;
const usd = (n) => `US$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const when = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const BADGE = { pauta: 'agendada', gerando: 'agendada', revisao: 'falta', fila: 'agendada', publicado: 'realizada', erro: 'cancelada' };
const sel = (name, dict, v) => html`<select name="${name}">${Object.entries(dict).map(([k, l]) => html`<option value="${k}" ${k === v ? raw('selected') : ''}>${l}</option>`)}</select>`;

export function mount(handle, { need, layout, log }) {
  handle.use(/^\/diretorio\/(blog|publicidade|pronuncia)(\/|$)/, (req, res, next) => { Blog.migrate().then(() => Audio.migrate()).then(() => next(), next); });

  handle.get(P, need, async (req, res) => {
    const c = await Blog.config(); const all = await Blog.counts(); const byA = await Blog.countsByAudience(); const u = await Blog.usage();
    const A = req.query.a === 'profissional' ? 'profissional' : 'paciente'; const n = byA[A] || {};
    const f = Blog.ST[req.query.st] ? req.query.st : '';
    const rows = await Blog.listAdmin(f, A);
    const imgs = await BI.infoMany(rows.map((r) => r.id)).catch(() => new Map());
    const running = Blog.state.busy || Blog.state.pauta || (all.gerando || 0) > 0;
    const est = u.perPost.n ? u.perPost.cost : (Agent.MODELS[c.model].in * 1500 + Agent.MODELS[c.model].out * 3000) / 1e6;
    const pend = await Audio.pending(); const totAud = (all.fila || 0) + (all.publicado || 0);
    const audN = { total: totAud, ready: Math.max(0, totAud - pend.length) };
    const q = (o) => `${P}?a=${A}${o.st ? `&st=${o.st}` : ''}`;
    const temas = A === 'profissional' ? Blog.TEMAS_PRO : Blog.TEMAS_PAC;
    const AUDS = { paciente: ['Para pacientes', 'Quem procura ajuda: sintomas, terapia, relacionamentos…', '/blog'], profissional: ['Para profissionais', 'Psicólogos: gestão, marketing ético, LGPD… e a Mentez', '/blog/profissionais'] };
    const steps = [['pauta', 'Na pauta'], ['gerando', 'Escrevendo'], ['revisao', 'Para revisar'], ['fila', 'Agendados'], ['publicado', 'Publicados']];
    send(res, layout(req, 'Blog · Bem-Estar Mental', html`${running ? raw('<meta http-equiv="refresh" content="20">') : ''}
      <header class="ph"><div><p class="eyebrow"><a href="/diretorio">Bem-Estar Mental</a></p><h1>Blog</h1>
        <p class="muted">Escritos com IA, revisados aqui e publicados ${c.perWeek} por semana (seg. a sex.), alternando os dois públicos conforme a fila.</p></div>
        <div class="ph-actions"><a class="btn ghost" href="/diretorio/publicidade">Publicidade</a><a class="btn ghost" href="${P}/configuracoes">⚙ Configurações</a></div></header>
      ${Blog.state.note ? html`<p class="flash err">${Blog.state.note}</p>` : ''}
      ${running ? html`<p class="flash">${Blog.state.pauta ? 'Criando a pauta…' : 'Escrevendo artigos, um de cada vez (cerca de 1 minuto cada)…'} Esta página se atualiza sozinha.</p>` : ''}
      ${!c.key ? html`<p class="flash err">Cole a chave da Anthropic em <a href="${P}/configuracoes">Configurações</a> para começar.</p>` : ''}

      <nav class="bb-aud" aria-label="Público dos artigos">${Object.entries(AUDS).map(([k, [t, d, url]]) => { const m = byA[k] || {}; return html`<a class="bb-audc${k === A ? ' on' : ''}" href="${P}?a=${k}" aria-current="${k === A ? 'page' : 'false'}">
        <span class="bb-audc-h"><b>${t}</b><small>${d}</small></span>
        <span class="bb-audc-n"><span><b>${m.publicado || 0}</b><small>publicados</small></span><span><b>${m.fila || 0}</b><small>agendados</small></span><span><b>${m.revisao || 0}</b><small>para revisar</small></span><span><b>${m.pauta || 0}</b><small>na pauta</small></span></span>
        <small class="bb-audc-url">${portal().replace('https://', '')}${url}</small></a>`; })}</nav>

      <ol class="bb-pipe" aria-label="Andamento">${steps.map(([k, l]) => html`<li class="${f === k ? 'on' : ''}"><a href="${q({ st: k })}"><b>${n[k] || 0}</b><span>${l}</span></a></li>`)}</ol>

      <section class="card bb-create"><header><h2>Criar e escrever · ${AUDS[A][0].toLowerCase()}</h2><small class="muted">Estimativa: <b>${usd(est)}</b> por artigo (${Agent.MODELS[c.model].label.split(' —')[0]}) · 30 artigos ≈ <b>${usd(est * 30)}</b></small></header>
        <div class="bb-steps">
          <form method="post" action="${P}/pauta" class="bb-step"><input type="hidden" name="audience" value="${A}">
            <span class="bb-num">1</span><h3>Ideias para a pauta</h3><p class="muted small">A IA sugere títulos ${A === 'profissional' ? 'como os psicólogos pesquisam no Google' : 'como as pessoas pesquisam no Google'}, sem repetir os que já existem.</p>
            <div class="bb-row"><label class="fld"><span>Quantas</span><input name="n" type="number" min="1" max="200" value="${(n.pauta || 0) + (n.publicado || 0) ? 25 : 30}"></label><button class="btn" ${!c.key || running ? raw('disabled') : ''}>Criar pauta</button></div></form>
          <form method="post" action="${P}/gerar" class="bb-step"><input type="hidden" name="audience" value="${A}">
            <span class="bb-num">2</span><h3>Escrever os artigos</h3><p class="muted small">${n.pauta ? `${n.pauta} título(s) na pauta. Um de cada vez, cerca de 1 minuto cada.` : 'A pauta está vazia: crie ideias no passo 1.'}${c.auto ? ' A escrita automática também mantém artigos prontos à frente.' : ''}</p>
            <div class="bb-row"><label class="fld"><span>Quantos</span><input name="n" type="number" min="1" max="200" value="${Math.min(10, n.pauta || 10)}"></label><button class="btn" ${!c.key || running || !(n.pauta || n.erro) ? raw('disabled') : ''}>Escrever agora</button></div></form>
          <div class="bb-step"><span class="bb-num">3</span><h3>Revisar e agendar</h3><p class="muted small">${n.revisao ? `${n.revisao} artigo(s) esperando revisão. Ao aprovar, entram na agenda e ganham áudio e foto.` : 'Nada para revisar agora.'}</p>
            <div class="bb-row">${n.revisao ? html`<a class="btn" href="${q({ st: 'revisao' })}">Revisar</a>` : ''}${(n.revisao || 0) > 1 ? html`<form method="post" action="${P}/aprovar-todos" data-confirm="Agendar os ${n.revisao} artigos em revisão sem abrir um por um?"><input type="hidden" name="audience" value="${A}"><button class="btn ghost">Aprovar todos</button></form>` : ''}</div></div>
        </div>
        <details class="bb-manual"><summary>Adicionar um título à mão</summary>
          <form method="post" action="${P}/ideia" class="form-grid"><input type="hidden" name="audience" value="${A}"><label class="fld span2"><span>Título</span><input name="title" required maxlength="160"></label>
            <label class="fld"><span>Tema</span>${sel('tema', temas, Object.keys(temas)[0])}</label><label class="fld"><span>Palavra-chave</span><input name="keyword" maxlength="120"></label>
            <label class="fld span2"><span>O que o artigo deve responder (opcional)</span><input name="angle" maxlength="400"></label><div class="span2 actions"><button class="btn ghost">Adicionar à pauta</button></div></form></details>
      </section>

      <section class="card flush"><header class="bb-listh"><h2>Artigos · ${AUDS[A][0].toLowerCase()}</h2>
        <nav class="tabs">${[['', 'Todos'], ...Object.entries(Blog.ST)].map(([k, l]) => html`<a href="${q({ st: k })}" class="${f === k ? 'on' : ''}">${l}${k && n[k] ? ` (${n[k]})` : ''}</a>`)}</nav></header>
        ${rows.length ? html`<form method="post" action="${P}/lote" class="bb-bulk"><input type="hidden" name="back" value="${q({ st: f })}">
          <div class="bb-bulkbar"><label class="bb-all"><input type="checkbox" data-check-all="bb"> Selecionar todos</label>
            <span class="actions"><button class="btn btn-sm" name="acao" value="publicar" data-confirm="Publicar agora os artigos selecionados (os que estão em revisão ou agendados)?">Publicar agora</button>
            <button class="btn ghost btn-sm" name="acao" value="agendar">Agendar</button>
            <button class="btn ghost btn-sm" name="acao" value="despublicar" data-confirm="Tirar do ar os artigos selecionados? Eles voltam para revisão.">Despublicar</button></span></div>
          <div class="tbl-wrap"><table class="tbl bb-tbl"><thead><tr><th class="bb-ck"></th><th class="bb-th">Foto</th><th>Artigo</th><th>Tema</th><th>Situação</th><th>Publicação</th><th>Custo</th></tr></thead><tbody>
        ${rows.map((p) => { const im = imgs.get(p.id); return html`<tr data-href="${P}/${p.id}"><td class="bb-ck"><label><input type="checkbox" name="id" value="${p.id}" data-recon-item="bb" aria-label="Selecionar ${p.title}"></label></td>
          <td class="bb-th">${im ? html`<img src="${P}/${p.id}/img.webp?s=1&v=${im.v || 1}" alt="" width="96" height="54" loading="lazy" decoding="async">` : html`<a class="bb-noimg" href="${P}/${p.id}/imagens" title="Escolher foto">sem foto</a>`}</td>
          <td><a href="${P}/${p.id}">${p.title}</a>${p.error ? html`<br><small class="muted">${p.error}</small>` : ''}${p.risks ? html`<br><small class="muted">⚠ ${p.risks}</small>` : ''}</td>
          <td>${Blog.TEMAS[p.tema] || p.tema}</td><td><span class="badge b-${BADGE[p.status]}">${Blog.ST[p.status]}</span></td>
          <td>${p.status === 'publicado' ? when(p.published_at) : p.status === 'fila' ? when(p.publish_at) : ''}</td><td>${Number(p.cost) ? usd(p.cost) : ''}</td></tr>`; })}</tbody></table></div></form>` : html`<p class="pad muted">${f ? 'Nada aqui.' : 'Nenhum artigo ainda. Crie a pauta no passo 1.'}</p>`}</section>

      <section class="bb-usage"><div class="card"><span>Gasto no mês</span><b>${usd(u.month.cost)}</b><small class="muted">${c.budget ? `limite ${usd(c.budget)}` : 'sem limite'} · desde o início ${usd(u.all.cost)}</small></div>
        <div class="card"><span>Tokens no mês</span><b>${num(u.month.inTok + u.month.outTok)}</b><small class="muted">${num(u.month.inTok)} enviados · ${num(u.month.outTok)} gerados</small></div>
        <div class="card"><span>Áudios prontos</span><b>${audN.ready} / ${audN.total}</b><small class="muted">${Audio.queue.busy ? `gerando: ${Audio.queue.current.slice(0, 40)}` : Audio.queue.error || `voz ${Audio.VOICE_NAME}`}</small></div></section>`));
  });

  // ---------- Configurações do blog (abas): geral (IA e agenda), imagens e pronúncia ----------
  const CF = `${P}/configuracoes`;
  const cfgTabs = (on) => html`<nav class="tabs">${[['', 'Configuração geral'], ['imagens', 'Imagens (APIs)'], ['pronuncia', 'Voz e pronúncia']].map(([k, l]) => html`<a href="${CF}${k ? `/${k}` : ''}" class="${on === k ? 'on' : ''}">${l}</a>`)}</nav>`;
  const cfgHead = (on) => html`<header class="ph"><div><p class="eyebrow"><a href="/diretorio">Bem-Estar Mental</a> · <a href="${P}">Blog</a></p><h1>Configurações do blog</h1>
    <p class="muted">IA que escreve os artigos e agenda de publicação, bancos de imagens, voz e pronúncia do áudio.</p></div></header>${cfgTabs(on)}`;
  handle.get(CF, need, async (req, res) => {
    const c = await Blog.config();
    send(res, layout(req, 'Configurações · Blog', html`${cfgHead('')}
        <section class="card"><h2>Configuração</h2>
          <form method="post" action="${P}/config" class="form-grid">
            <label class="fld span2"><span>Chave da API da Anthropic ${c.key ? html`<small class="muted">· salva (${c.keyHint})</small>` : ''}</span><input name="key" type="password" autocomplete="off" placeholder="${c.key ? 'Deixe em branco para manter' : 'sk-ant-…'}"></label>
            <label class="fld span2"><span>Modelo</span>${sel('model', Object.fromEntries(Object.entries(Agent.MODELS).map(([k, m]) => [k, `${m.label} · US$ ${m.in} / ${m.out} por milhão`])), c.model)}</label>
            <label class="fld"><span>Artigos por semana</span><input name="perWeek" type="number" min="1" max="35" value="${c.perWeek}"></label>
            <label class="fld"><span>Limite de gasto por mês (US$)</span><input name="budget" inputmode="decimal" value="${c.budget}"></label>
            <label class="fld"><span>Manter prontos à frente</span><input name="ahead" type="number" min="0" max="200" value="${c.ahead}"></label>
            <label class="fld check"><input type="checkbox" name="auto" value="1" ${c.auto ? raw('checked') : ''}><span>Escrever sozinho da pauta para manter os prontos</span></label>
            <label class="fld check span2"><input type="checkbox" name="review" value="1" ${c.review ? raw('checked') : ''}><span>Revisar cada artigo antes de agendar (recomendado)</span></label>
            ${c.key ? html`<label class="fld check span2"><input type="checkbox" name="clearKey" value="1"><span>Apagar a chave salva</span></label>` : ''}
            <div class="span2 actions"><button class="btn">Salvar</button></div></form>
          <p class="muted small">A chave fica cifrada no banco e não aparece de novo. Horários: ${c.perWeek} por semana, de segunda a sexta (9h, depois 15h, 12h, 18h…, horário de Brasília).</p></section>
    `));
  });
  handle.get(`${CF}/imagens`, need, async (req, res) => {
    send(res, layout(req, 'Imagens · Blog', html`${cfgHead('imagens')}
        ${await (async () => { const sc = await Stock.config(); return html`<section class="card"><h2>Imagens dos artigos</h2>
          <p class="muted small">Fotos grátis para uso comercial, escolhidas sozinhas pelo tema (sem repetir) e gravadas leves em WebP (capa de 1200 px e miniatura de 480 px, em geral 60 a 150 KB por artigo). Valem também para os blogs das clínicas.</p>
          <form method="post" action="${P}/imagens" class="form-grid">
            <label class="fld"><span>Chave do Pexels ${sc.pexels ? html`<small class="muted">· salva</small>` : ''}</span><input name="pexels" type="password" autocomplete="off" placeholder="${sc.pexels ? 'Deixe em branco para manter' : 'pexels.com/api (grátis)'}"></label>
            <label class="fld"><span>Chave do Pixabay ${sc.pixabay ? html`<small class="muted">· salva</small>` : ''}</span><input name="pixabay" type="password" autocomplete="off" placeholder="${sc.pixabay ? 'Deixe em branco para manter' : 'pixabay.com/api/docs (grátis)'}"></label>
            <label class="fld check"><input type="checkbox" name="openverse" value="1" ${sc.openverse ? raw('checked') : ''}><span>Mostrar também o Openverse na busca manual (não precisa de chave, mas o acervo é misto: não é usado na escolha automática)</span></label>
            <label class="fld check"><input type="checkbox" name="auto" value="1" ${sc.auto ? raw('checked') : ''}><span>Escolher a foto sozinho para cada artigo (precisa da chave do Pexels ou do Pixabay)</span></label>
            ${sc.pexels ? html`<label class="fld check"><input type="checkbox" name="pexels_clear" value="1"><span>Apagar a chave do Pexels</span></label>` : ''}${sc.pixabay ? html`<label class="fld check"><input type="checkbox" name="pixabay_clear" value="1"><span>Apagar a chave do Pixabay</span></label>` : ''}
            <div class="span2 actions"><button class="btn">Salvar</button></div></form></section>`; })()}
    `));
  });
  handle.post(`${P}/config`, need, async (req, res) => {
    try {
      const before = (await Blog.config()).perWeek;
      await Blog.saveConfig(req.body);
      if ((await Blog.config()).perWeek !== before) await Blog.reschedule();
      await log(req, 'bem-blog-config', null, `${req.body.model} ${req.body.perWeek}/sem ${req.body.key ? 'chave nova' : ''}`);
      res.flash('Configuração salva.');
    } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(`${P}/configuracoes`);
  });
  handle.post(`${P}/imagens`, need, async (req, res) => {
    try { await Stock.saveConfig(req.body); await log(req, 'bem-blog-imagens', null, ''); res.flash('Bancos de imagens salvos. Os artigos sem foto recebem uma nos próximos minutos.'); } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(`${P}/configuracoes/imagens`);
  });
  handle.get(`${P}/stock/thumb`, need, (req, res) => Stock.thumbProxy(req, res));
  handle.get(`${P}/:id/img.webp`, need, async (req, res, next) => { const r = await BI.data(Number(req.params.id), req.query.s ? 'small' : 'big'); if (!r) return next(); res.set('Cache-Control', 'private, max-age=60').type('image/webp').send(r.d); });
  handle.get(`${P}/:id/imagens`, need, async (req, res, next) => {
    const p = await Blog.byId(Number(req.params.id)); if (!p) return next();
    const on = await Stock.ready(); const qv = String(req.query.q || '').trim().slice(0, 80) || Stock.queryFor(p.title, p.tema);
    const items = on ? await Stock.search(qv, { per: 10 }) : [];
    send(res, layout(req, 'Foto do artigo', html`<header class="ph"><div><p class="eyebrow"><a href="${P}/${p.id}">${p.title}</a></p><h1>Escolher a foto</h1></div></header>
      <section class="card stack"><form method="get" class="kb-search" role="search"><input name="q" value="${qv}" maxlength="80" aria-label="Buscar fotos"><button class="btn">Buscar</button></form>
        <p class="muted small">Termos em inglês trazem mais resultados. Evite fotos de sofrimento explícito; prefira imagens calmas e acolhedoras.</p>
        ${!on ? html`<p class="flash warn">Ligue ao menos um banco de imagens na página do Blog.</p>` : items.length ? html`<div class="stock-grid">${items.map((it) => html`<form method="post" action="${P}/${p.id}/imagens" class="stock-it"><input type="hidden" name="it" value="${Stock.pack(it)}">
          <button title="Usar esta foto"><img src="${Stock.thumbUrl(`${P}/stock/thumb`, it)}" alt="" title="${it.alt}" loading="lazy"></button><small>${Stock.creditOf(it)}</small></form>`)}</div>` : html`<p class="muted">Nada encontrado. Tente outras palavras.</p>`}
        <div class="actions"><a class="btn ghost" href="${P}/${p.id}">Voltar</a></div></section>`));
  });
  handle.post(`${P}/:id/imagens`, need, async (req, res, next) => {
    const id = Number(req.params.id); const p = await Blog.byId(id); if (!p) return next();
    try {
      if (req.body.acao === 'remover') { await BI.remove(id); res.flash('Foto removida.'); }
      else if (req.body.acao === 'auto') { const it = await BI.auto(p); res.flash(it ? 'Foto escolhida automaticamente.' : 'Nenhuma foto encontrada.', it ? 'ok' : 'warn'); }
      else { const it = Stock.unpack(req.body.it); if (!it) throw new Error('Foto inválida.'); await BI.setFromItem(id, it); res.flash('Foto escolhida.'); }
      await log(req, 'bem-blog-foto', null, String(id));
    } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(`${P}/${id}`);
  });
  handle.post(`${P}/pauta`, need, async (req, res) => {
    const ok = Blog.generatePauta(Number(req.body.n) || 100, req.body.audience === 'profissional' ? 'profissional' : 'paciente');
    await log(req, 'bem-blog-pauta', null, String(req.body.n));
    res.flash(ok ? 'Criando a pauta. Leva alguns minutos; a lista aparece aqui.' : 'Já há uma pauta sendo criada.', ok ? 'ok' : 'err').redirect(`${P}?a=${req.body.audience === 'profissional' ? 'profissional' : 'paciente'}&st=pauta`);
  });
  handle.post(`${P}/gerar`, need, async (req, res) => {
    const aud = req.body.audience === 'profissional' ? 'profissional' : 'paciente';
    const ok = await Blog.generateNext(Number(req.body.n) || 10, aud);
    await log(req, 'bem-blog-gerar', null, String(req.body.n));
    res.flash(ok ? 'Escrevendo os artigos. Eles aparecem em “Para revisar”.' : 'Já há artigos sendo escritos (ou a pauta está vazia).', ok ? 'ok' : 'err').redirect(`${P}?a=${aud}`);
  });
  handle.post(`${P}/lote`, need, async (req, res) => {
    const ids = [].concat(req.body.id || []).map(Number).filter((x) => x > 0).slice(0, 500);
    const back = String(req.body.back || P).startsWith(P) ? String(req.body.back) : P;
    if (!ids.length) { res.flash('Selecione ao menos um artigo.', 'err'); return res.redirect(back); }
    let n = 0; let msg = '';
    if (req.body.acao === 'publicar') { n = await Blog.publishMany(ids); msg = `${n} artigo(s) publicado(s) agora.`; }
    else if (req.body.acao === 'despublicar') { n = await Blog.unpublishMany(ids); msg = `${n} artigo(s) tirado(s) do ar (voltaram para revisão).`; }
    else if (req.body.acao === 'agendar') { n = await Blog.approveMany(ids); msg = `${n} artigo(s) agendado(s).`; }
    else return res.redirect(back);
    if (n) Audio.kick();
    await log(req, `bem-blog-lote-${req.body.acao}`, null, `${n}/${ids.length}`);
    res.flash(`${msg}${n < ids.length ? ` ${ids.length - n} não se aplicava(m) (ex.: ainda na pauta ou já nessa situação).` : ''}`, n < ids.length ? 'warn' : 'ok').redirect(back);
  });
  handle.post(`${P}/aprovar-todos`, need, async (req, res) => {
    const aud = req.body.audience === 'profissional' ? 'profissional' : 'paciente';
    const ids = (await Blog.listAdmin('revisao', aud)).map((p) => p.id);
    for (const id of ids) await Blog.approve(id);
    Audio.kick();
    await log(req, 'bem-blog-aprovar', null, `${ids.length}`);
    res.flash(`${ids.length} artigos agendados.`).redirect(`${P}?a=${aud}&st=fila`);
  });
  handle.post(`${P}/ideia`, need, async (req, res) => {
    try { await Blog.addIdea(req.body); res.flash('Título adicionado à pauta.'); } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(`${P}?a=${req.body.audience === 'profissional' ? 'profissional' : 'paciente'}&st=pauta`);
  });

  handle.get(`${P}/:id`, need, async (req, res, next) => {
    const p = await Blog.byId(Number(req.params.id)); if (!p) return next();
    const words = String(p.body || '').split(/\s+/).filter(Boolean).length;
    const live = p.status === 'publicado' || (p.status === 'fila' && new Date(p.publish_at) <= new Date());
    send(res, layout(req, p.title, html`${p.status === 'gerando' ? raw('<meta http-equiv="refresh" content="15">') : ''}
      <header class="ph"><div><p class="eyebrow"><a href="${P}">Blog</a></p><h1>${p.title}</h1>
        <p class="muted"><span class="badge b-${BADGE[p.status]}">${Blog.ST[p.status]}</span> ${p.status === 'fila' ? `· publica ${when(p.publish_at)}` : ''}${p.status === 'publicado' ? `· publicado ${when(p.published_at)}` : ''}
          ${words ? ` · ${num(words)} palavras` : ''}${Number(p.cost) ? ` · ${usd(p.cost)} (${num(p.in_tok)} + ${num(p.out_tok)} tokens${p.model ? `, ${p.model}` : ''})` : ''}</p></div>
        <div class="ph-actions">${live ? html`<a class="btn ghost" href="${p.audience === 'profissional' ? Blog.mentezSite() : portal()}/blog/${p.slug}" target="_blank" rel="noopener">Ver no site</a>` : ''}</div></header>
      ${p.error ? html`<p class="flash err">${p.error}</p>` : ''}${p.risks ? html`<p class="flash err">Atenção ao revisar: ${p.risks}</p>` : ''}
      <div class="actions">
        ${['revisao', 'erro'].includes(p.status) && p.body ? html`<form method="post" action="${P}/${p.id}/aprovar"><button class="btn">Aprovar e agendar</button></form>` : ''}
        ${p.status !== 'publicado' && p.body ? html`<form method="post" action="${P}/${p.id}/publicar" data-confirm="Publicar agora, fora da agenda?"><button class="btn ghost">Publicar agora</button></form>` : ''}
        ${['fila', 'publicado'].includes(p.status) ? html`<form method="post" action="${P}/${p.id}/despublicar"><button class="btn ghost">Tirar do ar / da agenda</button></form>` : ''}
        ${p.status !== 'gerando' ? html`<form method="post" action="${P}/${p.id}/escrever" ${p.body ? raw('data-confirm="Escrever de novo? O texto atual será substituído."') : ''}><button class="btn ghost">${p.body ? 'Escrever de novo com IA' : 'Escrever com IA'}</button></form>` : ''}
        <form method="post" action="${P}/${p.id}/apagar" data-confirm="Apagar este artigo?"><button class="btn ghost danger">Apagar</button></form>
      </div>
      ${await (async () => { const im = await BI.infoOf(p.id).catch(() => null); const cr = BI.creditOf(im);
        return html`<section class="card bb-img"><h2>Foto do artigo</h2>${im ? html`<img src="${P}/${p.id}/img.webp?v=${im.v}" alt="${im.alt || ''}" width="${im.w}" height="${im.h}"><p class="muted small">${cr?.text || ''} · ${Math.round(im.bytes / 1024)} KB (capa + miniatura, WebP)</p>` : html`<p class="muted small">Sem foto ainda. ${(await Stock.readyAuto()) ? 'Os artigos prontos recebem uma sozinhos em alguns minutos, ou escolha abaixo.' : (await Stock.ready()) ? 'Para a escolha automática, cadastre a chave grátis do Pexels na página do Blog; ou escolha abaixo.' : 'Ligue um banco de imagens na página do Blog.'}</p>`}
          <div class="actions"><a class="btn btn-sm" href="${P}/${p.id}/imagens">${im ? 'Trocar a foto' : 'Escolher a foto'}</a>
            <form method="post" action="${P}/${p.id}/imagens"><button class="btn ghost btn-sm" name="acao" value="auto">Escolher sozinho</button></form>
            ${im ? html`<form method="post" action="${P}/${p.id}/imagens"><button class="btn ghost btn-sm" name="acao" value="remover">Remover</button></form>` : ''}</div></section>`; })()}
      ${await (async () => { const a = await Audio.audioOf(p.id); const fresh = a && (await Audio.audioFresh(p));
        return html`<section class="card"><h2>Áudio do artigo</h2>${fresh ? html`<p class="muted small">Voz ${Audio.VOICE_NAME} · ${Math.round(Number(a.duration) / 60)} min ${Math.round(Number(a.duration) % 60)} s · gerado em ${new Date(a.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p><audio controls preload="none" src="${P}/${p.id}/audio.mp3?v=${a.hash.slice(0, 8)}" style="width:100%"></audio>`
          : html`<p class="muted small">${['fila', 'publicado'].includes(p.status) ? (a ? 'O texto mudou: o áudio novo entra na fila e é gerado sozinho (alguns minutos).' : 'Na fila: o áudio é gerado sozinho em alguns minutos (cerca de 1 minuto de processamento por minuto de áudio).') : 'O áudio é gerado quando o artigo for aprovado.'}${Audio.queue.busy ? ` Gerando agora: ${Audio.queue.current}.` : ''}${Audio.queue.error ? ` ${Audio.queue.error}` : ''}</p>`}
          ${['fila', 'publicado'].includes(p.status) ? html`<form method="post" action="${P}/${p.id}/audio"><button class="btn ghost btn-sm">Gerar o áudio de novo</button></form>` : ''}</section>`; })()}
      <div class="grid2">
        <form method="post" action="${P}/${p.id}" class="card form-grid">
          <label class="fld span2"><span>Título</span><input name="title" value="${p.title}" required maxlength="160"></label>
          <label class="fld"><span>Tema</span>${sel('tema', Blog.TEMAS, p.tema)}</label><label class="fld"><span>Endereço</span><input name="slug" value="${p.slug}" maxlength="110"></label>
          <label class="fld"><span>Palavra-chave</span><input name="keyword" value="${p.keyword || ''}" maxlength="120"></label><label class="fld"><span>Ângulo</span><input name="angle" value="${p.angle || ''}" maxlength="400"></label>
          <label class="fld span2"><span>Resumo</span><textarea name="excerpt" rows="2" maxlength="320">${p.excerpt || ''}</textarea></label>
          <label class="fld span2"><span>Descrição no Google (até 155 caracteres)</span><input name="seo" value="${p.seo || ''}" maxlength="180"></label>
          <label class="fld span2"><span>Texto (## subtítulo, ### pergunta, - lista, **negrito**)</span><textarea name="body" rows="22">${p.body || ''}</textarea></label>
          <div class="span2 actions"><button class="btn">Salvar</button></div></form>
        <section class="card prose-preview"><h2>Prévia</h2>${p.body ? html`<p class="muted">${p.excerpt || ''}</p>${raw(md(p.body))}` : html`<p class="muted">Ainda sem texto.</p>`}</section>
      </div>`));
  });
  handle.get(`${P}/:id/audio.mp3`, need, async (req, res, next) => { const a = await Audio.audioData(Number(req.params.id)); if (!a) return next(); Audio.sendMp3(req, res, a.mp3, a.hash, 'private, max-age=300'); });
  handle.post(`${P}/:id/audio`, need, async (req, res) => { await Audio.removeAudio(Number(req.params.id)); Audio.kick(); await log(req, 'bem-blog-audio', null, req.params.id); res.flash('O áudio vai ser gerado de novo em alguns minutos.').redirect(`${P}/${req.params.id}`); });
  const act = (path, fn, msg) => handle.post(`${P}/:id/${path}`, need, async (req, res) => {
    const id = Number(req.params.id);
    try { const r = await fn(id); await log(req, `bem-blog-${path}`, null, String(id)); res.flash(typeof msg === 'function' ? msg(r) : msg); } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(path === 'apagar' ? P : `${P}/${id}`);
  });
  act('aprovar', (id) => Blog.approve(id).then((d) => { Audio.kick(); return d; }), (d) => `Agendado para ${when(d)}. O áudio é gerado sozinho.`);
  act('publicar', (id) => Blog.publishNow(id).then(() => Audio.kick()), 'Publicado. O áudio é gerado sozinho em alguns minutos.');
  act('despublicar', (id) => Blog.unpublish(id), 'O artigo voltou para revisão.');
  act('escrever', (id) => Blog.generateMany([id]) || Promise.reject(new Error('Já há artigos sendo escritos. Tente em alguns minutos.')), 'Escrevendo… leva cerca de 1 minuto.');
  act('apagar', (id) => Blog.remove(id), 'Artigo apagado.');
  handle.post(`${P}/:id`, need, async (req, res) => {
    try { await Blog.save(Number(req.params.id), req.body); res.flash('Salvo.'); } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(`${P}/${Number(req.params.id)}`);
  });

  // ---------- Publicidade: vinhetas em áudio + cartão no meio do artigo ----------
  const AD = '/diretorio/publicidade';
  const spotForm = (sp = {}) => html`<form method="post" action="${AD}${sp.id ? `/${sp.id}` : ''}" class="card form-grid">
      <label class="fld"><span>Nome (só para você)</span><input name="name" value="${sp.name || ''}" required maxlength="80"></label>
      <label class="fld"><span>Público</span>${sel('audience', Audio.AUDIENCES, sp.audience || 'paciente')}</label>
      <label class="fld span2"><span>Texto falado (a voz ${Audio.VOICE_NAME} lê; 6 a 12 segundos ≈ 15 a 35 palavras; escreva números e siglas por extenso)</span><textarea name="speech" rows="3" maxlength="600" required>${sp.speech || ''}</textarea></label>
      <label class="fld"><span>Título do cartão</span><input name="title" value="${sp.title || ''}" required maxlength="120"></label>
      <label class="fld"><span>Texto do cartão (opcional)</span><input name="body" value="${sp.body || ''}" maxlength="300"></label>
      <label class="fld"><span>Botão</span><input name="cta" value="${sp.cta || ''}" required maxlength="40"></label>
      <label class="fld"><span>Link (https://…, /pagina do portal ou tel:)</span><input name="url" value="${sp.url || ''}" required maxlength="300"></label>
      <label class="fld"><span>Peso no rodízio (0 a 9)</span><input name="weight" type="number" min="0" max="9" value="${sp.weight ?? 1}"></label>
      <label class="fld check"><input type="checkbox" name="active" value="1" ${sp.active === 0 ? '' : raw('checked')}><span>Ativa</span></label>
      <div class="span2 actions"><button class="btn">${sp.id ? 'Salvar' : 'Criar mensagem'}</button></div></form>`;
  handle.get(AD, need, async (req, res) => {
    const list = await Audio.spots(); const st = await Audio.spotStats(30);
    send(res, layout(req, 'Publicidade · Bem-Estar Mental', html`<header class="ph"><div><p class="eyebrow"><a href="/diretorio">Bem-Estar Mental</a> · <a href="${P}">Blog</a></p><h1>Publicidade</h1>
      <p class="muted">Mensagens sobre o portal (para quem procura ajuda) e a Mentez (para profissionais). Cada uma vira uma vinheta curta lida pela voz ${Audio.VOICE_NAME}, tocada antes ou depois do artigo em áudio (nunca no meio, sempre com "Pular"), e um cartão no meio do texto. Em artigos sobre crise, suicídio ou autolesão não há anúncios: no lugar entra a mensagem de apoio do CVV.</p></div></header>
      <section class="card flush"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mensagem</th><th>Público</th><th>Peso</th><th>Áudio</th><th>Cartão visto</th><th>Ouvida</th><th>Pulada</th><th>Cliques</th></tr></thead><tbody>
        ${list.map((x) => { const t = st[x.id] || {}; return html`<tr data-href="${AD}/${x.id}"><td><a href="${AD}/${x.id}">${x.name}</a>${x.active ? '' : html` <span class="badge b-cancelada">desligada</span>`}<br><small class="muted">${x.title}</small></td><td>${Audio.AUDIENCES[x.audience]}</td><td>${x.weight}</td>
          <td>${Audio.spotReady(x) ? `${Number(x.duration).toFixed(0)} s` : 'na fila'}</td><td>${t.view || 0}</td><td>${t.play || 0}</td><td>${t.skip || 0}</td><td>${t.click || 0}</td></tr>`; })}</tbody></table></div></section>
      <p class="muted small">Números dos últimos 30 dias. Os cliques contam tanto o cartão quanto o botão do player.</p>
      <h2>Nova mensagem</h2>${spotForm()}`));
  });
  handle.post(AD, need, async (req, res) => {
    try { const id = await Audio.saveSpot(0, req.body); Audio.kick(); await log(req, 'bem-spot-criar', null, String(id)); res.flash('Mensagem criada. O áudio é gerado em instantes.').redirect(AD); } catch (e) { res.flash(e.message, 'err').redirect(AD); }
  });
  handle.get(`${AD}/:id`, need, async (req, res, next) => {
    const sp = await Audio.spotById(Number(req.params.id)); if (!sp) return next();
    send(res, layout(req, sp.name, html`<header class="ph"><div><p class="eyebrow"><a href="${AD}">Publicidade</a></p><h1>${sp.name}</h1></div></header>
      ${Audio.spotReady(sp) ? html`<section class="card"><h2>Vinheta</h2><audio controls preload="none" src="${AD}/${sp.id}.mp3?v=${sp.mp3_hash.slice(0, 8)}" style="width:100%"></audio></section>` : html`<p class="flash">O áudio desta mensagem está na fila (alguns segundos).</p>`}
      ${spotForm(sp)}
      <form method="post" action="${AD}/${sp.id}/apagar" data-confirm="Apagar esta mensagem?"><button class="btn ghost danger">Apagar</button></form>`));
  });
  handle.get(`${AD}/:id.mp3`, need, async (req, res, next) => { const a = await Audio.spotAudio(Number(req.params.id)); if (!a) return next(); Audio.sendMp3(req, res, a.mp3, a.hash, 'private, max-age=300'); });
  handle.post(`${AD}/:id/apagar`, need, async (req, res) => { await Audio.removeSpot(Number(req.params.id)); await log(req, 'bem-spot-apagar', null, req.params.id); res.flash('Mensagem apagada.').redirect(AD); });
  handle.post(`${AD}/:id`, need, async (req, res) => {
    try { await Audio.saveSpot(Number(req.params.id), { ...req.body, active: req.body.active ? '1' : '0' }); Audio.kick(); await log(req, 'bem-spot-salvar', null, req.params.id); res.flash('Mensagem salva. Se o texto falado mudou, o áudio novo é gerado em instantes.'); } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(`${AD}/${req.params.id}`);
  });

  // ---------- Pronúncia: palavras estrangeiras e siglas "como se fala" ----------
  const PR = '/diretorio/blog/configuracoes/pronuncia';
  const SAMPLE = 'Olá! Cuidar da saúde mental faz parte da rotina. Neste artigo, você vai entender como a terapia on-line funciona e quando procurar um psicólogo.';
  handle.get('/diretorio/pronuncia', need, (req, res) => res.redirect(301, PR));
  handle.get(PR, need, async (req, res) => {
    const list = await Audio.loadPron(true); const t = String(req.query.t || '').slice(0, 400);
    send(res, layout(req, 'Voz e pronúncia · Blog', html`${cfgHead('pronuncia')}
      <p class="muted">A voz ${Audio.VOICE_NAME} lê tudo com as regras do português. Para palavras em inglês e siglas soarem certo, escreva aqui como elas são faladas. Vale só para o áudio: o texto da página não muda. Ao salvar, os áudios que têm essas palavras são refeitos sozinhos.</p>
      <form method="post" action="${PR}/voz" class="card stack"><h2>Voz dos áudios</h2>
        <p class="muted small">As vozes Faber, Cadu e Jeff são nativas do português do Brasil (sem sotaque). Alex e Dora são mais expressivas, mas foram treinadas quase só em inglês e soam com sotaque estrangeiro. Ouça a amostra e salve: todos os áudios dos artigos e as vinhetas são refeitos sozinhos, um por vez; até lá, cada artigo continua com o áudio anterior.</p>
        <div class="stack">${Audio.VOICES.map(([k, n, d]) => html`<label class="card" style="display:grid;grid-template-columns:auto 1fr;gap:.4rem .8rem;align-items:center;padding:.7rem .9rem"><input type="radio" name="voz" value="${k}" ${k === Audio.VOICE ? 'checked' : ''}><span><b>${n}</b> <small class="muted">· ${d}${k === Audio.VOICE ? ' · em uso' : ''}</small></span><audio controls preload="none" src="${PR}/ouvir.mp3?voz=${encodeURIComponent(k)}&t=${encodeURIComponent(SAMPLE)}" style="grid-column:1/-1;width:100%;height:36px"></audio></label>`)}</div>
        <div class="actions"><button class="btn">Usar esta voz</button></div></form>
      <section class="card stack"><h2>Testar</h2>
        <form method="get" action="${PR}" class="actions"><label class="fld" style="flex:1"><span>Frase para ouvir (já com o dicionário aplicado)</span><input name="t" value="${t || 'Terapia online para burnout, com mindfulness e feedback pelo WhatsApp.'}" maxlength="400"></label><button class="btn">Ouvir</button></form>
        ${t ? html`<p class="muted small">A voz lê: “${Audio.speak(t)}”</p><audio controls autoplay src="${PR}/ouvir.mp3?t=${encodeURIComponent(t)}" style="width:100%"></audio>` : ''}</section>
      <form method="post" action="${PR}" class="card stack"><h2>Dicionário</h2>
        <p class="muted small">Uma por linha: <code>palavra = como falar</code>. Use acento para marcar a sílaba forte (ex.: <code>online = onláine</code>, <code>burnout = bârnaut</code>, <code>TDAH = tê dê á agá</code>). Não diferencia maiúsculas.</p>
        <textarea name="pron" rows="18" style="font-family:ui-monospace,monospace">${list.map(([w, s2]) => `${w} = ${s2}`).join('\n')}</textarea>
        <div class="actions"><button class="btn">Salvar dicionário</button></div></form>`));
  });
  handle.get(`${PR}/ouvir.mp3`, need, async (req, res) => {
    try { const r = await Audio.preview(String(req.query.t || ''), String(req.query.voz || '')); res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' }).send(r.mp3); } catch (e) { res.status(503).type('text/plain').send(`Serviço de voz indisponível: ${e.message}`); }
  });
  handle.post(`${PR}/voz`, need, async (req, res) => {
    try { const n = await Audio.saveVoice(String(req.body.voz || '')); Audio.kick(); await log(req, 'bem-voz', null, n); res.flash(`Voz ${n} em uso. Os áudios estão sendo refeitos na fila (Blog → Áudios prontos mostra o andamento).`); } catch (e) { res.flash(e.message, 'err'); }
    res.redirect(PR);
  });
  handle.post(PR, need, async (req, res) => {
    const n = await Audio.savePron(req.body.pron); Audio.kick(); await log(req, 'bem-pronuncia', null, String(n));
    res.flash(`Dicionário salvo (${n} palavras). Os áudios com palavras alteradas são refeitos sozinhos.`).redirect(PR);
  });
}
