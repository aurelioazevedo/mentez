// Horário ocupado na Agenda Google do(a) profissional: o que fazer quando outra pessoa agenda por cima.
// Escolha de cada profissional (Conta → Google Agenda): avisar (padrão), bloquear ou pedir autorização.
// Quem agenda na própria agenda só recebe o aviso: o compromisso é dela e ela decide.
import { one, q } from './db.js';
import * as G from './google.js';
import * as PUSH from './push.js';
import * as WA from './whatsapp.js';
import { addMinutes } from './time.js';

export const MODES = {
  avisar: 'Só avisar (a sessão é marcada e aparece o aviso)',
  bloquear: 'Bloquear (ninguém marca por cima; eu mesmo(a) posso marcar)',
  autorizar: 'Pedir minha autorização (fica aguardando e eu recebo um aviso para autorizar ou recusar)',
};
export const modeOf = (u) => (MODES[u?.google_conflict] ? u.google_conflict : 'avisar');

// Horários ocupados no Google para uma lista de inícios (uma consulta só para o período inteiro).
// Devolve { owner, mode, busy: Set(starts ocupados) }; sem Google conectado, busy vazio.
export async function check(ownerId, starts, dur) {
  const list = [].concat(starts).filter(Boolean).sort();
  const owner = ownerId ? await one('SELECT id, name, title, phone, google_conflict, google_refresh_enc, google_error FROM users WHERE id = ?', [ownerId]) : null;
  const out = { owner, mode: modeOf(owner), busy: new Set() };
  if (!owner || !G.connected(owner) || !list.length) return out;
  const blocks = await G.busyBlocks(ownerId, list[0], addMinutes(list[list.length - 1], dur)).catch(() => []);
  for (const st of list) if (G.overlaps(blocks, st, dur)) out.busy.add(st);
  return out;
}
// O que fazer com um horário ocupado, dependendo de quem está agendando: 'ok' | 'avisar' | 'bloquear' | 'autorizar'
export function action(chk, start, actorId) {
  if (!chk.busy.has(start)) return 'ok';
  if (!chk.owner || Number(actorId) === Number(chk.owner.id)) return 'avisar';
  return chk.mode;
}
export const proFirst = (u) => String(u?.name || 'o(a) profissional').trim().split(/\s+/)[0];

// Pede a autorização ao(à) profissional: notificação no aparelho e, se tiver WhatsApp cadastrado, mensagem.
export async function askOwner(ids, actorId) {
  const list = [].concat(ids).filter(Boolean); if (!list.length) return;
  const a = await one(`SELECT a.id, a.starts_at, p.name, p.social_name, p.owner_id FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`, [list[0]]);
  if (!a?.owner_id) return;
  const actor = await one('SELECT name FROM users WHERE id = ?', [actorId]);
  const pn = String(a.social_name || a.name).trim().split(/\s+/); const who = `${pn[0]}${pn.length > 1 ? ` ${pn[pn.length - 1][0]}.` : ''}`;
  const when = `${a.starts_at.slice(8, 10)}/${a.starts_at.slice(5, 7)} às ${a.starts_at.slice(11, 16)}`;
  const more = list.length > 1 ? ` (+${list.length - 1})` : '';
  PUSH.notify(a.owner_id, { title: '⏳ Autorizar sessão?', body: `${actor?.name?.split(' ')[0] || 'A recepção'} marcou ${who} em ${when}${more}, horário ocupado na sua Agenda Google.`, url: `/agenda/${a.id}`, tag: `auth-${a.id}` });
  const owner = await one('SELECT phone FROM users WHERE id = ?', [a.owner_id]);
  if (owner?.phone) {
    const base = (await import('./notify.js')).publicBase();
    await WA.send({ phone: owner.phone, text: `⏳ *Autorizar sessão?*\n${actor?.name || 'A recepção'} marcou ${who} em ${when}${more}, num horário ocupado da sua Agenda Google.\nAutorize ou recuse: ${base}/agenda/${a.id}`, kind: 'profissional', appointment_id: a.id, user_id: actorId }).catch(() => null);
  }
}
// Resposta do(a) profissional. ok = autorizou; senão a sessão é cancelada. Avisa quem marcou.
export async function answer(a, ok, userId) {
  const Flow = await import('./flow.js');
  if (ok) {
    await q('UPDATE appointments SET auth_pending = 0 WHERE id = ?', [a.id]);
    await G.syncAppointment(a.id);
    if (a.auth_notify) await WA.sendBookingToPatient([a.id], userId).catch(() => null);
  } else {
    await q('UPDATE appointments SET auth_pending = 0 WHERE id = ?', [a.id]);
    await Flow.setStatus(a.id, 'cancelada', userId);
  }
  if (a.auth_requested_by && Number(a.auth_requested_by) !== Number(userId)) {
    const pn = String(a.social_name || a.name || '').trim().split(/\s+/)[0];
    PUSH.notify(a.auth_requested_by, { title: ok ? '✅ Sessão autorizada' : '❌ Sessão recusada', body: `${pn} em ${a.starts_at.slice(8, 10)}/${a.starts_at.slice(5, 7)} às ${a.starts_at.slice(11, 16)}${ok ? ' foi autorizada.' : ' foi recusada e cancelada. Escolha outro horário.'}`, url: `/agenda/${a.id}`, tag: `auth-${a.id}` });
  }
}
