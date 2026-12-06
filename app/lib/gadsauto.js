// Google Ads automático: prepara a conta (conversões com etiquetas, tag no site, marcação automática) e cria uma
// campanha de pesquisa por página publicada (site e landing pages), com textos gerados pela IA a partir do conteúdo
// da própria página. Tudo nasce PAUSADO: a clínica revisa e ativa.
import * as Sites from './sites.js';
import * as Brand from './brand.js';
import * as Gads from './gads.js';
import * as GAA from './gadsapi.js';
import * as Tenancy from './tenancy.js';
import { q, getSetting, setSetting } from './db.js';

// Seções que descrevem o serviço (valores ficam de fora: preço não entra em anúncio de psicologia)
const SKIP = new Set(['valores', 'contato', 'form', 'agendamento']);
const NOKEY = new Set(['price', 'pix', 'amount', 'date', 'time', 'vagas', 'cta', 'button', 'success']); // preço, Pix e dados de agenda não entram
const txt = (v) => String(v || '').replace(/\s+/g, ' ').trim();

export async function pages() {
  const base = await Sites.siteUrl().catch(() => '');
  const rows = await q("SELECT path, kind, published FROM sites WHERE published IS NOT NULL ORDER BY kind = 'site' DESC, path").catch(() => []);
  return rows.map((r) => {
    const s = Sites.parse(r.published) || {};
    const name = txt(r.path ? s.name || r.path : 'Site principal');
    return { path: r.path, kind: r.kind, name, url: base ? `${base}${r.path ? `/${r.path}` : '/'}` : '', site: s };
  }).filter((p) => p.url);
}

// Resumo do conteúdo da página para a IA (título, abertura, temas, abordagem, modalidades, dúvidas)
export function brief(site) {
  const out = [txt(site?.seo?.title), txt(site?.seo?.description)];
  for (const s of Array.isArray(site?.sections) ? site.sections : []) {
    if (!s.on || SKIP.has(s.type)) continue;
    for (const [k, v] of Object.entries(s)) {
      if (k === 'type' || k === 'on' || k === 'titleB' || NOKEY.has(k) || typeof v === 'number' || typeof v === 'boolean' || v == null) continue;
      if (typeof v === 'string') out.push(txt(v));
      else if (Array.isArray(v)) out.push(v.map((x) => (typeof x === 'string' ? txt(x) : [txt(x?.t || x?.name), txt(x?.d || x?.role)].filter(Boolean).join(': '))).filter(Boolean).join('; '));
    }
  }
  return out.filter(Boolean).join('\n').slice(0, 2000);
}

// Cidade da clínica já no formato do Google (para começar a segmentação por local)
const geoCache = new Map();
export async function defaultGeo() {
  await Brand.load(); const b = Brand.get();
  const city = txt(b.city); if (!city) return [];
  const key = `${Tenancy.current()?.slug}|${city}|${b.uf}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const items = await GAA.geoSuggest(`${city}${b.uf ? ` ${b.uf}` : ''}`).catch(() => null);
  if (!items) return [];
  const g = items.filter((x) => x.type === 'City').slice(0, 1).map((x) => ({ id: x.id, name: x.name.split(',').slice(0, 2).join(',') }));
  geoCache.set(key, g);
  return g;
}

// Etapa 1 do automático: conversões (cria as 3 ações, pega as etiquetas e liga a tag no site) e marcação automática
export async function prepare() {
  const steps = [];
  const g = await Gads.config();
  if (Gads.on(g) && Object.keys(g.conv).length === 3) steps.push({ ok: true, t: `Conversões já ligadas (tag ${g.tagId}, 3 etiquetas)` });
  else {
    try { const o = await GAA.setupConversions(); steps.push({ ok: true, t: `Conversões criadas no Google Ads; tag ${o.tagId} e etiquetas salvas no Mentez e ligadas no site` }); }
    catch (e) { steps.push({ ok: false, t: `Conversões: ${e.message}` }); }
  }
  try { steps.push({ ok: true, t: (await GAA.ensureAutoTagging()) ? 'Marcação automática (gclid) ligada na conta' : 'Marcação automática (gclid) já estava ligada' }); }
  catch (e) { steps.push({ ok: false, t: `Marcação automática: ${e.message}` }); }
  const c = await Gads.config();
  return { steps, conv: Gads.on(c) && Object.keys(c.conv).length === 3 };
}

export async function created() {
  try { const a = JSON.parse((await getSetting('gads_auto')) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}

// Etapa 2 do automático: uma campanha (pausada) para a página
export async function forPage({ path, daily, geo, extra, userId }) {
  const p = (await pages()).find((x) => x.path === String(path || ''));
  if (!p) throw new Error('Página não encontrada ou não publicada.');
  await Brand.load(); const b = Brand.get();
  const ai = await Gads.generateAds({ services: txt(extra).slice(0, 300), city: b.place || b.city || '', modality: 'ambos', page: brief(p.site), userId });
  if (!ai.ok) throw new Error(ai.error || 'A IA não gerou o anúncio.');
  const ok = (x) => !x.over && !x.risks.length;
  const headlines = ai.headlines.filter(ok).map((x) => x.text); const descriptions = ai.descriptions.filter(ok).map((x) => x.text);
  if (headlines.length < 3 || descriptions.length < 2) throw new Error('A IA gerou poucos textos dentro dos limites e das normas. Tente de novo.');
  const c = await Gads.config();
  const stamp = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const name = (p.kind === 'site' ? 'Site' : `Landing · ${p.name}`).slice(0, 90) + ` · ${stamp}`;
  const geoIds = (Array.isArray(geo) ? geo : String(geo || '').split(/\n/)).map((x) => String(x).replace(/\D/g, '')).filter(Boolean);
  const o = await GAA.createCampaign({ name, daily, headlines, descriptions, keywords: ai.keywords, negatives: ai.negatives, geo: geoIds, finalUrl: p.url, bidding: Gads.on(c) && Object.keys(c.conv).length ? 'conversoes' : 'cliques' });
  const list = await created();
  list.unshift({ id: o.id, name: o.name, path: p.path, url: p.url, headlines, descriptions, keywords: ai.keywords, at: new Date().toISOString() });
  await setSetting('gads_auto', JSON.stringify(list.slice(0, 40)));
  return { id: o.id, name: o.name, headlines: headlines.length, descriptions: descriptions.length, keywords: ai.keywords.length };
}
