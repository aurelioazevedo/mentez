// Bancos de imagens grátis para os blogs (das clínicas e do Bem-Estar Mental): Pexels, Pixabay e Openverse.
// Pexels e Pixabay pedem chave (grátis, configurada no Painel → Blog Bem-Estar → Imagens); o Openverse funciona sem chave.
// A imagem escolhida é baixada uma vez, reduzida e gravada em WebP leve (ocupa pouco disco), com o crédito do autor.
import sharp from 'sharp';
import crypto from 'node:crypto';
import * as T from './tenancy.js';

const URLS = {
  pexels: () => process.env.STOCK_PEXELS_URL || 'https://api.pexels.com/v1',
  pixabay: () => process.env.STOCK_PIXABAY_URL || 'https://pixabay.com/api',
  openverse: () => process.env.STOCK_OPENVERSE_URL || 'https://api.openverse.org/v1',
};
// só baixa imagens destes servidores (nunca de um endereço qualquer)
const IMG_HOSTS = /^https:\/\/(images\.pexels\.com|pixabay\.com|cdn\.pixabay\.com|[a-z0-9.-]*staticflickr\.com|live\.staticflickr\.com|upload\.wikimedia\.org|[a-z0-9.-]*openverse\.org|images\.rawpixel\.com|[a-z0-9.-]*\.?wikimedia\.org)\//i;
// só em testes locais (variável de ambiente): aceita imagens do servidor falso
const okUrl = (u) => IMG_HOSTS.test(String(u || '')) || (!!process.env.STOCK_TEST_HOST && String(u || '').startsWith(process.env.STOCK_TEST_HOST));
export const LABEL = { pexels: 'Pexels', pixabay: 'Pixabay', openverse: 'Openverse' };

// ---------- configuração (banco da plataforma; chaves seladas) ----------
async function getS(k) { return (await T.pone('SELECT v FROM platform_settings WHERE k = ?', [k]))?.v || null; }
async function setS(k, v) { await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]); }
const open = (v) => { try { return v ? T.unseal(v).key : ''; } catch { return ''; } };
export async function config() {
  let c = {}; try { c = JSON.parse((await getS('stock_cfg')) || '{}'); } catch { /* padrão */ }
  return { pexels: open(c.pexels), pixabay: open(c.pixabay), auto: c.auto !== false, openverse: c.openverse !== false };
}
export async function saveConfig(b) {
  const cur = await config();
  const k = (n) => (b[`${n}_clear`] ? '' : String(b[n] || '').trim() || cur[n]);
  const px = k('pexels'); const pb = k('pixabay');
  await setS('stock_cfg', JSON.stringify({ pexels: px ? T.seal({ key: px }) : null, pixabay: pb ? T.seal({ key: pb }) : null, auto: !!b.auto, openverse: !!b.openverse }));
}
const providers = (c) => [c.pexels && 'pexels', c.pixabay && 'pixabay', c.openverse && 'openverse'].filter(Boolean);
export async function ready() { return providers(await config()).length > 0; }

// ---------- busca ----------
async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mentez/1.0 (blog)', ...headers }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
async function searchOne(prov, c, q, per, page = 1) {
  if (prov === 'pexels') {
    const d = await getJson(`${URLS.pexels()}/search?query=${encodeURIComponent(q)}&per_page=${per}&orientation=landscape&locale=pt-BR&page=${page}`, { Authorization: c.pexels });
    return (d.photos || []).map((x) => ({ provider: 'pexels', id: String(x.id), thumb: x.src?.medium, full: x.src?.large2x || x.src?.original, w: x.width, h: x.height, alt: x.alt || '', author: x.photographer || '', authorUrl: x.photographer_url || '', page: x.url || '', license: 'Licença Pexels' }));
  }
  if (prov === 'pixabay') {
    const d = await getJson(`${URLS.pixabay()}/?key=${encodeURIComponent(c.pixabay)}&q=${encodeURIComponent(q)}&lang=pt&image_type=photo&orientation=horizontal&safesearch=true&per_page=${Math.max(3, per)}&page=${page}`);
    return (d.hits || []).map((x) => ({ provider: 'pixabay', id: String(x.id), thumb: x.webformatURL, full: x.largeImageURL, w: x.imageWidth, h: x.imageHeight, alt: String(x.tags || '').split(',').slice(0, 3).join(', '), author: x.user || '', authorUrl: x.user_id ? `https://pixabay.com/users/${x.user}-${x.user_id}/` : '', page: x.pageURL || '', license: 'Licença Pixabay' }));
  }
  const d = await getJson(`${URLS.openverse()}/images/?q=${encodeURIComponent(q)}&page_size=${per}&license_type=commercial&mature=false&aspect_ratio=wide&size=large&page=${page}`);
  return (d.results || []).filter((x) => x.url && okUrl(x.url)).map((x) => ({ provider: 'openverse', id: String(x.id), thumb: x.thumbnail || x.url, full: x.url, w: x.width, h: x.height, alt: x.title || '', author: x.creator || '', authorUrl: x.creator_url || '', page: x.foreign_landing_url || '', license: `${String(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim() }));
}
// Busca em todos os bancos ligados (os resultados se intercalam)
export async function search(q, { per = 12, page = 1 } = {}) {
  const c = await config();
  const query = String(q || '').trim().slice(0, 80);
  if (!query) return [];
  const lists = await Promise.all(providers(c).map((p) => searchOne(p, c, query, per, page).catch((e) => { console.error(`imagens (${p}):`, e.message); return []; })));
  const out = []; const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i] && l[i].full && (l[i].w || 1) >= (l[i].h || 0)) out.push(l[i]);
  return out.slice(0, per * 2);
}

// Termos em inglês por tema (o Openverse e os acervos têm mais fotos assim) — imagens calmas, sem sofrimento explícito
export const THEME_QUERY = {
  ansiedade: 'calm breathing nature', depressao: 'sunlight window hope', terapia: 'therapy conversation armchair', relacionamentos: 'couple talking coffee',
  estresse: 'relax workspace plants', luto: 'autumn leaves calm', tdah: 'focus notebook desk', autoestima: 'woman smiling mirror', trauma: 'calm lake morning',
  panico: 'calm breathing ocean', traumas: 'calm lake morning', fobias: 'calm path forest', toc: 'organized calm desk', autismo: 'child puzzle play', bipolaridade: 'balance stones nature', alimentar: 'healthy breakfast table', dependencia: 'sunrise road hope', sexualidade: 'couple holding hands', lgbtqia: 'rainbow friends together',
  familia: 'family together home', infancia: 'child playing drawing', sono: 'peaceful bedroom morning', burnout: 'rest hammock nature', geral: 'mindfulness calm nature',
};
const PT_EN = [[/ansiedad|ansios|pânico|panico/, 'ansiedade'], [/depress|tristeza/, 'depressao'], [/terapia|psicólog|psicolog|sessão|sessao/, 'terapia'], [/relacion|casal|namor|casament/, 'relacionamentos'],
  [/estresse|stress|trabalho/, 'estresse'], [/luto|perda/, 'luto'], [/tdah|atenção|atencao|foco/, 'tdah'], [/autoestima|autoconfian/, 'autoestima'], [/trauma/, 'trauma'], [/família|familia|pais|mãe|pai/, 'familia'],
  [/criança|crianca|infân|infan|filho/, 'infancia'], [/sono|insônia|insonia|dormir/, 'sono'], [/burnout|esgotament/, 'burnout']];
export function queryFor(title, tema = '') {
  const t = String(title || '').toLowerCase();
  const hit = THEME_QUERY[tema] ? tema : (PT_EN.find(([re]) => re.test(t)) || [])[1];
  return THEME_QUERY[hit] || THEME_QUERY.geral;
}

// ---------- download e compressão ----------
// Grava pequeno: no máximo 1600 px de largura, WebP qualidade 66 com o maior esforço de compressão
export async function fetchImage(item, { maxW = 1600, quality = 66 } = {}) {
  if (!okUrl(item.full)) throw new Error('Endereço de imagem não permitido.');
  const r = await fetch(item.full, { headers: { 'User-Agent': 'Mentez/1.0 (blog)' }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
  if (!r.ok) throw new Error(`Não foi possível baixar a imagem (${r.status}).`);
  if (r.url && !okUrl(r.url)) throw new Error('Endereço de imagem não permitido.');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 25 * 1024 * 1024) throw new Error('Imagem grande demais.');
  const { data, info } = await sharp(buf, { limitInputPixels: 80e6 }).rotate().resize({ width: maxW, height: maxW, fit: 'inside', withoutEnlargement: true })
    .webp({ quality, effort: 6, smartSubsample: true }).toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, bytes: data.length, orig: buf.length };
}
export const creditOf = (it) => [it.author ? `Foto: ${it.author}` : 'Foto', LABEL[it.provider] || it.provider, it.provider === 'openverse' && it.license ? it.license : ''].filter(Boolean).join(' · ');
export const creditJson = (it) => JSON.stringify({ text: creditOf(it), url: it.page || it.authorUrl || '', provider: it.provider, id: it.id });
export const keyOf = (it) => `${it.provider}:${it.id}`;
// token curto para a escolha na tela (evita mandar a URL da imagem como dado livre do formulário)
export function pack(it) { return Buffer.from(JSON.stringify({ p: it.provider, i: it.id, f: it.full, a: it.alt, au: it.author, u: it.page || it.authorUrl, l: it.license })).toString('base64url'); }
export function unpack(s) {
  try { const o = JSON.parse(Buffer.from(String(s || ''), 'base64url').toString('utf8')); if (!LABEL[o.p] || !okUrl(o.f)) return null; return { provider: o.p, id: String(o.i).slice(0, 40), full: o.f, alt: String(o.a || '').slice(0, 200), author: String(o.au || '').slice(0, 100), page: String(o.u || '').slice(0, 300), license: String(o.l || '').slice(0, 40) }; } catch { return null; }
}
export const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 10);

// Miniaturas da busca passam pelo servidor (a política de segurança das telas só aceita imagens do próprio domínio)
const thumbCache = new Map();
export async function thumbProxy(req, res) {
  const u = String(req.query.u || '');
  if (!okUrl(u) && !/^https:\/\/api\.openverse\.org\/v1\/images\/[\w-]+\/thumb\/?$/.test(u)) return res.status(400).end();
  try {
    let hit = thumbCache.get(u);
    if (!hit) {
      const r = await fetch(u, { headers: { 'User-Agent': 'Mentez/1.0 (blog)' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return res.status(404).end();
      const buf = Buffer.from(await r.arrayBuffer());
      const data = await sharp(buf, { limitInputPixels: 60e6 }).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 60 }).toBuffer();
      hit = data; thumbCache.set(u, data); if (thumbCache.size > 300) thumbCache.delete(thumbCache.keys().next().value);
    }
    res.set({ 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).type('image/webp').send(hit);
  } catch { res.status(404).end(); }
}
export const thumbUrl = (base, it) => `${base}?u=${encodeURIComponent(it.thumb || '')}`;
