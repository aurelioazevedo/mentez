// Pré-anamnese: formulário de primeira consulta que o paciente (ou o responsável) preenche antes da 1ª sessão.
// Modelos editáveis pela clínica, link pessoal (30 dias), rascunho salvo, respostas cifradas, visíveis só para o
// profissional responsável. Não substitui a entrevista inicial. Perguntas marcadas como “alerta” avisam o
// profissional na hora e mostram ao paciente o CVV 188 / SAMU 192.
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { html, raw, esc } from './html.js';
import * as Tenancy from './tenancy.js';
import { nowLocal } from './time.js';

export const TYPES = {
  secao: 'Título de seção',
  texto: 'Resposta curta',
  paragrafo: 'Resposta longa',
  escolha: 'Uma opção',
  multipla: 'Várias opções',
  simnao: 'Sim ou não',
  escala: 'Escala de 0 a 10',
  data: 'Data',
};
export const AUDIENCES = { adulto: 'Adulto', infantil: 'Criança ou adolescente (o responsável preenche)', casal: 'Casal', outro: 'Outro' };

const Q = (type, label, extra = {}) => ({ type, label, ...extra });
export const DEFAULTS = {
  adulto: { name: 'Primeira consulta · adulto', schema: [
    Q('secao', 'Sobre você'),
    Q('texto', 'Como você prefere ser chamado(a)?'),
    Q('data', 'Data de nascimento'),
    Q('texto', 'Profissão ou ocupação'),
    Q('texto', 'Com quem você mora?'),
    Q('secao', 'O que te traz'),
    Q('paragrafo', 'O que te motivou a buscar terapia neste momento?', { help: 'Escreva só o que se sentir à vontade. Tudo bem deixar para conversar na sessão.' }),
    Q('escolha', 'Há quanto tempo isso acontece?', { options: ['Menos de 1 mês', 'De 1 a 6 meses', 'De 6 meses a 1 ano', 'Mais de 1 ano', 'Prefiro não dizer'] }),
    Q('paragrafo', 'O que você espera da terapia?'),
    Q('secao', 'Saúde e rotina'),
    Q('simnao', 'Você já fez psicoterapia antes?'),
    Q('paragrafo', 'Se sim, como foi a experiência?'),
    Q('paragrafo', 'Faz acompanhamento médico ou psiquiátrico, ou usa alguma medicação? Se quiser, conte qual.'),
    Q('escala', 'Como está o seu sono nas últimas semanas?', { left: 'Muito ruim', right: 'Muito bom' }),
    Q('escala', 'Como está o seu humor nas últimas semanas?', { left: 'Muito ruim', right: 'Muito bom' }),
    Q('secao', 'Atendimento'),
    Q('multipla', 'Como você prefere ser atendido(a)?', { options: ['On-line', 'Presencial'] }),
    Q('paragrafo', 'Há algo importante que você gostaria que o(a) profissional soubesse antes do primeiro encontro?'),
  ] },
  infantil: { name: 'Primeira consulta · criança ou adolescente', schema: [
    Q('secao', 'Quem está preenchendo'),
    Q('texto', 'Seu nome'),
    Q('escolha', 'Parentesco com a criança ou adolescente', { options: ['Mãe', 'Pai', 'Avó ou avô', 'Outro responsável'] }),
    Q('secao', 'Sobre a criança ou adolescente'),
    Q('texto', 'Como ela(e) gosta de ser chamada(o)?'),
    Q('data', 'Data de nascimento'),
    Q('texto', 'Escola e série/ano'),
    Q('texto', 'Com quem mora?'),
    Q('secao', 'O que trouxe vocês'),
    Q('paragrafo', 'O que motivou a procura por acompanhamento psicológico?'),
    Q('escolha', 'Quem sugeriu a procura?', { options: ['A própria família', 'A escola', 'Médico(a) ou pediatra', 'Outro profissional', 'A própria criança ou adolescente'] }),
    Q('paragrafo', 'A escola relata alguma dificuldade ou mudança de comportamento?'),
    Q('secao', 'Saúde e rotina'),
    Q('multipla', 'Já teve ou tem acompanhamento com:', { options: ['Psicólogo(a)', 'Psiquiatra', 'Neurologista', 'Fonoaudiólogo(a)', 'Terapeuta ocupacional', 'Psicopedagogo(a)', 'Nenhum'] }),
    Q('paragrafo', 'Usa alguma medicação? Se quiser, conte qual.'),
    Q('escala', 'Como está o sono?', { left: 'Muito ruim', right: 'Muito bom' }),
    Q('escala', 'Como está a alimentação?', { left: 'Muito ruim', right: 'Muito boa' }),
    Q('paragrafo', 'O que vocês esperam do acompanhamento?'),
  ] },
  casal: { name: 'Primeira consulta · casal', schema: [
    Q('secao', 'Sobre vocês'),
    Q('texto', 'Nomes de quem participa'),
    Q('escolha', 'Há quanto tempo estão juntos?', { options: ['Menos de 1 ano', 'De 1 a 5 anos', 'De 5 a 10 anos', 'Mais de 10 anos'] }),
    Q('simnao', 'Moram juntos?'),
    Q('texto', 'Têm filhos? Se sim, quantos e quais idades?'),
    Q('secao', 'O que trouxe vocês'),
    Q('paragrafo', 'O que motivou a procura pela terapia de casal neste momento?'),
    Q('escolha', 'Os dois concordam em fazer a terapia?', { options: ['Sim, os dois', 'Ainda estamos conversando', 'Não sei'] }),
    Q('simnao', 'Já fizeram terapia de casal antes?'),
    Q('paragrafo', 'O que vocês esperam da terapia?'),
    Q('multipla', 'Como preferem ser atendidos?', { options: ['On-line', 'Presencial'] }),
  ] },
};

// ---------- modelos ----------
export async function templates() {
  let rows = await q('SELECT * FROM intake_templates ORDER BY id');
  if (!rows.length) {
    for (const [aud, t] of Object.entries(DEFAULTS)) await q('INSERT INTO intake_templates (name, audience, schema_json, active, is_default) VALUES (?,?,?,1,?)', [t.name, aud, JSON.stringify(t.schema), aud === 'adulto' ? 1 : 0]);
    rows = await q('SELECT * FROM intake_templates ORDER BY id');
  }
  return rows.map((r) => ({ ...r, schema: parseSchema(r.schema_json) }));
}
export const template = async (id) => (await templates()).find((t) => t.id === Number(id)) || null;
export const defaultTemplate = async () => { const all = (await templates()).filter((t) => t.active); return all.find((t) => t.is_default) || all[0] || null; };
function parseSchema(s) { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
export function cleanSchema(rows) {
  const out = [];
  for (const r of (Array.isArray(rows) ? rows : []).slice(0, 60)) {
    const type = TYPES[r?.type] ? r.type : null; const label = clip(r?.label, 300);
    if (!type || !label) continue;
    const f = { type, label };
    if (r.help) f.help = clip(r.help, 300);
    if (type === 'escolha' || type === 'multipla') { f.options = String(Array.isArray(r.options) ? r.options.join('|') : r.options || '').split(/\s*[|;\n]\s*/).map((o) => clip(o, 120)).filter(Boolean).slice(0, 20); if (f.options.length < 2) continue; }
    if (type === 'escala') { f.left = clip(r.left, 40) || 'Nada'; f.right = clip(r.right, 40) || 'Muito'; }
    if (type !== 'secao' && r.alert) f.alert = clip(r.alert, 120); // resposta que dispara alerta (ex.: "Sim")
    out.push(f);
  }
  return out;
}
export async function saveTemplate(id, b) {
  const name = clip(b.name, 120); if (!name) throw new Error('Dê um nome ao formulário.');
  const schema = cleanSchema(b.schema);
  if (!schema.filter((f) => f.type !== 'secao').length) throw new Error('Inclua ao menos uma pergunta.');
  const aud = AUDIENCES[b.audience] ? b.audience : 'outro';
  if (id) await q('UPDATE intake_templates SET name = ?, audience = ?, schema_json = ?, active = ? WHERE id = ?', [name, aud, JSON.stringify(schema), b.active ? 1 : 0, id]);
  else id = (await q('INSERT INTO intake_templates (name, audience, schema_json, active) VALUES (?,?,?,?)', [name, aud, JSON.stringify(schema), b.active ? 1 : 0])).insertId;
  if (b.is_default) { await q('UPDATE intake_templates SET is_default = 0'); await q('UPDATE intake_templates SET is_default = 1, active = 1 WHERE id = ?', [id]); }
  return id;
}
export async function removeTemplate(id) { await q('DELETE FROM intake_templates WHERE id = ?', [id]); }

// ---------- links ----------
const hashOf = (t) => crypto.createHash('sha256').update(t).digest('hex');
export async function createLink(patient, templateId, userId, apptId = null) {
  const t = templateId ? await template(templateId) : await defaultTemplate();
  if (!t) return null;
  const token = crypto.randomBytes(24).toString('base64url');
  const r = await q('INSERT INTO intake_links (patient_id, template_id, title, schema_json, token_hash, token_enc, created_by, appointment_id, expires_at) VALUES (?,?,?,?,?,?,?,?, DATE_ADD(NOW(), INTERVAL 30 DAY))',
    [patient.id, t.id, t.name, JSON.stringify(t.schema), hashOf(token), encrypt(token), userId || null, apptId]);
  return { id: r.insertId, token, title: t.name };
}
export const baseUrl = () => String(Tenancy.env('PUBLIC_URL') || '').replace(/\/+$/, '');
export const urlOf = (l) => { try { return `${baseUrl()}/pre/${decrypt(l.token_enc)}`; } catch { return ''; } };
export async function byToken(token) {
  const l = await one('SELECT * FROM intake_links WHERE token_hash = ?', [hashOf(String(token || ''))]);
  return l ? shape(l) : null;
}
export const byId = async (id, pid) => shape(await one('SELECT * FROM intake_links WHERE id = ? AND patient_id = ?', [id, pid]));
function shape(l) {
  if (!l) return null;
  let answers = {}; try { answers = l.answers_enc ? JSON.parse(decrypt(l.answers_enc)) : {}; } catch { answers = {}; }
  return { ...l, schema: parseSchema(l.schema_json), answers, expired: l.status !== 'respondido' && String(l.expires_at) < nowLocal() };
}
export const forPatient = (pid) => q('SELECT l.id, l.title, l.status, l.created_at, l.opened_at, l.answered_at, l.alert, l.expires_at, u.name who FROM intake_links l LEFT JOIN users u ON u.id = l.created_by WHERE l.patient_id = ? ORDER BY l.id DESC', [pid]);
export const pendingFor = (pid) => q("SELECT id, title, expires_at FROM intake_links WHERE patient_id = ? AND status IN ('pendente','rascunho') AND expires_at > NOW() ORDER BY id DESC", [pid]);
export async function cancel(id, pid) { await q("UPDATE intake_links SET status = 'cancelado' WHERE id = ? AND patient_id = ? AND status <> 'respondido'", [id, pid]); }

// Envia o link por WhatsApp e e-mail
export async function sendLink(patient, templateId, userId, { apptId = null, intro = null } = {}) {
  const l = await createLink(patient, templateId, userId, apptId);
  if (!l) return null;
  const url = `${baseUrl()}/pre/${l.token}`;
  const first = String(patient.social_name || patient.name).split(' ')[0];
  const text = intro || `Olá, ${first}! Para o seu primeiro atendimento, preparamos um formulário rápido (cerca de 5 minutos). Responda só o que se sentir à vontade — o que preferir, vocês conversam na sessão.\n${url}\n\nSuas respostas são confidenciais e vão só para o(a) profissional que vai te atender.`;
  const out = { link: l, url, wa: null, email: null };
  const WA = await import('./whatsapp.js');
  if (!patient.phone) out.wa = { ok: false, error: 'sem telefone' };
  else if (!patient.whatsapp_optin) out.wa = { ok: false, error: 'paciente não autorizou WhatsApp' };
  else out.wa = await WA.send({ phone: patient.phone, text: `${text}`, kind: 'manual', patient_id: patient.id, user_id: userId }).catch((e) => ({ ok: false, error: e.message }));
  try {
    const N = await import('./notify.js'); const nc = await N.config();
    if (patient.email && N.emailReady(nc)) {
      await N.sendEmail(nc, { to: patient.email, subject: 'Formulário para o seu primeiro atendimento', text,
        html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;max-width:520px;margin:24px auto;padding:28px;border-radius:16px;background:#f6f8fb"><p>Olá, ${esc(first)}!</p><p>Para o seu primeiro atendimento, preparamos um formulário rápido (cerca de 5 minutos). Responda só o que se sentir à vontade.</p><p style="margin:24px 0"><a href="${esc(url)}" style="background:#0f7a7a;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;display:inline-block">Responder o formulário</a></p><p style="font-size:13px;color:#666">Suas respostas são confidenciais e vão só para o(a) profissional que vai te atender. O link vale por 30 dias.</p></div>` });
      out.email = { ok: true };
    } else out.email = { ok: false, error: patient.email ? 'e-mail não configurado' : 'sem e-mail' };
  } catch (e) { out.email = { ok: false, error: e.message }; }
  return out;
}

// ---------- formulário (página pública e app do paciente) ----------
const fname = (i) => `q${i}`;
export function renderForm(link) {
  const a = link.answers || {};
  return link.schema.map((f, i) => {
    const n = fname(i); const v = a[n];
    const help = f.help ? html`<small class="pre-help">${f.help}</small>` : '';
    switch (f.type) {
      case 'secao': return html`<h2 class="pre-sec">${f.label}</h2>`;
      case 'texto': return html`<label class="fld"><span>${f.label}</span>${help}<input name="${n}" value="${v || ''}" maxlength="500"></label>`;
      case 'paragrafo': return html`<label class="fld"><span>${f.label}</span>${help}<textarea name="${n}" rows="4" maxlength="4000">${v || ''}</textarea></label>`;
      case 'data': return html`<label class="fld"><span>${f.label}</span>${help}<input type="date" name="${n}" value="${v || ''}"></label>`;
      case 'escolha': return html`<fieldset class="fld pre-opts"><legend>${f.label}</legend>${help}${f.options.map((o) => html`<label class="pre-opt"><input type="radio" name="${n}" value="${o}" ${v === o ? raw('checked') : ''}><span>${o}</span></label>`)}</fieldset>`;
      case 'simnao': return html`<fieldset class="fld pre-opts pre-row"><legend>${f.label}</legend>${help}${['Sim', 'Não'].map((o) => html`<label class="pre-opt"><input type="radio" name="${n}" value="${o}" ${v === o ? raw('checked') : ''}><span>${o}</span></label>`)}</fieldset>`;
      case 'multipla': return html`<fieldset class="fld pre-opts"><legend>${f.label}</legend>${help}${f.options.map((o) => html`<label class="pre-opt"><input type="checkbox" name="${n}" value="${o}" ${(Array.isArray(v) ? v : []).includes(o) ? raw('checked') : ''}><span>${o}</span></label>`)}</fieldset>`;
      case 'escala': return html`<fieldset class="fld"><legend>${f.label}</legend>${help}<div class="pre-scale" role="radiogroup">${Array.from({ length: 11 }, (_, k) => html`<label><input type="radio" name="${n}" value="${k}" ${String(v) === String(k) ? raw('checked') : ''}><span>${k}</span></label>`)}</div><div class="pre-scale-ends"><small>${f.left}</small><small>${f.right}</small></div></fieldset>`;
      default: return '';
    }
  });
}
export function parseAnswers(schema, body) {
  const out = {};
  schema.forEach((f, i) => {
    const n = fname(i); const v = body?.[n];
    if (f.type === 'secao' || v === undefined || v === '') return;
    if (f.type === 'multipla') { const arr = (Array.isArray(v) ? v : [v]).map(String).filter((o) => f.options.includes(o)); if (arr.length) out[n] = arr; return; }
    if (f.type === 'escolha') { if (f.options.includes(String(v))) out[n] = String(v); return; }
    if (f.type === 'simnao') { if (['Sim', 'Não'].includes(String(v))) out[n] = String(v); return; }
    if (f.type === 'escala') { const k = Number(v); if (Number.isInteger(k) && k >= 0 && k <= 10) out[n] = k; return; }
    if (f.type === 'data') { if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) out[n] = String(v); return; }
    out[n] = clip(v, f.type === 'paragrafo' ? 4000 : 500);
  });
  return out;
}
// respostas que disparam alerta (perguntas com "alerta" configurado pela clínica)
export function alertsOf(schema, answers) {
  return schema.map((f, i) => { const v = answers[fname(i)]; if (!f.alert || v === undefined) return null; const vals = Array.isArray(v) ? v : [String(v)]; return vals.some((x) => x.toLowerCase() === f.alert.toLowerCase()) ? f.label : null; }).filter(Boolean);
}
export async function save(link, body, final, meta = {}) {
  const answers = parseAnswers(link.schema, body);
  const alerts = final ? alertsOf(link.schema, answers) : [];
  await q(`UPDATE intake_links SET answers_enc = ?, status = ?, ${final ? 'answered_at = NOW(), ip = ?, user_agent = ?,' : ''} alert = ? WHERE id = ?`,
    final ? [encrypt(JSON.stringify(answers)), 'respondido', String(meta.ip || '').slice(0, 64), String(meta.ua || '').slice(0, 255), alerts.length ? 1 : 0, link.id]
      : [encrypt(JSON.stringify(answers)), 'rascunho', 0, link.id]);
  if (final) {
    const p = await one('SELECT id, name, social_name, owner_id FROM patients WHERE id = ?', [link.patient_id]);
    const who = [p?.owner_id, link.created_by].filter(Boolean);
    const { notify } = await import('./push.js');
    const first = String(p?.social_name || p?.name || 'Paciente').split(' ')[0];
    if (who.length) notify([...new Set(who)], alerts.length
      ? { title: '⚠ Pré-anamnese com alerta', body: `${first} marcou: ${alerts.join('; ').slice(0, 120)}. Veja a ficha.`, url: `/pacientes/${link.patient_id}?tab=termos`, tag: `pre-${link.id}` }
      : { title: '📋 Pré-anamnese respondida', body: `${first} respondeu “${link.title}”.`, url: `/pacientes/${link.patient_id}?tab=termos`, tag: `pre-${link.id}` });
  }
  return { answers, alerts };
}
// Texto das respostas (para ver na ficha e copiar para o prontuário)
export function answersText(link) {
  const out = [];
  link.schema.forEach((f, i) => {
    if (f.type === 'secao') { out.push(`\n${f.label.toUpperCase()}`); return; }
    const v = link.answers[fname(i)];
    out.push(`${f.label}\n${v === undefined ? '—' : Array.isArray(v) ? v.join(', ') : f.type === 'data' ? String(v).split('-').reverse().join('/') : f.type === 'escala' ? `${v}/10 (0 = ${f.left}; 10 = ${f.right})` : v}`);
  });
  return out.join('\n').trim();
}
export function answersHtml(link) {
  return html`<dl class="pre-ans">${link.schema.map((f, i) => {
    if (f.type === 'secao') return html`<h3>${f.label}</h3>`;
    const v = link.answers[fname(i)];
    const txt = v === undefined ? '—' : Array.isArray(v) ? v.join(', ') : f.type === 'data' ? String(v).split('-').reverse().join('/') : f.type === 'escala' ? `${v} de 10 (0 = ${f.left}; 10 = ${f.right})` : String(v);
    return html`<dt>${f.label}${f.alert ? html` <span class="badge b-falta">alerta: ${f.alert}</span>` : ''}</dt><dd class="${v === undefined ? 'muted' : ''}">${txt}</dd>`;
  })}</dl>`;
}

// ---------- lembrete (uma vez, ~24 h antes da 1ª sessão) ----------
export async function remindTick() {
  const rows = await q(`SELECT l.*, a.starts_at FROM intake_links l JOIN appointments a ON a.id = l.appointment_id
    WHERE l.status IN ('pendente','rascunho') AND l.reminded_at IS NULL AND l.expires_at > NOW() AND a.status IN ('agendada','confirmada')
      AND a.starts_at BETWEEN DATE_ADD(NOW(), INTERVAL 18 HOUR) AND DATE_ADD(NOW(), INTERVAL 30 HOUR) LIMIT 20`);
  if (!rows.length) return;
  const WA = await import('./whatsapp.js');
  for (const l of rows) {
    await q('UPDATE intake_links SET reminded_at = NOW() WHERE id = ?', [l.id]);
    const p = await one('SELECT * FROM patients WHERE id = ?', [l.patient_id]);
    if (!p?.phone || !p.whatsapp_optin) continue;
    const first = String(p.social_name || p.name).split(' ')[0];
    await WA.send({ phone: p.phone, text: `Oi, ${first}! Lembrete gentil: se puder, responda o formulário antes da sua sessão de amanhã — leva uns 5 minutos e ajuda no primeiro encontro. Se preferir conversar só na sessão, tudo bem também 😊\n${urlOf(l)}`, kind: 'manual', patient_id: p.id }).catch(() => {});
  }
}
