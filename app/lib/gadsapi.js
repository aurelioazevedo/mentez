// Google Ads (Etapa 2): a clínica conecta a própria conta do Google Ads e cria/acompanha campanhas de pesquisa
// por dentro do Mentez. O pagamento continua direto da clínica ao Google. A Mentez fornece só o token de
// desenvolvedor (Painel → Google) e o login OAuth (a mesma credencial da Agenda), com o escopo “adwords”.
import * as Tenancy from './tenancy.js';
import { getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import * as G from './google.js';
import * as Gads from './gads.js';
import { AsyncLocalStorage } from 'node:async_hooks';

const OAUTH = process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com';
const AUTH = process.env.GOOGLE_AUTH_BASE || 'https://accounts.google.com';
const ADS = process.env.GOOGLE_ADS_BASE || 'https://googleads.googleapis.com';
export const ADS_SCOPE = 'https://www.googleapis.com/auth/adwords';
export const DEFAULT_VERSION = 'v26';
const PT_BR = 'languageConstants/1014'; // português

// ---------- configuração da Mentez (banco da plataforma) ----------
let plat = null;
export async function platConfig(fresh = false) {
  if (!fresh && plat && plat.at > Date.now() - 60e3) return plat.v;
  let v = null;
  try {
    const raw = (await Tenancy.pone("SELECT v FROM platform_settings WHERE k = 'plat_gads'"))?.v;
    if (raw) { const o = JSON.parse(raw); v = { devToken: o.token_sealed ? Tenancy.unseal(o.token_sealed).s : '', mcc: o.mcc || '', version: /^v\d{2}$/.test(o.version || '') ? o.version : DEFAULT_VERSION, basic: !!o.basic }; }
  } catch { v = null; }
  plat = { at: Date.now(), v };
  return v;
}
export async function savePlat({ devToken, mcc, version, basic }) {
  const cur = await platConfig(true);
  const t = String(devToken || '').trim() || cur?.devToken || '';
  const m = String(mcc || '').replace(/\D/g, '');
  if (m && m.length !== 10) throw new Error('O ID da conta de administrador tem 10 dígitos (ex.: 123-456-7890).');
  if (version && !/^v\d{2}$/.test(version)) throw new Error('Versão da API no formato v26.');
  await Tenancy.pq("INSERT INTO platform_settings (k, v) VALUES ('plat_gads', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)",
    [JSON.stringify({ token_sealed: t ? Tenancy.seal({ s: t }) : null, mcc: m, version: version || DEFAULT_VERSION, basic: !!basic })]);
  plat = null;
}
export const available = async () => !!((await platConfig())?.devToken && (await G.config()));

// ---------- contas da própria Mentez (Painel → Anúncios no Google): uma por marca ----------
// Dentro de asPlatform(marca, fn), todas as funções deste arquivo usam a conta da marca (guardada no banco da
// plataforma) em vez da conta da clínica: as mesmas campanhas, relatórios e conversões servem aos dois casos.
export const BRANDS = { mentez: 'Mentez', bem: 'Bem-Estar Mental' };
const PCTX = new AsyncLocalStorage();
export const asPlatform = (brand, fn) => { if (!BRANDS[brand]) throw new Error('Marca inválida.'); return PCTX.run({ brand }, fn); };
export const brandOf = () => PCTX.getStore()?.brand || null;
const PTOK = {}; // token de acesso em memória, por marca
const encR = (v) => (brandOf() ? Tenancy.seal({ s: v }) : encrypt(v));
const decR = (v) => (brandOf() ? Tenancy.unseal(v).s : decrypt(v));
const oauthCfg = () => (brandOf() ? G.centralConfig() : G.config());
const redirectOf = (req) => (brandOf() ? G.centralRedirect() : G.redirectUri(req));

// ---------- conexão da clínica (ou da marca da Mentez, em asPlatform) ----------
export async function config() {
  const b = brandOf();
  let c = {}; try { c = JSON.parse((b ? (await Tenancy.pone('SELECT v FROM platform_settings WHERE k = ?', [`plat_ads_${b}`]))?.v : await getSetting('gads_api')) || '{}'); } catch { /* vazio */ }
  return c;
}
async function writeConfig(o) {
  const b = brandOf();
  if (b) await Tenancy.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [`plat_ads_${b}`, JSON.stringify(o)]);
  else await setSetting('gads_api', JSON.stringify(o));
}
export async function saveConfig(patch) { await writeConfig({ ...(await config()), ...patch }); }
const tok = { get: () => (brandOf() ? PTOK[brandOf()] : S.tok), set: (v) => { if (brandOf()) PTOK[brandOf()] = v; else S.tok = v; } };
export const connected = (c) => !!(c?.refresh_enc && !c.error);

export async function authUrl(req, uid, state = null) {
  const g = await oauthCfg();
  if (!g) return null;
  const p = new URLSearchParams({
    client_id: g.clientId, redirect_uri: redirectOf(req), response_type: 'code', scope: `openid email ${ADS_SCOPE}`,
    access_type: 'offline', prompt: 'select_account consent', state: state || G.makeState(`ads:${uid}`, req),
  });
  return `${AUTH}/o/oauth2/v2/auth?${p}`;
}
async function tokenReq(params) {
  const g = await oauthCfg();
  if (!g) throw new Error('Login com Google não configurado.');
  const res = await fetch(`${OAUTH}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: g.clientId, client_secret: g.clientSecret, ...params }), signal: AbortSignal.timeout(15000) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(d.error_description || d.error || `Google respondeu ${res.status}`); e.code = d.error; throw e; }
  return d;
}
const S = Tenancy.scoped({ tok: null });
export async function connect(req, code) {
  await oauthCfg();
  const t = await tokenReq({ code, grant_type: 'authorization_code', redirect_uri: redirectOf(req) });
  if (!t.refresh_token) throw new Error('O Google não enviou a autorização permanente. Remova o acesso em myaccount.google.com/permissions e conecte de novo.');
  if (!String(t.scope || ADS_SCOPE).includes(ADS_SCOPE)) throw new Error('A permissão de gerenciar o Google Ads não foi concedida. Conecte de novo e marque a caixa do Google Ads.');
  let email = null;
  if (t.id_token) { try { email = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString()).email; } catch { /* ignore */ } }
  tok.set({ token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 });
  await saveConfig({ refresh_enc: encR(t.refresh_token), email, error: null, customerId: null, customerName: null });
  return email;
}
export async function disconnect() {
  const c = await config();
  if (c.refresh_enc) await fetch(`${OAUTH}/revoke?token=${encodeURIComponent(decR(c.refresh_enc))}`, { method: 'POST', signal: AbortSignal.timeout(8000) }).catch(() => {});
  tok.set(null);
  await writeConfig({});
}
async function token() {
  const cur = tok.get();
  if (cur && cur.exp > Date.now() + 60e3) return cur.token;
  const c = await config();
  if (!c.refresh_enc) throw new Error('Google Ads não conectado.');
  try {
    const t = await tokenReq({ grant_type: 'refresh_token', refresh_token: decR(c.refresh_enc) });
    tok.set({ token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 });
    return tok.get().token;
  } catch (e) {
    if (e.code === 'invalid_grant') await saveConfig({ error: 'O acesso ao Google Ads expirou ou foi revogado. Conecte novamente.' });
    throw e;
  }
}

// Erros do Google Ads em português (os mais comuns), com a mensagem original no fim
const ERR = {
  DEVELOPER_TOKEN_NOT_APPROVED: 'O acesso da Mentez à API do Google Ads ainda está em modo de teste (aguardando aprovação do Google). Por enquanto só funciona com contas de teste.',
  DEVELOPER_TOKEN_PROHIBITED: 'O token de desenvolvedor da Mentez não pode ser usado com este projeto do Google Cloud.',
  USER_PERMISSION_DENIED: 'A conta Google conectada não tem acesso a esta conta do Google Ads.',
  CUSTOMER_NOT_ENABLED: 'Esta conta do Google Ads ainda não está ativa (falta concluir o cadastro ou o pagamento no Google Ads).',
  NOT_ADS_USER: 'Esta conta Google não tem Google Ads. Crie a conta em ads.google.com e conecte de novo.',
  OAUTH_TOKEN_INVALID: 'O acesso ao Google Ads expirou. Conecte novamente.',
};
function adsError(data, status) {
  // API desligada no projeto do Google Cloud da Mentez (configuração da plataforma, não da clínica)
  const info = (data?.error?.details || []).find((d) => d?.reason === 'SERVICE_DISABLED' || d?.reason === 'API_DISABLED');
  if (info || /has not been used in project|it is disabled/i.test(data?.error?.message || '')) {
    console.error('Google Ads API desligada no projeto do Google Cloud:', data?.error?.message || info?.reason);
    const x = new Error('A Mentez ainda está concluindo a ativação da integração com o Google Ads. Tente de novo mais tarde; se continuar, fale com o suporte.'); x.code = 'SERVICE_DISABLED'; return x;
  }
  const errs = (data?.error?.details || []).flatMap((d) => d.errors || []);
  for (const e of errs) for (const v of Object.values(e.errorCode || {})) if (ERR[v]) { const x = new Error(ERR[v]); x.code = v; return x; }
  const pol = errs.find((e) => e.details?.policyViolationDetails || e.details?.policyFindingDetails || e.errorCode?.policyFindingError);
  if (pol) { const x = polErr(pol); x.errs = errs; return x; }
  const msg = errs[0]?.message || data?.error?.message || `Google Ads respondeu ${status}`;
  return new Error(`Google Ads: ${msg}`);
}
function polErr(pol) {
  const t = pol.details?.policyViolationDetails?.externalPolicyName || pol.details?.policyFindingDetails?.policyTopicEntries?.map((p) => p.topic).join(', ') || ''; return new Error(`O Google recusou um texto pela política de anúncios${t ? ` (${t})` : ''}${pol.trigger?.stringValue ? `: “${pol.trigger.stringValue}”` : ''}. Ajuste o texto e tente de novo.`); }
const clean = (id) => String(id || '').replace(/\D/g, '');
export async function call(method, path, body, { login } = {}) {
  const p = await platConfig();
  if (!p?.devToken) throw new Error('A integração com a API do Google Ads ainda não foi ativada pela Mentez.');
  const c = await config();
  // login-customer-id: a conta pela qual se chega à conta escolhida (a própria, ou a de administrador acima dela)
  const lid = clean(login !== undefined ? login : (c.loginId || c.customerId));
  for (let i = 0; i < 2; i++) {
    const res = await fetch(`${ADS}/${p.version}/${path}`, {
      method, signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${await token()}`, 'developer-token': p.devToken, ...(lid ? { 'login-customer-id': lid } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && i === 0) { tok.set(null); continue; }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw adsError(data, res.status);
    return data;
  }
}
export const cidOf = async () => { const c = await config(); if (!c.customerId) throw new Error('Escolha a conta do Google Ads.'); return clean(c.customerId); };
export async function search(query, cid, login) {
  const id = cid || (await cidOf());
  const out = []; let pageToken;
  for (let i = 0; i < 10; i++) {
    const d = await call('POST', `customers/${id}/googleAds:search`, { query, ...(pageToken ? { pageToken } : {}) }, { login: cid ? (login || cid) : undefined });
    out.push(...(d.results || [])); pageToken = d.nextPageToken; if (!pageToken) break;
  }
  return out;
}

// Contas que a conta Google conectada acessa (só contas comuns: as de administrador não veiculam anúncios)
export async function listAccounts() {
  const d = await call('GET', 'customers:listAccessibleCustomers', null, { login: '' });
  const ids = (d.resourceNames || []).map((r) => r.split('/')[1]).slice(0, 30);
  const out = [];
  for (const id of ids) {
    try {
      const [r] = await search('SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager, customer.test_account, customer.status FROM customer LIMIT 1', id);
      if (r?.customer) out.push({ id, name: r.customer.descriptiveName || `Conta ${fmtId(id)}`, currency: r.customer.currencyCode, manager: !!r.customer.manager, test: !!r.customer.testAccount, status: r.customer.status });
      // conta de administrador: as contas comuns abaixo dela também servem (acessadas por ela)
      if (r?.customer?.manager && (r.customer.status !== 'CLOSED' || r.customer.testAccount)) {
        const kids = await search('SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.manager, customer_client.test_account, customer_client.status FROM customer_client WHERE customer_client.level >= 1 AND customer_client.manager = FALSE', id, id).catch(() => []);
        for (const k of kids.slice(0, 50)) {
          const cc = k.customerClient || {}; const kid = clean(cc.id || String(cc.resourceName || '').split('/').pop());
          if (kid && kid !== id) out.push({ id: kid, name: cc.descriptiveName || `Conta ${fmtId(kid)}`, currency: cc.currencyCode, manager: false, test: !!cc.testAccount, status: cc.status, via: id });
        }
      }
    } catch (e) { out.push({ id, name: `Conta ${fmtId(id)}`, error: e.message }); }
  }
  // a mesma conta pode aparecer direto e por um administrador: fica a de acesso direto
  const seen = new Set(); return out.filter((a) => (a.via ? 1 : 0) === 0).concat(out.filter((a) => a.via)).filter((a) => !seen.has(a.id) && seen.add(a.id));
}
// Contas de teste aparecem como “encerradas” (CLOSED) para o Google, mas funcionam normalmente
export const usable = (a) => !(a.status === 'CLOSED' || a.status === 'CANCELED') || (a.test && a.status === 'CLOSED');
export const fmtId = (id) => clean(id).replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3');
export async function chooseAccount(id) {
  const acc = (await listAccounts()).find((a) => a.id === clean(id));
  if (!acc || acc.manager || acc.error || !usable(acc)) throw new Error('Escolha uma conta comum do Google Ads (não de administrador).');
  await saveConfig({ customerId: acc.id, loginId: acc.via || '', customerName: acc.name, currency: acc.currency || 'BRL', test: acc.test });
  return acc;
}

// ---------- campanhas ----------
// nome da campanha para os relatórios de origem (o sufixo dos anúncios manda só o número da campanha)
async function nameCampaign(id, name) {
  if (!brandOf()) return Gads.nameCampaign(id, name);
  const c = await config(); await saveConfig({ names: { ...(c.names || {}), [String(id)]: String(name).slice(0, 120) } });
}
const micros = (v) => Math.round(Number(v || 0) / 1e4) / 100; // micros → reais
export const STATUS = { ENABLED: 'Ativa', PAUSED: 'Pausada', REMOVED: 'Removida' };
export const TYPES = { SEARCH: 'Pesquisa', PERFORMANCE_MAX: 'Performance Max', DEMAND_GEN: 'Vídeo (YouTube)', DISPLAY: 'Display', VIDEO: 'Vídeo', SHOPPING: 'Shopping' };
export async function campaigns(days = 30) {
  const d = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const during = d === 7 ? 'LAST_7_DAYS' : d === 30 ? 'LAST_30_DAYS' : null;
  const date = during ? `segments.date DURING ${during}` : `segments.date BETWEEN '${ymd(-89)}' AND '${ymd(0)}'`;
  const base = await search("SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.primary_status, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED' ORDER BY campaign.name");
  const met = await search(`SELECT campaign.id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE campaign.status != 'REMOVED' AND ${date}`);
  const m = new Map(met.map((r) => [String(r.campaign.id), r.metrics || {}]));
  return base.map((r) => { const x = m.get(String(r.campaign.id)) || {}; return {
    id: String(r.campaign.id), name: r.campaign.name, status: r.campaign.status, type: r.campaign.advertisingChannelType, primary: r.campaign.primaryStatus,
    budget: micros(r.campaignBudget?.amountMicros), impressions: Number(x.impressions || 0), clicks: Number(x.clicks || 0), cost: micros(x.costMicros), conversions: Number(x.conversions || 0),
  }; });
}
const ymd = (off) => new Date(Date.now() + off * 864e5 - 3 * 3600e3).toISOString().slice(0, 10);
export async function setStatus(campaignId, status) {
  if (!['ENABLED', 'PAUSED'].includes(status)) throw new Error('Situação inválida.');
  const cid = await cidOf();
  await call('POST', `customers/${cid}/campaigns:mutate`, { operations: [{ update: { resourceName: `customers/${cid}/campaigns/${clean(campaignId)}`, status }, updateMask: 'status' }] });
}
export async function setBudget(campaignId, daily) {
  const cid = await cidOf();
  const [r] = await search(`SELECT campaign_budget.resource_name FROM campaign WHERE campaign.id = ${clean(campaignId)}`);
  if (!r?.campaignBudget?.resourceName) throw new Error('Campanha não encontrada.');
  await call('POST', `customers/${cid}/campaignBudgets:mutate`, { operations: [{ update: { resourceName: r.campaignBudget.resourceName, amountMicros: String(budgetMicros(daily)) }, updateMask: 'amount_micros' }] });
}
const budgetMicros = (v) => { const n = Number(String(v).replace(',', '.')); if (!Number.isFinite(n) || n < 5 || n > 5000) throw new Error('Orçamento diário entre R$ 5 e R$ 5.000.'); return Math.round(n * 100) * 1e4; };

// Cidades/regiões do Google (para a segmentação por local)
export async function geoSuggest(text) {
  const qy = String(text || '').trim().slice(0, 80);
  if (qy.length < 2) return [];
  const d = await call('POST', 'geoTargetConstants:suggest', { locale: 'pt-BR', countryCode: 'BR', locationNames: { names: [qy] } }, { login: '' });
  return (d.geoTargetConstantSuggestions || []).map((s) => s.geoTargetConstant).filter((g) => g && g.status !== 'REMOVAL_PLANNED')
    .slice(0, 8).map((g) => ({ id: String(g.id || g.resourceName.split('/')[1]), name: g.canonicalName || g.name, type: g.targetType }));
}

const lines = (v, max, n) => String(Array.isArray(v) ? v.join('\n') : v || '').split(/\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, n);
// Valida tudo antes de mandar ao Google: limites de caracteres e normas (CFP + política de saúde do Google)
export function validateCampaign(b) {
  const name = String(b.name || '').trim().slice(0, 120);
  if (name.length < 3) throw new Error('Dê um nome à campanha.');
  const headlines = lines(b.headlines, 30, 15); const descriptions = lines(b.descriptions, 90, 4);
  const keywords = lines(b.keywords, 80, 50).map((k) => k.replace(/[[\]"+]/g, '').toLowerCase()).filter(Boolean);
  const negatives = lines(b.negatives, 80, 50).map((k) => k.replace(/[[\]"+-]/g, '').toLowerCase()).filter(Boolean);
  const over = [...headlines.filter((h) => [...h].length > 30).map((h) => `título “${h}” passa de 30 caracteres`), ...descriptions.filter((h) => [...h].length > 90).map((h) => `descrição “${h}” passa de 90 caracteres`)];
  if (over.length) throw new Error(`Ajuste antes de criar: ${over.slice(0, 3).join('; ')}.`);
  // normas: clínica = CFP + saúde do Google; Mentez (software) = nenhuma regra de saúde; Bem-Estar Mental = só promessa de cura e condição de saúde de quem lê
  const risksOf = (t) => { const r = Gads.adRisks(t); const b = brandOf(); return b === 'mentez' ? [] : b === 'bem' ? r.filter((l) => /cura|condição de saúde/.test(l)) : r; };
  const risky = [...headlines, ...descriptions].map((t) => [t, risksOf(t)]).filter(([, r]) => r.length);
  if (risky.length) throw new Error(`Texto fora das normas: “${risky[0][0]}” (${risky[0][1].join(', ')}). Ajuste e tente de novo.`);
  if (headlines.length < 3) throw new Error('São necessários pelo menos 3 títulos.');
  if (descriptions.length < 2) throw new Error('São necessárias pelo menos 2 descrições.');
  if (!keywords.length) throw new Error('Informe ao menos uma palavra-chave.');
  const geo = lines(b.geo, 20, 10).map(clean).filter(Boolean);
  if (!geo.length) throw new Error('Escolha ao menos uma cidade ou região.');
  let finalUrl; try { finalUrl = new URL(String(b.finalUrl || '')); } catch { throw new Error('Endereço da página de destino inválido.'); }
  if (finalUrl.protocol !== 'https:') throw new Error('A página de destino precisa começar com https://.');
  const path = (v) => String(v || '').replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 15);
  return { name, daily: budgetMicros(b.daily), headlines, descriptions, keywords, negatives, geo, finalUrl: finalUrl.toString(), path1: path(b.path1), path2: path(b.path1) ? path(b.path2) : '', bidding: b.bidding === 'conversoes' ? 'conversoes' : 'cliques' };
}
// Cria tudo de uma vez (orçamento, campanha pausada, locais, idioma, negativas, grupo, palavras-chave e anúncio).
// Se qualquer parte falhar, o Google desfaz o resto (operação atômica). A campanha nasce PAUSADA: a clínica revisa e ativa.
export async function createCampaign(b) {
  const v = validateCampaign(b);
  const cid = await cidOf();
  const R = (kind, n) => `customers/${cid}/${kind}/${n}`;
  const budget = R('campaignBudgets', -1); const camp = R('campaigns', -2); const group = R('adGroups', -3);
  const stamp = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const ops = [
    { campaignBudgetOperation: { create: { resourceName: budget, name: `${v.name} · orçamento ${stamp}`, amountMicros: String(v.daily), deliveryMethod: 'STANDARD', explicitlyShared: false } } },
    { campaignOperation: { create: {
      resourceName: camp, name: v.name, status: 'PAUSED', advertisingChannelType: 'SEARCH', campaignBudget: budget,
      ...(v.bidding === 'conversoes' ? { maximizeConversions: {} } : { targetSpend: {} }),
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
      geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' },
      finalUrlSuffix: Gads.SUFFIX, containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
    } } },
    ...v.geo.map((g) => ({ campaignCriterionOperation: { create: { campaign: camp, location: { geoTargetConstant: `geoTargetConstants/${g}` } } } })),
    { campaignCriterionOperation: { create: { campaign: camp, language: { languageConstant: PT_BR } } } },
    ...v.negatives.map((k) => ({ campaignCriterionOperation: { create: { campaign: camp, negative: true, keyword: { text: k, matchType: 'PHRASE' } } } })),
    { adGroupOperation: { create: { resourceName: group, name: `${v.name} · grupo 1`, campaign: camp, status: 'ENABLED', type: 'SEARCH_STANDARD' } } },
    ...v.keywords.map((k) => ({ adGroupCriterionOperation: { create: { adGroup: group, status: 'ENABLED', keyword: { text: k, matchType: 'PHRASE' } } } })),
    { adGroupAdOperation: { create: { adGroup: group, status: 'ENABLED', ad: { finalUrls: [v.finalUrl], responsiveSearchAd: { headlines: v.headlines.map((text) => ({ text })), descriptions: v.descriptions.map((text) => ({ text })), ...(v.path1 ? { path1: v.path1 } : {}), ...(v.path2 ? { path2: v.path2 } : {}) } } } } },
  ];
  let d;
  for (let i = 0; ; i++) {
    try { d = await call('POST', `customers/${cid}/googleAds:mutate`, { mutateOperations: ops }); break; }
    catch (e) { if (i >= 5 || !exempt(ops, e.errs)) throw e; }
  }
  const res = (d.mutateOperationResponses || []).find((x) => x.campaignResult)?.campaignResult?.resourceName || '';
  const id = res.split('/').pop();
  // o número da campanha ganha nome nos relatórios de origem (Etapa 1)
  if (id) await nameCampaign(id, v.name).catch(() => {});
  return { id, name: v.name };
}

// Marcação automática (gclid) na conta: liga se estiver desligada. Devolve true quando ligou agora.
export async function ensureAutoTagging() {
  const cid = await cidOf();
  const [r] = await search('SELECT customer.auto_tagging_enabled FROM customer LIMIT 1');
  if (r?.customer?.autoTaggingEnabled) return false;
  await call('POST', `customers/${cid}:mutate`, { operation: { update: { resourceName: `customers/${cid}`, autoTaggingEnabled: true }, updateMask: 'auto_tagging_enabled' } });
  return true;
}

// Políticas que o Google deixa “pedir exceção” (ex.: Saúde em publicidade personalizada, comum em psicologia):
// marca a isenção na operação que gerou o aviso e reenvia. Se algum aviso não aceitar exceção, devolve false.
function exempt(ops, errs) {
  const pol = (errs || []).filter((e) => e.details?.policyViolationDetails || e.details?.policyFindingDetails);
  if (!pol.length || pol.length !== (errs || []).length) return false;
  for (const e of pol) {
    const idx = (e.location?.fieldPathElements || []).find((f) => /mutate_operations/.test(f.fieldName))?.index;
    const op = ops[Number(idx)]; if (!op) return false;
    const v = e.details.policyViolationDetails;
    if (v) {
      if (!v.isExemptible || !v.key) return false;
      const o = op.adGroupCriterionOperation; if (!o) {
        const a = op.adGroupAdOperation || op.adOperation; if (!a) return false;
        a.policyValidationParameter = { ...(a.policyValidationParameter || {}), exemptPolicyViolationKeys: [...(a.policyValidationParameter?.exemptPolicyViolationKeys || []), v.key] };
        continue;
      }
      o.exemptPolicyViolationKeys = [...(o.exemptPolicyViolationKeys || []), v.key];
    } else {
      const o = op.adGroupAdOperation || op.adOperation; if (!o) return false;
      const topics = (e.details.policyFindingDetails.policyTopicEntries || []).filter((t) => t.type !== 'PROHIBITED').map((t) => t.topic);
      if (!topics.length) return false;
      o.policyValidationParameter = { ignorablePolicyTopics: [...new Set([...(o.policyValidationParameter?.ignorablePolicyTopics || []), ...topics])] };
    }
  }
  return true;
}

// ---------- editar campanha: lê tudo e grava as diferenças numa operação só (se algo falhar, nada muda) ----------
export async function campaignDetail(id) {
  const cmp = clean(id); if (!cmp) throw new Error('Campanha inválida.');
  const [c] = await search(`SELECT campaign.id, campaign.name, campaign.status, campaign.bidding_strategy_type, campaign_budget.amount_micros FROM campaign WHERE campaign.id = ${cmp}`);
  if (!c) throw new Error('Campanha não encontrada.');
  const crit = await search(`SELECT campaign_criterion.resource_name, campaign_criterion.type, campaign_criterion.negative, campaign_criterion.location.geo_target_constant, campaign_criterion.keyword.text FROM campaign_criterion WHERE campaign.id = ${cmp} AND campaign_criterion.status != 'REMOVED'`);
  const groups = await search(`SELECT ad_group.id, ad_group.resource_name, ad_group.status FROM ad_group WHERE campaign.id = ${cmp} AND ad_group.status != 'REMOVED'`);
  const kws = await search(`SELECT ad_group.id, ad_group_criterion.resource_name, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.status FROM ad_group_criterion WHERE campaign.id = ${cmp} AND ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.negative = FALSE AND ad_group_criterion.status != 'REMOVED'`);
  const ads = await search(`SELECT ad_group.id, ad_group_ad.ad.id, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ad_group_ad.ad.responsive_search_ad.path1, ad_group_ad.ad.responsive_search_ad.path2, ad_group_ad.status, ad_group_ad.policy_summary.approval_status FROM ad_group_ad WHERE campaign.id = ${cmp} AND ad_group_ad.status != 'REMOVED' AND ad_group_ad.ad.type = 'RESPONSIVE_SEARCH_AD'`);
  const locs = crit.filter((x) => x.campaignCriterion?.type === 'LOCATION' && !x.campaignCriterion.negative).map((x) => ({ res: x.campaignCriterion.resourceName, geo: String(x.campaignCriterion.location?.geoTargetConstant || '').split('/').pop() })).filter((x) => x.geo);
  let names = new Map();
  if (locs.length) {
    const g = await search(`SELECT geo_target_constant.id, geo_target_constant.canonical_name FROM geo_target_constant WHERE geo_target_constant.resource_name IN (${locs.map((x) => `'geoTargetConstants/${x.geo}'`).join(', ')})`).catch(() => []);
    names = new Map(g.map((r) => [String(r.geoTargetConstant?.id), String(r.geoTargetConstant?.canonicalName || '').split(',').slice(0, 2).join(',')]));
  }
  const ad = ads[0]?.adGroupAd; const rsa = ad?.ad?.responsiveSearchAd || {};
  const kwOk = (k) => k.adGroupCriterion?.keyword?.text;
  return {
    id: cmp, name: c.campaign.name, status: c.campaign.status, bidding: c.campaign.biddingStrategyType, daily: micros(c.campaignBudget?.amountMicros),
    // só dá para editar aqui a campanha com 1 grupo de anúncios e 1 anúncio responsivo (o formato que o Mentez cria)
    editable: groups.length === 1 && ads.length <= 1, groups: groups.length, ads: ads.length,
    group: groups[0]?.adGroup?.resourceName || '', adRes: ad?.ad?.id ? `customers/${await cidOf()}/ads/${ad.ad.id}` : '', approval: ad?.policySummary?.approvalStatus || '',
    finalUrl: ad?.ad?.finalUrls?.[0] || '', path1: rsa.path1 || '', path2: rsa.path2 || '',
    headlines: (rsa.headlines || []).map((h) => h.text), descriptions: (rsa.descriptions || []).map((h) => h.text),
    keywords: kws.filter(kwOk).map((k) => ({ res: k.adGroupCriterion.resourceName, text: k.adGroupCriterion.keyword.text, match: k.adGroupCriterion.keyword.matchType, status: k.adGroupCriterion.status })),
    negatives: crit.filter((x) => x.campaignCriterion?.type === 'KEYWORD' && x.campaignCriterion.negative).map((x) => ({ res: x.campaignCriterion.resourceName, text: x.campaignCriterion.keyword?.text || '' })),
    geo: locs.map((x) => ({ ...x, name: names.get(x.geo) || `Local ${x.geo}` })),
  };
}
export async function updateCampaign(id, b) {
  const cur = await campaignDetail(id);
  if (!cur.editable) throw new Error('Esta campanha tem mais de um grupo de anúncios ou anúncio: edite no Google Ads.');
  const v = validateCampaign(b);
  const cid = await cidOf(); const camp = `customers/${cid}/campaigns/${cur.id}`;
  const low = (t) => t.toLowerCase().trim();
  const ops = [];
  if (v.name !== cur.name) ops.push({ campaignOperation: { update: { resourceName: camp, name: v.name }, updateMask: 'name' } });
  // anúncio: atualiza no lugar (mantém o histórico); sem anúncio, cria
  const rsa = { headlines: v.headlines.map((text) => ({ text })), descriptions: v.descriptions.map((text) => ({ text })), path1: v.path1 || '', path2: v.path2 || '' };
  const sameAd = cur.adRes && JSON.stringify([cur.headlines, cur.descriptions, cur.finalUrl, cur.path1, cur.path2]) === JSON.stringify([v.headlines, v.descriptions, v.finalUrl, v.path1, v.path2]);
  if (cur.adRes && !sameAd) ops.push({ adOperation: { update: { resourceName: cur.adRes, finalUrls: [v.finalUrl], responsiveSearchAd: rsa }, updateMask: 'final_urls,responsive_search_ad.headlines,responsive_search_ad.descriptions,responsive_search_ad.path1,responsive_search_ad.path2' } });
  if (!cur.adRes) ops.push({ adGroupAdOperation: { create: { adGroup: cur.group, status: 'ENABLED', ad: { finalUrls: [v.finalUrl], responsiveSearchAd: rsa } } } });
  // palavras-chave, negativas e locais: só as diferenças
  const kwNew = new Set(v.keywords.map(low)); const kwOld = new Map(cur.keywords.map((k) => [low(k.text), k]));
  for (const [t, k] of kwOld) if (!kwNew.has(t)) ops.push({ adGroupCriterionOperation: { remove: k.res } });
  for (const t of kwNew) if (!kwOld.has(t)) ops.push({ adGroupCriterionOperation: { create: { adGroup: cur.group, status: 'ENABLED', keyword: { text: t, matchType: 'PHRASE' } } } });
  const ngNew = new Set(v.negatives.map(low)); const ngOld = new Map(cur.negatives.map((k) => [low(k.text), k]));
  for (const [t, k] of ngOld) if (!ngNew.has(t)) ops.push({ campaignCriterionOperation: { remove: k.res } });
  for (const t of ngNew) if (!ngOld.has(t)) ops.push({ campaignCriterionOperation: { create: { campaign: camp, negative: true, keyword: { text: t, matchType: 'PHRASE' } } } });
  const geoNew = new Set(v.geo); const geoOld = new Map(cur.geo.map((g) => [g.geo, g]));
  for (const [g, x] of geoOld) if (!geoNew.has(g)) ops.push({ campaignCriterionOperation: { remove: x.res } });
  for (const g of geoNew) if (!geoOld.has(g)) ops.push({ campaignCriterionOperation: { create: { campaign: camp, location: { geoTargetConstant: `geoTargetConstants/${g}` } } } });
  if (!cur.group && ops.some((o) => o.adGroupCriterionOperation?.create || o.adGroupAdOperation)) throw new Error('A campanha não tem grupo de anúncios: edite no Google Ads.');
  for (let i = 0; ops.length; i++) {
    try { await call('POST', `customers/${cid}/googleAds:mutate`, { mutateOperations: ops }); break; }
    catch (e) { if (i >= 5 || !exempt(ops, e.errs)) throw e; }
  }
  if (Math.round(v.daily / 1e4) !== Math.round(cur.daily * 100)) await setBudget(cur.id, v.daily / 1e6);
  if (v.name !== cur.name) await nameCampaign(cur.id, v.name).catch(() => {});
  return { id: cur.id, name: v.name, changes: ops.length + (Math.round(v.daily / 1e4) !== Math.round(cur.daily * 100) ? 1 : 0) };
}

// ---------- desempenho: métricas por campanha, palavra-chave, termo pesquisado e texto do anúncio ----------
const dateOf = (days) => { const d = [7, 30, 90].includes(Number(days)) ? Number(days) : 30; return d === 7 ? 'segments.date DURING LAST_7_DAYS' : d === 30 ? 'segments.date DURING LAST_30_DAYS' : `segments.date BETWEEN '${ymd(-89)}' AND '${ymd(0)}'`; };
const num = (v) => Number(v || 0);
export async function performance(days = 30) {
  const date = dateOf(days);
  const safe = (p) => p.catch((e) => { console.error('Google Ads desempenho:', e.message); return null; });
  const [camps, is, kws, terms, assets] = await Promise.all([
    campaigns(days),
    safe(search(`SELECT campaign.id, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share FROM campaign WHERE campaign.status != 'REMOVED' AND campaign.advertising_channel_type = 'SEARCH' AND ${date}`)),
    safe(search(`SELECT campaign.id, campaign.name, ad_group_criterion.resource_name, ad_group_criterion.keyword.text, ad_group_criterion.status, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM keyword_view WHERE campaign.status != 'REMOVED' AND ad_group_criterion.status != 'REMOVED' AND ${date}`)),
    safe(search(`SELECT campaign.id, campaign.name, search_term_view.search_term, search_term_view.status, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE ${date} ORDER BY metrics.cost_micros DESC LIMIT 60`)),
    safe(search(`SELECT campaign.id, ad_group_ad_asset_view.field_type, ad_group_ad_asset_view.performance_label, asset.text_asset.text FROM ad_group_ad_asset_view WHERE ad_group_ad_asset_view.field_type IN ('HEADLINE', 'DESCRIPTION') AND campaign.status != 'REMOVED' AND ad_group_ad_asset_view.enabled = TRUE`)),
  ]);
  const share = new Map((is || []).map((r) => [String(r.campaign.id), { is: num(r.metrics?.searchImpressionShare), lostBudget: num(r.metrics?.searchBudgetLostImpressionShare), lostRank: num(r.metrics?.searchRankLostImpressionShare) }]));
  return {
    campaigns: camps.map((c) => ({ ...c, ...(share.get(c.id) || {}) })),
    keywords: (kws || []).map((r) => ({ campaign: String(r.campaign.id), campaignName: r.campaign.name, res: r.adGroupCriterion.resourceName, text: r.adGroupCriterion.keyword?.text || '', status: r.adGroupCriterion.status, impressions: num(r.metrics?.impressions), clicks: num(r.metrics?.clicks), cost: micros(r.metrics?.costMicros), conversions: num(r.metrics?.conversions) })),
    terms: (terms || []).map((r) => ({ campaign: String(r.campaign.id), campaignName: r.campaign.name, term: r.searchTermView?.searchTerm || '', status: r.searchTermView?.status || '', impressions: num(r.metrics?.impressions), clicks: num(r.metrics?.clicks), cost: micros(r.metrics?.costMicros), conversions: num(r.metrics?.conversions) })),
    assets: (assets || []).map((r) => ({ campaign: String(r.campaign.id), field: r.adGroupAdAssetView?.fieldType, label: r.adGroupAdAssetView?.performanceLabel || '', text: r.asset?.textAsset?.text || '' })).filter((a) => a.text),
    partial: [is, kws, terms].some((x) => x === null),
  };
}
export async function pauseKeyword(res) {
  const cid = await cidOf();
  if (!new RegExp(`^customers/${cid}/adGroupCriteria/\\d+~\\d+$`).test(String(res))) throw new Error('Palavra-chave inválida.');
  await call('POST', `customers/${cid}/adGroupCriteria:mutate`, { operations: [{ update: { resourceName: res, status: 'PAUSED' }, updateMask: 'status' }] });
}
export async function addNegative(campaignId, text) {
  const cid = await cidOf(); const t = String(text || '').replace(/[[\]"+-]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80);
  if (!t || !clean(campaignId)) throw new Error('Termo inválido.');
  await call('POST', `customers/${cid}/campaignCriteria:mutate`, { operations: [{ create: { campaign: `customers/${cid}/campaigns/${clean(campaignId)}`, negative: true, keyword: { text: t, matchType: 'PHRASE' } } }] });
  return t;
}

// ---------- conversões automáticas: cria as 3 ações no Google Ads e preenche a Etapa 1 ----------
const CONV_DEF = {
  wa: { name: 'Mentez · Clique no WhatsApp', category: 'CONTACT' },
  form: { name: 'Mentez · Formulário enviado', category: 'SUBMIT_LEAD_FORM' },
  book: { name: 'Mentez · Agendamento on-line', category: 'BOOK_APPOINTMENT' },
};
export async function setupConversions() {
  const cid = await cidOf();
  const names = Object.values(CONV_DEF).map((c) => `'${c.name}'`).join(', ');
  const find = () => search(`SELECT conversion_action.id, conversion_action.name, conversion_action.status, conversion_action.tag_snippets FROM conversion_action WHERE conversion_action.name IN (${names})`);
  let have = await find();
  const missing = Object.values(CONV_DEF).filter((c) => !have.some((r) => r.conversionAction?.name === c.name && r.conversionAction.status !== 'REMOVED'));
  if (missing.length) {
    await call('POST', `customers/${cid}/conversionActions:mutate`, { operations: missing.map((c) => ({ create: {
      name: c.name, type: 'WEBPAGE', category: c.category, status: 'ENABLED', countingType: 'ONE_PER_CLICK',
      valueSettings: { alwaysUseDefaultValue: true, defaultValue: 0 }, clickThroughLookbackWindowDays: 30,
    } })) });
    have = await find();
  }
  let tagId = ''; const conv = {};
  for (const [k, c] of Object.entries(CONV_DEF)) {
    const r = have.find((x) => x.conversionAction?.name === c.name);
    const snip = (r?.conversionAction?.tagSnippets || []).map((s) => `${s.eventSnippet || ''} ${s.globalSiteTag || ''}`).join(' ');
    const m = /send_to['"]?\s*:\s*['"](AW-\d+)\/([A-Za-z0-9_-]+)['"]/.exec(snip);
    if (m) { tagId = m[1]; conv[k] = m[2]; }
  }
  if (!tagId) throw new Error('O Google criou as conversões, mas não devolveu o código da tag. Tente de novo em alguns minutos.');
  const cur = await Gads.config();
  await Gads.saveConfig({ tagId, conv_wa: conv.wa || cur.conv.wa, conv_form: conv.form || cur.conv.form, conv_book: conv.book || cur.conv.book, names: Object.entries(cur.names).map(([a, b2]) => `${a} = ${b2}`).join('\n') });
  return { tagId, conv };
}

// ---------- painel completo (Painel da Mentez; também serve às clínicas) ----------
// Índice de qualidade de cada palavra-chave (1 a 10) e os 3 componentes: CTR esperada, anúncio e página de destino
export async function quality() {
  const rows = await search("SELECT campaign.id, campaign.name, ad_group_criterion.resource_name, ad_group_criterion.keyword.text, ad_group_criterion.status, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score, ad_group_criterion.quality_info.search_predicted_ctr FROM ad_group_criterion WHERE ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.negative = FALSE AND ad_group_criterion.status != 'REMOVED' AND campaign.status != 'REMOVED'");
  return rows.filter((r) => r.adGroupCriterion?.keyword?.text).map((r) => { const q = r.adGroupCriterion.qualityInfo || {}; return {
    campaign: String(r.campaign.id), campaignName: r.campaign.name, res: r.adGroupCriterion.resourceName, text: r.adGroupCriterion.keyword.text, status: r.adGroupCriterion.status,
    qs: q.qualityScore != null ? Number(q.qualityScore) : null, ad: q.creativeQualityScore || '', lp: q.postClickQualityScore || '', ctr: q.searchPredictedCtr || '',
  }; });
}
// Gasto do mês corrente por campanha
export async function monthSpend() {
  const rows = await search("SELECT campaign.id, metrics.cost_micros FROM campaign WHERE campaign.status != 'REMOVED' AND segments.date DURING THIS_MONTH");
  const m = new Map(); for (const r of rows) { const k = String(r.campaign.id); m.set(k, (m.get(k) || 0) + micros(r.metrics?.costMicros)); }
  return m;
}
// Custo e cliques da conta por mês ('AAAA-MM'), dos últimos n meses
export async function costByMonth(n = 6) {
  const d = new Date(Date.now() - 3 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - (n - 1));
  const rows = await search(`SELECT segments.month, metrics.cost_micros, metrics.clicks FROM customer WHERE segments.date BETWEEN '${d.toISOString().slice(0, 10)}' AND '${ymd(0)}'`);
  const m = new Map(); for (const r of rows) { const k = String(r.segments?.month || '').slice(0, 7); const o = m.get(k) || { cost: 0, clicks: 0 }; o.cost += micros(r.metrics?.costMicros); o.clicks += Number(r.metrics?.clicks || 0); m.set(k, o); }
  return m;
}

// ---------- Performance Max e vídeo no YouTube (Demand Gen) ----------
// A API do Google Ads não cria campanhas do tipo “Vídeo”; o vídeo no YouTube é feito com Demand Gen + anúncio
// de vídeo responsivo (aparece no YouTube in-stream, Feed e Shorts, e também no Discover e no Gmail).
// Tudo vai em uma única chamada: se o Google recusar algo, nada é criado.
export const youtubeId = (u) => { const s = String(u || '').trim(); const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(s) || /^([\w-]{11})$/.exec(s); return m ? m[1] : ''; };
export function validateRich(b, kind) {
  const video = kind === 'video';
  const name = String(b.name || '').trim().slice(0, 120);
  if (name.length < 3) throw new Error('Dê um nome à campanha.');
  const H = video ? 40 : 30;
  const headlines = lines(b.headlines, 200, video ? 5 : 15); const longHeadlines = lines(b.longHeadlines, 200, 5); const descriptions = lines(b.descriptions, 200, 5);
  const businessName = String(b.businessName || '').replace(/\s+/g, ' ').trim();
  const over = [...headlines.filter((h) => [...h].length > H).map((h) => `título “${h}” passa de ${H} caracteres`), ...longHeadlines.filter((h) => [...h].length > 90).map((h) => `título longo “${h}” passa de 90 caracteres`), ...descriptions.filter((h) => [...h].length > 90).map((h) => `descrição “${h}” passa de 90 caracteres`)];
  if ([...businessName].length > 25) over.push('nome da empresa passa de 25 caracteres');
  if (over.length) throw new Error(`Ajuste antes de criar: ${over.slice(0, 3).join('; ')}.`);
  if (headlines.length < (video ? 1 : 3)) throw new Error(video ? 'Escreva ao menos 1 título.' : 'São necessários pelo menos 3 títulos.');
  if (!longHeadlines.length) throw new Error('Escreva ao menos 1 título longo.');
  if (descriptions.length < (video ? 1 : 2)) throw new Error(video ? 'Escreva ao menos 1 descrição.' : 'São necessárias pelo menos 2 descrições.');
  if (!video && !descriptions.some((d) => [...d].length <= 60)) throw new Error('Pelo menos uma descrição precisa ter até 60 caracteres (regra do Performance Max).');
  if (!businessName) throw new Error('Informe o nome da empresa (até 25 caracteres).');
  const risksOf = (t) => { const r = Gads.adRisks(t); const br = brandOf(); return br === 'mentez' ? [] : br === 'bem' ? r.filter((l) => /cura|condição de saúde/.test(l)) : r; };
  const risky = [...headlines, ...longHeadlines, ...descriptions].map((t) => [t, risksOf(t)]).filter(([, r]) => r.length);
  if (risky.length) throw new Error(`Texto fora das normas: “${risky[0][0]}” (${risky[0][1].join(', ')}). Ajuste e tente de novo.`);
  const geo = lines(b.geo, 20, 10).map(clean).filter(Boolean);
  if (!geo.length) throw new Error('Escolha ao menos uma cidade ou região.');
  let finalUrl; try { finalUrl = new URL(String(b.finalUrl || '')); } catch { throw new Error('Endereço da página de destino inválido.'); }
  if (finalUrl.protocol !== 'https:') throw new Error('A página de destino precisa começar com https://.');
  const vid = youtubeId(b.video);
  if (video && !vid) throw new Error('Cole o link do vídeo no YouTube (ex.: https://youtu.be/abc123XYZ90). O vídeo precisa estar público ou não listado.');
  if (!video && String(b.video || '').trim() && !vid) throw new Error('Link do YouTube inválido.');
  return { name, daily: budgetMicros(b.daily), headlines, longHeadlines, descriptions, businessName, geo, finalUrl: finalUrl.toString(), video: vid, bidding: b.bidding === 'valor' ? 'valor' : b.bidding === 'cliques' ? 'cliques' : 'conversoes' };
}
// imgs: { landscape: [Buffer], square: [Buffer], logo: [Buffer] } (já no tamanho certo)
export async function createRich(kind, b, imgs = {}) {
  const v = validateRich(b, kind); const video = kind === 'video';
  const land = imgs.landscape || []; const sq = imgs.square || []; const logo = imgs.logo || [];
  if (!video && (!land.length || !sq.length)) throw new Error('Escolha ao menos uma imagem (o sistema gera as versões horizontal e quadrada).');
  if (!logo.length) throw new Error('Escolha o logotipo.');
  const cid = await cidOf();
  let n = 0; const tmp = (k) => `customers/${cid}/${k}/${-(++n)}`;
  const stamp = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const budget = tmp('campaignBudgets'); const camp = tmp('campaigns');
  const ops = [
    { campaignBudgetOperation: { create: { resourceName: budget, name: `${v.name} · orçamento ${stamp}`, amountMicros: String(v.daily), deliveryMethod: 'STANDARD', explicitlyShared: false } } },
    { campaignOperation: { create: {
      resourceName: camp, name: v.name, status: 'PAUSED', advertisingChannelType: video ? 'DEMAND_GEN' : 'PERFORMANCE_MAX', campaignBudget: budget,
      ...(v.bidding === 'valor' && !video ? { maximizeConversionValue: {} } : v.bidding === 'cliques' && video ? { targetSpend: {} } : { maximizeConversions: {} }),
      ...(video ? {} : { brandGuidelinesEnabled: false }),
      finalUrlSuffix: Gads.SUFFIX, containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
    } } },
    ...v.geo.map((g) => ({ campaignCriterionOperation: { create: { campaign: camp, location: { geoTargetConstant: `geoTargetConstants/${g}` } } } })),
    { campaignCriterionOperation: { create: { campaign: camp, language: { languageConstant: PT_BR } } } },
  ];
  const asset = (body) => { const r = tmp('assets'); ops.push({ assetOperation: { create: { resourceName: r, ...body } } }); return r; };
  const text = (t) => asset({ textAsset: { text: t } });
  const image = (buf, label) => asset({ name: `${v.name} · ${label} · ${stamp} · ${n}`, type: 'IMAGE', imageAsset: { data: buf.toString('base64') } });
  const yt = v.video ? asset({ name: `${v.name} · vídeo ${v.video} · ${stamp}`, type: 'YOUTUBE_VIDEO', youtubeVideoAsset: { youtubeVideoId: v.video } }) : null;
  const logos = logo.slice(0, 5).map((x) => image(x, 'logotipo'));
  if (video) {
    const group = tmp('adGroups');
    ops.push({ adGroupOperation: { create: { resourceName: group, name: `${v.name} · grupo 1`, campaign: camp, status: 'ENABLED' } } });
    ops.push({ adGroupAdOperation: { create: { adGroup: group, status: 'ENABLED', ad: { name: `${v.name} · vídeo`, finalUrls: [v.finalUrl], demandGenVideoResponsiveAd: {
      headlines: v.headlines.map((t) => ({ text: t })), longHeadlines: v.longHeadlines.map((t) => ({ text: t })), descriptions: v.descriptions.map((t) => ({ text: t })),
      videos: [{ asset: yt }], logoImages: logos.map((a) => ({ asset: a })), businessName: { text: v.businessName },
    } } } } });
  } else {
    const links = [
      ...v.headlines.map((t) => [text(t), 'HEADLINE']), ...v.longHeadlines.map((t) => [text(t), 'LONG_HEADLINE']), ...v.descriptions.map((t) => [text(t), 'DESCRIPTION']),
      [text(v.businessName), 'BUSINESS_NAME'], ...land.slice(0, 20).map((x) => [image(x, 'horizontal'), 'MARKETING_IMAGE']), ...sq.slice(0, 20).map((x) => [image(x, 'quadrada'), 'SQUARE_MARKETING_IMAGE']),
      ...logos.map((a) => [a, 'LOGO']), ...(yt ? [[yt, 'YOUTUBE_VIDEO']] : []),
    ];
    const group = tmp('assetGroups');
    ops.push({ assetGroupOperation: { create: { resourceName: group, campaign: camp, name: `${v.name} · grupo 1`, finalUrls: [v.finalUrl], status: 'ENABLED' } } });
    for (const [a, fieldType] of links) ops.push({ assetGroupAssetOperation: { create: { assetGroup: group, asset: a, fieldType } } });
  }
  const d = await call('POST', `customers/${cid}/googleAds:mutate`, { mutateOperations: ops });
  const res = (d.mutateOperationResponses || []).find((x) => x.campaignResult)?.campaignResult?.resourceName || '';
  const id = res.split('/').pop();
  if (id) await nameCampaign(id, v.name).catch(() => {});
  return { id, name: v.name };
}
