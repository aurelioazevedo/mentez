// Assinatura digital de recibos e do prontuário impresso (mesmos caminhos dos documentos psicológicos):
//  • A1 pelo sistema · certificado em nuvem (BirdID, VIDaaS…) · PDF assinado fora (token A3, assinador do ITI ou gov.br) e enviado de volta.
// O PDF base fica guardado por pessoa (sign_bases) até a assinatura; o assinado vai para signed_files (o mais recente vale).
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import * as ICP from './icp.js';
import * as Cloud from './icpcloud.js';
import * as Fiscal from './fiscal.js';
import { nowLocal } from './time.js';
import { PDFDocument } from 'pdf-lib';

export const KINDS = { recibo: 'Recibo', prontuario: 'Prontuário' };
export const VIA_LABEL = { a1: 'certificado A1, pelo sistema', nuvem: 'certificado em nuvem, aprovado no celular', externo: 'assinado fora do sistema (ICP-Brasil) e conferido aqui', govbr: 'assinatura gov.br (avançada), conferida aqui' };

export async function saveBase(kind, refId, userId, pdf) {
  await q('REPLACE INTO sign_bases (kind, ref_id, user_id, pdf, created) VALUES (?,?,?,?,?)', [kind, refId, userId, pdf, nowLocal()]);
}
export async function base(kind, refId, userId) {
  const r = await one('SELECT pdf FROM sign_bases WHERE kind = ? AND ref_id = ? AND user_id = ?', [kind, refId, userId]);
  return r ? Buffer.from(r.pdf) : null;
}
// última versão assinada (do prontuário: a de quem assinou, porque cada profissional imprime só os próprios registros)
export async function latest(kind, refId, userId = null) {
  const r = await one(`SELECT id, kind, ref_id, user_id, via, provider, signer_name, signer_cpf_enc, issuer, signed_at FROM signed_files WHERE kind = ? AND ref_id = ?${userId ? ' AND user_id = ?' : ''} ORDER BY id DESC LIMIT 1`, userId ? [kind, refId, userId] : [kind, refId]);
  if (r) { try { r.cpf = r.signer_cpf_enc ? decrypt(r.signer_cpf_enc) : ''; } catch { r.cpf = ''; } }
  return r;
}
export async function pdfOf(id) { const r = await one('SELECT pdf FROM signed_files WHERE id = ?', [id]); return r ? Buffer.from(r.pdf) : null; }
async function save(kind, refId, userId, pdf, sig, via) {
  await q('INSERT INTO signed_files (kind, ref_id, user_id, pdf, via, provider, signer_name, signer_cpf_enc, issuer, signed_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [kind, refId, userId, pdf, via, sig.provider || null, String(sig.name || '').slice(0, 160), sig.cpf ? encrypt(sig.cpf) : null, String(sig.issuer || '').slice(0, 160), nowLocal()]);
  await q('DELETE FROM sign_bases WHERE kind = ? AND ref_id = ? AND user_id = ?', [kind, refId, userId]);
}
// CPF esperado de quem assina: dados fiscais do(a) profissional ou o do certificado A1 cadastrado
export async function expectedCpf(userId) {
  const fp = await Fiscal.profile(userId); if (Fiscal.cpfValid(fp.cpf)) return String(fp.cpf).replace(/\D/g, '');
  return (await ICP.certOf(userId))?.cpf || '';
}
const sameCpf = async (userId, cpf, name) => { const want = await expectedCpf(userId); if (want && cpf && cpf !== want) throw new Error(`o certificado usado é de outra pessoa (${name}). Assine com o seu certificado.`); };

// opções de assinatura de quem está logado
export async function options(userId) {
  const cert = await ICP.certOf(userId);
  const cc = await Cloud.config(); const cloud = await Cloud.userChoice(userId);
  const cloudOk = !!(cloud && Cloud.ready(cc, cloud));
  return { cert: cert && !cert.expired ? cert : null, certExpired: !!cert?.expired, cloud: cloudOk ? cloud : null, cloudLabel: cloudOk ? Cloud.PROVIDERS[cloud].label : '', cloudApp: cloudOk ? Cloud.PROVIDERS[cloud].app : '',
    cloudSession: cloudOk ? !!(await Cloud.sessionToken(userId, cloud)) : false };
}

export async function signA1({ kind, refId, userId, pdf, pass, reason }) {
  const { pdf: signed, info } = await ICP.signWithA1(userId, pdf, { pass, reason });
  const v = await ICP.verifyPdf(signed);
  if (!v.ok || v.level !== 'icp') throw new Error(`a conferência falhou: ${v.problems.join('; ') || 'o certificado não é da ICP-Brasil'}`);
  await save(kind, refId, userId, signed, { name: info.name, cpf: info.cpf, issuer: info.issuer }, 'a1');
  return info;
}
export async function signCloud({ kind, refId, userId, provider, token, reason, location }) {
  const pdf = await base(kind, refId, userId);
  if (!pdf) throw new Error('o pedido de assinatura expirou. Tente de novo.');
  const { pdf: signed, info } = await Cloud.signPdf({ provider, token, pdf, reason, location });
  const v = await ICP.verifyPdf(signed);
  if (!v.ok || v.level !== 'icp') throw new Error(`a conferência falhou: ${v.problems.join('; ') || 'o certificado não é da ICP-Brasil'}`);
  await sameCpf(userId, info.cpf, info.name);
  await save(kind, refId, userId, signed, { name: info.name, cpf: info.cpf, issuer: info.issuer, provider }, 'nuvem');
  return info;
}
// PDF assinado fora: tem de ser o PDF base baixado daqui com a assinatura acrescentada
export async function acceptUpload({ kind, refId, userId, buf }) {
  const b = await base(kind, refId, userId);
  if (!b) throw new Error('o PDF enviado não é o do botão “Baixar o PDF” deste quadro. O PDF gerado pelo Imprimir/salvar em PDF do navegador não serve, porque o sistema não consegue conferir que é o mesmo documento. Clique em “Baixar o PDF”, assine esse arquivo e envie o arquivo assinado.');
  let same = buf.length > b.length && buf.subarray(0, b.length).equals(b); // assinador que acrescenta a assinatura ao fim do arquivo
  if (!same) { // assinador que regrava o arquivo: confere a identificação gravada no PDF base
    try {
      const want = (await PDFDocument.load(b, { updateMetadata: false })).getSubject();
      const got = (await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false })).getSubject();
      same = !!want && got === want;
    } catch { same = false; }
  }
  if (!same) throw new Error('o PDF enviado não é o do botão “Baixar o PDF” deste quadro. O PDF gerado pelo Imprimir/salvar em PDF do navegador não serve, porque o sistema não consegue conferir que é o mesmo documento. Clique em “Baixar o PDF”, assine esse arquivo e envie o arquivo assinado.');
  const v = await ICP.verifyPdf(buf);
  if (!v.signatures?.length) throw new Error('o arquivo não tem assinatura digital.');
  if (!v.ok) throw new Error(`${v.problems.join('; ') || (v.modifiedAfter ? 'o arquivo foi alterado depois da assinatura' : 'assinatura inválida')}.`);
  await sameCpf(userId, v.last.cpf, v.last.name);
  const via = v.level === 'govbr' ? 'govbr' : 'externo';
  await save(kind, refId, userId, buf, { name: v.last.name, cpf: v.last.cpf, issuer: v.last.issuer }, via);
  return { via, name: v.last.name, issuer: v.last.issuer };
}
