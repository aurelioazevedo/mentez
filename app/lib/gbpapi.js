// Perfil da Empresa no Google pela API (antigo Google Meu Negócio): a clínica conecta a conta Google que gerencia
// o perfil e o Mentez envia os dados (descrição, telefone, site), publica atualizações (artigos do blog e textos
// gerados), lista e responde avaliações e mostra o desempenho. Login OAuth: a mesma credencial da Agenda e do
// Google Ads, com o escopo “business.manage”. Quem publica é sempre a clínica (um clique ou a publicação
// automática que ela ligou).
import * as Tenancy from './tenancy.js';
import { getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import * as G from './google.js';

const OAUTH = process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com';
const AUTH = process.env.GOOGLE_AUTH_BASE || 'https://accounts.google.com';
export const GBP_SCOPE = 'https://www.googleapis.com/auth/business.manage';
// GBP_BASE (testes) troca todos os endereços por um só: <base>/<api>/...
const HOSTS = { acct: 'https://mybusinessaccountmanagement.googleapis.com', info: 'https://mybusinessbusinessinformation.googleapis.com', v4: 'https://mybusiness.googleapis.com', perf: 'https://businessprofileperformance.googleapis.com' };
const url = (api, path) => (process.env.GBP_BASE ? `${process.env.GBP_BASE}/${api}${path}` : `${HOSTS[api]}${path}`);
const READ = 'name,title,phoneNumbers,websiteUri,profile,categories,storefrontAddress,metadata';

// ---------- conexão da clínica ----------
export async function config() { try { return JSON.parse((await getSetting('gbp_api')) || '{}'); } catch { return {}; } }
async function saveConfig(patch) { const c = { ...(await config()), ...patch }; await setSetting('gbp_api', JSON.stringify(c)); return c; }
export const connected = (c) => !!(c?.refresh_enc && !c.error);
// Integração direta (conectar, publicar, responder avaliações, desempenho): por enquanto só no ambiente de testes,
// enquanto o Google não aprova o acesso. Em produção fica só o “copiar e colar” (MENTEZ_GBP_API=1 liga).
export const enabled = () => process.env.MENTEZ_GBP_API === '1' || process.env.MENTEZ_ENV === 'dev';
export const available = async () => enabled() && !!(await G.config());

export async function authUrl(req, uid) {
  const g = await G.config(); if (!g) return null;
  const p = new URLSearchParams({ client_id: g.clientId, redirect_uri: G.redirectUri(req), response_type: 'code', scope: `openid email ${GBP_SCOPE}`, access_type: 'offline', prompt: 'select_account consent', state: G.makeState(`gbp:${uid}`, req) });
  return `${AUTH}/o/oauth2/v2/auth?${p}`;
}
async function tokenReq(params) {
  const g = await G.config(); if (!g) throw new Error('Login com Google não configurado.');
  const res = await fetch(`${OAUTH}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: g.clientId, client_secret: g.clientSecret, ...params }), signal: AbortSignal.timeout(15000) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(d.error_description || d.error || `Google respondeu ${res.status}`); e.code = d.error; throw e; }
  return d;
}
const S = Tenancy.scoped({ tok: null });
export async function connect(req, code) {
  const t = await tokenReq({ code, grant_type: 'authorization_code', redirect_uri: G.redirectUri(req) });
  if (!t.refresh_token) throw new Error('O Google não enviou a autorização permanente. Remova o acesso em myaccount.google.com/permissions e conecte de novo.');
  if (!String(t.scope || GBP_SCOPE).includes(GBP_SCOPE)) throw new Error('A permissão de gerenciar o Perfil da Empresa não foi concedida. Conecte de novo e marque a caixa.');
  let email = null; if (t.id_token) { try { email = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString()).email; } catch { /* ignore */ } }
  S.tok = { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 };
  const cur = await config();
  await setSetting('gbp_api', JSON.stringify({ refresh_enc: encrypt(t.refresh_token), email, error: null, autoBlog: !!cur.autoBlog, posted: cur.posted || [] }));
  return email;
}
export async function disconnect() {
  const c = await config();
  if (c.refresh_enc) await fetch(`${OAUTH}/revoke?token=${encodeURIComponent(decrypt(c.refresh_enc))}`, { method: 'POST', signal: AbortSignal.timeout(8000) }).catch(() => {});
  S.tok = null; await setSetting('gbp_api', JSON.stringify({}));
}
async function token() {
  if (S.tok && S.tok.exp > Date.now() + 60e3) return S.tok.token;
  const c = await config(); if (!c.refresh_enc) throw new Error('Perfil da Empresa não conectado.');
  try { const t = await tokenReq({ grant_type: 'refresh_token', refresh_token: decrypt(c.refresh_enc) }); S.tok = { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 }; return S.tok.token; }
  catch (e) { if (e.code === 'invalid_grant') await saveConfig({ error: 'O acesso ao Perfil da Empresa expirou ou foi revogado. Conecte novamente.' }); throw e; }
}

// Erros do Google em português (a API do Perfil começa com cota zero até o Google aprovar o projeto)
function gerr(d, status) {
  const m = String(d?.error?.message || ''); const st = d?.error?.status || '';
  if (status === 429 || st === 'RESOURCE_EXHAUSTED' || /quota/i.test(m)) {
    // limite 0 = acesso ainda não aprovado pelo Google; limite > 0 = cota usada até o fim (passa em instantes)
    const lim = (d?.error?.details || []).map((x) => x?.metadata?.quota_limit_value).find((v) => v != null);
    if (lim === '0') return new Error('O Google ainda não aprovou o acesso da Mentez à API do Perfil da Empresa (limite atual: 0 consultas por minuto). Assim que aprovar, esta seção passa a funcionar sozinha.');
    return new Error(`Muitas consultas ao Google em pouco tempo${lim ? ` (limite de ${lim} por minuto)` : ''}. Aguarde um minuto e tente de novo.`);
  }
  if (/has not been used in project|is disabled|SERVICE_DISABLED/i.test(m) || (d?.error?.details || []).some((x) => x.reason === 'SERVICE_DISABLED')) { console.error('API do Perfil da Empresa desligada:', m.slice(0, 200)); return new Error('A Mentez ainda está concluindo a ativação da API do Perfil da Empresa. Tente mais tarde.'); }
  if (status === 403 || st === 'PERMISSION_DENIED') return new Error('A conta Google conectada não tem permissão neste perfil (precisa ser proprietária ou administradora).');
  if (status === 404) return new Error('Perfil não encontrado. Escolha o perfil de novo.');
  return new Error(`Google: ${m.slice(0, 200) || `erro ${status}`}`);
}
async function call(method, api, path, body) {
  for (let i = 0; i < 2; i++) {
    const res = await fetch(url(api, path), { method, signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${await token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401 && i === 0) { S.tok = null; continue; }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw gerr(d, res.status);
    return d;
  }
}

// ---------- perfis (locais) ----------
export async function listLocations() {
  const a = await call('GET', 'acct', '/v1/accounts?pageSize=20');
  const out = [];
  for (const acc of (a.accounts || []).slice(0, 20)) {
    let tok = '';
    for (let i = 0; i < 5; i++) {
      const d = await call('GET', 'info', `/v1/${acc.name}/locations?readMask=name,title,storefrontAddress,metadata&pageSize=100${tok ? `&pageToken=${encodeURIComponent(tok)}` : ''}`);
      for (const l of d.locations || []) out.push({ account: acc.name, accountName: acc.accountName || '', location: l.name, title: l.title || '', address: [l.storefrontAddress?.addressLines?.[0], l.storefrontAddress?.locality].filter(Boolean).join(', '), verified: !!l.metadata?.hasVoiceOfMerchant, maps: l.metadata?.mapsUri || '' });
      tok = d.nextPageToken; if (!tok) break;
    }
  }
  return out;
}
export async function chooseLocation(loc) {
  const l = (await listLocations()).find((x) => x.location === String(loc));
  if (!l) throw new Error('Perfil não encontrado nesta conta Google.');
  await saveConfig({ account: l.account, location: l.location, title: l.title, maps: l.maps, verified: l.verified });
  return l;
}
const locOf = async () => { const c = await config(); if (!c.location) throw new Error('Escolha o perfil.'); return c; };
// v4 usa o caminho completo accounts/A/locations/L
const v4path = (c) => `/v4/${c.account}/${c.location}`;

export async function location() {
  const c = await locOf();
  const l = await call('GET', 'info', `/v1/${c.location}?readMask=${READ}`);
  return { title: l.title || '', description: l.profile?.description || '', phone: l.phoneNumbers?.primaryPhone || '', website: l.websiteUri || '', category: l.categories?.primaryCategory?.displayName || '', extra: (l.categories?.additionalCategories || []).map((x) => x.displayName), maps: l.metadata?.mapsUri || c.maps || '' };
}
// Envia só os campos escolhidos (o resto do perfil fica como está)
export async function updateLocation({ description, phone, website }) {
  const c = await locOf(); const mask = []; const body = {};
  if (description != null) { const t = String(description).trim(); if ([...t].length > 750) throw new Error('A descrição passa de 750 caracteres.'); if (/https?:\/\/|www\./i.test(t)) throw new Error('A descrição não pode ter links (o Google recusa).'); body.profile = { description: t }; mask.push('profile.description'); }
  if (phone != null) { body.phoneNumbers = { primaryPhone: String(phone).trim() }; mask.push('phoneNumbers.primaryPhone'); }
  if (website != null) { const w = String(website).trim(); if (w && !/^https:\/\//.test(w)) throw new Error('O site precisa começar com https://.'); body.websiteUri = w; mask.push('websiteUri'); }
  if (!mask.length) throw new Error('Escolha ao menos um campo.');
  await call('PATCH', 'info', `/v1/${c.location}?updateMask=${mask.join(',')}`, body);
  return mask.length;
}

// ---------- publicações ----------
export const CTA = { LEARN_MORE: 'Saiba mais', BOOK: 'Agendar', CALL: 'Ligar' };
const ctaOf = (b) => (b === 'Agendar' || b === 'BOOK' ? 'BOOK' : b === 'Ligar' || b === 'CALL' ? 'CALL' : 'LEARN_MORE');
export async function publishPost({ text, button, link }) {
  const c = await locOf();
  const t = String(text || '').trim(); if (!t) throw new Error('Texto vazio.');
  if ([...t].length > 1500) throw new Error('A publicação passa de 1.500 caracteres.');
  const type = ctaOf(button);
  const cta = type === 'CALL' ? { actionType: 'CALL' } : link && /^https:\/\//.test(link) ? { actionType: type, url: link } : null;
  const d = await call('POST', 'v4', `${v4path(c)}/localPosts`, { languageCode: 'pt-BR', topicType: 'STANDARD', summary: t, ...(cta ? { callToAction: cta } : {}) });
  return { name: d.name || '', url: d.searchUrl || '' };
}
export async function posts() {
  const c = await locOf();
  const d = await call('GET', 'v4', `${v4path(c)}/localPosts?pageSize=10`);
  return (d.localPosts || []).map((p) => ({ text: p.summary || '', at: p.createTime || '', state: p.state || '', url: p.searchUrl || '' }));
}
export async function note(patch) { await saveConfig(patch); }
export async function setAutoBlog(on) { await saveConfig({ autoBlog: !!on }); }
export async function markPosted(slug) { const c = await config(); await saveConfig({ posted: [String(slug), ...(c.posted || []).filter((s) => s !== String(slug))].slice(0, 300) }); }

// ---------- avaliações ----------
const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
export async function reviews() {
  const c = await locOf();
  const d = await call('GET', 'v4', `${v4path(c)}/reviews?pageSize=20&orderBy=updateTime%20desc`);
  return { avg: Number(d.averageRating || 0), total: Number(d.totalReviewCount || 0), items: (d.reviews || []).map((r) => ({ id: r.reviewId || String(r.name || '').split('/').pop(), name: r.reviewer?.isAnonymous ? 'Anônimo' : r.reviewer?.displayName || 'Anônimo', stars: STARS[r.starRating] || 0, text: r.comment || '', at: r.createTime || '', reply: r.reviewReply?.comment || '' })) };
}
export async function replyReview(id, text) {
  const c = await locOf();
  const rid = String(id || '').replace(/[^\w-]/g, ''); const t = String(text || '').trim();
  if (!rid || !t) throw new Error('Escreva a resposta.');
  if ([...t].length > 4000) throw new Error('A resposta está muito longa.');
  await call('PUT', 'v4', `${v4path(c)}/reviews/${rid}/reply`, { comment: t });
}

// ---------- desempenho (últimos N dias) ----------
export const METRICS = { views: ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH'], site: ['WEBSITE_CLICKS'], calls: ['CALL_CLICKS'], routes: ['BUSINESS_DIRECTION_REQUESTS'], chats: ['BUSINESS_CONVERSATIONS'] };
export async function performance(days = 30) {
  const c = await locOf();
  const d = Math.max(7, Math.min(180, Number(days) || 30));
  // o Google tem atraso de alguns dias nos números: a janela termina 3 dias atrás
  const end = new Date(Date.now() - 3 * 864e5); const start = new Date(end.getTime() - (d - 1) * 864e5);
  const ds = (k, x) => `dailyRange.${k}.year=${x.getUTCFullYear()}&dailyRange.${k}.month=${x.getUTCMonth() + 1}&dailyRange.${k}.day=${x.getUTCDate()}`;
  const all = Object.values(METRICS).flat();
  const r = await call('GET', 'perf', `/v1/${c.location}:fetchMultiDailyMetricsTimeSeries?${all.map((m) => `dailyMetrics=${m}`).join('&')}&${ds('start_date', start)}&${ds('end_date', end)}`);
  const sum = {}; for (const m of all) sum[m] = 0;
  for (const g of r.multiDailyMetricTimeSeries || []) for (const s of g.dailyMetricTimeSeries || []) for (const v of s.timeSeries?.datedValues || []) sum[s.dailyMetric] = (sum[s.dailyMetric] || 0) + Number(v.value || 0);
  const out = { days: d }; for (const [k, ms] of Object.entries(METRICS)) out[k] = ms.reduce((a, m) => a + (sum[m] || 0), 0);
  return out;
}
