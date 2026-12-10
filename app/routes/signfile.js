// /assinar/:kind/:ref — assinatura digital de recibos e do prontuário impresso (A1, nuvem ou PDF assinado fora)
import express from 'express';
import * as Brand from '../lib/brand.js';
import { one, audit } from '../lib/db.js';
import { money, label, brDate } from '../lib/html.js';
import { router, int } from '../lib/router.js';
import { decrypt } from '../lib/crypto.js';
import { canSeePatient } from '../lib/perm.js';
import { longDate, todayLocal } from '../lib/time.js';
import * as SF from '../lib/signfile.js';
import * as Cloud from '../lib/icpcloud.js';
import * as Rec from '../lib/records.js';
import * as CID from '../lib/cid.js';
import { buildLetterPdf } from '../lib/pdfdoc.js';
import { receiptPdf } from './finance.js';
import { redirectUri } from './icpcloud.js';

const nm = (p) => p.social_name || p.name;
// o que pode ser assinado: carrega, confere quem assina e monta o PDF
const TARGETS = {
  recibo: {
    async load(req, id) {
      const x = await one('SELECT x.*, p.name, p.cpf_enc FROM payments x JOIN patients p ON p.id = x.patient_id WHERE x.id = ?', [id]);
      if (!x || !x.paid_at || x.origin === 'convenio' || !(Number(x.amount) > 0)) return null;
      if (x.professional_id !== req.user.id) return { denied: 'Só o(a) profissional do atendimento assina o recibo com o próprio certificado.' };
      return x;
    },
    back: (id) => `/financeiro/${id}/recibo#assinatura`,
    pdf: (x) => receiptPdf(x),
    reason: (x) => `Recibo ${money(x.amount)}`,
    file: (x, signed) => `recibo-${x.id}${signed ? '-assinado' : ''}.pdf`,
  },
  prontuario: {
    async load(req, id) {
      const p = await one('SELECT * FROM patients WHERE id = ?', [id]);
      if (!p || !canSeePatient(req.user, p)) return null;
      const records = await Rec.forPatient(p.id, req.user.id, { asc: true });
      if (!records.length) return { denied: 'Você ainda não tem registros no prontuário deste paciente.' };
      return { ...p, records };
    },
    back: (id) => `/pacientes/${id}/prontuario#assinatura`,
    async pdf(p, req) {
      const me = await one('SELECT name, title, crp FROM users WHERE id = ?', [req.user.id]);
      const role = me?.title === 'Dr.' ? 'Psicólogo' : 'Psicóloga';
      const info = [`Paciente: ${p.name}${p.social_name ? ` (nome social: ${p.social_name})` : ''}`, p.birth_date ? `Nascimento: ${brDate(p.birth_date)}` : '', `Início: ${brDate(p.created_at)}`].filter(Boolean).join('\n');
      const blocks = [{ text: info }, ...p.records.map((rec) => ({
        h: `${brDate(rec.record_date)} · ${label(rec.kind)}${Rec.sessionType(rec) ? ` · ${Rec.sessionType(rec)}` : ''}`,
        text: [rec.demand ? `Demanda trazida: ${rec.demand}` : '', rec.text,
          rec.hypothesis || rec.cid10.length || rec.cid11.length ? `Hipótese diagnóstica: ${rec.hypothesis || '-'}${rec.cid10.length ? ` · CID-10: ${rec.cid10.map((c) => `${c}${CID.nameOf('cid10', c) ? ` (${CID.nameOf('cid10', c)})` : ''}`).join(', ')}` : ''}${rec.cid11.length ? ` · CID-11: ${rec.cid11.join(', ')}` : ''}` : ''].filter(Boolean).join('\n\n'),
      }))];
      return buildLetterPdf({ title: 'Prontuário psicológico', header: { name: me?.name || Brand.get().short, line: `${role}${me?.crp ? ` · CRP ${me.crp}` : ''}` }, subtitle: nm(p),
        confid: 'Documento sigiloso — Código de Ética Profissional do Psicólogo, art. 9º.', blocks, place: `${Brand.get().city ? `${Brand.get().city}, ` : ''}${longDate(todayLocal())}.`,
        sign: { name: me?.name || '', line: `${role}${me?.crp ? ` · CRP ${me.crp}` : ''}` }, contact: [Brand.get().phone, Brand.get().email, Brand.get().site].filter(Boolean).join(' · '),
        author: me?.name || '', subject: `prontuario:${p.id}:${req.user.id}` });
    },
    reason: (p) => `Prontuário de ${nm(p)}`,
    file: (p, signed) => `prontuario-${String(nm(p)).normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase()}${signed ? '-assinado' : ''}.pdf`,
  },
};

const r = router();
async function target(req, res, next) {
  const T = TARGETS[req.params.kind]; const id = int(req.params.ref);
  if (!T || !id) return next();
  const obj = await T.load(req, id);
  if (!obj) return next();
  if (obj.denied) { res.flash(obj.denied, 'err'); return res.redirect(T.back(id)); }
  Object.assign(req, { sfT: T, sfObj: obj, sfId: id, sfKind: req.params.kind });
  next();
}
const fresh = async (req) => { const pdf = await req.sfT.pdf(req.sfObj, req); await SF.saveBase(req.sfKind, req.sfId, req.user.id, pdf); return pdf; };

// PDF para assinar fora (fica guardado para conferir o arquivo assinado que voltar)
r.get('/:kind/:ref/base.pdf', target, async (req, res) => {
  const pdf = await fresh(req);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${req.sfT.file(req.sfObj, false)}"`, 'Cache-Control': 'no-store' }).send(pdf);
});
r.get('/:kind/:ref/assinado.pdf', target, async (req, res, next) => {
  const last = await SF.latest(req.sfKind, req.sfId, req.sfKind === 'prontuario' ? req.user.id : null);
  const pdf = last ? await SF.pdfOf(last.id) : null;
  if (!pdf) return next();
  await audit(req, 'assinado-baixar', `${req.sfKind}:${req.sfId}`);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${req.sfT.file(req.sfObj, true)}"`, 'Cache-Control': 'no-store' }).send(pdf);
});
r.post('/:kind/:ref/a1', target, async (req, res) => {
  try {
    await SF.signA1({ kind: req.sfKind, refId: req.sfId, userId: req.user.id, pdf: await fresh(req), pass: String(req.body.senha || ''), reason: req.sfT.reason(req.sfObj) });
    await audit(req, 'assinar-icp', `${req.sfKind}:${req.sfId} a1`);
    res.flash(`${SF.KINDS[req.sfKind]} assinado com o seu certificado A1.`);
  } catch (e) { res.flash(`Não foi possível assinar: ${e.message}`, 'err'); }
  res.redirect(req.sfT.back(req.sfId));
});
async function cloudGo(req, res) {
  const provider = await Cloud.userChoice(req.user.id);
  if (!provider || !Cloud.ready(await Cloud.config(), provider)) { res.flash('Escolha o seu certificado em nuvem em Conta → Certificado digital.', 'err'); return res.redirect(req.sfT.back(req.sfId)); }
  await fresh(req);
  const token = await Cloud.sessionToken(req.user.id, provider);
  if (token) {
    try { await SF.signCloud({ kind: req.sfKind, refId: req.sfId, userId: req.user.id, provider, token, reason: req.sfT.reason(req.sfObj), location: Brand.get().place || 'Brasil' }); await audit(req, 'assinar-icp', `${req.sfKind}:${req.sfId} nuvem ${provider}`); res.flash(`${SF.KINDS[req.sfKind]} assinado com ${Cloud.PROVIDERS[provider].label}.`); return res.redirect(req.sfT.back(req.sfId)); }
    catch { await Cloud.dropToken(req.user.id, provider); } // sessão vencida na certificadora: pede nova aprovação
  }
  try { res.redirect(await Cloud.start({ userId: req.user.id, target: `${req.sfKind}:${req.sfId}`, provider, cpf: await SF.expectedCpf(req.user.id), redirectUri: redirectUri(req) })); }
  catch (e) { res.flash(e.message, 'err'); res.redirect(req.sfT.back(req.sfId)); }
}
r.get('/:kind/:ref/nuvem', target, cloudGo);
r.post('/:kind/:ref/nuvem', target, cloudGo);
r.post('/:kind/:ref/enviar', express.raw({ type: () => true, limit: '12mb' }), target, async (req, res) => {
  const back = req.sfT.back(req.sfId).replace('#', `?enviado=${Date.now()}#`);
  try {
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!buf || buf.subarray(0, 5).toString() !== '%PDF-') throw new Error('envie o arquivo PDF.');
    const out = await SF.acceptUpload({ kind: req.sfKind, refId: req.sfId, userId: req.user.id, buf });
    await audit(req, 'assinar-icp', `${req.sfKind}:${req.sfId} ${out.via}`);
    res.flash(out.via === 'govbr' ? `Assinatura gov.br conferida e guardada: ${out.name} (assinatura eletrônica avançada).` : `Assinatura conferida e guardada: ${out.name} · ${out.issuer}.`);
  } catch (e) { res.flash(`PDF não aceito: ${e.message}`, 'err'); }
  res.json({ ok: true, redirect: back });
});

// volta da certificadora para um recibo/prontuário (chamado pelo retorno comum em /assinatura/retorno)
export async function cloudFinish(req, f) {
  const [kind, ref] = String(f.target).split(':'); const T = TARGETS[kind]; const id = int(ref);
  if (!T || !id) throw new Error('pedido de assinatura inválido.');
  const obj = await T.load(req, id);
  if (!obj || obj.denied) throw new Error(obj?.denied || 'não encontrado.');
  await SF.signCloud({ kind, refId: id, userId: req.user.id, provider: f.provider, token: f.token, reason: T.reason(obj), location: Brand.get().place || 'Brasil' });
  return { back: T.back(id), label: SF.KINDS[kind] };
}
export const backOf = (target) => { const [kind, ref] = String(target || '').split(':'); return TARGETS[kind] && int(ref) ? TARGETS[kind].back(int(ref)) : '/'; };
export default r;
