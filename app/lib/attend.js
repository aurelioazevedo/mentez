// Público que cada profissional atende: faixas etárias e gênero dos pacientes (Usuários → profissional).
// Em branco = atende todas as faixas. Usado no cadastro, no atendente virtual (Zelo), no agendamento online e na agenda.
export const AGES = {
  criancas: { label: 'Crianças', hint: 'até 11 anos', min: 0, max: 11 },
  adolescentes: { label: 'Adolescentes', hint: '12 a 17 anos', min: 12, max: 17 },
  adultos: { label: 'Adultos', hint: '18 a 59 anos', min: 18, max: 59 },
  idosos: { label: 'Pessoas idosas', hint: '60 anos ou mais', min: 60, max: 200 },
};
export const GENDERS = { todos: 'Homens e mulheres', mulheres: 'Somente mulheres', homens: 'Somente homens' };

const KEYS = Object.keys(AGES);
export const agesOf = (u) => { const a = String(u?.ages || '').split(',').filter((k) => AGES[k]); return a.length ? a : KEYS; };
export const genderOf = (u) => (GENDERS[u?.genders] ? u.genders : 'todos');
export const allAges = (u) => agesOf(u).length === KEYS.length;
// Do formulário: guarda só quando restringe (todas marcadas = em branco)
export function read(b) {
  const a = KEYS.filter((k) => [].concat(b.ages || []).includes(k));
  return { ages: a.length && a.length < KEYS.length ? a.join(',') : null, genders: GENDERS[b.genders] ? b.genders : 'todos' };
}
const joinE = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] || '');
export const agesText = (u) => joinE(agesOf(u).map((k) => AGES[k].label.toLowerCase()));
// “crianças e adolescentes; somente mulheres” (vazio quando atende todo mundo)
export function restrictText(u) {
  const parts = [];
  if (!allAges(u)) parts.push(`só ${agesText(u)}`);
  if (genderOf(u) !== 'todos') parts.push(GENDERS[genderOf(u)].toLowerCase());
  return parts.join('; ');
}
// Texto curto para o público (agendamento online, site)
export function publicText(u) {
  const parts = [];
  if (!allAges(u)) parts.push(agesText(u).replace(/^./, (c) => c.toUpperCase()));
  if (genderOf(u) === 'mulheres') parts.push('atende mulheres'); else if (genderOf(u) === 'homens') parts.push('atende homens');
  return parts.join(' · ');
}
export const ageYears = (birth, ref = new Date()) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birth instanceof Date ? birth.toISOString() : birth || '')); if (!m) return null;
  const d = new Date(ref.getTime() - 3 * 3600e3); let y = d.getUTCFullYear() - Number(m[1]);
  if (d.getUTCMonth() + 1 < Number(m[2]) || (d.getUTCMonth() + 1 === Number(m[2]) && d.getUTCDate() < Number(m[3]))) y--;
  return y >= 0 && y < 130 ? y : null;
};
// A idade está numa faixa que o profissional atende? (null = sem idade para conferir)
export function agesFit(u, years) {
  if (years == null || allAges(u)) return null;
  return agesOf(u).some((k) => years >= AGES[k].min && years <= AGES[k].max);
}
