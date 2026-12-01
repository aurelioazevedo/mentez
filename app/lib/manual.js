// Base de conhecimento (manual da Mentez): arquivos Markdown em app/manual/, um por módulo.
// Carregados uma vez na memória e divididos em trechos (cada “## seção”). A busca é local (sem IA, sem banco):
// palavras normalizadas (sem acento, sem plural) com peso maior no título e nas palavras-chave do artigo.
// O Zelo (ajuda dentro do sistema e atendimento ao paciente) recebe só os trechos mais relevantes — poucos tokens.
// Para manter o manual atualizado: ao mudar uma funcionalidade, edite o .md do módulo (veja manual/LEIA-ME.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { md } from './siteblog.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'manual');

const STOP = new Set('a o e é de da do das dos em no na nos nas um uma uns umas para pra por com como que se ou ao aos à às mais menos seu sua seus suas meu minha eu você voce ele ela isso esse essa este esta ja já nao não sim tem ter ser foi vai qual quais quando onde porque pois ate até sobre entre depois antes também tambem muito pouco cada todo toda todos todas lá la aqui ali então entao fazer faço faco consigo posso pode podem quero queria preciso gostaria saber'.split(' '));
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const stem = (w) => (w.length > 4 ? w.replace(/(oes|aes|ais|eis|ns)$/, (m) => ({ oes: 'ao', aes: 'ao', ais: 'al', eis: 'el', ns: 'm' }[m])).replace(/(es|s)$/, '') : w);
export function tokens(s) { return norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem); }

function parse(file) {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8').replace(/\r/g, '');
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  const meta = {};
  if (m) for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  const body = m ? raw.slice(m[0].length) : raw;
  const slug = file.replace(/\.md$/, '').replace(/^\d+-/, '');
  const title = meta.titulo || (/^#\s+(.+)$/m.exec(body) || [])[1] || slug;
  const a = { slug, file, title, summary: meta.resumo || '', icon: meta.icone || 'book', order: Number(meta.ordem) || 99, audience: meta.publico || 'equipe', updated: meta.atualizado || '', keywords: meta.palavras || '', body: body.replace(/^#\s+.+\n/, '').trim() };
  // trechos: introdução + cada “## seção”
  a.sections = [];
  let cur = { heading: '', lines: [] };
  for (const l of a.body.split('\n')) {
    const h = /^##\s+(.+)$/.exec(l);
    if (h) { if (cur.lines.join('').trim() || cur.heading) a.sections.push(cur); cur = { heading: h[1].trim(), lines: [] }; } else cur.lines.push(l);
  }
  a.sections.push(cur);
  a.sections = a.sections.map((s) => ({ heading: s.heading, text: s.lines.join('\n').trim(), anchor: anchorOf(s.heading) })).filter((s) => s.text || s.heading);
  return a;
}
export const anchorOf = (h) => norm(h).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

let DB = null;
export function load(force = false) {
  if (DB && !force) return DB;
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /^\d+-.+\.md$/.test(f)) : [];
  const articles = files.map(parse).sort((x, y) => x.order - y.order);
  const chunks = [];
  for (const a of articles) {
    const head = tokens(`${a.title} ${a.keywords}`);
    for (const s of a.sections) {
      const toks = tokens(`${s.heading} ${s.text}`);
      const tf = new Map(); for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      const hd = new Set(tokens(s.heading));
      chunks.push({ a, s, tf, len: toks.length || 1, head: new Set(head), hd });
    }
  }
  const df = new Map(); for (const c of chunks) for (const t of new Set([...c.tf.keys(), ...c.head])) df.set(t, (df.get(t) || 0) + 1);
  const avg = chunks.reduce((n, c) => n + c.len, 0) / (chunks.length || 1);
  DB = { articles, chunks, df, avg, N: chunks.length };
  return DB;
}

// Busca: devolve os trechos mais relevantes (BM25 simplificado + bônus no título, palavras-chave e subtítulo)
export function search(q, { audience = 'equipe', limit = 8 } = {}) {
  const db = load(); const qt = [...new Set(tokens(q))];
  if (!qt.length) return [];
  const out = [];
  for (const c of db.chunks) {
    if (audience !== 'todos' && c.a.audience !== audience) continue;
    let sc = 0; let hit = 0;
    for (const t of qt) {
      const idf = Math.log(1 + (db.N - (db.df.get(t) || 0) + 0.5) / ((db.df.get(t) || 0) + 0.5));
      const f = c.tf.get(t) || 0;
      if (f) { sc += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * c.len / db.avg)); hit++; }
      if (c.head.has(t)) { sc += idf * 0.9; hit++; }
      if (c.hd.has(t)) sc += idf * 1.2;
    }
    if (sc > 0) out.push({ score: sc * (hit >= Math.min(2, qt.length) ? 1 : 0.6), a: c.a, s: c.s });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, limit);
}

// Contexto curto para a IA: os trechos mais úteis, com link de cada um (limite de caracteres)
export function context(q, { audience = 'equipe', max = 2600, limit = 5 } = {}) {
  const hits = search(q, { audience, limit });
  let out = ''; const seen = new Set();
  for (const h of hits) {
    const key = `${h.a.slug}#${h.s.anchor}`; if (seen.has(key)) continue; seen.add(key);
    const block = `### ${h.a.title}${h.s.heading ? ` › ${h.s.heading}` : ''} (/ajuda/${h.a.slug}${h.s.anchor ? `#${h.s.anchor}` : ''})\n${h.s.text}\n\n`;
    if (out.length + block.length > max) { if (!out) out = block.slice(0, max); break; }
    out += block;
  }
  return out.trim();
}
// Índice curto (títulos e resumos) para a IA saber o que existe
export function outline(audience = 'equipe') {
  return load().articles.filter((a) => a.audience === audience).map((a) => `- ${a.title} (/ajuda/${a.slug}): ${a.summary}`).join('\n');
}

export const list = (audience = 'equipe') => load().articles.filter((a) => audience === 'todos' || a.audience === audience);
export const bySlug = (slug) => load().articles.find((a) => a.slug === slug) || null;

// HTML do artigo: subtítulos com âncora (para o sumário e para os links da busca)
export function render(a) {
  return md(a.body).replace(/<h2>([\s\S]*?)<\/h2>/g, (m, t) => `<h2 id="${anchorOf(t.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'))}">${t}</h2>`);
}
