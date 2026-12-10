// E-mails aos pacientes pela conta Google (Gmail) da própria clínica — sem digitar servidor SMTP nem senha.
// A pessoa clica em “Conectar com Google”, escolhe a conta e autoriza só o envio (gmail.send: o sistema não lê a caixa).
// Usa a mesma credencial OAuth do Google Agenda (a da clínica, se cadastrada, ou a geral da Mentez).
import * as Tenancy from './tenancy.js';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import * as G from './google.js';

const AUTH = process.env.GOOGLE_AUTH_BASE || 'https://accounts.google.com';
const GMAIL = process.env.GOOGLE_GMAIL_BASE || 'https://gmail.googleapis.com';
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const SCOPES = ['openid', 'email', GMAIL_SCOPE];
export const stateUid = (userId) => `mail:${userId}`;

export const googleAvailable = async () => !!(await G.config().catch(() => null));

export async function authUrl(req, userId) {
  const c = await G.config();
  if (!c) throw new Error('Integração Google não configurada.');
  const p = new URLSearchParams({
    client_id: c.clientId, redirect_uri: G.redirectUri(req), response_type: 'code', scope: SCOPES.join(' '),
    access_type: 'offline', prompt: 'select_account consent', state: G.makeState(stateUid(userId), req),
  });
  return `${AUTH}/o/oauth2/v2/auth?${p}`;
}

async function readCfg() { try { return JSON.parse((await getSetting('notify_cfg')) || '{}'); } catch { return {}; } }
async function writeGmail(g, extra = {}) {
  const c = await readCfg();
  if (g) c.gmail = g; else delete c.gmail;
  Object.assign(c, extra);
  await setSetting('notify_cfg', JSON.stringify(c));
}

// Retorno do Google: guarda a autorização (criptografada) e passa a enviar pelo Gmail.
export async function connect(req, code) {
  const t = await G.exchangeCode(req, code);
  if (!t.scope.includes(GMAIL_SCOPE)) throw new Error('A permissão de enviar e-mails não foi concedida. Conecte de novo e marque a caixa “Enviar e-mails em seu nome” na tela do Google.');
  if (!t.refreshToken) throw new Error('O Google não enviou a autorização permanente. Remova o acesso do app em myaccount.google.com/permissions e conecte de novo.');
  if (!t.email) throw new Error('O Google não informou o e-mail da conta.');
  const old = (await readCfg()).gmail;
  if (old?.refresh_enc) await revokeToken(old.refresh_enc);
  tokens.delete('gmail');
  await writeGmail({ email: t.email, refresh_enc: encrypt(t.refreshToken), at: new Date().toISOString(), error: null }, { emailVia: 'google', emailOn: true });
  return t.email;
}

async function revokeToken(enc) {
  try { await fetch(`${process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com'}/revoke?token=${encodeURIComponent(decrypt(enc))}`, { method: 'POST', signal: AbortSignal.timeout(8000) }); } catch { /* segue */ }
}
export async function disconnect() {
  const c = await readCfg();
  if (c.gmail?.refresh_enc) await revokeToken(c.gmail.refresh_enc);
  tokens.delete('gmail');
  await writeGmail(null, c.emailVia === 'google' ? { emailVia: 'smtp' } : {});
}

const tokens = new Tenancy.TMap(); // 'gmail' → { token, exp } (separado por clínica)
async function accessToken(g) {
  const k = tokens.get('gmail');
  if (k && k.exp > Date.now() + 60e3) return k.token;
  try {
    const t = await G.tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(g.refresh_enc) });
    tokens.set('gmail', { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 });
    return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant') {
      const c = await readCfg();
      if (c.gmail) { c.gmail.error = 'O acesso à conta Google foi revogado ou expirou. Conecte de novo.'; await setSetting('notify_cfg', JSON.stringify(c)); }
      throw new Error('O acesso à conta Google expirou ou foi revogado. Conecte de novo em Configurações → Lembretes por e-mail e SMS.');
    }
    throw e;
  }
}

// Monta a mensagem completa (com anexos) e envia pela API do Gmail. O remetente é sempre a conta conectada.
export async function sendGmail(g, { fromName, replyTo, to, subject, text, html, attachments }) {
  const raw = await new MailComposer({ from: { name: fromName, address: g.email }, to, replyTo: replyTo || undefined, subject, text, html, attachments }).compile().build();
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${GMAIL}/gmail/v1/users/me/messages/send`, {
      method: 'POST', headers: { Authorization: `Bearer ${await accessToken(g)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: raw.toString('base64url') }), signal: AbortSignal.timeout(30000),
    });
    if (res.status === 401 && attempt === 0) { tokens.delete('gmail'); continue; }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error?.message || `Gmail respondeu ${res.status}`;
      if (res.status === 429 || /limit/i.test(msg)) throw new Error(`limite diário de envios da conta Google atingido (${msg})`);
      throw new Error(msg);
    }
    return { id: data.id || null };
  }
  throw new Error('O Gmail recusou a autorização. Conecte de novo.');
}
