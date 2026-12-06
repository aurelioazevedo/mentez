// Marketing → Perfil no Google (Perfil da Empresa no Google, antigo Google Meu Negócio):
// dados do Mentez prontos para copiar, textos gerados com IA, publicações a partir do blog e passo a passo.
import express from 'express';
import { page, html, raw } from '../lib/html.js';
import { router, send } from '../lib/router.js';
import * as Gads from '../lib/gads.js';
import * as G from '../lib/gbp.js';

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
  send(res, page(req, { title: 'Marketing · Perfil no Google', active: 'marketing', body: html`<header class="ph"><div><p class="eyebrow">Marketing</p><h1>Perfil no Google</h1>
      <p class="muted">O cartão do consultório no Google Maps e na pesquisa (Perfil da Empresa, antigo Google Meu Negócio). É gratuito e costuma trazer muitos contatos.</p></div>
      <div class="ph-actions"><a class="btn" href="https://business.google.com/create" target="_blank" rel="noopener">Abrir o Perfil da Empresa</a></div></header>
    ${tabs}
    <div class="kpis">
      <div class="kpi"><span>Passo a passo</span><b>${done}/${Gads.GBP.length}</b><small>passos concluídos</small></div>
      <div class="kpi"><span>Dados prontos</span><b>${filled}/${f.rows.length}</b><small>campos com informação no Mentez</small></div>
      <div class="kpi"><span>Publicações do blog</span><b>${posts.length}</b><small>prontas para o perfil</small></div>
    </div>

    <section class="card">
      <h2>1. Dados do perfil</h2>
      <p class="muted small">O que o Mentez já sabe da clínica, no formato dos campos do Google. Copie e cole em <b>Editar perfil</b>. Para mudar algum dado, ajuste em <a href="/configuracoes/identidade">Identidade da clínica</a>.</p>
      <div class="tbl-wrap"><table class="tbl gbp-facts"><tbody>${f.rows.map((x) => html`<tr><th>${x.label}</th><td>${x.value ? html`<span class="gbp-val">${x.value}</span>` : html`<span class="muted">—</span>`}${x.hint ? html`<small class="muted">${x.hint}</small>` : ''}</td><td class="num">${copy(x.value)}</td></tr>`)}</tbody></table></div>
    </section>

    <section class="card" data-gbp-ai data-saved="${sv ? JSON.stringify({ ...sv.result, at: when, edited: !!sv.edited }) : ''}">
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
      ${posts.length ? html`<ul class="gbp-posts">${posts.map((p) => html`<li><div><b>${p.title}</b><small class="muted">${p.len}/${G.LIMITS.post} caracteres${p.url ? html` · <a href="${p.url}" target="_blank" rel="noopener">abrir artigo</a>` : ''}</small></div><div class="gbp-acts">${copy(p.text)}${p.url ? html`<button type="button" class="btn ghost btn-sm" data-copy-text="${p.url}">Copiar link</button>` : ''}</div></li>`)}</ul>`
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
