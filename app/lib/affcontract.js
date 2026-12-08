// Contrato do programa de afiliados: gerado no Painel com as regras que valem para o afiliado (gerais ou a condição
// especial combinada), guardado como cópia fiel (texto + regras + hash) e aceito eletronicamente na área do afiliado.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as T from './tenancy.js';
import * as A from './affiliates.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.join(DIR, '..', 'public', 'img', 'mentez', 'logo.png');
export const CSTATUS = { rascunho: ['agendada', 'Rascunho'], enviado: ['confirmada', 'Aguardando aceite'], aceito: ['realizada', 'Aceito'], substituido: ['cancelada', 'Substituído'] };

// ---------- dados da Mentez no contrato (Painel → Afiliados → Contrato) ----------
const DEF = { company: '', cnpj: '', address: '', city: '', uf: '', notice: 30, extra: '' };
export async function config() {
  let c = {}; try { c = JSON.parse((await T.pone("SELECT v FROM platform_settings WHERE k = 'affiliates_contract'"))?.v || '{}'); } catch { /* padrão */ }
  return { ...DEF, ...c };
}
export async function saveConfig(b) {
  const s = (v, n) => String(v || '').trim().slice(0, n);
  const c = { company: s(b.company, 160), cnpj: s(b.cnpj, 20).replace(/[^\d./-]/g, ''), address: s(b.address, 240), city: s(b.city, 80), uf: s(b.uf, 2).toUpperCase(),
    notice: Math.max(0, Math.min(180, Math.round(Number(b.notice)) || 30)), extra: s(b.extra, 6000) };
  await T.pq("INSERT INTO platform_settings (k, v) VALUES ('affiliates_contract', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [JSON.stringify(c)]);
  return c;
}
export const missing = (k) => [['company', 'razão social'], ['cnpj', 'CNPJ'], ['address', 'endereço'], ['city', 'cidade do foro'], ['uf', 'UF']].filter(([f]) => !k[f]).map(([, l]) => l);

// ---------- texto ----------
const brDate = (d) => { const s = String(d instanceof Date ? d.toISOString() : d || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('/') : ''; };
const fmtDoc = (d) => { const x = String(d || '').replace(/\D/g, ''); return x.length === 11 ? x.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : x.length === 14 ? x.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : x || 'não informado'; };
// Corpo do contrato em texto: “# ” título, “## ” cláusula, linhas comuns são parágrafos.
export function compose(a, R, c, k, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const D = A.describe(R);
  const split = !!(a.split_on && a.asaas_wallet && c.split);
  const L = [];
  L.push('# Contrato de parceria · Programa de afiliados da Mentez');
  L.push('## 1. Partes');
  L.push(`MENTEZ: ${k.company}, inscrita no CNPJ ${k.cnpj}, com endereço em ${k.address}, ${k.city}/${k.uf}, responsável pela plataforma Mentez (software de gestão para psicólogos e clínicas de psicologia).`);
  L.push(`AFILIADO(A): ${a.name}, ${String(a.doc || '').replace(/\D/g, '').length === 14 ? 'CNPJ' : 'CPF'} ${fmtDoc(a.doc)}, e-mail ${a.email}${a.phone ? `, WhatsApp ${a.phone}` : ''}.`);
  L.push('## 2. Objeto');
  L.push(`O(A) AFILIADO(A) divulga a Mentez por meio do seu link exclusivo (${A.shortUrl(a.code)}, código ${a.code}) e recebe comissão em dinheiro pelas clínicas que se cadastram por esse link e pagam a assinatura, nas condições deste contrato.`);
  L.push('A parceria não cria vínculo de emprego, sociedade, mandato ou representação comercial, nem exclusividade para nenhuma das partes. O(A) AFILIADO(A) não pode assumir obrigações nem negociar preços em nome da Mentez.');
  L.push('## 3. Comissão');
  L.push(`Venda: ${D.first}. Residual: ${D.rec}.`);
  L.push('A comissão é calculada sobre o valor efetivamente pago pela clínica, já com descontos e sem as taxas do meio de pagamento. Comissão em valor fixo nunca passa do valor pago pela clínica naquela mensalidade.');
  if (R.special) L.push(`Estas condições são especiais, combinadas com o(a) AFILIADO(A)${R.until ? `, e valem para mensalidades pagas até ${brDate(R.until)}. Depois dessa data passam a valer as regras gerais do programa em vigor` : ', e valem enquanto este contrato estiver em vigor'}.`);
  if (R.terms) L.push(`Condições combinadas: ${R.terms}`);
  L.push('## 4. Carência, estornos e pagamento');
  L.push(`Cada comissão fica ${R.holdDays} dias em carência, prazo para estornos e contestações. Estorno, contestação ou cancelamento do pagamento cancela a comissão correspondente; se ela já tiver sido paga, o valor é descontado dos pagamentos seguintes.`);
  L.push(`Comissões liberadas são pagas por Pix na chave cadastrada pelo(a) AFILIADO(A) quando o saldo chega a ${D.min}; saldo menor passa para o fechamento seguinte.${split ? ' Enquanto o split do Asaas estiver ligado, a comissão percentual das clínicas que pagam pelo Asaas é repassada automaticamente na conta Asaas do(a) AFILIADO(A), a cada mensalidade paga.' : ''}`);
  L.push('O(A) AFILIADO(A) acompanha cliques, clínicas, comissões e pagamentos na área do afiliado (app.mentez.com.br/afiliado) e mantém seus dados de pagamento atualizados.');
  L.push('## 5. Quando a clínica conta para o(a) AFILIADO(A)');
  L.push(`Vale para clínicas novas que se cadastram pelo link. O link fica guardado ${c.cookieDays} dias no navegador de quem clicou. Vale o primeiro link usado: clínica que chegou pela indicação de outra clínica (Indique e ganhe) não conta para o(a) AFILIADO(A). Não vale indicar a própria clínica ou a de sócios e familiares para receber comissão.`);
  L.push('## 6. Regras de divulgação');
  L.push('É proibido: anunciar usando a marca “Mentez” ou variações (Google, Meta e outras plataformas de anúncios), inclusive como palavra-chave; criar perfis, páginas ou domínios que se passem pela Mentez; enviar mensagens em massa sem consentimento (spam); prometer funcionalidades, preços ou resultados que a Mentez não oferece; e oferecer descontos ou vantagens não autorizados.');
  L.push('Na publicidade, o(a) AFILIADO(A) deixa claro que se trata de parceria remunerada (por exemplo, “publi” ou “parceria”), seguindo o Código de Defesa do Consumidor e as normas do CONAR, e respeita o Código de Ética Profissional do Psicólogo quando for psicólogo(a). Nunca usa dados ou imagens de pacientes.');
  L.push('A Mentez autoriza o uso do nome e dos materiais de divulgação que fornecer, apenas para os fins deste contrato e enquanto ele durar.');
  L.push('## 7. Tributos');
  L.push('Cada parte responde pelos tributos das próprias atividades. Quando o(a) AFILIADO(A) for pessoa jurídica, emite nota fiscal dos valores recebidos quando a lei exigir.');
  L.push('## 8. Dados pessoais (LGPD)');
  L.push('As partes tratam dados pessoais conforme a Lei 13.709/2018 (LGPD). A Mentez usa os dados do(a) AFILIADO(A) para executar este contrato, fazer os pagamentos e cumprir obrigações legais. O(A) AFILIADO(A) vê apenas o nome e a situação das clínicas que vieram pelo seu link e não pode usar essas informações para outros fins.');
  L.push('## 9. Vigência, alterações e encerramento');
  L.push(`Este contrato vale por prazo indeterminado a partir do aceite. Qualquer parte pode encerrá-lo a qualquer momento, com aviso de ${k.notice} dias por e-mail.`);
  L.push(`A Mentez pode mudar as regras gerais do programa com aviso de ${k.notice} dias; as condições especiais deste contrato, se houver, valem até a data combinada. Mudança de condição especial é feita por um novo contrato, que substitui este.`);
  L.push('Descumprimento das regras de divulgação ou fraude permite à Mentez suspender o link na hora, encerrar o contrato e cancelar as comissões ligadas à irregularidade. Encerrado o contrato sem irregularidade, as comissões geradas até a data do encerramento são pagas normalmente, e não são geradas comissões novas.');
  if (k.extra) { L.push('## 10. Disposições adicionais'); for (const p of k.extra.split(/\n+/)) if (p.trim()) L.push(p.trim()); }
  const n = k.extra ? 11 : 10;
  L.push(`## ${n}. Aceite eletrônico e foro`);
  L.push('O(A) AFILIADO(A) aceita este contrato eletronicamente na área do afiliado, depois de entrar com o código de acesso enviado ao seu e-mail. O aceite registra data, hora, endereço IP e o código de verificação deste texto, e tem validade de assinatura eletrônica (Lei 14.063/2020 e MP 2.200-2/2001, art. 10, § 2º).');
  L.push(`Fica eleito o foro da comarca de ${k.city}/${k.uf} para resolver questões deste contrato.`);
  L.push(`${k.city}/${k.uf}, ${brDate(today)}.`);
  return L.join('\n');
}
export const hashOf = (body) => crypto.createHash('sha256').update(body).digest('hex');
export const codeOf = (hash) => String(hash).slice(0, 12).toUpperCase();

// ---------- versões ----------
export const list = (affId) => T.pq('SELECT * FROM affiliate_contracts WHERE affiliate_id = ? ORDER BY version DESC', [affId]);
export const get = (id, affId) => T.pone('SELECT * FROM affiliate_contracts WHERE id = ? AND affiliate_id = ?', [id, affId]);
export const pendingOf = (affId) => T.pone("SELECT * FROM affiliate_contracts WHERE affiliate_id = ? AND status = 'enviado' ORDER BY version DESC LIMIT 1", [affId]);
export const acceptedOf = (affId) => T.pone("SELECT * FROM affiliate_contracts WHERE affiliate_id = ? AND status = 'aceito' ORDER BY version DESC LIMIT 1", [affId]);
// Gera uma nova versão com as regras atuais. Versões ainda não aceitas ficam substituídas; a aceita continua valendo até o novo aceite.
export async function generate(a, { by = null, send = true } = {}) {
  const k = await config(); const miss = missing(k);
  if (miss.length) return { error: `Preencha os dados da Mentez no contrato (Afiliados → Contrato): ${miss.join(', ')}.` };
  if (!String(a.doc || '').replace(/\D/g, '')) return { error: 'O afiliado precisa ter CPF ou CNPJ no cadastro para gerar o contrato.' };
  const c = await A.config(true); const R = A.rulesOf(c, a);
  const body = compose(a, R, c, k); const hash = hashOf(body);
  const v = Number((await T.pone('SELECT MAX(version) v FROM affiliate_contracts WHERE affiliate_id = ?', [a.id]))?.v || 0) + 1;
  await T.pq("UPDATE affiliate_contracts SET status = 'substituido' WHERE affiliate_id = ? AND status IN ('rascunho','enviado')", [a.id]);
  const r = await T.pq(`INSERT INTO affiliate_contracts (affiliate_id, version, rules, body, hash, status, created_by, sent_at) VALUES (?,?,?,?,?,?,?,${send ? 'NOW()' : 'NULL'})`,
    [a.id, v, JSON.stringify(R), body, hash, send ? 'enviado' : 'rascunho', by]);
  return { id: r.insertId, version: v, hash };
}
export async function markSent(id) { await T.pq("UPDATE affiliate_contracts SET status = 'enviado', sent_at = NOW() WHERE id = ? AND status IN ('rascunho','enviado')", [id]); }
// Aceite pelo afiliado (só a versão enviada mais recente). Confere o nome digitado e grava a prova do aceite.
export async function accept(a, id, { name, ip, ua }) {
  const ct = await pendingOf(a.id);
  if (!ct || ct.id !== Number(id)) return { error: 'Este contrato não está mais aguardando aceite. Recarregue a página.' };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (norm(name) !== norm(a.name)) return { error: `Digite o seu nome completo exatamente como no cadastro (${a.name}).` };
  if (hashOf(ct.body) !== ct.hash) return { error: 'Não foi possível conferir o texto do contrato. Fale com a Mentez.' };
  const r = await T.pq(`UPDATE affiliate_contracts SET status = 'aceito', accepted_at = NOW(), accepted_name = ?, accepted_doc = ?, accepted_ip = ?, accepted_ua = ? WHERE id = ? AND status = 'enviado'`,
    [a.name, String(a.doc || '').replace(/\D/g, '') || null, String(ip || '').slice(0, 60), String(ua || '').slice(0, 300), ct.id]);
  if (!r.affectedRows) return { error: 'Este contrato não está mais aguardando aceite.' };
  // versões aceitas antes deixam de valer
  await T.pq("UPDATE affiliate_contracts SET status = 'substituido' WHERE affiliate_id = ? AND status = 'aceito' AND id <> ?", [a.id, ct.id]);
  return { ok: true, contract: ct };
}

// ---------- PDF ----------
function clean(font, text) {
  const map = { '→': '->', '•': '-', '“': '"', '”': '"', '‘': "'", '’': "'", '–': '-', '—': '-', ' ': ' ' };
  let out = '';
  for (const ch of String(text || '')) { const c = map[ch] ?? ch; try { font.encodeText(c); out += c; } catch { out += '?'; } }
  return out;
}
function wrap(font, size, text, width) {
  const lines = []; let line = '';
  for (const w of text.split(/(\s+)/)) {
    const t = line + w;
    if (font.widthOfTextAtSize(t.trimEnd(), size) <= width) { line = t; continue; }
    if (line.trim()) lines.push(line.trimEnd());
    line = w.trimStart();
    while (font.widthOfTextAtSize(line, size) > width) { let k = line.length; while (k > 1 && font.widthOfTextAtSize(line.slice(0, k), size) > width) k--; lines.push(line.slice(0, k)); line = line.slice(k); }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}
const brDT = (d) => { const s = String(d instanceof Date ? d.toISOString() : d || ''); return `${brDate(s)} ${s.slice(11, 16)}`.trim(); };
export async function pdf(ct, a) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Contrato de afiliado Mentez - ${a.name} - v${ct.version}`); doc.setAuthor('Mentez'); doc.setCreator('Painel da Mentez'); doc.setSubject(`affcontract:${ct.id}:${ct.hash}`);
  const reg = await doc.embedFont(StandardFonts.Helvetica); const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const INK = rgb(0.06, 0.09, 0.16); const MUTED = rgb(0.4, 0.44, 0.5); const ACC = rgb(0.02, 0.5, 0.47);
  const W = 595.28; const H = 841.89; const M = 60; const TW = W - 2 * M;
  let pg; let y; let n = 0;
  const foot = () => pg.drawText(clean(reg, `Contrato v${ct.version} · código de verificação ${codeOf(ct.hash)} · página ${n}`), { x: M, y: 32, size: 8, font: reg, color: MUTED });
  const page = () => { if (pg) foot(); pg = doc.addPage([W, H]); n++; y = H - M; };
  const need = (h) => { if (y - h < M + 20) page(); };
  page();
  try { const logo = await doc.embedPng(fs.readFileSync(LOGO)); const s = 120 / logo.width; pg.drawImage(logo, { x: M, y: y - logo.height * s, width: 120, height: logo.height * s }); y -= logo.height * s + 22; } catch { /* sem logo */ }
  for (const raw of String(ct.body).split('\n')) {
    if (raw.startsWith('# ')) { const ls = wrap(bold, 15, clean(bold, raw.slice(2)), TW); need(ls.length * 20 + 10); for (const l of ls) { pg.drawText(l, { x: M, y: y - 15, size: 15, font: bold, color: INK }); y -= 20; } y -= 8; continue; }
    if (raw.startsWith('## ')) { need(40); y -= 6; pg.drawText(clean(bold, raw.slice(3)), { x: M, y: y - 11, size: 11, font: bold, color: ACC }); y -= 20; continue; }
    const ls = wrap(reg, 10, clean(reg, raw), TW);
    for (const [i, l] of ls.entries()) {
      need(15);
      const words = l.split(/\s+/).filter(Boolean);
      // justificado: distribui o espaço que sobra entre as palavras (a última linha do parágrafo fica alinhada à esquerda)
      const gap = words.length > 1 ? (TW - words.reduce((w, x) => w + reg.widthOfTextAtSize(x, 10), 0)) / (words.length - 1) : 0;
      // linha que ficaria esticada demais (palavra longa, como um link, na linha seguinte) fica alinhada à esquerda
      if (i < ls.length - 1 && words.length > 1 && gap <= reg.widthOfTextAtSize(' ', 10) * 4) {
        let x = M; for (const w of words) { pg.drawText(w, { x, y: y - 10, size: 10, font: reg, color: INK }); x += reg.widthOfTextAtSize(w, 10) + gap; }
      } else pg.drawText(l, { x: M, y: y - 10, size: 10, font: reg, color: INK });
      y -= 14.5;
    }
    y -= 6;
  }
  // bloco do aceite
  need(90); y -= 10;
  pg.drawRectangle({ x: M, y: y - 74, width: TW, height: 74, borderColor: rgb(0.85, 0.87, 0.9), borderWidth: 1, color: rgb(0.97, 0.98, 0.99) });
  const box = ct.status === 'aceito'
    ? [`Aceito eletronicamente por ${ct.accepted_name}${ct.accepted_doc ? ` (${fmtDoc(ct.accepted_doc)})` : ''}`, `em ${brDT(ct.accepted_at)} (horário de Brasília), IP ${ct.accepted_ip || '-'}, na área do afiliado.`, `Código de verificação do texto: ${codeOf(ct.hash)} (SHA-256 ${ct.hash.slice(0, 32)}...)`]
    : ['Aguardando o aceite eletrônico do(a) AFILIADO(A) na área do afiliado.', `Gerado em ${brDT(ct.created_at)}.`, `Código de verificação do texto: ${codeOf(ct.hash)}`];
  let by = y - 18; for (const [i, l] of box.entries()) { pg.drawText(clean(reg, l), { x: M + 12, y: by, size: 9.5, font: i ? reg : bold, color: INK }); by -= 18; }
  foot();
  return Buffer.from(await doc.save());
}
