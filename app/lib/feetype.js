// Valor do atendimento: padrão, valor social (reduzido) ou voluntário (gratuito).
// O profissional define o valor padrão, o valor social sugerido, as vagas e se o Zelo pode oferecer cada um.
import { q, one } from './db.js';
import { html, raw, money } from './html.js';

export const TYPES = { padrao: 'Valor padrão', social: 'Valor social', voluntario: 'Voluntário (gratuito)' };
export const SHORT = { padrao: 'padrão', social: 'social', voluntario: 'voluntário' };
export const isType = (t) => Object.hasOwn(TYPES, t);
export const typeOf = (t) => (isType(t) ? t : 'padrao');
export const badge = (t) => (t === 'social' ? html`<span class="badge b-agendada" title="Atendimento com valor social">social</span>`
  : t === 'voluntario' ? html`<span class="badge b-confirmada" title="Atendimento voluntário (gratuito)">voluntário</span>` : '');

const money2 = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const cap = (v) => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 999) : null; };

export async function proCfg(userId) {
  const u = userId ? await one('SELECT id, fee_default, fee_social, zelo_social, zelo_volunteer, cap_social, cap_volunteer FROM users WHERE id = ?', [userId]) : null;
  return {
    feeDefault: u?.fee_default != null ? Number(u.fee_default) : null, feeSocial: u?.fee_social != null ? Number(u.fee_social) : null,
    zeloSocial: !!u?.zelo_social, zeloVolunteer: !!u?.zelo_volunteer,
    capSocial: u?.cap_social ?? null, capVolunteer: u?.cap_volunteer ?? null,
  };
}

export async function saveCfg(userId, b) {
  const d = { fee_default: money2(b.fee_default), fee_social: money2(b.fee_social), zelo_social: b.zelo_social ? 1 : 0, zelo_volunteer: b.zelo_volunteer ? 1 : 0, cap_social: cap(b.cap_social), cap_volunteer: cap(b.cap_volunteer) };
  if (d.zelo_social && !(d.fee_social > 0)) return { ok: false, error: 'Para o Zelo oferecer valor social, informe o valor social.' };
  if (d.fee_social != null && d.fee_default != null && d.fee_social >= d.fee_default) return { ok: false, error: 'O valor social precisa ser menor que o valor padrão.' };
  await q('UPDATE users SET fee_default = ?, fee_social = ?, zelo_social = ?, zelo_volunteer = ?, cap_social = ?, cap_volunteer = ? WHERE id = ?',
    [d.fee_default, d.fee_social, d.zelo_social, d.zelo_volunteer, d.cap_social, d.cap_volunteer, userId]);
  return { ok: true };
}

// Pacientes em acompanhamento (ativos ou em pausa) de um tipo, por profissional
export async function used(ownerId, type, exceptPatientId = 0) {
  return Number((await one("SELECT COUNT(*) n FROM patients WHERE owner_id = ? AND fee_type = ? AND status IN ('ativo','pausa') AND id <> ?", [ownerId, type, exceptPatientId || 0]))?.n || 0);
}
// Vagas livres (null = sem limite)
export async function free(ownerId, type, cfg = null, exceptPatientId = 0) {
  const c = cfg || await proCfg(ownerId);
  const lim = type === 'social' ? c.capSocial : type === 'voluntario' ? c.capVolunteer : null;
  if (lim === null) return null;
  return Math.max(0, lim - await used(ownerId, type, exceptPatientId));
}
// Mensagem de erro se não houver vaga para mais um paciente deste tipo
export async function capError(ownerId, type, exceptPatientId = 0) {
  if (type === 'padrao' || !ownerId) return null;
  const c = await proCfg(ownerId);
  const f = await free(ownerId, type, c, exceptPatientId);
  if (f === null || f > 0) return null;
  const lim = type === 'social' ? c.capSocial : c.capVolunteer;
  return `Limite de vagas de ${type === 'social' ? 'valor social' : 'atendimento voluntário'} deste(a) profissional atingido (${lim}). Aumente o limite no cadastro do profissional ou mude o tipo de outro paciente.`;
}

// Valor da ficha conforme o tipo: voluntário não tem valor; social e padrão vazios usam o do profissional
export async function feeFor(ownerId, type, typed) {
  if (type === 'voluntario') return null;
  if (typed != null && typed > 0) return typed;
  const c = await proCfg(ownerId);
  return type === 'social' ? c.feeSocial : c.feeDefault;
}

// Bloco do formulário do profissional (Conta e Usuários)
export function cfgForm(u, action, self) {
  return html`<form method="post" action="${action}" class="card form-grid" id="valores">
    <h2 class="span2">Valores do atendimento</h2>
    <p class="span2 muted small">${self ? 'Seu' : 'O'} valor padrão e o valor social são sugeridos no cadastro de cada paciente (dá para mudar em cada um). Atendimento voluntário é gratuito, mas aparece no financeiro.</p>
    <label class="fld"><span>Valor padrão da sessão (R$)</span><input name="fee_default" inputmode="decimal" placeholder="0,00" value="${u.fee_default != null ? String(u.fee_default).replace('.', ',') : ''}"></label>
    <label class="fld"><span>Valor social (R$)</span><input name="fee_social" inputmode="decimal" placeholder="0,00" value="${u.fee_social != null ? String(u.fee_social).replace('.', ',') : ''}"></label>
    <label class="fld"><span>Vagas de valor social</span><input name="cap_social" type="number" min="0" max="999" placeholder="sem limite" value="${u.cap_social ?? ''}"></label>
    <label class="fld"><span>Vagas de atendimento voluntário</span><input name="cap_volunteer" type="number" min="0" max="999" placeholder="sem limite" value="${u.cap_volunteer ?? ''}"></label>
    <p class="span2 muted small">As vagas contam pacientes ativos ou em pausa. Deixe em branco para não ter limite; 0 fecha as vagas.</p>
    <fieldset class="fld span2"><legend>Zelo (atendente virtual)</legend>
      <label class="check"><input type="checkbox" name="zelo_social" value="1" ${u.zelo_social ? raw('checked') : ''}> <span><b>O Zelo pode oferecer valor social</b> <small class="muted">— agenda novos pacientes com o valor social, enquanto houver vaga.</small></span></label>
      <label class="check"><input type="checkbox" name="zelo_volunteer" value="1" ${u.zelo_volunteer ? raw('checked') : ''}> <span><b>O Zelo pode agendar atendimento voluntário</b> <small class="muted">— gratuito, enquanto houver vaga.</small></span></label>
      <small class="muted">Desmarcado (padrão): se a pessoa pedir valor social ou atendimento gratuito, o Zelo não promete nada e passa a conversa para a equipe. Pacientes agendados assim ficam marcados “para conferir”.</small>
    </fieldset>
    <div class="span2 actions"><button class="btn">Salvar valores</button></div>
  </form>`;
}

// Resumo do financeiro: sessões padrão, sociais e voluntárias do período (lançamentos de sessão)
export async function summary(ym, profId = null) {
  const rows = await q(`SELECT COALESCE(x.fee_type,'padrao') t, x.professional_id pid, u.name pro, COUNT(*) n, COALESCE(SUM(x.amount),0) v, COALESCE(SUM(GREATEST(COALESCE(x.ref_amount, x.amount) - x.amount, 0)),0) off
    FROM payments x LEFT JOIN users u ON u.id = x.professional_id
    WHERE x.origin = 'sessao' AND DATE_FORMAT(x.due_date,'%Y-%m') = ? ${profId ? 'AND x.professional_id = ?' : ''}
    GROUP BY t, x.professional_id, u.name ORDER BY u.name`, profId ? [ym, profId] : [ym]);
  return rows.map((r) => ({ ...r, n: Number(r.n), v: Number(r.v), off: Number(r.off) }));
}
export const moneyOr = (v) => (v == null ? '—' : money(v));
