// Cobrança automática dos destaques do Bem-Estar Mental (Bronze, Prata, Ouro): assinatura mensal no mesmo
// provedor das mensalidades da Mentez (Painel → Cobrança): Mercado Pago (cartão) ou Asaas (Pix, boleto, cartão).
// O pagamento confirmado (aviso do provedor) liga o destaque até um mês depois do vencimento (+3 dias de folga);
// sem pagamento, o destaque simplesmente vence. Cancelar encerra a assinatura e mantém o destaque até o fim do período pago.
import * as T from './tenancy.js';
import * as Billing from './billing.js';
import * as Dir from './directory.js';
import * as PlatPush from './platpush.js';

const SITE = () => `https://${process.env.BEM_HOST || 'bemestarmental.com.br'}`;
const today = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
function addDays(ymd, n) { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function addMonth(ymd) { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m, Math.min(d, 28))).toISOString().slice(0, 10); }
const ref = (p, tier) => `bem:${p.id}:${tier}`;
const docOk = (d) => /^(\d{11}|\d{14})$/.test(d);
const money = (v) => `R$ ${Number(v).toFixed(2).replace('.', ',')}`;

let migrated = false;
export async function migrate() {
  if (migrated) return;
  for (const [col, def] of [['bill_provider', 'VARCHAR(12) NULL'], ['bill_sub', 'VARCHAR(60) NULL'], ['bill_tier', 'VARCHAR(8) NULL'], ['bill_status', 'VARCHAR(12) NULL'], ['bill_url', 'VARCHAR(400) NULL'], ['bill_since', 'DATETIME NULL']]) {
    if (!(await T.pone('SELECT 1 x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', ['dir_profiles', col]))) await T.pq(`ALTER TABLE dir_profiles ADD COLUMN ${col} ${def}`);
  }
  migrated = true;
}
export const STATUS = { pendente: 'Aguardando o 1º pagamento', ativa: 'Ativa · renova todo mês', atrasada: 'Pagamento recusado ou em atraso', cancelada: 'Cancelada' };

// Disponível? (o provedor das mensalidades da Mentez está configurado)
export async function available() { const c = await Billing.config(); return Billing.ready(c) ? c.provider : null; }

// Começa (ou troca) a assinatura do destaque e devolve o endereço de pagamento
export async function start(p, tier, { name, doc, email, phone } = {}) {
  await migrate();
  const plan = Dir.TIERS[tier];
  if (!plan || tier === 'gratis') throw new Error('Escolha um plano de destaque.');
  const c = await Billing.config();
  if (!Billing.ready(c)) throw new Error('A cobrança automática ainda não está disponível. Tente de novo mais tarde.');
  const mail = String(email || p.email || '').trim();
  const cpf = String(doc || '').replace(/\D/g, '');
  // troca de plano: encerra a assinatura anterior (o destaque pago continua até o fim do período)
  if (p.bill_sub && p.bill_status !== 'cancelada') await cancel(p, { quiet: true }).catch((e) => console.error('destaque: cancelar anterior', e.message));
  let sub; let url = null;
  if (c.provider === 'mercadopago') {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new Error('Informe o e-mail da conta do Mercado Pago que vai pagar.');
    const d = await Billing.mpApi(c, 'POST', '/preapproval', {
      reason: `Bem-Estar Mental — destaque ${plan.name}`, external_reference: ref(p, tier), payer_email: mail, status: 'pending',
      back_url: `${SITE()}/meu-perfil?ok=pagamento`,
      auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: plan.price, currency_id: 'BRL' },
    });
    sub = d.id; url = d.init_point || d.sandbox_init_point || null;
  } else {
    if (!docOk(cpf)) throw new Error('Informe um CPF ou CNPJ válido para emitir a cobrança.');
    const cust = await Billing.asaasApi(c, 'POST', '/customers', { name: String(name || p.name).slice(0, 120), cpfCnpj: cpf, email: mail || undefined, mobilePhone: String(phone || p.whatsapp || '').replace(/\D/g, '') || undefined, externalReference: `bem:${p.id}`, notificationDisabled: false });
    const s = await Billing.asaasApi(c, 'POST', '/subscriptions', { customer: cust.id, billingType: 'UNDEFINED', value: plan.price, nextDueDate: today(), cycle: 'MONTHLY', description: `Bem-Estar Mental — destaque ${plan.name}`, externalReference: ref(p, tier) });
    sub = s.id;
    const pays = await Billing.asaasApi(c, 'GET', `/subscriptions/${sub}/payments`).catch(() => ({ data: [] }));
    url = pays.data?.[0]?.invoiceUrl || null;
  }
  await T.pq("UPDATE dir_profiles SET bill_provider = ?, bill_sub = ?, bill_tier = ?, bill_status = 'pendente', bill_url = ?, bill_since = NOW() WHERE id = ?", [c.provider, sub, tier, url, p.id]);
  await T.pq('INSERT INTO dir_requests (profile_id, tier, status) VALUES (?, ?, ?)', [p.id, tier, 'automatico']).catch(() => {});
  try { PlatPush.notify('cadastros', { title: 'Bem-Estar Mental: novo destaque', body: `${p.name} assinou o ${plan.name} (${money(plan.price)}/mês) · aguardando pagamento`, url: '/diretorio' }); } catch { /* sem aviso */ }
  return { url, provider: c.provider };
}

// Cancela a assinatura; o destaque fica até o fim do período já pago
export async function cancel(p, { quiet = false } = {}) {
  await migrate();
  if (!p.bill_sub) return { ok: true };
  const c = await Billing.config();
  try {
    if (p.bill_provider === 'mercadopago') await Billing.mpApi(c, 'PUT', `/preapproval/${p.bill_sub}`, { status: 'cancelled' });
    else await Billing.asaasApi(c, 'DELETE', `/subscriptions/${p.bill_sub}`);
  } catch (e) { if (!/404/.test(e.message)) throw e; }
  await T.pq("UPDATE dir_profiles SET bill_status = 'cancelada', bill_url = NULL WHERE id = ?", [p.id]);
  if (!quiet) try { PlatPush.notify('cadastros', { title: 'Bem-Estar Mental: destaque cancelado', body: `${p.name} cancelou o ${Dir.TIERS[p.bill_tier]?.name || 'destaque'}`, url: '/diretorio' }); } catch { /* sem aviso */ }
  return { ok: true };
}

// Pagamento confirmado: liga o destaque até 1 mês depois do vencimento (+3 dias de folga)
async function paid(p, tier, due, value) {
  const until = addDays(addMonth(due || today()), 3);
  await T.pq("UPDATE dir_profiles SET tier = ?, tier_until = GREATEST(COALESCE(IF(tier = ?, tier_until, NULL), '1970-01-01'), ?), bill_status = 'ativa' WHERE id = ?", [tier, tier, until, p.id]);
  await (await import('./platads.js')).onBemPaid(p.id, `${due || ''}:${tier}`, value).catch((e) => console.error('anúncios (destaque):', e.message));
  try { PlatPush.notify('pagamentos', { title: '💰 Destaque pago (Bem-Estar Mental)', body: `${p.name} · ${Dir.TIERS[tier]?.name}${value ? ` · ${money(value)}` : ''}`, url: '/diretorio' }); } catch { /* sem aviso */ }
  return { ok: true, profile: p.id };
}
const byRef = async (r) => { const m = /^bem:(\d+):(bronze|prata|ouro)$/.exec(String(r || '')); return m ? { p: await Dir.byId(Number(m[1])), tier: m[2] } : null; };

// Aviso do Asaas (pagamento ou assinatura que não é de clínica)
export async function onAsaas(ev) {
  await migrate();
  const pay = ev.payment || {}; const s = ev.subscription || {};
  const subId = pay.subscription || s.id;
  let p = subId ? await T.pone('SELECT * FROM dir_profiles WHERE bill_sub = ?', [subId]) : null;
  let tier = p?.bill_tier;
  if (!p) { const r = await byRef(pay.externalReference || s.externalReference); if (r?.p) { p = r.p; tier = r.tier; } }
  if (!p) return null;
  if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(ev.event)) return paid(p, tier, pay.dueDate, pay.value);
  if (ev.event === 'PAYMENT_OVERDUE') { await T.pq("UPDATE dir_profiles SET bill_status = 'atrasada', bill_url = COALESCE(?, bill_url) WHERE id = ?", [pay.invoiceUrl || null, p.id]); return { ok: true }; }
  if (ev.event === 'PAYMENT_CREATED' && pay.invoiceUrl) { await T.pq('UPDATE dir_profiles SET bill_url = ? WHERE id = ?', [pay.invoiceUrl, p.id]); return { ok: true }; }
  if (['SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED'].includes(ev.event)) { await T.pq("UPDATE dir_profiles SET bill_status = 'cancelada' WHERE id = ? AND bill_sub = ?", [p.id, subId]); return { ok: true }; }
  return { ok: true };
}
// Avisos do Mercado Pago
export async function onMpPayment(ap) {
  await migrate();
  let p = ap.preapproval_id ? await T.pone('SELECT * FROM dir_profiles WHERE bill_sub = ?', [ap.preapproval_id]) : null;
  let tier = p?.bill_tier;
  if (!p) { const r = await byRef(ap.external_reference); if (r?.p) { p = r.p; tier = r.tier; } }
  if (!p) return null;
  const st = ap.payment?.status || ap.status;
  const due = String(ap.debit_date || ap.date_created || today()).slice(0, 10);
  if (st === 'approved') return paid(p, tier, due, ap.transaction_amount);
  if (st === 'rejected') await T.pq("UPDATE dir_profiles SET bill_status = 'atrasada' WHERE id = ?", [p.id]);
  return { ok: true };
}
export async function onMpPreapproval(pa) {
  await migrate();
  let p = await T.pone('SELECT * FROM dir_profiles WHERE bill_sub = ?', [pa.id]);
  if (!p) { const r = await byRef(pa.external_reference); if (r?.p) p = r.p; }
  if (!p) return null;
  if (pa.status === 'cancelled') await T.pq("UPDATE dir_profiles SET bill_status = 'cancelada' WHERE id = ? AND bill_sub = ?", [p.id, pa.id]);
  else if (pa.status === 'paused') await T.pq("UPDATE dir_profiles SET bill_status = 'atrasada' WHERE id = ? AND bill_sub = ?", [p.id, pa.id]);
  return { ok: true };
}
