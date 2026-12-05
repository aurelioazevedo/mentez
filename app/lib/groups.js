// Atendimento em grupo.
// Um grupo tem cadastro fixo (profissional, co-terapeuta, dia/horário, vagas, valor por participante).
// Cada encontro (group_sessions) gera uma sessão individual (appointments) para cada participante ativo:
// assim lembrete, confirmação, presença, cobrança, recibo e nota continuam individuais e ninguém vê os dados
// dos demais. O registro do encontro (tema, dinâmica, clima) fica no grupo e só a equipe do grupo lê;
// a evolução de cada participante vai para o prontuário dele, sem citar os outros.
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { ownOnly } from './perm.js';
import { todayLocal, addDays, addMinutes, nowLocal } from './time.js';
import * as Live from './live.js';

export const KINDS = ['Psicoterapia de grupo', 'Grupo de apoio', 'Psicoeducação', 'Habilidades sociais', 'Grupo de crianças', 'Grupo de adolescentes', 'Orientação de pais', 'Grupo terapêutico breve', 'Outro'];
export const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const ATT = { realizada: 'Veio', falta: 'Faltou', cancelada: 'Justificou', agendada: 'A marcar' };

const safe = (x) => { try { return x ? decrypt(x) : ''; } catch { return ''; } };
const dowOf = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();

const G_SQL = `SELECT g.*, u.name pro_name, u.title pro_title, c.name co_name, c.title co_title,
    (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.status = 'ativo') n_active,
    (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.status = 'espera') n_wait
  FROM therapy_groups g LEFT JOIN users u ON u.id = g.owner_id LEFT JOIN users c ON c.id = g.cotherapist_id`;

// Equipe do grupo: quem conduz (profissional e co-terapeuta). Só ela lê o registro do encontro e escreve evoluções.
export const isStaff = (user, g) => !!user && !!g && (g.owner_id === user.id || g.cotherapist_id === user.id);
// Quem vê o grupo: perfis com acesso a todos, ou a própria equipe.
export const canSee = (user, g) => !!g && (!ownOnly(user) || isStaff(user, g));

export async function list(user, { all = false } = {}) {
  const own = ownOnly(user);
  return q(`${G_SQL} WHERE ${all ? '1' : 'g.active = 1'} ${own ? 'AND (g.owner_id = ? OR g.cotherapist_id = ?)' : ''} ORDER BY g.active DESC, g.weekday IS NULL, g.weekday, g.time, g.name`, own ? [user.id, user.id] : []);
}
export const get = (id) => one(`${G_SQL} WHERE g.id = ?`, [id]);

export function readForm(b, { int, str }) {
  const wd = b.weekday === '' || b.weekday === undefined ? null : int(b.weekday);
  return {
    name: str(b.name, 120),
    kind: str(b.kind, 60) || '',
    owner_id: int(b.owner_id) || null,
    cotherapist_id: int(b.cotherapist_id) || null,
    modality: b.modality === 'online' ? 'online' : 'presencial',
    place: str(b.place, 120) || null,
    tele_provider: b.modality === 'online' ? (b.tele_provider === 'meet' ? 'meet' : 'manual') : null,
    meeting_link: str(b.meeting_link, 500) || null,
    capacity: Math.min(60, Math.max(2, int(b.capacity) || 8)),
    weekday: wd !== null && wd >= 0 && wd <= 6 ? wd : null,
    time: /^\d{2}:\d{2}$/.test(String(b.time || '')) ? b.time : null,
    duration_min: Math.min(240, Math.max(20, int(b.duration_min) || 90)),
    fee: b.fee === '' || b.fee === undefined ? null : Math.max(0, Number(String(b.fee).replace(/\./g, '').replace(',', '.')) || 0),
    notes: str(b.notes, 500) || null,
  };
}
const COLS = ['name', 'kind', 'owner_id', 'cotherapist_id', 'modality', 'place', 'tele_provider', 'meeting_link', 'capacity', 'weekday', 'time', 'duration_min', 'fee', 'notes'];
export async function create(d, userId) {
  const r = await q(`INSERT INTO therapy_groups (${COLS.join(', ')}, created_by) VALUES (${COLS.map(() => '?').join(',')}, ?)`, [...COLS.map((k) => d[k]), userId]);
  return r.insertId;
}
export async function update(id, d) {
  await q(`UPDATE therapy_groups SET ${COLS.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...COLS.map((k) => d[k]), id]);
  await propagate(id, d);
}
// Link e modalidade valem para os encontros que ainda vão acontecer
async function propagate(id, d) {
  await q(`UPDATE appointments a JOIN group_sessions s ON s.id = a.group_session_id
    SET a.modality = ?, a.meeting_link = ?, a.tele_provider = ? WHERE s.group_id = ? AND s.starts_at > NOW() AND a.status IN ('agendada','confirmada')`,
  [d.modality, d.modality === 'online' ? d.meeting_link : null, d.modality === 'online' && d.meeting_link ? (d.tele_provider === 'meet' ? 'meet' : 'manual') : null, id]);
}
// Google Meet: cria (ou mantém) o link único do grupo pela Google Agenda do(a) responsável.
// Sem Meet (presencial ou link próprio): tira o evento do grupo da Google Agenda.
export async function syncMeet(id, { renew = false } = {}) {
  const Google = await import('./google.js');
  const g = await get(id);
  if (!g) return {};
  if (g.modality !== 'online' || g.tele_provider !== 'meet' || !g.active) { await Google.groupMeetRemove(g); return {}; }
  // primeiro encontro de referência: o próximo marcado, ou o próximo dia fixo do grupo
  let start = (await one("SELECT starts_at FROM group_sessions WHERE group_id = ? AND status = 'agendada' AND starts_at >= NOW() ORDER BY starts_at LIMIT 1", [id]))?.starts_at;
  if (!start && g.weekday !== null && g.time) { let d = todayLocal(); while (dowOf(d) !== Number(g.weekday)) d = addDays(d, 1); start = `${d} ${g.time}:00`; if (start <= nowLocal()) start = `${addDays(d, 7)} ${g.time}:00`; }
  if (!start) return { error: 'Para criar o link do Meet, defina o dia e o horário fixos do grupo ou marque um encontro.' };
  const out = await Google.groupMeet(g, start, { renew });
  if (out.link) await propagate(id, { ...g, meeting_link: out.link });
  return out;
}

export async function setActive(id, on) {
  await q('UPDATE therapy_groups SET active = ? WHERE id = ?', [on ? 1 : 0, id]);
  syncMeet(id).catch((e) => console.error('meet grupo', id, e.message));
  if (!on) { // encerrado: os encontros futuros são cancelados
    const fut = await q("SELECT id FROM group_sessions WHERE group_id = ? AND starts_at > NOW() AND status = 'agendada'", [id]);
    for (const s of fut) await cancelSession(s.id);
  }
}

// ---------- participantes ----------
export const members = (gid) => q(`SELECT m.*, p.name, p.social_name, p.phone, p.owner_id p_owner, p.status p_status, l.status term_status, l.decided_at term_at
    FROM group_members m JOIN patients p ON p.id = m.patient_id LEFT JOIN consent_links l ON l.id = m.term_link_id
    WHERE m.group_id = ? ORDER BY FIELD(m.status, 'ativo', 'espera', 'saiu'), m.status = 'espera' AND m.created_at, p.name`, [gid]);
export const memberOf = (gid, pid) => one('SELECT * FROM group_members WHERE group_id = ? AND patient_id = ?', [gid, pid]);
export const activeCount = async (gid) => Number((await one("SELECT COUNT(*) n FROM group_members WHERE group_id = ? AND status = 'ativo'", [gid])).n);

// Entra no grupo (ou na fila de espera, se estiver cheio) e ganha as sessões dos próximos encontros já marcados.
export async function addMember(g, pid, { wait = false, date = null } = {}) {
  const cur = await memberOf(g.id, pid);
  if (cur && cur.status === 'ativo') return { status: 'ativo', already: true };
  const full = (await activeCount(g.id)) >= g.capacity;
  const status = wait || full ? 'espera' : 'ativo';
  const joined = status === 'ativo' ? (date || todayLocal()) : null;
  if (cur) await q('UPDATE group_members SET status = ?, joined_at = ?, left_at = NULL WHERE id = ?', [status, joined, cur.id]);
  else await q('INSERT INTO group_members (group_id, patient_id, status, joined_at) VALUES (?,?,?,?)', [g.id, pid, status, joined]);
  let created = 0;
  if (status === 'ativo') {
    const fut = await q("SELECT * FROM group_sessions WHERE group_id = ? AND status = 'agendada' AND starts_at >= ? ORDER BY starts_at", [g.id, `${joined} 00:00:00`]);
    for (const s of fut) created += await ensureAppt(g, s, pid);
  }
  Live.emit('agenda');
  return { status, full, created };
}
// Sai do grupo: as sessões futuras dele no grupo são canceladas (sem cobrança).
export async function removeMember(g, pid, { date = null } = {}) {
  const left = date || todayLocal();
  await q("UPDATE group_members SET status = 'saiu', left_at = ? WHERE group_id = ? AND patient_id = ?", [left, g.id, pid]);
  await q(`UPDATE appointments a JOIN group_sessions s ON s.id = a.group_session_id SET a.status = 'cancelada'
    WHERE s.group_id = ? AND a.patient_id = ? AND a.starts_at >= ? AND a.status IN ('agendada','confirmada')`, [g.id, pid, `${left} 00:00:00`]);
  Live.emit('agenda');
}
export async function dropWait(g, pid) { await q("DELETE FROM group_members WHERE group_id = ? AND patient_id = ? AND status = 'espera'", [g.id, pid]); }

// ---------- encontros ----------
async function ensureAppt(g, s, pid) {
  if (await one('SELECT id FROM appointments WHERE group_session_id = ? AND patient_id = ?', [s.id, pid])) return 0;
  const online = g.modality === 'online';
  await q(`INSERT INTO appointments (patient_id, starts_at, duration_min, modality, meeting_link, tele_provider, created_by, plan_id, group_session_id)
    VALUES (?,?,?,?,?,?,?,NULL,?)`, [pid, s.starts_at, s.duration_min, g.modality, online ? g.meeting_link : null, online && g.meeting_link ? (g.tele_provider === 'meet' ? 'meet' : 'manual') : null, s.created_by, s.id]);
  return 1;
}
// Marca um encontro e cria a sessão de cada participante ativo.
export async function createSession(g, startsAt, userId) {
  const ex = await one('SELECT * FROM group_sessions WHERE group_id = ? AND starts_at = ?', [g.id, startsAt]);
  if (ex && ex.status !== 'cancelada') return { id: ex.id, existed: true };
  let id;
  if (ex) { await q("UPDATE group_sessions SET status = 'agendada', duration_min = ? WHERE id = ?", [g.duration_min, ex.id]); id = ex.id; } else {
    const r = await q('INSERT INTO group_sessions (group_id, starts_at, duration_min, created_by) VALUES (?,?,?,?)', [g.id, startsAt, g.duration_min, userId]);
    id = r.insertId;
  }
  const s = await one('SELECT * FROM group_sessions WHERE id = ?', [id]);
  const day = startsAt.slice(0, 10);
  const ms = await q("SELECT patient_id FROM group_members WHERE group_id = ? AND status = 'ativo' AND (joined_at IS NULL OR joined_at <= ?)", [g.id, day]);
  for (const m of ms) {
    const a = await one('SELECT id, status FROM appointments WHERE group_session_id = ? AND patient_id = ?', [id, m.patient_id]);
    if (a && a.status === 'cancelada') await q("UPDATE appointments SET status = 'agendada' WHERE id = ?", [a.id]);
    else await ensureAppt(g, s, m.patient_id);
  }
  Live.emit('agenda');
  return { id, existed: false };
}
// Próximos N encontros no dia e horário fixos do grupo, a partir de uma data.
export async function generate(g, from, weeks, userId) {
  if (g.weekday === null || g.weekday === undefined || !g.time) return { created: 0, error: 'Defina o dia da semana e o horário fixos do grupo.' };
  let d = from;
  while (dowOf(d) !== Number(g.weekday)) d = addDays(d, 1);
  let created = 0; const now = nowLocal();
  for (let i = 0; i < weeks; i++) {
    const at = `${addDays(d, i * 7)} ${g.time}:00`;
    if (at <= now) continue;
    const r = await createSession(g, at, userId);
    if (!r.existed) created += 1;
  }
  return { created };
}
export async function cancelSession(id) {
  await q("UPDATE group_sessions SET status = 'cancelada' WHERE id = ?", [id]);
  await q("UPDATE appointments SET status = 'cancelada' WHERE group_session_id = ? AND status IN ('agendada','confirmada')", [id]);
  Live.emit('agenda');
}
export const sessions = (gid, { past = false, limit = 30 } = {}) => q(`SELECT s.*,
    (SELECT COUNT(*) FROM appointments a WHERE a.group_session_id = s.id AND a.status <> 'cancelada') n_in,
    (SELECT COUNT(*) FROM appointments a WHERE a.group_session_id = s.id AND a.status = 'realizada') n_came
  FROM group_sessions s WHERE s.group_id = ? AND s.starts_at ${past ? '<' : '>='} NOW() ORDER BY s.starts_at ${past ? 'DESC' : 'ASC'} LIMIT ${Number(limit)}`, [gid]);
export const session = (id) => one('SELECT * FROM group_sessions WHERE id = ?', [id]);
export const sessionAppts = (sid) => q(`SELECT a.*, p.name, p.social_name, p.phone, p.owner_id p_owner, p.whatsapp_optin,
    (SELECT x.id FROM payments x WHERE x.appointment_id = a.id ORDER BY x.id DESC LIMIT 1) pay_id,
    (SELECT x.paid_at IS NOT NULL FROM payments x WHERE x.appointment_id = a.id ORDER BY x.id DESC LIMIT 1) pay_paid
  FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.group_session_id = ? ORDER BY p.name`, [sid]);
// O encontro passa a “realizado” quando alguém veio; volta a “agendado” se ninguém veio.
export async function refreshSession(sid) {
  const n = await one("SELECT SUM(status = 'realizada') came, SUM(status IN ('agendada','confirmada','aguardando','em_atendimento')) open FROM appointments WHERE group_session_id = ?", [sid]);
  const s = await session(sid);
  if (!s || s.status === 'cancelada') return;
  await q('UPDATE group_sessions SET status = ? WHERE id = ?', [Number(n.came) > 0 ? 'realizada' : 'agendada', sid]);
}

// Registro do encontro (só a equipe do grupo): tema, dinâmica, clima do grupo e combinados.
export const note = (s) => { try { return JSON.parse(safe(s?.record_enc) || '{}'); } catch { return {}; } };
export async function saveNote(sid, d, userId) {
  const clean = Object.fromEntries(['theme', 'dynamic', 'mood', 'next'].map((k) => [k, String(d[k] || '').trim().slice(0, 8000)]));
  const empty = !Object.values(clean).some(Boolean);
  await q('UPDATE group_sessions SET record_enc = ?, record_by = ? WHERE id = ?', [empty ? null : encrypt(JSON.stringify(clean)), userId, sid]);
}

// Horário ocupado por um grupo (o profissional ou o co-terapeuta conduzindo um encontro).
export async function busyAt(userId, start, dur) {
  if (!userId) return null;
  const end = addMinutes(start, dur);
  return one(`SELECT s.id, g.name FROM group_sessions s JOIN therapy_groups g ON g.id = s.group_id
    WHERE s.status <> 'cancelada' AND (g.owner_id = ? OR g.cotherapist_id = ?) AND s.starts_at < ? AND DATE_ADD(s.starts_at, INTERVAL s.duration_min MINUTE) > ?`, [userId, userId, end, start]);
}

// Encontros de um intervalo, para a agenda (um bloco por encontro).
export async function inRange(user, start, end, profSel = null) {
  const own = ownOnly(user);
  const extra = own ? ' AND (g.owner_id = ? OR g.cotherapist_id = ?)' : profSel ? ' AND (g.owner_id = ? OR g.cotherapist_id = ?)' : '';
  const params = own ? [user.id, user.id] : profSel ? [profSel, profSel] : [];
  return q(`SELECT s.*, g.name, g.capacity, g.owner_id, g.cotherapist_id, g.modality, u.name prof,
      (SELECT COUNT(*) FROM appointments a WHERE a.group_session_id = s.id AND a.status <> 'cancelada') n_in
    FROM group_sessions s JOIN therapy_groups g ON g.id = s.group_id LEFT JOIN users u ON u.id = g.owner_id
    WHERE s.starts_at >= ? AND s.starts_at < ? ${extra} ORDER BY s.starts_at`, [start, end, ...params]);
}
