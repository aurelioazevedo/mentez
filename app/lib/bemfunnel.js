// Bem-Estar Mental → Mentez: o portal como porta de entrada da Mentez.
// 1) Link assinado do perfil grátis para criar a conta Mentez já preenchida (nome, CRP, e-mail, WhatsApp, cidade).
// 2) Ao criar a conta, o perfil do portal passa a ser da Mentez (mesmo endereço e histórico) com o destaque do plano.
// 3) Relatório mensal por e-mail para os perfis grátis (visitas, contatos e o que a Mentez faria por eles).
// 4) Números do funil para o Painel.
import crypto from 'node:crypto';
import * as T from './tenancy.js';
import * as Dir from './directory.js';

const key = () => crypto.createHash('sha256').update(`bem-funil|${process.env.MENTEZ_MASTER_KEY || ''}`).digest();
const mac = (b) => crypto.createHmac('sha256', key()).update(b).digest('base64url').slice(0, 32);
export function linkToken(profileId, days = 30) {
  const b = Buffer.from(JSON.stringify({ p: Number(profileId), e: Date.now() + days * 86400e3 })).toString('base64url');
  return `${b}.${mac(b)}`;
}
export function readToken(tok) {
  const [b, m] = String(tok || '').split('.');
  if (!b || !m || m.length !== 32) return null;
  if (!crypto.timingSafeEqual(Buffer.from(m), Buffer.from(mac(b)))) return null;
  try { const o = JSON.parse(Buffer.from(b, 'base64url').toString()); return o.e > Date.now() && Number(o.p) > 0 ? Number(o.p) : null; } catch { return null; }
}
export const signupUrl = (profileId) => `https://app.${T.baseDomain()}/criar-conta?bem=${encodeURIComponent(linkToken(profileId))}&origem=bem`;

// Região do CRP pela UF (para montar 00/00000 quando o perfil só tem o número)
const CRP_UF = { DF: '01', PE: '02', BA: '03', MG: '04', RJ: '05', SP: '06', RS: '07', PR: '08', GO: '09', PA: '10', CE: '11', SC: '12', PB: '13', MS: '14', AL: '15', ES: '16', RN: '17', MT: '18', SE: '19', AM: '20', PI: '21', MA: '22', TO: '23', RO: '24', AC: '24', AP: '10', RR: '20' };
// Dados para preencher o cadastro da Mentez a partir do perfil grátis
export async function prefill(tok) {
  const id = readToken(tok); if (!id) return null;
  const p = await Dir.byId(id); if (!p || p.kind !== 'gratis') return null;
  let crp = String(p.crp || '').trim();
  if (crp && !crp.includes('/')) { const reg = CRP_UF[String(p.crp_uf || p.uf || '').toUpperCase()]; crp = reg ? `${reg}/${crp.replace(/\D/g, '')}` : crp.replace(/\D/g, ''); }
  const nm = String(p.name || '').trim().replace(/^(dra?|dr)\.?\s+/i, '');
  const first = nm.split(/\s+/)[0] || '';
  return { id: p.id, name: nm, title: /psicólogo\b/i.test(p.title || '') ? 'Dr.' : 'Dra.', crp, email: p.email || '', phone: p.whatsapp || p.phone || '', city: p.city || '', uf: p.uf || '',
    clinic: `Consultório ${nm || first}`.trim() };
}
// Conta Mentez criada: o perfil do portal passa a ser da clínica nova (mantém endereço, foto, textos e estatísticas)
export async function convert(tok, tenantId, userId) {
  const id = readToken(tok); if (!id) return false;
  const r = await T.pq("UPDATE dir_profiles SET kind = 'mentez', tenant_id = ?, user_id = ?, wa_mode = 'proprio' WHERE id = ? AND kind = 'gratis'", [tenantId, userId, id]);
  return r.affectedRows > 0;
}

// Tentativas de contato no perfil (WhatsApp + agendar) nos últimos 30 dias: o que o profissional grátis está perdendo
export async function lostLeads(profileId, days = 30) {
  const r = await T.pone("SELECT COALESCE(SUM(CASE WHEN kind IN ('wa','book') THEN n END),0) contacts, COALESCE(SUM(CASE WHEN kind = 'view' THEN n END),0) views FROM dir_stats WHERE profile_id = ? AND day >= DATE_SUB(CURDATE(), INTERVAL ? DAY)", [profileId, days]).catch(() => null);
  return { contacts: Number(r?.contacts || 0), views: Number(r?.views || 0) };
}

// ---------- relatório mensal (perfis grátis ativos) ----------
async function getS(k) { return (await T.pone('SELECT v FROM platform_settings WHERE k = ?', [k]).catch(() => null))?.v || null; }
async function setS(k, v) { await T.pq('INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]); }
let running = false;
export async function monthlyTick() {
  const now = new Date(Date.now() - 3 * 3600e3); const ym = now.toISOString().slice(0, 7);
  if (now.getUTCDate() !== 1 || now.getUTCHours() < 9 || running) return; // dia 1, a partir das 9h (Brasília)
  if ((await getS('bem_report_month')) === ym) return;
  running = true;
  try {
    await setS('bem_report_month', ym); // marca antes: nunca manda duas vezes no mesmo mês
    const PlatComm = await import('./platcomm.js');
    const rows = await T.pq("SELECT id, name, email, slug FROM dir_profiles WHERE kind = 'gratis' AND status = 'ativo' AND email IS NOT NULL AND email <> '' LIMIT 2000");
    let sent = 0;
    for (const p of rows) {
      const s = await lostLeads(p.id, 30);
      if (!s.views) continue;
      const first = String(p.name).split(' ')[0];
      const text = `Olá, ${first}! Seu perfil no Bem-Estar Mental no último mês:\n\n• ${s.views} visita${s.views === 1 ? '' : 's'}\n• ${s.contacts} pessoa${s.contacts === 1 ? '' : 's'} tentaram falar ou agendar com você\n\nCom a Mentez, quem visita o seu perfil vê seus horários livres e agenda sozinho, o Zelo responde no WhatsApp 24 horas e você ganha destaque Bronze no portal. Teste grátis por 14 dias, com a sua conta já preenchida a partir do perfil.`;
      try { await PlatComm.mailSend(p.email, `Seu perfil teve ${s.views} visitas no último mês`, text, { label: 'Ativar a Mentez grátis', url: signupUrl(p.id) }, { kind: 'campanhas' }); sent++; } catch (e) { console.error('bem: relatório', e.message); }
      await new Promise((ok) => setTimeout(ok, 400));
    }
    console.log(`bem: relatório mensal enviado para ${sent} perfis`);
  } finally { running = false; }
}

// ---------- funil para o Painel ----------
export async function funnel(days = 90) {
  const [free, mentez, conv, trials, paying, attempts] = await Promise.all([
    T.pone("SELECT COUNT(*) n FROM dir_profiles WHERE kind = 'gratis' AND status = 'ativo'"),
    T.pone("SELECT COUNT(*) n FROM dir_profiles WHERE kind = 'mentez' AND status = 'ativo'"),
    T.pone("SELECT COUNT(*) n FROM platform_audit WHERE action = 'bem-virou-mentez' AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)", [days]).catch(() => ({ n: 0 })),
    T.pq("SELECT COALESCE(signup_source, 'direto') src, COUNT(*) n FROM tenants WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) GROUP BY src", [days]).catch(() => []),
    T.pq("SELECT COALESCE(signup_source, 'direto') src, COUNT(*) n FROM tenants WHERE billing_status = 'ativa' GROUP BY src").catch(() => []),
    T.pone("SELECT COALESCE(SUM(s.n),0) n FROM dir_stats s JOIN dir_profiles p ON p.id = s.profile_id WHERE p.kind = 'gratis' AND s.kind IN ('wa','book') AND s.day >= DATE_SUB(CURDATE(), INTERVAL ? DAY)", [days]).catch(() => ({ n: 0 })),
  ]);
  const m = (rows) => Object.fromEntries(rows.map((r) => [r.src, Number(r.n)]));
  return { free: Number(free?.n || 0), mentez: Number(mentez?.n || 0), converted: Number(conv?.n || 0), trials: m(trials), paying: m(paying), attempts: Number(attempts?.n || 0), days };
}
export const SOURCES = { bem: 'Portal Bem-Estar Mental', blog: 'Blog para profissionais', indicacao: 'Indicação', site: 'Site da Mentez', direto: 'Direto / sem origem', convite: 'Convite' };
