// Mensagem para o paciente com o que foi combinado na sessão (cartão da tela da sessão e fechamento).
import express from 'express';
import { one, audit } from '../lib/db.js';
import { router, int, str } from '../lib/router.js';
import { canSeePatient, forbidden, isClinician } from '../lib/perm.js';
import * as Tenancy from '../lib/tenancy.js';
import * as PM from '../lib/patmsg.js';

const r = router();
const baseUrl = (req) => Tenancy.env('PUBLIC_URL') || `${req.protocol}://${req.get('host')}`;
async function load(req) {
  const p = await one('SELECT * FROM patients WHERE id = ?', [int(req.body.pid)]);
  if (!p) return {};
  if (!canSeePatient(req.user, p) || !isClinician(req.user.role)) throw forbidden();
  const a = int(req.body.appt) ? await one('SELECT * FROM appointments WHERE id = ? AND patient_id = ?', [int(req.body.appt), p.id]) : null;
  return { p, a };
}
r.post('/montar', express.json({ limit: '20kb' }), async (req, res) => {
  const { p, a } = await load(req); if (!p) return res.status(404).json({ ok: false, error: 'Paciente não encontrado.' });
  const out = await PM.compose({ patient: p, appt: a, user: req.user, ai: !!req.body.ai });
  if (out.error) return res.status(400).json({ ok: false, error: out.error });
  res.json({ ok: true, ...out });
});
r.post('/enviar', express.json({ limit: '60kb' }), async (req, res) => {
  const { p, a } = await load(req); if (!p) return res.status(404).json({ ok: false, error: 'Paciente não encontrado.' });
  const b = req.body || {};
  const out = await PM.sendMsg({ patient: p, appt: a, user: req.user, text: str(b.text, 4000), exKeys: [].concat(b.ex || []).map(String), wa: !!b.wa, email: !!b.email, copy: !!b.copy, baseUrl: baseUrl(req) });
  if (!out.ok) return res.status(400).json(out);
  await audit(req, 'mensagem-paciente', `patient:${p.id}${a ? ` appointment:${a.id}` : ''} ${out.channels.join(',')}`);
  res.json(out);
});
export default r;
