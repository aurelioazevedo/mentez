// Brinquedoteca (equipe): catálogo de jogos com ficha clínica, modo consultório (mesma tela, com registro na sessão)
// e modo estudo (nada é salvo). Na teleconsulta o jogo abre pelo botão “Jogos” da sala (routes/tele.js).
import * as Decks from '../lib/decks.js';
import express from 'express';
import { q, one, audit } from '../lib/db.js';
import { page, bare, html, raw, VERSION, waLink, appLogo } from '../lib/html.js';
import * as Brand from '../lib/brand.js';
import { router, send, int, str } from '../lib/router.js';
import { patientScope, canSeePatient, forbidden, isClinician, proName } from '../lib/perm.js';
import * as Play from '../lib/play.js';

const r = router();
const first = (s) => String(s || '').trim().split(/\s+/)[0];
const json = (o) => raw(JSON.stringify(o).replace(/</g, '\\u003c'));

r.get('/', async (req, res) => {
  const sc = patientScope(req.user);
  const today = await q(`SELECT a.id, a.patient_id, a.starts_at, a.modality, a.tele_used, a.meeting_link, p.name, p.social_name FROM appointments a JOIN patients p ON p.id = a.patient_id
    WHERE DATE(a.starts_at) = CURDATE() AND a.status <> 'cancelada' ${sc.sql} ORDER BY a.starts_at LIMIT 60`, sc.params);
  const pats = await q(`SELECT p.id, p.name, p.social_name, p.birth_date FROM patients p WHERE p.status IN ('ativo','pausa') ${sc.sql} ORDER BY p.name LIMIT 800`, sc.params);
  const age = (b) => { if (!b) return null; const d = new Date(b); const n = new Date(); let y = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) y--; return y; };
  const kids = pats.filter((p) => { const a = age(p.birth_date); return a != null && a < 18; });
  const others = pats.filter((p) => !kids.includes(p));
  // ?p= paciente e ?a= sessão (vindo da tela da sessão); ?jogo= abre direto
  const qp = int(req.query.p); const qa = int(req.query.a);
  const selVal = qp ? `${qp}:${qa || ''}` : '';
  const nm = (p) => p.social_name || p.name;
  const opt = (v, label, kid) => html`<option value="${v}" data-kid="${first(kid)}" ${v === selVal ? raw('selected') : ''}>${label}</option>`;
  const mode = req.query.modo === 'estudo' ? 'estudo' : 'consultorio';
  const ext = mode === 'consultorio' ? today.filter((a) => a.modality === 'online' && !(a.tele_used === 'propria' || /\/tc\//.test(a.meeting_link || ''))) : [];
  const open = Play.byId[str(req.query.jogo)] ? str(req.query.jogo) : null;
  const cfg = { catalog: Play.catalog(), logUrl: '/jogos/registro', proName: first(req.user.name), open };
  const hasSel = selVal && ![...today.map((a) => `${a.patient_id}:${a.id}`), ...pats.map((p) => `${p.id}:`)].includes(selVal);
  send(res, page(req, { title: 'Jogos', active: 'brinquedoteca', body: html`<header class="ph"><div><p class="eyebrow">Atendimento infantil, adolescente e adulto</p><h1>Jogos</h1>
      <p class="muted">Jogos terapêuticos para crianças e baralhos terapêuticos para adolescentes e adultos. <b>Na teleconsulta</b>, use o botão “Jogos” da sala: o jogo aparece na tela do paciente também. <b>Aqui</b>, as duas pessoas jogam na mesma tela (consultório) ou você conhece os jogos sem salvar nada (estudo).</p></div>
      <div class="ph-actions"><a class="btn ${mode === 'consultorio' ? '' : 'ghost'}" href="/jogos">Consultório</a><a class="btn ${mode === 'estudo' ? '' : 'ghost'}" href="/jogos?modo=estudo">Estudo</a></div></header>
    ${mode === 'consultorio' ? html`<div class="card bq-pick"><label class="fld"><span>Paciente (para registrar o jogo na sessão)</span><select data-bq-patient>
        <option value="" data-kid="Criança">— escolha —</option>
        ${hasSel ? opt(selVal, 'Paciente da sessão', 'Criança') : ''}
        ${today.length ? html`<optgroup label="Sessões de hoje">${today.map((a) => opt(`${a.patient_id}:${a.id}`, `${String(a.starts_at).slice(11, 16)} · ${nm(a)}`, nm(a)))}</optgroup>` : ''}
        ${kids.length ? html`<optgroup label="Crianças e adolescentes">${kids.map((p) => opt(`${p.id}:`, nm(p), nm(p)))}</optgroup>` : ''}
        ${others.length ? html`<optgroup label="Outros pacientes">${others.map((p) => opt(`${p.id}:`, nm(p), nm(p)))}</optgroup>` : ''}
      </select></label><p class="muted small">O registro fica na sessão do dia (ou na sessão escolhida) e só você vê. Use “📝 Registrar” dentro do jogo.</p></div>`
    : html`<p class="note">Modo estudo: jogue à vontade para conhecer os jogos. Nada é salvo.</p>`}
    ${ext.length ? html`<div class="card bq-ext"><b>🎲 Sessões de hoje pelo Meet ou Zoom</b><p class="muted small">Abra os jogos da sessão e envie o link para a criança jogar junto, numa janela ao lado da chamada.</p>
      <p>${ext.map((a) => html`<a class="btn ghost sm" href="/jogos/online/${a.id}">${String(a.starts_at).slice(11, 16)} · ${nm(a)}</a> `)}</p></div>` : ''}
    <section class="bq-page" data-bq-page data-mode="${mode}"></section>
    <script type="application/json" id="bq-cfg">${json({ ...cfg, canLog: mode === 'consultorio' })}</script>
    <script src="/static/baralhos.js?v=${Decks.version()}" defer></script><script src="/static/brinquedoteca-jogos.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos2.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos3.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos4.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca.js?v=${VERSION}" defer></script>` }));
});

// Registro do jogo na sessão (teleconsulta e consultório)
r.post('/registro', express.json({ limit: '20kb' }), async (req, res) => {
  const b = req.body || {};
  const p = await one('SELECT id, owner_id FROM patients WHERE id = ?', [int(b.patient)]);
  if (!p || !canSeePatient(req.user, p)) return res.status(403).json({ ok: false, error: 'Paciente não encontrado.' });
  let appt = int(b.appt) || null;
  if (appt) { const a = await Play.ownerOfAppt(appt); if (!a || a.patient_id !== p.id) appt = null; }
  try {
    const id = await Play.log({ patientId: p.id, apptId: appt, userId: req.user.id, game: String(b.game || ''), mode: b.mode, summary: b.summary });
    await audit(req, 'brinquedoteca-registro', `patient:${p.id}`);
    res.json({ ok: true, id });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
r.post('/registro/:id/apagar', async (req, res) => {
  await Play.remove(req.user.id, int(req.params.id));
  await audit(req, 'brinquedoteca-apagar', `play_log:${int(req.params.id)}`);
  if (req.get('accept')?.includes('json')) return res.json({ ok: true });
  const back = String(req.body?.back || ''); res.flash('Registro do jogo apagado.').redirect(/^\/(?!\/)/.test(back) ? back : '/jogos');
});

// ---------- Meet ou Zoom: a terapeuta joga daqui e a criança pelo link /brincar ----------
const APPT = 'SELECT a.*, p.name, p.social_name, p.owner_id, p.phone FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?';
async function staffAppt(req) {
  const a = await one(APPT, [int(req.params.id)]);
  if (!a) return null;
  if (!canSeePatient(req.user, a) || !isClinician(req.user.role)) throw forbidden();
  return a;
}
r.get('/online/:id', async (req, res, next) => {
  const a = await staffAppt(req); if (!a) return next();
  const kid = first(a.social_name || a.name); const link = Play.kidUrl(a.id);
  const wa = waLink(a.phone, `Oi! Este é o link dos jogos da sessão de hoje com ${kid}: ${link}\nAbra no navegador (de preferência num computador ou tablet) e deixe a chamada aberta em outra janela.`);
  const cfg = { catalog: Play.catalog(), logUrl: '/jogos/registro', proName: first(req.user.name), kid, patient: a.patient_id, appt: a.id, sigUrl: `/jogos/online/${a.id}/sinal` };
  res.set('Cache-Control', 'no-store');
  await audit(req, 'brinquedoteca-online', `appointment:${a.id}`);
  send(res, page(req, { title: `Jogos · ${kid}`, active: 'brinquedoteca', body: html`<header class="ph"><div><p class="eyebrow">Jogos · Meet ou Zoom</p><h1>Jogos com ${kid}</h1>
      <p class="muted">Deixe a chamada aberta em outra janela. Envie o link abaixo para a criança abrir no navegador: o jogo que você escolher aparece lá também.</p></div>
      <div class="ph-actions"><a class="btn ghost" href="/pacientes/${a.patient_id}/sessao?a=${a.id}">Tela da sessão</a></div></header>
    <div class="card bq-kidlink"><div><b>Link da criança</b><code>${link}</code><small class="muted">Vale só para esta sessão, até 2 horas depois do fim. Dica: cole no chat do Meet ou do Zoom.</small></div>
      <div class="bq-kidlink-a"><button type="button" class="btn" data-copy-text="${link}">Copiar link</button>${wa ? html`<a class="btn ghost" href="${wa}" target="_blank" rel="noopener">Enviar no WhatsApp</a>` : ''}
      <span class="bq-peer" data-bq-peer>Criança ainda não abriu o link</span></div></div>
    <section class="bq-page" data-bq-online="pro"></section>
    <script type="application/json" id="bq-cfg">${json(cfg)}</script>
    <script src="/static/baralhos.js?v=${Decks.version()}" defer></script><script src="/static/brinquedoteca-jogos.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos2.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos3.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos4.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca.js?v=${VERSION}" defer></script>` }));
});
r.get('/online/:id/sinal', async (req, res, next) => {
  const a = await staffAppt(req); if (!a) return next();
  await Play.relay(a.id, 'pro', res);
});
r.post('/online/:id/sinal', express.json({ limit: '320kb' }), async (req, res, next) => {
  const a = await staffAppt(req); if (!a) return next();
  res.json({ ok: await Play.send(a.id, 'pro', req.body?.g) });
});

// Criança (sem login): /brincar/<token>
export const kid = router();
async function kidAppt(req) {
  const id = Play.idOfToken(req.params.tok);
  const a = id ? await one(APPT, [id]) : null;
  if (!a || !(await Play.isOn())) return { a: null, closed: 'Este link de jogos não existe. Confira o link recebido.' };
  const w = Play.kidWindow(a); const now = Date.now();
  if (a.status === 'cancelada') return { a, closed: 'Esta sessão foi cancelada.' };
  if (now < w.opensAt) return { a, closed: 'Os jogos abrem perto do horário da sessão. Volte um pouco antes.' };
  if (now > w.closesAt) return { a, closed: 'O horário desta sessão já passou.' };
  return { a, closed: null };
}
kid.get('/:tok', async (req, res) => {
  const { a, closed } = await kidAppt(req);
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' });
  const proU = a ? await one('SELECT name, title FROM users WHERE id = ?', [a.owner_id]).catch(() => null) : null;
  const pro = proU ? proName(proU) : (Brand.get().proName || '');
  const cfg = { catalog: Play.catalog().map(({ id, emoji, title }) => ({ id, emoji, title })), sigUrl: `/brincar/${req.params.tok}/sinal` };
  send(res, bare('Jogos', html`<main class="bq-kid">
    <header class="bq-kid-top"><span class="tele-brand">${appLogo('tele-logo')}</span><div><b>${a ? `Olá, ${first(a.social_name || a.name)}!` : 'Jogos'}</b>${pro ? html`<small>com ${pro}</small>` : ''}</div></header>
    ${closed ? html`<p class="bq-kid-wait">${closed}</p>` : html`<p class="bq-kid-wait" data-bq-wait>🧸 Aguarde um pouquinho: a terapeuta vai escolher um jogo.<br><small>Deixe a chamada de vídeo aberta em outra janela.</small></p>
      <section class="bq-page" data-bq-online="pac" hidden></section>
      <script type="application/json" id="bq-cfg">${json(cfg)}</script>
      <script src="/static/baralhos.js?v=${Decks.version()}" defer></script><script src="/static/brinquedoteca-jogos.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos2.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos3.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos4.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca.js?v=${VERSION}" defer></script>`}
  </main>`, 'bare bq-kid-body', req));
});
kid.get('/:tok/sinal', async (req, res) => {
  const { a, closed } = await kidAppt(req);
  if (!a || closed) return res.status(404).end();
  await Play.relay(a.id, 'pac', res);
});
kid.post('/:tok/sinal', express.json({ limit: '40kb' }), async (req, res) => {
  const { a, closed } = await kidAppt(req);
  if (!a || closed) return res.status(404).json({ ok: false });
  res.json({ ok: await Play.send(a.id, 'pac', req.body?.g) });
});

export default r;
