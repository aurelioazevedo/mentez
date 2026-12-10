// Integração com o Google Agenda (uma conexão OAuth por profissional).
// O sistema é a fonte da verdade: as sessões são enviadas para a agenda Google
// do(a) profissional responsável pelo paciente. Nenhum dado clínico é enviado.
import * as Brand from './brand.js';
import * as Tenancy from './tenancy.js';
import crypto from 'node:crypto';
import { q, one, getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { addMinutes } from './time.js';

// Endereços do Google (podem ser trocados por um servidor simulado nos testes).
const AUTH = process.env.GOOGLE_AUTH_BASE || 'https://accounts.google.com';
const OAUTH = process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com';
const API = process.env.GOOGLE_API_BASE || 'https://www.googleapis.com';
const SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];
// Escopos mínimos (verificação do Google): o sistema só mexe numa agenda criada por ele (“<app> · Sessões”)
// e só consulta horários livres/ocupados da agenda principal — nunca lê títulos nem detalhes dos eventos pessoais.
const APP_CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const FREEBUSY_SCOPE = 'https://www.googleapis.com/auth/calendar.freebusy';
export const NARROW_SCOPES = ['openid', 'email', APP_CAL_SCOPE, FREEBUSY_SCOPE];
export const LEGACY_SCOPES = SCOPES;
// Declaração exigida pelo Google (Limited Use) — mostrada na tela da integração e na política de privacidade
export const LIMITED_USE = "Mentez's use and transfer of information received from Google APIs to any other app will adhere to the Google API Services User Data Policy, including the Limited Use requirements.";
const TZ = 'America/Sao_Paulo';
export const TITLE_OPTIONS = { iniciais: 'Iniciais (ex.: “Sessão · M. S.”)', primeiro_nome: 'Primeiro nome (ex.: “Sessão · Maria”)', nome_completo: 'Nome completo' };

// ---------- configuração (credenciais OAuth guardadas criptografadas no banco) ----------
const S = Tenancy.scoped({ cfgCache: null }); // caches com um valor por clínica
// Credencial usada pela clínica: a própria (se cadastrada) ou a credencial geral da Mentez (Painel → Google).
// Com a da Mentez, o Google sempre devolve para app.mentez.com.br/google/retorno, que repassa para o endereço da clínica.
export async function config() {
  if (S.cfgCache && S.cfgCache.at > Date.now() - 60e3) return S.cfgCache.v;
  const id = await getSetting('google_client_id');
  const secret = await getSetting('google_client_secret_enc');
  let v = id && secret ? { clientId: id, clientSecret: decrypt(secret), own: true } : null;
  if (!v && Tenancy.multi()) { const c = await centralConfig().catch(() => null); if (c) v = { ...c, central: true }; }
  S.cfgCache = { at: Date.now(), v };
  return v;
}
// ---------- credencial geral da Mentez (banco da plataforma) ----------
let central = null;
export async function centralConfig(fresh = false) {
  if (!fresh && central && central.at > Date.now() - 60e3) return central.v;
  let v = null;
  try { const raw = (await Tenancy.pone("SELECT v FROM platform_settings WHERE k = 'plat_google'"))?.v; if (raw) { const o = JSON.parse(raw); if (o.clientId && o.secret_sealed) v = { clientId: o.clientId, clientSecret: Tenancy.unseal(o.secret_sealed).s }; } } catch { v = null; }
  central = { at: Date.now(), v };
  return v;
}
export async function saveCentral(clientId, secret) {
  const cur = await centralConfig(true);
  const s = String(secret || '').trim() || cur?.clientSecret || '';
  const narrow = await narrowMode().catch(() => false);
  await Tenancy.pq("INSERT INTO platform_settings (k, v) VALUES ('plat_google', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [JSON.stringify({ clientId: String(clientId).trim(), secret_sealed: s ? Tenancy.seal({ s }) : null, ...(narrow && !narrowForced() ? { narrow: true } : {}) })]);
  central = null;
}
// Modo de escopos mínimos: GOOGLE_NARROW_SCOPES=1/0 no ambiente manda; senão vale a chave do Painel → Google.
let narrowC = null;
export async function narrowMode() {
  const env = process.env.GOOGLE_NARROW_SCOPES;
  if (env === '1' || env === '0') return env === '1';
  if (narrowC && narrowC.at > Date.now() - 60e3) return narrowC.v;
  let v = false;
  try { const raw = (await Tenancy.pone("SELECT v FROM platform_settings WHERE k = 'plat_google'"))?.v; v = !!(raw && JSON.parse(raw).narrow); } catch { v = false; }
  narrowC = { at: Date.now(), v };
  return v;
}
export const narrowForced = () => ['0', '1'].includes(process.env.GOOGLE_NARROW_SCOPES);
export async function setNarrow(on) {
  const raw = (await Tenancy.pone("SELECT v FROM platform_settings WHERE k = 'plat_google'"))?.v;
  const o = raw ? JSON.parse(raw) : {};
  o.narrow = !!on;
  await Tenancy.pq("INSERT INTO platform_settings (k, v) VALUES ('plat_google', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [JSON.stringify(o)]);
  narrowC = null;
}
// A conexão desta pessoa usa os escopos mínimos?
export const isNarrow = (u) => String(u?.google_scopes || '').includes(APP_CAL_SCOPE);
export async function clearCentral() { await Tenancy.pq("DELETE FROM platform_settings WHERE k = 'plat_google'"); central = null; }
export const centralRedirect = () => `https://app.${Tenancy.baseDomain()}/google/retorno`;
export async function saveConfig(clientId, clientSecret) {
  await setSetting('google_client_id', clientId);
  if (clientSecret) await setSetting('google_client_secret_enc', encrypt(clientSecret));
  S.cfgCache = null;
}
export async function clearConfig() {
  await setSetting('google_client_id', null);
  await setSetting('google_client_secret_enc', null);
  S.cfgCache = null;
}
// Endereço de retorno do Google: o mesmo endereço em que a pessoa está usando o sistema (o login vale por endereço;
// se voltasse para outro endereço da clínica, a sessão não estaria lá). O endereço já foi validado como desta clínica.
export function redirectUri(req) {
  if (S.cfgCache?.v?.central) return centralRedirect();
  const pub = String(Tenancy.env('PUBLIC_URL') || '').replace(/\/+$/, '');
  const host = String(req?.get?.('host') || '').toLowerCase();
  if (Tenancy.multi() && host && Tenancy.current() && !/^(localhost|127\.|\[)/.test(host) && pub && new URL(pub).host !== host) return `https://${host}/conta/google/retorno`;
  return `${pub || `${req.protocol}://${req.get('host')}`}/conta/google/retorno`;
}
// Todos os endereços desta clínica (endereço da Mentez e domínios próprios ativos): cada um precisa estar cadastrado no Google
export async function redirectUris() {
  const t = Tenancy.current(); if (!t || !Tenancy.multi()) return [];
  const rows = await Tenancy.pq("SELECT domain FROM tenant_domains WHERE tenant_id = ? AND verified_at IS NOT NULL AND purpose = 'app' ORDER BY is_primary DESC, domain", [t.id]).catch(() => []);
  return [...new Set([...rows.map((r) => `https://${r.domain}/conta/google/retorno`), `https://${t.slug}.${Tenancy.baseDomain()}/conta/google/retorno`])];
}

// ---------- OAuth ----------
function stateSecret() { return Tenancy.env('SESSION_SECRET'); }
// h: endereço da clínica de onde a pessoa saiu (o retorno central da Mentez devolve para lá)
export function makeState(uid, req = null) {
  const h = String(req?.get?.('host') || '').toLowerCase() || undefined;
  const body = Buffer.from(JSON.stringify({ uid, h, n: crypto.randomBytes(8).toString('hex'), exp: Date.now() + 10 * 60e3 })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', stateSecret()).update('g:' + body).digest('base64url')}`;
}
export function readState(state) {
  const [body, mac] = String(state || '').split('.');
  if (!body || !mac) return null;
  const good = crypto.createHmac('sha256', stateSecret()).update('g:' + body).digest('base64url');
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  const o = JSON.parse(Buffer.from(body, 'base64url').toString());
  return o.exp > Date.now() ? o : null;
}

export async function authUrl(req, uid) {
  const c = await config();
  const narrow = await narrowMode();
  const p = new URLSearchParams({
    client_id: c.clientId, redirect_uri: redirectUri(req), response_type: 'code', scope: (narrow ? NARROW_SCOPES : SCOPES).join(' '),
    access_type: 'offline', prompt: 'select_account consent', ...(narrow ? {} : { include_granted_scopes: 'true' }), state: makeState(uid, req),
  });
  return `${AUTH}/o/oauth2/v2/auth?${p}`;
}

export async function tokenRequest(params) {
  const c = await config();
  if (!c) throw new Error('Integração Google não configurada.');
  const res = await fetch(`${OAUTH}/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error_description || data.error || `Google respondeu ${res.status}`); e.code = data.error; throw e; }
  return data;
}

export async function exchangeCode(req, code) {
  await config(); // define a credencial (própria ou da Mentez) antes de montar o endereço de retorno
  const t = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(req) });
  let email = null;
  if (t.id_token) { try { email = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString()).email; } catch { /* ignore */ } }
  return { refreshToken: t.refresh_token, accessToken: t.access_token, expiresIn: t.expires_in, email, scope: String(t.scope || '') };
}

const tokens = new Tenancy.TMap(); // uid → { token, exp } (separado por clínica)
async function accessToken(user) {
  const c = tokens.get(user.id);
  if (c && c.exp > Date.now() + 60e3) return c.token;
  if (!user.google_refresh_enc) throw new Error('Google Agenda não conectada.');
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(user.google_refresh_enc) });
    tokens.set(user.id, { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 });
    return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant') {
      // Acesso revogado pela pessoa no Google: marca para reconectar.
      await q('UPDATE users SET google_error = ? WHERE id = ?', ['Acesso ao Google expirou ou foi revogado. Conecte novamente.', user.id]);
    }
    throw e;
  }
}

export async function gapi(user, method, path, { query, body } = {}) {
  const url = `${API}${path}${query ? `?${new URLSearchParams(query)}` : ''}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method, headers: { Authorization: `Bearer ${await accessToken(user)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000),
    });
    if (res.status === 401 && attempt === 0) { tokens.delete(user.id); continue; }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error?.message || `Google respondeu ${res.status}`); e.status = res.status; throw e; }
    return data;
  }
}

export async function revoke(user) {
  tokens.delete(user.id);
  if (!user.google_refresh_enc) return;
  await fetch(`${OAUTH}/revoke?token=${encodeURIComponent(decrypt(user.google_refresh_enc))}`, { method: 'POST', signal: AbortSignal.timeout(8000) }).catch(() => {});
}

// Agenda secundária criada pelo sistema (modo de escopos mínimos). Confere se ainda existe; senão cria de novo.
export const appCalendarName = () => `${Brand.get().appName || 'Mentez'} · Sessões`;
const calOk = new Tenancy.TMap(); // uid → { id, at }: agenda conferida há pouco
export async function ensureAppCalendar(user) {
  if (user.google_calendar_id && user.google_calendar_id !== 'primary') {
    const c = calOk.get(user.id); if (c && c.id === user.google_calendar_id && c.at > Date.now() - 10 * 60e3) return c.id;
    try { await gapi(user, 'GET', `/calendar/v3/calendars/${encodeURIComponent(user.google_calendar_id)}`); calOk.set(user.id, { id: user.google_calendar_id, at: Date.now() }); return user.google_calendar_id; } catch (e) { if (e.status !== 404 && e.status !== 403 && e.status !== 410) throw e; }
  }
  const cal = await gapi(user, 'POST', '/calendar/v3/calendars', { body: { summary: appCalendarName(), description: 'Sessões enviadas pelo sistema do consultório. Altere as sessões pelo sistema.', timeZone: TZ } });
  await q('UPDATE users SET google_calendar_id = ? WHERE id = ?', [cal.id, user.id]);
  user.google_calendar_id = cal.id; calOk.set(user.id, { id: cal.id, at: Date.now() });
  return cal.id;
}
// Agenda onde o sistema grava os eventos desta pessoa
async function calOf(user) { return isNarrow(user) ? ensureAppCalendar(user) : (user.google_calendar_id || 'primary'); }

export async function listCalendars(user) {
  const data = await gapi(user, 'GET', '/calendar/v3/users/me/calendarList', { query: { minAccessRole: 'writer' } });
  return (data.items || []).map((c) => ({ id: c.id, name: c.summaryOverride || c.summary, primary: !!c.primary }));
}

// ---------- eventos ----------
const USER_COLS = 'id, name, google_refresh_enc, google_email, google_calendar_id, google_scopes, google_meet, google_title, google_error';
export const connected = (u) => !!(u && u.google_refresh_enc && !u.google_error);
const COLORS = { agendada: '6', confirmada: '7', realizada: '10', falta: '11' };

function titleFor(a, owner) {
  const name = a.social_name || a.name;
  const parts = name.trim().split(/\s+/);
  const who = owner.google_title === 'nome_completo' ? name
    : owner.google_title === 'primeiro_nome' ? parts[0]
      : parts.filter((w) => w.length > 2 || parts.length <= 2).slice(0, 3).map((w) => `${w[0].toUpperCase()}.`).join(' ');
  const prefix = a.status === 'falta' ? 'Falta · ' : a.status === 'realizada' ? '✓ ' : '';
  return `${prefix}Sessão · ${who}`;
}
const rfc = (dt) => dt.replace(' ', 'T');

function eventBody(a, owner, wantMeet) {
  const base = Tenancy.env('PUBLIC_URL') || 'https://sistema.lorrainymendes.com.br'; // PUBLIC_URL sempre definido na Mentez
  const ev = {
    summary: titleFor(a, owner),
    description: `Sessão de psicoterapia ${a.modality === 'online' ? 'on-line' : 'presencial'} · ${a.duration_min} min\n${base}/agenda/${a.id}\n\nEvento criado pelo sistema do consultório. Altere a sessão pelo sistema.`,
    location: a.modality === 'online' ? (a.meeting_link || 'On-line') : `Presencial${Brand.get().city ? ` · ${Brand.get().city}` : ''}`,
    start: { dateTime: rfc(a.starts_at), timeZone: TZ },
    end: { dateTime: rfc(addMinutes(a.starts_at, a.duration_min)), timeZone: TZ },
    colorId: COLORS[a.status] || '6',
    visibility: 'private',
    transparency: 'opaque',
    reminders: { useDefault: true },
    extendedProperties: { private: { lm_appt: String(a.id) } },
  };
  if (wantMeet) ev.conferenceData = { createRequest: { requestId: `lm-${a.id}-${Date.now()}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  return ev;
}

async function deleteEvent(user, cal, eventId) {
  try { await gapi(user, 'DELETE', `/calendar/v3/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(eventId)}`, { query: { sendUpdates: 'none' } }); } catch (e) {
    if (e.status !== 404 && e.status !== 410) throw e;
  }
}

// Envia (cria, atualiza ou remove) uma sessão para a agenda Google do(a) responsável.
export async function syncAppointment(id) {
  const a = await one(`SELECT a.*, p.name, p.social_name, p.owner_id, p.demo FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`, [id]);
  if (!a || a.group_session_id) return; // grupo: o link é o do grupo e o encontro não vira um evento por participante
  // Teleconsulta: gera/atualiza o link da plataforma escolhida (sala própria, Zoom ou Meet)
  let prov = null;
  try { prov = await (await import('./tele.js')).ensureLink(a); } catch (e) { console.error('teleconsulta', a.id, e.message); }
  if (a.demo || a.auth_pending || !(await config())) return; // demonstração não vai para o Google Agenda
  try {
    // Paciente mudou de profissional: remove da agenda antiga.
    if (a.google_event_id && a.google_owner_id && a.google_owner_id !== a.owner_id) {
      const old = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [a.google_owner_id]);
      if (connected(old)) await deleteEvent(old, a.google_cal || 'primary', a.google_event_id);
      await q('UPDATE appointments SET google_event_id = NULL, google_cal = NULL, google_owner_id = NULL WHERE id = ?', [a.id]);
      a.google_event_id = null;
    }
    const owner = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [a.owner_id]);
    if (!connected(owner)) return;
    let cal = a.google_cal || owner.google_calendar_id || 'primary';
    if (isNarrow(owner)) {
      // escopos mínimos: só a agenda criada pelo sistema; evento antigo em outra agenda vira um novo
      const own = await calOf(owner);
      if (cal !== own) { a.google_event_id = null; cal = own; }
    }
    if (a.status === 'cancelada') {
      if (a.google_event_id) await deleteEvent(owner, cal, a.google_event_id);
      await q('UPDATE appointments SET google_event_id = NULL, google_cal = NULL, google_owner_id = NULL, google_synced_at = NOW(), google_error = NULL WHERE id = ?', [a.id]);
      return;
    }
    const wantMeet = prov === 'meet' && a.modality === 'online' && !a.meeting_link;
    const body = eventBody(a, owner, wantMeet);
    const path = `/calendar/v3/calendars/${encodeURIComponent(cal)}/events`;
    let ev;
    if (a.google_event_id) {
      try {
        ev = await gapi(owner, 'PATCH', `${path}/${encodeURIComponent(a.google_event_id)}`, { query: { conferenceDataVersion: 1, sendUpdates: 'none' }, body });
      } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    }
    if (!ev) ev = await gapi(owner, 'POST', path, { query: { conferenceDataVersion: 1, sendUpdates: 'none' }, body });
    const meet = wantMeet && ev.hangoutLink ? ev.hangoutLink : null;
    await q(`UPDATE appointments SET google_event_id = ?, google_cal = ?, google_owner_id = ?, google_synced_at = NOW(), google_error = NULL${meet ? ", meeting_link = ?, tele_used = 'meet'" : ''} WHERE id = ?`,
      [ev.id, cal, owner.id, ...(meet ? [meet] : []), a.id]);
  } catch (e) {
    console.error('google sync', a.id, e.message);
    await q('UPDATE appointments SET google_error = ? WHERE id = ?', [String(e.message).slice(0, 250), a.id]);
  }
}

// Grupo on-line com Google Meet: um evento (semanal, quando o grupo tem dia e horário fixos) na Google Agenda
// do(a) responsável gera um link do Meet único para o grupo. O evento não leva nome de participante.
// Devolve { link } ou { error } (mensagem para a tela).
export async function groupMeet(g, start, { renew = false } = {}) {
  if (!(await config())) return { error: 'A integração com o Google não está configurada nesta clínica.' };
  const owner = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [g.owner_id]);
  if (!connected(owner)) return { error: `Para criar o link do Meet, ${owner?.name ? owner.name.split(' ')[0] : 'o(a) responsável'} precisa conectar a Google Agenda em Minha conta.` };
  try {
    // trocou de responsável: remove o evento da agenda antiga
    if (g.google_event_id && g.google_owner_id && g.google_owner_id !== owner.id) {
      const old = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [g.google_owner_id]);
      if (connected(old)) await deleteEvent(old, g.google_cal || 'primary', g.google_event_id).catch(() => {});
      g.google_event_id = null;
    }
    let cal = (g.google_event_id && g.google_cal) || owner.google_calendar_id || 'primary';
    if (isNarrow(owner)) { const own = await calOf(owner); if (cal !== own) { g.google_event_id = null; cal = own; } }
    const path = `/calendar/v3/calendars/${encodeURIComponent(cal)}/events`;
    if (renew && g.google_event_id) { await deleteEvent(owner, cal, g.google_event_id).catch(() => {}); g.google_event_id = null; }
    const base = Tenancy.env('PUBLIC_URL') || '';
    const body = {
      summary: `Grupo · ${g.name}`,
      description: `Encontro do grupo (${g.duration_min} min)${base ? `\n${base}/agenda/grupos/${g.id}` : ''}\n\nEvento criado pelo sistema do consultório. O link do Meet é o mesmo em todos os encontros.`,
      start: { dateTime: rfc(start), timeZone: TZ },
      end: { dateTime: rfc(addMinutes(start, g.duration_min)), timeZone: TZ },
      visibility: 'private', transparency: 'opaque', reminders: { useDefault: true },
      extendedProperties: { private: { lm_group: String(g.id) } },
      ...(g.weekday !== null && g.weekday !== undefined && g.time ? { recurrence: ['RRULE:FREQ=WEEKLY'] } : {}),
    };
    let ev = null;
    if (g.google_event_id) {
      try { ev = await gapi(owner, 'PATCH', `${path}/${encodeURIComponent(g.google_event_id)}`, { query: { conferenceDataVersion: 1, sendUpdates: 'none' }, body }); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    }
    if (!ev || !ev.hangoutLink) {
      body.conferenceData = { createRequest: { requestId: `lm-g${g.id}-${Date.now()}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } };
      ev = ev ? await gapi(owner, 'PATCH', `${path}/${encodeURIComponent(ev.id)}`, { query: { conferenceDataVersion: 1, sendUpdates: 'none' }, body })
        : await gapi(owner, 'POST', path, { query: { conferenceDataVersion: 1, sendUpdates: 'none' }, body });
    }
    if (!ev.hangoutLink) throw new Error('O Google não devolveu o link do Meet (a conta Google pode não ter o Meet liberado).');
    await q('UPDATE therapy_groups SET google_event_id = ?, google_cal = ?, google_owner_id = ?, google_error = NULL, meeting_link = ? WHERE id = ?', [ev.id, cal, owner.id, ev.hangoutLink, g.id]);
    return { link: ev.hangoutLink };
  } catch (e) {
    console.error('google meet grupo', g.id, e.message);
    await q('UPDATE therapy_groups SET google_error = ? WHERE id = ?', [String(e.message).slice(0, 250), g.id]);
    return { error: `Não foi possível criar o link do Meet: ${e.message}` };
  }
}
// Grupo encerrado ou que deixou de usar o Meet: tira o evento da Google Agenda.
// Só esquece o evento depois que o Google confirmou a remoção: sem conexão (acesso expirado) ou com erro,
// guarda a referência e tenta de novo quando a pessoa reconectar (cleanupGroups). Também procura eventos
// do grupo que ficaram sem referência (marcados com lm_group) e os remove.
export async function groupMeetRemove(g) {
  if (!(await config())) return;
  const owner = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [g.google_owner_id || g.owner_id]);
  if (!connected(owner)) return; // fica pendente até reconectar
  try {
    if (g.google_event_id && (!isNarrow(owner) || g.google_cal === owner.google_calendar_id)) await deleteEvent(owner, g.google_cal || owner.google_calendar_id || 'primary', g.google_event_id);
    const cals = isNarrow(owner) ? [owner.google_calendar_id].filter((c) => c && c !== 'primary') : [...new Set([g.google_cal, owner.google_calendar_id, 'primary'].filter(Boolean))];
    for (const cal of cals) {
      const r = await gapi(owner, 'GET', `/calendar/v3/calendars/${encodeURIComponent(cal)}/events`, { query: { privateExtendedProperty: `lm_group=${g.id}`, maxResults: 20 } }).catch(() => null);
      for (const ev of r?.items || []) if (ev.status !== 'cancelled') await deleteEvent(owner, cal, ev.recurringEventId || ev.id);
    }
    await q('UPDATE therapy_groups SET google_event_id = NULL, google_cal = NULL, google_owner_id = NULL, google_error = NULL WHERE id = ?', [g.id]);
  } catch (e) {
    console.error('google meet grupo remover', g.id, e.message);
    await q('UPDATE therapy_groups SET google_error = ? WHERE id = ?', [String(e.message).slice(0, 250), g.id]).catch(() => {});
  }
}
// Ao (re)conectar: remove da Google Agenda os eventos de grupos encerrados ou que deixaram de usar o Meet.
export async function cleanupGroups(userId) {
  const gs = await q("SELECT * FROM therapy_groups WHERE (owner_id = ? OR google_owner_id = ?) AND (active = 0 OR modality <> 'online' OR tele_provider IS NULL OR tele_provider <> 'meet')", [userId, userId]).catch(() => []);
  for (const g of gs) await groupMeetRemove(g);
}

// Sincroniza em segundo plano (não atrasa a tela).
export function syncLater(ids) {
  const list = [].concat(ids).filter(Boolean);
  if (!list.length) return;
  (async () => { for (const id of list) await syncAppointment(id); })().catch((e) => console.error('google bg', e.message));
}
export async function futureIds(where, params) {
  const rows = await q(`SELECT a.id FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.starts_at >= DATE_SUB(NOW(), INTERVAL 1 DAY) AND (${where})`, params);
  return rows.map((r) => r.id);
}

// Compromissos pessoais no Google que batem com o horário (ignora eventos criados pelo sistema).
// Compromissos pessoais da Google Agenda do(a) profissional (sem os eventos criados pelo sistema e sem
// os marcados como “Disponível”). Devolve só horários — nunca título nem detalhes. Cache curto por período.
const busyCache = new Tenancy.TMap();  // separado por clínica
const toLocal = (v) => new Date(new Date(v).getTime() - 3 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
// stale: true (tela da Agenda) devolve na hora o último resultado conhecido (até 6 h) e atualiza em segundo plano,
// para a página abrir sem esperar o Google. Agendamentos (booking/agente) continuam usando o dado fresco.
const busyInflight = new Map();
export async function busyBlocks(ownerId, from, to, { stale = false } = {}) {
  if (!ownerId || !(await config())) return [];
  const key = `${ownerId}|${from}|${to}`;
  const hit = busyCache.get(key);
  const fresh = Number(process.env.GOOGLE_BUSY_CACHE_MS) || 60e3;
  if (hit && hit.at > Date.now() - fresh) return hit.v;
  const fetchNow = () => {
    const ik = `${Tenancy.current()?.id || 0}|${key}`;
    if (busyInflight.has(ik)) return busyInflight.get(ik);
    const pr = (async () => {
      const owner = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [ownerId]);
      if (!connected(owner)) return [];
      try {
        if (isNarrow(owner)) {
          const v = (await freeBusy(owner, from, to)).filter((b) => b.end > from && b.start < to).map((b) => ({ ...b, owner: ownerId }));
          busyCache.set(key, { at: Date.now(), v });
          if (busyCache.size > 300) busyCache.delete(busyCache.keys().next().value);
          return v;
        }
        const data = await gapi(owner, 'GET', `/calendar/v3/calendars/${encodeURIComponent(owner.google_calendar_id || 'primary')}/events`, {
          query: { timeMin: `${rfc(from)}-03:00`, timeMax: `${rfc(to)}-03:00`, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' },
        });
        const v = (data.items || []).filter((e) => e.status !== 'cancelled' && e.transparency !== 'transparent' && !e.extendedProperties?.private?.lm_appt)
          .map((e) => (e.start?.dateTime
            ? { start: toLocal(e.start.dateTime), end: toLocal(e.end?.dateTime || e.start.dateTime), allDay: false }
            : e.start?.date ? { start: `${e.start.date} 00:00:00`, end: `${e.end?.date || e.start.date} 00:00:00`, allDay: true } : null))
          .filter((b) => b && b.end > from && b.start < to)
          .map((b) => ({ ...b, owner: ownerId }));
        busyCache.set(key, { at: Date.now(), v });
        if (busyCache.size > 300) busyCache.delete(busyCache.keys().next().value);
        return v;
      } catch { return hit ? hit.v : []; }
    })().finally(() => busyInflight.delete(ik));
    busyInflight.set(ik, pr);
    return pr;
  };
  if (stale && hit && hit.at > Date.now() - 6 * 3600e3) { fetchNow().catch(() => {}); return hit.v; }
  return fetchNow();
}
// Escopos mínimos: pergunta ao Google só os intervalos ocupados da agenda principal (sem títulos nem detalhes).
// A agenda do sistema não entra, então as próprias sessões não aparecem como conflito.
async function freeBusy(owner, from, to) {
  const data = await gapi(owner, 'POST', '/calendar/v3/freeBusy', { body: { timeMin: `${rfc(from)}-03:00`, timeMax: `${rfc(to)}-03:00`, timeZone: TZ, items: [{ id: 'primary' }] } });
  const cal = data.calendars?.primary || Object.values(data.calendars || {})[0] || {};
  if (cal.errors?.length) throw new Error(cal.errors[0].reason || 'freeBusy');
  return (cal.busy || []).map((b) => ({ start: toLocal(b.start), end: toLocal(b.end), allDay: false }));
}
export const overlaps = (blocks, start, dur) => { const end = addMinutes(start, dur); return blocks.some((b) => b.start < end && b.end > start); };
export function clearBusyCache() { busyCache.clear(); }

export async function googleBusy(ownerId, start, dur) {
  if (!(await config())) return [];
  const owner = await one(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [ownerId]);
  if (!connected(owner)) return [];
  try {
    if (isNarrow(owner)) { const end = addMinutes(start, dur); return (await freeBusy(owner, start, end)).some((b) => b.start < end && b.end > start) ? ['horário ocupado'] : []; }
    const data = await gapi(owner, 'GET', `/calendar/v3/calendars/${encodeURIComponent(owner.google_calendar_id || 'primary')}/events`, {
      query: { timeMin: `${rfc(start)}-03:00`, timeMax: `${rfc(addMinutes(start, dur))}-03:00`, singleEvents: 'true', maxResults: '10' },
    });
    return (data.items || []).filter((e) => e.status !== 'cancelled' && e.transparency !== 'transparent' && !e.extendedProperties?.private?.lm_appt)
      .map((e) => e.summary || 'compromisso');
  } catch { return []; }
}

// Remove da agenda Google os eventos futuros de um(a) profissional (ao desconectar).
export async function removeFutureEvents(user) {
  const rows = await q('SELECT id, google_event_id, google_cal FROM appointments WHERE google_owner_id = ? AND google_event_id IS NOT NULL AND starts_at >= NOW()', [user.id]);
  for (const r of rows) {
    try { await deleteEvent(user, r.google_cal || 'primary', r.google_event_id); } catch { /* segue */ }
  }
  return rows.length;
}

// ---------- feed iCal (alternativa sem configuração) ----------
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`);
const icsUtc = (dt) => { const d = new Date(`${rfc(dt)}-03:00`); return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
function fold(line) {
  const out = []; let cur = '';
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch; }
  out.push(cur); return out.join('\r\n');
}
export async function icsFeed(user) {
  const rows = await q(`SELECT a.*, p.name, p.social_name FROM appointments a JOIN patients p ON p.id = a.patient_id
    WHERE p.owner_id = ? AND a.status <> 'cancelada' AND a.starts_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) AND a.starts_at < DATE_ADD(NOW(), INTERVAL 180 DAY) ORDER BY a.starts_at`, [user.id]);
  const base = Tenancy.env('PUBLIC_URL') || 'https://sistema.lorrainymendes.com.br'; // PUBLIC_URL sempre definido na Mentez
  const host = base.replace(/^https?:\/\//, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${Brand.get().short}//Sistema do consultorio//PT-BR`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc(`Sessões · ${user.name}`)}`, 'X-WR-TIMEZONE:America/Sao_Paulo', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const a of rows) {
    lines.push('BEGIN:VEVENT', `UID:sessao-${a.id}@${host}`, `DTSTAMP:${stamp}`, `DTSTART:${icsUtc(a.starts_at)}`, `DTEND:${icsUtc(addMinutes(a.starts_at, a.duration_min))}`,
      `SUMMARY:${icsEsc(titleFor(a, user))}`, `DESCRIPTION:${icsEsc(`Sessão ${a.modality === 'online' ? 'on-line' : 'presencial'} · ${base}/agenda/${a.id}`)}`,
      `LOCATION:${icsEsc(a.modality === 'online' ? (a.meeting_link || 'On-line') : `Presencial${Brand.get().city ? ` · ${Brand.get().city}` : ''}`)}`, 'CLASS:PRIVATE', 'TRANSP:OPAQUE', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
