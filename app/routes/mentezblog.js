// Blog da Mentez (mentez.com.br/blog): artigos para psicólogos escritos no Painel (Bem-Estar Mental → Blog, público "profissionais").
// O site institucional é estático (Caddy); só /blog* chega aqui. O visual usa o mesmo /assets/site.css do site.
// No ambiente de testes (MENTEZ_SITE_DIR), o app também serve as páginas estáticas, para dar para ver o site inteiro.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import * as Blog from '../lib/bemblog.js';
import * as BI from '../lib/bemimages.js';
import { faqOf } from './bem.js';
import { md, readingMinutes } from '../lib/siteblog.js';
import { html, raw } from '../lib/html.js';

export const router = express.Router();
const APP = 'https://app.mentez.com.br';
const TRIAL = `${APP}/criar-conta?origem=blog-mentez`;
const PER_PAGE = 12;
const CSS_V = 9;
const JS_V = 5;
const send = (res, s, cache = 'public, max-age=300') => res.set('Cache-Control', cache).type('html').send(String(s));
const dateBR = (d) => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
const minsOf = (len) => Math.max(1, Math.round(Number(len || 0) / 1150));

// o site.js busca preços em app.mentez.com.br; o resto é do próprio site
router.use((req, res, next) => {
  res.set('Content-Security-Policy', `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self' ${APP}; frame-src ${APP} https://app.dev.mentez.com.br; form-action 'self' ${APP}; frame-ancestors 'none'; base-uri 'none'`);
  next();
});

function shell({ title, desc, canonical, image = '', ld = null, body, noindex = false }) {
  const site = Blog.mentezSite();
  const url = `${site}${canonical}`;
  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="theme-color" content="#071936">
${noindex ? raw('<meta name="robots" content="noindex">') : html`<link rel="canonical" href="${url}">`}
<meta property="og:type" content="${ld ? 'article' : 'website'}"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="Mentez">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image ? `${site}${image}` : `${site}/img/agenda.webp`}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="Blog da Mentez" href="/blog/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${CSS_V}">
${ld ? raw(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`) : ''}
</head>
<body>
<a class="sr" href="#conteudo">Pular para o conteúdo</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="/" aria-label="Mentez — página inicial"><img src="/img/simbolo-claro.png" alt="" width="34" height="34">mentez</a>
    <nav class="nav" aria-label="Principal">
      <a href="/recursos/">Recursos</a>
      <a href="/clinicas/">Para clínicas</a>
      <a href="/precos/">Preços</a>
      <a href="/seguranca/">Segurança</a>
      <a href="/blog" aria-current="page">Blog</a>
    </nav>
    <div class="acts"><a class="in" href="${APP}/inicio">Entrar</a><a class="btn" href="${TRIAL}">Testar grátis</a></div>
    <button class="burger" type="button" aria-label="Abrir menu" aria-expanded="false"><span></span><span></span><span></span></button>
  </div>
</header>
<main id="conteudo">
${body}
</main>
<footer class="foot">
  <div class="wrap">
    <div class="cols">
      <div><a class="brand" href="/"><img src="/img/simbolo-claro.png" alt="" width="34" height="34">mentez</a><p>Inteligência para cuidar de quem cuida. Sistema de gestão para psicólogos e clínicas de psicologia.</p></div>
      <div><h4>Produto</h4><ul><li><a href="/recursos/">Recursos</a></li><li><a href="/precos/">Preços</a></li><li><a href="/seguranca/">Segurança</a></li><li><a href="/clinicas/">Para clínicas</a></li><li><a href="/blog">Blog</a></li></ul></div>
      <div><h4>Conta</h4><ul><li><a href="${APP}/criar-conta">Criar conta</a></li><li><a href="${APP}/inicio">Entrar</a></li><li><a data-contact href="mailto:financeiro@mentez.com.br">financeiro@mentez.com.br</a></li></ul></div>
      <div><h4>Legal</h4><ul><li><a href="${APP}/termos-de-uso">Termos de uso</a></li><li><a href="${APP}/privacidade">Privacidade</a></li></ul></div>
    </div>
    <div class="legal"><span>© <span data-year>${new Date().getFullYear()}</span> Mentez. Feito no Brasil.</span><span>Em crise? CVV 188 · SAMU 192</span></div>
  </div>
</footer>
<script src="/assets/site.js?v=${JS_V}" defer></script>
</body>
</html>`;
}

async function withImgs(posts) { const m = await BI.infoMany(posts.map((p) => p.id).filter(Boolean)).catch(() => new Map()); for (const p of posts) p.img = m.get(p.id) || null; return posts; }
const card = (p) => html`<article class="bl-card">
  <a class="bl-card__img" href="/blog/${p.slug}" tabindex="-1" aria-hidden="true">${p.img ? html`<img src="/blog/img/${p.id}-s.webp?v=${p.img.v}" alt="" width="480" height="${Math.round(480 * p.img.h / p.img.w)}" loading="lazy" decoding="async">` : html`<span>${Blog.TEMAS[p.tema] || ''}</span>`}</a>
  <div class="bl-card__body"><p class="bl-meta"><a href="/blog/tema/${p.tema}">${Blog.TEMAS[p.tema] || ''}</a>${p.len ? ` · ${minsOf(p.len)} min de leitura` : ''}</p>
  <h3><a href="/blog/${p.slug}">${p.title}</a></h3>${p.excerpt ? html`<p>${p.excerpt}</p>` : ''}</div></article>`;
const ctaBand = html`<section class="pad bl-band"><div class="wrap bl-band__in">
  <div><span class="kick">14 dias grátis</span><h2 class="h-m" style="margin-top:16px">Menos planilha, <span class="s">mais clínica.</span></h2>
  <p class="lede">Agenda on-line, lembretes no WhatsApp, Pix e recibos, prontuário com sigilo e o Zelo atendendo seus pacientes. Sem cartão, sem fidelidade.</p></div>
  <div class="bl-band__cta"><a class="btn big" href="${TRIAL}">Testar a Mentez grátis</a><a class="btn line" href="/recursos/">Ver os recursos</a></div></div></section>`;

async function list(req, res, tema) {
  const page = Math.max(1, Math.min(500, Number(req.query.pagina) || 1));
  const [posts, total, temas] = await Promise.all([Blog.published({ tema, limit: PER_PAGE, offset: (page - 1) * PER_PAGE, audience: 'profissional' }), Blog.countPublished(tema, 'profissional'), Blog.temasLive('profissional')]);
  if (page > 1 && !posts.length) return null;
  await withImgs(posts);
  const pages = Math.ceil(total / PER_PAGE); const base = tema ? `/blog/tema/${tema}` : '/blog';
  const label = tema ? Blog.TEMAS_PRO[tema] : '';
  const body = html`<section class="page-hero"><div class="wrap">
      <span class="kick">${tema ? html`<a href="/blog">Blog</a> · ${label}` : 'Blog da Mentez'}</span>
      <h1 class="h-l" style="margin-top:22px;max-width:16ch">${tema ? label : html`O consultório em dia, <span class="s">sem complicação.</span>`}</h1>
      <p class="lede">${tema ? `Artigos sobre ${label.toLowerCase()} para psicólogos, de colega para colega.` : 'Gestão do consultório, marketing ético, finanças, LGPD e atendimento on-line: artigos práticos para psicólogos.'}</p>
      ${temas.length > 1 ? html`<p class="bl-chips">${html`<a href="/blog" class="${!tema ? 'on' : ''}">Todos</a>`}${temas.map((t) => html`<a href="/blog/tema/${t.tema}" class="${t.tema === tema ? 'on' : ''}">${Blog.TEMAS[t.tema]}</a>`)}</p>` : ''}
    </div></section>
    <section class="pad paper2" style="padding-top:56px"><div class="wrap">
      ${posts.length ? html`<div class="bl-grid">${posts.map(card)}</div>` : html`<p class="lede">Os primeiros artigos chegam em breve.</p>`}
      ${pages > 1 ? html`<nav class="bl-pager" aria-label="Páginas">${page > 1 ? html`<a href="${base}${page > 2 ? `?pagina=${page - 1}` : ''}" rel="prev">← Anteriores</a>` : html`<span></span>`}<span>Página ${page} de ${pages}</span>${page < pages ? html`<a href="${base}?pagina=${page + 1}" rel="next">Próximos →</a>` : html`<span></span>`}</nav>` : ''}
    </div></section>${ctaBand}`;
  return shell({ title: `${tema ? `${label} · ` : ''}Blog para psicólogos · Mentez${page > 1 ? ` · página ${page}` : ''}`, desc: tema ? `Artigos sobre ${label.toLowerCase()} para psicólogos e clínicas de psicologia.` : 'Artigos práticos para psicólogos: gestão do consultório, marketing ético, finanças, LGPD e atendimento on-line.', canonical: `${base}${page > 1 ? `?pagina=${page}` : ''}`, body });
}
router.get('/blog', async (req, res, next) => { try { const s = await list(req, res, null); return s ? send(res, s) : next(); } catch (e) { next(e); } });
router.get('/blog/tema/:tema', async (req, res, next) => { try { if (!Blog.TEMAS_PRO[req.params.tema]) return next(); const s = await list(req, res, req.params.tema); return s ? send(res, s) : next(); } catch (e) { next(e); } });
router.get(/^\/blog\/img\/(\d+)-(s|b)\.webp$/, async (req, res, next) => {
  try { const r = await BI.data(Number(req.params[0]), req.params[1] === 's' ? 'small' : 'big'); if (!r) return next(); res.set({ 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' }).type('image/webp').send(r.d); } catch (e) { next(e); }
});
router.get('/blog/sitemap.xml', async (req, res, next) => {
  try {
    const site = Blog.mentezSite();
    const posts = await Blog.published({ limit: 5000, audience: 'profissional' });
    const temas = [...new Set(posts.map((p) => p.tema))].filter((t) => Blog.TEMAS_PRO[t]);
    res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site}/blog</loc></url>${temas.map((t) => `<url><loc>${site}/blog/tema/${t}</loc></url>`).join('')}${posts.map((p) => `<url><loc>${site}/blog/${p.slug}</loc><lastmod>${new Date(p.published_at).toISOString().slice(0, 10)}</lastmod></url>`).join('')}</urlset>`);
  } catch (e) { next(e); }
});
router.get('/blog/feed.xml', async (req, res, next) => {
  try {
    const site = Blog.mentezSite(); const x = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const posts = await Blog.published({ limit: 30, audience: 'profissional' });
    res.set('Cache-Control', 'public, max-age=3600').type('application/rss+xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Blog da Mentez</title><link>${site}/blog</link><description>Artigos práticos para psicólogos.</description><language>pt-BR</language>${posts.map((p) => `<item><title>${x(p.title)}</title><link>${site}/blog/${p.slug}</link><guid>${site}/blog/${p.slug}</guid><pubDate>${new Date(p.published_at).toUTCString()}</pubDate><description>${x(p.excerpt)}</description></item>`).join('')}</channel></rss>`);
  } catch (e) { next(e); }
});
router.get('/blog/:slug', async (req, res, next) => {
  try {
    const p = await Blog.bySlug(req.params.slug);
    if (!p) return next();
    if (p.audience !== 'profissional') return res.redirect(301, `https://${process.env.BEM_HOST || 'bemestarmental.com.br'}/blog/${p.slug}`); // artigo para pacientes: mora no portal
    const site = Blog.mentezSite();
    const [rel, img] = await Promise.all([Blog.related(p, 3).then(withImgs), BI.infoOf(p.id).catch(() => null)]);
    const credit = BI.creditOf(img);
    const faq = faqOf(p.body);
    const ld = [{ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.seo || p.excerpt || '', datePublished: new Date(p.pub).toISOString(), dateModified: new Date(p.updated_at).toISOString(),
      mainEntityOfPage: `${site}/blog/${p.slug}`, inLanguage: 'pt-BR', image: img ? `${site}/blog/img/${p.id}-b.webp?v=${img.v}` : undefined,
      author: { '@type': 'Organization', name: 'Equipe Mentez', url: `${site}/` }, publisher: { '@type': 'Organization', name: 'Mentez', url: `${site}/`, logo: { '@type': 'ImageObject', url: `${site}/apple-touch-icon.png` } } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Blog', item: `${site}/blog` }, { '@type': 'ListItem', position: 2, name: Blog.TEMAS[p.tema] || 'Artigos', item: `${site}/blog/tema/${p.tema}` }, { '@type': 'ListItem', position: 3, name: p.title }] }];
    if (faq.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) });
    // chamada no meio do texto (antes do 2º subtítulo) e no fim
    const mid = `<aside class="bl-inline"><b>Quer tirar isso do papel?</b><span>A Mentez organiza agenda, cobranças e prontuário, e o Zelo responde seus pacientes no WhatsApp.</span><a class="btn" href="${TRIAL}">Testar grátis por 14 dias</a></aside>`;
    let art = md(p.body);
    const first = art.indexOf('<h2'); const second = first >= 0 ? art.indexOf('<h2', first + 3) : -1;
    if (second > 0) art = art.slice(0, second) + mid + art.slice(second);
    const body = html`<article>
      <section class="page-hero bl-hero"><div class="wrap">
        <nav class="kick" aria-label="Você está em"><a href="/blog">Blog</a> · <a href="/blog/tema/${p.tema}">${Blog.TEMAS[p.tema] || 'Artigos'}</a></nav>
        <h1 class="h-l" style="margin-top:22px">${p.title}</h1>${p.excerpt ? html`<p class="lede">${p.excerpt}</p>` : ''}
        <p class="bl-meta bl-meta--d">Equipe Mentez · ${dateBR(p.pub)} · ${readingMinutes(p.body)} min de leitura</p>
      </div></section>
      <div class="wrap bl-art">
        <div class="bl-art__main">
          ${img ? html`<figure class="bl-cover"><img src="/blog/img/${p.id}-b.webp?v=${img.v}" srcset="/blog/img/${p.id}-s.webp?v=${img.v} 480w, /blog/img/${p.id}-b.webp?v=${img.v} ${img.w}w" sizes="(min-width: 1100px) 760px, 94vw" alt="${img.alt || ''}" width="${img.w}" height="${img.h}" fetchpriority="high" decoding="async">
            ${credit?.text ? html`<figcaption>${credit.url && /^https:\/\//.test(credit.url) ? html`<a href="${credit.url}" target="_blank" rel="noopener nofollow">${credit.text}</a>` : credit.text}</figcaption>` : ''}</figure>` : ''}
          <div class="bl-prose">${raw(art)}</div>
        </div>
        <aside class="bl-side"><div class="bl-sticky">
          <span class="kick">Para o seu consultório</span>
          <h2>Agenda, prontuário e o Zelo atendendo por você</h2>
          <p>A Mentez é o sistema de gestão feito para psicólogos: agenda on-line, lembretes que reduzem faltas, Pix e recibos, prontuário com sigilo e um atendente de IA no WhatsApp.</p>
          <a class="btn" href="${TRIAL}">Testar grátis por 14 dias</a>
          <a class="btn line" href="https://${process.env.BEM_HOST || 'bemestarmental.com.br'}/para-profissionais" rel="noopener">Perfil grátis no Bem-Estar Mental</a>
        </div></aside>
      </div></article>
      ${rel.length ? html`<section class="pad paper2" style="padding-top:64px;padding-bottom:64px"><div class="wrap"><h2 class="h-m" style="margin-bottom:32px">Leia também</h2><div class="bl-grid">${rel.map(card)}</div></div></section>` : ''}
      ${ctaBand}`;
    return send(res, shell({ title: `${p.title} · Mentez`, desc: p.seo || p.excerpt || '', canonical: `/blog/${p.slug}`, image: img ? `/blog/img/${p.id}-b.webp?v=${img.v}` : '', ld, body }));
  } catch (e) { next(e); }
});

// Ambiente de testes: o resto do site estático (no ar, quem serve é o Caddy)
const DIR = process.env.MENTEZ_SITE_DIR || '';
if (DIR && fs.existsSync(DIR)) router.use(express.static(DIR, { maxAge: '5m', extensions: ['html'] }));
// endereço que não existe
router.use((req, res) => {
  const page404 = DIR && path.join(DIR, '404.html');
  if (page404 && fs.existsSync(page404)) return res.status(404).set('Cache-Control', 'no-store').sendFile(page404);
  res.status(404).set('Cache-Control', 'no-store').type('html').send(String(shell({ title: 'Página não encontrada · Mentez', desc: '', canonical: '/blog', noindex: true,
    body: html`<section class="page-hero"><div class="wrap"><span class="kick">404</span><h1 class="h-l" style="margin-top:22px">Página não encontrada.</h1><p class="lede">O artigo pode ter mudado de endereço.</p><p style="margin-top:28px"><a class="btn" href="/blog">Ver todos os artigos</a></p></div></section>` })));
});
