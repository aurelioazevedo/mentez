// Painel → Marketing → Campanha de boas-vindas: e-mails automáticos que acompanham a clínica nos 14 dias de teste
// (orientações de uso, canais de ajuda) e, depois que ela assina, o convite do “Indique e ganhe” com as regras de
// desconto lidas do sistema NO MOMENTO DO ENVIO (Painel → Indicações).
// Cada e-mail vai uma única vez por clínica e destinatário (onboarding_sends, chave única). Só sai o e-mail cujo dia
// chegou há menos de 2 dias: ligar a campanha não dispara e-mails antigos para clínicas antigas.
// Descadastro em um clique (link assinado no rodapé + List-Unsubscribe).
import crypto from 'node:crypto';
import * as T from './tenancy.js';
import { q } from './db.js';
import * as PC from './platcomm.js';
import * as Referral from './referral.js';
import * as Billing from './billing.js';

const KEY = 'onboarding';
const WINDOW_H = 48; // e-mail atrasado mais que isso não sai mais
export const REF_KEY = 'indique';

// Textos padrão (o Painel pode editar tudo). Variáveis: ver VARS.
const CHANNELS = `Precisa de ajuda? Estamos por perto:
• Zelo, o assistente da Mentez: botão de ajuda no canto da tela, responde na hora, a qualquer momento
• Central de ajuda com o passo a passo de cada módulo: {link}/ajuda
• Chamado para a equipe Mentez: {link}/suporte/novo
• E-mail: {contato}`;
export const DEF_STEPS = [
  { key: 'd0', day: 0, subject: 'Boas-vindas à Mentez! Seus primeiros passos', button: 'Entrar na Mentez', url: '{link}', trialOnly: false, body: `Olá, {nome}!

Que bom ter você na Mentez! Nos próximos {dias_teste} dias você usa o sistema completo, sem compromisso, e nós vamos mandar algumas dicas curtas para aproveitar bem esse período.

Para começar com o pé direito, sugerimos três passos (levam uns 10 minutos):
1. Complete os dados do consultório e o seu perfil profissional em Configurações.
2. Cadastre um paciente (pode ser um paciente de teste).
3. Marque uma sessão na Agenda.

O roteiro completo está em Primeiros passos: {link}/ajuda/primeiros-passos

{canais}` },
  { key: 'd1', day: 1, subject: 'Sua agenda e seus pacientes no mesmo lugar', button: 'Abrir a Agenda', url: '{link}/agenda', trialOnly: false, body: `Olá, {nome}!

Hoje a dica é a dupla que mais economiza tempo no consultório: Agenda + Pacientes.

• Sessões avulsas ou repetidas toda semana, com cores por profissional e tipo de atendimento.
• Arraste a sessão para remarcar; o sistema avisa se houver conflito de horário.
• Na ficha do paciente ficam os dados, o histórico de sessões, os documentos e o financeiro dele.
• Já usa outro sistema ou planilha? Dá para importar os pacientes: {link}/ajuda/importar-dados

Passo a passo da Agenda: {link}/ajuda/agenda

{canais}` },
  { key: 'd3', day: 3, subject: 'Prontuário seguro e documentos em poucos cliques', button: 'Ver meus pacientes', url: '{link}/pacientes', trialOnly: false, body: `Olá, {nome}!

O prontuário da Mentez foi feito para a rotina da psicologia:

• Evolução de cada sessão, com modelos prontos e anexos.
• Dados sensíveis criptografados e acesso por profissional, seguindo a LGPD e as orientações do CFP.
• Contratos, termos de consentimento, declarações e recibos gerados a partir de modelos, com assinatura eletrônica.

Como registrar a sessão: {link}/ajuda/prontuario-e-sessao
Documentos e termos: {link}/ajuda/documentos-termos-e-formularios

{canais}` },
  { key: 'd5', day: 5, subject: 'Menos faltas com lembretes automáticos no WhatsApp', button: 'Conectar o WhatsApp', url: '{link}/configuracoes/whatsapp', trialOnly: false, body: `Olá, {nome}!

Faltas e esquecimentos custam caro. Com a Mentez, o paciente recebe o lembrete da sessão no WhatsApp e confirma com um toque, e a confirmação aparece na sua agenda.

• Conecte o WhatsApp da clínica lendo um QR Code, como no WhatsApp Web.
• Escolha quando o lembrete sai (por exemplo, na véspera) e ajuste o texto.
• Ofereça o agendamento online: o paciente escolhe o horário livre pelo link da clínica.

Como configurar: {link}/ajuda/whatsapp-e-lembretes

{canais}` },
  { key: 'd7', day: 7, subject: 'Uma semana de Mentez: hora de organizar o financeiro', button: 'Abrir o Financeiro', url: '{link}/financeiro', trialOnly: false, body: `Olá, {nome}!

Uma semana com a gente! Que tal deixar o financeiro em ordem?

• Cada sessão realizada vira uma cobrança, com valor por paciente ou por pacote.
• Receba por Pix e cartão e veja quem está em dia e quem está devendo.
• Recibos e relatórios para o Imposto de Renda e o Carnê-Leão sem planilha.

Passo a passo: {link}/ajuda/financeiro

{canais}` },
  { key: 'd10', day: 10, subject: 'Teleconsulta e jogos terapêuticos, direto do sistema', button: 'Conhecer a Teleconsulta', url: '{link}/ajuda/teleconsulta', trialOnly: false, body: `Olá, {nome}!

Atende online? A Mentez tem sala de teleconsulta própria: o paciente entra pelo link da sessão, sem instalar nada.

• Durante o atendimento, use os Jogos e os baralhos terapêuticos na tela compartilhada com o paciente (crianças, adolescentes e adultos).
• Exercícios e escalas podem ser enviados para o paciente responder no portal dele.

Teleconsulta: {link}/ajuda/teleconsulta
Jogos e baralhos: {link}/ajuda/jogos

{canais}` },
  { key: 'd12', day: 12, subject: 'Faltam {dias_restantes} dias do seu teste grátis', button: 'Escolher meu plano', url: '{link}/configuracoes/assinatura', trialOnly: true, body: `Olá, {nome}!

O seu teste grátis termina em {fim_teste}. Para continuar usando a Mentez sem interrupção, é só escolher o plano e a forma de pagamento.

Tudo o que você cadastrou (pacientes, agenda, prontuários e financeiro) continua exatamente onde está.

Ficou alguma dúvida sobre os planos ou sobre o sistema? Fale com a gente:

{canais}` },
  { key: 'd14', day: 14, subject: 'Último dia do seu teste grátis na Mentez', button: 'Assinar a Mentez', url: '{link}/configuracoes/assinatura', trialOnly: true, body: `Olá, {nome}!

Hoje é o último dia do seu teste grátis. Assine para não perder o acesso à agenda, aos prontuários e aos lembretes dos seus pacientes.

Seus dados ficam guardados com segurança, e você continua de onde parou.

Se precisar de mais tempo ou de ajuda para decidir, fale com a gente:

{canais}` },
];
export const DEF_REF = { enabled: true, delayDays: 2, subject: '{nome}, indique a Mentez e ganhe desconto na mensalidade', button: 'Ver minhas indicações', url: '{link}/configuracoes/indicacao', body: `Olá, {nome}!

Obrigado por assinar a Mentez! Agora você pode ganhar desconto na mensalidade indicando a Mentez para colegas psicólogos e clínicas.

Seu link de indicação:
{link_indicacao}

Como funciona hoje:
{regras_indicacao}

Uma sugestão de mensagem para enviar aos colegas:
"{mensagem_indicacao}"

Acompanhe suas indicações e o seu desconto em Configurações → Indique e ganhe.

{canais}` };
export const VARS = [
  ['{nome}', 'primeiro nome de quem recebe'], ['{clinica}', 'nome da clínica ou do consultório (cuidado: para quem atende sozinho costuma ser o próprio nome)'], ['{link}', 'endereço da clínica na Mentez'],
  ['{dias_teste}', 'dias do teste grátis'], ['{dias_restantes}', 'dias que faltam do teste'], ['{fim_teste}', 'data do fim do teste'],
  ['{contato}', 'e-mail de contato da Mentez'], ['{canais}', 'bloco “Precisa de ajuda?” com os canais'],
  ['{link_indicacao}', 'link de indicação da clínica'], ['{regras_indicacao}', 'regras atuais de desconto (Painel → Indicações)'], ['{mensagem_indicacao}', 'mensagem de indicação com o link'],
];

const clip = (v, n) => String(v ?? '').replace(/\r/g, '').slice(0, n);
const getS = async (k) => (await T.pone('SELECT v FROM platform_settings WHERE k = ?', [k]))?.v || null;
const setS = (k, v) => T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]);

export async function migrate() {
  await T.pq(`CREATE TABLE IF NOT EXISTS onboarding_sends (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant_id INT NOT NULL, step VARCHAR(30) NOT NULL, email VARCHAR(190) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'enviado', error VARCHAR(300) NULL, sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_onb (tenant_id, step, email), INDEX (sent_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq(`CREATE TABLE IF NOT EXISTS onboarding_optout (
    email VARCHAR(190) NOT NULL PRIMARY KEY, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  if (!(await T.pone("SELECT 1 x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tenants' AND COLUMN_NAME = 'subscribed_at'"))) {
    await T.pq('ALTER TABLE tenants ADD COLUMN subscribed_at DATETIME NULL');
    // quem já assinava antes desta coluna não recebe o convite de indicação como se tivesse acabado de assinar
    await T.pq("UPDATE tenants SET subscribed_at = COALESCE(ref_paid_at, created_at) WHERE billing_status = 'ativa'");
  }
}
// Chamado quando o pagamento é confirmado (Asaas / Mercado Pago): guarda a data da 1ª assinatura
export async function markSubscribed(tenantId) { await T.pq('UPDATE tenants SET subscribed_at = NOW() WHERE id = ? AND subscribed_at IS NULL', [tenantId]); }

// Frases dos textos padrão antigos que citavam o nome da clínica (para quem atende sozinho, o nome da “clínica”
// costuma ser o da própria pessoa e o e-mail ficava “Olá, Ana! Que bom ter a Ana Souza Psicologia…”)
const OLD_PHRASES = [["Boas-vindas à Mentez, {nome}!", "Boas-vindas à Mentez! Seus primeiros passos"], ["Que bom ter a {clinica} na Mentez. Nos próximos {dias_teste} dias você usa o sistema completo", "Que bom ter você na Mentez! Nos próximos {dias_teste} dias você usa o sistema completo"], ["O teste grátis da {clinica} termina em {fim_teste}.", "O seu teste grátis termina em {fim_teste}."], ["Hoje é o último dia do teste grátis da {clinica}.", "Hoje é o último dia do seu teste grátis."], ["1. Complete os dados da clínica e o seu perfil profissional em Configurações.", "1. Complete os dados do consultório e o seu perfil profissional em Configurações."]];
const modernize = (t) => OLD_PHRASES.reduce((acc, [o, n]) => acc.split(o).join(n), String(t ?? ''));
export async function config() {
  let c = {}; try { c = JSON.parse((await getS(KEY)) || '{}'); } catch { /* padrão */ }
  const saved = new Map((Array.isArray(c.steps) ? c.steps : []).map((s) => [s.key, s]));
  const steps = Array.isArray(c.steps) && c.steps.length ? c.steps.map((s) => ({ ...(DEF_STEPS.find((d) => d.key === s.key) || {}), ...s })) : DEF_STEPS.map((d) => ({ ...d, ...(saved.get(d.key) || {}) }));
  return { enabled: !!c.enabled, to: c.to === 'todos' ? 'todos' : 'admins', channels: c.channels ?? CHANNELS,
    steps: steps.map((s) => ({ ...s, subject: modernize(s.subject), body: modernize(s.body), day: Math.max(0, Math.min(60, Number(s.day) || 0)), active: s.active !== false })).sort((a, b) => a.day - b.day),
    ref: { ...DEF_REF, ...(c.ref || {}), delayDays: Math.max(0, Math.min(30, Number(c.ref?.delayDays ?? DEF_REF.delayDays) || 0)) } };
}
export async function saveConfig(b) {
  const cur = await config();
  const steps = [];
  for (let i = 0; i < 30; i++) {
    const subject = clip(b[`s${i}_subject`], 160).trim(); const body = clip(b[`s${i}_body`], 6000).trim();
    if (b[`s${i}_key`] === undefined) continue;
    if (!subject || !body) continue; // assunto ou texto vazio = e-mail removido
    const key = /^[a-z0-9]{1,20}$/.test(b[`s${i}_key`]) ? b[`s${i}_key`] : `c${Date.now().toString(36)}${i}`;
    steps.push({ key, day: Math.max(0, Math.min(60, Number.parseInt(b[`s${i}_day`], 10) || 0)), subject, body, button: clip(b[`s${i}_button`], 60).trim(), url: clip(b[`s${i}_url`], 300).trim(),
      trialOnly: !!b[`s${i}_trial`], active: !!b[`s${i}_active`] });
  }
  if (!steps.length) return { error: 'Deixe pelo menos um e-mail na sequência.' };
  const ref = { enabled: !!b.ref_enabled, delayDays: Math.max(0, Math.min(30, Number.parseInt(b.ref_delay, 10) || 0)), subject: clip(b.ref_subject, 160).trim() || DEF_REF.subject,
    body: clip(b.ref_body, 6000).trim() || DEF_REF.body, button: clip(b.ref_button, 60).trim(), url: clip(b.ref_url, 300).trim() };
  await setS(KEY, JSON.stringify({ enabled: !!b.enabled, to: b.to === 'todos' ? 'todos' : 'admins', channels: clip(b.channels, 2000).trim() || CHANNELS, steps, ref, enabledAt: cur.enabledAt }));
  return { ok: true };
}
export async function setEnabled(on) { let c = {}; try { c = JSON.parse((await getS(KEY)) || '{}'); } catch { /* novo */ } c.enabled = !!on; await setS(KEY, JSON.stringify(c)); }
export async function resetTexts() { let c = {}; try { c = JSON.parse((await getS(KEY)) || '{}'); } catch { /* novo */ } delete c.steps; delete c.ref; delete c.channels; await setS(KEY, JSON.stringify(c)); }

// Descadastro: link assinado com a chave da plataforma
const skey = () => crypto.createHash('sha256').update(`mentez-onb|${process.env.MENTEZ_MASTER_KEY || ''}`).digest();
export const tokenOf = (email) => { const e = Buffer.from(String(email).toLowerCase()).toString('base64url'); return `${e}.${crypto.createHmac('sha256', skey()).update(e).digest('base64url').slice(0, 22)}`; };
export function emailOfToken(tok) {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{22})$/.exec(String(tok || '')); if (!m) return null;
  const good = crypto.createHmac('sha256', skey()).update(m[1]).digest('base64url').slice(0, 22);
  if (!crypto.timingSafeEqual(Buffer.from(good), Buffer.from(m[2]))) return null;
  return Buffer.from(m[1], 'base64url').toString();
}
export const unsubUrl = (email) => `https://app.${T.baseDomain()}/emails/sair/${tokenOf(email)}`;
export async function optOut(email) { await T.pq('INSERT IGNORE INTO onboarding_optout (email) VALUES (?)', [String(email).toLowerCase().slice(0, 190)]); }
export async function optIn(email) { await T.pq('DELETE FROM onboarding_optout WHERE email = ?', [String(email).toLowerCase()]); }
const optedOut = async (email) => !!(await T.pone('SELECT 1 x FROM onboarding_optout WHERE email = ?', [String(email).toLowerCase()]));

// Regras de indicação como estão AGORA no sistema (Painel → Indicações)
export function rulesText(c) {
  const pct = (p) => `${Math.min(p, c.maxPct)}%`;
  const tiers = c.tiers.filter(([, p]) => p > 0);
  const lines = [];
  if (c.bonusDays > 0) lines.push(`• Quem se cadastrar pelo seu link ganha ${c.bonusDays} dias a mais de teste grátis.`);
  lines.push('• Quando uma clínica indicada por você vira assinante, sua mensalidade ganha desconto, que cresce com o número de indicadas assinando:');
  for (const [n, p] of tiers) lines.push(`   – ${n} ${n === 1 ? 'indicada assinante' : 'indicadas assinantes'}: ${pct(p)} de desconto`);
  lines.push(`• O desconto máximo é de ${Referral.topPct(c)}% na mensalidade.`);
  lines.push(c.mode === 'meses' ? `• Cada indicada conta para o seu desconto nos ${c.months} meses seguintes ao primeiro pagamento dela.` : '• Cada indicada conta para o seu desconto enquanto continuar assinante.');
  lines.push('• Se uma indicada deixar de pagar, o desconto volta para a faixa correspondente. O desconto é aplicado sozinho na sua próxima mensalidade.');
  return lines.join('\n');
}

const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'tudo bem';
const brD = (d) => { const s = String(d instanceof Date ? d.toISOString() : d || '').slice(0, 10); return s ? s.split('-').reverse().join('/') : ''; };
const fill = (s, v) => String(s || '').replace(/\{([a-z_]+)\}/g, (m, k) => (k in v ? v[k] : m));

// Variáveis de uma clínica + destinatário (as regras de indicação só são lidas quando o texto usa)
async function varsFor(t, user, text) {
  const link = String(t.env?.PUBLIC_URL || `https://${t.slug}.${T.baseDomain()}`).replace(/\/$/, '');
  const end = t.trialEndsAt || t.trial_ends_at;
  const left = end ? Math.max(0, Math.ceil((new Date(end).getTime() - Date.now()) / 864e5)) : Billing.TRIAL_DAYS();
  const v = { nome: firstName(user?.name), clinica: t.name, link, dias_teste: String(Billing.TRIAL_DAYS()), dias_restantes: String(left), fim_teste: brD(end) || '—', contato: await Billing.siteContact() };
  if (/\{(link_indicacao|regras_indicacao|mensagem_indicacao)\}/.test(text)) {
    const c = await Referral.config(true); const code = await Referral.codeOf(t); const url = Referral.shareUrl(code);
    Object.assign(v, { link_indicacao: url, regras_indicacao: rulesText(c), mensagem_indicacao: Referral.fill(c.message, { link: url, days: c.bonusDays }) });
  }
  return v;
}
// Monta o e-mail (assunto, texto, botão) para uma clínica e uma pessoa
export async function render(step, t, user, channels) {
  const all = `${step.subject}\n${step.body}\n${step.url}\n${channels}`;
  const v = await varsFor(t, user, all);
  v.canais = fill(channels, v);
  return { subject: fill(step.subject, v), body: fill(step.body, v), button: step.button && step.url ? { label: fill(step.button, v), url: fill(step.url, v) } : null };
}
export async function recipients(t, to) {
  return T.run(t, () => q(`SELECT id, name, email FROM users WHERE active = 1 AND email LIKE '%@%' ${to === 'todos' ? '' : "AND role = 'admin'"} ORDER BY id`)).catch(() => []);
}
async function deliver(t, stepKey, mail, email, { test = false } = {}) {
  try {
    await PC.mailSend(email, mail.subject, mail.body, mail.button, { unsubUrl: unsubUrl(email), kind: 'campanhas' });
    if (!test) await T.pq("INSERT INTO onboarding_sends (tenant_id, step, email, status) VALUES (?,?,?, 'enviado') ON DUPLICATE KEY UPDATE status = 'enviado', error = NULL, sent_at = NOW()", [t.id, stepKey, email]);
    return true;
  } catch (e) {
    if (!test) await T.pq("INSERT INTO onboarding_sends (tenant_id, step, email, status, error) VALUES (?,?,?, 'erro', ?) ON DUPLICATE KEY UPDATE status = 'erro', error = VALUES(error), sent_at = NOW()", [t.id, stepKey, email, String(e.message).slice(0, 300)]).catch(() => {});
    if (test) throw e;
    return false;
  }
}
export async function sendTest(step, t, toEmail, channels) {
  const users = await recipients(t, 'admins');
  const mail = await render(step, t, users[0] || { name: '' }, channels);
  await deliver(t, step.key, { ...mail, subject: `[Teste] ${mail.subject}` }, toEmail, { test: true });
}

// Fila: e-mails devidos agora (dia chegou há menos de WINDOW_H horas e ainda não enviados; um envio com erro é tentado de novo na hora seguinte)
const hoursSince = (d) => (Date.now() - new Date(d).getTime()) / 36e5;
const addDays = (d, n) => new Date(new Date(d).getTime() + n * 864e5);
let running = false;
export async function tick() {
  if (running || !T.multi()) return; running = true;
  try {
    const c = await config(); if (!c.enabled) return;
    if (!PC.mailReady(await PC.mailConfig())) return;
    const hour = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(new Date()));
    if (hour < 8 || hour >= 20) return; // e-mail em horário comercial
    const maxDay = Math.max(0, ...c.steps.map((s) => s.day));
    const rows = await T.pq(`SELECT id FROM tenants WHERE status = 'ativa' AND billing_status <> 'cancelada'
      AND (created_at >= NOW() - INTERVAL ? DAY OR subscribed_at >= NOW() - INTERVAL ? DAY)`, [maxDay + 3, c.ref.delayDays + 4]);
    const refOn = c.ref.enabled && (await Referral.config(true)).enabled;
    const tenants = rows.length ? await T.all() : [];
    for (const { id } of rows) {
      const t = tenants.find((x) => x.id === id); if (!t) continue;
      const raw = await T.pone('SELECT created_at, subscribed_at, billing_status FROM tenants WHERE id = ?', [id]);
      const due = [];
      for (const s of c.steps) {
        if (!s.active) continue;
        if (s.trialOnly && raw.billing_status !== 'teste') continue;
        const h = hoursSince(addDays(raw.created_at, s.day)); if (h >= 0 && h < WINDOW_H) due.push([s, c.to]);
      }
      if (refOn && raw.subscribed_at && raw.billing_status === 'ativa') {
        const h = hoursSince(addDays(raw.subscribed_at, c.ref.delayDays)); if (h >= 0 && h < WINDOW_H * 2) due.push([{ ...c.ref, key: REF_KEY }, 'admins']);
      }
      if (!due.length) continue;
      const sent = new Set((await T.pq("SELECT step, email FROM onboarding_sends WHERE tenant_id = ? AND status = 'enviado'", [id])).map((r) => `${r.step}|${r.email}`));
      for (const [s, to] of due) {
        for (const u of await recipients(t, to)) {
          const email = String(u.email).toLowerCase();
          if (sent.has(`${s.key}|${email}`) || (await optedOut(email))) continue;
          const mail = await render(s, t, u, c.channels);
          await deliver(t, s.key, mail, email);
        }
      }
    }
  } finally { running = false; }
}

export async function stats() {
  const r = await T.pone(`SELECT SUM(status = 'enviado' AND sent_at >= NOW() - INTERVAL 30 DAY) sent30, SUM(status = 'erro') errs, COUNT(DISTINCT tenant_id) clinics FROM onboarding_sends`);
  const o = await T.pone('SELECT COUNT(*) n FROM onboarding_optout');
  return { sent30: Number(r?.sent30 || 0), errs: Number(r?.errs || 0), clinics: Number(r?.clinics || 0), optouts: Number(o?.n || 0) };
}
export const history = () => T.pq('SELECT s.tenant_id, t.name, s.step, s.email, s.status, s.error, s.sent_at FROM onboarding_sends s LEFT JOIN tenants t ON t.id = s.tenant_id ORDER BY s.sent_at DESC LIMIT 60');
