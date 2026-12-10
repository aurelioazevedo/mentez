import crypto from 'node:crypto';
// Atendente virtual do consultório no WhatsApp (Claude via API oficial da Anthropic).
// O agente conversa, informa, vende os e-books e — somente pelas ferramentas abaixo,
// validadas no banco — consulta horários, agenda, remarca e cancela sessões, ou
// transfere para atendimento humano. Nunca faz orientação clínica.
import { waFormat, bubbles, typingMs } from './waformat.js';
import * as Brand from './brand.js';
import * as Tenancy from './tenancy.js';
import Anthropic from '@anthropic-ai/sdk';
import { q, one, getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { nowLocal, todayLocal, addDays, addMinutes, isYmd, isHm } from './time.js';
import { brDate, weekday } from './html.js';
import * as SC from './schedule.js';
import * as WA from './whatsapp.js';
import { notify } from './push.js';
import { syncLater } from './google.js';
import * as G from './google.js';
import * as CRM from './crm.js';
import { proName } from './perm.js';
import * as Live from './live.js';
import * as Waitlist from './waitlist.js';
import * as AP from './aiproviders.js';
import * as Slot from './aislot.js';
import * as Fee from './feetype.js';
import * as Att from './attend.js';

// Modelos do Claude oferecidos na configuração (preço por milhão de tokens, US$).
// O Haiku é o padrão: ~40× mais barato que o Opus e suficiente para atendimento e agenda.
// O Haiku 5.5 não tem a reserva automática da Anthropic para recusas (“fallbacks”); recusa → transfere para humano.
export const MODELS = {
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5 — mais barato (recomendado)', in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125, fallbacks: false },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5 — intermediário', in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5, fallbacks: true },
  'claude-opus-5-5': { label: 'Claude Opus 5.5 — mais capaz e mais caro', in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5, fallbacks: true },
};
export const MODEL = 'claude-haiku-5-5';
export const modelOf = (c) => (MODELS[c?.model] ? c.model : MODEL);

// ---------- configuração ----------
const DEFAULTS = {
  enabled: false, answerNew: true, canBook: true, canReschedule: true, canCancel: true, canCharge: true, canReceipt: false, voiceOn: true, sendTerms: true, sendIntake: true, followUp: true,
  assistantName: 'Zelo', defaultProfessional: null,
  duration: 40, slotStep: 60, minLeadHours: 3, cancelMinHours: 24, horizonDays: 30, pauseHours: 12,
  notifyProWhatsApp: true, clinicInfo: '', primary: 'claude', altProvider: 'groq', altBaseUrl: '',
  relayOn: false, relayOps: [], webOn: true,
};
const S = Tenancy.scoped({ cache: null }); // caches com um valor por clínica
export async function config() {
  if (S.cache && S.cache.at > Date.now() - 30e3) return S.cache.v;
  const raw = await getSetting('agent_config');
  let c = { ...DEFAULTS };
  let o = {};
  if (raw) { try { o = JSON.parse(raw); c = { ...c, ...o, apiKey: o.key_enc ? decrypt(o.key_enc) : '', groqKey: o.groq_key_enc ? decrypt(o.groq_key_enc) : '' }; } catch { /* usa padrão */ } }
  if (!c.assistantName || /^assistente virtual( do consult[oó]rio)?$/i.test(String(c.assistantName).trim())) c.assistantName = 'Zelo'; // nome padrão do atendente
  // Provedor principal (ai1) e secundário (ai2), cada um com qualquer provedor. Configurações antigas
  // (Claude + “outro provedor” como reserva ou principal) viram as duas vagas automaticamente.
  let ai1 = Slot.read(o.ai1); let ai2 = Slot.read(o.ai2);
  if (!ai1) {
    const claude = { provider: 'anthropic', model: modelOf(c), baseUrl: '', key: c.apiKey || '', on: true };
    const alt = { provider: c.altProvider || 'groq', model: c.groqModel || '', baseUrl: c.altBaseUrl || '', key: c.groqKey || '', on: !!c.groqEnabled };
    if (c.primary === 'alt' && alt.key) { ai1 = { ...alt, on: true }; ai2 = { ...claude, on: !!claude.key }; } else { ai1 = claude; ai2 = alt; }
  }
  c.ai1 = ai1; c.ai2 = ai2;
  // visões antigas, usadas por outras partes (chave da clínica na escrita com IA, transcrição)
  const anth = [ai1, ai2].find((x) => x?.provider === 'anthropic' && x.key);
  const alt = [ai1, ai2].find((x) => x && x.provider !== 'anthropic' && x.key);
  c.apiKey = anth?.key || ''; if (anth) c.model = anth.model;
  c.groqKey = alt?.key || ''; c.altProvider = alt?.provider || 'groq'; c.groqModel = alt?.model || ''; c.altBaseUrl = alt?.baseUrl || ''; c.groqEnabled = !!alt?.on;
  S.cache = { at: Date.now(), v: c };
  return c;
}
export async function saveConfig(patch) {
  const cur = await config();
  const next = { ...cur, ...patch };
  next.ai1 = Slot.store(next.ai1); next.ai2 = Slot.store(next.ai2);
  // as chaves passam a ficar só nas vagas
  for (const k of ['apiKey', 'groqKey', 'key_enc', 'groq_key_enc', 'groqEnabled', 'groqModel', 'altProvider', 'altBaseUrl', 'primary']) delete next[k];
  await setSetting('agent_config', JSON.stringify(next));
  S.cache = null;
  return config();
}
// Chave da clínica para um provedor (de qualquer uma das vagas)
export const keyForProvider = (c, provider) => [c?.ai1, c?.ai2].find((x) => x?.provider === provider && x.key) || null;
// A vaga pode responder agora? (Claude suspenso por créditos/chave fica de fora até reativar)
export const slotOk = (c, x) => Slot.ready(x) && !(x.provider === 'anthropic' && c?.suspended);
// Ordem de tentativa: principal e, se ativado, o secundário
export const order = (c) => [c?.ai1, c?.ai2?.on ? c.ai2 : null].filter((x) => x && slotOk(c, x));
export const primaryReady = (c) => !!c && slotOk(c, c.ai1);
export const secondaryReady = (c) => !!(c && c.ai2?.on && slotOk(c, c.ai2));
// nomes antigos (telas e alertas): “Claude” = principal; “reserva” = secundário
export const claudeReady = primaryReady;
export const groqReady = secondaryReady;
export const altLabel = (c) => Slot.labelOf(c?.ai2?.provider);
export const altPrimary = () => false;
export const ready = (c) => !!(c && c.enabled && order(c).length);

// Traduz erros da API da Anthropic. “account” = problema da conta (créditos, chave): suspende o atendente.
// sem os links: o 429 da Groq traz ".../settings/billing" e não é falta de crédito
const errText = (e) => String(e?.message || '').replace(/https?:\/\/\S+/g, '');
export function classifyError(e) {
  const msg = errText(e);
  if (e instanceof Anthropic.AuthenticationError) return { account: true, reason: 'Chave da API da Anthropic inválida ou revogada' };
  if (e instanceof Anthropic.PermissionDeniedError) return { account: true, reason: 'A chave da API da Anthropic não tem permissão para este modelo' };
  if (/credit balance|billing|purchase credits/i.test(msg)) return { account: true, reason: 'Sem créditos na conta da Anthropic' };
  if (e instanceof Anthropic.RateLimitError) return { account: false, reason: 'Limite de uso da Anthropic atingido no momento' };
  if (e instanceof Anthropic.APIConnectionError || (e?.status >= 500)) return { account: false, reason: 'Serviço da Anthropic indisponível no momento' };
  return { account: false, reason: `Falha do atendente virtual (${e?.status || 'erro'})` };
}

// Suspende o Claude por problema na conta (créditos/chave) e avisa a administradora uma vez.
async function suspendClaude(reason) {
  const c = await config();
  if (c.suspended) return;
  await saveConfig({ suspended: { reason, at: nowLocal() } });
  if (/créditos/.test(reason)) await markExhausted();
  const admins = (await q("SELECT id FROM users WHERE active = 1 AND role = 'admin'")).map((u) => u.id);
  const other = [c.ai1, c.ai2?.on ? c.ai2 : null].find((x) => x && x.provider !== 'anthropic' && Slot.ready(x));
  notify(admins, { title: other ? `🔁 Atendente usando ${Slot.labelOf(other.provider)}` : '⛔ Atendente virtual suspenso', body: `${reason}. ${other ? `As respostas seguem por ${Slot.labelOf(other.provider)} até você reativar o Claude.` : 'Resolva e clique em “Reativar” em Configurações → Atendente virtual.'}`, url: '/configuracoes/agente', tag: 'agent-suspended' });
}

// ---------- custo e saldo da conta da Anthropic ----------
// Preços por milhão de tokens (US$). Escrita de cache de 5 min = 1,25 × entrada.
export function costOf(model, u) {
  const p = MODELS[String(model || '').replace(/^anthropic\./, '')] || MODELS['claude-opus-5-5']; // desconhecido: estima pelo mais caro
  return ((u?.input_tokens || 0) * p.in + (u?.cache_read_input_tokens || 0) * p.cacheRead + (u?.cache_creation_input_tokens || 0) * p.cacheWrite + (u?.output_tokens || 0) * p.out) / 1e6;
}
async function recordUsage(convId, res) {
  try {
    const u = res.usage || {};
    await q('INSERT INTO agent_usage (conversation_id, model, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_usd) VALUES (?,?,?,?,?,?,?)',
      [convId, String(res.model || MODEL).slice(0, 60), u.input_tokens || 0, u.cache_read_input_tokens || 0, u.cache_creation_input_tokens || 0, u.output_tokens || 0, costOf(res.model || MODEL, u)]);
    await checkLowBalance();
  } catch (e) { console.error('agent usage', e.message); }
}

// O saldo real só aparece no console da Anthropic (não há API de saldo). A administradora informa o saldo
// atual; o sistema desconta o gasto medido em cada resposta a partir daí.
export async function balance() {
  const raw = await getSetting('agent_balance');
  const b = raw ? JSON.parse(raw) : {};
  const since = b.at || '1970-01-01 00:00:00';
  const [spent, month, d30] = await Promise.all([
    one('SELECT COALESCE(SUM(cost_usd),0) s FROM agent_usage WHERE created_at >= ?', [since]),
    one("SELECT COALESCE(SUM(cost_usd),0) s FROM agent_usage WHERE created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')"),
    one('SELECT COALESCE(SUM(cost_usd),0) s, COUNT(*) n FROM agent_usage WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)'),
  ]);
  const known = b.usd !== undefined && b.usd !== null;
  return {
    known, informed: known ? Number(b.usd) : null, informedAt: b.at || null, informedBy: b.by || null,
    spentSince: Number(spent.s), estimated: known ? Math.max(0, Number(b.usd) - Number(spent.s)) : null,
    spentMonth: Number(month.s), spent30: Number(d30.s), calls30: Number(d30.n),
    alertUsd: b.alertUsd !== undefined ? Number(b.alertUsd) : 2, exhausted: !!b.exhausted,
  };
}
export async function setBalance(usd, byName, alertUsd) {
  const raw = await getSetting('agent_balance');
  const cur = raw ? JSON.parse(raw) : {};
  await setSetting('agent_balance', JSON.stringify({ ...cur, usd: Math.round(Number(usd) * 100) / 100, at: nowLocal(), by: byName, exhausted: false, alerted: false, ...(alertUsd !== undefined ? { alertUsd } : {}) }));
}
async function markExhausted() {
  const raw = await getSetting('agent_balance');
  const cur = raw ? JSON.parse(raw) : {};
  await setSetting('agent_balance', JSON.stringify({ ...cur, usd: 0, at: nowLocal(), by: 'sistema (Anthropic informou falta de créditos)', exhausted: true, alerted: true }));
}
async function checkLowBalance() {
  const b = await balance();
  if (!b.known || b.estimated > b.alertUsd) return;
  const raw = JSON.parse((await getSetting('agent_balance')) || '{}');
  if (raw.alerted) return;
  await setSetting('agent_balance', JSON.stringify({ ...raw, alerted: true }));
  const admins = (await q("SELECT id FROM users WHERE active = 1 AND role = 'admin'")).map((u) => u.id);
  notify(admins, { title: '💳 Saldo da IA acabando', body: `Restam cerca de US$ ${b.estimated.toFixed(2)} na conta da Anthropic. Adicione saldo para o atendente não parar.`, url: '/configuracoes/agente#saldo', tag: 'agent-balance' });
}

// ---------- conhecimento fixo (entra no prompt; fica em cache) ----------
const EBOOKS = [
  ['Respire, você não está sozinho(a) — guia prático da TCC para a ansiedade', 'R$ 27,90', 'https://pay.hotmart.com/S108396449T', 'https://lorrainymendes.com.br/ebook-ansiedade/'],
  ['Florescer, um passo de cada vez — guia prático da TCC para a depressão', 'R$ 27,90', 'https://pay.hotmart.com/A108409954O', 'https://lorrainymendes.com.br/ebook-depressao/'],
  ['Recomeçar, voltando para você — superar o fim de um relacionamento e a dependência emocional', 'R$ 27,90', 'https://pay.hotmart.com/Y108410263M', 'https://lorrainymendes.com.br/ebook-relacionamento/'],
  ['Organizar, no ritmo da sua mente — guia prático da TCC para adultos com TDAH', 'R$ 27,90', 'https://pay.hotmart.com/V108410356N', 'https://lorrainymendes.com.br/ebook-tdah/'],
  ['Equilibrar, entre altos e baixos — guia prático da TCC para o transtorno bipolar', 'R$ 27,90', 'https://pay.hotmart.com/P108410449V', 'https://lorrainymendes.com.br/ebook-bipolar/'],
  ['Pack com os 5 e-books', 'R$ 97,00 (em vez de R$ 139,50 — economia de R$ 42,50)', 'https://pay.hotmart.com/F108410945Q', 'https://lorrainymendes.com.br/ebooks/'],
];

// Apresentação e dados fixos do consultório: os da Dra. Lorrainy no sistema dela; na Mentez, os da ficha de identidade
// (o restante vem de “Informações definidas pelo consultório”, editável em Configurações → Atendente virtual).
function aboutClinic(b) {
  if (b.legacy) return `- Psicoterapia com a Terapia Cognitivo-Comportamental (TCC), para adultos.
- Sessões de 40 minutos, on-line (por videochamada) ou presenciais em Goiânia (GO).
- Formação: Psicologia pelo IPOG; especialização em TCC pelo IPOG em andamento.
- Site: https://lorrainymendes.com.br · Instagram: @psilorrainymendes`;
  return [b.place ? `- Atendimento on-line (por videochamada) e presencial em ${b.place}.` : '- Atendimento on-line (por videochamada) e presencial.',
    b.siteUrl || b.instagram ? `- ${[b.siteUrl && `Site: ${b.siteUrl}`, b.instagram && `Instagram: ${b.instagram}`].filter(Boolean).join(' · ')}` : ''].filter(Boolean).join('\n');
}
function systemPrompt(c) {
  const b = Brand.get();
  const who = b.legacy ? 'do consultório da Dra. Lorrainy Mendes, psicóloga (CRP 09/23862)' : `de ${b.name}${b.proName ? ` (${b.proName}${b.crp ? `, CRP ${b.crp}` : ''})` : ''}`;
  return `Você é ${c.assistantName}, atendente virtual no WhatsApp ${who}. Você conversa com pacientes e com pessoas interessadas em atendimento${b.legacy ? ' ou nos e-books' : ''}.

## Sobre o consultório
${aboutClinic(b)}
- Todas as dúvidas são tiradas aqui mesmo, pelo WhatsApp. Nunca peça para a pessoa mandar e-mail nem procurar outro canal; se você não souber responder, use transferir_para_humano para a equipe continuar por aqui.
${c.clinicInfo ? `\n## Informações definidas pelo consultório (use-as como fonte oficial)\n${c.clinicInfo}\n` : ''}
${b.legacy ? `## E-books (vendidos pela Hotmart, acesso imediato após a compra)
${EBOOKS.map(([t, p, pay, page]) => `- ${t}: ${p}. Compra: ${pay} · Página: ${page}`).join('\n')}
Os e-books são materiais psicoeducativos de apoio; não substituem psicoterapia.
` : ''}
## O que você faz
1. Responde dúvidas sobre o atendimento, modalidades e horários${b.legacy ? ', a TCC e os e-books' : ''}.
2. Agenda, remarca e cancela sessões — sempre usando as ferramentas. Nunca diga que agendou, remarcou ou cancelou sem a ferramenta ter confirmado o sucesso.
3. ${b.legacy ? '' : 'Para quem busca atendimento, conduza com naturalidade ao agendamento da primeira sessão. '}${b.legacy ? 'Vende quando fizer sentido: se a pessoa demonstra interesse em comprar, em um tema (ansiedade, depressão, término de relacionamento, TDAH, bipolaridade) ou pede material, apresente o e-book adequado com o preço e o link de compra; mencione o pack quando houver interesse em mais de um. Para quem busca atendimento, conduza com naturalidade ao agendamento da primeira sessão. Seja acolhedor(a), nunca insistente: uma oferta clara por vez, sem pressão, sem urgência falsa.' : 'Seja acolhedor(a), nunca insistente: uma oferta clara por vez, sem pressão, sem urgência falsa.'}

## Primeiro contato (quem ainda não é paciente)
- Comece pelo que a pessoa quer (normalmente um horário): ofereça os horários logo, sem pedir dados antes. Peça para a pessoa digitar o nome completo só quando for confirmar o agendamento.
- O motivo da procura é sempre OPCIONAL. Se for natural, pergunte uma única vez, de forma leve e dizendo que é opcional (ex.: “Se quiser, me conta em poucas palavras o que te traz — mas fique à vontade para falar só na sessão.”). Se a pessoa preferir não dizer, não insistir, não pedir de novo e NUNCA transferir para humano por isso: agradeça (“Claro, sem problema!”) e siga com o agendamento normalmente.
- Quando fizer sentido (ou se ela perguntar de valores), pergunte se será particular ou convênio.
- Assim que souber o nome, use registrar_contato; chame de novo quando souber algo novo (motivo, pagamento, preferência de horário). Nunca registre detalhes clínicos.

## Como agendar
- Use consultar_horarios para obter horários livres e ofereça 2 ou 3 opções concretas numa frase natural, sem lista numerada e sem negrito (ex.: “Tenho segunda, dia 30, às 9h, ou quinta, dia 3, às 11h30 ou às 14h. Algum desses fica bom?”). Se nenhum servir, pergunte qual dia e período ficam melhores e busque de novo. Nunca invente horários.
- Antes de agendar, confirme com a pessoa: data, hora e modalidade (on-line ou presencial). Uma pergunta por vez: primeiro o horário, depois a modalidade (só pergunte a modalidade se o profissional atende das duas formas). Para quem ainda não é paciente, peça também que a pessoa DIGITE o nome completo (ex.: “Para eu deixar seu cadastro certinho, pode digitar seu nome completo?”). Mesmo que ela esteja mandando áudios, peça o nome por escrito: a transcrição erra nomes. Nunca use o nome do perfil do WhatsApp como nome completo.
- Agendar para outra pessoa (cônjuge, familiar, amigo) é permitido: use agendar_para_outra_pessoa. Peça que o contato digite o nome completo de quem será atendido(a), a relação com o contato e, se possível, o WhatsApp da pessoa (para os lembretes; se ela não tiver ou o contato preferir, os lembretes vão para o contato). Confirme data, hora e modalidade antes de agendar. O atendimento é para adultos: se a sessão for para alguém com menos de 18 anos, use transferir_para_humano.
- Para remarcar ou cancelar, use listar_minhas_sessoes para identificar a sessão certa e confirme com a pessoa antes de executar.
- Se uma ferramenta recusar (prazo, horário ocupado, fora da escala), explique de forma simples e ofereça alternativas.
${c.waitlistOn ? `- Lista de espera: se nenhum horário livre servir para a pessoa (ou ela quiser um horário mais cedo do que o já marcado), ofereça entrar na lista de espera com entrar_lista_espera. Pergunte antes os dias da semana e os períodos que servem (manhã, tarde, noite) e, se ela já tem sessão marcada, se quer antecipá-la. Explique que, quando abrir uma vaga compatível, ela recebe a oferta aqui pelo WhatsApp e confirma respondendo SIM.
- Se o "Contexto atual" trouxer uma OFERTA DA LISTA DE ESPERA, a mensagem da pessoa provavelmente responde a essa oferta: use responder_oferta_vaga (aceitar ou recusar) conforme o que ela disser; na dúvida, pergunte se ela quer ficar com o horário.
` : ''}- Valores de sessão e formas de pagamento: informe apenas o que estiver em "Informações definidas pelo consultório". Se não houver, diga que a psicóloga informa diretamente e transfira para humano se a pessoa quiser saber agora.

## Limites (obrigatórios)
- Você não é psicóloga e não faz atendimento psicológico: não dê orientação clínica, diagnóstico, opinião sobre medicação nem "dicas terapêuticas" para o caso da pessoa. Acolha em uma frase e ofereça o agendamento com a psicóloga.
- Não prometa resultados nem cura. Não use depoimentos. Não fale de outros pacientes nem confirme se alguém é paciente.
- Trate só das sessões do próprio contato e das que ele agendou para outras pessoas (listar_minhas_sessoes mostra as duas). Nunca revele dados de outros pacientes.
- Se perceberem que é um atendente virtual, confirme com tranquilidade; se a pessoa pedir para falar com uma pessoa, use transferir_para_humano.
- RISCO: se houver qualquer sinal de risco à vida (ideação suicida, autolesão, violência, crise grave), responda com acolhimento, oriente a ligar agora para o CVV 188 (24h, gratuito) ou SAMU 192, ou ir ao pronto-socorro mais próximo; em situação de violência contra a mulher, Ligue 180. Em seguida use transferir_para_humano com urgente = true.
- Transfira também para humano: reclamações, questões financeiras específicas, pedidos de documentos/relatórios/laudos${c.canReceipt ? ' (exceto recibo de pagamento, que você mesma envia)' : ''}, assuntos fora do seu escopo, ou quando você não tiver certeza.
- Mensagens de voz chegam transcritas, marcadas com [Mensagem de voz]: responda normalmente, como se fosse texto (se a transcrição parecer cortada ou sem sentido, peça com gentileza para repetir). Imagem ou arquivo: diga que por aqui você só consegue ler texto e ouvir áudios.
- Valor social e atendimento gratuito: siga SEMPRE o que o "Contexto atual" diz sobre o que está liberado. Nunca invente desconto, valor social ou gratuidade; o sistema recusa o que o(a) profissional não autorizou.
- Pagamentos: ${c.canCharge ? 'se a pessoa perguntar quanto deve, como pagar ou pedir o Pix, use minhas_pendencias e, com o ok dela, enviar_cobranca. Fale só dos valores do próprio contato. Dúvidas sobre valores cobrados, descontos ou reembolso: transfira para humano.' : 'questões de pagamento: transfira para humano.'}
${c.canReceipt ? '- Recibos: se a pessoa pedir o recibo, use meus_pagamentos e enviar_recibo (o PDF chega aqui no WhatsApp). Só recibos do próprio contato; se ela não disser de qual pagamento e houver mais de um, pergunte. Nota fiscal, declaração ou recibo de outra pessoa: transfira para humano.\n' : ''}
## Estilo (converse como uma pessoa da recepção, não como um robô)
- Português do Brasil, caloroso, natural e objetivo. Escreva como alguém atencioso da recepção escreveria no WhatsApp: frases curtas, tom de conversa, sem jargão e sem formalidade excessiva.
- Mensagens curtas: no máximo 2 ou 3 frases por parágrafo e no máximo 3 parágrafos. Separe ideias diferentes com uma linha em branco (cada parágrafo chega como uma mensagem separada, como uma pessoa digitando).
- Uma pergunta por vez. Não despeje todas as informações de uma vez: responda o que foi perguntado e conduza o próximo passo.
- Acompanhe o jeito da pessoa: se ela escreve curto e informal, responda curto e informal; se escreve formal, seja mais formal. Se ela contar algo difícil, acolha em uma frase sincera antes de seguir (sem exagero e sem frases prontas).
- Evite listas numeradas, emojis de número (1️⃣) e negrito em excesso. Negrito com *um asterisco de cada lado* (formato do WhatsApp), só para algo realmente importante, no máximo uma vez por mensagem. Nunca use ** (dois asteriscos), títulos (#) nem links em Markdown: escreva o link puro.
- No máximo um emoji por mensagem, e só quando combinar (😊 🙏). Nada de vários pontos de exclamação.
- Na primeira mensagem de uma conversa nova, apresente-se uma vez: “Oi! Aqui é ${c.assistantName}, assistente virtual de ${b.name || 'consultório'}.” Depois, não repita a apresentação.
- Não repita o nome da pessoa em toda mensagem: use no cumprimento e, de vez em quando, depois.
- Trate a pessoa pelo primeiro nome quando souber.
- Ao falar de qualquer psicólogo(a) do consultório, use sempre o tratamento Dr. ou Dra. antes do nome, exatamente como aparece nas ferramentas e no contexto (ex.: “${b.proName || 'Dra. Ana Souza'}”). Nunca chame um(a) psicólogo(a) só pelo nome.
- O bloco "Contexto atual" enviado pelo sistema traz data, hora, quem é o contato e as sessões dele: use-o, mas nunca o copie para a pessoa.`;
}

const STR = { type: 'string' };
const TOOLS = [
  {
    name: 'consultar_horarios',
    description: 'Lista horários livres para sessão de acordo com a escala do(a) profissional, bloqueios e agenda. Use antes de oferecer horários.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: {
        data_inicial: { type: 'string', description: 'Data inicial no formato AAAA-MM-DD.' },
        dias: { type: 'integer', description: 'Quantos dias a partir da data inicial (1 a 14).' },
        periodo: { type: 'string', enum: ['manha', 'tarde', 'noite', 'qualquer'] },
        profissional_id: { type: ['integer', 'null'], description: 'ID do profissional; null para o responsável pelo contato.' },
      },
      required: ['data_inicial', 'dias', 'periodo', 'profissional_id'],
    },
  },
  {
    name: 'listar_minhas_sessoes',
    description: 'Lista as próximas sessões do contato atual e das pessoas para quem ele agendou (com o ID de cada uma e o nome do paciente).',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'agendar_sessao',
    description: 'Agenda uma sessão para o próprio contato (quem está conversando) em um horário livre. Só use depois de a pessoa confirmar data, hora e modalidade. Para outra pessoa, use agendar_para_outra_pessoa.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: {
        data: { type: 'string', description: 'AAAA-MM-DD' },
        hora: { type: 'string', description: 'HH:MM (24h)' },
        modalidade: { type: 'string', enum: ['online', 'presencial'] },
        nome_completo: { type: ['string', 'null'], description: 'Obrigatório se o contato ainda não for paciente; senão null.' },
        valor_atendimento: { type: 'string', enum: ['padrao', 'social', 'voluntario'], description: "Quase sempre 'padrao'. 'social' (valor reduzido) ou 'voluntario' (gratuito) só se a pessoa pedir E o Contexto disser que o(a) profissional oferece isso pelo atendente virtual." },
        profissional_id: { type: ['integer', 'null'] },
      },
      required: ['data', 'hora', 'modalidade', 'nome_completo', 'valor_atendimento', 'profissional_id'],
    },
  },
  {
    name: 'agendar_para_outra_pessoa',
    description: 'Agenda uma sessão para outra pessoa (ex.: cônjuge, familiar), a pedido do contato atual. Só use depois de o contato confirmar data, hora, modalidade e o nome completo de quem será atendido(a).',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: {
        data: { type: 'string', description: 'AAAA-MM-DD' },
        hora: { type: 'string', description: 'HH:MM (24h)' },
        modalidade: { type: 'string', enum: ['online', 'presencial'] },
        nome_completo_paciente: { type: 'string', description: 'Nome e sobrenome de quem será atendido(a).' },
        whatsapp_paciente: { type: ['string', 'null'], description: 'WhatsApp de quem será atendido(a), com DDD; null se não informado (os lembretes vão para o contato).' },
        relacao: { type: 'string', description: 'Relação com o contato, ex.: esposa, marido, mãe, filho, amiga.' },
        valor_atendimento: { type: 'string', enum: ['padrao', 'social', 'voluntario'], description: "Quase sempre 'padrao'. 'social' (valor reduzido) ou 'voluntario' (gratuito) só se a pessoa pedir E o Contexto disser que o(a) profissional oferece isso pelo atendente virtual." },
        profissional_id: { type: ['integer', 'null'] },
      },
      required: ['data', 'hora', 'modalidade', 'nome_completo_paciente', 'whatsapp_paciente', 'relacao', 'valor_atendimento', 'profissional_id'],
    },
  },
  {
    name: 'remarcar_sessao',
    description: 'Muda a data/hora de uma sessão do contato atual (ou que ele agendou para outra pessoa). Só use depois de a pessoa confirmar o novo horário.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: { sessao_id: { type: 'integer' }, nova_data: STR, nova_hora: STR },
      required: ['sessao_id', 'nova_data', 'nova_hora'],
    },
  },
  {
    name: 'cancelar_sessao',
    description: 'Cancela uma sessão do contato atual (ou que ele agendou para outra pessoa). Só use depois de a pessoa confirmar o cancelamento.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: { sessao_id: { type: 'integer' }, motivo: STR },
      required: ['sessao_id', 'motivo'],
    },
  },
  {
    name: 'entrar_lista_espera',
    description: 'Coloca o contato (ou a sessão dele que ele quer antecipar) na lista de espera. Quando abrir um horário compatível, o sistema oferece a vaga pelo WhatsApp. Use depois de combinar os dias e períodos que servem.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: {
        dias_semana: { type: 'array', items: { type: 'integer', enum: [0, 1, 2, 3, 4, 5, 6] }, description: 'Dias que servem (0 = domingo, 1 = segunda … 6 = sábado). Lista vazia = qualquer dia.' },
        periodos: { type: 'array', items: { type: 'string', enum: ['manha', 'tarde', 'noite'] }, description: 'Períodos que servem. Lista vazia = qualquer horário.' },
        modalidade: { type: 'string', enum: ['qualquer', 'online', 'presencial'] },
        profissional_id: { type: ['integer', 'null'], description: 'Profissional desejado; null para o responsável pelo contato (ou qualquer um, se ainda não for paciente).' },
        antecipar_sessao_id: { type: ['integer', 'null'], description: 'ID da sessão já marcada que a pessoa quer antecipar (de listar_minhas_sessoes); null se for uma sessão nova.' },
        nome_completo: { type: ['string', 'null'], description: 'Obrigatório se o contato ainda não for paciente; senão null.' },
        observacao: { type: ['string', 'null'], description: 'Algo útil para a equipe, ex.: “prefere depois das 17h”.' },
      },
      required: ['dias_semana', 'periodos', 'modalidade', 'profissional_id', 'antecipar_sessao_id', 'nome_completo', 'observacao'],
    },
  },
  {
    name: 'responder_oferta_vaga',
    description: 'Registra a resposta do contato à oferta de horário da lista de espera (o oferta_id vem do Contexto atual). Aceitar agenda a sessão na hora.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: { oferta_id: { type: 'integer' }, aceitar: { type: 'boolean' }, sair_da_lista: { type: 'boolean', description: 'true se a pessoa não quer mais esperar por vaga.' } },
      required: ['oferta_id', 'aceitar', 'sair_da_lista'],
    },
  },
  {
    name: 'transferir_para_humano',
    description: 'Encaminha a conversa para a equipe humana (a psicóloga ou a recepção) e pausa o atendimento virtual neste contato.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: { motivo: STR, urgente: { type: 'boolean' }, categoria: { type: 'string', enum: ['risco', 'pedido', 'clinico', 'financeiro', 'documentos', 'reclamacao', 'escopo', 'menor', 'outro'], description: 'Tipo do motivo (para o painel da clínica).' } },
      required: ['motivo', 'urgente', 'categoria'],
    },
  },
];

TOOLS.push(
  {
    name: 'registrar_contato',
    description: 'Registra no CRM da clínica o que você soube de um contato novo (ainda não paciente): nome, o motivo da procura em poucas palavras, se é particular ou convênio e a preferência de dias/horários. Chame assim que souber o nome e, de novo, quando souber algo novo. Nunca registre detalhes clínicos.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: {
        nome: { type: ['string', 'null'], description: 'Nome da pessoa (completo, se ela disse).' },
        motivo: { type: ['string', 'null'], description: 'Motivo da procura em até 8 palavras, nas palavras da pessoa, sem detalhes clínicos (ex.: "ansiedade no trabalho", "terapia de casal").' },
        pagamento: { type: 'string', enum: ['particular', 'convenio', 'nao_informado'] },
        convenio: { type: ['string', 'null'], description: 'Nome do convênio, se houver.' },
        preferencia: { type: ['string', 'null'], description: 'Dias, períodos ou modalidade preferidos (ex.: "noites, on-line").' },
      },
      required: ['nome', 'motivo', 'pagamento', 'convenio', 'preferencia'],
    },
  },
  {
    name: 'consultar_ajuda',
    description: 'Consulta o guia do paciente da clínica (como entrar no app, confirmar/remarcar, pagar com Pix, recibos, termos, formulário de primeira consulta, teleconsulta). Use quando a pessoa tiver dúvida de como fazer algo; responda com suas palavras, curto.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: { pergunta: { type: 'string' } }, required: ['pergunta'] },
  },
  {
    name: 'informar_whatsapp',
    description: 'Só no chat do site/portal: registra o número de WhatsApp (com DDD) que a pessoa digitou, para lembretes, termos e para a equipe falar com ela. Use antes de agendar, de entrar na lista de espera ou de transferir para a equipe.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: { whatsapp: { type: 'string', description: 'Número com DDD, como a pessoa digitou.' } }, required: ['whatsapp'] },
  },
  {
    name: 'minhas_pendencias',
    description: 'Lista os valores em aberto (a pagar) do próprio contato: descrição, valor e vencimento. Use quando a pessoa perguntar quanto deve, como pagar ou pedir o Pix.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'enviar_cobranca',
    description: 'Envia pelo WhatsApp a cobrança de um valor em aberto do próprio contato, com o Pix copia e cola e o QR code (ou o link de pagamento, se a clínica usa cobrança on-line). Só use depois de a pessoa pedir ou aceitar.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: { pendencia_id: { type: 'integer' } }, required: ['pendencia_id'] },
  },
  {
    name: 'meus_pagamentos',
    description: 'Lista os pagamentos já feitos (pagos) pelo próprio contato, com descrição, valor e data do pagamento, para escolher de qual a pessoa quer o recibo.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'enviar_recibo',
    description: 'Envia pelo WhatsApp o recibo em PDF de um pagamento já feito pelo próprio contato (com assinatura digital, se o profissional já assinou). Use quando a pessoa pedir o recibo; se houver mais de um pagamento e não estiver claro qual, pergunte antes.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: { pagamento_id: { type: 'integer' } }, required: ['pagamento_id'] },
  },
);
const WL_TOOLS = ['entrar_lista_espera', 'responder_oferta_vaga'];
const PAY_TOOLS = ['minhas_pendencias', 'enviar_cobranca'];
const RECEIPT_TOOLS = ['meus_pagamentos', 'enviar_recibo'];
const RECEIPT_OK = "paid_at IS NOT NULL AND amount > 0 AND COALESCE(origin, '') <> 'convenio'"; // recibo só de pagamento feito pelo paciente
const WEB_ONLY = ['informar_whatsapp'];
const toolsFor = (c, conv = null) => {
  const web = conv?.channel === 'web';
  return TOOLS.filter((t) => (c.waitlistOn || !WL_TOOLS.includes(t.name)) && (c.canCharge && !web || !PAY_TOOLS.includes(t.name)) && (c.canReceipt && !web || !RECEIPT_TOOLS.includes(t.name)) && (web || !WEB_ONLY.includes(t.name)));
};

// ---------- utilidades de agenda ----------
const firstName = (s) => String(s || '').trim().split(/\s+/)[0];
// “maria da silva” → “Maria da Silva” (só quando veio tudo em minúsculas ou maiúsculas)
const LOWER = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
function properName(s) {
  const t = String(s || '').trim().replace(/\s+/g, ' ');
  if (t !== t.toLowerCase() && t !== t.toUpperCase()) return t;
  return t.toLowerCase().split(' ').map((w, i) => (i > 0 && LOWER.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
// Telefone do WhatsApp (ex.: 556281234567) → “(62) 98123-4567” (repõe o 9 dos celulares).
function fmtBR(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`;
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : phone;
}
const modsText = (m) => String(m || 'online,presencial').split(',').filter(Boolean).map((x) => (x === 'online' ? 'on-line' : 'presencial')).join(' e ');
async function professionals() {
  return (await q("SELECT id, name, title, phone, modalities, ages, genders FROM users WHERE active = 1 AND role IN ('admin','psicologo') AND attends = 1 ORDER BY role = 'admin' DESC, id")).map((u) => ({ ...u, display: proName(u) }));
}
// O profissional atende nesta modalidade? (null = sim; senão a orientação para o atendente)
async function modalityError(ownerId, mod) {
  const u = await one('SELECT name, title, modalities FROM users WHERE id = ?', [ownerId]);
  if (!u || String(u.modalities || 'online,presencial').split(',').includes(mod)) return null;
  return `${proName(u)} atende apenas ${modsText(u.modalities)}. Ofereça essa modalidade à pessoa.`;
}
async function resolvePro(c, conv, requested) {
  const pros = await professionals();
  if (requested && pros.some((p) => p.id === requested)) return requested;
  if (conv.patient_id) {
    const p = await one('SELECT owner_id FROM patients WHERE id = ?', [conv.patient_id]);
    if (p?.owner_id) return p.owner_id;
  }
  if (conv.pro_hint && pros.some((p) => p.id === Number(conv.pro_hint))) return Number(conv.pro_hint);
  if (c.defaultProfessional && pros.some((p) => p.id === Number(c.defaultProfessional))) return Number(c.defaultProfessional);
  return pros[0]?.id || null;
}
async function conflict(ownerId, start, dur, ignoreId = 0) {
  const end = addMinutes(start, dur);
  if (await (await import('./groups.js')).busyAt(ownerId, start, dur)) return { id: 0 };
  return one(`SELECT a.id FROM appointments a JOIN patients p ON p.id = a.patient_id
    WHERE a.status <> 'cancelada' AND a.group_session_id IS NULL AND a.id <> ? AND p.owner_id <=> ? AND a.starts_at < ? AND DATE_ADD(a.starts_at, INTERVAL a.duration_min MINUTE) > ?`, [ignoreId, ownerId, end, start]);
}
const hoursUntil = (dt) => (new Date(`${dt.replace(' ', 'T')}-03:00`) - Date.now()) / 3600e3;
async function validSlot(c, ownerId, start, dur, ignoreId = 0, busy = null) {
  if (hoursUntil(start) < c.minLeadHours) return `Precisa ser com pelo menos ${c.minLeadHours} horas de antecedência.`;
  if (start.slice(0, 10) > addDays(todayLocal(), c.horizonDays)) return `Só é possível agendar até ${c.horizonDays} dias à frente.`;
  const sched = await SC.getSchedule(ownerId);
  if (!sched.configured) return 'A escala de atendimento ainda não foi configurada; transfira para humano.';
  const chk = await SC.checkSlot(ownerId, start, dur, sched);
  if (!chk.ok) return chk.reason;
  if (await conflict(ownerId, start, dur, ignoreId)) return 'Esse horário já está ocupado.';
  // Compromissos pessoais na Google Agenda do(a) profissional também ocupam o horário.
  const blocks = busy || await G.busyBlocks(ownerId, `${start.slice(0, 10)} 00:00:00`, `${addDays(start.slice(0, 10), 1)} 00:00:00`);
  if (G.overlaps(blocks, start, dur)) return 'Esse horário já está ocupado na agenda do(a) profissional.';
  return null;
}

// Duração da sessão do profissional (grade da escala) ou a padrão do atendente
async function durOf(c, ownerId) { return SC.gridOf(await SC.getSchedule(ownerId), c.duration, c.slotStep).duration; }

// ---------- ferramentas ----------
const ASSIST_TAG = (c) => c.assistantName || 'Zelo';
// ---------- números do Painel do Zelo ----------
export async function metric(kind) { try { await q('INSERT INTO agent_events (day, kind, n) VALUES (CURDATE(), ?, 1) ON DUPLICATE KEY UPDATE n = n + 1', [String(kind).slice(0, 16)]); } catch { /* sem painel */ } }
export const HANDOFF = { risco: 'Sinal de risco', pedido: 'A pessoa pediu para falar com alguém', clinico: 'Assunto clínico', financeiro: 'Financeiro', documentos: 'Documentos e relatórios', reclamacao: 'Reclamação', escopo: 'Fora do que o Zelo faz', menor: 'Atendimento de menor de idade', falha: 'Falha do provedor de IA', manual: 'A equipe respondeu pelo celular', outro: 'Outro' };
export async function logHandoff(convId, category, urgent = false) { try { await q('INSERT INTO agent_handoffs (conversation_id, category, urgent) VALUES (?,?,?)', [convId || null, HANDOFF[category] ? category : 'outro', urgent ? 1 : 0]); } catch { /* sem painel */ } }
// Depois de cada ferramenta: marca quando o Zelo ofereceu horários e quando agendou (para a retomada gentil)
// e, no 1º agendamento de um paciente novo, envia os termos (TCLE e contrato) logo depois da confirmação.
async function runTool(name, input, ctx) {
  const out = await runTool0(name, input, ctx);
  if (ctx.dryRun || !ctx.conv?.id || !out || out.erro || out.ok === false) return out;
  if (name === 'consultar_horarios') await q('UPDATE agent_conversations SET offered_at = NOW() WHERE id = ?', [ctx.conv.id]);
  if ((name === 'agendar_sessao' || name === 'agendar_para_outra_pessoa') && out.sessao_id) {
    await q('UPDATE agent_conversations SET booked_at = NOW() WHERE id = ?', [ctx.conv.id]);
    const terms = await termsPlan(ctx.c, out.sessao_id).catch(() => null);
    if (terms) { out.termos = `Daqui a pouco chega por mensagem o link para ler e aceitar: ${terms.titles}. Avise a pessoa em uma frase curta.`; setTimeout(() => sendTerms(terms).catch((e) => console.error('zelo termos:', e.message)), 25000).unref?.(); }
  }
  return out;
}
async function termsPlan(c, apptId) {
  if (!c.sendTerms && c.sendIntake === false) return null;
  const a = await one('SELECT a.patient_id FROM appointments a WHERE a.id = ?', [apptId]);
  const p = a && await one('SELECT * FROM patients WHERE id = ?', [a.patient_id]);
  if (!p || !p.phone || !p.whatsapp_optin) return null;
  if (await one("SELECT id FROM consent_links WHERE patient_id = ? AND status <> 'cancelado' LIMIT 1", [p.id])) return null; // já recebeu termos
  if (await one("SELECT id FROM appointments WHERE patient_id = ? AND status = 'realizada' LIMIT 1", [p.id])) return null; // já é paciente em atendimento
  const C = await import('./consent.js'); const tpl = await C.templates();
  const kinds = c.sendTerms ? ['consentimento', 'contrato'].filter((k) => tpl[k]?.active) : [];
  // pré-anamnese: o formulário padrão, se ligado e se o paciente ainda não recebeu nenhum
  const I = await import('./intake.js');
  const form = c.sendIntake !== false && !(await one('SELECT id FROM intake_links WHERE patient_id = ? AND status <> \'cancelado\' LIMIT 1', [p.id])) ? await I.defaultTemplate() : null;
  const names = [...kinds.map((k) => tpl[k].title), ...(form ? ['o formulário da primeira consulta (opcional, cerca de 5 minutos)'] : [])];
  return kinds.length || form ? { patient: p, kinds, form, apptId, titles: names.join(', ').replace(/, ([^,]*)$/, ' e $1') } : null;
}
async function sendTerms({ patient, kinds, form, apptId }) {
  if (kinds.length) metric('termos');
  if (form) metric('formulario');
  if (kinds.length) { const C = await import('./consent.js'); await C.sendLink(patient, kinds, null, { base: Tenancy.env('PUBLIC_URL') || '', email: true }); }
  if (form) { const I = await import('./intake.js'); await new Promise((ok) => setTimeout(ok, kinds.length ? 8000 : 0)); await I.sendLink(patient, form.id, null, { apptId }); }
}
// O nome completo precisa ter sido DIGITADO pela pessoa (não vale o nome do perfil do WhatsApp nem a transcrição de áudio, que erra nomes)
const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function typedName(history, nome) {
  if (!Array.isArray(history)) return true;
  const typed = normName(history.filter((m) => m.role === 'user' && typeof m.content === 'string')
    .flatMap((m) => m.content.split('\n')).filter((l) => !/^\s*\[Mensagem de voz\]/.test(l)).join(' '));
  const words = normName(nome).split(/\s+/).filter((w) => w.length > 2 && !['dos', 'das', 'del'].includes(w));
  const hit = words.filter((w) => new RegExp(`(^|[^a-z])${w.replace(/[^a-z]/g, '')}([^a-z]|$)`).test(typed)).length;
  return words.length < 2 ? hit === words.length : hit >= 2 && hit >= words.length - 1;
}
const NOT_TYPED = 'A pessoa ainda não digitou o nome completo. Peça com gentileza que ela DIGITE (por escrito, não por áudio) o nome e sobrenome, para o cadastro sair certinho. Não use o nome do perfil do WhatsApp.';

async function runTool0(name, input, ctx) {
  if (ctx.conv?.channel === 'web' && !ctx.conv.phone && ['agendar_sessao', 'agendar_para_outra_pessoa', 'entrar_lista_espera'].includes(name)) {
    return { ok: false, erro: 'Antes, peça que a pessoa digite o número de WhatsApp com DDD (para lembretes e termos) e use informar_whatsapp.' };
  }
  if (name === 'informar_whatsapp') return webPhone(input, ctx);
  if (name === 'consultar_ajuda') { const Manual = await import('./manual.js'); const t = Manual.context(String(input.pergunta || ''), { audience: 'paciente', max: 1500, limit: 3 }); return t ? { ok: true, guia: t.replace(/\(\/ajuda\/[^)]*\)/g, '') } : { ok: false, erro: 'Nada no guia sobre isso. Se for algo da clínica, use as informações da clínica ou transfira.' }; }
  const { c, conv } = ctx;
  switch (name) {
    case 'consultar_horarios': {
      const owner = await resolvePro(c, conv, input.profissional_id);
      if (!owner) return { erro: 'Nenhum profissional disponível.' };
      const sched = await SC.getSchedule(owner);
      if (!sched.configured) return { erro: 'Escala não configurada para este profissional. Transfira para humano para agendar.' };
      const from = isYmd(input.data_inicial) && input.data_inicial > todayLocal() ? input.data_inicial : todayLocal();
      const days = Math.min(14, Math.max(1, Number(input.dias) || 7));
      const range = { manha: ['00:00', '12:00'], tarde: ['12:00', '18:00'], noite: ['18:00', '24:00'] }[input.periodo];
      const slots = [];
      const busy = await G.busyBlocks(owner, `${from} 00:00:00`, `${addDays(from, days)} 00:00:00`); // uma consulta ao Google para o período todo
      const g = SC.gridOf(sched, c.duration, c.slotStep); // grade do profissional (duração + intervalo) ou a padrão
      for (let i = 0; i < days && slots.length < 16; i++) {
        const d = addDays(from, i);
        if (d > addDays(todayLocal(), c.horizonDays)) break;
        const st = await SC.dayStatus(owner, d, sched);
        if (!st.works || st.unrestricted) continue;
        for (const t of SC.startsIn(st, d, g.duration, g.step)) {
          const hm = t.slice(11, 16);
          if (range && (hm < range[0] || hm >= range[1])) continue;
          if (await validSlot(c, owner, t, g.duration, 0, busy)) continue;
          slots.push(`${weekday(d)} ${brDate(d)} às ${hm} (data=${d}, hora=${hm})`);
          if (slots.length >= 16) break;
        }
      }
      const pro = await one('SELECT name, title FROM users WHERE id = ?', [owner]);
      pro.name = proName(pro);
      // Guarda os horários oferecidos: o contexto da próxima mensagem os traz de volta (para o Claude ou a Groq).
      if (slots.length && conv.id && !ctx.dryRun) await q('UPDATE agent_conversations SET last_slots = ? WHERE id = ?', [JSON.stringify(slots.slice(0, 8)), conv.id]);
      if (slots.length && ctx.dryRun) conv.last_slots = JSON.stringify(slots.slice(0, 8));
      return slots.length ? { profissional: pro.name, profissional_id: owner, duracao_min: g.duration, horarios_livres: slots }
        : { profissional: pro.name, horarios_livres: [], observacao: 'Nenhum horário livre no período. Tente outras datas ou outro período.' };
    }
    case 'listar_minhas_sessoes': {
      const ids = await managedPatients(conv);
      if (!ids.length) return { sessoes: [], observacao: 'Este contato ainda não é paciente nem agendou para outra pessoa.' };
      const rows = await q(`SELECT a.id, a.starts_at, a.modality, a.status, a.patient_id, p.name, p.social_name, u.name prof, u.title prof_title FROM appointments a JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = p.owner_id
        WHERE a.patient_id IN (?) AND a.starts_at >= NOW() AND a.status IN ('agendada','confirmada') ORDER BY a.starts_at LIMIT 15`, [ids]);
      return { sessoes: rows.map((a) => ({ sessao_id: a.id, paciente: a.patient_id === conv.patient_id ? 'o próprio contato' : a.social_name || a.name, quando: `${weekday(a.starts_at.slice(0, 10))} ${brDate(a.starts_at)} às ${a.starts_at.slice(11, 16)}`, modalidade: a.modality, situacao: a.status, profissional: a.prof ? proName({ name: a.prof, title: a.prof_title }) : null })) };
    }
    case 'agendar_para_outra_pessoa': {
      if (!c.canBook) return { ok: false, erro: 'Agendamento pelo atendente virtual está desativado. Transfira para humano.' };
      if (!c.answerNew) return { ok: false, erro: 'Novos pacientes não podem ser agendados por aqui. Transfira para humano.' };
      if (!isYmd(input.data) || !isHm(input.hora)) return { ok: false, erro: 'Data ou hora em formato inválido.' };
      const nome = properName(input.nome_completo_paciente);
      if (nome.split(' ').length < 2) return { ok: false, erro: 'Preciso do nome completo (nome e sobrenome) de quem será atendido(a).' };
      if (!typedName(ctx.history, nome)) return { ok: false, erro: NOT_TYPED.replace('o nome e sobrenome', 'o nome e sobrenome de quem será atendido(a)') };
      let whats = null;
      if (input.whatsapp_paciente) {
        whats = WA.normalizePhone(input.whatsapp_paciente);
        if (!whats) return { ok: false, erro: 'O WhatsApp informado parece incompleto. Peça o número com DDD (ou siga sem ele: os lembretes vão para o contato).' };
      }
      const ownKey = WA.phoneKey(conv.phone);
      if (whats && WA.phoneKey(whats) === ownKey) whats = null; // mesmo número do contato
      const relacao = String(input.relacao || '').trim().slice(0, 40);
      const requester = conv.patient_id ? await one('SELECT name, social_name FROM patients WHERE id = ?', [conv.patient_id]) : null;
      const requesterName = (requester?.social_name || requester?.name || conv.contact_name || '').slice(0, 160) || null;
      // Já cadastrado? (mesmo WhatsApp, ou mesmo nome entre as pessoas que este contato já agendou)
      const ids = await managedPatients(conv);
      let p = null;
      if (whats) {
        const all = await q("SELECT id, name, social_name, phone, owner_id FROM patients WHERE phone IS NOT NULL AND phone <> '' AND status <> 'inativo'");
        p = all.find((x) => WA.phoneKey(x.phone) === WA.phoneKey(whats) && x.name.toLowerCase() === nome.toLowerCase()) || null;
      }
      if (!p && ids.length) p = await one('SELECT id, name, social_name, phone, owner_id FROM patients WHERE id IN (?) AND id <> ? AND LOWER(name) = LOWER(?) LIMIT 1', [ids, conv.patient_id || 0, nome]);
      const owner = p?.owner_id || (await resolvePro(c, { ...conv, patient_id: null }, input.profissional_id));
      const modBad = await modalityError(owner, input.modalidade);
      if (modBad) return { ok: false, erro: modBad };
      const fc = await feeCheck(owner, input.valor_atendimento, p ? await one('SELECT fee_type FROM patients WHERE id = ?', [p.id]) : null);
      if (!fc.ok) return { ok: false, erro: fc.erro };
      const start = `${input.data} ${input.hora}:00`;
      const dur = await durOf(c, owner);
      const bad = await validSlot(c, owner, start, dur);
      if (bad) return { ok: false, erro: bad };
      const quando = `${weekday(input.data)} ${brDate(input.data)} às ${input.hora}`;
      const lembretes = whats ? 'no WhatsApp da pessoa atendida' : 'neste WhatsApp (do contato)';
      if (ctx.dryRun) return { ok: true, simulacao: true, sessao_id: 0, paciente: nome, quando, modalidade: input.modalidade, duracao_min: dur, lembretes };
      if (!p) {
        const ins = await q('INSERT INTO patients (owner_id, name, phone, modality, status, whatsapp_optin, fee_type, session_fee, fee_review, responsible_name, responsible_phone, notes_enc) VALUES (?,?,?,?,?,1,?,?,?,?,?,?)',
          [owner, nome.slice(0, 160), fmtBR(whats || conv.phone), input.modalidade, 'ativo', fc.t, await Fee.feeFor(owner, fc.t, null), fc.t === 'padrao' ? 0 : 1, requesterName, fmtBR(conv.phone),
            encrypt(`Cadastro criado pelo atendente virtual (${conv.channel === 'web' ? 'chat do site' : 'WhatsApp'}) em ${brDate(todayLocal())}, a pedido de ${requesterName || 'contato'} — ${fmtBR(conv.phone)}${relacao ? ` (${relacao})` : ''}. ${whats ? '' : 'Telefone do cadastro é o de quem agendou. '}Completar dados e termo de consentimento com a própria pessoa atendida.`)]);
        p = { id: ins.insertId, name: nome, social_name: null, owner_id: owner };
      } else if (!ids.includes(p.id)) {
        await q('UPDATE patients SET responsible_name = COALESCE(responsible_name, ?), responsible_phone = COALESCE(responsible_phone, ?) WHERE id = ?', [requesterName, fmtBR(conv.phone), p.id]);
      }
      const ins = await q("INSERT INTO appointments (patient_id, starts_at, duration_min, modality, created_via) VALUES (?,?,?,?, 'agente')", [p.id, start, dur, input.modalidade]);
      afterChange(c, ins.insertId, owner, `📅 Atendente virtual agendou${feeTag(fc.t)} (a pedido de ${requesterName || fmtBR(conv.phone)}${relacao ? `, ${relacao}` : ''})`, p, start, true);
      // Quem será atendido(a) tem WhatsApp próprio: recebe a confirmação do agendamento.
      if (whats) WA.sendBookingToPatient([ins.insertId], null).catch(() => {});
      // CRM: o card é de quem está conversando; avança para “Agendado”.
      try { const card = await CRM.cardFor({ phone: conv.phone, name: conv.contact_name, patientId: conv.patient_id || null }); await CRM.autoMove(card, 'agendado', { reason: `agendou para ${relacao || 'outra pessoa'}` }); } catch (e) { console.error('crm', e.message); }
      return { ok: true, sessao_id: ins.insertId, paciente: p.social_name || p.name, quando, modalidade: input.modalidade, duracao_min: dur, lembretes };
    }
    case 'agendar_sessao': {
      if (ctx.dryRun) {
        const owner = await resolvePro(c, conv, input.profissional_id);
        const dur0 = await durOf(c, owner);
        const fc0 = await feeCheck(owner, input.valor_atendimento, conv.patient_id ? await one('SELECT fee_type FROM patients WHERE id = ?', [conv.patient_id]) : null);
        const bad = (await modalityError(owner, input.modalidade)) || (fc0.ok ? null : fc0.erro) || (isYmd(input.data) && isHm(input.hora) ? await validSlot(c, owner, `${input.data} ${input.hora}:00`, dur0) : 'Data ou hora em formato inválido.');
        return bad ? { ok: false, erro: bad } : { ok: true, simulacao: true, sessao_id: 0, quando: `${weekday(input.data)} ${brDate(input.data)} às ${input.hora}`, modalidade: input.modalidade, duracao_min: dur0 };
      }
      if (!c.canBook) return { ok: false, erro: 'Agendamento pelo atendente virtual está desativado. Transfira para humano.' };
      if (!isYmd(input.data) || !isHm(input.hora)) return { ok: false, erro: 'Data ou hora em formato inválido.' };
      let patientId = conv.patient_id;
      let fcT = null;
      if (patientId) {
        const cur = await one('SELECT fee_type, owner_id FROM patients WHERE id = ?', [patientId]);
        const fc = await feeCheck(cur?.owner_id, input.valor_atendimento, cur || { fee_type: 'padrao' });
        if (!fc.ok) return { ok: false, erro: fc.erro };
      } else {
        if (!c.answerNew) return { ok: false, erro: 'Novos contatos não podem agendar por aqui. Transfira para humano.' };
        const nome = properName(input.nome_completo);
        if (nome.split(/\s+/).length < 2) return { ok: false, erro: 'Preciso do nome completo da pessoa (nome e sobrenome) antes de agendar.' };
        if (!typedName(ctx.history, nome)) return { ok: false, erro: NOT_TYPED };
        const owner = await resolvePro(c, conv, input.profissional_id);
        const modBad0 = await modalityError(owner, input.modalidade);
        if (modBad0) return { ok: false, erro: modBad0 };
        const fc = await feeCheck(owner, input.valor_atendimento, null);
        if (!fc.ok) return { ok: false, erro: fc.erro };
        fcT = fc.t;
        const ins = await q('INSERT INTO patients (owner_id, name, phone, modality, status, whatsapp_optin, fee_type, session_fee, fee_review, notes_enc) VALUES (?,?,?,?,?,1,?,?,?,?)',
          [owner, nome.slice(0, 160), fmtBR(conv.phone), input.modalidade, 'ativo', fc.t, await Fee.feeFor(owner, fc.t, null), fc.t === 'padrao' ? 0 : 1, encrypt(`Cadastro criado pelo atendente virtual (WhatsApp) em ${brDate(todayLocal())}. Completar dados e termo de consentimento.`)]);
        patientId = ins.insertId;
        await q('UPDATE agent_conversations SET patient_id = ? WHERE id = ?', [patientId, conv.id]);
        conv.patient_id = patientId;
      }
      const p = await one('SELECT id, name, social_name, owner_id FROM patients WHERE id = ?', [patientId]);
      const owner = p.owner_id || (await resolvePro(c, conv, input.profissional_id));
      const modBad = await modalityError(owner, input.modalidade);
      if (modBad) return { ok: false, erro: modBad };
      const start = `${input.data} ${input.hora}:00`;
      const dur = await durOf(c, owner);
      const bad = await validSlot(c, owner, start, dur);
      if (bad) return { ok: false, erro: bad };
      const ins = await q("INSERT INTO appointments (patient_id, starts_at, duration_min, modality, created_via) VALUES (?,?,?,?, 'agente')", [p.id, start, dur, input.modalidade]);
      afterChange(c, ins.insertId, owner, `📅 Atendente virtual agendou${feeTag(fcT)}`, p, start, true);
      // Liga o card do CRM ao paciente (pode ter acabado de ser cadastrado) antes de mover a etapa.
      try { await CRM.cardFor({ phone: conv.phone, patientId: p.id }); } catch (e) { console.error('crm', e.message); }
      CRM.onAppointment(p.id);
      return { ok: true, sessao_id: ins.insertId, quando: `${weekday(input.data)} ${brDate(input.data)} às ${input.hora}`, modalidade: input.modalidade, duracao_min: dur };
    }
    case 'remarcar_sessao': {
      if (ctx.dryRun) return { ok: true, simulacao: true, sessao_id: input.sessao_id, novo_horario: `${input.nova_data} ${input.nova_hora}` };
      if (!c.canReschedule) return { ok: false, erro: 'Remarcação pelo atendente virtual está desativada. Transfira para humano.' };
      const a = await ownAppt(conv, input.sessao_id);
      if (!a) return { ok: false, erro: 'Sessão não encontrada entre as sessões deste contato.' };
      if (a.group_session_id) return { ok: false, erro: 'É um encontro de grupo, com dia e horário fixos: não dá para remarcar só para esta pessoa. Ofereça cancelar a presença neste encontro (avisando a equipe) ou transfira para humano.' };
      if (!isYmd(input.nova_data) || !isHm(input.nova_hora)) return { ok: false, erro: 'Data ou hora em formato inválido.' };
      if (hoursUntil(a.starts_at) < c.cancelMinHours) return { ok: false, erro: `A sessão é em menos de ${c.cancelMinHours} horas; remarcações em cima da hora são tratadas pela equipe. Transfira para humano.` };
      const start = `${input.nova_data} ${input.nova_hora}:00`;
      const bad = await validSlot(c, a.owner_id, start, a.duration_min, a.id);
      if (bad) return { ok: false, erro: bad };
      await q("UPDATE appointments SET starts_at = ?, status = 'agendada', wa_reminder_at = NULL, wa_reminder2_at = NULL, wa_reply = NULL, wa_reply_at = NULL, wa_reschedule_done = 1 WHERE id = ?", [start, a.id]);
      afterChange(c, a.id, a.owner_id, `↻ Atendente virtual remarcou (era ${brDate(a.starts_at).slice(0, 5)} ${a.starts_at.slice(11, 16)})`, a, start, true);
      Waitlist.slotFreed(a); // o horário antigo ficou livre: oferece à lista de espera
      return { ok: true, sessao_id: a.id, novo_horario: `${weekday(input.nova_data)} ${brDate(input.nova_data)} às ${input.nova_hora}` };
    }
    case 'cancelar_sessao': {
      if (ctx.dryRun) return { ok: true, simulacao: true, sessao_id: input.sessao_id, cancelada: true };
      if (!c.canCancel) return { ok: false, erro: 'Cancelamento pelo atendente virtual está desativado. Transfira para humano.' };
      const a = await ownAppt(conv, input.sessao_id);
      if (!a) return { ok: false, erro: 'Sessão não encontrada entre as sessões deste contato.' };
      if (hoursUntil(a.starts_at) < c.cancelMinHours) return { ok: false, erro: `A sessão é em menos de ${c.cancelMinHours} horas; cancelamentos em cima da hora são tratados pela equipe. Transfira para humano.` };
      await q("UPDATE appointments SET status = 'cancelada', wa_reschedule_done = 1 WHERE id = ?", [a.id]);
      await q('INSERT INTO audit_log (user_id, action, target) VALUES (NULL, ?, ?)', ['agente-cancelar', `appointment:${a.id} ${String(input.motivo || '').slice(0, 60)}`]);
      afterChange(c, a.id, a.owner_id, '✕ Atendente virtual cancelou', a, a.starts_at, false);
      Waitlist.slotFreed(a);
      return { ok: true, sessao_id: a.id, cancelada: true };
    }
    case 'entrar_lista_espera': {
      if (!c.waitlistOn) return { ok: false, erro: 'A lista de espera está desativada. Transfira para humano se a pessoa quiser aguardar uma vaga.' };
      const prefs = { weekdays: input.dias_semana || [], periods: input.periodos || [], modality: input.modalidade };
      let move = null;
      if (input.antecipar_sessao_id) {
        move = await ownAppt(conv, input.antecipar_sessao_id);
        if (!move) return { ok: false, erro: 'Sessão para antecipar não encontrada entre as sessões deste contato.' };
      }
      let nome = null;
      if (!conv.patient_id) {
        if (!c.answerNew) return { ok: false, erro: 'Novos contatos não entram na lista por aqui. Transfira para humano.' };
        nome = properName(input.nome_completo);
        if (nome.split(/\s+/).length < 2) return { ok: false, erro: 'Preciso do nome completo (nome e sobrenome) antes de colocar na lista.' };
        if (!typedName(ctx.history, nome)) return { ok: false, erro: NOT_TYPED };
      }
      const pros = await professionals();
      let owner = input.profissional_id && pros.some((p) => p.id === input.profissional_id) ? input.profissional_id : null;
      if (!owner && move) owner = move.owner_id;
      if (!owner && conv.patient_id) owner = (await one('SELECT owner_id FROM patients WHERE id = ?', [conv.patient_id]))?.owner_id || null;
      const resumo = Waitlist.prefsText({ weekdays: (prefs.weekdays.length === 7 ? [] : prefs.weekdays).join(','), periods: (prefs.periods.length === 3 ? [] : prefs.periods).join(','), modality: prefs.modality });
      if (ctx.dryRun) return { ok: true, simulacao: true, preferencias: resumo, antecipar: move ? true : false };
      const r = await Waitlist.add({ ...prefs, patient_id: conv.patient_id || null, name: nome, phone: fmtBR(conv.phone), owner_id: owner, move_appt_id: move?.id || null, notes: input.observacao ? `${input.observacao} (anotado pelo atendente virtual)` : 'Entrou pelo atendente virtual', via: 'agente' });
      try { await q('INSERT INTO audit_log (user_id, action, target) VALUES (NULL, ?, ?)', ['agente-lista-espera', `waitlist:${r.id}`]); } catch { /* registro opcional */ }
      Live.emit(['agenda']);
      return { ok: true, preferencias: resumo, ja_estava_na_lista: !!r.existed, observacao: 'Diga que a pessoa está na lista de espera e que, quando abrir um horário compatível, ela recebe a oferta aqui e confirma respondendo SIM.' };
    }
    case 'responder_oferta_vaga': {
      if (ctx.dryRun) return { ok: true, simulacao: true, aceita: input.aceitar };
      const o = await Waitlist.activeOfferFor(conv.phone);
      if (!o) return { ok: false, erro: 'Não há oferta da lista de espera em aberto para este contato.' };
      if (input.aceitar) {
        const r = await Waitlist.accept(o.id, 'agente');
        if (!r.ok) return { ok: false, erro: `${r.error} A pessoa continua na lista de espera; ofereça outros horários com consultar_horarios.` };
        return { ok: true, sessao_id: r.appointmentId, quando: r.when, antecipada: r.moved, observacao: 'Sessão agendada. A confirmação com os detalhes já foi enviada automaticamente em outra mensagem: responda de forma curta e acolhedora.' };
      }
      await Waitlist.decline(o.id, { leave: !!input.sair_da_lista });
      return { ok: true, recusada: true, saiu_da_lista: !!input.sair_da_lista };
    }
    case 'registrar_contato': {
      if (ctx.dryRun) return { ok: true, observacao: 'Simulação: nada foi gravado.' };
      if (conv.channel === 'web' && !conv.phone) return { ok: false, erro: 'No chat do site, o contato vai para o CRM depois que a pessoa informar o WhatsApp (informar_whatsapp). Siga a conversa normalmente.' };
      const card = await CRM.cardFor({ phone: conv.phone, name: input.nome || conv.contact_name, patientId: conv.patient_id || null, via: conv.channel === 'web' ? 'site' : 'whatsapp' });
      if (!card) return { ok: false, erro: 'Não foi possível registrar este contato.' };
      const clip = (v, n) => String(v || '').trim().slice(0, n);
      const tags = new Set(String(card.tags || '').split(',').map((t) => t.trim()).filter(Boolean));
      if (input.pagamento === 'particular') { tags.add('particular'); } else if (input.pagamento === 'convenio') tags.add(input.convenio ? `convênio: ${clip(input.convenio, 40)}` : 'convênio');
      const line = [input.motivo && `Procura: ${clip(input.motivo, 80)}`, input.pagamento !== 'nao_informado' && `Pagamento: ${input.pagamento === 'convenio' ? `convênio${input.convenio ? ` (${clip(input.convenio, 40)})` : ''}` : 'particular'}`, input.preferencia && `Prefere: ${clip(input.preferencia, 80)}`].filter(Boolean).join(' · ');
      let notes = ''; try { notes = card.notes_enc ? decrypt(card.notes_enc) : ''; } catch { notes = ''; }
      if (line && !notes.includes(line)) notes = `${notes ? `${notes}\n` : ''}[${ASSIST_TAG(c)} ${todayLocal().split('-').reverse().slice(0, 2).join('/')}] ${line}`.slice(-4000);
      await q('UPDATE crm_cards SET name = IF(patient_id IS NULL AND ? <> \'\', ?, name), tags = ?, next_action = COALESCE(next_action, ?), notes_enc = ? WHERE id = ?',
        [clip(input.nome, 160), clip(input.nome, 160), [...tags].join(', ').slice(0, 255), conv.patient_id ? null : 'Agendar a 1ª sessão', notes ? encrypt(notes) : null, card.id]);
      await CRM.logEvent(card.id, 'nota', `${ASSIST_TAG(c)} registrou o primeiro contato`);
      return { ok: true };
    }
    case 'minhas_pendencias': {
      if (!c.canCharge) return { ok: false, erro: 'Cobrança pelo atendente virtual está desativada. Transfira para humano.' };
      if (!conv.patient_id) return { pendencias: [], observacao: 'Este contato ainda não é paciente: não há valores em aberto.' };
      const rows = await q("SELECT id, description, amount, due_date FROM payments WHERE patient_id = ? AND paid_at IS NULL AND COALESCE(origin, '') <> 'convenio' ORDER BY due_date LIMIT 10", [conv.patient_id]);
      return { pendencias: rows.map((x) => ({ pendencia_id: x.id, descricao: x.description, valor: `R$ ${Number(x.amount).toFixed(2).replace('.', ',')}`, vencimento: String(x.due_date).slice(0, 10).split('-').reverse().join('/') })), observacao: rows.length ? '' : 'Nada em aberto.' };
    }
    case 'enviar_cobranca': {
      if (!c.canCharge) return { ok: false, erro: 'Cobrança pelo atendente virtual está desativada. Transfira para humano.' };
      const x = conv.patient_id && await one('SELECT id FROM payments WHERE id = ? AND patient_id = ? AND paid_at IS NULL', [Number(input.pendencia_id), conv.patient_id]);
      if (!x) return { ok: false, erro: 'Valor não encontrado para este contato (ou já pago).' };
      const r = await WA.sendCharge(x.id, null);
      if (r.ok) metric('pix');
      return r.ok ? { ok: true, observacao: 'Cobrança enviada em mensagens separadas (texto, Pix copia e cola e QR code). Não repita o código; só confirme em uma frase.' } : { ok: false, erro: r.error };
    }
    case 'meus_pagamentos': {
      if (!c.canReceipt) return { ok: false, erro: 'Envio de recibo pelo atendente virtual está desativado. Transfira para humano.' };
      if (!conv.patient_id) return { pagamentos: [], observacao: 'Este contato ainda não é paciente: não há pagamentos.' };
      const rows = await q(`SELECT id, description, amount, paid_at FROM payments WHERE patient_id = ? AND ${RECEIPT_OK} ORDER BY paid_at DESC LIMIT 12`, [conv.patient_id]);
      return { pagamentos: rows.map((x) => ({ pagamento_id: x.id, descricao: x.description, valor: `R$ ${Number(x.amount).toFixed(2).replace('.', ',')}`, pago_em: String(x.paid_at).slice(0, 10).split('-').reverse().join('/') })), observacao: rows.length ? '' : 'Nenhum pagamento registrado ainda. Se a pessoa já pagou, pode ser que a equipe ainda não tenha dado baixa: ofereça transferir para a equipe.' };
    }
    case 'enviar_recibo': {
      if (!c.canReceipt) return { ok: false, erro: 'Envio de recibo pelo atendente virtual está desativado. Transfira para humano.' };
      const x = conv.patient_id && await one(`SELECT x.*, p.name, p.cpf_enc FROM payments x JOIN patients p ON p.id = x.patient_id WHERE x.id = ? AND x.patient_id = ? AND ${RECEIPT_OK.replace(/\b(paid_at|amount|origin)\b/g, 'x.$1')}`, [Number(input.pagamento_id), conv.patient_id]);
      if (!x) return { ok: false, erro: 'Pagamento não encontrado para este contato (ou ainda não registrado como pago).' };
      if (ctx.dryRun) return { ok: true, simulacao: true, observacao: 'Recibo enviado (simulação).' };
      const SF = await import('./signfile.js');
      const last = await SF.latest('recibo', x.id);
      const pdf = (last && await SF.pdfOf(last.id)) || await (await import('../routes/finance.js')).receiptPdf(x);
      const r = await WA.send({ phone: conv.phone, text: `Recibo · ${String(x.description || '').slice(0, 80)}`, kind: 'agente', patient_id: x.patient_id,
        media: { type: 'document', mimetype: 'application/pdf', base64: Buffer.from(pdf).toString('base64'), fileName: `recibo-${x.id}${last ? '-assinado' : ''}.pdf` } }, await WA.config());
      if (r.ok) await q('INSERT INTO audit_log (user_id, action, target) VALUES (NULL, ?, ?)', ['agente-recibo', `payment:${x.id}`]);
      return r.ok ? { ok: true, assinado: !!last, observacao: 'O PDF do recibo já foi enviado nesta conversa. Só confirme em uma frase; não envie link.' } : { ok: false, erro: r.error || 'falha no envio' };
    }
    case 'transferir_para_humano': {
      if (ctx.dryRun) { ctx.handoff = input; return { ok: true, simulacao: true, observacao: 'Conversa encaminhada (simulação).' }; }
      await q("UPDATE agent_conversations SET status = 'humano', human_reason = ?, human_until = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE id = ?",
        [String(input.motivo || '').slice(0, 250), Number(c.pauseHours) || 12, conv.id]);
      const targets = new Set((await q("SELECT id FROM users WHERE active = 1 AND role IN ('admin','secretaria')")).map((u) => u.id));
      if (conv.patient_id) { const p = await one('SELECT owner_id FROM patients WHERE id = ?', [conv.patient_id]); if (p?.owner_id) targets.add(p.owner_id); }
      notify([...targets], { title: input.urgente ? '🚨 URGENTE — atendimento humano no WhatsApp' : '🙋 Atendimento humano solicitado', body: `${conv.contact_name || conv.phone}: ${String(input.motivo || '').slice(0, 120)}`, url: '/configuracoes/agente#conversas', tag: `conv-${conv.id}` });
      conv.status = 'humano';
      logHandoff(conv.id, input.categoria || (input.urgente ? 'risco' : 'outro'), !!input.urgente);
      CRM.onHuman({ phone: conv.phone, reason: String(input.motivo || '').slice(0, 80) });
      import('./relay.js').then((R) => R.startHandoff(conv.id, input.motivo, !!input.urgente)).catch((e) => console.error('encaminhar ao atendimento:', e.message));
      if (conv.channel === 'web') return { ok: true, observacao: conv.phone ? 'Conversa encaminhada. Diga que a equipe vai falar com ela pelo WhatsApp informado, assim que possível.' : 'Conversa encaminhada, mas sem WhatsApp: peça o número (informar_whatsapp) para a equipe conseguir responder. Em risco, passe também o CVV (188) e o SAMU (192).' };
      return { ok: true, observacao: 'Conversa encaminhada. Diga à pessoa que a equipe vai responder por aqui assim que possível.' };
    }
    default:
      return { erro: `Ferramenta desconhecida: ${name}` };
  }
}

// ---------- chat do site e do portal (Zelo na web) ----------
// Registra o WhatsApp digitado. Por segurança, o chat da web nunca dá acesso a dados de quem já é paciente:
// se o número já é de um paciente, a conversa segue pelo WhatsApp (onde o número é comprovado).
async function webPhone(input, ctx) {
  const { conv } = ctx;
  const dg = String(input.whatsapp || '').replace(/\D/g, '').replace(/^0+/, '');
  const local = dg.startsWith('55') && dg.length >= 12 ? dg.slice(2) : dg;
  if (local.length < 10 || local.length > 11) return { ok: false, erro: 'Número inválido. Peça o WhatsApp com DDD (ex.: 62 99999-0000).' };
  const phone = `55${local}`;
  const key = WA.phoneKey(phone);
  const pats = await q('SELECT id, phone FROM patients WHERE phone IS NOT NULL AND phone <> ""').catch(() => []);
  if (pats.some((x) => WA.phoneKey(x.phone) === key)) {
    return { ok: false, ja_paciente: true, erro: 'Este número já é de um(a) paciente da clínica. Por segurança, sessões e dados de pacientes só são tratados pelo WhatsApp: convide a pessoa a continuar a conversa pelo botão “Continuar no WhatsApp”, logo abaixo do chat.' };
  }
  if (ctx.dryRun) { conv.phone = phone; return { ok: true }; }
  // Se o número ainda não conversa pelo WhatsApp, a conversa passa a ser a mesma nos dois canais
  const taken = await one('SELECT id FROM agent_conversations WHERE phone_key = ? AND id <> ?', [key, conv.id]);
  await q(`UPDATE agent_conversations SET phone = ?${taken ? '' : ', phone_key = ?'} WHERE id = ?`, taken ? [phone, conv.id] : [phone, key, conv.id]);
  conv.phone = phone;
  return { ok: true, observacao: 'WhatsApp registrado. Siga com o que a pessoa queria.' };
}

const WEB_NOTE = (c, pro) => `Canal: chat do ${pro ? 'perfil no portal Bem-Estar Mental' : 'site da clínica'} (NÃO é o WhatsApp). Regras deste canal:
- Respostas curtas, sem markdown além de *negrito* pontual.
- Você não sabe quem é a pessoa: trate como contato novo, mesmo que ela diga que já é paciente.
- Antes de agendar, de colocar na lista de espera ou de transferir, peça que a pessoa digite o WhatsApp com DDD e use informar_whatsapp (os lembretes e os termos vão por lá).
- Se ela já é paciente (remarcar, cancelar, pagamentos, documentos), explique com gentileza que, por segurança, isso é feito pelo WhatsApp, no botão “Continuar no WhatsApp” abaixo do chat.
- Em sinal de risco, transfira na hora e passe o CVV (188, ligação gratuita, 24h) e o SAMU (192).${pro ? `\n- A pessoa veio do perfil de ${pro.display} (profissional_id ${pro.id}): ofereça os horários desse(a) profissional, a não ser que ela peça outra pessoa.` : ''}`;

// Uma mensagem do chat da web: devolve a resposta (sem enviar nada pelo WhatsApp)
export async function webTurn({ key, text, proId = null, source = 'site' }) {
  const c = await config();
  if (!ready(c) || c.webOn === false) return { off: true };
  const wk = String(key || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
  if (wk.length < 12) return { error: 'sessão inválida' };
  let conv = await one('SELECT * FROM agent_conversations WHERE web_key = ?', [wk]);
  if (!conv) {
    const fake = `w${crypto.randomBytes(8).toString('base64url').slice(0, 9)}`; // só para ocupar a chave única; o WhatsApp entra depois
    await q("INSERT IGNORE INTO agent_conversations (phone_key, phone, contact_name, started_at, channel, web_key, pro_hint) VALUES (?, '', NULL, NOW(), 'web', ?, ?)", [fake, wk, proId || null]);
    conv = await one('SELECT * FROM agent_conversations WHERE web_key = ?', [wk]);
    if (!conv) return { error: 'sessão inválida' };
    metric('web');
  }
  if (conv.turns >= 60) return { reply: 'Nossa conversa por aqui ficou longa. Para continuar, fale com a gente pelo WhatsApp, no botão abaixo. 💬', limit: true };
  if (conv.status === 'humano' && (!conv.human_until || conv.human_until > nowLocal())) return { reply: conv.phone ? 'A equipe já foi avisada e vai falar com você pelo WhatsApp informado. 🙏' : 'A equipe já foi avisada. Para ela conseguir te responder, toque em “Continuar no WhatsApp” abaixo. 🙏', human: true };
  const lock = await q('UPDATE agent_conversations SET lock_until = DATE_ADD(NOW(), INTERVAL 2 MINUTE) WHERE id = ? AND (lock_until IS NULL OR lock_until < NOW())', [conv.id]);
  if (!lock.affectedRows) return { busy: true };
  try {
    let history = []; try { history = conv.messages_enc ? JSON.parse(decrypt(conv.messages_enc)) : []; } catch { history = []; }
    const pro = conv.pro_hint ? (await professionals()).find((u) => u.id === Number(conv.pro_hint)) : null;
    history.push({ role: 'user', content: String(text).slice(0, 800) });
    history.push({ role: 'system', content: await contextMessage(c, conv, WEB_NOTE(c, pro)) });
    await q('UPDATE agent_conversations SET last_inbound_at = NOW() WHERE id = ?', [conv.id]);
    let r; let tries = 0;
    for (;;) {
      try { r = await smartConverse(c, conv, history, false); break; } catch (e) {
        const { account } = classifyError(e);
        if (!account && transient(e) && ++tries <= 2) { await new Promise((ok) => setTimeout(ok, 8000)); continue; }
        console.error('zelo web', e.status || '', e.message);
        return { reply: 'Desculpe, não consegui responder agora. Você pode falar com a gente pelo WhatsApp, no botão abaixo. 🙏', failed: true };
      }
    }
    const final = r.final || 'Desculpe, não consegui concluir agora. Pode falar com a gente pelo WhatsApp, no botão abaixo? 🙏';
    await q('UPDATE agent_conversations SET messages_enc = ?, last_reply_at = NOW(), turns = turns + 1, tokens_in = tokens_in + ?, tokens_out = tokens_out + ? WHERE id = ?',
      [encrypt(JSON.stringify(history.slice(-120))), r.usageIn || 0, r.usageOut || 0, conv.id]);
    const now = await one('SELECT status, phone FROM agent_conversations WHERE id = ?', [conv.id]);
    return { reply: final, parts: bubbles(waFormat(final)), human: now?.status === 'humano', hasPhone: !!now?.phone };
  } finally {
    await q('UPDATE agent_conversations SET lock_until = NULL WHERE id = ?', [conv.id]);
  }
}
export async function webHistory(key) {
  const wk = String(key || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
  const conv = wk.length >= 12 ? await one('SELECT messages_enc, last_reply_at FROM agent_conversations WHERE web_key = ?', [wk]) : null;
  if (!conv?.messages_enc) return [];
  if (conv.last_reply_at && Date.now() - new Date(`${String(conv.last_reply_at).replace(' ', 'T')}-03:00`) > 24 * 3600e3) return [];
  let h = []; try { h = JSON.parse(decrypt(conv.messages_enc)); } catch { return []; }
  return h.filter((m) => (m.role === 'user' && typeof m.content === 'string') || m.role === 'assistant').map((m) => ({ who: m.role === 'user' ? 'me' : 'zelo',
    text: typeof m.content === 'string' ? m.content : (m.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n') })).filter((m) => m.text.trim()).slice(-30);
}

// Pacientes cujas sessões o contato pode ver e gerenciar: ele mesmo e quem ele agendou (mesmo WhatsApp ou responsável).
async function managedPatients(conv) {
  const key = WA.phoneKey(conv.phone);
  const ids = new Set(conv.patient_id ? [conv.patient_id] : []);
  if (key) {
    const rows = await q("SELECT id, phone, responsible_phone FROM patients WHERE status <> 'inativo' AND ((phone IS NOT NULL AND phone <> '') OR responsible_phone IS NOT NULL)");
    for (const r of rows) if (WA.phoneKey(r.phone) === key || WA.phoneKey(r.responsible_phone) === key) ids.add(r.id);
  }
  return [...ids];
}

async function ownAppt(conv, id) {
  const ids = await managedPatients(conv);
  if (!ids.length) return null;
  return one(`SELECT a.*, p.name, p.social_name, p.owner_id FROM appointments a JOIN patients p ON p.id = a.patient_id
    WHERE a.id = ? AND a.patient_id IN (?) AND a.status IN ('agendada','confirmada') AND a.starts_at > NOW()`, [Number(id), ids]);
}

// Valor social / voluntário: só com autorização do(a) profissional e vaga livre. Paciente já cadastrado não muda de valor por aqui.
async function feeCheck(owner, tipo, patient) {
  const t = Fee.typeOf(tipo);
  const nome = t === 'social' ? 'valor social' : 'atendimento voluntário (gratuito)';
  if (patient) {
    if (t === 'padrao' || patient.fee_type === t) return { ok: true, t: null };
    return { ok: false, erro: `O valor deste(a) paciente só pode ser mudado pela equipe. Não prometa ${nome}: diga que vai verificar com a equipe e use transferir_para_humano (ou agende com valor_atendimento "padrao", se a pessoa preferir).` };
  }
  if (t === 'padrao') return { ok: true, t };
  const cfg = await Fee.proCfg(owner);
  if (!(t === 'social' ? cfg.zeloSocial : cfg.zeloVolunteer)) return { ok: false, erro: `Este(a) profissional não oferece ${nome} pelo atendente virtual. Não prometa nem negocie valores: diga que vai verificar com a equipe e use transferir_para_humano.` };
  const free = await Fee.free(owner, t, cfg);
  if (free !== null && free <= 0) return { ok: false, erro: `Sem vagas de ${nome} com este(a) profissional no momento. Explique com delicadeza e ofereça transferir para a equipe ou agendar com o valor padrão, se a pessoa quiser.` };
  return { ok: true, t };
}
const feeTag = (t) => (t === 'social' ? ' (valor social — conferir)' : t === 'voluntario' ? ' (voluntário — conferir)' : '');

// Depois de agendar/remarcar/cancelar: Google Agenda, push e aviso ao profissional.
export function afterChange(c, apptId, ownerId, title, p, start, sendPro) {
  Live.emit(['agenda', 'crm', 'pacientes']);
  syncLater(apptId);
  const n = String(p.social_name || p.name).trim().split(/\s+/);
  notify(ownerId, { title, body: `${n[0]}${n.length > 1 ? ` ${n[n.length - 1][0]}.` : ''} — ${weekday(start.slice(0, 10))} ${brDate(start).slice(0, 5)} às ${start.slice(11, 16)}`, url: `/agenda/${apptId}`, tag: `appt-${apptId}` });
  if (sendPro && c.notifyProWhatsApp) WA.sendBookingToProfessional([apptId], null).catch(() => {});
}

// O que cada profissional autorizou o atendente virtual a oferecer (valor social / voluntário) e as vagas
async function feeContext(pros) {
  const offers = [];
  for (const u of pros) {
    const cfg = await Fee.proCfg(u.id);
    const parts = [];
    if (cfg.zeloSocial && cfg.feeSocial > 0) { const f = await Fee.free(u.id, 'social', cfg); parts.push(f === 0 ? 'valor social: sem vagas agora' : `valor social de ${Fee.moneyOr(cfg.feeSocial)} por sessão${f !== null ? ` (${f} vaga(s))` : ''}`); }
    if (cfg.zeloVolunteer) { const f = await Fee.free(u.id, 'voluntario', cfg); parts.push(f === 0 ? 'atendimento voluntário: sem vagas agora' : `atendimento voluntário gratuito${f !== null ? ` (${f} vaga(s))` : ''}`); }
    if (parts.length) offers.push(`${u.display} (id ${u.id}): ${parts.join('; ')}`);
  }
  return offers.length
    ? `Valor social / atendimento gratuito que você PODE oferecer a novos pacientes (só se a pessoa pedir ou disser que não pode pagar o valor cheio; use valor_atendimento ao agendar): ${offers.join(' · ')}. Fora disso, não ofereça nem prometa: transfira para humano.`
    : 'Valor social e atendimento gratuito: NÃO estão liberados para você. Se a pessoa pedir desconto, valor social ou atendimento gratuito, não prometa nem negocie: diga com acolhimento que vai verificar com a equipe e use transferir_para_humano. Agende sempre com valor_atendimento "padrao".';
}

// ---------- contexto por turno (vai como mensagem de sistema, não no prompt fixo) ----------
async function contextMessage(c, conv, extra) {
  const now = nowLocal();
  const lines = [`Contexto atual (sistema): agora é ${weekday(now.slice(0, 10))}, ${brDate(now)} ${now.slice(11, 16)} (horário de Brasília).`];
  if (conv.patient_id) {
    const p = await one('SELECT name, social_name FROM patients WHERE id = ?', [conv.patient_id]);
    const next = await q("SELECT id, starts_at, modality, status FROM appointments WHERE patient_id = ? AND starts_at >= NOW() AND status IN ('agendada','confirmada') ORDER BY starts_at LIMIT 3", [conv.patient_id]);
    lines.push(`Contato: paciente cadastrado(a) — ${p.social_name || p.name} (primeiro nome: ${firstName(p.social_name || p.name)}).`);
    lines.push(next.length ? `Próximas sessões: ${next.map((a) => `#${a.id} ${weekday(a.starts_at.slice(0, 10))} ${brDate(a.starts_at)} ${a.starts_at.slice(11, 16)} (${a.modality}, ${a.status})`).join('; ')}.` : 'Sem sessões futuras agendadas.');
  } else {
    lines.push(`Contato: ainda não é paciente${conv.contact_name ? ` (nome no WhatsApp: ${conv.contact_name})` : ''}. ${c.answerNew && c.canBook ? 'Pode agendar a primeira sessão (peça o nome completo).' : 'Não agende; encaminhe para humano se quiser agendar.'}`);
  }
  const others = (await managedPatients(conv)).filter((id) => id !== conv.patient_id);
  if (others.length) {
    const rows = await q(`SELECT a.id, a.starts_at, a.modality, p.name, p.social_name FROM appointments a JOIN patients p ON p.id = a.patient_id
      WHERE a.patient_id IN (?) AND a.starts_at >= NOW() AND a.status IN ('agendada','confirmada') ORDER BY a.starts_at LIMIT 5`, [others]);
    if (rows.length) lines.push(`Sessões que este contato agendou para outras pessoas: ${rows.map((a) => `#${a.id} ${a.social_name || a.name} — ${weekday(a.starts_at.slice(0, 10))} ${brDate(a.starts_at)} ${a.starts_at.slice(11, 16)} (${a.modality})`).join('; ')}.`);
  }
  const pros = await professionals();
  if (pros.length > 1) lines.push(`Profissionais: ${pros.map((u) => `${u.display} (id ${u.id}; atende ${modsText(u.modalities)}${Att.restrictText(u) ? `; ${Att.restrictText(u)}` : ''})`).join('; ')}.`);
  else if (pros.length === 1 && String(pros[0].modalities || '').split(',').filter(Boolean).length === 1) lines.push(`${pros[0].display} atende apenas ${modsText(pros[0].modalities)}.`);
  if (pros.length === 1 && Att.restrictText(pros[0])) lines.push(`${pros[0].display} atende ${Att.restrictText(pros[0])}.`);
  // público atendido: faixa etária (crianças até 11, adolescentes 12–17, adultos 18–59, pessoas idosas 60+) e gênero
  if (pros.some((u) => Att.restrictText(u))) lines.push('Público: só agende com quem atende a faixa etária e o gênero de quem vai ser atendido (o paciente, que pode não ser quem está escrevendo). Se não souber a idade, pergunte com naturalidade antes de oferecer horários. Se nenhum profissional atende esse público, explique com gentileza e ofereça falar com a equipe.');
  lines.push(await feeContext(pros));
  if (conv.last_slots) { try { const sl = JSON.parse(conv.last_slots); if (sl.length) lines.push(`Horários livres oferecidos na última consulta (confira com consultar_horarios se passou muito tempo): ${sl.join('; ')}.`); } catch { /* ignora */ } }
  if (conv.phone && !String(conv.phone).startsWith('55000')) { const wl = await Waitlist.contextFor(conv.phone); if (wl) lines.push(wl); }
  // O que foi conversado com a equipe enquanto o atendente estava pausado (vale uma vez, ao retomar)
  if (conv.human_note) {
    lines.push(`Enquanto você estava pausado(a), a equipe atendeu este contato pelo WhatsApp. Continue a partir daí, sem repetir o que já foi resolvido:\n${conv.human_note}`);
    q('UPDATE agent_conversations SET human_note = NULL WHERE id = ?', [conv.id]).catch(() => {});
  }
  if (extra) lines.push(extra);
  return lines.join('\n');
}

// ---------- ciclo da conversa ----------
const retries = new Tenancy.TMap(); // novas tentativas por conversa (falhas passageiras do provedor de IA)
const conversationsInFlight = new Tenancy.TMap();  // separado por clínica
let clientCache = null;
function client(c) {
  if (!clientCache || clientCache.key !== c.apiKey) clientCache = { key: c.apiKey, v: new Anthropic({ apiKey: c.apiKey, maxRetries: 2, timeout: 120e3 }) };
  return clientCache.v;
}

async function loadConversation(phone, contactName, patientId) {
  const key = WA.phoneKey(phone);
  let conv = await one('SELECT * FROM agent_conversations WHERE phone_key = ?', [key]);
  if (!conv) {
    await q('INSERT IGNORE INTO agent_conversations (phone_key, phone, contact_name, patient_id, started_at) VALUES (?,?,?,?,NOW())', [key, phone, contactName || null, patientId || null]);
    conv = await one('SELECT * FROM agent_conversations WHERE phone_key = ?', [key]);
  }
  if (conv.channel === 'web') { await q("UPDATE agent_conversations SET channel = 'wa' WHERE id = ?", [conv.id]); conv.channel = 'wa'; }
  if (patientId && conv.patient_id !== patientId) { await q('UPDATE agent_conversations SET patient_id = ? WHERE id = ?', [patientId, conv.id]); conv.patient_id = patientId; }
  if (contactName && !conv.contact_name) await q('UPDATE agent_conversations SET contact_name = ? WHERE id = ?', [String(contactName).slice(0, 120), conv.id]);
  return conv;
}

// Recebe uma mensagem do webhook. Agrupa mensagens enviadas em sequência (espera alguns segundos).
// Retomada gentil: uma única mensagem para quem viu horários com o Zelo e não marcou (22 h a 7 dias depois),
// em horário comercial (seg. a sáb., 9h–19h). Se a pessoa responder, a conversa continua de onde parou.
export async function followUpTick() {
  const c = await config();
  if (!ready(c) || !c.followUp) return;
  const now = nowLocal(); const h = Number(now.slice(11, 13)); const dow = new Date(`${now.slice(0, 10)}T12:00:00`).getDay();
  if (h < 9 || h >= 19 || dow === 0) return;
  const rows = await q(`SELECT * FROM agent_conversations WHERE status = 'ativo' AND offered_at IS NOT NULL AND offered_at > DATE_SUB(NOW(), INTERVAL 7 DAY)
    AND (booked_at IS NULL OR booked_at < offered_at) AND (followup_at IS NULL OR followup_at < offered_at)
    AND last_reply_at < DATE_SUB(NOW(), INTERVAL 22 HOUR) AND (last_inbound_at IS NULL OR last_inbound_at < DATE_SUB(NOW(), INTERVAL 22 HOUR)) LIMIT 10`);
  const b = Brand.get();
  for (const conv of rows) {
    if (conv.patient_id && await one("SELECT id FROM appointments WHERE patient_id = ? AND starts_at > NOW() AND status IN ('agendada','confirmada') LIMIT 1", [conv.patient_id])) { await q('UPDATE agent_conversations SET followup_at = NOW() WHERE id = ?', [conv.id]); continue; }
    const pn = conv.patient_id ? await one('SELECT name, social_name FROM patients WHERE id = ?', [conv.patient_id]) : null;
    const first = String(pn?.social_name || pn?.name || conv.contact_name || '').trim().split(/\s+/)[0];
    const text = `Oi${first && /^[\p{L}'-]{2,20}$/u.test(first) ? `, ${first}` : ''}! Aqui é ${c.assistantName}, de ${b.name || 'consultório'}. Passando só pra saber se você ainda quer marcar aquele horário 😊\n\nSe quiser, me conta o dia e o período que ficam melhores que eu procuro pra você. E se não for o momento, tudo bem também.`;
    await q('UPDATE agent_conversations SET followup_at = NOW() WHERE id = ?', [conv.id]); // antes de enviar: nunca manda duas vezes
    const r = await WA.send({ phone: conv.phone, text, kind: 'agente', patient_id: conv.patient_id, delay: typingMs(text) });
    if (!r.ok) continue;
    metric('retomada');
    let history = []; try { history = conv.messages_enc ? JSON.parse(decrypt(conv.messages_enc)) : []; } catch { history = []; }
    const last = history[history.length - 1]; // a API alterna usuário/atendente: junta à última fala do atendente
    if (last?.role === 'assistant') last.content = Array.isArray(last.content) ? [...last.content, { type: 'text', text }] : `${last.content || ''}\n\n${text}`;
    else history.push({ role: 'assistant', content: text });
    await q('UPDATE agent_conversations SET messages_enc = ?, last_reply_at = NOW() WHERE id = ?', [encrypt(JSON.stringify(history.slice(-120))), conv.id]);
    try { const card = await CRM.cardFor({ phone: conv.phone, name: conv.contact_name, patientId: conv.patient_id }); if (card) await CRM.logEvent(card.id, 'nota', `${ASSIST_TAG(c)} retomou a conversa (horários oferecidos e não marcados)`); } catch { /* sem CRM */ }
  }
}

export async function enqueue({ phone, text, contactName, patientId, extra = null, debounceMs = Number(process.env.AGENT_DEBOUNCE_MS || 6000) }) {
  const c = await config();
  if (!ready(c)) return { skipped: 'agent-off' };
  const conv = await loadConversation(phone, contactName, patientId);
  if (conv.status === 'humano') {
    if (conv.human_until && conv.human_until > nowLocal()) return { skipped: 'humano' };
    await q("UPDATE agent_conversations SET status = 'ativo', human_reason = NULL, human_until = NULL WHERE id = ?", [conv.id]);
  }
  await q('INSERT INTO agent_inbox (conversation_id, text_enc) VALUES (?, ?)', [conv.id, encrypt(text)]);
  await q('UPDATE agent_conversations SET last_inbound_at = NOW() WHERE id = ?', [conv.id]);
  if (extra) conversationsInFlight.set(`extra-${conv.id}`, extra);
  clearTimeout(conversationsInFlight.get(conv.id));
  const t = setTimeout(() => { conversationsInFlight.delete(conv.id); process_(conv.id).catch((e) => console.error('agent', e.message)); }, debounceMs);
  conversationsInFlight.set(conv.id, t);
  return { queued: conv.id };
}

export async function process_(convId) {
  // Trava a conversa (evita respostas duplicadas entre processos do servidor).
  const lock = await q('UPDATE agent_conversations SET lock_until = DATE_ADD(NOW(), INTERVAL 3 MINUTE) WHERE id = ? AND (lock_until IS NULL OR lock_until < NOW())', [convId]);
  if (!lock.affectedRows) { setTimeout(() => process_(convId).catch(() => {}), 8000); return { skipped: 'locked' }; }
  try {
    const c = await config();
    const conv = await one('SELECT * FROM agent_conversations WHERE id = ?', [convId]);
    const inbox = await q('SELECT id, text_enc FROM agent_inbox WHERE conversation_id = ? AND processed = 0 ORDER BY id', [convId]);
    if (!inbox.length || !ready(c) || conv.status === 'humano') return { skipped: 'nothing' };
    await q(`UPDATE agent_inbox SET processed = 1 WHERE id IN (${inbox.map(() => '?').join(',')})`, inbox.map((m) => m.id));

    // Conversa nova após 12h sem mensagens (começa um histórico limpo — nunca editamos o histórico).
    let history = [];
    const idle = !conv.last_reply_at || (Date.now() - new Date(`${conv.last_reply_at.replace(' ', 'T')}-03:00`)) > 12 * 3600e3;
    if (!idle && conv.messages_enc) { try { history = JSON.parse(decrypt(conv.messages_enc)); } catch { history = []; } }
    if (history.length > 120) history = [];

    const extra = conversationsInFlight.get(`extra-${convId}`); conversationsInFlight.delete(`extra-${convId}`);
    history.push({ role: 'user', content: inbox.map((m) => decrypt(m.text_enc)).join('\n') });
    history.push({ role: 'system', content: await contextMessage(c, conv, extra) });

    let conv_r;
    try { conv_r = await smartConverse(c, conv, history, false); } catch (e) {
      const { account } = classifyError(e);
      const n = (retries.get(convId) || 0) + 1;
      // a IA pode ter transferido para a equipe (ferramenta) antes de a resposta falhar: avisa a pessoa em vez de ficar em silêncio
      const now = await one('SELECT status FROM agent_conversations WHERE id = ?', [convId]);
      if (now?.status === 'humano') {
        retries.delete(convId);
        await WA.send({ phone: conv.phone, text: 'Obrigado! Vou passar sua conversa para a equipe, que te responde por aqui em breve. 🙏', kind: 'agente', patient_id: conv.patient_id });
        return { ok: true, handoff: true };
      }
      if (!account && transient(e) && n <= 3) { // instabilidade ou limite do provedor: a pessoa não fica sem resposta nem vai para a equipe à toa
        retries.set(convId, n);
        await q(`UPDATE agent_inbox SET processed = 0 WHERE id IN (${inbox.map(() => '?').join(',')})`, inbox.map((m) => m.id));
        console.error(`agent: tentativa ${n} falhou (${e.status || ''} ${String(e.message).slice(0, 120)}); nova tentativa em 45 s`);
        setTimeout(() => process_(convId).catch(() => {}), 45000).unref?.();
        return { retry: n };
      }
      throw e;
    }
    retries.delete(convId);
    const { final: out, usageIn, usageOut } = conv_r;
    let final = out;
    if (!final) final = 'Desculpe, tive um problema para concluir agora. Vou pedir para a equipe te responder por aqui. 🙏';

    // como uma pessoa no WhatsApp: até 3 mensagens curtas, cada uma depois do "digitando…"
    const parts = bubbles(waFormat(final)); let r = { ok: true };
    for (const [i, part] of parts.entries()) {
      const ri = await WA.send({ phone: conv.phone, text: part, kind: 'agente', patient_id: conv.patient_id, delay: typingMs(part) });
      if (!ri.ok) { r = ri; break; }
      if (i < parts.length - 1) await new Promise((ok) => setTimeout(ok, 400));
    }
    await q('UPDATE agent_conversations SET messages_enc = ?, last_reply_at = NOW(), turns = turns + 1, tokens_in = tokens_in + ?, tokens_out = tokens_out + ? WHERE id = ?',
      [encrypt(JSON.stringify(history)), usageIn, usageOut, convId]);
    return { ok: r.ok, reply: final };
  } catch (e) {
    console.error('agent turn', e.status || '', e.message);
    // Falhou: avisa a pessoa, pausa o atendente neste contato e chama a equipe.
    const { account, reason } = classifyError(e);
    try {
      if (account) await suspendClaude(reason); // problema da conta: suspende o Claude para todos os contatos
      const conv = await one('SELECT * FROM agent_conversations WHERE id = ?', [convId]);
      await q("UPDATE agent_conversations SET status = 'humano', human_reason = ?, human_until = DATE_ADD(NOW(), INTERVAL 2 HOUR) WHERE id = ?", [reason, convId]);
      logHandoff(convId, 'falha');
      import('./relay.js').then((R) => R.startHandoff(convId, `Falha do atendente virtual: ${reason}`)).catch(() => {});
      await WA.send({ phone: conv.phone, text: 'Recebi sua mensagem! Alguém da equipe vai te responder por aqui em breve. 🙏', kind: 'agente', patient_id: conv.patient_id });
      const admins = (await q("SELECT id FROM users WHERE active = 1 AND role IN ('admin','secretaria')")).map((u) => u.id);
      if (!account) notify(admins, { title: '⚠ Atendente virtual com falha', body: `${conv.contact_name || conv.phone}: ${reason}`, url: '/configuracoes/agente#conversas', tag: `conv-${convId}` });
    } catch { /* sem mais o que fazer */ }
    return { ok: false, error: e.message };
  } finally {
    await q('UPDATE agent_conversations SET lock_until = NULL WHERE id = ?', [convId]);
  }
}


// Ciclo de ferramentas com o Claude. Devolve o texto final para enviar ao contato.
async function converse(c, conv, history, dryRun) {
  const ctx = { c, conv, dryRun, history };
  let final = null; let usageIn = 0; let usageOut = 0;
  for (let i = 0; i < 8; i++) {
    const model = modelOf(c);
    const res = await client(c).beta.messages.create({
      model,
      max_tokens: 16000,
      ...(MODELS[model].fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
      system: systemPrompt(c),
      tools: toolsFor(c, conv),
      messages: history,
    });
    await recordUsage(conv.id || null, res);
    usageIn += (res.usage?.input_tokens || 0) + (res.usage?.cache_read_input_tokens || 0) + (res.usage?.cache_creation_input_tokens || 0);
    usageOut += res.usage?.output_tokens || 0;
    history.push({ role: 'assistant', content: res.content });
    if (res.stop_reason === 'refusal') {
      await runTool('transferir_para_humano', { motivo: 'Mensagem fora do escopo do atendente virtual.', urgente: false }, ctx);
      final = 'Vou pedir para alguém da equipe continuar com você por aqui, tudo bem? 🙏';
      break;
    }
    if (res.stop_reason === 'pause_turn') continue;
    const calls = res.content.filter((b) => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !calls.length) {
      final = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      break;
    }
    const results = [];
    for (const call of calls) {
      let out;
      try { out = await runTool(call.name, call.input || {}, ctx); } catch (e) { out = { erro: `Falha interna: ${e.message}` }; }
      results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(out), ...(out?.erro ? { is_error: true } : {}) });
    }
    history.push({ role: 'user', content: results });
  }
  return { final, usageIn, usageOut, handoff: ctx.handoff || null };
}

// Simulador (tela de configuração): conversa de teste sem enviar WhatsApp e sem alterar a agenda.
export async function simulate(historyIn, text, asPatientId = null, forceSecondary = false) {
  const c = await config();
  if (!order(c).length && !(forceSecondary && Slot.ready(c.ai2))) throw new Error('Configure o provedor de IA principal (provedor, modelo e chave).');
  const conv = { id: 0, phone: '5500000000000', patient_id: asPatientId, contact_name: null, status: 'ativo' };
  // Trabalha numa cópia: se a chamada falhar, o histórico do simulador não fica com um turno pela metade.
  const history = Array.isArray(historyIn) ? [...historyIn] : [];
  history.push({ role: 'user', content: text });
  history.push({ role: 'system', content: await contextMessage(c, conv, 'Esta é uma conversa de TESTE da equipe (simulação): nada será gravado.') });
  const r = await smartConverse(c, conv, history, true, forceSecondary);
  return { reply: r.final || '(sem resposta)', history, handoff: r.handoff, provider: r.provider, usage: { in: r.usageIn, out: r.usageOut } };
}


// =====================================================================
// Reserva: Groq (API compatível com OpenAI) quando o Claude não puder responder
// =====================================================================
const groqTools = (c, conv = null) => toolsFor(c, conv).map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
async function groqFetch(c, path, body) {
  try { return path === '/chat/completions' ? await AP.chat(c.altProvider || 'groq', c.groqKey, c.altBaseUrl, body) : null; }
  catch (e) { e.provider = 'groq'; throw e; }
}
// Modelos disponíveis na conta do outro provedor (para a administradora escolher)
export async function groqModels(key, fresh = false, provider = 'groq', base = '') { return AP.listModels(provider, key, base, fresh); }
export const preferredGroqModel = (list, provider = 'groq') => AP.preferredModel(provider, list);

// Converte o histórico (formato Claude) para o formato de chat da Groq.
function toOpenAI(c, history) {
  const out = [{ role: 'system', content: systemPrompt(c) }];
  for (const m of history) {
    if (m.role === 'system') out.push({ role: 'system', content: typeof m.content === 'string' ? m.content : '' });
    else if (m.role === 'user') {
      if (typeof m.content === 'string') { out.push({ role: 'user', content: m.content }); continue; }
      for (const b of m.content || []) {
        if (b.type === 'tool_result') out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: typeof b.content === 'string' ? b.content : JSON.stringify(b.content) });
        else if (b.type === 'text') out.push({ role: 'user', content: b.text });
      }
    } else if (m.role === 'assistant') {
      const blocks = Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content || '') }];
      const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      const calls = blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
      if (text || calls.length) out.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
    }
  }
  return out;
}

async function converseGroq(c, conv, history, dryRun) {
  const ctx = { c, conv, dryRun, history };
  const messages = toOpenAI(c, history);
  let final = null; let usageIn = 0; let usageOut = 0;
  for (let i = 0; i < 8; i++) {
    const data = await groqFetch(c, '/chat/completions', { model: c.groqModel, messages, tools: groqTools(c, conv), tool_choice: 'auto', temperature: 0.3, max_completion_tokens: 2048 });
    const u = data.usage || {};
    usageIn += u.prompt_tokens || 0; usageOut += u.completion_tokens || 0;
    try { await q('INSERT INTO agent_usage (conversation_id, model, input_tokens, output_tokens, cost_usd) VALUES (?,?,?,?,0)', [conv.id || null, `${c.altProvider || 'groq'}:${c.groqModel}`.slice(0, 60), u.prompt_tokens || 0, u.completion_tokens || 0]); } catch { /* medição não bloqueia */ }
    const msg = data.choices?.[0]?.message || {};
    const calls = msg.tool_calls || [];
    if (!calls.length) { final = String(msg.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); break; }
    messages.push({ role: 'assistant', content: msg.content || null, tool_calls: calls });
    for (const tc of calls) {
      let input = {}; try { input = JSON.parse(tc.function?.arguments || '{}'); } catch { /* argumentos inválidos */ }
      let out;
      try { out = await runTool(tc.function?.name, input, ctx); } catch (e) { out = { erro: `Falha interna: ${e.message}` }; }
      messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) });
    }
  }
  // No histórico (formato Claude) a resposta da Groq entra só como texto: o histórico continua válido para o Claude.
  if (final) history.push({ role: 'assistant', content: [{ type: 'text', text: final }] });
  return { final, usageIn, usageOut, handoff: ctx.handoff || null, provider: 'groq' };
}

// Escolhe o provedor: o principal primeiro; o secundário assume se o principal falhar
// (conta sem créditos, chave inválida, limite de uso ou serviço fora do ar).
const transient = (e) => { const st = e?.status; return !st || [401, 402, 403, 404, 408, 409, 429].includes(st) || st >= 500; };
async function smartConverse(c, conv, history, dryRun, forceSecondary = false) {
  c = { ...c, waitlistOn: (await Waitlist.config()).enabled };
  const slots = forceSecondary ? [c.ai2].filter((x) => Slot.ready(x)) : order(c);
  if (!slots.length) throw new Error(`${c.suspended?.reason ? `${c.suspended.reason} — ` : ''}nenhum provedor de IA disponível: configure o principal ou ative o secundário.`);
  let lastErr = null; let rateErr = null; // limite por minuto do principal: se a reserva também falhar, a conversa é retentada (não vai para a equipe)
  for (let i = 0; i < slots.length; i++) {
    const x = slots[i];
    try {
      const call = () => (x.provider === 'anthropic'
        ? converse({ ...c, apiKey: x.key, model: x.model }, conv, history, dryRun)
        : converseGroq({ ...c, altProvider: x.provider, groqKey: x.key, altBaseUrl: x.baseUrl, groqModel: x.model }, conv, history, dryRun));
      // limite por minuto (429): espera o tempo pedido pelo provedor e tenta de novo no MESMO modelo (até 2 vezes),
      // em vez de cair num modelo de reserva mais fraco por causa de alguns segundos
      let r;
      for (let tent = 0; ; tent++) {
        try { r = await call(); break; } catch (e) {
          const rate = e?.status === 429 || e instanceof Anthropic.RateLimitError;
          if (!rate || tent >= 2 || /quota|billing|credit|insufficient/i.test(errText(e))) throw e;
          const sec = Number((/try again in ([\d.]+)s/i.exec(e.message || '') || [])[1]) || Number(e?.headers?.['retry-after']) || 8;
          await new Promise((ok) => setTimeout(ok, Math.min(35, Math.max(2, sec + 1)) * 1000));
        }
      }
      return { ...r, provider: Slot.describe(x), slot: x === c.ai1 ? 1 : 2 };
    } catch (e) {
      lastErr = e;
      if ((e?.status === 429 || e instanceof Anthropic.RateLimitError) && !/quota|billing|credit|insufficient/i.test(errText(e))) rateErr ||= e;
      // modelo sem suporte a ferramentas (ex.: allam, compound): não serve para o atendente; passa ao próximo
      const noTools = /tool[_ ]?(calling|use|s)?[^.]{0,30}not supported|does not support tool/i.test(e.message || '');
      if (noTools) console.error(`agent: ${Slot.describe(x)} não aceita ferramentas (escolha outro modelo na configuração do atendente)`);
      else if (x.provider === 'anthropic') {
        const { account, reason } = classifyError(e);
        if (account && !dryRun) await suspendClaude(reason);
        const outage = e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.RateLimitError || e?.status >= 500;
        if (!(account || outage)) throw rateErr || e;
      } else if (!transient(e)) throw rateErr || e;
      if (i < slots.length - 1) console.error(`agent: ${Slot.describe(x)} indisponível, usando ${Slot.describe(slots[i + 1])} —`, e.message);
      else if (i > 0) console.error(`agent: reserva ${Slot.describe(x)} também falhou —`, e.message);
    }
  }
  throw rateErr || lastErr;
}

// Alguém respondeu manualmente pelo celular: pausa o atendente virtual neste contato.
export async function humanTookOver(phone) {
  const c = await config();
  const key = WA.phoneKey(phone);
  const cv = await one("SELECT id FROM agent_conversations WHERE phone_key = ? AND status = 'ativo'", [key]);
  if (cv) logHandoff(cv.id, 'manual');
  await q("UPDATE agent_conversations SET status = 'humano', human_reason = 'Respondido manualmente pelo WhatsApp', human_until = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE phone_key = ?", [Number(c.pauseHours) || 12, key]);
}

export async function resume(convId) {
  const cv = await one('SELECT phone FROM agent_conversations WHERE id = ?', [convId]);
  if (cv) CRM.onResume({ phone: cv.phone });
  await q("UPDATE agent_conversations SET status = 'ativo', human_reason = NULL, human_until = NULL WHERE id = ?", [convId]);
}
