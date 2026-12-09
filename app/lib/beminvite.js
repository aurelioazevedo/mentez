// Convite em massa de psicólogos para o Bem-Estar Mental (Painel → Portal e perfis → Convidar psicólogos).
// A equipe cola ou envia a lista (nome, e-mail, WhatsApp, CRP, cidade/UF); cada pessoa recebe um convite com link
// para um perfil já preenchido. Nada vai ao ar sem a pessoa abrir, revisar e publicar (e o CRP é conferido pela equipe).
// Envio em fila, aos poucos (sem disparo em massa de uma vez); um único lembrete depois de 5 dias; “não quero receber” respeitado.
import crypto from 'node:crypto';
import * as T from './tenancy.js';
import * as Dir from './directory.js';

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const SITE = () => `https://${[...Dir.hosts()][0] || 'bemestarmental.com.br'}`;
export const ST = { fila: 'Na fila', enviado: 'Enviado', aberto: 'Abriu o convite', publicado: 'Criou o perfil', recusado: 'Não quer receber', erro: 'Erro no envio', existente: 'Já tem perfil' };
export const DEFAULT_MSG = 'Olá, {nome}! Convidamos você para ter um perfil grátis no Bem-Estar Mental, o portal onde pacientes encontram psicólogos por tema, cidade e atendimento on-line, sem comissão. Já deixamos seu perfil pré-preenchido: é só revisar e publicar.';

let ok = false;
export async function migrate() {
  if (ok) return;
  await T.pq(`CREATE TABLE IF NOT EXISTS dir_invites (id INT AUTO_INCREMENT PRIMARY KEY, batch VARCHAR(60) NULL, name VARCHAR(120) NOT NULL, email VARCHAR(160) NULL, phone VARCHAR(30) NULL,
    crp VARCHAR(20) NULL, crp_uf CHAR(2) NULL, city VARCHAR(80) NULL, uf CHAR(2) NULL, channel VARCHAR(8) NOT NULL DEFAULT 'email', message TEXT NULL,
    token_hash CHAR(64) NOT NULL, token_enc TEXT NULL, status VARCHAR(10) NOT NULL DEFAULT 'fila', error VARCHAR(200) NULL, profile_id INT NULL, created_by VARCHAR(160) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at DATETIME NULL, opened_at DATETIME NULL, reminded_at DATETIME NULL, done_at DATETIME NULL,
    UNIQUE KEY (token_hash), INDEX (status), INDEX (email), INDEX (phone)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq('CREATE TABLE IF NOT EXISTS dir_optout (k VARCHAR(160) PRIMARY KEY, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
  ok = true;
}
const digits = (v) => String(v || '').replace(/\D/g, '');
const keyEmail = (e) => `e:${String(e || '').toLowerCase().trim()}`;
const keyPhone = (p) => `p:${digits(p).slice(-11)}`;

// Lê a lista colada (uma pessoa por linha; separadores ; , ou tab). Ordem: nome; e-mail; WhatsApp; CRP; cidade; UF
export function parseList(text) {
  const out = [];
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim(); if (!line || /^nome\b/i.test(line)) continue;
    const c = line.split(/\t|;|,(?=\s*[^\s])/).map((x) => x.trim());
    const email = c.find((x) => /@/.test(x)) || '';
    const phone = c.find((x) => !/@/.test(x) && digits(x).length >= 10 && digits(x).length <= 13 && !/\//.test(x)) || '';
    const crp = c.find((x) => /^\d{2}\/\d{3,7}$/.test(x) || /^crp/i.test(x)) || '';
    const uf = c.find((x) => /^[A-Za-z]{2}$/.test(x)) || '';
    const name = c[0] && !/@/.test(c[0]) ? c[0] : '';
    const rest = c.filter((x) => x && ![name, email, phone, crp, uf].includes(x));
    out.push({ name: name.slice(0, 120), email: email.toLowerCase().slice(0, 160), phone: digits(phone).slice(0, 13), crp: crp.replace(/^crp\s*/i, '').slice(0, 20), city: (rest[0] || '').slice(0, 80), uf: uf.toUpperCase() });
  }
  return out;
}

// Cria os convites (pula repetidos, quem já tem perfil e quem pediu para não receber)
export async function create(list, { channel = 'email', message = '', batch = '', by = '' } = {}) {
  await migrate();
  const res = { added: 0, skipped: [] };
  for (const x of list) {
    if (!x.name || x.name.split(/\s+/).length < 2) { res.skipped.push(`${x.name || x.email || '?'}: nome incompleto`); continue; }
    const useEmail = channel !== 'whatsapp' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email);
    const usePhone = channel !== 'email' && digits(x.phone).length >= 10;
    if (!useEmail && !usePhone) { res.skipped.push(`${x.name}: sem ${channel === 'whatsapp' ? 'WhatsApp' : channel === 'email' ? 'e-mail' : 'e-mail nem WhatsApp'}`); continue; }
    const keys = [x.email && keyEmail(x.email), x.phone && keyPhone(x.phone)].filter(Boolean);
    if (keys.length && await T.pone(`SELECT 1 x FROM dir_optout WHERE k IN (${keys.map(() => '?').join(',')})`, keys)) { res.skipped.push(`${x.name}: pediu para não receber`); continue; }
    if (x.email && await Dir.byEmail(x.email).catch(() => null)) { res.skipped.push(`${x.name}: já tem perfil`); continue; }
    const dup = await T.pone("SELECT id FROM dir_invites WHERE ((email IS NOT NULL AND email = ?) OR (phone IS NOT NULL AND phone = ?)) AND status <> 'erro'", [x.email || '-', x.phone || '-']);
    if (dup) { res.skipped.push(`${x.name}: já convidado(a)`); continue; }
    const tok = crypto.randomBytes(18).toString('base64url');
    await T.pq('INSERT INTO dir_invites (batch, name, email, phone, crp, city, uf, channel, message, token_hash, token_enc, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [batch.slice(0, 60) || null, x.name, x.email || null, x.phone || null, x.crp || null, x.city || null, x.uf || null, useEmail && usePhone ? 'ambos' : useEmail ? 'email' : 'whatsapp', (message || '').slice(0, 1200) || null, sha(tok), T.seal({ tok }), by.slice(0, 160)]);
    res.added++;
  }
  return res;
}

const linkOf = (row) => { try { return `${SITE()}/convite/${T.unseal(row.token_enc).tok}`; } catch { return null; } };
const first = (n) => String(n || '').replace(/^(dra?|dr)\.?\s+/i, '').split(/\s+/)[0];
async function deliver(row, reminder = false) {
  const PlatComm = await import('./platcomm.js');
  const link = linkOf(row); if (!link) throw new Error('link inválido');
  const base = (row.message || DEFAULT_MSG).replace(/\{nome\}/g, first(row.name));
  const text = reminder ? `Olá, ${first(row.name)}! Passando para lembrar do seu perfil grátis no Bem-Estar Mental: ele já está pré-preenchido e leva 2 minutos para revisar e publicar.` : base;
  const out = `${text}\n\nSe não quiser receber mensagens do Bem-Estar Mental, é só responder SAIR ou usar o link do convite.`;
  let sent = 0;
  if ((row.channel === 'email' || row.channel === 'ambos') && row.email) { await PlatComm.mailSend(row.email, reminder ? 'Seu perfil no Bem-Estar Mental está esperando' : 'Convite: seu perfil grátis no Bem-Estar Mental', out, { label: 'Ver meu perfil pré-preenchido', url: link }, { kind: 'campanhas' }); sent++; }
  if ((row.channel === 'whatsapp' || row.channel === 'ambos') && row.phone) { await PlatComm.waSend(row.phone, `${text}\n\n${link}\n\nPara não receber mais, responda SAIR.`, { kind: 'bem' }); sent++; }
  if (!sent) throw new Error('sem canal');
}
// Fila: até 8 convites por rodada (a cada minuto), para não parecer disparo em massa; lembrete único após 5 dias
let busy = false;
export async function tick() {
  if (busy) return; busy = true;
  try {
    await migrate();
    const rows = await T.pq("SELECT * FROM dir_invites WHERE status = 'fila' ORDER BY id LIMIT 8");
    for (const r of rows) {
      try { await deliver(r); await T.pq("UPDATE dir_invites SET status = 'enviado', sent_at = NOW(), error = NULL WHERE id = ?", [r.id]); }
      catch (e) { await T.pq("UPDATE dir_invites SET status = 'erro', error = ? WHERE id = ?", [String(e.message).slice(0, 200), r.id]); }
      await new Promise((ok2) => setTimeout(ok2, 2500));
    }
    const rem = await T.pq("SELECT * FROM dir_invites WHERE status IN ('enviado','aberto') AND reminded_at IS NULL AND sent_at < DATE_SUB(NOW(), INTERVAL 5 DAY) ORDER BY id LIMIT 8");
    for (const r of rem) {
      await T.pq('UPDATE dir_invites SET reminded_at = NOW() WHERE id = ?', [r.id]);
      await deliver(r, true).catch((e) => console.error('convite lembrete:', e.message));
      await new Promise((ok2) => setTimeout(ok2, 2500));
    }
  } finally { busy = false; }
}

export async function byToken(tok) { await migrate(); return T.pone('SELECT * FROM dir_invites WHERE token_hash = ?', [sha(String(tok || ''))]); }
export async function opened(row) { if (['enviado', 'fila', 'erro'].includes(row.status)) await T.pq("UPDATE dir_invites SET status = 'aberto', opened_at = COALESCE(opened_at, NOW()) WHERE id = ?", [row.id]); }
export async function optOut(row) {
  await T.pq("UPDATE dir_invites SET status = 'recusado', done_at = NOW() WHERE id = ?", [row.id]);
  for (const k of [row.email && keyEmail(row.email), row.phone && keyPhone(row.phone)].filter(Boolean)) await T.pq('INSERT IGNORE INTO dir_optout (k) VALUES (?)', [k]);
}
export async function optOutPhone(phone) { await migrate(); await T.pq('INSERT IGNORE INTO dir_optout (k) VALUES (?)', [keyPhone(phone)]); await T.pq("UPDATE dir_invites SET status = 'recusado', done_at = NOW() WHERE phone = ? AND status IN ('fila','enviado','aberto')", [digits(phone).slice(-13)]); }
// Aceitou: cria o perfil grátis com os dados do convite (fica pendente até a conferência do CRP)
export async function accept(row, b) {
  const p = await Dir.createFree({ name: b.name || row.name, email: b.email || row.email, phone: b.phone || row.phone, crp: b.crp || row.crp, crp_uf: b.crp_uf || row.uf, city: b.city || row.city, uf: b.uf || row.uf });
  await T.pq("UPDATE dir_invites SET status = 'publicado', profile_id = ?, done_at = NOW() WHERE id = ?", [p.id, row.id]);
  return p;
}
export async function stats() {
  await migrate();
  const rows = await T.pq('SELECT status, COUNT(*) n FROM dir_invites GROUP BY status');
  const m = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
  const mentez = await T.pone("SELECT COUNT(*) n FROM dir_invites i JOIN dir_profiles p ON p.id = i.profile_id WHERE p.kind = 'mentez'").catch(() => ({ n: 0 }));
  return { ...m, total: rows.reduce((a, r) => a + Number(r.n), 0), mentez: Number(mentez?.n || 0) };
}
export const list = async (limit = 200) => { await migrate(); return T.pq('SELECT id, batch, name, email, phone, channel, status, error, sent_at, opened_at, reminded_at, done_at, profile_id, created_at FROM dir_invites ORDER BY id DESC LIMIT ?', [limit]); };
export async function retry() { await migrate(); return (await T.pq("UPDATE dir_invites SET status = 'fila', error = NULL WHERE status = 'erro'")).affectedRows; }
