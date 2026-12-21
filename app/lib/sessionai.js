// IA na sessão: grava (com autorização do paciente), transcreve e redige o rascunho da evolução,
// que a(o) psicóloga(o) revisa antes de salvar no prontuário.
// - O áudio fica criptografado em partes no banco só até a transcrição e é apagado em seguida.
// - A transcrição e o rascunho ficam criptografados até salvar ou descartar (no máximo 7 dias).
// - A redação usa a mesma IA e chave configuradas em Documentos psicológicos → Escrita com IA.
import { q, one, getSetting, setSetting } from './db.js';
import { can } from './perm.js';
import { encrypt, decrypt, encryptBuf, decryptBuf } from './crypto.js';
import { nowLocal } from './time.js';
import * as AP from './aiproviders.js';
import * as Agent from './agent.js';
import * as PsyDocs from './psydocs.js';
import * as Live from './live.js';
import * as RT from './richtext.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const MAX_BYTES = 24 * 1024 * 1024; // limite de arquivo dos provedores de transcrição (25 MB)
export const MAX_CHUNK = 3 * 1024 * 1024;
const IDLE_MIN = 8; // sem receber áudio há 8 min: a gravação acabou (o navegador manda uma parte a cada 10 s)
export const DEFAULT_TEMPLATE = `Demanda e temas trazidos:
Intervenções e técnicas utilizadas:
Observações clínicas (humor, afeto, comportamento):
Evolução em relação às sessões anteriores:
Tarefas e encaminhamentos combinados:
Plano para a próxima sessão:`;
const DEFAULTS = { enabled: false, users: [], sttProvider: 'groq', sttModel: 'whisper-large-v3-turbo', sttBaseUrl: '', useHistory: true, maxMin: 110, template: DEFAULT_TEMPLATE };

export async function config() {
  let c = {};
  try { c = JSON.parse((await getSetting('session_ai')) || '{}'); } catch { /* padrão */ }
  const out = { ...DEFAULTS, ...c };
  if (!AP.STT[out.sttProvider]) out.sttProvider = 'groq';
  if (!out.sttModel) out.sttModel = AP.STT[out.sttProvider].models[0] || '';
  try { out.sttKey = c.stt_key_enc ? decrypt(c.stt_key_enc) : ''; } catch { out.sttKey = ''; }
  delete out.stt_key_enc;
  return out;
}
export function checkInput(b) {
  const p = AP.STT[b.sttProvider] ? b.sttProvider : 'groq';
  if (!String(b.sttModel || '').trim()) return 'Informe o modelo de transcrição.';
  if (p === 'custom' && AP.checkUrl(b.sttBaseUrl)) return AP.checkUrl(b.sttBaseUrl);
  const k = String(b.stt_key || '').trim();
  if (k && AP.checkKey(p, k)) return AP.checkKey(p, k);
  return null;
}
export async function saveConfig(b) {
  const cur = await config();
  const sttProvider = AP.STT[b.sttProvider] ? b.sttProvider : 'groq';
  let key = cur.sttKey && cur.sttProvider === sttProvider ? cur.sttKey : '';
  if (b.stt_key_remove) key = '';
  if (String(b.stt_key || '').trim()) key = String(b.stt_key).trim();
  await setSetting('session_ai', JSON.stringify({
    enabled: !!b.enabled, users: [].concat(b.users || []).map(Number).filter((n) => n > 0),
    sttProvider, sttModel: String(b.sttModel || '').trim().slice(0, 80), sttBaseUrl: String(b.sttBaseUrl || '').trim().slice(0, 300),
    useHistory: !!b.useHistory, maxMin: Math.min(180, Math.max(10, Number(b.maxMin) || DEFAULTS.maxMin)),
    template: String(b.template || '').trim().slice(0, 3000) || DEFAULT_TEMPLATE, stt_key_enc: key ? encrypt(key) : null,
  }));
}
export const allowed = (c, user) => !!c.enabled && ['admin', 'psicologo'].includes(user.role) && can(user, 'prontuario') && (!c.users.length || c.users.includes(user.id));

// Chave da transcrição: a cadastrada aqui; senão reaproveita uma chave do mesmo provedor (sua, de documentos ou do atendente).
export async function sttKeyFor(c, userId) {
  const base = { provider: c.sttProvider, model: c.sttModel, baseUrl: c.sttBaseUrl };
  const own = await PsyDocs.userAi(userId);
  const doc = await PsyDocs.aiConfig();
  const ownOk = own.key && own.provider === c.sttProvider && doc.keyMode !== 'clinica';
  if (ownOk && doc.keyMode === 'profissional') return { ...base, key: own.key, owner: 'profissional' };
  if (c.sttKey) return { ...base, key: c.sttKey, owner: 'clinica' };
  if (doc.clinicKey && doc.provider === c.sttProvider) return { ...base, key: doc.clinicKey, owner: 'clinica' };
  const ag = await Agent.config();
  const agk = Agent.keyForProvider(ag, c.sttProvider);
  if (agk) return { ...base, key: agk.key, owner: 'clinica' };
  if (ownOk) return { ...base, key: own.key, owner: 'profissional' };
  return { error: `Falta a chave de transcrição (${AP.STT[c.sttProvider].label}) em Configurações → IA na sessão.` };
}

// ---------- autorização do paciente ----------
export async function consentOf(p) {
  const l = await one(`SELECT id, decided_at FROM consent_links WHERE patient_id = ? AND status = 'aceito' AND docs LIKE '%"kind":"gravacao_ia"%' ORDER BY decided_at DESC LIMIT 1`, [p.id]);
  const marks = [l?.decided_at && { at: String(l.decided_at), how: 'termo digital' }, p.ai_rec_paper_at && { at: String(p.ai_rec_paper_at), how: 'termo em papel' }].filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1));
  const last = marks[0];
  const revoked = p.ai_rec_revoked_at ? String(p.ai_rec_revoked_at) : null;
  if (last && (!revoked || last.at > revoked)) return { ok: true, at: last.at, how: last.how };
  return { ok: false, revoked };
}
export const markPaper = (pid) => q('UPDATE patients SET ai_rec_paper_at = NOW() WHERE id = ?', [pid]);
export const revoke = (pid) => q('UPDATE patients SET ai_rec_revoked_at = NOW() WHERE id = ?', [pid]);

// ---------- gravações ----------
const shape = (r) => r && ({ ...r, transcript: r.transcript_enc ? safe(r.transcript_enc) : '', draft: r.draft_enc ? safe(r.draft_enc) : '', alerts: r.alerts_enc ? safe(r.alerts_enc) : '' });
function safe(x) { try { return decrypt(x); } catch { return ''; } }
export const get = async (id) => shape(await one('SELECT * FROM session_rec WHERE id = ?', [id]));
export const openFor = async (pid, uid) => (await q("SELECT * FROM session_rec WHERE patient_id = ? AND user_id = ? AND status IN ('gravando','processando','pronto','erro') AND COALESCE(step, '') <> 'juntada' ORDER BY id DESC LIMIT 5", [pid, uid])).map(shape);
export const chunkCount = async (id) => Number((await one('SELECT COUNT(*) n FROM session_rec_chunks WHERE rec_id = ?', [id])).n);

async function apptFor(pid) {
  const a = await one(`SELECT id FROM appointments WHERE patient_id = ? AND status NOT IN ('cancelada','falta') AND DATE(starts_at) = CURDATE()
    ORDER BY ABS(TIMESTAMPDIFF(MINUTE, starts_at, NOW())) LIMIT 1`, [pid]);
  return a?.id || null;
}
export async function start(patient, user, { source = 'gravacao', mime = '', apptId = null } = {}) {
  // sessão informada (teleconsulta) só vale se for deste paciente
  const appt = apptId ? (await one('SELECT id FROM appointments WHERE id = ? AND patient_id = ?', [apptId, patient.id]))?.id : null;
  const r = await q('INSERT INTO session_rec (patient_id, user_id, appointment_id, source, mime) VALUES (?,?,?,?,?)',
    [patient.id, user.id, appt || await apptFor(patient.id), source === 'arquivo' ? 'arquivo' : 'gravacao', String(mime || '').slice(0, 80) || null]);
  return r.insertId;
}
export async function addChunk(rec, seq, buf) {
  if (rec.status !== 'gravando') return { ok: false, error: 'Esta gravação já foi encerrada.' };
  if (!buf?.length) return { ok: true, bytes: rec.bytes };
  if (rec.bytes + buf.length > MAX_BYTES) return { ok: false, limit: true, error: 'A gravação chegou ao limite de tamanho (cerca de 2 horas). Encerre para gerar o rascunho.' };
  const r = await q('INSERT IGNORE INTO session_rec_chunks (rec_id, seq, data) VALUES (?,?,?)', [rec.id, seq, encryptBuf(buf)]);
  if (r.affectedRows) await q('UPDATE session_rec SET bytes = bytes + ? WHERE id = ?', [buf.length, rec.id]);
  return { ok: true, bytes: rec.bytes + (r.affectedRows ? buf.length : 0) };
}
export async function finish(rec, durationS) {
  if (rec.status !== 'gravando') return;
  await q("UPDATE session_rec SET status = 'processando', step = 'transcrevendo', duration_s = ?, error = NULL WHERE id = ?", [Math.max(0, Math.min(6 * 3600, Number(durationS) || 0)), rec.id]);
  launch(rec.id);
}
export async function fromText(patient, user, text, { apptId = null, notes = false } = {}) {
  const r = await q("INSERT INTO session_rec (patient_id, user_id, appointment_id, source, status, step, transcript_enc, mime) VALUES (?,?,?, 'texto', 'processando', 'redigindo', ?, ?)",
    [patient.id, user.id, apptId || await apptFor(patient.id), encrypt(String(text).slice(0, 200000)), notes ? 'notas' : null]);
  setImmediate(() => run(r.insertId).catch((e) => console.error('IA na sessão', e.message)));
  return r.insertId;
}
export async function retry(rec) {
  if (rec.status !== 'erro') return { ok: false, error: 'Nada para tentar de novo.' };
  if (!rec.transcript_enc && !(await chunkCount(rec.id))) return { ok: false, error: 'O áudio desta gravação já foi apagado. Grave de novo ou cole a transcrição.' };
  await q("UPDATE session_rec SET status = 'processando', step = ?, error = NULL, resumes = 0 WHERE id = ?", [rec.transcript_enc ? 'redigindo' : 'transcrevendo', rec.id]);
  launch(rec.id);
  return { ok: true };
}
export async function discard(rec) {
  await q('DELETE FROM session_rec_chunks WHERE rec_id = ?', [rec.id]);
  await q("UPDATE session_rec SET status = 'descartado', transcript_enc = NULL, draft_enc = NULL, alerts_enc = NULL, partial_enc = NULL WHERE id = ?", [rec.id]);
}
export async function markSaved(recId, userId, patientId, recordId) {
  const rec = await one("SELECT id FROM session_rec WHERE id = ? AND user_id = ? AND patient_id = ? AND status = 'pronto'", [recId, userId, patientId]);
  if (!rec) return false;
  await q('DELETE FROM session_rec_chunks WHERE rec_id = ?', [rec.id]);
  await q("UPDATE session_rec SET status = 'salvo', record_id = ?, transcript_enc = NULL, draft_enc = NULL, alerts_enc = NULL WHERE id = ?", [recordId, rec.id]);
  return true;
}

const SYSTEM = `Você ajuda psicólogas e psicólogos no Brasil a registrar a evolução da sessão no prontuário (Resolução CFP nº 01/2009 e Código de Ética Profissional do Psicólogo).
Você recebe a transcrição automática de uma sessão, sem identificação de quem fala: deduza pelo contexto o que é fala da(o) psicóloga(o) e o que é fala do paciente.

Regras:
- Português técnico, claro, objetivo e conciso: registre o essencial para a continuidade do cuidado, não uma ata. Não transcreva falas longas; use citação curta só quando for clinicamente relevante.
- Siga exatamente as seções do modelo, na mesma ordem e com os mesmos títulos. Texto simples: sem Markdown, sem asteriscos.
- Refira-se ao paciente como {paciente}. Não escreva nomes de outras pessoas: use a relação (mãe, chefe, parceiro, amiga).
- Nunca invente. Não registre diagnóstico, CID ou hipótese diagnóstica que a(o) psicóloga(o) não tenha dito. Seção sem conteúdo: "Não abordado.".
- A transcrição automática pode conter erros: palavra importante duvidosa ou trecho confuso, sinalize com [verificar].
- Ao final, numa linha sozinha, escreva exatamente "PONTOS DE ATENÇÃO:" e, abaixo, em tópicos curtos iniciados por "- ", sinais que pedem atenção da(o) psicóloga(o) (ideação suicida, autolesão, violência, abuso, uso de substâncias, risco a terceiros, crise), cada um com o motivo. Se não houver, escreva "- Nenhum identificado.".`;

async function step(id, s) { await q('UPDATE session_rec SET step = ? WHERE id = ?', [s, id]); }
async function fail(id, msg) { await q("UPDATE session_rec SET status = 'erro', step = NULL, error = ? WHERE id = ?", [String(msg).slice(0, 300), id]); Live.emit('sessao-ia'); }

// Transcreve o áudio guardado de uma gravação (as partes, em ordem).
// Sessões longas são divididas em trechos de 10 min (ffmpeg): os provedores limitam o tamanho de cada envio e, no
// plano gratuito do Groq, os segundos de áudio por hora (1.800 s). Quando o limite por hora é atingido, o sistema
// espera o tempo que o provedor indica e continua sozinho, mostrando a espera na tela.
const PIECE_S = 600;
let ffOk = null;
const hasFfmpeg = () => (ffOk ??= new Promise((ok) => { try { const p = spawn('ffmpeg', ['-version'], { stdio: 'ignore' }); p.on('error', () => ok(false)); p.on('close', (c) => ok(c === 0)); } catch { ok(false); } }));
async function splitAudio(buf, ext) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mz-rec-'));
  try {
    await fs.chmod(dir, 0o700);
    const src = path.join(dir, `in.${ext}`); await fs.writeFile(src, buf, { mode: 0o600 });
    // mono, 16 kHz (o que o Whisper usa), Opus 32 kbps: trechos pequenos e sem perda para a fala
    const code = await new Promise((ok) => { const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libopus', '-b:a', '32k', '-f', 'segment', '-segment_time', String(PIECE_S), '-reset_timestamps', '1', path.join(dir, 'p%03d.ogg')], { stdio: 'ignore' }); p.on('error', () => ok(-1)); p.on('close', ok); });
    if (code !== 0) return null;
    const names = (await fs.readdir(dir)).filter((f) => /^p\d+\.ogg$/.test(f)).sort();
    const out = []; for (const f of names) out.push(await fs.readFile(path.join(dir, f)));
    return out.length ? out : null;
  } catch { return null; } finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
const MAX_WAIT_MS = 90 * 60e3; // espera total máxima pelo limite por hora do provedor
async function sttPaced(k, piece, onWait) {
  let waited = 0;
  for (;;) {
    try { return { text: String(await AP.transcribe(k.provider, k.key, k.baseUrl, piece) || '').trim() }; } catch (e) {
      const msg = String(e.message || '');
      if (!(e.status === 429 || RATE.test(msg)) || waited >= MAX_WAIT_MS) return { error: msg };
      const m = msg.match(/try again in\s+(?:(\d+)h)?(?:(\d+)m)?([\d.]+)s/i);
      let ms = m ? ((Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 60 + Number(m[3])) * 1000 + 3000 : 60e3;
      ms = Math.min(ms, MAX_WAIT_MS - waited);
      for (let left = ms; left > 0; left -= 30e3) { await onWait(Math.ceil(left / 60e3)); await new Promise((ok) => setTimeout(ok, Math.min(30e3, left))); }
      waited += ms;
    }
  }
}
async function transcribeRec(rec, k, onStep = async () => {}, done = [], onPiece = async () => {}) {
  const parts = await q('SELECT data FROM session_rec_chunks WHERE rec_id = ? ORDER BY seq', [rec.id]);
  if (!parts.length) return { error: 'Nenhum áudio foi recebido. Verifique o microfone e grave de novo.' };
  let buf;
  try { buf = Buffer.concat(parts.map((x) => decryptBuf(x.data))); } catch { return { error: 'Não foi possível ler o áudio gravado.' }; }
  const mime = rec.mime || 'audio/webm';
  const ext = /mp4|m4a|aac/.test(mime) ? 'm4a' : /mpeg|mp3/.test(mime) ? 'mp3' : /wav/.test(mime) ? 'wav' : /ogg/.test(mime) ? 'ogg' : 'webm';
  const base = 'Sessão de psicoterapia em português do Brasil.';
  const pieces = (await hasFfmpeg()) ? await splitAudio(buf, ext) : null;
  const list = pieces ? pieces.map((b) => ({ buf: b, mime: 'audio/ogg', filename: 'trecho.ogg' })) : [{ buf, mime: mime.split(';')[0], filename: `sessao.${ext}` }];
  const texts = pieces ? done.slice(0, list.length) : []; // trechos já transcritos antes de uma interrupção
  for (let i = texts.length; i < list.length; i++) {
    if (list.length > 1) await onStep(`transcrevendo:${i + 1}/${list.length}`);
    // o fim do trecho anterior ajuda o Whisper a manter a continuidade da fala
    const prev = texts.length ? texts[texts.length - 1].slice(-300) : '';
    const r = await sttPaced(k, { ...list[i], model: k.model, prompt: prev ? `${base} ${prev}` : base }, (min) => onStep(`aguardando:${min}:${i + 1}/${list.length}`));
    if (r.error) return { error: `Transcrição: ${r.error}${k.owner === 'profissional' ? ' (sua chave)' : ''}${/seconds of audio per hour|ASPH/i.test(r.error) ? ' — o plano gratuito do Groq permite 30 min de áudio por hora; com o plano pago (Dev Tier) esse limite sobe muito.' : ''}` };
    texts.push(r.text || '');
    if (pieces && i < list.length - 1) await onPiece(texts.slice());
  }
  return { text: texts.filter(Boolean).join('\n') };
}
// Limites do provedor: texto grande demais (tokens por minuto ou contexto) e pedidos rápidos demais (429)
const RATE = /\b429\b|rate limit/i; // “espere alguns segundos” (o aviso também fala em tokens por minuto)
const TOO_BIG = /\b413\b|too large|context length|maximum context|reduce your message/i;
const tooBig = (e) => !RATE.test(e || '') && TOO_BIG.test(e || '');
async function writePaced(k, system, user, opts = {}) {
  let r;
  for (let i = 0; i < 6; i++) {
    r = await PsyDocs.aiWrite(k, system, user, opts);
    if (r.ok || !RATE.test(r.error || '')) return r;
    const m = String(r.error).match(/try again in\s+(?:(\d+)m)?([\d.]+)s/i);
    const wait = m ? (Number(m[1] || 0) * 60 + Number(m[2])) * 1000 + 1500 : 20000 * (i + 1);
    await new Promise((ok) => setTimeout(ok, Math.min(90000, wait)));
  }
  return r;
}
const CONDENSE = `Você ajuda psicólogas e psicólogos no Brasil a registrar sessões. Receberá UM TRECHO, em ordem, da transcrição automática de uma sessão de psicoterapia, sem identificação de quem fala.
Escreva notas objetivas em tópicos iniciados por "- " com o que aparece neste trecho: temas e fatos relatados, emoções e como o paciente se apresentou, intervenções da(o) psicóloga(o), combinados e tarefas, e qualquer sinal de risco (ideação suicida, autolesão, violência, abuso, substâncias, crise).
Regras: até 220 palavras; texto simples sem Markdown; refira-se ao paciente como {paciente}; não use nomes de outras pessoas (use a relação); nunca invente; trecho duvidoso: [verificar].`;
// Resume a transcrição em partes (respeitando o limite por minuto do provedor) e devolve as notas em ordem
async function condense(k, userId, text, size) {
  const parts = []; let rest = text;
  while (rest.length) {
    let cut = rest.length <= size ? rest.length : rest.lastIndexOf(' ', size);
    if (cut < size * 0.6) cut = Math.min(size, rest.length);
    parts.push(rest.slice(0, cut)); rest = rest.slice(cut).trimStart();
  }
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const r = await writePaced(k, CONDENSE, `Trecho ${i + 1} de ${parts.length}:\n"""\n${parts[i]}\n"""`, { effort: 'low' });
    if (r.model) await PsyDocs.logUse(userId, k, 'sessao', r.model, r.inTok, r.outTok, r.cost).catch(() => {});
    if (!r.ok) return { error: r.error };
    out.push(`Parte ${i + 1} de ${parts.length}:\n${r.text.replace(/\*\*/g, '').trim()}`);
  }
  return { text: out.join('\n\n') };
}
// Processamentos em andamento neste servidor: o que está “processando” sem estar aqui foi interrompido (reinício)
const ACTIVE = new Set();
function launch(id) {
  if (ACTIVE.has(id)) return; ACTIVE.add(id);
  setImmediate(() => run(id).catch((e) => console.error('IA na sessão', e.message)).finally(() => ACTIVE.delete(id)));
}
async function run(id) {
  const rec = await one('SELECT * FROM session_rec WHERE id = ?', [id]);
  if (!rec || rec.status !== 'processando') return;
  const c = await config();
  const user = await one('SELECT id, role FROM users WHERE id = ?', [rec.user_id]);
  const patient = await one('SELECT * FROM patients WHERE id = ?', [rec.patient_id]);
  if (!user || !patient) return fail(id, 'Paciente ou profissional não encontrado.');
  let transcript = rec.transcript_enc ? safe(rec.transcript_enc) : '';
  if (!transcript) {
    await step(id, 'transcrevendo');
    const k = await sttKeyFor(c, user.id);
    if (k.error) return fail(id, k.error);
    // a sala recarregou e a gravação recomeçou: os pedaços anteriores da mesma sessão (que ficaram sem encerrar)
    // são transcritos antes, em ordem, e tudo vira um rascunho só
    const sibs = rec.source === 'gravacao' && rec.appointment_id
      ? await q("SELECT id, mime, bytes FROM session_rec WHERE user_id = ? AND appointment_id = ? AND id < ? AND source = 'gravacao' AND (status = 'gravando' OR (status = 'processando' AND step = 'juntada' AND error = ?)) AND bytes > 0 ORDER BY id", [rec.user_id, rec.appointment_id, id, `Juntada à gravação ${id}`]) : [];
    // progresso salvo (servidor reiniciado ou “Tentar de novo”): continua do trecho em que parou
    let prog = { done: {}, cur: null };
    try { if (rec.partial_enc) prog = { done: {}, cur: null, ...JSON.parse(decrypt(rec.partial_enc)) }; } catch { /* recomeça */ }
    const saveProg = () => q('UPDATE session_rec SET partial_enc = ?, updated_at = NOW() WHERE id = ?', [encrypt(JSON.stringify(prog)), id]);
    if (sibs.length) await q(`UPDATE session_rec SET status = 'processando', step = 'juntada', error = ? WHERE id IN (${sibs.map(() => '?').join(',')}) AND status = 'gravando'`, [`Juntada à gravação ${id}`, ...sibs.map((x) => x.id)]);
    const release = () => (sibs.length ? q(`UPDATE session_rec SET status = 'gravando', step = NULL, error = NULL WHERE id IN (${sibs.map(() => '?').join(',')}) AND step = 'juntada'`, sibs.map((x) => x.id)) : null);
    const texts = [];
    for (const part of [...sibs, { id, mime: rec.mime, bytes: rec.bytes, main: true }]) {
      if (prog.done[part.id] !== undefined) { if (prog.done[part.id]) texts.push(prog.done[part.id]); continue; }
      const out = await transcribeRec(part, k, (st) => q('UPDATE session_rec SET step = ?, updated_at = NOW() WHERE id = ?', [st.slice(0, 40), id]),
        prog.cur?.id === part.id ? prog.cur.texts : [], (t) => { prog.cur = { id: part.id, texts: t }; return saveProg(); });
      if (out.error) { if (!part.main && /Nenhum áudio/.test(out.error)) continue; await release(); return fail(id, out.error); }
      prog.done[part.id] = out.text || ''; prog.cur = null; if (sibs.length) await saveProg();
      if (out.text) texts.push(out.text);
    }
    transcript = texts.join('\n\n[a gravação foi retomada]\n\n');
    // sem a duração (arquivo que o navegador não leu ou sala fechada sem encerrar): estimativa pelo tamanho e formato
    const est = (x) => Math.round(x.bytes / (/wav/.test(x.mime || '') ? 32000 : /webm|ogg|opus/.test(x.mime || 'webm') ? 3000 : 16000));
    const dur = (rec.duration_s || est(rec)) + sibs.reduce((t, x) => t + est(x), 0);
    const price = AP.STT[k.provider]?.usdPerMin?.[k.model] || 0;
    await PsyDocs.logUse(user.id, k, 'transcricao', k.model, 0, 0, Number(((dur / 60) * price).toFixed(5)));
    for (const x of [...sibs, { id }]) await q('DELETE FROM session_rec_chunks WHERE rec_id = ?', [x.id]); // o áudio é apagado logo após a transcrição
    if (sibs.length) await q(`UPDATE session_rec SET status = 'descartado', step = 'juntada' WHERE id IN (${sibs.map(() => '?').join(',')})`, sibs.map((x) => x.id));
    if (!transcript) return fail(id, 'A transcrição voltou vazia (áudio sem fala ou muito baixo).');
    await q('UPDATE session_rec SET transcript_enc = ?, duration_s = ?, partial_enc = NULL WHERE id = ?', [encrypt(transcript), dur, id]);
  }
  await step(id, 'redigindo');
  const doc = await PsyDocs.aiConfig();
  const k = await PsyDocs.aiKeyFor(doc, user.id);
  if (k.error) return fail(id, `Redação: ${k.error}`);
  let history = '';
  if (c.useHistory) {
    // só os registros escritos por este profissional (o prontuário de cada um é só dele)
    const rows = await q("SELECT record_date, content_enc, format FROM records WHERE patient_id = ? AND author_id = ? AND kind = 'evolucao' ORDER BY record_date DESC, id DESC LIMIT 3", [patient.id, user.id]);
    history = rows.reverse().map((r) => `- ${String(r.record_date).slice(0, 10).split('-').reverse().join('/')}: ${PsyDocs.pseudonymize(RT.recordText(safe(r.content_enc), r.format), patient).slice(0, 2000)}`).join('\n');
  }
  // anotações da profissional durante a sessão (teleconsulta): completam e corrigem a transcrição
  const fromNotes = rec.mime === 'notas';
  let notes = '';
  if (rec.appointment_id && !fromNotes) {
    const N = await import('./sessnotes.js'); const n = await N.get(rec.appointment_id, user.id);
    if (!N.isEmpty(n)) notes = PsyDocs.pseudonymize(N.asText(n), patient).slice(0, 20000);
  }
  const pseudoTr = PsyDocs.pseudonymize(transcript, patient).slice(0, 150000);
  const build = (body, condensed) => `Duração aproximada da sessão: ${Math.max(1, Math.round((rec.duration_s || 0) / 60)) || '?'} min

Modelo de evolução do consultório (use estas seções):
"""
${c.template}
"""${history ? `\n\nEvoluções anteriores deste paciente (sem identificação), para a seção de evolução:\n"""\n${history}\n"""` : ''}

${notes ? `Anotações feitas pela profissional durante a sessão (têm prioridade: use para completar e corrigir a transcrição; inclua os links indicados em “Tarefas e encaminhamentos”):\n\"\"\"\n${notes}\n\"\"\"\n\n` : ''}${fromNotes ? 'A sessão não foi gravada. Anotações feitas pela profissional durante a sessão (sem identificação) — redija só com o que está aqui, sem completar o que não foi anotado:' : condensed ? 'A sessão foi longa: a transcrição automática foi resumida em partes, na ordem da sessão (sem identificação). Redija a evolução a partir destas notas:' : 'Transcrição automática da sessão (sem identificação):'}
"""
${body}
"""`;
  let w = await writePaced(k, SYSTEM, build(pseudoTr, false));
  if (w.model) await PsyDocs.logUse(user.id, k, 'sessao', w.model, w.inTok, w.outTok, w.cost);
  // texto grande demais para o limite do provedor (ex.: Groq gratuito, 8 mil tokens por minuto): resume em partes e redige das notas
  if (!w.ok && !fromNotes && tooBig(w.error)) {
    const lim = Number(String(w.error).match(/Limit\s+(\d+)/i)?.[1]) || 8000;
    const notesOut = await condense(k, user.id, pseudoTr, Math.max(4000, Math.min(40000, Math.round(lim * 0.4 * 3.2))));
    if (notesOut.error) return fail(id, `Redação: ${notesOut.error}`);
    w = await writePaced(k, SYSTEM, build(notesOut.text, true));
    if (w.model) await PsyDocs.logUse(user.id, k, 'sessao', w.model, w.inTok, w.outTok, w.cost);
  }
  if (!w.ok) return fail(id, w.refusal ? 'A IA não conseguiu redigir esta evolução. Escreva manualmente a partir da transcrição.' : `Redação: ${w.error}`);
  const first = String(patient.social_name || patient.name || 'paciente').trim().split(/\s+/)[0];
  const clean = w.text.replace(/\*\*/g, '').replace(/\{paciente\}/g, first);
  const m = clean.split(/^\s*PONTOS DE ATENÇÃO:?\s*$/im);
  const draft = m[0].trim();
  const alerts = (m[1] || '').trim();
  const noAlerts = !alerts || /^-?\s*nenhum/i.test(alerts);
  await q("UPDATE session_rec SET status = 'pronto', step = NULL, draft_enc = ?, alerts_enc = ? WHERE id = ?", [encrypt(draft), noAlerts ? null : encrypt(alerts), id]);
  Live.emit('sessao-ia');
}

// Resumo curto da sessão (a partir da transcrição), para consulta rápida ou para completar o registro
const SUMMARY = `Você ajuda psicólogas e psicólogos no Brasil a registrar sessões (Resolução CFP nº 01/2009).
Receberá a transcrição automática de uma sessão, sem identificação de quem fala. Escreva um RESUMO CURTO da sessão em português, em 5 a 8 tópicos iniciados por "- ":
temas principais trazidos, como o paciente se apresentou, intervenções e combinados (tarefas, próximos passos).
Regras: texto simples sem Markdown; refira-se ao paciente como {paciente}; não use nomes de outras pessoas (use a relação: mãe, chefe…); nunca invente; não registre diagnóstico que não tenha sido dito; trecho duvidoso: [verificar].`;
export async function summarize(rec) {
  if (!rec?.transcript_enc) return { ok: false, error: 'A transcrição desta sessão não está disponível.' };
  const patient = await one('SELECT * FROM patients WHERE id = ?', [rec.patient_id]);
  const doc = await PsyDocs.aiConfig();
  const k = await PsyDocs.aiKeyFor(doc, rec.user_id);
  if (k.error) return { ok: false, error: k.error };
  const tr = PsyDocs.pseudonymize(safe(rec.transcript_enc), patient).slice(0, 150000);
  const w = await PsyDocs.aiWrite(k, SUMMARY, `Transcrição automática (sem identificação):\n"""\n${tr}\n"""`, { effort: 'low' });
  if (w.model) await PsyDocs.logUse(rec.user_id, k, 'resumo', w.model, w.inTok, w.outTok, w.cost);
  if (!w.ok) return { ok: false, error: w.refusal ? 'A IA não conseguiu resumir esta sessão.' : w.error };
  const first = String(patient.social_name || patient.name || 'paciente').trim().split(/\s+/)[0];
  return { ok: true, summary: w.text.replace(/\*\*/g, '').replace(/\{paciente\}/g, first).trim() };
}

// Limpeza: processamento interrompido vira erro; gravação parada é encerrada e transcrita; áudio com erro some em 48 h; rascunhos não salvos em 7 dias.
export async function tick() {
  await q("UPDATE session_rec SET status = 'gravando', step = NULL, error = NULL WHERE status = 'processando' AND step = 'juntada' AND updated_at < DATE_SUB(NOW(), INTERVAL 20 MINUTE)");
  // processamento interrompido (servidor reiniciado, ex.: atualização do sistema): continua sozinho de onde parou, até 3 vezes
  const stuck = await q("SELECT id, resumes FROM session_rec WHERE status = 'processando' AND COALESCE(step, '') <> 'juntada' AND updated_at < DATE_SUB(NOW(), INTERVAL 2 MINUTE)");
  for (const r of stuck) {
    if (ACTIVE.has(r.id)) continue;
    if (Number(r.resumes) >= 3) { await q("UPDATE session_rec SET status = 'erro', step = NULL, error = 'O processamento foi interrompido. Tente de novo.' WHERE id = ? AND status = 'processando'", [r.id]); continue; }
    await q('UPDATE session_rec SET resumes = resumes + 1, updated_at = NOW() WHERE id = ?', [r.id]);
    console.log(`IA na sessão: processamento ${r.id} interrompido, retomado`); launch(r.id);
  }
  // gravação que parou de receber áudio (sala ou aba fechada sem encerrar, queda): encerra e transcreve sozinha.
  // Se há uma gravação mais nova da mesma sessão ainda em andamento (ou com erro para tentar de novo), ela junta esta.
  const idle = await q(`SELECT r.* FROM session_rec r WHERE r.status = 'gravando' AND r.bytes > 0 AND r.updated_at < DATE_SUB(NOW(), INTERVAL ${IDLE_MIN} MINUTE)
    AND NOT EXISTS (SELECT 1 FROM session_rec n WHERE n.user_id = r.user_id AND n.appointment_id = r.appointment_id AND n.id > r.id AND n.source = 'gravacao' AND n.status IN ('gravando','processando','erro'))
    ORDER BY r.id DESC`);
  for (const r of idle) {
    const cur = await one('SELECT * FROM session_rec WHERE id = ?', [r.id]);
    if (cur?.status === 'gravando') { await finish(cur, 0); console.log(`IA na sessão: gravação ${r.id} parada há mais de ${IDLE_MIN} min, encerrada e enviada para a transcrição`); }
  }
  const old = await q("SELECT id FROM session_rec WHERE status IN ('gravando','erro') AND updated_at < DATE_SUB(NOW(), INTERVAL 48 HOUR)");
  for (const r of old) await discard(r);
  const stale = await q("SELECT id FROM session_rec WHERE status = 'pronto' AND updated_at < DATE_SUB(NOW(), INTERVAL 7 DAY)");
  for (const r of stale) await discard(r);
}
export async function usage(days = 30) {
  return one(`SELECT COUNT(DISTINCT CASE WHEN kind = 'sessao' THEN id END) n, COALESCE(SUM(cost_usd),0) cost FROM ai_doc_usage WHERE kind IN ('sessao','transcricao') AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)`, [days]);
}
export const now = nowLocal;
