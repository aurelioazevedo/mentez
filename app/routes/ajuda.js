// Base de conhecimento dentro do sistema: /ajuda (busca e módulos), /ajuda/:artigo e /ajuda/primeiros-passos
// (lista viva do que a clínica já configurou). O conteúdo vem de app/manual/*.md (lib/manual.js).
import { page, html, raw, icon } from '../lib/html.js';
import { router, send, str } from '../lib/router.js';
import { q, one } from '../lib/db.js';
import { can } from '../lib/perm.js';
import * as Manual from '../lib/manual.js';
import * as Brand from '../lib/brand.js';

const ICONS = { rocket: 'ajuda', home: 'home', calendar: 'agenda', 'calendar-plus': 'agenda', clock: 'escala', users: 'pacientes', 'file-text': 'termos', 'file-check': 'termos', video: 'recepcao', message: 'crm', bot: 'ajuda', tv: 'recepcao', kanban: 'crm', megaphone: 'marketing', globe: 'marketing', heart: 'marketing', wallet: 'financeiro', shield: 'termos', chart: 'relatorios', clipboard: 'exercicios', smartphone: 'conta', 'user-cog': 'usuarios', settings: 'config', lock: 'conta', 'life-buoy': 'ajuda', user: 'conta', toy: 'brinquedoteca' };
const ic = (a) => icon(ICONS[a.icon] || 'ajuda');
const brDate = (ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(ymd) ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : '');

// ---------- primeiros passos: o que a clínica já fez ----------
async function safe(fn, d = false) { try { return await fn(); } catch { return d; } }
export async function steps(user) {
  const b = Brand.get() || {};
  const W = await import('../lib/whatsapp.js'); const A = await import('../lib/agent.js'); const SC = await import('../lib/schedule.js');
  const BK = await import('../lib/booking.js'); const P = await import('../lib/portal.js'); const BU = await import('../lib/backup.js');
  const pros = await safe(() => q("SELECT id FROM users WHERE active = 1 AND attends = 1 AND role IN ('admin','psicologo')"), []);
  const nUsers = Number((await safe(() => one('SELECT COUNT(*) n FROM users WHERE active = 1'), { n: 1 })).n);
  const wc = await safe(() => W.config(), null);
  const waOk = wc && W.ready(wc) ? /open|connected/i.test(String(await safe(() => W.connectionState(wc), ''))) : false;
  let sched = false; for (const p of pros) { if ((await safe(() => SC.getSchedule(p.id), {})).configured) { sched = true; break; } }
  const list = [
    { key: 'identidade', title: 'Identidade da clínica', text: 'Nome, CRP, contatos, logo e cores.', href: '/configuracoes/identidade', done: !!(b.name || b.who) && !!(b.logo || b.crp), admin: true },
    { key: 'escala', title: 'Escala de atendimento', text: 'Dias, horários e duração da sessão de cada profissional.', href: '/escala', done: sched },
    { key: 'whatsapp', title: 'WhatsApp conectado', text: 'Lembretes, confirmações, cobranças e o Zelo.', href: '/configuracoes/whatsapp', done: waOk, admin: true },
    { key: 'zelo', title: 'Zelo, o atendente virtual', text: 'Atende, agenda e responde no WhatsApp e no site, 24 horas.', href: '/configuracoes/agente', done: !!(await safe(async () => A.ready(await A.config()))), admin: true },
    { key: 'paciente', title: 'Primeiro paciente', text: 'Cadastre ou importe seus pacientes.', href: '/pacientes', done: Number((await safe(() => one('SELECT COUNT(*) n FROM patients'), { n: 0 })).n) > 0 },
    { key: 'equipe', title: 'Equipe', text: 'Convide psicólogos, recepção e financeiro (pule se atende sozinho).', href: '/usuarios', done: nUsers > 1, admin: true, optional: true },
    { key: 'agendamento', title: 'Agendamento online', text: 'Página para o paciente marcar sozinho.', href: '/configuracoes/agendamento-online', done: !!(await safe(async () => (await BK.config()).enabled)), admin: true },
    { key: 'portal', title: 'App do paciente', text: 'Sessões, Pix, recibos e termos no celular do paciente.', href: '/configuracoes/portal', done: !!(await safe(async () => (await P.config()).enabled)), admin: true },
    { key: 'backup', title: 'Backup no Google Drive', text: 'Cópia automática dos dados da clínica.', href: '/configuracoes/backup', done: !!(await safe(async () => (await BU.config()).refresh_enc)), admin: true },
    { key: '2fa', title: 'Login em duas etapas', text: 'Proteção extra para a sua conta.', href: '/conta', done: !!(await safe(async () => (await one('SELECT totp_enabled FROM users WHERE id = ?', [user.id]))?.totp_enabled)) },
  ];
  const mine = list.filter((s) => !s.admin || can(user, 'usuarios'));
  return { list: mine, done: mine.filter((s) => s.done).length, total: mine.length };
}

// Cartão do Início (só enquanto há passos pendentes e a pessoa não dispensou)
export async function homeCard(req) {
  if (/(?:^|;\s*)pp_off=1/.test(req.headers.cookie || '')) return '';
  const st = await steps(req.user);
  if (st.done >= st.total) return '';
  const next = st.list.filter((s) => !s.done).slice(0, 3);
  return html`<section class="card pp-card" aria-labelledby="pp-t">
    <header class="sd-h"><div><p class="eyebrow">Primeiros passos</p><h2 id="pp-t">${st.done} de ${st.total} concluídos</h2></div>
      <span class="pp-acts"><a class="btn btn-sm" href="/ajuda/primeiros-passos">Ver tudo</a><button type="button" class="btn ghost btn-sm" data-pp-off title="Esconder este cartão">Dispensar</button></span></header>
    <div class="pp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${st.total}" aria-valuenow="${st.done}"><i style="width:${Math.round(st.done / st.total * 100)}%"></i></div>
    <ul class="pp-next">${next.map((s) => html`<li><a href="${s.href}"><b>${s.title}</b><small>${s.text}</small></a></li>`)}</ul>
  </section>`;
}

// ---------- páginas ----------
export const ajuda = router();
const searchBox = (qv = '') => html`<form class="kb-search" action="/ajuda" method="get" role="search">
  <span class="kb-ico">${icon('busca')}</span><input name="q" type="search" value="${qv}" placeholder="Pesquise: conectar WhatsApp, recibo, sessão recorrente, Zelo…" aria-label="Pesquisar na ajuda" autocomplete="off" data-kb-q>
  <button class="btn">Buscar</button></form><div class="kb-live" data-kb-live hidden></div>`;
const snippet = (text, qv) => {
  const plain = String(text).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*#>`]/g, '').replace(/\s+/g, ' ').trim();
  const toks = Manual.tokens(qv); const n = Manual.norm(plain);
  let at = -1; for (const t of toks) { const i = n.indexOf(t.slice(0, Math.max(3, t.length - 1))); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const start = Math.max(0, at - 60); return (start ? '…' : '') + plain.slice(start, start + 220) + (plain.length > start + 220 ? '…' : '');
};

ajuda.get('/busca.json', (req, res) => {
  const qv = str(req.query.q, 120);
  const hits = qv.length >= 2 ? Manual.search(qv, { audience: 'equipe', limit: 6 }) : [];
  res.set('Cache-Control', 'no-store').json(hits.map((h) => ({ t: h.a.title, s: h.s.heading, u: `/ajuda/${h.a.slug}${h.s.anchor ? `#${h.s.anchor}` : ''}`, x: snippet(h.s.text, qv) })));
});

ajuda.get('/', async (req, res) => {
  const qv = str(req.query.q, 120);
  const arts = Manual.list('equipe');
  let body;
  if (qv) {
    const hits = Manual.search(qv, { audience: 'equipe', limit: 12 });
    body = html`<section class="card"><h2>${hits.length ? `Resultados para “${qv}”` : `Nada encontrado para “${qv}”`}</h2>
      ${hits.length ? html`<ol class="kb-results">${hits.map((h) => html`<li><a href="/ajuda/${h.a.slug}${h.s.anchor ? `#${h.s.anchor}` : ''}"><b>${h.a.title}${h.s.heading ? html` <span>› ${h.s.heading}</span>` : ''}</b><small>${snippet(h.s.text, qv)}</small></a></li>`)}</ol>`
        : html`<p class="muted">Tente outras palavras, pergunte ao <button type="button" class="link" data-hb-open>Zelo</button> ou <a href="/suporte/novo">abra um chamado</a>.</p>`}</section>`;
  } else {
    const st = await steps(req.user).catch(() => null);
    body = html`${st ? html`<a class="card kb-start" href="/ajuda/primeiros-passos"><span class="kb-ic">${icon('ajuda')}</span><span><b>Primeiros passos</b><small>${st.done} de ${st.total} concluídos · o que configurar para a clínica funcionar redondo</small></span><span class="pp-bar"><i style="width:${Math.round(st.done / st.total * 100)}%"></i></span></a>` : ''}
      <div class="kb-grid">${arts.filter((a) => a.slug !== 'primeiros-passos').map((a) => html`<a class="card kb-card" href="/ajuda/${a.slug}"><span class="kb-ic">${ic(a)}</span><b>${a.title}</b><small>${a.summary}</small></a>`)}</div>
      <p class="muted small kb-foot">Para pacientes: <a href="/ajuda/paciente">Guia do paciente</a> · Não achou? Pergunte ao <button type="button" class="link" data-hb-open>Zelo</button> ou <a href="/suporte/novo">abra um chamado</a>.</p>`;
  }
  send(res, page(req, { title: 'Ajuda', active: '', body: html`<header class="ph kb-head"><div><p class="eyebrow">Base de conhecimento</p><h1>Como podemos ajudar?</h1>
      <p class="muted">Passo a passo de todos os módulos da Mentez. O Zelo, no ícone ? do topo, responde com base neste manual.</p></div></header>
    ${searchBox(qv)}${body}<script src="/static/ajuda.js" defer></script>` }));
});

ajuda.get('/primeiros-passos', async (req, res) => {
  const st = await steps(req.user);
  const a = Manual.bySlug('primeiros-passos');
  send(res, page(req, { title: 'Primeiros passos', active: '', body: html`<header class="ph"><div><p class="eyebrow"><a href="/ajuda">Ajuda</a></p><h1>Primeiros passos</h1>
      <p class="muted">${st.done} de ${st.total} concluídos. A lista se atualiza sozinha conforme você configura.</p></div></header>
    <section class="card"><div class="pp-bar pp-bar--lg" role="progressbar" aria-valuemin="0" aria-valuemax="${st.total}" aria-valuenow="${st.done}"><i style="width:${Math.round(st.done / st.total * 100)}%"></i></div>
      <ol class="pp-list">${st.list.map((s) => html`<li class="${s.done ? 'ok' : ''}"><span class="pp-ck" aria-hidden="true">${s.done ? '✓' : ''}</span><div><b>${s.title}</b>${s.optional ? html` <small class="muted">(opcional)</small>` : ''}<small>${s.text}</small></div>
        ${s.done ? html`<span class="badge b-realizada">Feito</span>` : html`<a class="btn btn-sm" href="${s.href}">Configurar</a>`}</li>`)}</ol></section>
    ${a ? html`<article class="card kb-art">${raw(Manual.render(a))}</article>` : ''}` }));
});

ajuda.get('/brinquedoteca', (req, res) => res.redirect(301, '/ajuda/jogos')); // nome antigo
ajuda.get('/:slug', (req, res, next) => {
  const a = Manual.bySlug(String(req.params.slug));
  if (!a) return next();
  const toc = a.sections.filter((s) => s.heading);
  const others = Manual.list(a.audience).filter((x) => x.slug !== a.slug && x.slug !== 'primeiros-passos').slice(0, 30);
  send(res, page(req, { title: `${a.title} · Ajuda`, active: '', body: html`<header class="ph"><div><p class="eyebrow"><a href="/ajuda">Ajuda</a>${a.audience === 'paciente' ? ' · para pacientes' : ''}</p><h1>${a.title}</h1><p class="muted">${a.summary}</p></div></header>
    ${searchBox()}
    <div class="kb-layout">
      <article class="card kb-art">${raw(Manual.render(a))}
        <footer class="kb-meta"><span class="muted small">${a.updated ? `Atualizado em ${brDate(a.updated)}` : ''}</span><span class="small">Ficou dúvida? Pergunte ao <button type="button" class="link" data-hb-open>Zelo</button> ou <a href="/suporte/novo?de=${encodeURIComponent(`/ajuda/${a.slug}`)}">abra um chamado</a>.</span></footer></article>
      <aside class="kb-side">${toc.length > 1 ? html`<nav class="card kb-toc" aria-label="Nesta página"><b>Nesta página</b>${toc.map((s) => html`<a href="#${s.anchor}">${s.heading}</a>`)}</nav>` : ''}
        <nav class="card kb-toc" aria-label="Outros módulos"><b>Outros módulos</b>${others.map((x) => html`<a href="/ajuda/${x.slug}">${x.title}</a>`)}</nav></aside>
    </div><script src="/static/ajuda.js" defer></script>` }));
});
