// Anúncios no Google da própria Mentez (Painel → Anúncios no Google), uma conta por marca:
//  - mentez: anuncia o sistema para psicólogos e clínicas (site mentez.com.br e cadastro do teste grátis);
//  - bem: anuncia o portal Bem-Estar Mental (pacientes procurando psicólogo e profissionais criando perfil).
// Etapa 1: origem do clique (gclid/gbraid/wbraid e UTM) guardada no cadastro, e conversões importadas no Google
// pelo servidor (sem tag nas páginas): cadastro, 1º pagamento, 2ª mensalidade, perfil, destaque, contato e agendamento.
import crypto from 'node:crypto';
import * as T from './tenancy.js';
import * as GAA from './gadsapi.js';

export const BRANDS = GAA.BRANDS;
// Conversões de cada marca (nome no Google Ads, categoria, se entra na otimização dos lances)
export const CONVS = {
  mentez: {
    cadastro: { name: 'Mentez · Cadastro no teste grátis', category: 'SIGNUP', primary: true, label: 'Cadastro no teste grátis' },
    assinatura: { name: 'Mentez · Assinatura (1º pagamento)', category: 'PURCHASE', primary: true, label: 'Assinatura (1º pagamento)' },
    renovacao: { name: 'Mentez · 2ª mensalidade paga', category: 'PURCHASE', primary: false, label: '2ª mensalidade paga' },
  },
  bem: {
    perfil: { name: 'Bem-Estar · Cadastro de profissional', category: 'SIGNUP', primary: true, label: 'Profissional criou perfil' },
    destaque: { name: 'Bem-Estar · Destaque pago', category: 'PURCHASE', primary: true, label: 'Profissional assinou destaque' },
    whatsapp: { name: 'Bem-Estar · Paciente chamou no WhatsApp', category: 'CONTACT', primary: true, label: 'Paciente chamou no WhatsApp' },
    agendar: { name: 'Bem-Estar · Paciente foi agendar', category: 'BOOK_APPOINTMENT', primary: true, label: 'Paciente foi agendar' },
  },
};
export const CSTATUS = { pendente: ['agendada', 'Aguardando envio'], enviada: ['realizada', 'Enviada ao Google'], erro: ['falta', 'Recusada'], expirada: ['cancelada', 'Expirada'], sem_conta: ['cancelada', 'Sem conta conectada'] };

export async function migrate() {
  await T.pq(`CREATE TABLE IF NOT EXISTS plat_ads_conv (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, brand VARCHAR(10) NOT NULL, kind VARCHAR(16) NOT NULL, ref VARCHAR(80) NOT NULL,
    gclid VARCHAR(200) NULL, gbraid VARCHAR(200) NULL, wbraid VARCHAR(200) NULL, campaign VARCHAR(120) NULL,
    value DECIMAL(10,2) NOT NULL DEFAULT 0, pay_ref VARCHAR(60) NULL, conv_at DATETIME NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'pendente', tries INT NOT NULL DEFAULT 0, error VARCHAR(400) NULL, sent_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_conv (brand, kind, ref), INDEX (status), INDEX (brand, conv_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  for (const [tb, col, def] of [['tenants', 'ad_src', 'TEXT NULL'], ['tenants', 'first_paid_at', 'DATETIME NULL'], ['dir_profiles', 'ad_src', 'TEXT NULL']]) {
    if (!(await T.pone('SELECT 1 x FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [tb]))) continue;
    if (!(await T.pone('SELECT 1 x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [tb, col]))) await T.pq(`ALTER TABLE ${tb} ADD COLUMN ${col} ${def}`);
  }
}

// ---------- origem do clique ----------
const CLICK = ['gclid', 'gbraid', 'wbraid'];
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const okId = (v) => /^[A-Za-z0-9_-]{10,200}$/.test(String(v || '')) ? String(v) : '';
const okTxt = (v, n = 120) => String(v || '').replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, n);
// Lê a origem dos parâmetros de um endereço (anúncio do Google ou link com UTM). null quando não há nada.
export function fromQuery(q, landing = '') {
  const o = {}; for (const k of CLICK) { const v = okId(q?.[k]); if (v) o[k] = v; }
  for (const k of UTM) { const v = okTxt(q?.[k]); if (v) o[k.slice(4)] = v; }
  if (!Object.keys(o).length) return null;
  o.lp = okTxt(landing, 200); o.at = new Date().toISOString();
  return o;
}
export const hasClick = (o) => !!(o && (o.gclid || o.gbraid || o.wbraid));
export const encode = (o) => (o ? Buffer.from(JSON.stringify(o)).toString('base64url') : '');
export function decode(v) {
  try {
    const o = JSON.parse(Buffer.from(String(v || ''), 'base64url').toString()); if (!o || typeof o !== 'object') return null;
    const q = {}; for (const k of CLICK) q[k] = o[k]; for (const k of UTM) q[k] = o[k.slice(4)];
    const r = fromQuery(q, o.lp); if (r && o.at) r.at = String(o.at).slice(0, 30);
    return r;
  } catch { return null; }
}
export const parseSrc = (txt) => { try { return txt ? JSON.parse(txt) : null; } catch { return null; } };
// Cookie com a origem (90 dias, o prazo máximo das conversões importadas). Novo clique em anúncio substitui o anterior.
export const COOKIE_DAYS = 90;
export const cookie = (name, o, req) => `${name}=${encode(o)}; Path=/; Max-Age=${COOKIE_DAYS * 86400}; HttpOnly; SameSite=Lax${req?.secure || req?.get?.('x-forwarded-proto') === 'https' || process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
// Decide qual origem fica: um clique em anúncio sempre substitui; UTM sem clique só entra se não havia nada.
export const pick = (fresh, old) => (fresh && (hasClick(fresh) || !old) ? fresh : old || null);

// ---------- fila de conversões ----------
async function enqueue(brand, kind, ref, src, { value = 0, payRef = null } = {}) {
  if (!hasClick(src) || !CONVS[brand]?.[kind]) return false;
  const r = await T.pq('INSERT IGNORE INTO plat_ads_conv (brand, kind, ref, gclid, gbraid, wbraid, campaign, value, pay_ref, conv_at) VALUES (?,?,?,?,?,?,?,?,?,NOW())',
    [brand, kind, String(ref).slice(0, 80), src.gclid || null, src.gbraid || null, src.wbraid || null, okTxt(((await configOf(brand).catch(() => ({}))).names || {})[src.campaign] || src.campaign) || null, Math.max(0, Number(value) || 0), payRef ? String(payRef).slice(0, 60) : null]);
  return !!r?.affectedRows;
}
// Mentez: cadastro no teste grátis
export async function onSignup(tenantId, src) {
  if (!src) return;
  await T.pq('UPDATE tenants SET ad_src = ? WHERE id = ?', [JSON.stringify(src), tenantId]);
  await enqueue('mentez', 'cadastro', tenantId, src);
}
// Mentez: mensalidade paga → 1º pagamento (assinatura) e 2ª mensalidade (renovação). payRef evita contar o mesmo pagamento duas vezes.
export async function onTenantPaid(tenantId, payRef, value) {
  await T.pq('UPDATE tenants SET first_paid_at = COALESCE(first_paid_at, NOW()) WHERE id = ?', [tenantId]);
  const t = await T.pone('SELECT ad_src FROM tenants WHERE id = ?', [tenantId]); const src = parseSrc(t?.ad_src);
  if (!hasClick(src)) return;
  const first = await T.pone("SELECT pay_ref FROM plat_ads_conv WHERE brand = 'mentez' AND kind = 'assinatura' AND ref = ?", [String(tenantId)]);
  if (!first) { await enqueue('mentez', 'assinatura', tenantId, src, { value, payRef }); return; }
  if (payRef && first.pay_ref && String(payRef) !== first.pay_ref) await enqueue('mentez', 'renovacao', tenantId, src, { value, payRef });
}
// Bem-Estar Mental: profissional criou perfil / assinou destaque
export async function onBemProfile(profileId, src) {
  if (!src) return;
  await T.pq('UPDATE dir_profiles SET ad_src = ? WHERE id = ?', [JSON.stringify(src), profileId]);
  await enqueue('bem', 'perfil', profileId, src);
}
export async function onBemPaid(profileId, payRef, value) {
  const p = await T.pone('SELECT ad_src FROM dir_profiles WHERE id = ?', [profileId]).catch(() => null);
  await enqueue('bem', 'destaque', profileId, parseSrc(p?.ad_src), { value, payRef });
}
// Bem-Estar Mental: paciente vindo de anúncio clicou em WhatsApp ou agendar (uma por perfil, clique e dia)
export async function onBemContact(kind, profileId, src) {
  if (!hasClick(src) || !['whatsapp', 'agendar'].includes(kind)) return;
  const id = crypto.createHash('sha256').update(src.gclid || src.gbraid || src.wbraid).digest('hex').slice(0, 16);
  await enqueue('bem', kind, `${profileId}:${id}:${new Date().toISOString().slice(0, 10)}`, src);
}

// ---------- conta, conversões e envio ----------
export const configOf = (brand) => GAA.asPlatform(brand, () => GAA.config());
export async function setupConversions(brand) {
  return GAA.asPlatform(brand, async () => {
    const cid = await GAA.cidOf(); const defs = CONVS[brand];
    const names = Object.values(defs).map((c) => `'${c.name.replace(/'/g, "\\'")}'`).join(', ');
    const find = () => GAA.search(`SELECT conversion_action.id, conversion_action.name, conversion_action.status FROM conversion_action WHERE conversion_action.name IN (${names})`);
    let have = await find();
    const missing = Object.values(defs).filter((c) => !have.some((r) => r.conversionAction?.name === c.name && r.conversionAction.status !== 'REMOVED'));
    if (missing.length) {
      await GAA.call('POST', `customers/${cid}/conversionActions:mutate`, { operations: missing.map((c) => ({ create: {
        name: c.name, type: 'UPLOAD_CLICKS', category: c.category, status: 'ENABLED', countingType: 'ONE_PER_CLICK', primaryForGoal: c.primary,
        valueSettings: { defaultValue: 0, defaultCurrencyCode: 'BRL', alwaysUseDefaultValue: false }, clickThroughLookbackWindowDays: 90,
      } })) });
      have = await find();
    }
    const conv = {};
    for (const [k, c] of Object.entries(defs)) { const r = have.find((x) => x.conversionAction?.name === c.name && x.conversionAction.status !== 'REMOVED'); if (r) conv[k] = String(r.conversionAction.id); }
    const tagging = await GAA.ensureAutoTagging().catch(() => null);
    await GAA.saveConfig({ conv, convAt: new Date().toISOString() });
    return { conv, created: missing.length, tagging };
  });
}
// Erros que não adianta repetir (o clique não é desta conta, é antigo demais etc.)
const FINAL = /UNPARSEABLE_GCLID|INVALID_GCLID|EXPIRED_EVENT|CONVERSION_PRECEDES_EVENT|CLICK_NOT_FOUND|INVALID_CONVERSION_ACTION|UNAUTHORIZED_CUSTOMER|DUPLICATE|CLICK_CONVERSION_ALREADY_EXISTS|ORDER_ID_ALREADY_IN_USE|TOO_RECENT_EVENT|GBRAID_WBRAID_BOTH_SET|CUSTOMER_NOT_ACCEPTED/;
const ERRS_PT = { CLICK_NOT_FOUND: 'o Google não encontrou o clique nesta conta', EXPIRED_EVENT: 'clique com mais de 90 dias', CONVERSION_PRECEDES_EVENT: 'conversão anterior ao clique', UNPARSEABLE_GCLID: 'identificador de clique inválido', INVALID_GCLID: 'identificador de clique inválido', CLICK_CONVERSION_ALREADY_EXISTS: 'já enviada antes', ORDER_ID_ALREADY_IN_USE: 'já enviada antes', TOO_RECENT_CONVERSION_ACTION: 'conversão criada há pouco no Google (tenta de novo em algumas horas)', TOO_RECENT_EVENT: 'clique recente demais' };
// o banco guarda a hora de Brasília (time_zone -03:00, datas como texto)
const brDT = (d) => `${String(d).slice(0, 19)}-03:00`;
export async function upload(brand) {
  return GAA.asPlatform(brand, async () => {
    const c = await GAA.config();
    if (!GAA.connected(c) || !c.customerId || !c.conv) return { skipped: true };
    // cliques com mais de 90 dias não entram mais no Google
    await T.pq("UPDATE plat_ads_conv SET status = 'expirada' WHERE brand = ? AND status IN ('pendente','sem_conta') AND conv_at < NOW() - INTERVAL 89 DAY", [brand]);
    await T.pq("UPDATE plat_ads_conv SET status = 'pendente' WHERE brand = ? AND status = 'sem_conta'", [brand]);
    const rows = await T.pq("SELECT * FROM plat_ads_conv WHERE brand = ? AND status = 'pendente' ORDER BY id LIMIT 500", [brand]);
    const cid = await GAA.cidOf(); let sent = 0; let failed = 0;
    for (let i = 0; i < rows.length; i += 100) {
      const part = rows.slice(i, i + 100).filter((r) => c.conv[r.kind]);
      if (!part.length) continue;
      const conversions = part.map((r) => ({
        ...(r.gclid ? { gclid: r.gclid } : r.gbraid ? { gbraid: r.gbraid } : { wbraid: r.wbraid }),
        conversionAction: `customers/${cid}/conversionActions/${c.conv[r.kind]}`, conversionDateTime: brDT(r.conv_at),
        conversionValue: Number(r.value) || 0, currencyCode: 'BRL', orderId: `${r.kind}-${r.ref}`.slice(0, 64),
      }));
      let d;
      try { d = await GAA.call('POST', `customers/${cid}:uploadClickConversions`, { conversions, partialFailure: true }); }
      catch (e) { await T.pq(`UPDATE plat_ads_conv SET tries = tries + 1, error = ? WHERE id IN (${part.map(() => '?').join(',')})`, [String(e.message).slice(0, 400), ...part.map((r) => r.id)]); throw e; }
      // falhas parciais: cada erro aponta o índice da conversão
      const bad = new Map();
      for (const det of d.partialFailureError?.details || []) for (const er of det.errors || []) {
        const idx = Number((er.location?.fieldPathElements || []).find((f) => f.fieldName === 'conversions')?.index);
        const code = Object.values(er.errorCode || {})[0] || '';
        if (Number.isInteger(idx)) bad.set(idx, { code, msg: ERRS_PT[code] ? `${ERRS_PT[code]} (${code})` : `${er.message || code}` });
      }
      if (!bad.size && d.partialFailureError?.message) for (let k = 0; k < part.length; k++) bad.set(k, { code: '', msg: d.partialFailureError.message });
      for (let k = 0; k < part.length; k++) {
        const r = part[k]; const b = bad.get(k);
        if (!b) { sent++; await T.pq("UPDATE plat_ads_conv SET status = 'enviada', sent_at = NOW(), error = NULL, tries = tries + 1 WHERE id = ?", [r.id]); continue; }
        failed++;
        const final = FINAL.test(b.code) || r.tries + 1 >= 24;
        await T.pq('UPDATE plat_ads_conv SET status = ?, tries = tries + 1, error = ? WHERE id = ?', [final ? 'erro' : 'pendente', String(b.msg).slice(0, 400), r.id]);
      }
    }
    return { sent, failed };
  });
}
// Conferência periódica (junto da cobrança, a cada hora)
export async function tick() {
  for (const b of Object.keys(BRANDS)) await upload(b).catch((e) => console.error(`anúncios (${b}):`, e.message));
  await (await import('./platalerts.js')).tick().catch((e) => console.error('alertas dos anúncios:', e.message));
}

// ---------- números para o Painel ----------
export async function stats(brand, days = 30) {
  const rows = await T.pq('SELECT kind, status, COUNT(*) n, COALESCE(SUM(value), 0) v FROM plat_ads_conv WHERE brand = ? AND conv_at >= NOW() - INTERVAL ? DAY GROUP BY kind, status', [brand, days]);
  const by = {}; for (const r of rows) { by[r.kind] ||= { total: 0, value: 0 }; by[r.kind][r.status] = Number(r.n); by[r.kind].total += Number(r.n); by[r.kind].value += Number(r.v); }
  return by;
}
export const recent = (brand, n = 25) => T.pq('SELECT * FROM plat_ads_conv WHERE brand = ? ORDER BY id DESC LIMIT ?', [brand, n]);
// Cadastros com origem registrada (anúncio ou UTM), por campanha
export async function originSummary(brand, days = 30) {
  const rows = brand === 'mentez'
    ? await T.pq('SELECT ad_src, billing_status st FROM tenants WHERE ad_src IS NOT NULL AND created_at >= NOW() - INTERVAL ? DAY', [days])
    : await T.pq('SELECT ad_src, tier st FROM dir_profiles WHERE ad_src IS NOT NULL AND created_at >= NOW() - INTERVAL ? DAY', [days]).catch(() => []);
  const m = new Map(); const names = (await configOf(brand).catch(() => ({}))).names || {};
  for (const r of rows) {
    const s = parseSrc(r.ad_src) || {}; const cmp = s.campaign ? names[s.campaign] || s.campaign : ''; const k = `${s.source || (hasClick(s) ? 'google' : '—')} · ${cmp || (hasClick(s) ? 'anúncio (sem UTM)' : '—')}`;
    const x = m.get(k) || { label: k, n: 0, paid: 0, click: 0 }; x.n++; if (hasClick(s)) x.click++;
    if (brand === 'mentez' ? r.st === 'ativa' : r.st && r.st !== 'gratis') x.paid++;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

// ---------- Etapa 2: campanhas de pesquisa (públicos, destinos e textos com IA) ----------
// Públicos de cada marca: página de destino sugerida e o que a IA precisa saber para escrever
export const AUDIENCES = {
  mentez: {
    sistema: { label: 'Psicólogos e clínicas (sistema)', url: 'https://mentez.com.br/', name: 'Mentez · Sistema para psicólogos',
      brief: 'Mentez, sistema de gestão para psicólogos e clínicas de psicologia no Brasil: agenda com lembretes e confirmação pelo WhatsApp, Zelo (atendente com IA no WhatsApp que marca, remarca e confirma sessões), prontuário eletrônico criptografado no padrão do CFP, documentos e escalas, teleconsulta, financeiro com cobrança por Pix e NFS-e, convênios, site e marketing. Teste grátis de {dias} dias sem cartão. Planos a partir de R$ {preco}/mês. Público: psicólogos autônomos e clínicas procurando software, sistema, agenda ou prontuário eletrônico.' },
    marca: { label: 'Marca Mentez (quem já procura pelo nome)', url: 'https://mentez.com.br/', name: 'Mentez · Marca',
      brief: 'Campanha de marca: pessoas que pesquisam "Mentez", "sistema Mentez", "Mentez login", "Mentez psicologia". Proteja o nome e leve ao site oficial. Teste grátis de {dias} dias.' },
  },
  bem: {
    pacientes: { label: 'Pacientes procurando psicólogo', url: 'https://bemestarmental.com.br/psicologos', name: 'Bem-Estar · Pacientes',
      brief: 'Bem-Estar Mental, portal para encontrar psicólogas e psicólogos com CRP conferido: busca por tema (ansiedade, depressão, relacionamentos, luto, TDAH…), cidade ou atendimento on-line, perfis com abordagem e valores, contato pelo WhatsApp e agendamento direto com o profissional. Público: pessoas procurando psicólogo ou terapia. Política de saúde do Google: não afirme nem insinue a condição de saúde de quem lê, não prometa cura ou resultado.' },
    profissionais: { label: 'Psicólogos (perfil no portal)', url: 'https://bemestarmental.com.br/para-profissionais', name: 'Bem-Estar · Profissionais',
      brief: 'Bem-Estar Mental para profissionais: psicólogas e psicólogos criam perfil grátis no portal para serem encontrados por pacientes (busca por tema, cidade e on-line), recebem contatos pelo WhatsApp e podem assinar destaque (Bronze, Prata, Ouro) para aparecer primeiro. CRP conferido pela equipe. Público: psicólogos que querem mais pacientes ou divulgar o consultório.' },
    marca: { label: 'Marca Bem-Estar Mental', url: 'https://bemestarmental.com.br/', name: 'Bem-Estar · Marca',
      brief: 'Campanha de marca: pessoas que pesquisam "Bem-Estar Mental", "bemestarmental", "portal bem estar mental psicólogos". Leve ao portal oficial.' },
  },
};
// Destinos permitidos de cada marca (não deixa anunciar fora dos nossos endereços)
export const okUrl = (brand, url) => { try { const h = new URL(url).hostname; return brand === 'mentez' ? /(^|\.)mentez\.com\.br$/.test(h) : /(^|\.)bemestarmental\.com\.br$/.test(h); } catch { return false; } };
export const BRASIL = { id: '2076', name: 'Brasil' };

const AD_SYS = `Você é especialista em Google Ads (Rede de Pesquisa) no Brasil. Monte o material de UMA campanha de pesquisa com anúncio responsivo.
Regras: português do Brasil; títulos com NO MÁXIMO 30 caracteres e descrições com NO MÁXIMO 90 (contando espaços); sem superlativos não comprováveis ("melhor", "nº 1", "líder"); sem promessa de cura ou resultado de saúde; não afirme a condição de saúde de quem lê ("Você tem ansiedade?" é proibido); use chamadas para ação claras.
Responda SOMENTE com JSON válido, neste formato:
{"keywords":["…"],"negatives":["…"],"headlines":["…"],"descriptions":["…"],"tips":["…"]}
- keywords: 12 a 20 palavras-chave de intenção de busca, sem colchetes (para campanha de marca: 5 a 10 variações do nome).
- negatives: 8 a 15 palavras negativas (ex.: vagas, emprego, curso, faculdade, salário, pdf, concurso, crack, download).
- headlines: exatamente 15 títulos. descriptions: exatamente 4 descrições.
- tips: 3 dicas curtas (orçamento inicial, lance, o que acompanhar).`;
const RICH_SYS = (video) => `Você é especialista em Google Ads no Brasil. Monte os textos de UMA campanha ${video ? 'de vídeo no YouTube (Demand Gen, anúncio de vídeo responsivo)' : 'Performance Max (o Google combina os textos com imagens e mostra na Pesquisa, YouTube, Discover, Gmail e sites parceiros)'}.
Regras: português do Brasil; títulos com NO MÁXIMO ${video ? 40 : 30} caracteres; títulos longos e descrições com NO MÁXIMO 90 (contando espaços)${video ? '' : '; pelo menos uma descrição com no máximo 60'}; nome da empresa com no máximo 25; sem superlativos não comprováveis ("melhor", "nº 1", "líder"); sem promessa de cura ou resultado de saúde; não afirme a condição de saúde de quem lê; chamadas para ação claras.
Responda SOMENTE com JSON válido, neste formato:
{"headlines":["…"],"longHeadlines":["…"],"descriptions":["…"],"businessName":"…","tips":["…"]}
- headlines: exatamente ${video ? 5 : 15}. longHeadlines: exatamente 5. descriptions: exatamente ${video ? 5 : 5}.
- tips: 3 dicas curtas (${video ? 'o que mostrar nos primeiros 5 segundos do vídeo, orçamento inicial, o que acompanhar' : 'que imagens usar, orçamento inicial, o que acompanhar'}).`;
export async function generateAds(brand, aud, { finalUrl = '', extra = '', format = 'search' } = {}) {
  const a = AUDIENCES[brand]?.[aud]; if (!a) return { ok: false, error: 'Escolha o público da campanha.' };
  const Blog = await import('./bemblog.js'); const D = await import('./psydocs.js'); const Gads = await import('./gads.js'); const Billing = await import('./billing.js');
  const c = await Blog.config();
  if (!c.key) return { ok: false, error: 'Falta a chave de IA da plataforma: cadastre em Bem-Estar Mental → Blog → Configurações (a mesma chave é usada aqui).' };
  const info = await Billing.publicInfo().catch(() => ({ plans: [], trialDays: 14 }));
  const price = info.plans.length ? Math.min(...info.plans.map((p) => Number(p.price))) : '';
  const brief = a.brief.replace('{dias}', info.trialDays || 14).replace('{preco}', String(price).replace('.', ','));
  const user = `Marca: ${BRANDS[brand]}\nPúblico: ${a.label}\nSobre o produto: ${brief}\nPágina de destino: ${finalUrl || a.url}${extra ? `\nObservações: ${String(extra).slice(0, 400)}` : ''}`;
  let j;
  for (let i = 0; i < 2 && !j; i++) {
    const r = await D.aiWrite({ key: c.key, provider: 'anthropic', model: c.model, owner: 'plataforma' }, format === 'search' ? AD_SYS : RICH_SYS(format === 'video'), user + (i ? '\n\nResponda apenas com o objeto JSON.' : ''), { effort: 'low' });
    if (!r.ok) return r;
    j = Gads.jsonOf(r.text);
  }
  if (!j) return { ok: false, error: 'A IA não devolveu o formato esperado. Tente de novo.' };
  const fit = (arr, max, n) => (Array.isArray(arr) ? arr : []).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter((x) => x && [...x].length <= max).slice(0, n);
  if (format !== 'search') {
    const video = format === 'video';
    const o = { headlines: fit(j.headlines, video ? 40 : 30, video ? 5 : 15), longHeadlines: fit(j.longHeadlines, 90, 5), descriptions: fit(j.descriptions, 90, 5),
      businessName: fit([j.businessName], 25, 1)[0] || BRANDS[brand], tips: (Array.isArray(j.tips) ? j.tips : []).map(String).slice(0, 4) };
    if (!video && o.descriptions.length && !o.descriptions.some((d) => [...d].length <= 60)) o.descriptions[o.descriptions.length - 1] = fit([`Conheça a ${BRANDS[brand]}. Acesse e saiba mais.`], 60, 1)[0];
    if (o.headlines.length < (video ? 1 : 3) || !o.longHeadlines.length || o.descriptions.length < (video ? 1 : 2)) return { ok: false, error: 'A IA devolveu textos longos demais. Tente de novo.' };
    return { ok: true, ...o };
  }
  const out = {
    keywords: (Array.isArray(j.keywords) ? j.keywords : []).map((x) => String(x).replace(/[[\]"+]/g, '').trim().toLowerCase()).filter(Boolean).slice(0, 25),
    negatives: (Array.isArray(j.negatives) ? j.negatives : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 20),
    headlines: fit(j.headlines, 30, 15), descriptions: fit(j.descriptions, 90, 4), tips: (Array.isArray(j.tips) ? j.tips : []).map(String).slice(0, 4),
  };
  if (out.headlines.length < 3 || out.descriptions.length < 2) return { ok: false, error: 'A IA devolveu textos longos demais. Tente de novo.' };
  return { ok: true, ...out };
}
