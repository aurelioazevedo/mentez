// Instrumentos (testes, escalas e questionários): motor declarativo.
// Cada instrumento é um arquivo JSON em conteudo/instrumentos/ com itens, opções, regras de
// pontuação (soma, média, contagem, itens invertidos, subescalas), faixas, itens críticos (alertas),
// público, respondente, fonte, licença e validação brasileira. Só entram no sistema os arquivos
// válidos e com "publicado": true (texto conferido com a fonte oficial e licença de uso verificada).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'conteudo', 'instrumentos');
export const RESPONDENT = { paciente: 'O próprio paciente', responsavel: 'Pai, mãe ou responsável', professor: 'Professor(a)', profissional: 'Profissional (entrevista)' };
export const CATEGORY = {
  humor: 'Humor e depressão', ansiedade: 'Ansiedade', estresse: 'Estresse', trauma: 'Trauma', substancias: 'Álcool e outras substâncias',
  tdah: 'Atenção e hiperatividade', perinatal: 'Perinatal', geral: 'Saúde mental geral', processos: 'Processos terapêuticos', infantil: 'Infância e adolescência',
};
const RULES = ['sum', 'mean', 'count'];

// ---------- validação ----------
export function validate(d, file = '') {
  const err = [];
  const e = (m) => err.push(`${file || d?.key || '?'}: ${m}`);
  if (!d || typeof d !== 'object') return [`${file}: não é um objeto`];
  if (!/^[a-z][a-z0-9]{1,19}$/.test(d.key || '')) e('key inválida (a-z0-9, até 20)');
  for (const f of ['short', 'title', 'domain', 'intro', 'source', 'license']) if (!d[f] || typeof d[f] !== 'string') e(`falta "${f}"`);
  if (d.category && !CATEGORY[d.category]) e(`categoria desconhecida: ${d.category}`);
  if (d.respondent && !RESPONDENT[d.respondent]) e(`respondente desconhecido: ${d.respondent}`);
  if (d.ages && !(Array.isArray(d.ages) && d.ages.length === 2 && d.ages[0] <= d.ages[1])) e('ages deve ser [mín, máx]');
  const sets = { default: d.options, ...(d.optionSets || {}) };
  for (const [k, s] of Object.entries(sets)) {
    if (k === 'default' && s === undefined) continue;
    if (!Array.isArray(s) || s.length < 2 || s.some((o) => !Array.isArray(o) || typeof o[0] !== 'string' || !Number.isInteger(o[1]))) e(`opções "${k}" inválidas`);
    else if (new Set(s.map((o) => o[1])).size !== s.length) e(`opções "${k}" com valores repetidos`);
  }
  if (!Array.isArray(d.items) || !d.items.length) e('sem itens');
  const n = d.items?.length || 0;
  (d.items || []).forEach((it, i) => {
    const t = typeof it === 'string' ? it : it?.t;
    if (!t || typeof t !== 'string') e(`item ${i + 1} sem texto`);
    const o = typeof it === 'object' ? it.opts : null;
    if (o ? !sets[o] : !sets.default) e(`item ${i + 1}: conjunto de opções ${o || 'padrão'} não existe`);
  });
  const inRange = (arr) => Array.isArray(arr) && arr.length && arr.every((x) => Number.isInteger(x) && x >= 1 && x <= n);
  for (const s of d.scales || []) {
    if (!s.key || !s.label) e('subescala sem key/label');
    if (s.items !== 'all' && !inRange(s.items)) e(`subescala ${s.key}: itens fora do intervalo`);
    if (s.rule && !RULES.includes(s.rule)) e(`subescala ${s.key}: regra ${s.rule} desconhecida`);
    if (s.rule === 'count' && !Number.isInteger(s.atLeast)) e(`subescala ${s.key}: "count" exige atLeast`);
    if (s.bands) checkBands(s.bands, `subescala ${s.key}`, e);
  }
  if (d.primary && !(d.scales || []).some((s) => s.key === d.primary)) e(`primary "${d.primary}" não é uma subescala`);
  if (d.bands) checkBands(d.bands, 'faixas', e);
  if (d.reverse && !inRange(d.reverse)) e('reverse com itens fora do intervalo');
  for (const a of d.alerts || []) if (!inRange([a.item]) || !Number.isInteger(a.min ?? 1) || !a.msg) e('alerta inválido (item, min, msg)');
  if (d.sections) for (const s of d.sections) if (!inRange([s.from]) || !s.title) e('seção inválida (from, title)');
  return err;
}
function checkBands(b, what, e) {
  if (!Array.isArray(b) || !b.length) return e(`${what}: vazio`);
  for (let i = 0; i < b.length; i++) {
    if (!Array.isArray(b[i]) || typeof b[i][0] !== 'number' || typeof b[i][1] !== 'number' || typeof b[i][2] !== 'string' || b[i][0] > b[i][1]) return e(`${what}: faixa ${i + 1} inválida`);
    if (i && b[i][0] <= b[i - 1][0]) return e(`${what}: faixas fora de ordem`);
  }
}

// ---------- normalização ----------
const optsOf = (d, it) => (typeof it === 'object' && it.opts ? d.optionSets[it.opts] : d.options);
export function normalize(d) {
  const itemDefs = d.items.map((it) => (typeof it === 'string' ? { t: it } : { ...it }));
  itemDefs.forEach((it, i) => { it.options = optsOf(d, d.items[i]); it.rev = !!it.rev || (d.reverse || []).includes(i + 1); });
  const range = (opts) => { const v = opts.map((o) => o[1]); return [Math.min(...v), Math.max(...v)]; };
  const idx = (s) => (s.items === 'all' ? itemDefs.map((_, i) => i) : s.items.map((x) => x - 1));
  const maxOf = (s, ix) => {
    if (s.max != null) return s.max;
    if (s.rule === 'count') return ix.length;
    const m = (s.mult || 1);
    if (s.rule === 'mean') return range(itemDefs[ix[0]].options)[1] * m;
    return ix.reduce((a, i) => a + range(itemDefs[i].options)[1], 0) * m;
  };
  let scales = (d.scales || []).map((s) => { const ix = idx(s); return { rule: 'sum', mult: 1, ...s, idx: ix, max: maxOf(s, ix) }; });
  if (!scales.length) { const ix = itemDefs.map((_, i) => i); scales = [{ key: 'total', label: 'Total', rule: 'sum', mult: 1, idx: ix, bands: d.bands, max: maxOf({ max: d.max }, ix), mcid: d.mcid }]; }
  const primary = scales.find((s) => s.key === (d.primary || scales[0].key));
  const alerts = (d.alerts || []).map((a) => ({ idx: a.item - 1, min: a.min ?? 1, msg: a.msg, title: a.title || `item ${a.item} do ${d.short} positivo` }));
  return {
    ...d, itemDefs, items: itemDefs.map((it) => it.t), options: d.options || itemDefs[0].options, scales, primaryKey: primary.key,
    max: primary.max, bands: primary.bands || [], mcid: primary.mcid ?? d.mcid ?? 0, alerts,
    alertItem: alerts[0]?.idx ?? null, // compatibilidade: primeiro item crítico (0-based)
    respondent: d.respondent || 'paciente', category: d.category || 'geral', minutes: d.minutes || Math.max(2, Math.round(itemDefs.length / 5)),
  };
}

// ---------- pontuação ----------
export const bandIdx = (bands, score) => { let k = -1; (bands || []).forEach(([a], i) => { if (score >= a) k = i; }); return k; };
const round = (v) => Math.round(v * 100) / 100;
export function score(I, answers) {
  const vals = I.itemDefs.map((it, i) => {
    const v = Number(answers[i]);
    return it.options.some((o) => o[1] === v) ? v : NaN;
  });
  if (vals.some((v) => Number.isNaN(v))) return null;
  const scored = vals.map((v, i) => { if (!I.itemDefs[i].rev) return v; const r = I.itemDefs[i].options.map((o) => o[1]); return Math.max(...r) + Math.min(...r) - v; });
  const sub = {};
  for (const s of I.scales) {
    const xs = s.idx.map((i) => scored[i]);
    let v = s.rule === 'count' ? xs.filter((x) => x >= s.atLeast).length : xs.reduce((a, b) => a + b, 0);
    if (s.rule === 'mean') v = round(v / xs.length);
    v = round(v * (s.mult || 1));
    sub[s.key] = { score: v, band: bandIdx(s.bands, v) };
  }
  const p = sub[I.primaryKey];
  const hits = I.alerts.filter((a) => vals[a.idx] >= a.min);
  return { score: p.score, band: p.band, sub, alert: hits.length > 0, alerts: hits.map((a) => a.msg) };
}

// ---------- carga ----------
export function load(dir = DIR) {
  const out = {}; const errors = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { return { list: out, errors: [`pasta ${dir} não encontrada`] }; }
  for (const f of files) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (x) { errors.push(`${f}: JSON inválido (${x.message})`); continue; }
    const v = validate(d, f);
    if (v.length) { errors.push(...v); continue; }
    if (d.publicado !== true) continue; // rascunho: texto ainda não conferido ou licença pendente
    if (out[d.key]) { errors.push(`${f}: key repetida ${d.key}`); continue; }
    out[d.key] = normalize(d);
  }
  return { list: out, errors };
}
