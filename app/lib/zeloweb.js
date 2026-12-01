// Zelo na web: o mesmo atendente do WhatsApp num chat no site da clínica e no perfil do Bem-Estar Mental.
// Roda sempre no contexto da clínica (Tenancy). O navegador guarda só uma chave aleatória da conversa.
import * as Agent from './agent.js';
import * as Brand from './brand.js';
import * as BK from './booking.js';
import * as Lead from './sitelead.js';

const ipOf = (req) => String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();

// Configuração que o widget precisa (nome, cor, WhatsApp para continuar lá)
export async function info({ proName = '' } = {}) {
  const c = await Agent.config();
  if (!Agent.ready(c) || c.webOn === false) return { on: false };
  await Brand.load();
  const b = Brand.get();
  const bk = await BK.config().catch(() => ({}));
  const { wa } = await BK.siteWhatsApp(bk).catch(() => ({ wa: b.wa }));
  const name = c.assistantName || 'Zelo';
  return {
    on: true, name, wa: wa || b.wa || '', clinic: b.name || b.who || '',
    hello: `Oi! Eu sou ${name}, ${proName ? `o assistente virtual que cuida da agenda de ${proName}` : 'o assistente virtual de atendimento'}. 😊 Posso te mostrar horários livres, tirar dúvidas e marcar sua primeira sessão. Como posso ajudar?`,
  };
}

// POST {k, t} → resposta do Zelo
export async function message(req, res, { proId = null, source = 'site' } = {}) {
  let d = req.body;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = {}; } }
  const key = String(d?.k || ''); const text = String(d?.t || '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, 800);
  res.set('Cache-Control', 'no-store');
  if (Lead.isBot(req.get('user-agent'))) return res.status(204).end();
  if (!text) return res.status(400).json({ error: 'Mensagem vazia.' });
  if (!Lead.allow(ipOf(req), 'zw', 30, 10 * 60e3) || !Lead.allow(`k:${key}`, 'zw', 20, 10 * 60e3)) return res.status(429).json({ error: 'Muitas mensagens em pouco tempo. Aguarde um pouquinho ou fale pelo WhatsApp.' });
  const r = await Agent.webTurn({ key, text, proId, source }).catch((e) => { console.error('zelo web:', e.message); return { failed: true, reply: 'Desculpe, não consegui responder agora. Fale com a gente pelo WhatsApp, no botão abaixo. 🙏' }; });
  if (r.off) return res.status(404).json({ error: 'Chat indisponível.' });
  if (r.busy) return res.status(409).json({ error: 'Ainda estou respondendo a mensagem anterior.' });
  if (r.error) return res.status(400).json({ error: r.error });
  return res.json({ parts: r.parts || [r.reply], human: !!r.human, hasPhone: !!r.hasPhone });
}

// GET ?k= → configuração + mensagens recentes desta conversa (para reabrir o chat)
export async function boot(req, res, { proName = '' } = {}) {
  res.set('Cache-Control', 'no-store');
  const i = await info({ proName });
  if (!i.on) return res.json({ on: false });
  const msgs = req.query.k ? await Agent.webHistory(String(req.query.k)).catch(() => []) : [];
  return res.json({ ...i, msgs });
}
