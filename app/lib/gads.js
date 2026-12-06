// Google Ads (Etapa 1): tag de conversão nos sites e landing pages, origem do anúncio no CRM e assistente de anúncios
// que segue as normas de publicidade da psicologia (CFP) e a política de saúde do Google.
// A conta do Google Ads é da clínica: o Mentez só instala a tag, mede as conversões e mostra quem virou paciente.
import { q, one, getSetting, setSetting } from './db.js';
import * as Sites from './sites.js';
import * as D from './psydocs.js';

export const CONVS = { wa: 'Clique no WhatsApp', form: 'Formulário enviado', book: 'Agendamento on-line' };
// Sufixo do URL final (Google Ads → Configurações da conta → Opções de URL do anúncio): a campanha e a palavra-chave
// chegam ao site e, de lá, à oportunidade do CRM.
export const SUFFIX = 'utm_source=google&utm_medium=cpc&utm_campaign={campaignid}&utm_content={adgroupid}&utm_term={keyword}';
const TAG = /^AW-\d{6,12}$/;
const LABEL = /^[A-Za-z0-9_-]{4,40}$/;

export async function config() {
  let c = {}; try { c = JSON.parse((await getSetting('gads')) || '{}'); } catch { /* vazio */ }
  const conv = {}; for (const k of Object.keys(CONVS)) if (LABEL.test(c.conv?.[k] || '')) conv[k] = c.conv[k];
  const names = {}; for (const [k, v] of Object.entries(c.names || {})) if (/^\d{1,20}$/.test(k)) names[k] = String(v).slice(0, 60);
  return { tagId: TAG.test(c.tagId || '') ? c.tagId : '', conv, names, gbp: c.gbp || {} };
}
export const on = (c) => !!c?.tagId;

// Etiqueta de conversão pode vir colada inteira (“AW-123/AbC”) ou só a etiqueta
const labelOf = (v, tag) => { const s = String(v || '').trim(); const m = /^AW-\d+\/(.+)$/.exec(s); if (m && tag && !s.startsWith(`${tag}/`)) throw new Error('A etiqueta de conversão é de outra conta (o número AW- não confere).'); return m ? m[1] : s; };

export async function saveConfig(body) {
  const cur = await config();
  const tagId = String(body.tagId || '').trim().toUpperCase().replace(/^AW(\d)/, 'AW-$1');
  if (tagId && !TAG.test(tagId)) throw new Error('O ID da tag tem o formato AW- seguido de números (ex.: AW-123456789).');
  const conv = {};
  for (const k of Object.keys(CONVS)) {
    const v = labelOf(body[`conv_${k}`], tagId);
    if (v && !LABEL.test(v)) throw new Error(`Confira a etiqueta da conversão “${CONVS[k]}”.`);
    if (v) conv[k] = v;
  }
  const names = {};
  for (const line of String(body.names || '').split(/\n/)) {
    const m = /^\s*(\d{1,20})\s*[=:–-]\s*(.+?)\s*$/.exec(line);
    if (m) names[m[1]] = m[2].slice(0, 60);
  }
  await setSetting('gads', JSON.stringify({ tagId, conv, names, gbp: cur.gbp }));
  Sites.cache.clear(); // as páginas publicadas passam a ter (ou não) a tag
}
// Campanha criada pelo Mentez (Etapa 2): o número ganha nome nos relatórios de origem
export async function nameCampaign(id, name) {
  const cur = await config();
  if (!/^\d{1,20}$/.test(String(id))) return;
  await setSetting('gads', JSON.stringify({ ...cur, names: { ...cur.names, [id]: String(name).slice(0, 60) } }));
}
export async function saveChecklist(done) {
  const cur = await config();
  const gbp = {}; for (const k of GBP.map((x) => x.key)) if (done.includes(k)) gbp[k] = 1;
  await setSetting('gads', JSON.stringify({ ...cur, gbp }));
}

// Endereços do Google que a tag usa (entram na política de segurança das páginas só quando a tag está ligada)
export const CSP = {
  script: 'https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com',
  img: 'https://www.googletagmanager.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.com.br',
  connect: 'https://www.google.com https://www.google.com.br https://googleads.g.doubleclick.net https://www.googleadservices.com https://pagead2.googlesyndication.com https://www.googletagmanager.com',
  frame: 'https://td.doubleclick.net https://www.googletagmanager.com',
};

// ---------- origem do anúncio na oportunidade do CRM (só o primeiro contato conta) ----------
const clean = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n) || null;
// Veio de anúncio? gclid (ou gbraid/wbraid) ou utm_medium pago
export function adOf({ src, cmp, kw, med, gclid }) {
  const paid = /^(cpc|ppc|paid|pago|ads?|paidsearch|search_ads?)$/i.test(String(med || '').trim());
  if (!gclid && !paid) return null;
  let source = String(src || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 20);
  if (!source || source === 'direto' || /google/.test(source)) source = 'google';
  return { source, campaign: clean(cmp, 80), keyword: clean(kw, 120), gclid: clean(gclid, 200) };
}
export async function attribute(cardId, ad, via) {
  if (!cardId || !ad) return false;
  const r = await q('UPDATE crm_cards SET ad_source = ?, ad_campaign = ?, ad_keyword = ?, ad_gclid = ?, ad_via = ?, ad_at = NOW() WHERE id = ? AND ad_at IS NULL',
    [ad.source, ad.campaign, ad.keyword, ad.gclid, via, cardId]);
  return r.affectedRows > 0;
}

// Clique no WhatsApp vindo de anúncio: o site acrescenta “Código do site: XXXXX” à mensagem pronta e avisa o código aqui
const CODE = /^[A-HJ-NP-Z2-9]{5}$/;
export async function saveRef({ code, path, src, cmp, kw, med, gclid }) {
  const ad = adOf({ src, cmp, kw, med, gclid });
  if (!ad || !CODE.test(String(code || ''))) return;
  await q('INSERT IGNORE INTO ad_refs (code, source, campaign, keyword, gclid, path) VALUES (?,?,?,?,?,?)', [code, ad.source, ad.campaign, ad.keyword, ad.gclid, String(path || '').slice(0, 80)]);
  if (Math.random() < 0.02) await q('DELETE FROM ad_refs WHERE created_at < DATE_SUB(NOW(), INTERVAL 60 DAY)').catch(() => {});
}
export const REF_RE = /c[oó]digo do site:\s*([A-HJ-NP-Z2-9]{5})\b/i;
// Mensagem recebida no WhatsApp: se tiver o código, a oportunidade recebe a campanha e a palavra-chave
export async function matchWhatsApp(phoneKeyOrCard, text) {
  const m = REF_RE.exec(String(text || ''));
  if (!m) return false;
  const ref = await one('SELECT * FROM ad_refs WHERE code = ? AND created_at > DATE_SUB(NOW(), INTERVAL 60 DAY)', [m[1].toUpperCase()]);
  if (!ref) return false;
  const card = typeof phoneKeyOrCard === 'object' ? phoneKeyOrCard : await one('SELECT id FROM crm_cards WHERE phone_key = ?', [phoneKeyOrCard]);
  if (!card) return false;
  const ok = await attribute(card.id, ref, 'whatsapp');
  if (!ref.used_card_id) await q('UPDATE ad_refs SET used_card_id = ? WHERE code = ?', [card.id, ref.code]);
  return ok;
}
export const originText = (ad, names = {}) => ['Anúncio ' + (ad.source === 'google' ? 'do Google' : ad.source), ad.campaign ? `campanha ${names[ad.campaign] || ad.campaign}` : '', ad.keyword ? `palavra-chave “${ad.keyword}”` : ''].filter(Boolean).join(' · ');

// ---------- resultados: oportunidades vindas de anúncio e quantas viraram pacientes ----------
export async function report(days = 90) {
  const n = Math.max(7, Math.min(365, Number(days) || 90));
  const c = await config();
  const rows = await q(`SELECT c.id, c.name, c.ad_source, c.ad_campaign, c.ad_keyword, c.ad_via, c.ad_at, c.patient_id, s.auto_key,
      (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = c.patient_id AND a.status = 'realizada' AND c.patient_id IS NOT NULL) AS done
    FROM crm_cards c LEFT JOIN crm_stages s ON s.id = c.stage_id WHERE c.ad_at >= DATE_SUB(CURDATE(), INTERVAL ${n - 1} DAY) ORDER BY c.ad_at DESC`);
  const by = (f) => { const m = {}; for (const r of rows) { const k = f(r) || '(sem informação)'; const o = (m[k] ||= { leads: 0, patients: 0 }); o.leads++; if (Number(r.done) > 0) o.patients++; } return Object.entries(m).sort((a, b) => b[1].leads - a[1].leads); };
  return {
    days: n, total: rows.length, patients: rows.filter((r) => Number(r.done) > 0).length,
    byCampaign: by((r) => (r.ad_campaign ? c.names[r.ad_campaign] || r.ad_campaign : '')),
    byKeyword: by((r) => r.ad_keyword).slice(0, 20),
    byVia: by((r) => ({ form: 'Formulário', whatsapp: 'WhatsApp' })[r.ad_via] || r.ad_via),
    recent: rows.slice(0, 15),
  };
}

// ---------- Perfil da Empresa no Google (passo a passo marcado pela clínica) ----------
export const GBP = [
  { key: 'criar', title: 'Criar ou reivindicar o perfil', text: 'Em business.google.com, entre com a conta Google da clínica e procure o nome do consultório. Se já existir, reivindique; se não, crie com o nome real (sem palavras-chave extras no nome, o Google suspende).' },
  { key: 'categoria', title: 'Escolher a categoria', text: 'Categoria principal “Psicólogo”. Categorias adicionais só se forem verdadeiras (ex.: “Psicoterapeuta”).' },
  { key: 'endereco', title: 'Endereço ou área atendida', text: 'Com consultório físico, informe o endereço. Só on-line ou em domicílio: oculte o endereço e informe as cidades atendidas.' },
  { key: 'verificar', title: 'Verificar o perfil', text: 'O Google pede vídeo, ligação, SMS ou carta. Sem verificação o perfil não aparece no Maps.' },
  { key: 'contato', title: 'Telefone, site e agendamento', text: 'Telefone/WhatsApp da clínica, o endereço do site feito no Mentez e, em “Link de agendamento”, o endereço da agenda on-line.' },
  { key: 'horarios', title: 'Horários e serviços', text: 'Horários reais de atendimento. Em Serviços, descreva as modalidades (psicoterapia individual, on-line, casal, grupo) sem preços promocionais.' },
  { key: 'fotos', title: 'Fotos', text: 'Fachada, recepção e sala (sem pacientes) e uma foto profissional. Fotos reais aumentam a confiança.' },
  { key: 'descricao', title: 'Descrição', text: 'Quem atende, abordagem, públicos e CRP. Sem promessa de cura ou resultado (Resolução CFP nº 3/2007 e Código de Ética).' },
  { key: 'avaliacoes', title: 'Avaliações', text: 'O Código de Ética veda pedir depoimentos de pacientes. Não peça avaliações nem ofereça nada em troca; responda às que chegarem sem confirmar que a pessoa é paciente.' },
  { key: 'posts', title: 'Publicações', text: 'Use os posts do blog do site (Marketing → Site → Blog) como publicações do perfil, com o link do artigo.' },
];

// ---------- assistente de anúncios (Rede de Pesquisa) ----------
export const AD_RISKS = [
  [/\bcur(a|ar|ado|e)\b|garant|resultado(s)? (r[aá]pido|certo|garantido)|100\s?%|elimin|acab(e|ar) com|livre d/i, 'promessa de cura ou de resultado'],
  [/desconto|promo[cç]|gr[aá]tis|R\$\s?\d|pre[cç]o|barat|oferta|primeira (sess[aã]o|consulta) (gr[aá]tis|free)/i, 'preço ou promoção como chamariz'],
  [/depoimento|avalia[cç]|\d+(\.\d+)?\s?estrelas|pacientes satisfeitos/i, 'depoimento ou avaliação de pacientes'],
  [/\bmelhor(es)?\b|n[ºo°]\s?1|n[uú]mero 1|l[ií]der|o mais|\búnic[oa]\b/i, 'superlativo ou comparação'],
  [/voc[eê] (tem|sofre|est[aá]) (de |com )?(ansiedade|depress|p[aâ]nico|transtorno|tdah|toc)/i, 'afirmação sobre a condição de saúde de quem lê (política do Google)'],
];
export const adRisks = (t) => AD_RISKS.filter(([re]) => re.test(t)).map(([, l]) => l);
export const MODALITIES = { presencial: 'presencial', online: 'on-line', ambos: 'presencial e on-line' };

const AD_SYSTEM = `Você é especialista em Google Ads (Rede de Pesquisa) para consultórios de psicologia no Brasil.
Monte o material de uma campanha de pesquisa com anúncios responsivos.
Regras obrigatórias (Código de Ética do Psicólogo, Resolução CFP nº 3/2007 sobre publicidade, e política de saúde do Google Ads):
- Sem promessa de cura, de resultado ou de prazo. Sem “garantido”, “100%”, “acabe com”, “livre de”.
- Sem preços, descontos, promoções, “grátis” ou primeira sessão gratuita como chamariz.
- Sem depoimentos, avaliações, estrelas, número de pacientes atendidos.
- Sem superlativos e comparações (“melhor”, “nº 1”, “líder”, “o mais”, “único”).
- Não afirme nem insinue a condição de saúde de quem lê (nada de “Você tem ansiedade?” ou “Você sofre de…”). Fale do serviço: “Psicoterapia para ansiedade”.
- Informe que é psicólogo(a) com CRP quando couber. Tom acolhedor, claro e ético, português do Brasil.
Responda SOMENTE com JSON válido, sem comentários, neste formato:
{"keywords":["…"],"negatives":["…"],"headlines":["…"],"descriptions":["…"],"tips":["…"]}
- keywords: 12 a 20 palavras-chave de intenção de busca (ex.: "psicólogo em Campinas", "terapia online ansiedade"), sem colchetes.
- negatives: 8 a 15 palavras-chave negativas (ex.: vagas, curso, faculdade, salário, grátis, concurso, PDF, CID).
- headlines: exatamente 15 títulos com NO MÁXIMO 30 caracteres cada (contando espaços).
- descriptions: exatamente 4 descrições com NO MÁXIMO 90 caracteres cada.
- tips: 3 dicas curtas de configuração (orçamento inicial, segmentação por local, horários), lembrando que não é permitido remarketing nem público por condição de saúde.`;

// Primeiro objeto JSON válido dentro do texto (ignora cercas ```json e comentários em volta)
export function jsonOf(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  for (let a = t.indexOf('{'); a >= 0; a = t.indexOf('{', a + 1)) {
    for (let b = t.lastIndexOf('}'); b > a; b = t.lastIndexOf('}', b - 1)) {
      try { const o = JSON.parse(t.slice(a, b + 1)); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* tenta o próximo */ }
    }
    if (a > 2000) break;
  }
  return null;
}
export async function generateAds({ city, services, modality, extra, page, userId }) {
  const svc = String(services || '').trim().slice(0, 300);
  const cty = String(city || '').trim().slice(0, 80);
  const pg = String(page || '').trim().slice(0, 2000);
  if (!svc && !pg) return { ok: false, error: 'Informe os serviços ou temas que quer anunciar.' };
  const key = await D.aiKeyFor(await D.aiConfig(), userId);
  if (key.error) return { ok: false, error: key.error };
  const user = `${pg ? `Conteúdo da página de destino (anuncie o que ela oferece, com as palavras dela):\n${pg}\n\n` : ''}Serviços/temas: ${svc || 'os da página de destino'}\nCidade/região: ${cty || 'não informada (atendimento on-line)'}\nModalidade: ${MODALITIES[modality] || MODALITIES.ambos}${extra ? `\nObservações: ${String(extra).slice(0, 300)}` : ''}`;
  // a resposta às vezes vem com texto antes/depois do JSON: tenta extrair e, se não der, pede de novo (1 vez)
  let j;
  for (let i = 0; i < 2 && !j; i++) {
    const r = await D.aiWrite(key, AD_SYSTEM, user + (i ? '\n\nResponda apenas com o objeto JSON, sem nenhum texto antes ou depois.' : ''), { effort: 'low' });
    if (!r.ok) return r;
    await D.logUse(userId, key, 'mkt-gads', r.model, r.inTok, r.outTok, r.cost).catch(() => {});
    j = jsonOf(r.text);
    if (!j) console.error('Google Ads IA: resposta fora do formato:', String(r.text).slice(0, 300).replace(/\s+/g, ' '));
  }
  if (!j) return { ok: false, error: 'A IA não devolveu o formato esperado. Tente de novo.' };
  const list = (a, max, n) => (Array.isArray(a) ? a : []).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, n)
    .map((text) => ({ text, len: [...text].length, over: [...text].length > max, risks: adRisks(text) }));
  const out = {
    keywords: (Array.isArray(j.keywords) ? j.keywords : []).map((x) => String(x).replace(/[[\]"+]/g, '').trim().toLowerCase()).filter(Boolean).slice(0, 25),
    negatives: (Array.isArray(j.negatives) ? j.negatives : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 20),
    headlines: list(j.headlines, 30, 15), descriptions: list(j.descriptions, 90, 4),
    tips: (Array.isArray(j.tips) ? j.tips : []).map(String).slice(0, 4),
  };
  if (!out.headlines.length) return { ok: false, error: 'A IA não devolveu títulos. Tente de novo.' };
  return { ok: true, ...out };
}
