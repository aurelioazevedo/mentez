// Anotações da sessão: o que a profissional escreve durante a teleconsulta (texto livre + links de materiais).
// Ficam cifradas, por sessão e por profissional (só quem escreveu vê, como o prontuário), entram no rascunho da IA
// e aparecem na tela da sessão para inserir no registro.
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';

export const MAX_TEXT = 20000;
export const MAX_LINKS = 30;
const EMPTY = { text: '', links: [] };

// Só http/https, sem espaços; o título é opcional (usa o endereço sem o protocolo)
export function cleanLink(l) {
  let url = String(l?.url || '').trim();
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  let u; try { u = new URL(url); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return null;
  const title = String(l?.title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return { url: u.toString().slice(0, 600), title: title || u.host + (u.pathname === '/' ? '' : u.pathname).slice(0, 60) };
}
export function clean(d) {
  const text = String(d?.text || '').replace(/\r/g, '').slice(0, MAX_TEXT);
  const links = []; const seen = new Set();
  for (const l of [].concat(d?.links || [])) { const c = cleanLink(l); if (c && !seen.has(c.url) && links.length < MAX_LINKS) { seen.add(c.url); links.push(c); } }
  return { text, links };
}
export async function get(apptId, userId) {
  const r = await one('SELECT data_enc, updated_at FROM session_notes WHERE appointment_id = ? AND user_id = ?', [apptId, userId]);
  if (!r?.data_enc) return { ...EMPTY, updatedAt: null };
  try { return { ...clean(JSON.parse(decrypt(r.data_enc))), updatedAt: r.updated_at }; } catch { return { ...EMPTY, updatedAt: null }; }
}
export async function save(a, userId, d) {
  const v = clean(d);
  if (!v.text.trim() && !v.links.length) { await q('UPDATE session_notes SET data_enc = NULL WHERE appointment_id = ? AND user_id = ?', [a.id, userId]); return v; }
  await q('INSERT INTO session_notes (appointment_id, user_id, patient_id, data_enc) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE data_enc = VALUES(data_enc)', [a.id, userId, a.patient_id, encrypt(JSON.stringify(v))]);
  return v;
}
export const isEmpty = (n) => !n || (!String(n.text || '').trim() && !(n.links || []).length);
// Texto simples (para inserir no registro ou mandar à IA)
export function asText(n) {
  const parts = [];
  if (String(n.text || '').trim()) parts.push(n.text.trim());
  if (n.links?.length) parts.push(`Materiais e links:\n${n.links.map((l) => `- ${l.title}: ${l.url}`).join('\n')}`);
  return parts.join('\n\n');
}
