// Evolução do paciente (Fase 2 dos mapas): junta, só com o que é do próprio profissional, os mapas das sessões,
// os registros, as escalas e o humor para mostrar o processo: temas recorrentes, linha do tempo, objetivos terapêuticos,
// o que preparar para a próxima sessão e (opcional, com IA e autorização do paciente) um panorama do processo.
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import * as Rec from './records.js';
import * as SMap from './sessionmap.js';
import * as Scales from './scales.js';
import * as Mood from './mood.js';
import * as PsyDocs from './psydocs.js';

let ok = false;
async function migrate() {
  if (ok) return;
  await q(`CREATE TABLE IF NOT EXISTS patient_goals (id INT AUTO_INCREMENT PRIMARY KEY, patient_id INT NOT NULL, author_id INT NOT NULL, title_enc TEXT NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'andamento', progress TINYINT NOT NULL DEFAULT 0, note_enc TEXT NULL, position INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, INDEX (patient_id, author_id)) ENGINE=InnoDB`);
  await q(`CREATE TABLE IF NOT EXISTS patient_overview (patient_id INT NOT NULL, author_id INT NOT NULL, data_enc MEDIUMTEXT NOT NULL, sessions INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (patient_id, author_id)) ENGINE=InnoDB`);
  ok = true;
}
const dec = (v) => { try { return v ? decrypt(v) : ''; } catch { return ''; } };
const ymd = (d) => (d instanceof Date ? d.toISOString() : String(d || '')).slice(0, 10);

// ---------- objetivos terapêuticos (definidos pelo profissional) ----------
export const GOAL_ST = { andamento: 'Em andamento', alcancado: 'Alcançado', pausado: 'Pausado' };
export async function goals(pid, aid) {
  await migrate();
  return (await q('SELECT * FROM patient_goals WHERE patient_id = ? AND author_id = ? ORDER BY status = \'alcancado\', position, id', [pid, aid])).map((g) => ({ ...g, title: dec(g.title_enc), note: dec(g.note_enc) }));
}
export async function addGoal(pid, aid, title) {
  await migrate(); const t = String(title || '').trim().slice(0, 200); if (!t) throw new Error('Escreva o objetivo.');
  await q('INSERT INTO patient_goals (patient_id, author_id, title_enc) VALUES (?,?,?)', [pid, aid, encrypt(t)]);
}
export async function updateGoal(id, pid, aid, b) {
  await migrate();
  const st = GOAL_ST[b.status] ? b.status : 'andamento';
  const pr = Math.max(0, Math.min(100, Number(b.progress) || 0));
  await q('UPDATE patient_goals SET status = ?, progress = ?, note_enc = ?, title_enc = COALESCE(?, title_enc) WHERE id = ? AND patient_id = ? AND author_id = ?',
    [st, st === 'alcancado' ? 100 : pr, b.note ? encrypt(String(b.note).slice(0, 600)) : null, b.title ? encrypt(String(b.title).slice(0, 200)) : null, id, pid, aid]);
}
export async function removeGoal(id, pid, aid) { await migrate(); await q('DELETE FROM patient_goals WHERE id = ? AND patient_id = ? AND author_id = ?', [id, pid, aid]); }

// ---------- temas recorrentes nos mapas das sessões (sem IA) ----------
const STOP = new Set('a o e de da do das dos em no na nos nas um uma com sem por para que se ao aos à às sua seu suas seus muito mais pouco ter ser estar foi com'.split(' '));
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => (w.length > 5 ? w.slice(0, 5) : w));
function similar(a, b) { const A = new Set(a); const B = new Set(b); const inter = [...A].filter((x) => B.has(x)).length; return inter && inter / Math.min(A.size, B.size) >= 0.6; }
export function recurring(maps) {
  // maps: [{ date, recordId, map }], do mais antigo ao mais novo
  const groups = [];
  for (const m of maps) for (const b of m.map.branches) for (const it of b.items) {
    const toks = norm(it.t); if (!toks.length) continue;
    let g = groups.find((x) => x.type === b.type && similar(x.toks, toks));
    if (!g) { g = { type: b.type, label: it.t, toks, hits: [] }; groups.push(g); }
    if (!g.hits.some((h) => h.recordId === m.recordId)) g.hits.push({ date: m.date, recordId: m.recordId, text: it.t });
    g.label = it.t; // o texto mais recente
  }
  const total = maps.length;
  return groups.filter((g) => g.hits.length >= 2).map((g) => {
    const last = g.hits[g.hits.length - 1].date; const lastMap = maps[maps.length - 1]?.date;
    return { ...g, count: g.hits.length, total, last, still: last === lastMap };
  }).sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : -1)).slice(0, 24);
}

// ---------- tudo que a tela precisa ----------
export async function data(p, aid) {
  await migrate();
  const recs = await Rec.forPatient(p.id, aid, { asc: true });
  const ids = await SMap.idsFor(p.id, aid);
  const maps = [];
  for (const r of recs) if (ids.has(r.id)) { const m = await SMap.get(r.id, aid); if (m) maps.push({ date: ymd(r.record_date), recordId: r.id, map: m }); }
  const scales = (await Scales.history(p.id)).filter((s) => s.status === 'respondido' && s.res).map((s) => ({ inst: s.instrument, date: ymd(s.answered_at), score: Number(s.res.score), max: Scales.INSTRUMENTS[s.instrument]?.max || 27, short: Scales.INSTRUMENTS[s.instrument]?.short || s.instrument, band: Scales.bandLabel(s.instrument, Number(s.res.score)), mcid: Scales.INSTRUMENTS[s.instrument]?.mcid || 0 })).reverse();
  const mood = (await Mood.history(p.id, 180).catch(() => [])).map((m) => ({ date: ymd(m.day), label: m.e.label, emoji: m.e.emoji, tone: m.e.tone, intensity: Number(m.intensity) })).reverse();
  const gl = await goals(p.id, aid);
  const ov = await one('SELECT * FROM patient_overview WHERE patient_id = ? AND author_id = ?', [p.id, aid]);
  let overview = null; if (ov) { try { overview = { ...JSON.parse(dec(ov.data_enc)), at: ov.created_at, sessions: ov.sessions }; } catch { overview = null; } }
  return { recs, maps, recurring: recurring(maps), scales, mood, goals: gl, overview, prep: prepare({ recs, maps, scales, mood, goals: gl }) };
}

// Preparar a próxima sessão (sem IA): combinados e pontos de atenção do último mapa, objetivos em andamento,
// escalas que mudaram e humor desde a última sessão
export function prepare({ recs, maps, scales, mood, goals: gl }) {
  const last = recs[recs.length - 1] || null;
  const lastMap = maps[maps.length - 1] || null;
  const items = (type) => (lastMap?.map.branches.find((b) => b.type === type)?.items || []).map((i) => i.t);
  const byInst = {}; for (const s of scales) (byInst[s.inst] = byInst[s.inst] || []).push(s);
  const scaleChanges = Object.values(byInst).map((l) => { const a = l[l.length - 1]; const b = l[l.length - 2]; return { ...a, prev: b?.score ?? null, delta: b ? a.score - b.score : null, relevant: b ? Math.abs(a.score - b.score) >= (a.mcid || 1) : false }; });
  const since = last ? ymd(last.record_date) : null;
  const moodSince = since ? mood.filter((m) => m.date > since) : mood.slice(-7);
  return { last: last ? { date: ymd(last.record_date), demand: last.demand } : null, lastMapDate: lastMap?.date || null, combinados: items('combinados'), atencao: items('atencao'),
    goals: gl.filter((g) => g.status === 'andamento'), scaleChanges, moodSince, hard: moodSince.filter((m) => m.tone === 'dif').length };
}

// ---------- panorama do processo com IA (opcional) ----------
const SYSTEM = `Você ajuda psicólogas e psicólogos no Brasil a enxergar o processo terapêutico de um paciente ao longo das sessões.
Você recebe os registros (evoluções) escritos pela(o) psicóloga(o), com datas, sem identificação. Use SOMENTE o que está escrito.
Regras:
- Nunca invente, não diagnostique, não sugira CID, hipótese diagnóstica, medicação ou conduta clínica. Não julgue o paciente.
- Refira-se ao paciente como {paciente}. Mantenha “Pessoa 1”, “Pessoa 2”… exatamente como estão.
- Datas sempre no formato dd/mm/aaaa, iguais às dos registros.
- Frases curtas, português do Brasil, linguagem técnica e respeitosa.
Responda só com um JSON válido:
{"panorama": "2 a 4 frases sobre o percurso até aqui",
 "temas": [{"tema": "até 6 palavras", "datas": ["dd/mm/aaaa"], "tendencia": "novo|recorrente|diminuindo|resolvido"}],
 "padroes": [{"situacao": "...", "emocao": "...", "comportamento": "...", "datas": ["dd/mm/aaaa"]}],
 "mudancas": [{"data": "dd/mm/aaaa", "texto": "mudança relatada"}],
 "pendencias": ["combinados ou temas que ficaram em aberto"],
 "proxima_sessao": ["pontos que a(o) psicóloga(o) pode retomar, tirados dos registros"]}
No máximo 8 temas, 4 padrões, 8 mudanças, 6 pendências e 5 pontos para a próxima sessão.`;
export async function generateOverview(p, aid) {
  await migrate();
  const recs = (await Rec.forPatient(p.id, aid, { asc: true })).filter((r) => r.kind === 'evolucao' || r.kind === 'anamnese').slice(-12);
  if (recs.length < 2) return { ok: false, error: 'O panorama precisa de pelo menos 2 registros seus deste paciente.' };
  const br = (d) => ymd(d).split('-').reverse().join('/');
  const text = recs.map((r) => `### ${br(r.record_date)} (${r.kind === 'anamnese' ? 'anamnese' : 'sessão'})\n${r.demand ? `Demanda: ${r.demand}\n` : ''}${String(r.text || '').slice(0, 3500)}`).join('\n\n');
  const masked = SMap.maskPeople(PsyDocs.pseudonymize(text, p));
  const doc = await PsyDocs.aiConfig(); const k = await PsyDocs.aiKeyFor(doc, aid);
  if (k.error) return { ok: false, error: k.error };
  const w = await PsyDocs.aiWrite(k, SYSTEM, `Registros (sem identificação), do mais antigo ao mais recente:\n"""\n${masked.text.slice(0, 60000)}\n"""`, { effort: 'medium' });
  if (w.model) await PsyDocs.logUse(aid, k, 'panorama', w.model, w.inTok, w.outTok, w.cost);
  if (!w.ok) return { ok: false, error: w.refusal ? 'A IA não conseguiu montar o panorama.' : w.error };
  let j; try { j = JSON.parse(w.text.slice(w.text.indexOf('{'), w.text.lastIndexOf('}') + 1)); } catch { return { ok: false, error: 'A IA não devolveu o panorama no formato esperado. Tente de novo.' }; }
  const first = String(p.social_name || p.name || 'paciente').trim().split(/\s+/)[0];
  const un = (s) => { let t = String(s || ''); for (const [tag, nm] of masked.back.sort((a, b) => b[0].length - a[0].length)) t = t.split(tag).join(nm); return t.replace(/\{paciente\}/g, first).slice(0, 600); };
  const arr = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []);
  const out = {
    panorama: un(j.panorama),
    temas: arr(j.temas, 8).map((t) => ({ tema: un(t.tema), datas: arr(t.datas, 12).map(String), tendencia: ['novo', 'recorrente', 'diminuindo', 'resolvido'].includes(t.tendencia) ? t.tendencia : 'recorrente' })),
    padroes: arr(j.padroes, 4).map((x) => ({ situacao: un(x.situacao), emocao: un(x.emocao), comportamento: un(x.comportamento), datas: arr(x.datas, 8).map(String) })),
    mudancas: arr(j.mudancas, 8).map((x) => ({ data: String(x.data || ''), texto: un(x.texto) })),
    pendencias: arr(j.pendencias, 6).map(un), proxima: arr(j.proxima_sessao, 5).map(un),
  };
  await q('INSERT INTO patient_overview (patient_id, author_id, data_enc, sessions) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE data_enc = VALUES(data_enc), sessions = VALUES(sessions), created_at = NOW()', [p.id, aid, encrypt(JSON.stringify(out)), recs.length]);
  return { ok: true };
}
export async function removeOverview(pid, aid) { await migrate(); await q('DELETE FROM patient_overview WHERE patient_id = ? AND author_id = ?', [pid, aid]); }

// ---------- “Pergunte ao prontuário”: resposta só a partir dos registros do profissional, com datas e trechos ----------
const ASK = `Você ajuda uma(um) psicóloga(o) no Brasil a consultar os PRÓPRIOS registros de sessão de um paciente.
Você recebe os registros (com datas, sem identificação) e uma pergunta. Responda SOMENTE com o que está escrito nos registros.
Regras:
- Se a resposta não estiver nos registros, diga exatamente: "Não encontrei isso nos seus registros." e deixe as fontes vazias.
- Nunca invente, não diagnostique, não sugira CID, hipótese diagnóstica, medicação ou conduta clínica.
- Cite as datas (dd/mm/aaaa) em que a informação aparece. Refira-se ao paciente como {paciente}; mantenha “Pessoa 1”, “Pessoa 2”… como estão.
- Resposta curta e objetiva (até 6 frases), em português do Brasil.
Responda só com um JSON válido: {"resposta": "...", "fontes": [{"data": "dd/mm/aaaa", "trecho": "citação curta e literal do registro"}]} (no máximo 6 fontes).`;
export async function ask(p, aid, question) {
  const recs = (await Rec.forPatient(p.id, aid, { asc: true })).filter((r) => r.kind === 'evolucao' || r.kind === 'anamnese').slice(-40);
  if (!recs.length) return { ok: false, error: 'Ainda não há registros seus deste paciente para consultar.' };
  const br = (d) => ymd(d).split('-').reverse().join('/');
  const text = recs.map((r) => `### ${br(r.record_date)} (${r.kind === 'anamnese' ? 'anamnese' : 'sessão'})\n${r.demand ? `Demanda: ${r.demand}\n` : ''}${String(r.text || '').slice(0, 3000)}`).join('\n\n');
  const masked = SMap.maskPeople(PsyDocs.pseudonymize(`${text}\n\n@@PERGUNTA@@ ${question}`, p));
  const [body, qMasked] = masked.text.split('@@PERGUNTA@@');
  const doc = await PsyDocs.aiConfig(); const k = await PsyDocs.aiKeyFor(doc, aid);
  if (k.error) return { ok: false, error: k.error };
  const w = await PsyDocs.aiWrite(k, ASK, `Registros (sem identificação), do mais antigo ao mais recente:\n"""\n${body.slice(-80000)}\n"""\n\nPergunta: ${String(qMasked || '').trim()}`, { effort: 'low' });
  if (w.model) await PsyDocs.logUse(aid, k, 'pergunta', w.model, w.inTok, w.outTok, w.cost);
  if (!w.ok) return { ok: false, error: w.refusal ? 'A IA não conseguiu responder a esta pergunta.' : w.error };
  let j; try { j = JSON.parse(w.text.slice(w.text.indexOf('{'), w.text.lastIndexOf('}') + 1)); } catch { j = { resposta: w.text, fontes: [] }; }
  const first = String(p.social_name || p.name || 'paciente').trim().split(/\s+/)[0];
  const un = (s) => { let t = String(s || ''); for (const [tag, nm] of masked.back.sort((a, b) => b[0].length - a[0].length)) t = t.split(tag).join(nm); return t.replace(/\{paciente\}/g, first).slice(0, 1500); };
  const byDate = new Map(recs.map((r) => [br(r.record_date), r.id]));
  const fontes = (Array.isArray(j.fontes) ? j.fontes.slice(0, 6) : []).map((f) => ({ data: String(f.data || ''), trecho: un(f.trecho).slice(0, 400), recordId: byDate.get(String(f.data || '')) || null }));
  return { ok: true, resposta: un(j.resposta), fontes, n: recs.length };
}
