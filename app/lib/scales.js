// Instrumentos de avaliação e acompanhamento (uso livre): PHQ-9, GAD-7, DASS-21, PCL-5…
// O paciente responde por link (WhatsApp), pelo portal ou na sessão; o sistema soma, classifica e
// mostra a evolução. Itens críticos (ex.: item 9 do PHQ-9) geram alerta imediato à psicóloga.
import * as Tenancy from './tenancy.js';
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { nowLocal, addDays } from './time.js';
import * as WA from './whatsapp.js';
import { notify as push } from './push.js';
import * as Live from './live.js';
import * as Engine from './instruments.js';

// Definições em conteudo/instrumentos/*.json (motor em lib/instruments.js)
const loaded = Engine.load();
if (loaded.errors.length) console.error('Instrumentos com erro:', loaded.errors.join(' | '));
export const INSTRUMENTS = Object.fromEntries(Object.values(loaded.list).sort((x, y) => (x.order ?? 50) - (y.order ?? 50) || x.short.localeCompare(y.short, 'pt-BR')).map((I) => [I.key, I]));
const FUNC = ['Nenhuma dificuldade', 'Alguma dificuldade', 'Muita dificuldade', 'Extrema dificuldade'];
export const FUNC_Q = 'Se você assinalou qualquer um dos problemas, quanta dificuldade eles causaram para realizar seu trabalho, cuidar das coisas em casa ou se relacionar com as pessoas?';
export const FUNC_OPTS = FUNC;
const scaleOf = (inst, key) => { const I = INSTRUMENTS[inst]; return I && (I.scales.find((x) => x.key === (key || I.primaryKey))); };
export const band = (inst, score, key) => Engine.bandIdx(scaleOf(inst, key)?.bands, score);
export const bandLabel = (inst, score, key) => scaleOf(inst, key)?.bands?.[band(inst, score, key)]?.[2] || '—';
export const VIA = { whatsapp: 'Link pelo WhatsApp', link: 'Link', portal: 'Portal do paciente', sessao: 'Na sessão' };

// ---------- link seguro ----------
function sigOf(id) { return crypto.createHmac('sha256', Tenancy.env('SESSION_SECRET') || 'dev').update(`escala:${id}`).digest('base64url').slice(0, 16); }
export const tokenOf = (id) => `${id}.${sigOf(id)}`;
export function idOfToken(tok) {
  const m = /^(\d{1,10})\.([\w-]{16})$/.exec(String(tok || ''));
  if (!m) return null;
  return crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(sigOf(m[1]))) ? Number(m[1]) : null;
}
export const urlOf = (id) => `${(Tenancy.env('PUBLIC_URL') || 'https://sistema.lorrainymendes.com.br').replace(/\/+$/, '')}/e/${tokenOf(id)}`;

// ---------- aplicações ----------
export async function create(patientId, instrument, { via = 'link', userId = null, days = 7 } = {}) {
  if (!INSTRUMENTS[instrument]) throw new Error('Instrumento desconhecido.');
  const p = await one('SELECT id, owner_id FROM patients WHERE id = ?', [patientId]);
  if (!p) throw new Error('Paciente não encontrado.');
  const exp = `${addDays(nowLocal().slice(0, 10), days)} 23:59:59`;
  const r = await q('INSERT INTO scale_apps (patient_id, owner_id, instrument, via, expires_at, created_by) VALUES (?,?,?,?,?,?)', [p.id, p.owner_id, instrument, via, exp, userId]);
  return r.insertId;
}
export async function sendWhatsApp(id, userId = null) {
  const a = await one('SELECT s.*, p.name, p.social_name, p.phone, p.whatsapp_optin, p.owner_id FROM scale_apps s JOIN patients p ON p.id = s.patient_id WHERE s.id = ?', [id]);
  if (!a) return { ok: false, error: 'Questionário não encontrado.' };
  if (!a.whatsapp_optin || !a.phone) return { ok: false, error: 'O paciente não autorizou o WhatsApp ou não tem telefone.' };
  const prof = a.owner_id ? await one('SELECT name, title FROM users WHERE id = ?', [a.owner_id]) : null;
  const who = prof ? `${prof.title || 'Dra.'} ${prof.name.split(' ')[0]}` : 'Sua psicóloga';
  // Texto neutro: não diz o assunto do questionário (pode ser lido por outras pessoas no celular)
  const text = `Olá, ${WA.firstName(a)}! ${who} pediu que você responda um questionário de acompanhamento (cerca de ${INSTRUMENTS[a.instrument]?.minutes || 2} minutos). É só tocar no link: ${urlOf(a.id)}\nSuas respostas são confidenciais.`;
  const r = await WA.send({ phone: a.phone, text, kind: 'exercicio', patient_id: a.patient_id, user_id: userId });
  if (r.ok) await q("UPDATE scale_apps SET sent_at = NOW(), via = 'whatsapp' WHERE id = ?", [a.id]);
  return r;
}
export function scoreOf(inst, answers) { return INSTRUMENTS[inst] ? Engine.score(INSTRUMENTS[inst], answers) : null; }
export async function answer(id, answers, func, via = null) {
  const a = await one('SELECT s.*, p.name, p.social_name FROM scale_apps s JOIN patients p ON p.id = s.patient_id WHERE s.id = ?', [id]);
  if (!a || a.status !== 'pendente') return null;
  const r = scoreOf(a.instrument, answers);
  if (!r) return { error: 'Responda todas as perguntas.' };
  const I = INSTRUMENTS[a.instrument];
  const f = I.func && Number.isInteger(Number(func)) && Number(func) >= 0 && Number(func) <= 3 ? Number(func) : null;
  await q(`UPDATE scale_apps SET status = 'respondido', answered_at = NOW(), answers_enc = ?, result_enc = ?, alert = ?${via ? ', via = ?' : ''} WHERE id = ? AND status = 'pendente'`,
    [encrypt(JSON.stringify({ a: answers.map(Number), f })), encrypt(JSON.stringify({ score: r.score, band: r.band, sub: r.sub, alerts: r.alerts })), r.alert ? 1 : 0, ...(via ? [via] : []), a.id]);
  const hit = r.alert ? I.alerts.find((x) => Number(answers[x.idx]) >= x.min) : null;
  const lbl = band(a.instrument, r.score) >= 0 ? ` (${bandLabel(a.instrument, r.score).toLowerCase()})` : '';
  if (hit) push(a.owner_id, { title: `⚠️ Atenção: ${hit.title}`, body: `${WA.firstName(a)}: ${hit.msg}`, url: `/pacientes/${a.patient_id}?aba=escalas`, tag: `scale-alert-${a.id}` });
  else push(a.owner_id, { title: `📊 ${I.short} respondido`, body: `${WA.firstName(a)}: ${r.score} pontos${lbl}`, url: `/pacientes/${a.patient_id}?aba=escalas`, tag: `scale-${a.id}` });
  Live.emit('pacientes');
  return { ...r, alertItem: I.alertItem };
}
const dec = (v) => { try { return v ? JSON.parse(decrypt(v)) : null; } catch { return null; } };
export async function history(patientId) {
  const rows = await q('SELECT * FROM scale_apps WHERE patient_id = ? ORDER BY COALESCE(answered_at, created_at) DESC, id DESC LIMIT 200', [patientId]);
  return rows.map((r) => ({ ...r, ans: dec(r.answers_enc), res: dec(r.result_enc) }));
}
export async function pendingForPortal(patientId) {
  return q("SELECT id, instrument, created_at, expires_at FROM scale_apps WHERE patient_id = ? AND status = 'pendente' AND expires_at > NOW() ORDER BY created_at", [patientId]);
}
export async function unseenAlerts(patientId) {
  return q('SELECT id, instrument, answered_at FROM scale_apps WHERE patient_id = ? AND alert = 1 AND alert_seen_at IS NULL ORDER BY answered_at DESC', [patientId]);
}

// ---------- reaplicação automática ----------
export async function plans(patientId) { return q('SELECT * FROM scale_plans WHERE patient_id = ? AND active = 1', [patientId]); }
export async function setPlan(patientId, instrument, everyDays, userId) {
  if (!INSTRUMENTS[instrument]) return;
  if (!everyDays) { await q('UPDATE scale_plans SET active = 0 WHERE patient_id = ? AND instrument = ?', [patientId, instrument]); return; }
  const next = `${addDays(nowLocal().slice(0, 10), everyDays)} 09:00:00`;
  await q(`INSERT INTO scale_plans (patient_id, instrument, every_days, next_at, active, created_by) VALUES (?,?,?,?,1,?)
    ON DUPLICATE KEY UPDATE every_days = VALUES(every_days), next_at = VALUES(next_at), active = 1, created_by = VALUES(created_by)`, [patientId, instrument, everyDays, next, userId]);
}
const RUNNING = Tenancy.scoped({ on: false }); // trava por clínica
export async function tick() {
  if (RUNNING.on) return { skipped: true };
  RUNNING.on = true;
  const out = { sent: 0, failed: 0 };
  try {
    const hour = Number(nowLocal().slice(11, 13));
    if (!process.env.WA_IGNORE_WINDOW && (hour < 9 || hour >= 20)) return out;
    const due = await q(`SELECT sp.* FROM scale_plans sp JOIN patients p ON p.id = sp.patient_id WHERE sp.active = 1 AND sp.next_at <= ? AND p.status = 'ativo' LIMIT 20`, [nowLocal()]);
    for (const sp of due) {
      const claim = await q('UPDATE scale_plans SET next_at = ? WHERE id = ? AND next_at = ?', [`${addDays(nowLocal().slice(0, 10), sp.every_days)} 09:00:00`, sp.id, sp.next_at]);
      if (!claim.affectedRows) continue;
      // não manda outro se ainda há um pendente do mesmo instrumento
      if (await one("SELECT id FROM scale_apps WHERE patient_id = ? AND instrument = ? AND status = 'pendente' AND expires_at > NOW()", [sp.patient_id, sp.instrument])) continue;
      const id = await create(sp.patient_id, sp.instrument, { via: 'whatsapp', userId: sp.created_by, days: 7 });
      const r = await sendWhatsApp(id, sp.created_by);
      if (r.ok) out.sent++; else { out.failed++; await q("UPDATE scale_apps SET via = 'portal' WHERE id = ?", [id]); }
    }
    return out;
  } catch (e) { console.error('escalas', e.message); return { ...out, error: e.message }; } finally { RUNNING.on = false; }
}
