// Painel completo dos anúncios da Mentez e do Bem-Estar Mental (Painel da plataforma):
// funil, CAC, LTV/CAC, ritmo de gasto do mês, índice de qualidade, termos pesquisados, coortes e recomendações.
// Custo, cliques e qualidade vêm do Google Ads; cadastros, assinaturas e receita vêm do próprio sistema.
import * as T from './tenancy.js';
import * as GAA from './gadsapi.js';
import * as PA from './platads.js';
import * as Perf from './gadsperf.js';
import { TIERS } from './directory.js';

const BRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (v) => `${Math.round(Number(v || 0) * 100)}%`;
const PAID = "status IN ('RECEIVED', 'CONFIRMED', 'approved') AND event IN ('PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'MP_AUTHORIZED_PAYMENT')";
const CLICK = "(ad_src LIKE '%\"gclid\"%' OR ad_src LIKE '%\"gbraid\"%' OR ad_src LIKE '%\"wbraid\"%')";

// O que conta como “resultado” (lead) e como “cliente” (buy) em cada marca
export const MODEL = {
  mentez: { lead: ['cadastro'], buy: ['assinatura'], leadName: 'Cadastros', buyName: 'Assinantes', life: 24,
    words: { lead: 'cadastro', leads: 'cadastros', pat: 'assinante', pats: 'assinantes', convHref: '/anuncios', convHow: 'Clique em “Criar conversões no Google Ads” no cartão da Mentez.', bad: 'vagas, curso, grátis, download', badWhat: 'o sistema para psicólogos', ctr: 'o comum em software é 3% a 5%', ctrTip: 'cite o benefício e o teste grátis' } },
  bem: { lead: ['perfil', 'whatsapp', 'agendar'], buy: ['destaque'], leadName: 'Perfis e contatos', buyName: 'Destaques pagos', life: 12,
    words: { lead: 'resultado', leads: 'resultados', pat: 'destaque pago', pats: 'destaques pagos', convHref: '/anuncios', convHow: 'Clique em “Criar conversões no Google Ads” no cartão do Bem-Estar Mental.', bad: 'vagas, curso, concurso, emprego', badWhat: 'quem procura psicólogo ou quer divulgar o perfil', ctr: 'o comum em saúde é 3% a 6%', ctrTip: 'cite a cidade e o atendimento on-line' } },
};

const brt = () => new Date(Date.now() - 3 * 3600e3);
const mkey = (d) => d.toISOString().slice(0, 7);
const lastMonths = (n) => { const out = []; const d = brt(); d.setUTCDate(1); for (let i = 0; i < n; i++) { out.unshift(mkey(d)); d.setUTCMonth(d.getUTCMonth() - 1); } return out; };

// conversões do período por tipo e campanha (o campo campanha guarda o {campaignid} ou o nome)
async function convs(brand, days) {
  return T.pq(`SELECT kind, campaign, COUNT(*) n, COALESCE(SUM(value), 0) v FROM plat_ads_conv WHERE brand = ? AND conv_at >= DATE_SUB(CURDATE(), INTERVAL ${days - 1} DAY) GROUP BY kind, campaign`, [brand]);
}

// Receita média mensal por cliente e quanto tempo ele fica (estimado pelo histórico ou definido no Painel)
async function economics(brand, goals) {
  const M = MODEL[brand];
  let arpa = 0; let arpaFrom = ''; let life = null; let lifeFrom = '';
  if (brand === 'mentez') {
    const r = await T.pone(`SELECT AVG(v) a, COUNT(*) n FROM (SELECT payment_id, MAX(value) v FROM billing_events WHERE ${PAID} AND created_at >= DATE_SUB(NOW(), INTERVAL 180 DAY) GROUP BY payment_id) x`).catch(() => null);
    if (Number(r?.n) >= 3) { arpa = Number(r.a); arpaFrom = `média de ${r.n} mensalidades pagas nos últimos 6 meses`; }
    else { const pl = await T.pq('SELECT price FROM plans WHERE public = 1 AND price > 0').catch(() => []); if (pl.length) { arpa = pl.reduce((s, p) => s + Number(p.price), 0) / pl.length; arpaFrom = 'média dos preços dos planos (ainda há poucas mensalidades pagas)'; } }
    // permanência: meses observados de quem já pagou ÷ quantos cancelaram
    const c = await T.pone(`SELECT SUM(billing_status = 'cancelada') canc, COUNT(*) n, SUM(TIMESTAMPDIFF(MONTH, first_paid_at, IF(billing_status = 'cancelada', updated_at, NOW())) + 1) months
      FROM tenants WHERE first_paid_at IS NOT NULL AND billing_status != 'cortesia'`).catch(() => null);
    if (Number(c?.canc) >= 3) { life = Math.min(60, Math.max(1, Number(c.months) / Number(c.canc))); lifeFrom = `${c.canc} cancelamentos em ${c.months} meses de assinatura`; }
  } else {
    const r = await T.pone("SELECT AVG(value) a, COUNT(*) n FROM plat_ads_conv WHERE brand = 'bem' AND kind = 'destaque' AND value > 0").catch(() => null);
    if (Number(r?.n) >= 3) { arpa = Number(r.a); arpaFrom = `média de ${r.n} destaques pagos vindos de anúncio`; }
    else { const ps = Object.values(TIERS).map((t) => t.price).filter(Boolean); arpa = ps.reduce((s, p) => s + p, 0) / ps.length; arpaFrom = 'média dos preços dos destaques (ainda há poucos pagos)'; }
  }
  if (Number(goals.lifeMonths) > 0) { life = Number(goals.lifeMonths); lifeFrom = 'definido por você'; }
  if (!life) { life = M.life; lifeFrom = `padrão de ${M.life} meses (ainda não há cancelamentos suficientes para calcular)`; }
  return { arpa, arpaFrom, life, lifeFrom, ltv: arpa * life };
}

// Coortes por mês de cadastro (só quem chegou por clique em anúncio)
async function cohorts(brand, costM) {
  const months = lastMonths(6); const from = `${months[0]}-01`;
  let rows;
  if (brand === 'mentez') {
    rows = await T.pq(`SELECT DATE_FORMAT(t.created_at, '%Y-%m') m, COUNT(*) n, SUM(t.first_paid_at IS NOT NULL) paid, SUM(t.billing_status IN ('ativa', 'atrasada')) active,
        COALESCE(SUM(x.rev), 0) rev
      FROM tenants t LEFT JOIN (SELECT tenant_id, SUM(v) rev FROM (SELECT tenant_id, payment_id, MAX(value) v FROM billing_events WHERE ${PAID} GROUP BY tenant_id, payment_id) y GROUP BY tenant_id) x ON x.tenant_id = t.id
      WHERE ${CLICK.replace(/ad_src/g, 't.ad_src')} AND t.created_at >= ? GROUP BY m`, [from]).catch(() => []);
  } else {
    rows = await T.pq(`SELECT DATE_FORMAT(p.created_at, '%Y-%m') m, COUNT(*) n, SUM(c.id IS NOT NULL) paid, SUM(p.tier != 'gratis' AND p.tier_until >= CURDATE()) active, COALESCE(SUM(c.value), 0) rev
      FROM dir_profiles p LEFT JOIN plat_ads_conv c ON c.brand = 'bem' AND c.kind = 'destaque' AND c.ref = p.id
      WHERE ${CLICK.replace(/ad_src/g, 'p.ad_src')} AND p.created_at >= ? GROUP BY m`, [from]).catch(() => []);
  }
  const by = new Map(rows.map((r) => [r.m, r]));
  return months.map((m) => { const r = by.get(m) || {}; const cost = costM?.get(m)?.cost || 0; const paid = Number(r.paid || 0); const rev = Number(r.rev || 0);
    return { month: m, n: Number(r.n || 0), paid, active: Number(r.active || 0), rev, cost, cac: paid ? cost / paid : null, roi: cost ? rev / cost : null }; });
}

export async function dashboard(brand, days = 30) {
  const d = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const M = MODEL[brand];
  const cfg = await PA.configOf(brand);
  const goals = cfg.goals || {};
  const safe = (p) => p.catch((e) => { console.error('anúncios (painel):', e.message); return null; });
  const [perf, qual, mtd, costM] = await GAA.asPlatform(brand, () => Promise.all([GAA.performance(d), safe(GAA.quality()), safe(GAA.monthSpend()), safe(GAA.costByMonth(6))]));
  const cv = await convs(brand, d);
  // liga a campanha do clique (id ou nome) à campanha do Google
  const ids = new Map(perf.campaigns.map((c) => [c.id, c.id])); for (const c of perf.campaigns) ids.set(String(c.name).toLowerCase(), c.id);
  const per = new Map(); const kinds = {};
  for (const r of cv) {
    const id = ids.get(String(r.campaign || '')) || ids.get(String(r.campaign || '').toLowerCase()) || '';
    kinds[r.kind] = { n: (kinds[r.kind]?.n || 0) + Number(r.n), v: (kinds[r.kind]?.v || 0) + Number(r.v) };
    if (!id) continue;
    const o = per.get(id) || { leads: 0, buys: 0, rev: 0 };
    if (M.lead.includes(r.kind)) o.leads += Number(r.n);
    if (M.buy.includes(r.kind)) { o.buys += Number(r.n); o.rev += Number(r.v); }
    per.set(id, o);
  }
  const sumK = (ks) => ks.reduce((s, k) => s + (kinds[k]?.n || 0), 0);
  // ritmo do mês
  const now = brt(); const dim = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = now.getUTCDate() - 1 + (now.getUTCHours() + now.getUTCMinutes() / 60) / 24; const left = dim - elapsed;
  const camps = perf.campaigns.map((c) => { const o = per.get(c.id) || { leads: 0, buys: 0, rev: 0 }; const spent = mtd?.get(c.id) || 0;
    const expected = c.status === 'ENABLED' ? c.budget * Math.max(elapsed, 0.5) : 0;
    return { ...c, leads: o.leads, pats: o.buys, rev: o.rev, ctr: c.impressions ? c.clicks / c.impressions : 0, cpc: c.clicks ? c.cost / c.clicks : 0, mtd: spent, pace: expected ? spent / expected : null }; });
  const tot = camps.reduce((o, c) => { for (const f of ['cost', 'clicks', 'impressions', 'conversions']) o[f] += c[f]; return o; }, { cost: 0, clicks: 0, impressions: 0, conversions: 0 });
  tot.leads = sumK(M.lead); tot.pats = sumK(M.buy); tot.rev = M.buy.reduce((s, k) => s + (kinds[k]?.v || 0), 0);
  const spentMonth = [...(mtd?.values() || [])].reduce((s, v) => s + v, 0);
  const dailyOn = camps.filter((c) => c.status === 'ENABLED').reduce((s, c) => s + c.budget, 0);
  const pacing = { goal: Number(goals.monthBudget) || 0, spent: spentMonth, projected: spentMonth + dailyOn * left, dailyOn, day: Math.floor(elapsed) + 1, dim, ok: !!mtd };
  const eco = await economics(brand, goals);
  const cac = tot.pats ? tot.cost / tot.pats : null;
  const unit = { ...eco, cac, ratio: cac ? eco.ltv / cac : null, payback: cac && eco.arpa ? cac / eco.arpa : null };
  // funil
  const funnel = brand === 'mentez'
    ? [['Impressões', tot.impressions], ['Cliques', tot.clicks], ['Cadastros (teste grátis)', sumK(['cadastro'])], ['Assinantes (1º pagamento)', sumK(['assinatura'])], ['2ª mensalidade', sumK(['renovacao'])]]
    : [['Impressões', tot.impressions], ['Cliques', tot.clicks], ['Pacientes que chamaram no WhatsApp', sumK(['whatsapp'])], ['Pacientes que foram agendar', sumK(['agendar'])], ['Profissionais que criaram perfil', sumK(['perfil'])], ['Destaques pagos', sumK(['destaque'])]];
  const coh = await cohorts(brand, costM);
  const kws = perf.keywords.map((k) => ({ ...k, leads: 0, pats: 0, ctr: k.impressions ? k.clicks / k.impressions : 0 }));
  const recs = Perf.recommend({ camps, kws, terms: perf.terms, assets: perf.assets, tot, convOn: !!(cfg.conv && Object.keys(cfg.conv).length), days: d, w: M.words });
  recs.push(...extraRecs({ brand, camps, qual: qual || [], pacing, unit, tot }));
  const order = { alta: 0, media: 1, baixa: 2, info: 3 };
  recs.sort((a, b) => order[a.level] - order[b.level]);
  return { days: d, brand, totals: tot, funnel, campaigns: camps, keywords: kws.sort((a, b) => b.cost - a.cost), terms: perf.terms, assets: perf.assets, quality: (qual || []).sort((a, b) => (a.qs ?? 99) - (b.qs ?? 99)), pacing, unit, cohorts: coh, recs: recs.slice(0, 30), goals, partial: perf.partial || !qual || !mtd || !costM };
}

const QPART = { BELOW_AVERAGE: 'abaixo da média', AVERAGE: 'na média', ABOVE_AVERAGE: 'acima da média' };
function extraRecs({ camps, qual, pacing, unit, tot }) {
  const out = []; const add = (level, title, text, action) => out.push({ level, title, text, action });
  // ritmo do mês contra a verba planejada
  if (pacing.goal && pacing.ok && pacing.day >= 3) {
    if (pacing.projected > pacing.goal * 1.05 && pacing.dailyOn) {
      add('alta', 'O mês vai passar da verba', `No ritmo dos orçamentos ativos, o mês fecha em ${BRL(pacing.projected)}, acima da verba de ${BRL(pacing.goal)}. Reduza os orçamentos diários (o total ativo hoje é ${BRL(pacing.dailyOn)}/dia) ou pause campanhas sem resultado.`);
    } else if (pacing.projected < pacing.goal * 0.8 && tot.pats) {
      add('media', 'Sobra verba no mês', `O mês deve fechar em ${BRL(pacing.projected)}, abaixo da verba de ${BRL(pacing.goal)}. Como há resultado, dá para aumentar o orçamento das melhores campanhas.`);
    }
  }
  // campanha que não consegue gastar o orçamento
  if (pacing.day >= 6) for (const c of camps) {
    if (c.status === 'ENABLED' && c.pace != null && c.pace < 0.5 && c.budget >= 10) add('baixa', `“${c.name}” gasta pouco do orçamento`, `Gastou ${pct(c.pace)} do previsto para o mês até agora. Faltam buscas: inclua mais palavras-chave ou amplie os locais.`, { kind: 'edit', id: c.id, label: 'Editar campanha' });
  }
  // índice de qualidade baixo
  const bad = qual.filter((k) => k.status === 'ENABLED' && k.qs != null && k.qs <= 4);
  for (const k of bad.slice(0, 4)) {
    const weak = [['ctr', 'chance de clique esperada'], ['ad', 'relevância do anúncio'], ['lp', 'experiência na página de destino']].filter(([f]) => k[f] === 'BELOW_AVERAGE').map(([, n]) => n);
    add('media', `Índice de qualidade ${k.qs}/10 em “${k.text}”`, `${weak.length ? `Ponto fraco: ${weak.join(', ')}.` : 'Componentes ainda sem avaliação.'} Índice baixo encarece o clique. Coloque a palavra-chave nos títulos ou pause-a se não tiver relação com a página.`, { kind: 'pause-kw', res: k.res, label: 'Pausar palavra-chave', confirm: `Pausar a palavra-chave “${k.text}”?` });
  }
  // economia: LTV/CAC
  if (unit.ratio != null && tot.pats >= 3) {
    if (unit.ratio < 1) add('alta', 'Cada cliente custa mais do que rende', `O custo para conquistar um cliente (${BRL(unit.cac)}) passa do valor que ele traz ao longo do tempo (${BRL(unit.ltv)}). Corte as campanhas e palavras-chave mais caras antes de investir mais.`);
    else if (unit.ratio < 3) add('media', `LTV/CAC em ${unit.ratio.toFixed(1).replace('.', ',')}`, `Cada real investido volta ${unit.ratio.toFixed(1).replace('.', ',')} vezes ao longo do tempo. A referência saudável é 3 ou mais: melhore a conversão do cadastro em pagamento ou reduza o custo por clique.`);
    else if (camps.some((c) => c.lostBudget >= 0.2)) add('info', 'Espaço para crescer', `LTV/CAC em ${unit.ratio.toFixed(1).replace('.', ',')} e campanhas perdendo buscas por orçamento: aumentar a verba tende a trazer clientes lucrativos.`);
  } else if (tot.cost > 0 && !tot.pats) add('info', 'Ainda sem clientes vindos de anúncio no período', 'O CAC e o LTV/CAC aparecem quando houver pagamentos de quem chegou por anúncio. Conversões de pagamento podem levar semanas depois do clique.');
  return out;
}

export const QLABEL = QPART;
