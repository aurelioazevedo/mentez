// Marketing → Perfil no Google (Perfil da Empresa no Google, antigo Google Meu Negócio):
// dados do Mentez prontos para copiar, textos gerados com IA, publicações a partir do blog e passo a passo.
import express from 'express';
import { page, html, raw } from '../lib/html.js';
import { router, send } from '../lib/router.js';
import * as Gads from '../lib/gads.js';
import * as G from '../lib/gbp.js';
import * as GBA from '../lib/gbpapi.js';
import { audit } from '../lib/db.js';

const r = router();
const tabs = html`<nav class="tabs"><a href="/marketing">Reativação de pacientes</a><a href="/marketing/aniversarios">Aniversários</a><a href="/marketing/cartao">Cartão digital</a><a href="/marketing/links">Link na bio</a><a href="/marketing/bem-estar">Bem-Estar Mental</a><a href="/marketing/site">Site</a><a href="/marketing/google-ads">Google Ads</a><a href="/marketing/perfil-google" class="on">Perfil no Google</a></nav>`;
const copy = (t) => (t ? html`<button type="button" class="btn ghost btn-sm" data-copy-text="${t}">Copiar</button>` : '');

r.get('/', async (req, res) => {
  const c = await Gads.config();
  const f = await G.facts();
  const posts = await G.blogPosts();
  const done = Gads.GBP.filter((x) => c.gbp[x.key]).length;
  const sv = await G.saved(); const inp = sv?.inputs || {};
  const when = sv ? new Date(sv.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const filled = f.rows.filter((x) => x.value).length;
  const gc = await GBA.config(); const gOn = GBA.enabled() && GBA.connected(gc) && !!gc.location; const posted = new Set(gc.posted || []);
  send(res, page(req, { title: 'Marketing · Perfil no Google', active: 'marketing', body: html`<header class="ph"><div><p class="eyebrow">Marketing</p><h1>Perfil no Google</h1>
      <p class="muted">O cartão do consultório no Google Maps e na pesquisa (Perfil da Empresa, antigo Google Meu Negócio). É gratuito e costuma trazer muitos contatos.</p></div>
      <div class="ph-actions"><a class="btn" href="https://business.google.com/create" target="_blank" rel="noopener">Abrir o Perfil da Empresa</a></div></header>
    ${tabs}
    <div class="kpis">
      <div class="kpi"><span>Passo a passo</span><b>${done}/${Gads.GBP.length}</b><small>passos concluídos</small></div>
      <div class="kpi"><span>Dados prontos</span><b>${filled}/${f.rows.length}</b><small>campos com informação no Mentez</small></div>
      <div class="kpi"><span>Publicações do blog</span><b>${posts.length}</b><small>prontas para o perfil</small></div>
    </div>

    ${await googleSection(req, f, sv)}

    <section class="card">
      <h2>1. Dados do perfil</h2>
      <p class="muted small">O que o Mentez já sabe da clínica, no formato dos campos do Google. Copie e cole em <b>Editar perfil</b>. Para mudar algum dado, ajuste em <a href="/configuracoes/identidade">Identidade da clínica</a>.</p>
      <div class="tbl-wrap"><table class="tbl gbp-facts"><tbody>${f.rows.map((x) => html`<tr><th>${x.label}</th><td>${x.value ? html`<span class="gbp-val">${x.value}</span>` : html`<span class="muted">—</span>`}${x.hint ? html`<small class="muted">${x.hint}</small>` : ''}</td><td class="num">${copy(x.value)}</td></tr>`)}</tbody></table></div>
    </section>

    <section class="card" data-gbp-ai data-gconn="${gOn ? '1' : ''}" data-saved="${sv ? JSON.stringify({ ...sv.result, at: when, edited: !!sv.edited }) : ''}">
      <h2>2. Gerar os textos com IA</h2>
      <p class="muted small">Descrição, categorias, serviços, publicações e perguntas frequentes, dentro dos limites do Google e das normas do CFP (sem promessa de cura, preço, depoimento ou superlativo). O resultado fica salvo; você pode editar os textos e salvar. Gerar de novo substitui o que está salvo.</p>
      <div class="form-grid">
        <label class="fld span2"><span>Serviços ou temas que você atende</span><input data-g="services" maxlength="400" value="${inp.services || ''}" placeholder="Ex.: ansiedade, depressão, luto, terapia de casal, orientação de pais"></label>
        <label class="fld"><span>Abordagem</span><input data-g="approach" maxlength="120" value="${inp.approach || ''}" placeholder="Ex.: TCC, psicanálise, ACT"></label>
        <label class="fld"><span>Modalidade</span><select data-g="modality">${Object.entries(G.MODALITIES).map(([k, v]) => html`<option value="${k}" ${k === (inp.modality || 'ambos') ? raw('selected') : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`)}</select></label>
        <label class="fld"><span>Cidade e bairros atendidos</span><input data-g="city" maxlength="120" value="${inp.city || f.city}" placeholder="Ex.: Goiânia, Setor Bueno"></label>
        <label class="fld"><span>Observações (opcional)</span><input data-g="extra" maxlength="300" value="${inp.extra || ''}" placeholder="Ex.: atendimento em inglês, emite recibo para reembolso"></label>
        <fieldset class="fld span2"><legend>Públicos</legend><div class="gbp-pubs">${Object.entries(G.PUBLICS).map(([k, v]) => html`<label class="check"><input type="checkbox" data-pub value="${k}" ${(inp.publics ? inp.publics.includes(k) : k === 'adultos') ? raw('checked') : ''}><span>${v}</span></label>`)}</div></fieldset>
      </div>
      <div class="actions"><button type="button" class="btn" data-g-go>${sv ? 'Gerar de novo' : 'Gerar textos'}</button></div>
      <div class="gads-out" data-g-out aria-live="polite"></div>
    </section>

    <section class="card">
      <h2>3. Publicações a partir do blog</h2>
      <p class="muted small">No perfil, em <b>Adicionar atualização</b>, cole o texto, escolha uma imagem do artigo e use o botão <b>Saiba mais</b> com o link do artigo. Publicar com frequência ajuda o perfil a aparecer.</p>
      ${posts.length ? html`<ul class="gbp-posts">${posts.map((p) => html`<li><div><b>${p.title}</b><small class="muted">${p.len}/${G.LIMITS.post} caracteres${p.url ? html` · <a href="${p.url}" target="_blank" rel="noopener">abrir artigo</a>` : ''}</small></div><div class="gbp-acts">${copy(p.text)}${p.url ? html`<button type="button" class="btn ghost btn-sm" data-copy-text="${p.url}">Copiar link</button>` : ''}${gOn && p.url ? html`<form method="post" action="/marketing/perfil-google/google/blog" data-confirm="Publicar “${p.title}” no seu perfil do Google?"><input type="hidden" name="slug" value="${p.url.split('/blog/')[1] || ''}"><button class="btn btn-sm">${posted.has(p.url.split('/blog/')[1]) ? 'Publicar de novo' : 'Publicar no perfil'}</button></form>` : ''}</div></li>`)}</ul>`
        : html`<p class="muted small">Ainda não há artigos publicados. Escreva ou peça um rascunho à IA em <a href="/marketing/site/blog">Marketing → Site → Blog</a>; ou use as publicações geradas acima.</p>`}
    </section>

    <section class="card">
      <h2>4. Fotos</h2>
      <ul class="gads-tips">
        <li><b>Logo</b> (quadrado) e <b>capa</b> (horizontal, 1024 × 576 px ou maior).</li>
        <li>Fachada e entrada do prédio, para o paciente reconhecer o lugar.</li>
        <li>Recepção e sala de atendimento, sem pacientes e sem documentos à vista.</li>
        <li>Uma foto profissional de cada psicólogo(a).</li>
        <li>Nada de imagens de banco com “paciente triste”: fotos reais passam mais confiança.</li>
      </ul>
    </section>

    <form method="post" action="/marketing/perfil-google/passos" class="card" id="passos" data-gbp-steps>
      <h2>5. Passo a passo</h2>
      <p class="muted small">Marque o que já fez. O progresso é salvo na hora.</p>
      <ul class="gbp-list">${Gads.GBP.map((x) => html`<li><label class="gbp-item"><input type="checkbox" name="done" value="${x.key}" ${c.gbp[x.key] ? raw('checked') : ''}><span><b>${x.title}</b><small>${x.text}</small></span></label></li>`)}</ul>
      <div class="actions"><button class="btn ghost">Salvar progresso</button><small class="muted" data-steps-st aria-live="polite"></small></div>
    </form>` }));
});

// ---------- conexão com o Perfil da Empresa (API do Google) ----------
const STAR = (n) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
const N = (v) => Number(v || 0).toLocaleString('pt-BR');
const fmtD = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');
async function googleSection(req, f, sv) {
  if (!(await GBA.available())) return '';
  const c = await GBA.config();
  const head = html`<h2>Publicar direto no Google</h2>`;
  if (!c.refresh_enc || c.error) return html`<section class="card gbp-g" id="google">${head}
    <p class="muted small">Conecte a conta Google que administra o perfil da clínica. O Mentez passa a enviar a descrição, o telefone e o site, publicar os artigos do blog, responder avaliações (com sugestão da IA) e mostrar quantas pessoas viram o perfil, ligaram, abriram o site ou pediram rota. Nada é publicado sem você pedir ou ligar a publicação automática.</p>
    ${c.error ? html`<p class="flash err">${c.error}</p>` : ''}
    <a class="btn" href="/marketing/perfil-google/google/conectar">Conectar o Perfil da Empresa</a></section>`;
  if (!c.location) {
    let locs = []; let err = '';
    try { locs = await GBA.listLocations(); } catch (e) { err = e.message; }
    return html`<section class="card gbp-g" id="google">${head}<p class="muted small">Conectado como ${c.email || 'conta Google'}. Escolha o perfil da clínica.</p>
      ${err ? html`<p class="flash err">${err}</p>` : ''}
      ${locs.length ? html`<form method="post" action="/marketing/perfil-google/google/perfil">${locs.map((l) => html`<label class="gbp-item"><input type="radio" name="location" value="${l.location}" required><span><b>${l.title}</b><small>${l.address || 'sem endereço (atende on-line)'}${l.verified ? '' : ' · ainda não verificado'}</small></span></label>`)}<div class="actions"><button class="btn">Usar este perfil</button></div></form>`
        : !err ? html`<p>Nenhum perfil nesta conta Google. Crie em <a href="https://business.google.com/create" target="_blank" rel="noopener">business.google.com</a> ou peça acesso de administrador ao perfil da clínica e conecte de novo.</p>` : ''}
      <form method="post" action="/marketing/perfil-google/google/desconectar"><button class="btn ghost btn-sm">Desconectar</button></form></section>`;
  }
  const [loc, perf, rev, pst] = await Promise.allSettled([GBA.location(), GBA.performance(30), GBA.reviews(), GBA.posts()]);
  const L = loc.value; const P = perf.value; const R = rev.value; const errs = [loc, perf, rev, pst].filter((x) => x.status === 'rejected').map((x) => x.reason.message);
  const want = { description: sv?.result?.description?.text || '', phone: f.rows.find((x) => x.label === 'Telefone')?.value || '', website: f.rows.find((x) => x.label === 'Site')?.value || '' };
  const row = (k, label, cur, nw, note) => html`<tr><th>${label}</th><td data-l="No Google hoje">${cur || html`<span class="muted">—</span>`}</td><td data-l="No Mentez">${nw || html`<span class="muted">—</span>`}${note ? html`<small class="muted">${note}</small>` : ''}</td><td class="num">${nw && nw !== cur ? html`<label class="check"><input type="checkbox" name="f" value="${k}" checked><span>Enviar</span></label>` : nw ? html`<small class="muted">igual</small>` : ''}</td></tr>`;
  return html`<section class="card gbp-g" id="google">
    <div class="gads-acc-h"><div>${head}<p class="muted small">${c.title}${c.maps ? html` · <a href="${c.maps}" target="_blank" rel="noopener">ver no Maps</a>` : ''} · conectado como ${c.email || '—'}</p></div>
      <form method="post" action="/marketing/perfil-google/google/desconectar" data-confirm="Desconectar o Perfil da Empresa? O perfil continua no Google; o Mentez só para de publicar e de mostrar os números."><button class="btn ghost btn-sm">Desconectar</button></form></div>
    ${errs.length ? html`<p class="flash err">${[...new Set(errs)][0]}</p>` : ''}
    ${P ? html`<div class="kpis"><div class="kpi"><span>Visualizações</span><b>${N(P.views)}</b><small>na pesquisa e no Maps, ${P.days} dias</small></div><div class="kpi"><span>Cliques no site</span><b>${N(P.site)}</b><small>vindos do perfil</small></div><div class="kpi"><span>Ligações</span><b>${N(P.calls)}</b><small>pelo botão do perfil</small></div><div class="kpi"><span>Pedidos de rota</span><b>${N(P.routes)}</b><small>para o endereço</small></div></div>` : ''}

    ${L ? html`<h3>Dados no Google</h3>
      <form method="post" action="/marketing/perfil-google/google/dados" data-confirm="Enviar os campos marcados para o seu perfil do Google?">
        <div class="tbl-wrap"><table class="tbl gbp-diff"><thead><tr><th></th><th>No Google hoje</th><th>No Mentez</th><th></th></tr></thead><tbody>
          ${row('description', 'Descrição', L.description, want.description, want.description ? '' : 'Gere e salve a descrição na seção 2.')}
          ${row('phone', 'Telefone', L.phone, want.phone)}${row('website', 'Site', L.website, want.website)}
          <tr><th>Categoria</th><td data-l="No Google hoje">${L.category}${L.extra.length ? html`<small class="muted">+ ${L.extra.join(', ')}</small>` : ''}</td><td colspan="2"><small class="muted">Categorias são ajustadas no próprio perfil do Google.</small></td></tr>
        </tbody></table></div>
        <div class="actions"><button class="btn">Enviar ao Google</button></div></form>` : ''}

    <h3>Publicações</h3>
    <form method="post" action="/marketing/perfil-google/google/auto" class="gbp-auto"><label class="check"><input type="checkbox" name="on" value="1" ${c.autoBlog ? raw('checked') : ''} data-autosubmit><span><b>Publicar automaticamente cada artigo novo do blog</b> no perfil, com o botão “Saiba mais” para o artigo (só os publicados depois de ligar).</span></label><noscript><button class="btn ghost btn-sm">Salvar</button></noscript></form>
    ${c.autoError ? html`<p class="flash err small">Última tentativa automática: ${c.autoError}</p>` : ''}
    <p class="muted small">Você também pode publicar na hora: na seção 2 (publicações geradas) e na seção 3 (artigos do blog), use <b>Publicar no perfil</b>.</p>
    ${pst.value?.length ? html`<details class="small"><summary>Últimas publicações no perfil (${pst.value.length})</summary><ul class="gbp-gposts">${pst.value.map((x) => html`<li><small class="muted">${fmtD(x.at)}${x.state && x.state !== 'LIVE' ? ` · ${x.state === 'PROCESSING' ? 'em análise' : x.state === 'REJECTED' ? 'recusada pelo Google' : x.state.toLowerCase()}` : ''}</small> ${x.text.slice(0, 160)}${x.text.length > 160 ? '…' : ''}${x.url ? html` <a href="${x.url}" target="_blank" rel="noopener">ver</a>` : ''}</li>`)}</ul></details>` : ''}

    ${R ? html`<h3>Avaliações ${R.total ? html`<small class="muted">${R.avg.toFixed(1).replace('.', ',')} ★ · ${R.total} no total</small>` : ''}</h3>
      <p class="muted small">Pelo sigilo profissional, a resposta não pode confirmar que a pessoa é paciente nem citar atendimento. A sugestão da IA segue essa regra; revise antes de publicar.</p>
      ${R.items.length ? html`<ul class="gbp-revs">${R.items.map((x) => html`<li data-rev data-stars="${x.stars}" data-text="${x.text}"><div class="gbp-rev-h"><b>${x.name}</b><span class="gbp-stars" aria-label="${x.stars} de 5">${STAR(x.stars)}</span><small class="muted">${fmtD(x.at)}</small></div>${x.text ? html`<p>${x.text}</p>` : html`<p class="muted small">(só a nota, sem texto)</p>`}
        <form method="post" action="/marketing/perfil-google/google/avaliacoes/${x.id}">${x.reply ? html`<p class="gbp-reply small"><b>Sua resposta:</b> ${x.reply}</p>` : ''}
          <textarea name="text" rows="3" maxlength="1500" placeholder="${x.reply ? 'Editar a resposta…' : 'Escreva a resposta…'}" aria-label="Resposta">${x.reply}</textarea><small class="err-txt" data-rev-risk></small>
          <div class="actions"><button type="button" class="btn ghost btn-sm" data-rev-ai>Sugerir resposta (IA)</button><button class="btn btn-sm">${x.reply ? 'Atualizar resposta' : 'Publicar resposta'}</button></div></form></li>`)}</ul>` : html`<p class="muted small">Ainda sem avaliações.</p>`}` : ''}
  </section>`;
}
const gback = (res, msg, kind = 'ok') => res.flash(msg, kind).redirect('/marketing/perfil-google#google');
// integração direta desligada (produção): as rotas do Google respondem com o aviso
r.use('/google', (req, res, next) => (GBA.enabled() ? next() : req.method === 'GET' || !req.is('json') ? gback(res, 'A publicação direta no Google ainda não está disponível. Copie os textos e cole no Perfil da Empresa.', 'warn') : res.status(400).json({ ok: false, error: 'A publicação direta no Google ainda não está disponível.' })));
const gguard = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { gback(res, e.message, 'err'); } };
r.get('/google/conectar', gguard(async (req, res) => {
  const u = await GBA.authUrl(req, req.user.id);
  if (!u) return gback(res, 'O login com Google ainda não está configurado.', 'err');
  res.redirect(u);
}));
export async function oauthReturn(req, res) {
  if (req.query.error) return gback(res, req.query.error === 'access_denied' ? 'Conexão cancelada.' : `Google: ${String(req.query.error).slice(0, 80)}`, 'warn');
  try { const email = await GBA.connect(req, String(req.query.code || '').slice(0, 2000)); await audit(req, 'gbp-conectar', email); gback(res, `Perfil da Empresa conectado${email ? ` (${email})` : ''}. Escolha o perfil.`); }
  catch (e) { gback(res, `Falha ao conectar: ${e.message}`, 'err'); }
}
r.post('/google/perfil', gguard(async (req, res) => { const l = await GBA.chooseLocation(req.body.location); await audit(req, 'gbp-perfil', l.title); gback(res, `Perfil “${l.title}” conectado.`); }));
r.post('/google/desconectar', gguard(async (req, res) => { await GBA.disconnect(); await audit(req, 'gbp-desconectar'); gback(res, 'Perfil da Empresa desconectado. O perfil continua no Google.'); }));
r.post('/google/dados', gguard(async (req, res) => {
  const fs = [].concat(req.body.f || []); const f = await G.facts(); const sv = await G.saved();
  const n = await GBA.updateLocation({
    description: fs.includes('description') ? sv?.result?.description?.text || '' : null,
    phone: fs.includes('phone') ? f.rows.find((x) => x.label === 'Telefone')?.value || '' : null,
    website: fs.includes('website') ? f.rows.find((x) => x.label === 'Site')?.value || '' : null,
  });
  await audit(req, 'gbp-dados', fs.join(',')); gback(res, `${n} campo(s) enviado(s) ao Google. O Google pode levar alguns minutos (ou revisar) antes de mostrar.`);
}));
r.post('/google/auto', gguard(async (req, res) => { await G.setAutoBlog(!!req.body.on); await audit(req, 'gbp-auto', req.body.on ? 'on' : 'off'); gback(res, req.body.on ? 'Publicação automática ligada: cada artigo novo do blog vai para o perfil.' : 'Publicação automática desligada.'); }));
r.post('/google/blog', gguard(async (req, res) => { const slug = String(req.body.slug || '').replace(/[^a-z0-9-]/g, ''); await G.postBlog(slug); await audit(req, 'gbp-publicar', slug); gback(res, 'Artigo publicado no perfil. O Google costuma revisar antes de mostrar.'); }));
r.post('/google/publicar', express.json({ limit: '8kb' }), async (req, res) => {
  try {
    const t = String(req.body?.text || ''); const rk = G.risks(t);
    if (rk.length) return res.status(400).json({ ok: false, error: `Texto fora das normas (${rk.join(', ')}). Ajuste antes de publicar.` });
    const site = (await G.facts()).rows.find((x) => x.label === 'Site')?.value || '';
    const bk = (await G.facts()).rows.find((x) => x.label === 'Link de agendamento')?.value || '';
    const button = req.body?.button || 'Saiba mais';
    const o = await GBA.publishPost({ text: t, button, link: button === 'Agendar' ? bk || site : site });
    await audit(req, 'gbp-publicar', 'texto'); res.json({ ok: true, ...o });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
r.post('/google/avaliacoes/sugerir', express.json({ limit: '8kb' }), async (req, res) => {
  const o = await G.suggestReply({ stars: req.body?.stars, text: req.body?.text }, req.user.id).catch((e) => ({ ok: false, error: e.message }));
  res.status(o.ok ? 200 : 400).json(o);
});
r.post('/google/avaliacoes/:id', gguard(async (req, res) => {
  const rk = G.risks(String(req.body.text || ''));
  if (rk.length) return gback(res, `Resposta fora das normas (${rk.join(', ')}). Ajuste e tente de novo.`, 'err');
  await GBA.replyReview(req.params.id, req.body.text); await audit(req, 'gbp-avaliacao', req.params.id); gback(res, 'Resposta publicada.');
}));

r.post('/passos', express.json({ limit: '4kb' }), async (req, res) => {
  const d = req.body?.done; await Gads.saveChecklist(Array.isArray(d) ? d.map(String) : d ? [String(d)] : []);
  if (req.is('json')) return res.json({ ok: true, done: Gads.GBP.filter((x) => (Array.isArray(d) ? d : [d]).includes(x.key)).length, total: Gads.GBP.length });
  res.flash('Progresso salvo.').redirect('/marketing/perfil-google#passos');
});
r.post('/ia', express.json({ limit: '8kb' }), async (req, res) => {
  const b = req.body || {};
  const out = await G.generate({ services: b.services, publics: b.publics, approach: b.approach, modality: b.modality, city: b.city, extra: b.extra, userId: req.user.id }).catch((e) => ({ ok: false, error: e.message }));
  res.status(out.ok ? 200 : 400).json(out);
});

// Textos editados pela clínica (revalidados: limites, avisos e categorias)
r.post('/salvar', express.json({ limit: '64kb' }), async (req, res) => {
  const sv = await G.saveResult(req.body?.result || {}, null, req.user.id, { edited: true }).catch((e) => ({ error: e.message }));
  if (sv.error) return res.status(400).json({ ok: false, error: sv.error });
  res.json({ ok: true, ...sv.result });
});
export default r;
