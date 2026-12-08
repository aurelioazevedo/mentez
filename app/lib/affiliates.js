// Programa de afiliados da Mentez (pessoas aprovadas pela Mentez, que não precisam ser clínicas).
// O afiliado divulga o link (app.mentez.com.br/a/CODIGO ou mentez.com.br/?af=CODIGO); a clínica que se cadastra
// por ele fica ligada ao afiliado. A cada mensalidade paga, o afiliado ganha comissão:
//   • venda: % da 1ª mensalidade paga (padrão 40%);
//   • residual: % das mensalidades pagas nos N meses seguintes (padrão 5% por 12 meses).
// Comissões ficam “pendentes” durante a carência (estornos) e depois “liberadas” para pagamento.
// Pagamento: Pix manual (fechamento no Painel) ou split automático do Asaas (o afiliado com conta Asaas recebe
// a parte dele direto em cada cobrança). Mercado Pago não tem split em assinaturas: só Pix manual.
// Regras no Painel → Afiliados (valores gerais e, se preciso, por afiliado).
import crypto from 'node:crypto';
import * as T from './tenancy.js';

const DEF = { enabled: true, pctFirst: 40, pctRec: 5, months: 12, holdDays: 30, minPayout: 50, cookieDays: 60, split: false };
export const STATUS = { pendente: ['agendada', 'Aguardando aprovação'], aprovado: ['realizada', 'Aprovado'], suspenso: ['falta', 'Suspenso'], recusado: ['cancelada', 'Recusado'] };
export const CSTATUS = { pendente: ['agendada', 'Em carência'], liberada: ['confirmada', 'Liberada'], paga: ['realizada', 'Paga'], split: ['realizada', 'Paga (split Asaas)'], cancelada: ['cancelada', 'Cancelada'] };
export const PIX_TYPES = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', telefone: 'Celular', aleatoria: 'Chave aleatória' };
const r2 = (v) => Math.round(Number(v || 0) * 100) / 100;
const digits = (v) => String(v || '').replace(/\D/g, '');

async function getS(k) { return (await T.pone('SELECT v FROM platform_settings WHERE k = ?', [k]))?.v || null; }
async function setS(k, v) { await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]); }
const hasCol = async (tb, c) => !!(await T.pone('SELECT 1 x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [tb, c]));

export async function migrate() {
  await T.pq(`CREATE TABLE IF NOT EXISTS affiliates (
    id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(16) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL, email VARCHAR(190) NOT NULL, phone VARCHAR(40) NULL,
    doc VARCHAR(20) NULL, pix_type VARCHAR(12) NULL, pix_key VARCHAR(140) NULL, asaas_wallet VARCHAR(60) NULL, split_on TINYINT(1) NOT NULL DEFAULT 0,
    pct_first DECIMAL(5,2) NULL, pct_rec DECIMAL(5,2) NULL, months INT NULL, status VARCHAR(12) NOT NULL DEFAULT 'pendente',
    channel VARCHAR(500) NULL, notes VARCHAR(1000) NULL, login_hash CHAR(64) NULL, login_exp DATETIME NULL, login_tries INT NOT NULL DEFAULT 0,
    session_version INT NOT NULL DEFAULT 1, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, approved_at DATETIME NULL, last_login_at DATETIME NULL,
    INDEX (email), INDEX (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq(`CREATE TABLE IF NOT EXISTS affiliate_clicks (affiliate_id INT NOT NULL, day DATE NOT NULL, n INT NOT NULL DEFAULT 0, PRIMARY KEY (affiliate_id, day)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq(`CREATE TABLE IF NOT EXISTS affiliate_payouts (
    id INT AUTO_INCREMENT PRIMARY KEY, affiliate_id INT NOT NULL, total DECIMAL(10,2) NOT NULL, method VARCHAR(12) NOT NULL DEFAULT 'pix', note VARCHAR(300) NULL,
    created_by VARCHAR(190) NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (affiliate_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq(`CREATE TABLE IF NOT EXISTS affiliate_commissions (
    id INT AUTO_INCREMENT PRIMARY KEY, affiliate_id INT NOT NULL, tenant_id INT NOT NULL, provider VARCHAR(12) NOT NULL, payment_ref VARCHAR(60) NOT NULL,
    kind VARCHAR(10) NOT NULL, ref_date DATE NOT NULL, base_value DECIMAL(10,2) NOT NULL, pct DECIMAL(5,2) NOT NULL, value DECIMAL(10,2) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'pendente', release_at DATE NULL, payout_id INT NULL, note VARCHAR(200) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_pay (provider, payment_ref), INDEX (affiliate_id, status), INDEX (tenant_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  for (const [c, def] of [['affiliate_id', 'INT NULL'], ['affiliate_at', 'DATETIME NULL'], ['affiliate_split', 'DECIMAL(5,2) NULL']]) {
    if (!(await hasCol('tenants', c))) await T.pq(`ALTER TABLE tenants ADD COLUMN ${c} ${def}`);
  }
  // condição especial por afiliado: valor fixo em vez de %, residual enquanto a clínica pagar, carência e mínimo próprios, vigência e combinados
  for (const [c, def] of [['first_fixed', 'DECIMAL(10,2) NULL'], ['rec_fixed', 'DECIMAL(10,2) NULL'], ['rec_life', 'TINYINT(1) NOT NULL DEFAULT 0'], ['hold_days', 'INT NULL'],
    ['min_payout', 'DECIMAL(10,2) NULL'], ['deal_until', 'DATE NULL'], ['deal_terms', 'VARCHAR(2000) NULL']]) {
    if (!(await hasCol('affiliates', c))) await T.pq(`ALTER TABLE affiliates ADD COLUMN ${c} ${def}`);
  }
  if (!(await hasCol('affiliate_commissions', 'mode'))) await T.pq("ALTER TABLE affiliate_commissions ADD COLUMN mode VARCHAR(5) NULL");
  // contratos gerados para o afiliado (cópia fiel do texto e das regras de cada versão) e o aceite eletrônico
  await T.pq(`CREATE TABLE IF NOT EXISTS affiliate_contracts (
    id INT AUTO_INCREMENT PRIMARY KEY, affiliate_id INT NOT NULL, version INT NOT NULL, rules TEXT NOT NULL, body MEDIUMTEXT NOT NULL, hash CHAR(64) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'rascunho', created_by VARCHAR(190) NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at DATETIME NULL,
    accepted_at DATETIME NULL, accepted_name VARCHAR(120) NULL, accepted_doc VARCHAR(20) NULL, accepted_ip VARCHAR(60) NULL, accepted_ua VARCHAR(300) NULL,
    UNIQUE KEY uq_ver (affiliate_id, version), INDEX (affiliate_id, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

let cache = null; let at = 0;
export async function config(force = false) {
  if (!force && cache && Date.now() - at < 30e3) return cache;
  let c = {}; try { c = JSON.parse((await getS('affiliates')) || '{}'); } catch { /* padrão */ }
  cache = { ...DEF, ...c }; at = Date.now();
  return cache;
}
const clampPct = (v, d) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && String(v ?? '') !== '' ? Math.max(0, Math.min(90, Math.round(n * 100) / 100)) : d; };
const clampInt = (v, d, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && String(v ?? '') !== '' ? Math.max(lo, Math.min(hi, n)) : d; };
export async function saveConfig(b) {
  const c = {
    enabled: !!b.enabled, split: !!b.split,
    pctFirst: clampPct(b.pctFirst, DEF.pctFirst), pctRec: clampPct(b.pctRec, DEF.pctRec), months: clampInt(b.months, DEF.months, 0, 120),
    holdDays: clampInt(b.holdDays, DEF.holdDays, 0, 120), minPayout: Math.max(0, Number(String(b.minPayout || '0').replace(',', '.')) || 0), cookieDays: clampInt(b.cookieDays, DEF.cookieDays, 1, 365),
  };
  await setS('affiliates', JSON.stringify(c)); cache = null;
  return c;
}
// Afiliado com condição especial (qualquer regra própria preenchida)
export const hasDeal = (a) => !!a && (a.pct_first != null || a.pct_rec != null || a.months != null || a.first_fixed != null || a.rec_fixed != null || !!a.rec_life
  || a.hold_days != null || a.min_payout != null || !!a.deal_terms);
const ymd = (d) => (d ? String(d instanceof Date ? d.toISOString() : d).slice(0, 10) : null);
// Regras que valem para um afiliado numa data (as dele, se definidas e dentro da vigência; senão as gerais).
// firstFixed/recFixed: valor fixo em R$ por mensalidade (no lugar do %); life: residual enquanto a clínica pagar.
export function rulesOf(c, a, date = null) {
  const until = ymd(a?.deal_until); const day = ymd(date) || new Date().toISOString().slice(0, 10);
  const on = hasDeal(a) && (!until || day <= until);
  const own = (k) => on && a[k] != null;
  return {
    pctFirst: own('pct_first') ? Number(a.pct_first) : c.pctFirst, firstFixed: own('first_fixed') ? Number(a.first_fixed) : null,
    pctRec: own('pct_rec') ? Number(a.pct_rec) : c.pctRec, recFixed: own('rec_fixed') ? Number(a.rec_fixed) : null,
    months: own('months') ? Number(a.months) : c.months, life: on && !!a.rec_life,
    holdDays: own('hold_days') ? Number(a.hold_days) : c.holdDays, minPayout: own('min_payout') ? Number(a.min_payout) : c.minPayout,
    special: on, until: on ? until : null, expired: hasDeal(a) && !on, terms: on ? a.deal_terms || null : null,
  };
}
const brl = (v) => `R$ ${Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const pctS = (v) => `${String(Number(v)).replace('.', ',')}%`;
// Texto das regras (Painel, área do afiliado, mensagens e contrato)
export function describe(R) {
  const first = R.firstFixed != null ? `${brl(R.firstFixed)} pela 1ª mensalidade paga de cada clínica` : `${pctS(R.pctFirst)} da 1ª mensalidade paga`;
  const recOn = R.recFixed != null ? R.recFixed > 0 : R.pctRec > 0;
  const recV = R.recFixed != null ? `${brl(R.recFixed)} por mensalidade paga` : `${pctS(R.pctRec)} das mensalidades pagas`;
  const rec = !recOn ? 'sem comissão residual' : R.life ? `${recV} enquanto a clínica pagar` : R.months > 0 ? `${recV} nos ${R.months} meses seguintes` : 'sem comissão residual';
  return { first, rec, text: `${first} e ${rec}`, hold: `${R.holdDays} dias em carência`, min: brl(R.minPayout) };
}

// ---------- afiliados ----------
export const cleanCode = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
export const get = (id) => T.pone('SELECT * FROM affiliates WHERE id = ?', [id]);
export async function byCode(code, { any = false } = {}) {
  const c = cleanCode(code); if (c.length < 4) return null;
  return T.pone(`SELECT * FROM affiliates WHERE code = ?${any ? '' : " AND status = 'aprovado'"}`, [c]);
}
export const byEmail = (email) => T.pone('SELECT * FROM affiliates WHERE email = ? ORDER BY id LIMIT 1', [String(email || '').trim().toLowerCase()]);
async function newCode(name) {
  const base = String(name || 'af').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 8) || 'af';
  for (let i = 0; i < 20; i++) {
    const code = `${base}${crypto.randomInt(10, 99)}${i ? i : ''}`.slice(0, 16);
    if (!(await T.pone('SELECT 1 x FROM affiliates WHERE code = ?', [code])) && !(await T.pone('SELECT 1 x FROM tenants WHERE ref_code = ?', [code]).catch(() => null))) return code;
  }
  return `af${crypto.randomBytes(5).toString('hex')}`;
}
export function validate(d, { partial = false } = {}) {
  if (!partial && (!d.name || String(d.name).trim().split(/\s+/).length < 2)) return 'Informe o nome completo.';
  if (!partial && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(d.email || ''))) return 'Informe um e-mail válido.';
  if (d.phone && digits(d.phone).length < 10) return 'Informe o WhatsApp com DDD.';
  if (d.doc && ![11, 14].includes(digits(d.doc).length)) return 'Confira o CPF ou CNPJ.';
  if (d.pix_type && !PIX_TYPES[d.pix_type]) return 'Escolha o tipo da chave Pix.';
  if (d.asaas_wallet && !/^[0-9a-f-]{20,60}$/i.test(String(d.asaas_wallet).trim())) return 'Confira o identificador da carteira Asaas (walletId).';
  return null;
}
const pick = (b) => ({
  name: String(b.name || '').trim().slice(0, 120), email: String(b.email || '').trim().toLowerCase().slice(0, 190), phone: String(b.phone || '').trim().slice(0, 40) || null,
  doc: digits(b.doc).slice(0, 14) || null, pix_type: PIX_TYPES[b.pix_type] ? b.pix_type : null, pix_key: String(b.pix_key || '').trim().slice(0, 140) || null,
  channel: String(b.channel || '').trim().slice(0, 500) || null,
});
// Inscrição (site) ou cadastro pelo Painel. Pelo site entra como “pendente” e só ganha depois da aprovação.
export async function create(b, { status = 'pendente' } = {}) {
  const d = pick(b); const err = validate(d); if (err) return { error: err };
  const dup = await byEmail(d.email);
  if (dup && dup.status !== 'recusado') return { error: dup.status === 'pendente' ? 'Já recebemos uma inscrição com este e-mail. Ela está em análise.' : 'Este e-mail já é de um afiliado. Entre na área do afiliado.', dup };
  const code = await newCode(d.name);
  const r = await T.pq(`INSERT INTO affiliates (code, name, email, phone, doc, pix_type, pix_key, channel, status, approved_at) VALUES (?,?,?,?,?,?,?,?,?,${status === 'aprovado' ? 'NOW()' : 'NULL'})`,
    [code, d.name, d.email, d.phone, d.doc, d.pix_type, d.pix_key, d.channel, status]);
  return { id: r.insertId, code };
}
export async function update(id, b) {
  const d = pick(b); const err = validate(d); if (err) return { error: err };
  const other = await T.pone("SELECT id FROM affiliates WHERE email = ? AND id <> ? AND status <> 'recusado'", [d.email, id]);
  if (other) return { error: 'Outro afiliado já usa este e-mail.' };
  const wallet = String(b.asaas_wallet || '').trim() || null;
  const werr = validate({ asaas_wallet: wallet }, { partial: true }); if (werr) return { error: werr };
  const opt = (v) => (String(v ?? '').trim() === '' ? null : v);
  const money = (v) => { if (opt(v) == null) return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.min(100000, r2(n)) : null; };
  // modo da comissão: “pct” (percentual) ou “fixo” (valor em R$ por mensalidade)
  const fixedFirst = b.first_mode === 'fixo' ? money(b.first_fixed) : null; const fixedRec = b.rec_mode === 'fixo' ? money(b.rec_fixed) : null;
  if (b.first_mode === 'fixo' && fixedFirst == null) return { error: 'Informe o valor fixo da venda (R$).' };
  if (b.rec_mode === 'fixo' && fixedRec == null) return { error: 'Informe o valor fixo do residual (R$).' };
  const until = /^\d{4}-\d{2}-\d{2}$/.test(String(b.deal_until || '')) ? b.deal_until : null;
  await T.pq(`UPDATE affiliates SET name = ?, email = ?, phone = ?, doc = ?, pix_type = ?, pix_key = ?, channel = ?, asaas_wallet = ?, split_on = ?,
      pct_first = ?, pct_rec = ?, months = ?, first_fixed = ?, rec_fixed = ?, rec_life = ?, hold_days = ?, min_payout = ?, deal_until = ?, deal_terms = ?, notes = ? WHERE id = ?`,
  [d.name, d.email, d.phone, d.doc, d.pix_type, d.pix_key, d.channel, wallet, b.split_on && wallet ? 1 : 0,
    b.first_mode === 'fixo' || opt(b.pct_first) == null ? null : clampPct(b.pct_first, null), b.rec_mode === 'fixo' || opt(b.pct_rec) == null ? null : clampPct(b.pct_rec, null),
    b.rec_life || opt(b.months) == null ? null : clampInt(b.months, null, 0, 120), fixedFirst, fixedRec, b.rec_life ? 1 : 0,
    opt(b.hold_days) == null ? null : clampInt(b.hold_days, null, 0, 120), money(b.min_payout), until, String(b.deal_terms || '').trim().slice(0, 2000) || null,
    String(b.notes || '').trim().slice(0, 1000) || null, id]);
  return { ok: true };
}
// O próprio afiliado atualiza contato e dados de pagamento (não mexe em regras nem situação)
export async function updateSelf(id, b) {
  const cur = await get(id); if (!cur) return { error: 'Afiliado não encontrado.' };
  const d = { phone: String(b.phone || '').trim().slice(0, 40) || null, doc: digits(b.doc).slice(0, 14) || null, pix_type: PIX_TYPES[b.pix_type] ? b.pix_type : null, pix_key: String(b.pix_key || '').trim().slice(0, 140) || null };
  const err = validate(d, { partial: true }); if (err) return { error: err };
  await T.pq('UPDATE affiliates SET phone = ?, doc = ?, pix_type = ?, pix_key = ? WHERE id = ?', [d.phone, d.doc, d.pix_type, d.pix_key, id]);
  return { ok: true };
}
export async function setStatus(id, status) {
  if (!STATUS[status]) return;
  await T.pq(`UPDATE affiliates SET status = ?, approved_at = IF(? = 'aprovado', COALESCE(approved_at, NOW()), approved_at), session_version = session_version + IF(? = 'aprovado', 0, 1) WHERE id = ?`, [status, status, status, id]);
}
export function shareUrl(code) { return `https://${T.baseDomain()}/?af=${encodeURIComponent(code)}`; }
export function shortUrl(code) { return `https://app.${T.baseDomain()}/a/${encodeURIComponent(code)}`; }

// ---------- cliques e cadastro ----------
export async function click(code) {
  const a = await byCode(code); if (!a) return null;
  await T.pq('INSERT INTO affiliate_clicks (affiliate_id, day, n) VALUES (?, CURDATE(), 1) ON DUPLICATE KEY UPDATE n = n + 1', [a.id]);
  return a;
}
// Clínica criada pelo link do afiliado (o primeiro link usado vale: quem veio por indicação de clínica não entra aqui)
export async function attach(tenant, code, { email, phone } = {}) {
  const c = await config(); if (!c.enabled) return null;
  const a = await byCode(code); if (!a) return null;
  const same = (email && a.email === String(email).toLowerCase()) || (phone && a.phone && digits(a.phone).slice(-9) === digits(phone).slice(-9));
  if (same) { await audit('afiliado-autoindicacao', tenant.id, `${a.code} tentou indicar a própria conta`); return null; }
  await T.pq('UPDATE tenants SET affiliate_id = ?, affiliate_at = NOW() WHERE id = ? AND affiliate_id IS NULL AND referred_by IS NULL', [a.id, tenant.id]);
  T.clearCache();
  await audit('afiliado-cadastro', tenant.id, `indicada pelo afiliado ${a.code}`);
  return a;
}
const audit = (action, tenantId, detail) => T.pq('INSERT INTO platform_audit (actor, action, tenant_id, detail) VALUES (?,?,?,?)', ['afiliados', action, tenantId, String(detail).slice(0, 500)]).catch(() => {});

// ---------- comissões ----------
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const addMonths = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1 + n, Math.min(d, 28))); return dt.toISOString().slice(0, 10); };
// Mensalidade paga de uma clínica. p = { provider, ref, value (base: valor líquido pago), date (vencimento/pagamento), splitValue (parte já paga ao afiliado pelo Asaas) }
// Devolve a comissão criada (ou null). Idempotente: o mesmo pagamento nunca gera duas comissões.
export async function onPayment(tenantId, p) {
  const t = await T.pone('SELECT id, affiliate_id, billing_status FROM tenants WHERE id = ?', [tenantId]);
  if (!t?.affiliate_id || !p?.ref) return null;
  if (await T.pone('SELECT id FROM affiliate_commissions WHERE provider = ? AND payment_ref = ?', [p.provider, String(p.ref)])) return null;
  const a = await get(t.affiliate_id); if (!a) return null;
  const c = await config();
  const date = String(p.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const R = rulesOf(c, a, date);
  const first = await T.pone("SELECT MIN(ref_date) d FROM affiliate_commissions WHERE tenant_id = ? AND kind = 'venda' AND status <> 'cancelada'", [t.id]);
  const firstDate = first?.d ? String(first.d instanceof Date ? first.d.toISOString() : first.d).slice(0, 10) : null;
  let kind; let pct; let fixed;
  if (!firstDate) { kind = 'venda'; pct = R.pctFirst; fixed = R.firstFixed; }
  else if (R.life || date <= addMonths(firstDate, R.months)) { kind = 'residual'; pct = R.pctRec; fixed = R.recFixed; }
  else return null; // passou o período do residual
  // afiliado suspenso/recusado não ganha comissões novas
  if (a.status !== 'aprovado') return null;
  const base = r2(p.value);
  if (!(base > 0)) return null;
  const split = r2(p.splitValue || 0);
  // valor fixo combinado (nunca acima do que a clínica pagou) ou % do valor pago
  const calc = fixed != null ? r2(Math.min(fixed, base)) : r2(base * pct / 100);
  const value = split > 0 ? split : calc;
  if (!(value > 0)) return null;
  const status = split > 0 ? 'split' : 'pendente';
  try {
    const r = await T.pq('INSERT INTO affiliate_commissions (affiliate_id, tenant_id, provider, payment_ref, kind, ref_date, base_value, pct, value, status, release_at, mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [a.id, t.id, p.provider, String(p.ref).slice(0, 60), kind, date, base, fixed != null ? 0 : pct, value, status, status === 'pendente' ? addDays(new Date().toISOString().slice(0, 10), R.holdDays) : null, fixed != null ? 'fixo' : 'pct']);
    return { id: r.insertId, kind, value, affiliate: a };
  } catch (e) { if (/Duplicate/.test(e.message)) return null; throw e; }
}
// Estorno, contestação ou cobrança apagada: cancela a comissão; se já tinha sido paga, lança um desconto no próximo pagamento
export async function onReverse(provider, ref, why = 'estorno') {
  const cm = await T.pone('SELECT * FROM affiliate_commissions WHERE provider = ? AND payment_ref = ?', [provider, String(ref)]);
  if (!cm || cm.status === 'cancelada') return null;
  if (cm.status === 'pendente' || cm.status === 'liberada') {
    await T.pq("UPDATE affiliate_commissions SET status = 'cancelada', note = ? WHERE id = ?", [`Cancelada: ${why}`, cm.id]);
  } else if (cm.status === 'paga') {
    await T.pq("INSERT IGNORE INTO affiliate_commissions (affiliate_id, tenant_id, provider, payment_ref, kind, ref_date, base_value, pct, value, status, release_at, note) VALUES (?,?,?,?, 'ajuste', CURDATE(), ?, ?, ?, 'liberada', CURDATE(), ?)",
      [cm.affiliate_id, cm.tenant_id, cm.provider, `${String(cm.payment_ref).slice(0, 50)}-est`, cm.base_value, cm.pct, -Number(cm.value), `Desconto: ${why} de comissão já paga`]);
  }
  await audit('afiliado-estorno', cm.tenant_id, `comissão ${cm.id} (${why})`);
  return cm;
}
// Diário: comissões que passaram da carência ficam liberadas para pagamento
export async function tick() {
  await T.pq("UPDATE affiliate_commissions SET status = 'liberada' WHERE status = 'pendente' AND release_at <= CURDATE()");
}

// ---------- split do Asaas ----------
// Percentual que a próxima cobrança da clínica deve repassar ao afiliado (null = sem split).
export async function splitFor(tenantId) {
  const c = await config(); if (!c.enabled || !c.split) return null;
  const t = await T.pone('SELECT affiliate_id FROM tenants WHERE id = ?', [tenantId]); if (!t?.affiliate_id) return null;
  const a = await get(t.affiliate_id);
  if (!a || a.status !== 'aprovado' || !a.split_on || !a.asaas_wallet) return null;
  const R = rulesOf(c, a);
  // valor fixo combinado não usa split (o split da assinatura é percentual): essas comissões vão para o Pix
  const first = await T.pone("SELECT MIN(ref_date) d FROM affiliate_commissions WHERE tenant_id = ? AND kind = 'venda' AND status <> 'cancelada'", [tenantId]);
  if (!first?.d) return R.firstFixed == null && R.pctFirst > 0 ? { walletId: a.asaas_wallet, pct: R.pctFirst } : null;
  const firstDate = String(first.d instanceof Date ? first.d.toISOString() : first.d).slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  return R.recFixed == null && R.pctRec > 0 && (R.life || today < addMonths(firstDate, R.months)) ? { walletId: a.asaas_wallet, pct: R.pctRec } : null;
}
// Parte do pagamento que o Asaas já repassou ao afiliado (para registrar a comissão como paga pelo split)
export async function splitValueOf(tenantId, payment) {
  const t = await T.pone('SELECT affiliate_id FROM tenants WHERE id = ?', [tenantId]); if (!t?.affiliate_id) return 0;
  const a = await get(t.affiliate_id); if (!a?.asaas_wallet) return 0;
  const s = (payment?.split || []).find((x) => x.walletId === a.asaas_wallet && !['CANCELLED', 'REFUSED'].includes(x.status));
  return s ? r2(s.totalValue ?? (s.percentualValue ? (Number(payment.netValue || payment.value) * s.percentualValue) / 100 : s.fixedValue)) : 0;
}

// ---------- números ----------
export async function stats(id) {
  const [clk, cl, cm] = await Promise.all([
    T.pone('SELECT COALESCE(SUM(n),0) total, COALESCE(SUM(IF(day >= DATE_SUB(CURDATE(), INTERVAL 30 DAY), n, 0)),0) d30 FROM affiliate_clicks WHERE affiliate_id = ?', [id]),
    T.pone("SELECT COUNT(*) total, SUM(billing_status = 'teste') teste, SUM(billing_status = 'ativa' AND status = 'ativa') ativas FROM tenants WHERE affiliate_id = ?", [id]),
    T.pq('SELECT status, COALESCE(SUM(value),0) v, COUNT(*) n FROM affiliate_commissions WHERE affiliate_id = ? GROUP BY status', [id]),
  ]);
  const by = Object.fromEntries(cm.map((r) => [r.status, r2(r.v)]));
  return {
    clicks: Number(clk?.total || 0), clicks30: Number(clk?.d30 || 0), signups: Number(cl?.total || 0), trials: Number(cl?.teste || 0), paying: Number(cl?.ativas || 0),
    pending: by.pendente || 0, available: by.liberada || 0, paid: r2((by.paga || 0) + (by.split || 0)), cancelled: by.cancelada || 0,
  };
}
export const clinicsOf = (id) => T.pq('SELECT id, slug, name, billing_status, status, affiliate_at, created_at FROM tenants WHERE affiliate_id = ? ORDER BY COALESCE(affiliate_at, created_at) DESC', [id]);
export const commissionsOf = (id, limit = 200) => T.pq(`SELECT c.*, t.name tenant_name FROM affiliate_commissions c LEFT JOIN tenants t ON t.id = c.tenant_id WHERE c.affiliate_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT ${Number(limit)}`, [id]);
export const payoutsOf = (id) => T.pq('SELECT * FROM affiliate_payouts WHERE affiliate_id = ? ORDER BY id DESC', [id]);
export async function list() {
  return T.pq(`SELECT a.*,
      (SELECT COUNT(*) FROM tenants t WHERE t.affiliate_id = a.id) n_clinics,
      (SELECT COUNT(*) FROM tenants t WHERE t.affiliate_id = a.id AND t.billing_status = 'ativa' AND t.status = 'ativa') n_paying,
      (SELECT COALESCE(SUM(value),0) FROM affiliate_commissions c WHERE c.affiliate_id = a.id AND c.status = 'liberada') available,
      (SELECT COALESCE(SUM(value),0) FROM affiliate_commissions c WHERE c.affiliate_id = a.id AND c.status = 'pendente') pending,
      (SELECT COALESCE(SUM(value),0) FROM affiliate_commissions c WHERE c.affiliate_id = a.id AND c.status IN ('paga','split')) paid
    FROM affiliates a ORDER BY FIELD(a.status, 'pendente', 'aprovado', 'suspenso', 'recusado'), a.created_at DESC`);
}
// Fechamento: afiliados com saldo liberado (a partir do mínimo, ou todos)
export async function closing({ all = false } = {}) {
  const c = await config();
  const rows = await T.pq(`SELECT a.*, COALESCE(SUM(c.value),0) total, COUNT(c.id) n
    FROM affiliates a JOIN affiliate_commissions c ON c.affiliate_id = a.id AND c.status = 'liberada' GROUP BY a.id ORDER BY total DESC`);
  return rows.map((r) => ({ ...r, total: r2(r.total), min: rulesOf(c, r).minPayout })).filter((r) => r.total > 0 && (all || r.total >= r.min));
}
// Registra o pagamento (Pix) de todas as comissões liberadas do afiliado
export async function pay(id, { note = null, by = null } = {}) {
  const rows = await T.pq("SELECT id, value FROM affiliate_commissions WHERE affiliate_id = ? AND status = 'liberada'", [id]);
  const total = r2(rows.reduce((s, r) => s + Number(r.value), 0));
  if (!rows.length || total <= 0) return { error: 'Não há saldo liberado para pagar.' };
  const p = await T.pq("INSERT INTO affiliate_payouts (affiliate_id, total, method, note, created_by) VALUES (?, ?, 'pix', ?, ?)", [id, total, note ? String(note).slice(0, 300) : null, by]);
  await T.pq(`UPDATE affiliate_commissions SET status = 'paga', payout_id = ? WHERE id IN (${rows.map(() => '?').join(',')})`, [p.insertId, ...rows.map((r) => r.id)]);
  return { id: p.insertId, total, n: rows.length };
}

// ---------- acesso do afiliado (código de uso único por e-mail/WhatsApp) ----------
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export async function startLogin(email) {
  const a = await byEmail(email);
  if (!a || a.status !== 'aprovado') return null;
  const code = String(crypto.randomInt(100000, 999999));
  await T.pq('UPDATE affiliates SET login_hash = ?, login_exp = DATE_ADD(NOW(), INTERVAL 10 MINUTE), login_tries = 0 WHERE id = ?', [sha(`${a.id}|${code}`), a.id]);
  return { a, code };
}
export async function finishLogin(email, code) {
  const a = await byEmail(email);
  if (!a || a.status !== 'aprovado' || !a.login_hash) return null;
  if (a.login_tries >= 5 || !(await T.pone('SELECT 1 x FROM affiliates WHERE id = ? AND login_exp > NOW()', [a.id]))) return null;
  const ok = sha(`${a.id}|${String(code).replace(/\D/g, '')}`) === a.login_hash;
  await T.pq(ok ? 'UPDATE affiliates SET login_hash = NULL, login_exp = NULL, login_tries = 0, last_login_at = NOW() WHERE id = ?' : 'UPDATE affiliates SET login_tries = login_tries + 1 WHERE id = ?', [a.id]);
  return ok ? a : null;
}
