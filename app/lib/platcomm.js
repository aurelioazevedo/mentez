// Canais de envio da própria Mentez (Painel): WhatsApp da plataforma (instância “mentez-plataforma” na Evolution da Mentez)
// e e-mail (SMTP da Mentez). Usados para cobrar as clínicas e, depois, para relacionamento e captação.
// Configuração no banco da plataforma; senha do SMTP selada com a chave mestra. A instância usa a chave geral da Evolution.
import nodemailer from 'nodemailer';
import * as T from './tenancy.js';
import crypto from 'node:crypto';
import * as Evolution from './evolution.js';
import * as PlatCRM from './platcrm.js';

export const INSTANCE = 'mentez-plataforma';
async function getS(k) { return (await T.pone('SELECT v FROM platform_settings WHERE k = ?', [k]))?.v || null; }
async function setS(k, v) { await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]); }
export const digits = (v) => String(v || '').replace(/\D/g, '');
// Número no formato do WhatsApp (DDI 55 para números brasileiros sem DDI)
export const waNumber = (v) => { const d = digits(v); if (d.length < 10) return ''; return d.length <= 11 ? `55${d}` : d; };

// ---------- WhatsApp da plataforma ----------
export const waEnabled = () => Evolution.enabled();
export async function waStatus() {
  if (!waEnabled()) return { state: 'indisponivel' };
  const i = (await Evolution.listAll()).get(INSTANCE);
  if (!i) return { state: 'sem-instancia' };
  return { state: i.status === 'open' ? 'open' : i.status, number: i.number, profileName: i.profileName };
}
export async function waCreate() {
  const i = (await Evolution.listAll()).get(INSTANCE);
  if (!i) await Evolution.api('POST', '/instance/create', { instanceName: INSTANCE, integration: 'WHATSAPP-BAILEYS', qrcode: true, rejectCall: true, groupsIgnore: true, alwaysOnline: false, readMessages: false, syncFullHistory: false });
  await ensureWebhook(true).catch((e) => console.error('whatsapp mentez (webhook):', e.message));
  return { created: !i };
}
// QR code (data URL) de uma instância qualquer da Evolution da Mentez (a da plataforma ou a de uma clínica)
export async function qrOf(instance) {
  const r = await Evolution.api('GET', `/instance/connect/${encodeURIComponent(instance)}`);
  const qr = r?.base64 || r?.qrcode?.base64 || null;
  return { qr: qr && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(qr) ? qr : null, state: r?.instance?.state || null };
}
export async function stateOf(instance) {
  try { return (await Evolution.api('GET', `/instance/connectionState/${encodeURIComponent(instance)}`)).instance?.state || 'desconhecido'; } catch (e) { return `erro: ${e.message}`; }
}
export async function waLogout() { await Evolution.api('DELETE', `/instance/logout/${INSTANCE}`); }
// Envio pelo WhatsApp da Mentez. Tudo o que sai fica registrado na conversa com a clínica (Painel → Conversas).
export async function waSend(phone, text, { kind = 'aviso', author = null, tenantId = null } = {}) {
  const number = waNumber(phone);
  if (!number) throw new Error('Celular inválido.');
  if ((await stateOf(INSTANCE)) !== 'open') throw new Error('O WhatsApp da Mentez não está conectado (Painel → WhatsApp e e-mail).');
  try {
    const r = await Evolution.api('POST', `/message/sendText/${INSTANCE}`, { number, text });
    await PlatCRM.logOut({ phone: number, text, kind, author, tenantId, waId: r?.key?.id || null }).catch((e) => console.error('conversas mentez:', e.message));
    return r;
  } catch (e) {
    await PlatCRM.logOut({ phone: number, text, kind, author, tenantId, status: 'erro', error: e.message }).catch(() => {});
    throw e;
  }
}
// Recebimento: a Evolution avisa o app (rede interna) a cada mensagem da instância da Mentez
const internalUrl = () => String(process.env.MENTEZ_INTERNAL_URL || 'http://app:3000').replace(/\/+$/, '');
export async function hookSecret() {
  let s = await getS('plat_wa_hook');
  if (!s) { s = crypto.randomBytes(24).toString('base64url'); await setS('plat_wa_hook', s); }
  return s;
}
let hookOk = 0;
export async function ensureWebhook(force = false) {
  if (!waEnabled() || (!force && Date.now() - hookOk < 6 * 3600e3)) return;
  const url = `${internalUrl()}/_mentez/plataforma/whatsapp/${await hookSecret()}`;
  await Evolution.api('POST', `/webhook/set/${INSTANCE}`, { webhook: { enabled: true, url, events: ['MESSAGES_UPSERT'], byEvents: false, base64: false } });
  hookOk = Date.now();
}

// ---------- e-mail (SMTP da Mentez) ----------
export const SECURE = { ssl: 'SSL (porta 465)', starttls: 'STARTTLS (porta 587)' };
// Provedores com servidor já conhecido (o Painel preenche servidor, porta e segurança)
export const PROVIDERS = {
  brevo: { label: 'Brevo (300 e-mails/dia grátis)', host: 'smtp-relay.brevo.com', port: 587, secure: 'starttls' },
  hostinger: { label: 'E-mail da Hostinger', host: 'smtp.hostinger.com', port: 465, secure: 'ssl' },
  outro: { label: 'Outro servidor SMTP' },
};
// Remetentes por tipo de e-mail (mesmo servidor SMTP): sistema = senha, chamados, cobrança e avisos; campanhas = boas-vindas e marketing
export const KINDS = { sistema: 'E-mails do sistema (senha, chamados, cobrança, avisos)', campanhas: 'Campanhas (boas-vindas, indicação, marketing)' };
const okEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || ''));
export async function mailConfig() {
  let c = {}; try { c = JSON.parse((await getS('plat_mail')) || '{}'); } catch { /* padrão */ }
  let pass = ''; try { pass = c.pass_sealed ? T.unseal(c.pass_sealed).pass : ''; } catch { pass = ''; }
  const sistema = { name: c.fromName || 'Mentez', email: c.fromEmail || '', replyTo: c.replyTo || '' };
  const cp = c.campanhas || {};
  const campanhas = { name: cp.name || sistema.name, email: cp.email || '', replyTo: cp.replyTo || '' };
  const clinicas = { name: '', email: c.clinicas?.email || '', replyTo: '' };
  return { provider: PROVIDERS[c.provider] ? c.provider : 'outro', host: c.host || '', port: c.port || 465, secure: SECURE[c.secure] ? c.secure : 'ssl', user: c.user || '', pass,
    fromName: sistema.name, fromEmail: sistema.email, senders: { sistema, campanhas, clinicas } };
}
export const mailReady = (c) => !!(c.host && c.port && c.fromEmail && (c.provider !== 'brevo' || (c.user && c.pass))); // a Brevo exige login e chave SMTP
// Remetente de um tipo de e-mail (campanhas sem endereço próprio usam o do sistema)
export function senderOf(c, kind = 'sistema') { const s = c.senders?.[kind]; return s?.email ? s : c.senders?.sistema || { name: c.fromName, email: c.fromEmail, replyTo: '' }; }
export async function saveMail(b, cur) {
  const pass = b.pass_clear ? '' : String(b.pass || '').trim() || cur.pass;
  const provider = PROVIDERS[b.provider] ? b.provider : 'outro'; const pv = PROVIDERS[provider];
  const port = pv.port || Math.min(65535, Math.max(1, Number(b.port) || 465));
  const fromEmail = String(b.fromEmail || '').trim().slice(0, 190);
  const cEmail = String(b.c_email || '').trim().slice(0, 190);
  const clEmail = String(b.cl_email || '').trim().slice(0, 190);
  if (clEmail && !okEmail(clEmail)) return { error: 'E-mail do remetente das clínicas inválido.' };
  const replyTo = String(b.replyTo || '').trim().slice(0, 190); const cReply = String(b.c_replyTo || '').trim().slice(0, 190);
  for (const [v, l] of [[fromEmail, 'do remetente do sistema'], [cEmail, 'do remetente das campanhas'], [replyTo, 'de resposta do sistema'], [cReply, 'de resposta das campanhas']]) if (v && !okEmail(v)) return { error: `E-mail ${l} inválido.` };
  await setS('plat_mail', JSON.stringify({ provider, host: pv.host || String(b.host || '').trim().slice(0, 190), port, secure: pv.secure || (SECURE[b.secure] ? b.secure : 'ssl'), user: String(b.user || '').trim().slice(0, 190),
    pass_sealed: pass ? T.seal({ pass }) : null, fromName: String(b.fromName || 'Mentez').trim().slice(0, 80), fromEmail, replyTo,
    campanhas: { name: String(b.c_name || '').trim().slice(0, 80), email: cEmail, replyTo: cReply }, clinicas: { email: clEmail } }));
  return { ok: true };
}
const escHtml = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
export function mailHtml(body, button, { unsubUrl = '' } = {}) {
  const paras = escHtml(body).replace(/(https?:\/\/[^\s<]+?)(?=(?:&quot;|[.,;:!?)\]])*(?:\s|<|$))/g, '<a href="$1" style="color:#04857E">$1</a>').split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const btn = button ? `<p style="margin:22px 0 8px"><a href="${escHtml(button.url)}" style="display:inline-block;background:#07C6BC;color:#071936;text-decoration:none;padding:13px 24px;border-radius:12px;font-weight:700">${escHtml(button.label)}</a></p>` : '';
  // texto de prévia (o que o Gmail mostra ao lado do assunto): o começo da mensagem, não o texto alternativo da logo
  const pre = escHtml(String(body).replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 140));
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#F5F7FC;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#0D2246">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${pre}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #D9E0EC">
<div style="background:#071936;padding:18px 24px"><a href="https://${T.baseDomain()}" style="text-decoration:none"><img src="https://app.${T.baseDomain()}/static/img/mentez/email-logo.png" width="150" height="31" alt="" style="display:block;border:0;height:31px;width:150px;color:#F5F7FC;font-weight:800;font-size:20px"></a></div>
<div style="padding:24px;font-size:15.5px;line-height:1.6">${paras}${btn}</div>
<div style="padding:14px 24px;border-top:1px solid #E9EEF7;font-size:12px;color:#4F5E74">Mentez · Inteligência para cuidar de quem cuida · mentez.com.br${unsubUrl ? `<br><a href="${escHtml(unsubUrl)}" style="color:#4F5E74">Não quero mais receber estas dicas</a>` : ''}</div></div></body></html>`;
}
export async function mailSend(to, subject, body, button = null, { unsubUrl = '', kind = 'sistema' } = {}) {
  const c = await mailConfig();
  if (!mailReady(c)) throw new Error('O e-mail da Mentez não está configurado (Painel → Integrações → WhatsApp e e-mail).');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(to || ''))) throw new Error('E-mail do destinatário inválido.');
  const tr = nodemailer.createTransport({ host: c.host, port: Number(c.port), secure: c.secure === 'ssl', requireTLS: c.secure === 'starttls', auth: c.user ? { user: c.user, pass: c.pass } : undefined, connectionTimeout: 15e3, greetingTimeout: 15e3, socketTimeout: 30e3 });
  const from = senderOf(c, kind);
  return tr.sendMail({ from: { name: from.name, address: from.email }, ...(from.replyTo ? { replyTo: from.replyTo } : {}), to, subject, text: `${body}${button ? `\n\n${button.label}: ${button.url}` : ''}${unsubUrl ? `\n\n—\nNão quero mais receber estas dicas: ${unsubUrl}` : ''}`, html: mailHtml(body, button, { unsubUrl }),
    ...(unsubUrl ? { list: { unsubscribe: { url: unsubUrl, comment: 'Não receber mais' } }, headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}) });
}

// ---------- e-mails das clínicas aos pacientes pelo servidor da Mentez ----------
// A clínica não configura SMTP: confirma o próprio e-mail com um código e os e-mails saem pela Mentez,
// com o nome da clínica no remetente e “responder para” o e-mail confirmado. Limite diário por clínica (reputação do domínio).
export const RELAY_DAILY = Number(process.env.MENTEZ_RELAY_DAILY || 400);
let relayTable = null;
const ensureRelay = () => (relayTable ||= T.pq('CREATE TABLE IF NOT EXISTS mail_relay_daily (tenant_id INT NOT NULL, day DATE NOT NULL, n INT NOT NULL DEFAULT 0, PRIMARY KEY (tenant_id, day))').catch((e) => { relayTable = null; throw e; }));
export async function relayAvailable() { return T.multi() && mailReady(await mailConfig()); }
export async function relaySend({ tenantId, fromName, replyTo, to, subject, text, html, attachments }) {
  const c = await mailConfig();
  if (!mailReady(c)) throw new Error('o envio de e-mails pela Mentez está indisponível no momento.');
  if (!okEmail(to)) throw new Error('e-mail do destinatário inválido.');
  await ensureRelay();
  const day = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // dia em Brasília
  const used = Number((await T.pone('SELECT n FROM mail_relay_daily WHERE tenant_id = ? AND day = ?', [tenantId || 0, day]))?.n || 0);
  if (used >= RELAY_DAILY) throw new Error(`limite de ${RELAY_DAILY} e-mails por dia pela Mentez atingido; os próximos saem amanhã.`);
  const tr = nodemailer.createTransport({ host: c.host, port: Number(c.port), secure: c.secure === 'ssl', requireTLS: c.secure === 'starttls', auth: c.user ? { user: c.user, pass: c.pass } : undefined, connectionTimeout: 15e3, greetingTimeout: 15e3, socketTimeout: 30e3 });
  const from = senderOf(c, 'clinicas');
  const name = String(fromName || 'Clínica').replace(/["<>\r\n]/g, '').slice(0, 70);
  const info = await tr.sendMail({ from: { name, address: from.email }, ...(replyTo ? { replyTo } : {}), to, subject, text, html, attachments, headers: { 'X-Mentez-Clinic': String(tenantId || '') } });
  await T.pq('INSERT INTO mail_relay_daily (tenant_id, day, n) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1', [tenantId || 0, day]);
  return info;
}
