// Assistente de ajuda (chat) dentro do sistema: tira dúvidas e ensina a usar a Mentez, como um suporte de primeiro nível.
// A IA é da Mentez (configurada no Painel → Assistente de ajuda, com provedor principal e reserva); a clínica não paga nada.
// Não recebe nem guarda dados de pacientes: só a pergunta, a tela em que a pessoa está, o perfil e os recursos da clínica.
import Anthropic from '@anthropic-ai/sdk';
import * as T from './tenancy.js';
import * as AP from './aiproviders.js';
import * as AISlot from './aislot.js';

// ---------- configuração (banco da plataforma; chaves seladas com a chave mestra) ----------
async function getS(k) { return (await T.pone('SELECT v FROM platform_settings WHERE k = ?', [k]))?.v || null; }
async function setS(k, v) { await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]); }
const openSlot = (o) => { if (!o) return null; let key = ''; try { key = o.key_sealed ? T.unseal(o.key_sealed).key : ''; } catch { key = ''; } return { provider: o.provider, model: o.model || '', baseUrl: o.baseUrl || '', key, on: o.on !== false }; };
const sealSlot = (s) => (s?.provider ? { provider: s.provider, model: s.model, baseUrl: s.baseUrl || '', on: s.on !== false, key_sealed: s.key ? T.seal({ key: s.key }) : null } : null);
export async function config() {
  let c = {}; try { c = JSON.parse((await getS('helpbot')) || '{}'); } catch { /* padrão */ }
  return { enabled: c.enabled !== false, extra: c.extra || '', p1: openSlot(c.p1) || { provider: 'anthropic', model: 'claude-haiku-5-5', baseUrl: '', key: '', on: true }, p2: openSlot(c.p2) };
}
export async function saveConfig(b, cur) {
  const r1 = AISlot.fromBody(b, 'p1', cur.p1, [cur.p2]); const r2 = AISlot.fromBody(b, 'p2', cur.p2, [cur.p1]);
  for (const [r, nm] of [[r1, 'Principal'], [r2, 'Reserva']]) {
    if (r.error) return { error: `${nm}: ${r.error}` };
    if (r.slot.on && r.slot.key && r.slot.provider !== 'anthropic') await AISlot.fillModel(r.slot);
  }
  await setS('helpbot', JSON.stringify({ enabled: !!b.enabled, extra: String(b.extra || '').slice(0, 4000), p1: sealSlot(r1.slot), p2: r2.slot.provider ? sealSlot(r2.slot) : null }));
  return { ok: true };
}
export const ready = (c) => !!c.enabled && (AISlot.ready(c.p1) || (c.p2?.on && AISlot.ready(c.p2)));

let tbl = false;
async function ensure() {
  if (tbl) return;
  await T.pq(`CREATE TABLE IF NOT EXISTS helpbot_usage (id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant VARCHAR(40) NULL, user_id INT NULL, provider VARCHAR(60) NULL,
    in_tok INT NOT NULL DEFAULT 0, out_tok INT NOT NULL DEFAULT 0, ok TINYINT(1) NOT NULL DEFAULT 1, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  tbl = true;
}
export async function usage(days = 30) {
  await ensure();
  return T.pone('SELECT COUNT(*) n, COUNT(DISTINCT tenant) clinics, COALESCE(SUM(in_tok),0) tin, COALESCE(SUM(out_tok),0) tout, SUM(ok = 0) fails FROM helpbot_usage WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)', [days]);
}

// ---------- manual da Mentez: vem da base de conhecimento (app/manual/*.md), só os trechos ligados à pergunta ----------
import * as Manual from './manual.js';

// ---------- conversa ----------
const SYSTEM = (ctx, extra, kb) => `Você é o Zelo, o assistente de ajuda dentro do sistema Mentez (gestão para psicólogos e clínicas de psicologia no Brasil).
Seu papel: tirar dúvidas sobre o uso do sistema e ensinar o passo a passo, de forma curta, clara e simpática, em português do Brasil.
Regras:
- Baseie-se SOMENTE nos trechos do manual abaixo e no contexto. Se não souber ou o recurso não existir, diga com honestidade e sugira falar com o suporte (${ctx.contact}).
- Responda em no máximo ~8 linhas. Para tarefas, use passos numerados curtos. Use **negrito** para nomes de botões e menus.
- Sempre que citar uma tela, inclua o link no formato [Nome da tela](/caminho) — só caminhos internos começando com "/".
- Não peça nem aceite dados de pacientes (nomes, CPF, prontuário). Se a pessoa enviar, não repita e lembre que não é preciso.
- Não dê orientação clínica, jurídica ou contábil; você ensina a usar o sistema.
- Se o recurso não estiver disponível no plano da clínica (veja o contexto), explique e indique [Plano e assinatura](/configuracoes/assinatura).
Contexto da pessoa: perfil "${ctx.role}"; está na tela ${ctx.page || '/'}; clínica "${ctx.clinic}"; recursos do plano: ${ctx.features || 'base'}.
- Ao final, quando ajudar, indique o artigo completo da base de conhecimento com o link [Nome do artigo](/ajuda/...).
${extra ? `\nInformações adicionais da Mentez:\n${extra}\n` : ''}
# Módulos do manual
${Manual.outline('equipe')}

# Trechos do manual ligados à pergunta
${kb || '(nenhum trecho encontrado: diga que não encontrou e sugira a busca em /ajuda ou um chamado)'}`;

function clean(messages) {
  return [].concat(messages || []).slice(-12).map((m) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content || '').slice(0, 1500) })).filter((m) => m.content.trim());
}
async function callSlot(s, system, msgs) {
  if (s.provider === 'anthropic') {
    const client = new Anthropic({ apiKey: s.key, maxRetries: 1, timeout: 60e3 });
    const res = await client.messages.create({ model: AISlot.CLAUDE_MODELS[s.model] ? s.model : 'claude-haiku-5-5', max_tokens: 1200, system, messages: msgs });
    if (res.stop_reason === 'refusal') return { text: 'Não consigo ajudar com isso por aqui. Posso explicar como usar alguma parte do sistema?', inTok: 0, outTok: 0 };
    return { text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(), inTok: res.usage?.input_tokens || 0, outTok: res.usage?.output_tokens || 0 };
  }
  const d = await AP.chat(s.provider, s.key, s.baseUrl, { model: s.model, temperature: 0.2, max_tokens: 1200, messages: [{ role: 'system', content: system }, ...msgs] });
  return { text: String(d.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(), inTok: d.usage?.prompt_tokens || 0, outTok: d.usage?.completion_tokens || 0 };
}
// Limite simples por pessoa (40 mensagens por hora)
const hits = new Map();
function limited(id) {
  const now = Date.now(); const arr = (hits.get(id) || []).filter((t) => now - t < 3600e3);
  if (arr.length >= 40) return true; arr.push(now); hits.set(id, arr); return false;
}
export async function reply({ messages, ctx, who }) {
  const c = await config();
  if (!ready(c)) return { ok: false, error: 'O assistente ainda não está disponível. Fale com o suporte da Mentez.' };
  if (limited(who)) return { ok: false, error: 'Muitas perguntas seguidas. Tente de novo em alguns minutos.' };
  const msgs = clean(messages);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return { ok: false, error: 'Escreva sua dúvida.' };
  // busca pela última pergunta (com a anterior, para perguntas de continuação) e pela tela atual
  const users = msgs.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).join(' ');
  const kb = Manual.context(`${users} ${String(ctx.page || '').replace(/[/-]/g, ' ')}`, { audience: 'equipe', max: 3200, limit: 6 });
  const system = SYSTEM(ctx, c.extra, kb);
  await ensure();
  let lastErr = null;
  for (const s of [c.p1, c.p2?.on ? c.p2 : null].filter((x) => AISlot.ready(x))) {
    try {
      const r = await callSlot(s, system, msgs);
      await T.pq('INSERT INTO helpbot_usage (tenant, user_id, provider, in_tok, out_tok, ok) VALUES (?,?,?,?,?,1)', [ctx.slug || null, ctx.userId || null, `${s.provider}:${s.model}`.slice(0, 60), r.inTok, r.outTok]).catch(() => {});
      if (r.text) return { ok: true, reply: r.text };
    } catch (e) { lastErr = e; console.error('assistente de ajuda:', e.message); }
  }
  await T.pq('INSERT INTO helpbot_usage (tenant, user_id, provider, ok) VALUES (?,?,?,0)', [ctx.slug || null, ctx.userId || null, 'erro']).catch(() => {});
  return { ok: false, error: `O assistente não respondeu agora${lastErr ? '' : ''}. Tente de novo em instantes.` };
}
