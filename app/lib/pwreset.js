// Redefinição de senha por link de uso único (a senha nova nunca passa pela Mentez).
// Origens: "esqueci" (a pessoa pede no login, link por e-mail, vale 1 hora) e "painel" (a Mentez gera no Painel, vale 24 horas).
// Guardamos só o hash do código; ao gerar um link novo, os anteriores da mesma pessoa deixam de valer.
import crypto from 'node:crypto';
import { q, one } from './db.js';
import * as Tenancy from './tenancy.js';

let ready = false;
async function ensure() {
  if (ready) return;
  await q(`CREATE TABLE IF NOT EXISTS password_resets (
    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, token_hash CHAR(64) NOT NULL, origin VARCHAR(10) NOT NULL,
    reset_2fa TINYINT(1) NOT NULL DEFAULT 0, expires_at DATETIME NOT NULL, used_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_token (token_hash), KEY ix_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  ready = true;
}
const hashOf = (tok) => crypto.createHash('sha256').update(String(tok)).digest('hex');
export const HOURS = { esqueci: 1, painel: 24 };

// Cria o link; devolve { url, hours }
export async function create(userId, { origin = 'esqueci', reset2fa = false, base } = {}) {
  await ensure();
  const tok = crypto.randomBytes(32).toString('base64url');
  const hours = HOURS[origin] || 1;
  await q('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userId]);
  await q('INSERT INTO password_resets (user_id, token_hash, origin, reset_2fa, expires_at) VALUES (?,?,?,?, DATE_ADD(NOW(), INTERVAL ? HOUR))', [userId, hashOf(tok), origin, reset2fa ? 1 : 0, hours]);
  const root = String(base || Tenancy.env('PUBLIC_URL') || '').replace(/\/$/, '');
  return { url: `${root}/redefinir-senha/${tok}`, hours };
}

// Link válido? Devolve { reset, user } ou null
export async function check(tok) {
  await ensure();
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(String(tok || ''))) return null;
  const reset = await one('SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()', [hashOf(tok)]);
  if (!reset) return null;
  const user = await one('SELECT id, name, email, active FROM users WHERE id = ?', [reset.user_id]);
  return user && user.active ? { reset, user } : null;
}

// Troca a senha: encerra as sessões abertas; se pedido, desliga a verificação em duas etapas.
export async function apply(reset, passwordHash) {
  const r = await q('UPDATE password_resets SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [reset.id]);
  if (!r.affectedRows) return false;
  await q(`UPDATE users SET password_hash = ?, must_change_password = 0, session_version = session_version + 1${reset.reset_2fa ? ', totp_enabled = 0, totp_secret = NULL' : ''} WHERE id = ?`, [passwordHash, reset.user_id]);
  return true;
}
