// Brinquedoteca (equipe): catálogo de jogos com ficha clínica, modo consultório (mesma tela, com registro na sessão)
// e modo estudo (nada é salvo). Na teleconsulta o jogo abre pelo botão “Jogos” da sala (routes/tele.js).
import express from 'express';
import { q, one, audit } from '../lib/db.js';
import { page, html, raw, VERSION } from '../lib/html.js';
import { router, send, int, str } from '../lib/router.js';
import { patientScope, canSeePatient } from '../lib/perm.js';
import * as Play from '../lib/play.js';

const r = router();
const first = (s) => String(s || '').trim().split(/\s+/)[0];
const json = (o) => raw(JSON.stringify(o).replace(/</g, '\\u003c'));

r.get('/', async (req, res) => {
  const sc = patientScope(req.user);
  const today = await q(`SELECT a.id, a.patient_id, a.starts_at, p.name, p.social_name FROM appointments a JOIN patients p ON p.id = a.patient_id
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
  const open = Play.byId[str(req.query.jogo)] ? str(req.query.jogo) : null;
  const cfg = { catalog: Play.catalog(), logUrl: '/brinquedoteca/registro', proName: first(req.user.name), open };
  const hasSel = selVal && ![...today.map((a) => `${a.patient_id}:${a.id}`), ...pats.map((p) => `${p.id}:`)].includes(selVal);
  send(res, page(req, { title: 'Brinquedoteca', active: 'brinquedoteca', body: html`<header class="ph"><div><p class="eyebrow">Atendimento infantil</p><h1>Brinquedoteca</h1>
      <p class="muted">Jogos terapêuticos com emojis e formas simples. <b>Na teleconsulta</b>, use o botão “Jogos” da sala: o jogo aparece na tela da criança também. <b>Aqui</b>, as duas pessoas jogam na mesma tela (consultório) ou você conhece os jogos sem salvar nada (estudo).</p></div>
      <div class="ph-actions"><a class="btn ${mode === 'consultorio' ? '' : 'ghost'}" href="/brinquedoteca">Consultório</a><a class="btn ${mode === 'estudo' ? '' : 'ghost'}" href="/brinquedoteca?modo=estudo">Estudo</a></div></header>
    ${mode === 'consultorio' ? html`<div class="card bq-pick"><label class="fld"><span>Paciente (para registrar o jogo na sessão)</span><select data-bq-patient>
        <option value="" data-kid="Criança">— escolha —</option>
        ${hasSel ? opt(selVal, 'Paciente da sessão', 'Criança') : ''}
        ${today.length ? html`<optgroup label="Sessões de hoje">${today.map((a) => opt(`${a.patient_id}:${a.id}`, `${String(a.starts_at).slice(11, 16)} · ${nm(a)}`, nm(a)))}</optgroup>` : ''}
        ${kids.length ? html`<optgroup label="Crianças e adolescentes">${kids.map((p) => opt(`${p.id}:`, nm(p), nm(p)))}</optgroup>` : ''}
        ${others.length ? html`<optgroup label="Outros pacientes">${others.map((p) => opt(`${p.id}:`, nm(p), nm(p)))}</optgroup>` : ''}
      </select></label><p class="muted small">O registro fica na sessão do dia (ou na sessão escolhida) e só você vê. Use “📝 Registrar” dentro do jogo.</p></div>`
    : html`<p class="note">Modo estudo: jogue à vontade para conhecer os jogos. Nada é salvo.</p>`}
    <section class="bq-page" data-bq-page data-mode="${mode}"></section>
    <script type="application/json" id="bq-cfg">${json({ ...cfg, canLog: mode === 'consultorio' })}</script>
    <script src="/static/brinquedoteca.js?v=${VERSION}" defer></script>` }));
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
  const back = String(req.body?.back || ''); res.flash('Registro do jogo apagado.').redirect(/^\/(?!\/)/.test(back) ? back : '/brinquedoteca');
});

export default r;
