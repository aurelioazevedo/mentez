// Mensagem para o paciente com o que foi combinado na sessão: montada a partir das anotações da teleconsulta
// (com IA ou sem), revisada pela profissional e enviada por WhatsApp e/ou e-mail. Os exercícios citados viram
// links pessoais (/p/<token>) criados só na hora do envio, como em Exercícios → Enviar. Tudo fica no histórico.
import { q, one } from './db.js';
import { encrypt, decrypt, randomToken, sha256 } from './crypto.js';
import { todayLocal, addDays } from './time.js';
import * as Lib from './exlib.js';
import * as Notes from './sessnotes.js';

const MAX = 4000;
let ready = false;
async function ensure() {
  if (ready) return;
  await q(`CREATE TABLE IF NOT EXISTS patient_msgs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    appointment_id INT NULL,
    user_id INT NOT NULL,
    text_enc MEDIUMTEXT NOT NULL,
    exercises_json TEXT NULL,
    channels VARCHAR(60) NOT NULL DEFAULT '',
    result VARCHAR(300) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (patient_id, created_at),
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  ready = true;
}

const firstName = (p) => String(p.social_name || p.name || '').trim().split(/\s+/)[0];
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'as', 'os', 'em', 'no', 'na', 'para', 'com', 'um', 'uma', 'sobre']);

// Exercícios que podem ir para o paciente: modelos aprovados da clínica e folhas interativas dos cadernos
export async function catalog() {
  await Lib.warm();
  const out = [...Lib.sendable(), ...Lib.cadernos().filter((e) => e.form)].map((e) => ({ key: e.key, title: e.title }));
  const seen = new Set(); return out.filter((e) => (seen.has(e.key) ? false : seen.add(e.key)));
}
// Quais exercícios do catálogo aparecem nas anotações (título inteiro, ou quase todas as palavras importantes dele)
export function detect(text, cat) {
  const t = ` ${norm(text)} `;
  return cat.filter((e) => {
    const n = norm(e.title); if (!n) return false;
    if (t.includes(` ${n} `)) return true;
    const words = n.split(' ').filter((w) => w.length > 2 && !STOP.has(w));
    if (words.length < 2) return false;
    const hit = words.filter((w) => t.includes(` ${w} `) || t.includes(` ${w.slice(0, -1)}`)).length;
    return hit / words.length >= 0.75;
  }).map((e) => e.key);
}
export const linkMark = (title) => `[link: ${title}]`;

async function nextOf(a) {
  if (!a) return null;
  const n = await one(`SELECT starts_at FROM appointments WHERE patient_id = ? AND starts_at > ? AND status IN ('agendada','confirmada') ORDER BY starts_at LIMIT 1`, [a.patient_id, a.starts_at]);
  if (!n) return null;
  const d = String(n.starts_at); const W = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  return `${W[new Date(`${d.slice(0, 10)}T12:00:00`).getDay()]}, ${d.slice(8, 10)}/${d.slice(5, 7)} às ${d.slice(11, 16)}`;
}
// linhas das anotações que parecem combinados/tarefas (sem IA, só isso vai para a mensagem — o resto é sigilo da profissional)
function agreedLines(text) {
  return String(text || '').split(/\n+/).map((l) => l.trim()).filter((l) => /^(combinad[oa]s?|tarefa|para casa|lição|praticar|fazer|exerc[ií]cio|ler|assistir)\b/i.test(l))
    .map((l) => l.replace(/^(combinad[oa]s?|tarefa|para casa)\s*[:\-–]\s*/i, '')).filter(Boolean).slice(0, 10);
}
function materials(links, ex) {
  const out = [];
  for (const e of ex) out.push(`• ${e.title}: ${linkMark(e.title)}`);
  for (const l of links) { const bare = l.url.replace(/^https?:\/\//, '').replace(/\/$/, ''); out.push(`• ${l.title && l.title !== l.url && l.title !== bare ? `${l.title}: ` : ''}${l.url}`); }
  return out.length ? `\n\nMateriais:\n${out.join('\n')}` : '';
}

const AI_SYSTEM = `Você escreve, em nome de uma psicóloga ou psicólogo no Brasil, uma mensagem curta de WhatsApp para o paciente depois da sessão, lembrando o que foi combinado.

Regras:
- Português do Brasil, tom acolhedor, simples e respeitoso. Até 900 caracteres. Sem Markdown (pode usar • para listas e no máximo um emoji discreto).
- Comece com "Olá, {nome}!" exatamente assim (o sistema troca pelo nome).
- Inclua só combinados, tarefas, práticas e lembretes práticos que estejam nas anotações. Nada de interpretações clínicas, hipóteses, diagnósticos, relatos íntimos ou falas do paciente: a mensagem pode ser lida por outras pessoas.
- Não invente tarefas nem prazos. Se as anotações não trazem combinados, escreva uma mensagem breve de agradecimento pela sessão e se coloque à disposição.
- Não escreva links nem a lista de materiais: o sistema acrescenta depois. Pode citar o nome de um exercício.
- Não assine (o sistema acrescenta a assinatura).`;

// Monta o rascunho. ai=true usa a IA de escrita do consultório (anotações pseudonimizadas).
export async function compose({ patient, appt, user, ai = false }) {
  const n = appt ? await Notes.get(appt.id, user.id) : { text: '', links: [] };
  const cat = await catalog();
  const found = detect(`${n.text}\n${n.links.map((l) => l.title).join('\n')}`, cat);
  const ex = cat.filter((e) => found.includes(e.key));
  const next = await nextOf(appt);
  const sign = `\n\n${firstName(user)}`;
  const nextLine = next ? `\n\nNossa próxima sessão: ${next}.` : '';
  let body; let note = '';
  if (ai) {
    const D = await import('./psydocs.js');
    const key = await D.aiKeyFor(await D.aiConfig(), user.id);
    if (key.error) return { error: key.error };
    const pseudo = D.pseudonymize(n.text, patient);
    const u = `Anotações da sessão (só para você entender o que foi combinado):\n${pseudo || '(sem anotações)'}${ex.length ? `\n\nExercícios que serão enviados: ${ex.map((e) => e.title).join('; ')}` : ''}`;
    const r = await D.aiWrite(key, AI_SYSTEM, u, { effort: 'low' });
    if (!r.ok) return { error: r.error };
    await D.logUse(user.id, key, 'mensagem-paciente', r.model, r.inTok, r.outTok, r.cost).catch(() => {});
    body = String(r.text).replace(/\{paciente\}/g, firstName(patient)).replace(/\{nome\}/g, firstName(patient)).trim();
    note = r.note || '';
  } else {
    const lines = agreedLines(n.text);
    body = `Olá, ${firstName(patient)}! Segue o que combinamos na sessão de hoje:\n${lines.length ? lines.map((l) => `• ${l}`).join('\n') : '• [escreva aqui o que foi combinado]'}`;
  }
  const text = `${body}${materials(n.links, ex)}${nextLine}${sign}`.slice(0, MAX);
  return { text, exercises: found, catalog: cat, note };
}

// Envia: cria os links pessoais dos exercícios, troca as marcas [link: …] e manda pelos canais escolhidos.
export async function sendMsg({ patient, appt, user, text, exKeys = [], wa = false, email = false, copy = false, baseUrl }) {
  await ensure();
  let out = String(text || '').trim().slice(0, MAX);
  if (!out) return { ok: false, error: 'A mensagem está vazia.' };
  if (!wa && !email && !copy) return { ok: false, error: 'Escolha WhatsApp, e-mail ou copiar.' };
  await Lib.warm();
  const sent = [];
  for (const k of [...new Set(exKeys)].slice(0, 6)) {
    const e = Lib.byKey(k); if (!e) continue;
    if (e.model && !(e.active && e.reviewed)) continue;
    const token = randomToken();
    const r = await q('INSERT INTO assignments (patient_id, exercise_key, token_hash, instructions, expires_at, form_json) VALUES (?,?,?,?,?,?)',
      [patient.id, e.key, sha256(token), null, `${addDays(todayLocal(), 14)} 23:59:59`, e.model ? JSON.stringify(e.fields) : null]);
    const url = `${baseUrl}/p/${token}`;
    const mark = linkMark(e.title);
    out = out.includes(mark) ? out.split(mark).join(url) : `${out}\n\n${e.title}: ${url}`;
    sent.push({ key: e.key, title: e.title, assignment: r.insertId });
  }
  out = out.replace(/\[link: [^\]]*\]/g, '').replace(/\n{3,}/g, '\n\n');
  const res = {};
  if (wa) {
    const WA = await import('./whatsapp.js'); const c = await WA.config();
    if (!WA.ready(c)) res.wa = { ok: false, error: 'O WhatsApp da clínica não está conectado.' };
    else if (!patient.whatsapp_optin) res.wa = { ok: false, error: 'O paciente não autorizou mensagens pelo WhatsApp.' };
    else res.wa = await WA.send({ phone: patient.phone, text: out, kind: 'manual', patient_id: patient.id, appointment_id: appt?.id || null, user_id: user.id }, c).catch((e) => ({ ok: false, error: e.message }));
  }
  if (email) {
    const N = await import('./notify.js'); const nc = await N.config();
    if (!patient.email) res.email = { ok: false, error: 'O paciente não tem e-mail cadastrado.' };
    else if (!N.emailReady(nc)) res.email = { ok: false, error: 'O envio de e-mails da clínica não está configurado.' };
    else {
      const esc = (t) => t.replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[m]).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>');
      try { await N.sendEmail(nc, { to: patient.email, subject: 'O que combinamos na sessão', text: out, html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#222;max-width:560px;margin:24px auto">${esc(out)}</div>` }); res.email = { ok: true }; }
      catch (e) { res.email = { ok: false, error: e.message }; }
    }
  }
  const okCh = Object.entries(res).filter(([, v]) => v.ok).map(([k]) => k); if (copy) okCh.push('copiada');
  const errs = Object.entries(res).filter(([, v]) => !v.ok).map(([k, v]) => `${k === 'wa' ? 'WhatsApp' : 'E-mail'}: ${v.error}`);
  if (!okCh.length) {
    // nada saiu: os links criados não valem (o paciente não recebeu)
    for (const s of sent) await q("UPDATE assignments SET expires_at = NOW() WHERE id = ? AND status = 'enviado'", [s.assignment]);
    return { ok: false, error: errs.join(' · ') || 'Não foi possível enviar.' };
  }
  await q('INSERT INTO patient_msgs (patient_id, appointment_id, user_id, text_enc, exercises_json, channels, result) VALUES (?,?,?,?,?,?,?)',
    [patient.id, appt?.id || null, user.id, encrypt(out), JSON.stringify(sent), okCh.join(','), errs.join(' · ').slice(0, 300) || null]);
  return { ok: true, channels: okCh, errors: errs, text: out, exercises: sent };
}
export async function history(patientId, userId, limit = 5) {
  await ensure();
  return (await q('SELECT * FROM patient_msgs WHERE patient_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?', [patientId, userId, limit]))
    .map((r) => { let text = ''; try { text = decrypt(r.text_enc); } catch { /* ilegível */ } let ex = []; try { ex = JSON.parse(r.exercises_json || '[]'); } catch { /* ok */ } return { ...r, text, ex }; });
}
