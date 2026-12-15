// Perfil da Empresa no Google (antigo Google Meu Negócio): dados prontos para copiar e textos gerados com IA
// (descrição, categorias, serviços, publicações e perguntas frequentes), dentro das regras do Google e do CFP.
// A Mentez não publica no Google: a clínica copia e cola no perfil (business.google.com).
import * as Brand from './brand.js';
import * as BK from './booking.js';
import * as Sites from './sites.js';
import * as Blog from './siteblog.js';
import * as D from './psydocs.js';
import * as Gads from './gads.js';
import * as Tenancy from './tenancy.js';
import { getSetting, setSetting } from './db.js';
import * as GBA from './gbpapi.js';

// Categorias do Google ligadas à psicologia (o nome exato aparece ao digitar no perfil)
export const CATEGORIES = ['Psicólogo', 'Psicoterapeuta', 'Psicanalista', 'Psicólogo infantil', 'Neuropsicólogo', 'Clínica de saúde mental', 'Serviço de saúde mental', 'Conselheiro matrimonial', 'Terapeuta familiar', 'Serviço de aconselhamento'];
export const LIMITS = { description: 750, service: 300, post: 1500 };
export const MODALITIES = Gads.MODALITIES;
export const PUBLICS = { adultos: 'Adultos', adolescentes: 'Adolescentes', criancas: 'Crianças', casais: 'Casais', familias: 'Famílias', idosos: 'Idosos' };

const clinicBase = () => String(Tenancy.env('PUBLIC_URL') || `https://${Tenancy.current()?.slug}.${Tenancy.baseDomain()}`).replace(/\/+$/, '');
const fmtPhone = (p) => { const d = String(p || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(p || ''); };

// Dados que a clínica já tem no Mentez, no formato dos campos do perfil
export async function facts() {
  await Brand.load();
  const b = Brand.get();
  const bk = await BK.config().catch(() => ({ enabled: false }));
  const { wa } = await BK.siteWhatsApp(bk).catch(() => ({ wa: b.wa }));
  const site = await Sites.siteUrl().catch(() => '');
  const rows = [
    ['Nome da empresa', b.name || b.proName || '', 'Use o nome real do consultório ou do(a) profissional, sem palavras-chave nem cidade no nome: o Google suspende perfis assim.'],
    ['Categoria principal', 'Psicólogo', 'Digite “Psicólogo” e escolha na lista do Google.'],
    ['Telefone', fmtPhone(b.phone || b.whatsapp || ''), ''],
    ['Site', site, site ? 'O site feito em Marketing → Site.' : 'Publique o site em Marketing → Site para ter este endereço.'],
    ['Link de agendamento', bk.enabled ? `${clinicBase()}/agendar` : '', bk.enabled ? 'Em “Links de agendamento”, no perfil.' : 'Ligue a agenda on-line em Agenda → Agendamento on-line para ter este link.'],
    ['WhatsApp', wa ? `https://wa.me/${wa}` : '', 'Em “Chat” ou como botão nas publicações.'],
    ['Endereço', [...new Set([b.address, b.place, [b.city, b.uf].filter(Boolean).join(' - ')].map((x) => String(x || '').trim()).filter(Boolean))].join(', '), 'Atende só on-line? Oculte o endereço e informe as cidades atendidas.'],
    ['E-mail', b.email || '', ''],
    ['Instagram', b.instagram ? `https://instagram.com/${String(b.instagram).replace(/^@/, '')}` : '', 'Em “Perfis sociais”.'],
    ['CRP', b.crp ? `CRP ${b.crp}` : '', 'Coloque o CRP na descrição: dá confiança e é exigido na publicidade.'],
  ];
  return { rows: rows.map(([label, value, hint]) => ({ label, value, hint })), city: b.city || '', crp: b.crp || '', name: b.name || b.proName || '', pro: b.proName || '', role: b.proRole || 'Psicologia' };
}

// Publicações prontas a partir dos artigos do blog do site
export async function blogPosts(limit = 6) {
  const site = await Sites.siteUrl().catch(() => '');
  const list = await Blog.published(limit).catch(() => []);
  return list.map((p) => {
    const url = site ? `${site}/blog/${p.slug}` : '';
    const text = `${p.title}\n\n${String(p.excerpt || '').trim()}`.slice(0, LIMITS.post - 40).trim();
    return { title: p.title, url, text, len: [...text].length };
  });
}

const SYSTEM = `Você escreve o conteúdo do Perfil da Empresa no Google (Google Meu Negócio) de consultórios de psicologia no Brasil.
Regras obrigatórias (Código de Ética do Psicólogo, Resolução CFP nº 3/2007 sobre publicidade, e diretrizes do Perfil da Empresa no Google):
- Sem promessa de cura, de resultado ou de prazo. Sem “garantido”, “100%”, “acabe com”, “livre de”.
- Sem preços, descontos, promoções, “grátis” ou primeira sessão gratuita.
- Sem depoimentos, avaliações, estrelas ou número de pacientes atendidos. Não peça avaliações.
- Sem superlativos e comparações (“melhor”, “nº 1”, “líder”, “o mais”, “único”).
- Não afirme a condição de saúde de quem lê. Fale do serviço (“Psicoterapia para ansiedade”).
- A descrição do perfil não pode ter links, telefone nem e-mail (o Google recusa). Cite o CRP quando informado.
- Tom acolhedor, claro, ético, em português do Brasil. Inclua a cidade/região de forma natural (ajuda a aparecer no Maps), sem repetir à exaustão.
Responda SOMENTE com JSON válido, sem comentários, neste formato:
{"description":"…","categories":["…"],"services":[{"name":"…","desc":"…"}],"posts":[{"text":"…","button":"…"}],"faq":[{"q":"…","a":"…"}],"tips":["…"]}
- description: de 600 a 750 caracteres: quem atende, abordagem, públicos, modalidades, região, CRP.
- categories: de 1 a 4 categorias ADICIONAIS escolhidas SÓ desta lista e só se forem verdadeiras: ${CATEGORIES.slice(1).join(', ')}.
- services: de 5 a 8 serviços (name até 60 caracteres; desc de 120 a 300 caracteres).
- posts: 3 publicações de 400 a 900 caracteres cada, com temas educativos de saúde mental ligados aos serviços, terminando com convite gentil para agendar; button é um destes: "Agendar", "Saiba mais", "Ligar".
- faq: 5 perguntas frequentes reais de quem procura psicólogo (como funciona a primeira sessão, duração, on-line, sigilo, convênio/recibo), com respostas de até 300 caracteres, sem preços.
- tips: 3 dicas curtas para o perfil aparecer mais no Google Maps.`;

const clean = (s) => String(s || '').replace(/\s+\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
const item = (text, max) => { const t = clean(text); const len = [...t].length; return { text: t, len, over: len > max, risks: risks(t) }; };
export function risks(t) {
  const out = Gads.adRisks(t);
  return out;
}

// Textos gerados (e editados) ficam salvos na clínica: o último resultado e o que foi informado no formulário
export async function saved() {
  try { const o = JSON.parse((await getSetting('gbp_ai')) || 'null'); return o && o.result ? o : null; } catch { return null; }
}
const INPUT_KEYS = ['services', 'approach', 'modality', 'city', 'extra'];
function cleanInputs(b) {
  const o = {}; for (const k of INPUT_KEYS) o[k] = String(b?.[k] || '').slice(0, k === 'services' ? 400 : 300);
  o.publics = (Array.isArray(b?.publics) ? b.publics : []).filter((p) => PUBLICS[p]);
  return o;
}
// Monta (ou revalida) o resultado: limites, avisos do CFP e categorias só da lista
export function shape(j) {
  const arr = (a) => (Array.isArray(a) ? a : []);
  const description = item(j?.description?.text ?? j?.description, LIMITS.description);
  if (/https?:\/\/|www\.|\.com\b|@\w|\(\d{2}\)\s?\d/i.test(description.text)) description.risks.push('link, telefone ou e-mail na descrição (o Google recusa)');
  return {
    description,
    categories: ['Psicólogo', ...arr(j?.categories).map(String).filter((c) => CATEGORIES.includes(c) && c !== 'Psicólogo')].slice(0, 5),
    services: arr(j?.services).slice(0, 10).map((x) => ({ name: clean(x?.name).slice(0, 80), ...item(x?.text ?? x?.desc, LIMITS.service) })).filter((x) => x.name || x.text),
    posts: arr(j?.posts).slice(0, 6).map((x) => ({ ...item(x?.text, LIMITS.post), button: ['Agendar', 'Saiba mais', 'Ligar'].includes(x?.button) ? x.button : 'Saiba mais' })).filter((x) => x.text),
    faq: arr(j?.faq).slice(0, 8).map((x) => ({ q: clean(x?.q).slice(0, 160), ...item(x?.text ?? x?.a, 300) })).filter((x) => x.q || x.text),
    tips: arr(j?.tips).map((x) => String(x).slice(0, 300)).slice(0, 4),
  };
}
export async function saveResult(result, inputs, userId, { edited = false } = {}) {
  const cur = await saved();
  const out = { inputs: inputs ? cleanInputs(inputs) : cur?.inputs || {}, result: shape(result), at: new Date().toISOString(), by: userId || null, edited };
  await setSetting('gbp_ai', JSON.stringify(out));
  return out;
}

export async function generate({ services, publics, approach, modality, city, extra, userId }) {
  const svc = String(services || '').trim().slice(0, 400);
  if (!svc) return { ok: false, error: 'Informe os serviços ou temas que você atende.' };
  const f = await facts();
  const key = await D.aiKeyFor(await D.aiConfig(), userId);
  if (key.error) return { ok: false, error: key.error };
  const pub = (Array.isArray(publics) ? publics : [publics]).filter((p) => PUBLICS[p]).map((p) => PUBLICS[p]).join(', ');
  const user = [`Nome: ${f.name || 'não informado'}${f.pro && f.pro !== f.name ? ` (profissional: ${f.pro})` : ''}`, `Profissão: ${f.role}`, f.crp ? `CRP: ${f.crp}` : '',
    `Serviços/temas: ${svc}`, pub ? `Públicos: ${pub}` : '', approach ? `Abordagem: ${String(approach).slice(0, 120)}` : '',
    `Modalidade: ${MODALITIES[modality] || MODALITIES.ambos}`, `Cidade/região: ${String(city || f.city || '').slice(0, 120) || 'não informada (atendimento on-line)'}`,
    extra ? `Observações: ${String(extra).slice(0, 300)}` : ''].filter(Boolean).join('\n');
  const r = await D.aiWrite(key, SYSTEM, user, { effort: 'low' });
  if (!r.ok) return r;
  await D.logUse(userId, key, 'mkt-gbp', r.model, r.inTok, r.outTok, r.cost).catch(() => {});
  let j; try { j = JSON.parse(String(r.text).replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch { return { ok: false, error: 'A IA não devolveu o formato esperado. Tente de novo.' }; }
  const out = shape(j);
  if (!out.description.text) return { ok: false, error: 'A IA não devolveu a descrição. Tente de novo.' };
  const sv = await saveResult(out, { services, publics, approach, modality, city, extra }, userId);
  return { ok: true, ...sv.result, at: sv.at };
}

// ---------- resposta a avaliações (IA), dentro do sigilo e das normas do CFP ----------
const REPLY_SYSTEM = `Você escreve respostas a avaliações do Perfil da Empresa no Google de um consultório de psicologia no Brasil.
Regras obrigatórias (sigilo profissional e Código de Ética do Psicólogo):
- NUNCA confirme nem insinue que quem escreveu é ou foi paciente, nem cite atendimento, sessão, tratamento, diagnóstico ou qualquer detalhe pessoal.
- Agradeça de forma geral, cordial e breve (até 350 caracteres), em português do Brasil.
- Avaliação negativa: sem discutir, sem se defender com detalhes; convide a conversar pelos canais da clínica.
- Sem promessas de resultado, sem pedir novas avaliações, sem preços.
Responda só com o texto da resposta, sem aspas.`;
export async function suggestReply({ stars, text }, userId) {
  const key = await D.aiKeyFor(await D.aiConfig(), userId);
  if (key.error) return { ok: false, error: key.error };
  const f = await facts();
  const r = await D.aiWrite(key, REPLY_SYSTEM, `Consultório: ${f.name || 'consultório de psicologia'}\nNota: ${Number(stars) || 0} de 5\nTexto da avaliação: ${String(text || '(sem texto)').slice(0, 1500)}`, { effort: 'low' });
  if (!r.ok) return r;
  await D.logUse(userId, key, 'mkt-gbp-resposta', r.model, r.inTok, r.outTok, r.cost).catch(() => {});
  const t = clean(String(r.text).replace(/^["“]|["”]$/g, '')).slice(0, 600);
  return { ok: true, text: t, risks: risks(t) };
}

// ---------- publicação automática dos artigos do blog (só os publicados depois de ligar) ----------
export async function setAutoBlog(on) {
  const c = await GBA.config();
  if (on && !c.autoBlog) {
    // o que já estava publicado não é enviado de uma vez: marca como visto
    for (const p of await Blog.published(100).catch(() => [])) await GBA.markPosted(p.slug);
  }
  await GBA.setAutoBlog(on);
}
export async function postBlog(slug) {
  const p = (await blogPosts(100)).find((x) => x.url.endsWith(`/blog/${slug}`));
  if (!p) throw new Error('Artigo não encontrado ou site não publicado.');
  const r = await GBA.publishPost({ text: p.text, button: 'Saiba mais', link: p.url });
  await GBA.markPosted(slug);
  return r;
}
export async function autoTick() {
  if (!GBA.enabled()) return;
  const c = await GBA.config();
  if (!GBA.connected(c) || !c.location || !c.autoBlog) return;
  // módulo fora do plano da clínica (Painel → Planos): não publica
  const t = Tenancy.current(); if (t && Tenancy.multi()) { const B = await import('./billing.js'); if (!B.has(await B.featuresOf(t), 'perfil_google')) return; }
  const seen = new Set(c.posted || []);
  const fresh = (await Blog.published(10).catch(() => [])).filter((p) => !seen.has(p.slug)).reverse();
  for (const p of fresh.slice(0, 2)) {
    // em erro (ex.: cota do Google ainda não liberada) não marca: tenta de novo na próxima rodada
    try { await postBlog(p.slug); await GBA.note({ autoError: null }); } catch (e) { console.error('Perfil no Google, publicação automática:', e.message); await GBA.note({ autoError: e.message.slice(0, 200) }); break; }
  }
}
