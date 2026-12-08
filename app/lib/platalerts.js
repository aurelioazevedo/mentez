// Alertas dos anúncios da Mentez e do Bem-Estar Mental no WhatsApp da Mentez (Painel → Anúncios no Google → Alertas).
// Roda junto da conferência de hora em hora. Cada alerta é registrado (marca, tipo, referência) para não repetir.
// Entre 21h e 7h (horário de Brasília) nada é enviado: o que estiver pendente sai na primeira conferência da manhã.
import * as T from './tenancy.js';
import * as GAA from './gadsapi.js';
import * as PA from './platads.js';
import * as Comm from './platcomm.js';
import * as PlatPush from './platpush.js';

const KEY = 'plat_ads_alerts';
export const KINDS = {
  ritmo: { label: 'Gasto fora do ritmo', hint: 'o mês vai passar da verba definida no painel' },
  semresultado: { label: 'Campanha gastando sem resultado', hint: '7 dias com gasto alto e nenhum cadastro, perfil ou contato' },
  reprovado: { label: 'Anúncio reprovado pelo Google', hint: 'com o motivo da reprovação' },
  conta: { label: 'Problema na conta', hint: 'conexão com o Google, conta suspensa ou conversões recusadas' },
  venda: { label: 'Novo cliente vindo de anúncio', hint: 'assinatura da Mentez ou destaque do Bem-Estar Mental' },
  resumo: { label: 'Resumo semanal', hint: 'toda segunda, a partir das 8h' },
};
// motivos de reprovação mais comuns em saúde e software, em português (os demais vão como o Google manda)
const POLICY = {
  HEALTH_IN_PERSONALIZED_ADS: 'saúde em anúncio personalizado (não use remarketing nem público por condição de saúde)',
  HEALTHCARE_AND_MEDICINES: 'saúde e medicamentos (pode exigir certificação)', UNPROVEN_MEDICAL_TREATMENTS: 'tratamento não comprovado',
  MISLEADING_REPRESENTATION: 'representação enganosa', DESTINATION_NOT_WORKING: 'página de destino fora do ar', DESTINATION_MISMATCH: 'endereço exibido diferente da página de destino',
  UNCLEAR_OR_IRRELEVANT_AD_CONTENT: 'texto pouco claro', CAPITALIZATION: 'uso exagerado de maiúsculas', PUNCTUATION: 'pontuação ou símbolos fora do padrão',
  TRADEMARKS_IN_AD_TEXT: 'marca registrada no texto', PERSONAL_HARDSHIPS: 'menção a dificuldades pessoais de quem lê', UNREPLICABLE_CONTENT: 'conteúdo não repetível',
};
const BRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const panel = () => String(process.env.MENTEZ_PANEL_URL || 'https://app.mentez.com.br').replace(/\/+$/, '');
const brt = () => new Date(Date.now() - 3 * 3600e3);

export async function migrate() {
  await T.pq(`CREATE TABLE IF NOT EXISTS plat_ads_alert_log (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, brand VARCHAR(10) NOT NULL, kind VARCHAR(16) NOT NULL, ref VARCHAR(120) NOT NULL,
    text TEXT NULL, status VARCHAR(10) NOT NULL DEFAULT 'enviado', error VARCHAR(300) NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_alert (brand, kind, ref), INDEX (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

export async function config() {
  const r = await T.pone('SELECT v FROM platform_settings WHERE k = ?', [KEY]).catch(() => null);
  let c = {}; try { c = JSON.parse(r?.v || '{}'); } catch { c = {}; }
  return { on: !!c.on, phones: Array.isArray(c.phones) ? c.phones : [], kinds: { ...Object.fromEntries(Object.keys(KINDS).map((k) => [k, true])), ...(c.kinds || {}) }, brands: { mentez: true, bem: true, ...(c.brands || {}) }, since: c.since || null };
}
export async function saveConfig(body) {
  const cur = await config();
  const phones = [...new Set(String(body.phones || '').split(/[\n,;]+/).map((p) => Comm.waNumber(p)).filter(Boolean))].slice(0, 5);
  const bad = String(body.phones || '').split(/[\n,;]+/).map((p) => p.trim()).filter((p) => p && !Comm.waNumber(p));
  if (bad.length) throw new Error(`Número inválido: ${bad[0]}. Use DDD + número, ex.: 62 99999-0000.`);
  const on = !!body.on;
  if (on && !phones.length) throw new Error('Informe ao menos um número de WhatsApp para receber os alertas.');
  const c = { on, phones, kinds: Object.fromEntries(Object.keys(KINDS).map((k) => [k, !!body[`k_${k}`]])), brands: { mentez: !!body.b_mentez, bem: !!body.b_bem },
    since: on ? (cur.on && cur.since ? cur.since : new Date().toISOString()) : null };
  await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [KEY, JSON.stringify(c)]);
  return c;
}
export const recentLog = (n = 15) => T.pq('SELECT * FROM plat_ads_alert_log ORDER BY id DESC LIMIT ?', [n]).catch(() => []);

// Envia para todos os números (e notificação no celular da equipe). Registra antes para nunca repetir.
async function send(c, brand, kind, ref, text, { title = '', url = '' } = {}) {
  const ins = await T.pq('INSERT IGNORE INTO plat_ads_alert_log (brand, kind, ref, text) VALUES (?, ?, ?, ?)', [brand, kind, String(ref).slice(0, 120), text]);
  if (!ins.affectedRows) return false;
  const errs = [];
  for (const p of c.phones) { try { await Comm.waSend(p, text, { kind: 'alerta-anuncios' }); } catch (e) { errs.push(`(${p.slice(2, 4)}) …${p.slice(-4)}: ${e.message}`); } }
  if (errs.length) await T.pq('UPDATE plat_ads_alert_log SET status = ?, error = ? WHERE brand = ? AND kind = ? AND ref = ?', [errs.length === c.phones.length ? 'erro' : 'parcial', errs[0].slice(0, 300), brand, kind, String(ref).slice(0, 120)]);
  try { PlatPush.notify('anuncios', { title: title || `Anúncios · ${PA.BRANDS[brand] || 'Mentez'}`, body: text.replace(/\*/g, '').split('\n').slice(0, 3).join(' '), url: url || `/anuncios/${brand}/painel` }); } catch { /* sem push */ }
  return true;
}
const week = (d = brt()) => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = t.getUTCFullYear(); return `${y}-S${String(Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)).padStart(2, '0')}`; };
const head = (brand, t) => `*${t}* · ${PA.BRANDS[brand]}`;

// Uma marca: confere tudo e envia o que for novo
async function checkBrand(c, brand, { force = false } = {}) {
  const cfg = await PA.configOf(brand).catch(() => ({}));
  const sent = [];
  const go = async (kind, ref, text, o) => { if (c.kinds[kind] && await send(c, brand, kind, ref, text, o)) sent.push(kind); };
  const link = `${panel()}/anuncios/${brand}/painel`;
  // conta: conexão com o Google perdida
  if (cfg.refresh_enc && cfg.error) await go('conta', `con:${brt().toISOString().slice(0, 10)}`, `${head(brand, '⚠️ Conexão com o Google Ads caiu')}\n${cfg.error}\nReconecte em ${panel()}/anuncios`);
  if (!GAA.connected(cfg) || !cfg.customerId) return sent;
  // conta: conversões recusadas pelo Google nas últimas 24h
  const rej = await T.pone("SELECT COUNT(*) n, MAX(error) e FROM plat_ads_conv WHERE brand = ? AND status = 'erro' AND created_at >= NOW() - INTERVAL 1 DAY", [brand]).catch(() => null);
  if (Number(rej?.n)) await go('conta', `conv:${brt().toISOString().slice(0, 10)}`, `${head(brand, '⚠️ Conversões recusadas pelo Google')}\n${rej.n} conversão(ões) não entraram nas últimas 24h.\nMotivo: ${String(rej.e || '').slice(0, 160)}\n${panel()}/anuncios`);
  // conta suspensa/cancelada e anúncios reprovados
  try {
    const [cu] = await GAA.asPlatform(brand, () => GAA.search('SELECT customer.status FROM customer LIMIT 1'));
    const st = cu?.customer?.status;
    if (st && st !== 'ENABLED') await go('conta', `status:${st}:${brt().toISOString().slice(0, 10)}`, `${head(brand, '🚫 Conta do Google Ads não está ativa')}\nSituação: ${({ SUSPENDED: 'suspensa', CANCELED: 'cancelada', CLOSED: 'encerrada' })[st] || st}. Os anúncios não estão rodando. Confira em ads.google.com (pagamento e políticas).`);
    const ads = await GAA.asPlatform(brand, () => GAA.search("SELECT campaign.name, ad_group_ad.ad.id, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.policy_topic_entries FROM ad_group_ad WHERE ad_group_ad.policy_summary.approval_status = 'DISAPPROVED' AND ad_group_ad.status = 'ENABLED' AND campaign.status = 'ENABLED' LIMIT 20"));
    for (const r of ads) {
      const topics = (r.adGroupAd?.policySummary?.policyTopicEntries || []).map((t) => POLICY[t.topic] || String(t.topic || '').replace(/_/g, ' ').toLowerCase()).filter(Boolean);
      await go('reprovado', `ad:${r.adGroupAd?.ad?.id}:${topics.join(',')}`.slice(0, 120), `${head(brand, '❌ Anúncio reprovado')}\nCampanha: ${r.campaign?.name}\nMotivo do Google: ${topics.join(', ') || 'não informado'}\nAjuste os textos em ${panel()}/anuncios/${brand}/campanhas`);
    }
  } catch (e) { if (!/não está|not/i.test(e.message)) console.error(`alertas (${brand}):`, e.message); }
  // ritmo, campanha sem resultado, resumo: usam o painel completo
  const needDash = c.kinds.ritmo || c.kinds.semresultado || (c.kinds.resumo && (force || isMondayMorning()));
  if (needDash) {
    const Dash = await import('./platadsdash.js');
    const d = await Dash.dashboard(brand, 7).catch((e) => { console.error(`alertas (${brand}):`, e.message); return null; });
    if (d) {
      const pc = d.pacing; const ym = brt().toISOString().slice(0, 7);
      if (pc.goal && pc.ok && pc.day >= 3 && pc.projected > pc.goal * 1.1) await go('ritmo', `${ym}:${week()}`, `${head(brand, '📈 Gasto acima do ritmo')}\nNo ritmo atual o mês fecha em *${BRL(pc.projected)}*, acima da verba de ${BRL(pc.goal)}.\nGasto até hoje: ${BRL(pc.spent)} · orçamentos ativos: ${BRL(pc.dailyOn)}/dia.\nReduza os orçamentos em ${link}`);
      const M = Dash.MODEL[brand];
      for (const x of d.campaigns) {
        if (x.status !== 'ENABLED' || x.leads || x.conversions || x.clicks < 20 || x.cost < Math.max(100, x.budget * 3)) continue;
        await go('semresultado', `${x.id}:${week()}`, `${head(brand, '💸 Campanha gastando sem resultado')}\n“${x.name}” gastou *${BRL(x.cost)}* e teve ${x.clicks} cliques em 7 dias, sem nenhum ${M.words.lead}.\nRevise as buscas e palavras-chave ou pause em ${link}`);
      }
      if (c.kinds.resumo && (force || isMondayMorning())) {
        const t = d.totals; const u = d.unit; const top = d.recs.find((r) => r.level === 'alta') || d.recs[0];
        const lines = [`${head(brand, '🗓️ Resumo da semana')}`, `Investimento: *${BRL(t.cost)}* · ${t.clicks} cliques${t.clicks ? ` (${BRL(t.cost / t.clicks)} cada)` : ''}`,
          `${M.leadName}: *${t.leads}*${t.leads ? ` (${BRL(t.cost / t.leads)} cada)` : ''}`, `${M.buyName}: *${t.pats}*${u.cac != null ? ` · CAC ${BRL(u.cac)}` : ''}${u.ratio != null ? ` · LTV/CAC ${u.ratio.toFixed(1).replace('.', ',')}` : ''}`,
          pc.goal ? `Mês: ${BRL(pc.spent)} de ${BRL(pc.goal)} (projeção ${BRL(pc.projected)})` : '', top ? `\nPrincipal recomendação: ${top.title}` : '', link].filter(Boolean);
        await go('resumo', force ? `teste:${Date.now()}` : week(), lines.join('\n'));
      }
    }
  }
  // novo cliente vindo de anúncio (só os que chegaram depois de ligar os alertas)
  const buyKinds = brand === 'mentez' ? ['assinatura'] : ['destaque'];
  const since = c.since ? c.since.slice(0, 19).replace('T', ' ') : '2100-01-01';
  const buys = await T.pq(`SELECT id, kind, campaign, value FROM plat_ads_conv WHERE brand = ? AND kind IN (${buyKinds.map(() => '?').join(',')}) AND created_at >= CONVERT_TZ(?, '+00:00', '-03:00') AND created_at >= NOW() - INTERVAL 2 DAY ORDER BY id LIMIT 10`, [brand, ...buyKinds, since]).catch(() => []);
  const names = { ...(cfg.names || {}) };
  for (const id of new Set(buys.map((r) => String(r.campaign || '')).filter((x) => /^\d+$/.test(x) && !names[x]))) {
    try { const [x] = await GAA.asPlatform(brand, () => GAA.search(`SELECT campaign.name FROM campaign WHERE campaign.id = ${id}`)); if (x?.campaign?.name) names[id] = x.campaign.name; } catch { /* fica o número */ }
  }
  for (const r of buys) await go('venda', `conv:${r.id}`, `${head(brand, brand === 'mentez' ? '🎉 Novo assinante vindo de anúncio' : '🎉 Destaque pago vindo de anúncio')}\n${Number(r.value) ? `Valor: *${BRL(r.value)}*\n` : ''}Campanha: ${names[r.campaign] || r.campaign || 'não identificada'}`);
  return sent;
}
const isMondayMorning = () => { const d = brt(); return d.getUTCDay() === 1 && d.getUTCHours() >= 8; };
const quiet = () => { const h = brt().getUTCHours(); return h >= 21 || h < 7; };

export async function tick({ anyHour = false } = {}) {
  const c = await config();
  if (!c.on || !c.phones.length || (quiet() && !anyHour)) return;
  await migrate();
  for (const b of Object.keys(PA.BRANDS)) if (c.brands[b]) await checkBrand(c, b).catch((e) => console.error(`alertas (${b}):`, e.message));
}

// Botão “Enviar teste”: mensagem curta + resumo da semana de cada marca conectada
export async function test() {
  const c = await config();
  if (!c.phones.length) throw new Error('Cadastre ao menos um número e salve antes de testar.');
  await migrate();
  await send(c, 'mentez', 'teste', `t:${Date.now()}`, '✅ *Alertas dos anúncios ligados*\nVocê vai receber aqui os avisos dos anúncios da Mentez e do Bem-Estar Mental.', { title: 'Alertas dos anúncios', url: '/anuncios' });
  for (const b of Object.keys(PA.BRANDS)) if (c.brands[b]) await checkBrand({ ...c, kinds: { resumo: true } }, b, { force: true }).catch(() => {});
}
