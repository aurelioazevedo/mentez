// Painel de desempenho do Google Ads: junta as métricas do Google (custo, cliques, conversões) com o CRM
// (contatos e quem virou paciente) e gera recomendações explicáveis. Nada é pausado sozinho: cada recomendação
// tem um botão e a clínica decide.
import { q } from './db.js';
import * as GAA from './gadsapi.js';
import * as Gads from './gads.js';

const BRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (v) => `${Math.round(Number(v || 0) * 100)}%`;
const low = (t) => String(t || '').toLowerCase().trim();

// Contatos do CRM vindos de anúncio, por campanha e por palavra-chave
async function crm(days) {
  const rows = await q(`SELECT c.ad_campaign, c.ad_keyword,
      (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = c.patient_id AND a.status = 'realizada' AND c.patient_id IS NOT NULL) AS done
    FROM crm_cards c WHERE c.ad_at >= DATE_SUB(CURDATE(), INTERVAL ${days - 1} DAY) AND c.ad_source = 'google'`).catch(() => []);
  const byC = new Map(); const byK = new Map();
  for (const r of rows) {
    const p = Number(r.done) > 0 ? 1 : 0;
    if (r.ad_campaign) { const o = byC.get(String(r.ad_campaign)) || { leads: 0, pats: 0 }; o.leads++; o.pats += p; byC.set(String(r.ad_campaign), o); }
    if (r.ad_keyword) { const k = `${r.ad_campaign || ''}|${low(r.ad_keyword)}`; const o = byK.get(k) || { leads: 0, pats: 0 }; o.leads++; o.pats += p; byK.set(k, o); }
  }
  return { byC, byK };
}

export async function dashboard(days = 30) {
  const d = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const perf = await GAA.performance(d);
  const { byC, byK } = await crm(d);
  const g = await Gads.config();
  const camps = perf.campaigns.map((c) => { const k = byC.get(c.id) || { leads: 0, pats: 0 }; return { ...c, leads: k.leads, pats: k.pats, ctr: c.impressions ? c.clicks / c.impressions : 0, cpc: c.clicks ? c.cost / c.clicks : 0 }; });
  // a palavra-chave do CRM vem do {keyword} do anúncio (texto da palavra-chave): junta por campanha + texto
  const kws = perf.keywords.map((k) => { const x = byK.get(`${k.campaign}|${low(k.text)}`) || { leads: 0, pats: 0 }; return { ...k, leads: x.leads, pats: x.pats, ctr: k.impressions ? k.clicks / k.impressions : 0 }; });
  const tot = camps.reduce((o, c) => { for (const f of ['cost', 'clicks', 'impressions', 'conversions', 'leads', 'pats']) o[f] += c[f]; return o; }, { cost: 0, clicks: 0, impressions: 0, conversions: 0, leads: 0, pats: 0 });
  // ranking: pacientes, depois contatos, depois custo por contato
  const ranked = [...camps].sort((a, b) => b.pats - a.pats || b.leads - a.leads || (a.leads ? a.cost / a.leads : 1e9) - (b.leads ? b.cost / b.leads : 1e9) || b.clicks - a.clicks);
  return { days: d, totals: tot, campaigns: ranked, keywords: kws.sort((a, b) => b.cost - a.cost), terms: perf.terms, assets: perf.assets, partial: perf.partial, recs: recommend({ camps, kws, terms: perf.terms, assets: perf.assets, tot, convOn: Gads.on(g) && Object.keys(g.conv).length === 3, days: d }) };
}

// Regras (limiares conservadores: com pouco dado, a recomendação é esperar)
// w: palavras e links (clínica: contato/paciente; Painel da Mentez: cadastro/assinante etc.)
export const WORDS = { lead: 'contato', leads: 'contatos', pat: 'paciente', pats: 'pacientes', convHref: '/marketing/google-ads#automatico', convHow: 'Use o Automático ou “Configurar conversões automaticamente”.', bad: 'vagas, curso, grátis', badWhat: 'o atendimento', ctr: 'o comum em saúde é 3% a 6%', ctrTip: 'cite o serviço e a cidade' };
export function recommend({ camps, kws, terms, assets, tot, convOn, days, w = WORDS }) {
  const out = [];
  const add = (level, title, text, action) => out.push({ level, title, text, action });
  const perLead = tot.leads ? tot.cost / tot.leads : 0;
  if (!convOn) add('alta', 'Ligue as conversões', `Sem conversões, o Google não sabe quais cliques viram ${w.lead} e não consegue otimizar. ${w.convHow}`, { kind: 'link', href: w.convHref, label: 'Ligar conversões' });
  if (tot.clicks < 30 && camps.some((c) => c.status === 'ENABLED')) add('info', 'Ainda há poucos dados', `Foram ${tot.clicks} cliques em ${days} dias. Antes de pausar algo, espere cerca de 2 semanas ou 30 cliques por campanha: decisões com pouco dado costumam errar.`);
  for (const c of camps) {
    if (c.status !== 'ENABLED') continue;
    const spentNoResult = c.cost >= Math.max(100, perLead * 3) && !c.leads && !c.conversions && c.clicks >= 20;
    if (spentNoResult) add('alta', `Pausar “${c.name}”?`, `Gastou ${BRL(c.cost)} e ${c.clicks} cliques em ${days} dias sem nenhum ${w.lead}. Revise palavras-chave e página de destino, ou pause.`, { kind: 'pause-camp', id: c.id, label: 'Pausar campanha', confirm: `Pausar a campanha “${c.name}”? Ela para de veicular e de gastar.` });
    if (c.lostBudget >= 0.2 && (c.leads || c.conversions)) {
      const nd = Math.min(5000, Math.ceil(c.budget * 1.3));
      add('media', `Aumentar o orçamento de “${c.name}”`, `Traz resultado (${c.leads} ${w.lead}(s)), mas deixou de aparecer em ${pct(c.lostBudget)} das buscas por falta de orçamento. Sugestão: de ${BRL(c.budget)} para ${BRL(nd)} por dia.`, { kind: 'budget', id: c.id, daily: nd, label: `Mudar para ${BRL(nd)}/dia`, confirm: `Mudar o orçamento de “${c.name}” para ${BRL(nd)} por dia?` });
    }
    if (c.lostRank >= 0.5 && c.impressions >= 100) add('media', `“${c.name}” aparece pouco por classificação`, `Perdeu ${pct(c.lostRank)} das buscas pela classificação do anúncio. Deixe títulos mais ligados às palavras-chave e confira a página de destino.`, { kind: 'edit', id: c.id, label: 'Editar campanha' });
    if (c.impressions >= 300 && c.ctr < 0.02) add('media', `Poucos cliques em “${c.name}”`, `Só ${(c.ctr * 100).toFixed(1).replace('.', ',')}% de quem viu o anúncio clicou (${w.ctr}). Revise os títulos: ${w.ctrTip}.`, { kind: 'edit', id: c.id, label: 'Editar campanha' });
  }
  for (const k of kws) {
    if (k.status !== 'ENABLED') continue;
    // gastou mais do que um contato costuma custar, sem nenhum contato
    if (k.clicks >= 15 && !k.conversions && !k.leads && k.cost >= Math.max(30, perLead)) add('alta', `Pausar a palavra-chave “${k.text}”?`, `${k.clicks} cliques e ${BRL(k.cost)} em ${days} dias, sem nenhum ${w.lead} (campanha “${k.campaignName}”).`, { kind: 'pause-kw', res: k.res, label: 'Pausar palavra-chave', confirm: `Pausar a palavra-chave “${k.text}”?` });
  }
  const kwSet = new Set(kws.map((k) => low(k.text)));
  for (const t of terms) {
    if (t.status === 'EXCLUDED' || t.status === 'ADDED' || kwSet.has(low(t.term))) continue;
    if (t.clicks >= 3 && !t.conversions && t.cost >= 10) add('media', `Negativar a busca “${t.term}”?`, `Gerou ${t.clicks} cliques e ${BRL(t.cost)} sem ${w.lead}. Se não tem a ver com ${w.badWhat} (ex.: ${w.bad}), adicione como palavra negativa.`, { kind: 'neg', id: t.campaign, term: t.term, label: 'Adicionar como negativa', confirm: `Adicionar “${t.term}” como palavra negativa na campanha “${t.campaignName}”?` });
  }
  const lowA = assets.filter((a) => a.label === 'LOW');
  if (lowA.length) add('baixa', `${lowA.length} texto(s) com desempenho baixo`, `O Google marcou como “baixo”: ${lowA.slice(0, 4).map((a) => `“${a.text}”`).join(', ')}. Troque por outros no editor da campanha.`, { kind: 'edit', id: lowA[0].campaign, label: 'Editar campanha' });
  const best = camps.filter((c) => c.leads > 0).sort((a, b) => a.cost / a.leads - b.cost / b.leads)[0];
  if (best && camps.filter((c) => c.leads > 0).length > 1) add('info', `Melhor campanha: “${best.name}”`, `${best.leads} ${w.lead}(s), ${BRL(best.cost / best.leads)} por ${w.lead}${best.pats ? ` e ${best.pats} ${w.pat}(s)` : ''}. Considere passar orçamento das campanhas sem resultado para ela.`);
  const order = { alta: 0, media: 1, baixa: 2, info: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]).slice(0, 25);
}
