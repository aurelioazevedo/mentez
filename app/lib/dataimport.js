// Importação em massa de pacientes e profissionais vindos de outros sistemas (planilha CSV ou Excel .xlsx).
// Fluxo: envio do arquivo → colunas ligadas aos campos (sugestão automática, ajustável) → prévia (novos, já existentes,
// erros) → importação. As linhas do arquivo ficam cifradas no lote só até a importação (depois são apagadas).
// Pacientes que já existem (mesmo CPF, celular ou e-mail) não são duplicados: só os campos vazios são completados.
// Os pacientes importados entram com as mensagens automáticas desligadas, a menos que a clínica marque o contrário;
// a importação de pacientes pode ser desfeita em 24 h (só os criados e ainda sem sessões, registros ou pagamentos).
import AdmZip from 'adm-zip';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { cpfValid, cpfFmt, phoneFmt, digits } from './br.js';
import { todayLocal } from './time.js';
import { ROLES, TITLES, isClinician } from './perm.js';

export const MAX_ROWS = 5000;
const UNDO_HOURS = 24;

let migrated = false;
export async function migrate() {
  if (migrated) return;
  await q(`CREATE TABLE IF NOT EXISTS import_batches (
    id INT AUTO_INCREMENT PRIMARY KEY, kind ENUM('pacientes','profissionais') NOT NULL, file_name VARCHAR(160) NOT NULL,
    headers TEXT NOT NULL, mapping TEXT NULL, options TEXT NULL, rows_enc LONGTEXT NULL, total INT NOT NULL DEFAULT 0,
    status ENUM('rascunho','importado','desfeito') NOT NULL DEFAULT 'rascunho', result TEXT NULL,
    created_by INT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, imported_at DATETIME NULL, undone_at DATETIME NULL,
    INDEX (status, created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await q(`CREATE TABLE IF NOT EXISTS import_items (
    batch_id INT NOT NULL, entity_id INT NOT NULL, action ENUM('criado','completado') NOT NULL,
    PRIMARY KEY (batch_id, entity_id), INDEX (entity_id)) ENGINE=InnoDB`);
  migrated = true;
}

// ---------- leitura do arquivo ----------
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const xmlText = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');

function parseCsv(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = (ch) => first.split(ch).length - 1;
  const sep = [';', ',', '\t', '|'].sort((a, b) => count(b) - count(a))[0];
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function colIndex(ref) { let n = 0; for (const ch of String(ref).replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
function parseXlsx(buf) {
  const zip = new AdmZip(buf);
  const read = (p) => { const e = zip.getEntry(p); return e ? e.getData().toString('utf8') : ''; };
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlText(t[1])).join(''));
  // primeira planilha do arquivo (pela ordem do livro)
  const wb = read('xl/workbook.xml'); const rid = (/<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb) || [])[1];
  const rels = read('xl/_rels/workbook.xml.rels');
  let target = rid ? (new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels) || new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels) || [])[1] : null;
  target = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml';
  const sheet = read(target);
  if (!sheet) throw new Error('Não encontrei a planilha dentro do arquivo Excel.');
  const rows = [];
  for (const rm of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]; const inner = cm[2] || '';
      const ref = (/\br="([A-Z]+)\d+"/.exec(attrs) || [])[1]; const type = (/\bt="([^"]+)"/.exec(attrs) || [])[1];
      const idx = ref ? colIndex(ref) : row.length;
      let v = '';
      if (type === 'inlineStr') v = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlText(t[1])).join('');
      else { const raw = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1]; if (raw !== undefined) v = type === 's' ? shared[Number(raw)] ?? '' : xmlText(raw); }
      while (row.length < idx) row.push('');
      row[idx] = v;
    }
    rows.push(row);
  }
  return rows;
}

export function parseFile(buf, fileName = '') {
  const isZip = buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b;
  if (/\.xls$/i.test(fileName) && !isZip) throw new Error('Arquivo .xls (Excel antigo) não é aceito. No Excel, use “Salvar como” → Pasta de Trabalho do Excel (.xlsx) ou CSV.');
  let rows;
  if (isZip) rows = parseXlsx(buf);
  else {
    let text = buf.toString('utf8');
    if (text.includes('�')) text = buf.toString('latin1'); // planilhas antigas do Excel brasileiro
    rows = parseCsv(text.replace(/^﻿/, ''));
  }
  rows = rows.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some((c) => c));
  if (rows.length < 2) throw new Error('O arquivo precisa ter uma linha de títulos (cabeçalho) e pelo menos uma linha de dados.');
  const headers = rows[0].map((h, i) => h || `Coluna ${i + 1}`);
  const data = rows.slice(1).map((r) => headers.map((_, i) => r[i] ?? ''));
  if (data.length > MAX_ROWS) throw new Error(`O arquivo tem ${data.length} linhas; o limite é ${MAX_ROWS} por vez. Divida em arquivos menores.`);
  return { headers, data };
}

// ---------- campos ----------
export const FIELDS = {
  pacientes: [
    ['name', 'Nome completo *', ['nome', 'nome completo', 'paciente', 'nome do paciente', 'nome paciente', 'cliente', 'nome do cliente', 'name']],
    ['social_name', 'Nome social', ['nome social', 'apelido', 'como gosta de ser chamado']],
    ['birth_date', 'Data de nascimento', ['nascimento', 'data de nascimento', 'data nascimento', 'dt nascimento', 'dt nasc', 'data nasc', 'nasc', 'aniversario', 'birth date', 'birthdate']],
    ['cpf', 'CPF', ['cpf', 'cpf do paciente', 'cpf paciente', 'n cpf', 'numero do cpf']],
    ['phone', 'Celular / WhatsApp', ['celular', 'whatsapp', 'telefone', 'fone', 'tel', 'telefone celular', 'celular whatsapp', 'telefone 1', 'celular 1', 'contato', 'phone', 'mobile']],
    ['email', 'E-mail', ['email', 'e mail', 'correio eletronico']],
    ['address', 'Endereço (rua)', ['endereco', 'logradouro', 'rua', 'endereco completo', 'endereco residencial']],
    ['addr_number', 'Número', ['numero', 'num', 'n']],
    ['addr_comp', 'Complemento', ['complemento']],
    ['addr_district', 'Bairro', ['bairro']],
    ['addr_city', 'Cidade', ['cidade', 'municipio']],
    ['addr_uf', 'UF', ['uf', 'estado']],
    ['addr_cep', 'CEP', ['cep']],
    ['emergency', 'Contato de emergência', ['contato de emergencia', 'emergencia', 'telefone de emergencia', 'contato emergencia']],
    ['responsible_name', 'Responsável (nome)', ['responsavel', 'nome do responsavel', 'responsavel legal', 'nome responsavel']],
    ['responsible_phone', 'Responsável (telefone)', ['telefone do responsavel', 'celular do responsavel', 'telefone responsavel']],
    ['modality', 'Modalidade (on-line/presencial)', ['modalidade', 'tipo de atendimento', 'forma de atendimento']],
    ['session_fee', 'Valor da sessão', ['valor', 'valor da sessao', 'valor sessao', 'preco', 'honorario', 'honorarios']],
    ['status', 'Situação (ativo, alta…)', ['situacao', 'status', 'ativo']],
    ['owner', 'Profissional responsável', ['profissional', 'psicologo', 'psicologa', 'terapeuta', 'profissional responsavel', 'atendido por', 'responsavel tecnico']],
    ['notes', 'Observações', ['observacoes', 'observacao', 'obs', 'anotacoes', 'notas']],
  ],
  profissionais: [
    ['name', 'Nome completo *', ['nome', 'nome completo', 'profissional', 'nome do profissional', 'name']],
    ['email', 'E-mail (login) *', ['email', 'e mail', 'login', 'usuario']],
    ['role', 'Perfil (psicólogo, secretária…)', ['perfil', 'funcao', 'cargo', 'tipo', 'papel', 'especialidade', 'profissao']],
    ['title', 'Tratamento (Dr./Dra.)', ['tratamento', 'titulo']],
    ['crp', 'CRP / registro', ['crp', 'registro', 'conselho', 'numero do conselho', 'registro profissional', 'crm']],
    ['phone', 'Celular', ['celular', 'telefone', 'whatsapp', 'fone']],
    ['attends', 'Atende pacientes (sim/não)', ['atende', 'atende pacientes']],
  ],
};
export const fieldLabel = (kind, key) => (FIELDS[kind].find((f) => f[0] === key) || [])[1] || key;

// sugestão: primeiro títulos idênticos a um sinônimo; depois títulos que contêm um sinônimo (de 4+ letras)
export function autoMap(kind, headers) {
  const map = {}; const used = new Set();
  const H = headers.map(norm);
  for (const [key, , syn] of FIELDS[kind]) {
    const i = H.findIndex((h, j) => !used.has(j) && syn.includes(h));
    if (i >= 0) { map[i] = key; used.add(i); }
  }
  const taken = new Set(Object.values(map));
  for (const [key, , syn] of FIELDS[kind]) {
    if (taken.has(key)) continue;
    const i = H.findIndex((h, j) => !used.has(j) && syn.some((s) => s.length >= 4 && ` ${h} `.includes(` ${s} `)));
    if (i >= 0) { map[i] = key; used.add(i); taken.add(key); }
  }
  return map;
}

// ---------- valores ----------
export function parseDate(v) {
  const s = String(v ?? '').trim(); if (!s) return { v: null };
  let y; let m; let d; let mt;
  if (/^\d{4,5}(\.\d+)?$/.test(s) && Number(s) > 1000 && Number(s) < 80000) { // número de série do Excel
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400e3); y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate();
  } else if ((mt = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) [, y, m, d] = mt.map(Number);
  else if ((mt = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})\b/.exec(s))) {
    [, d, m, y] = mt.map(Number);
    if (y < 100) y += y > Number(todayLocal().slice(2, 4)) ? 1900 : 2000;
  } else return { err: `data “${s}” não reconhecida (use dd/mm/aaaa)` };
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const chk = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(chk.getTime()) || chk.getUTCMonth() + 1 !== m || y < 1900 || iso > todayLocal()) return { err: `data “${s}” inválida` };
  return { v: iso };
}
export function parseMoney(v) {
  let s = String(v ?? '').replace(/[R$\s]/g, ''); if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = Number(s); return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
}
const statusOf = (v) => { const s = norm(v); if (!s) return null; if (/alta/.test(s)) return 'alta'; if (/paus|suspens|trancad/.test(s)) return 'pausa'; if (/^(inativ|nao|n|0|false|desativ|cancel|arquiv)/.test(s)) return 'inativo'; return 'ativo'; };
const modalityOf = (v) => { const s = norm(v); if (!s) return null; if (/hibrid|ambos|os dois/.test(s)) return 'hibrido'; if (/presen/.test(s)) return 'presencial'; if (/online|on line|virtual|remot|video|tele/.test(s)) return 'online'; return null; };
export const roleOf = (v) => { const s = norm(v); if (!s) return null; if (/secret|recep|atendente/.test(s)) return 'secretaria'; if (/financ|contab|faturamento/.test(s)) return 'financeiro'; if (/admin|gestor|dono|propriet|diretor|socio/.test(s)) return 'admin'; if (/psic|terap|clinic|neuro|analist|profission/.test(s)) return 'psicologo'; return null; };
const titleOf = (v) => { const s = norm(v); if (!s) return null; if (/^srta\b|^senhorita/.test(s)) return 'Srta.'; if (/^sra\b|^senhora/.test(s)) return 'Sra.'; if (/^sr\b|^senhor/.test(s)) return 'Sr.'; if (/^sem\b|^nenhum/.test(s)) return 'sem'; if (/^(dra|doutora)/.test(s) || /psicologa|terapeuta a$/.test(s)) return 'Dra.'; if (/^(dr|doutor)/.test(s) || /psicologo/.test(s)) return 'Dr.'; return null; };
const yes = (v) => !/^(nao|n|0|false|nunca)$/.test(norm(v));
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const phoneKey = (p) => { let d = digits(p); if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2); return d.length >= 10 ? d : ''; };
const cpfDigits = (v) => { let d = digits(v); if (d.length >= 8 && d.length < 11) d = d.padStart(11, '0'); return d; }; // o Excel tira zeros à esquerda

// ---------- lote ----------
export async function createBatch({ kind, fileName, buf, userId }) {
  await migrate();
  const { headers, data } = parseFile(buf, fileName);
  const out = await q('INSERT INTO import_batches (kind, file_name, headers, mapping, options, rows_enc, total, created_by) VALUES (?,?,?,?,?,?,?,?)',
    [kind, String(fileName).slice(0, 160), JSON.stringify(headers), JSON.stringify(autoMap(kind, headers)), JSON.stringify({}), encrypt(JSON.stringify(data)), data.length, userId || null]);
  // rascunhos esquecidos não ficam guardados
  await q("DELETE FROM import_batches WHERE status = 'rascunho' AND created_at < DATE_SUB(NOW(), INTERVAL 7 DAY)");
  return out.insertId;
}
export async function getBatch(id) {
  await migrate();
  const b = await one('SELECT * FROM import_batches WHERE id = ?', [id]);
  if (!b) return null;
  return { ...b, headers: JSON.parse(b.headers), mapping: JSON.parse(b.mapping || '{}'), options: JSON.parse(b.options || '{}'), result: b.result ? JSON.parse(b.result) : null,
    rows: () => (b.rows_enc ? JSON.parse(decrypt(b.rows_enc)) : []) };
}
export async function listBatches() {
  await migrate();
  return q('SELECT b.id, b.kind, b.file_name, b.total, b.status, b.result, b.created_at, b.imported_at, u.name who FROM import_batches b LEFT JOIN users u ON u.id = b.created_by ORDER BY b.id DESC LIMIT 30');
}
export async function saveMapping(id, mapping, options) {
  await q("UPDATE import_batches SET mapping = ?, options = ? WHERE id = ? AND status = 'rascunho'", [JSON.stringify(mapping), JSON.stringify(options), id]);
}
export async function removeBatch(id) { await q("DELETE FROM import_batches WHERE id = ? AND status = 'rascunho'", [id]); }

const clinicians = () => q("SELECT id, name, email, role FROM users WHERE active = 1 AND role IN ('admin','psicologo') ORDER BY name");
// responsável padrão: o escolhido na tela ou, sem escolha, o primeiro administrador que atende
export const defaultOwner = (pros, chosen) => (pros.some((u) => u.id === Number(chosen)) ? Number(chosen) : (pros.find((u) => u.role === 'admin') || pros[0])?.id || null);
function ownerMatcher(list) {
  const byEmail = new Map(list.filter((u) => u.email).map((u) => [u.email.toLowerCase(), u.id]));
  const strip = (s) => norm(s).replace(/^(dra|dr|psicologa|psicologo|psi)\s+/, '');
  const byName = list.map((u) => ({ id: u.id, n: strip(u.name), parts: strip(u.name).split(' ') }));
  return (v) => {
    const s = String(v || '').trim(); if (!s) return null;
    if (byEmail.has(s.toLowerCase())) return byEmail.get(s.toLowerCase());
    const n = strip(s); if (!n) return null;
    const exact = byName.find((u) => u.n === n); if (exact) return exact.id;
    const p = n.split(' '); // primeiro e último nome iguais
    const fl = byName.filter((u) => u.parts[0] === p[0] && u.parts[u.parts.length - 1] === p[p.length - 1]);
    if (fl.length === 1) return fl[0].id;
    const first = byName.filter((u) => u.parts[0] === p[0]);
    return p.length === 1 && first.length === 1 ? first[0].id : null;
  };
}

// Analisa todas as linhas com o mapeamento: o que será criado, completado, ignorado e os erros (linha a linha)
export async function analyze(b) {
  const rows = b.rows(); const map = b.mapping; const opt = b.options || {};
  const val = (r, key) => { const out = []; for (const [i, k] of Object.entries(map)) if (k === key) out.push(r[Number(i)]); return out.filter(Boolean).join(' ').trim(); };
  const extraCols = Object.keys(b.headers).filter((i) => !map[i] || map[i] === 'ignorar');
  const items = [];
  if (b.kind === 'pacientes') {
    const pros = await clinicians(); const ownerOf = ownerMatcher(pros);
    const defOwner = defaultOwner(pros, opt.owner);
    const ex = await q('SELECT id, name, phone, email, cpf_enc, birth_date, social_name, address_enc, session_fee, responsible_name, responsible_phone, emergency_enc FROM patients');
    // mesmo paciente: mesmo CPF; ou mesmo nome com o mesmo celular, e-mail ou nascimento
    // (só o celular não basta: pais e filhos costumam ter o mesmo número)
    const idx = new Map();
    const keysOf = (name, cpf, pk, email, birth, all = false) => {
      const k = [cpf && `c|${cpf}`, pk && `p|${norm(name)}|${pk}`, email && `e|${norm(name)}|${email}`, birth && `b|${norm(name)}|${birth}`].filter(Boolean);
      return all || !k.length ? [...k, `n|${norm(name)}`] : k; // sem nenhum outro dado, o nome igual basta
    };
    for (const p of ex) {
      let c = ''; try { c = digits(decrypt(p.cpf_enc)); } catch { c = ''; }
      for (const k of keysOf(p.name, c.length === 11 ? c : '', phoneKey(p.phone), (p.email || '').toLowerCase(), p.birth_date ? String(p.birth_date).slice(0, 10) : '', true)) if (!idx.has(k)) idx.set(k, p);
    }
    const seen = new Set();
    rows.forEach((r, n) => {
      const line = n + 2; const errs = []; const warns = [];
      const name = val(r, 'name').replace(/\s+/g, ' ').slice(0, 160);
      if (!name || name.length < 2) { items.push({ line, action: 'erro', errs: ['sem nome'] }); return; }
      const bd = parseDate(val(r, 'birth_date')); if (bd.err) warns.push(bd.err);
      let cpf = cpfDigits(val(r, 'cpf')); if (cpf && !cpfValid(cpf)) { warns.push(`CPF ${val(r, 'cpf')} inválido (não importado)`); cpf = ''; }
      const phoneRaw = val(r, 'phone'); const pk = phoneKey(phoneRaw); if (phoneRaw && !pk) warns.push(`telefone “${phoneRaw}” incompleto (sem DDD?)`);
      let email = val(r, 'email').toLowerCase().split(/[\s;,]+/)[0] || ''; if (email && !emailOk(email)) { warns.push(`e-mail “${email}” inválido (não importado)`); email = ''; }
      const addr = [val(r, 'address'), val(r, 'addr_number'), val(r, 'addr_comp'), val(r, 'addr_district'), [val(r, 'addr_city'), val(r, 'addr_uf')].filter(Boolean).join(' - '), val(r, 'addr_cep') ? `CEP ${val(r, 'addr_cep')}` : ''].filter(Boolean).join(', ');
      const ownerTxt = val(r, 'owner'); let owner = ownerOf(ownerTxt);
      if (ownerTxt && !owner) warns.push(`profissional “${ownerTxt}” não encontrado (fica com o padrão)`);
      owner = owner || defOwner;
      const extras = opt.extras ? extraCols.map((i) => (r[Number(i)] ? `${b.headers[Number(i)]}: ${r[Number(i)]}` : '')).filter(Boolean) : [];
      const notes = [val(r, 'notes'), extras.length ? `Importado de ${b.file_name}:\n${extras.join('\n')}` : ''].filter(Boolean).join('\n\n').slice(0, 5000);
      const d = {
        name, social_name: val(r, 'social_name').slice(0, 160) || null, birth_date: bd.v || null, cpf: cpf ? cpfFmt(cpf) : '', phone: pk ? phoneFmt(pk) : null, email: email || null,
        address: addr.slice(0, 300), emergency: val(r, 'emergency').slice(0, 300), responsible_name: val(r, 'responsible_name').slice(0, 160) || null,
        responsible_phone: phoneFmt(val(r, 'responsible_phone')).slice(0, 40) || null, modality: modalityOf(val(r, 'modality')), session_fee: parseMoney(val(r, 'session_fee')),
        status: statusOf(val(r, 'status')) || 'ativo', owner_id: owner, notes,
      };
      const keys = keysOf(name, cpf, pk, email, d.birth_date);
      if (keys.some((k) => seen.has(k))) { items.push({ line, name, action: 'repetido', errs: ['repetido no arquivo'] }); return; }
      keys.forEach((k) => seen.add(k));
      const hit = keys.map((k) => idx.get(k)).find(Boolean) || null;
      items.push({ line, name, action: hit ? 'existe' : 'novo', existingId: hit?.id || null, existing: hit, data: d, errs, warns });
    });
  } else {
    const users = await q('SELECT id, email FROM users');
    const emails = new Set(users.map((u) => String(u.email).toLowerCase())); const seen = new Set();
    rows.forEach((r, n) => {
      const line = n + 2; const warns = [];
      const name = val(r, 'name').replace(/\s+/g, ' ').slice(0, 120);
      const email = val(r, 'email').toLowerCase().split(/[\s;,]+/)[0] || '';
      if (!name) { items.push({ line, action: 'erro', errs: ['sem nome'] }); return; }
      if (!emailOk(email)) { items.push({ line, name, action: 'erro', errs: [email ? `e-mail “${email}” inválido` : 'sem e-mail (é o login)'] }); return; }
      if (seen.has(email)) { items.push({ line, name, action: 'repetido', errs: ['repetido no arquivo'] }); return; }
      seen.add(email);
      if (emails.has(email)) { items.push({ line, name, action: 'existe', errs: ['já existe um usuário com este e-mail'] }); return; }
      const roleTxt = val(r, 'role'); let role = roleOf(roleTxt);
      if (roleTxt && !role) warns.push(`perfil “${roleTxt}” não reconhecido (fica Psicólogo(a))`);
      role = role || 'psicologo';
      let title = null;
      if (isClinician(role)) { title = titleOf(val(r, 'title')) || titleOf(roleTxt) || (TITLES.includes(opt.title) ? opt.title : 'Dra.'); }
      const attTxt = val(r, 'attends');
      items.push({ line, name, action: 'novo', data: { name, email, role, title, crp: val(r, 'crp').slice(0, 30) || null, phone: phoneFmt(val(r, 'phone')).slice(0, 40) || null, attends: isClinician(role) && (!attTxt || yes(attTxt)) ? 1 : 0 }, errs: [], warns });
    });
  }
  const count = (a) => items.filter((x) => x.action === a).length;
  return { items, novos: count('novo'), existentes: count('existe'), erros: count('erro'), repetidos: count('repetido'), avisos: items.filter((x) => x.warns?.length).length };
}

// ---------- importar ----------
const tempPassword = () => {
  const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const b = crypto.randomBytes(12); let s = '';
  for (let i = 0; i < 12; i++) s += A[b[i] % A.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
};
export async function run(id, { canAddPro } = {}) {
  const b = await getBatch(id);
  if (!b || b.status !== 'rascunho') throw new Error('Este lote já foi importado ou não existe.');
  const a = await analyze(b); const opt = b.options || {};
  const res = { criados: 0, completados: 0, iguais: 0, ignorados: a.erros + a.repetidos, plano: 0, senhas: [] };
  if (b.kind === 'pacientes') {
    const on = opt.messages ? 1 : 0; // mensagens automáticas: só se a clínica marcou que os pacientes autorizaram
    for (const it of a.items) {
      const d = it.data; if (!d) continue;
      if (it.action === 'novo') {
        const out = await q(`INSERT INTO patients (owner_id, name, social_name, birth_date, phone, email, cpf_enc, address_enc, emergency_enc, responsible_name, responsible_phone,
          modality, session_fee, status, notes_enc, whatsapp_optin, email_optin, sms_optin, birthday_optin, react_optin, survey_optin) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [d.owner_id, d.name, d.social_name, d.birth_date, d.phone, d.email, encrypt(d.cpf), encrypt(d.address), encrypt(d.emergency), d.responsible_name, d.responsible_phone,
          d.modality || 'online', d.session_fee, d.status, encrypt(d.notes), on, on, on, on, on, on]);
        await q('INSERT INTO import_items (batch_id, entity_id, action) VALUES (?,?,?)', [id, out.insertId, 'criado']);
        res.criados++;
      } else if (it.action === 'existe') {
        const p = it.existing; const set = []; const vals = [];
        const empty = (enc) => { try { return !decrypt(enc); } catch { return true; } };
        const fill = (col, v, cur) => { if (v && (cur === null || cur === undefined || cur === '')) { set.push(`${col} = ?`); vals.push(v); } };
        fill('social_name', d.social_name, p.social_name); fill('birth_date', d.birth_date, p.birth_date); fill('phone', d.phone, p.phone); fill('email', d.email, p.email);
        fill('session_fee', d.session_fee, p.session_fee); fill('responsible_name', d.responsible_name, p.responsible_name); fill('responsible_phone', d.responsible_phone, p.responsible_phone);
        if (d.cpf && empty(p.cpf_enc)) { set.push('cpf_enc = ?'); vals.push(encrypt(d.cpf)); }
        if (d.address && empty(p.address_enc)) { set.push('address_enc = ?'); vals.push(encrypt(d.address)); }
        if (d.emergency && empty(p.emergency_enc)) { set.push('emergency_enc = ?'); vals.push(encrypt(d.emergency)); }
        if (set.length) {
          await q(`UPDATE patients SET ${set.join(', ')} WHERE id = ?`, [...vals, p.id]);
          await q('INSERT IGNORE INTO import_items (batch_id, entity_id, action) VALUES (?,?,?)', [id, p.id, 'completado']);
          res.completados++;
        } else res.iguais++;
      }
    }
  } else {
    for (const it of a.items) {
      const d = it.data; if (!d || it.action !== 'novo') continue;
      if (d.attends && canAddPro) {
        const c = await canAddPro();
        if (!c.ok || c.extra) { res.plano++; res.senhas.push({ name: d.name, email: d.email, erro: 'passa do limite de profissionais do plano: cadastre em Equipe → Novo usuário (para confirmar o profissional extra) ou mude de plano' }); continue; }
      }
      if (await one('SELECT id FROM users WHERE email = ?', [d.email])) { res.ignorados++; continue; }
      const pwd = tempPassword();
      const out = await q('INSERT INTO users (name, email, phone, crp, title, role, attends, modalities, password_hash, must_change_password) VALUES (?,?,?,?,?,?,?,?,?,1)',
        [d.name, d.email, d.phone, d.crp, d.title, d.role, d.attends, 'online,presencial', await bcrypt.hash(pwd, 12)]);
      await q('INSERT INTO import_items (batch_id, entity_id, action) VALUES (?,?,?)', [id, out.insertId, 'criado']);
      res.criados++; res.senhas.push({ id: out.insertId, name: d.name, email: d.email, role: ROLES[d.role].label, pwd });
    }
  }
  // as linhas do arquivo não ficam guardadas depois da importação; as senhas provisórias também não
  const keep = { ...res, senhas: undefined, plano: res.plano };
  await q("UPDATE import_batches SET status = 'importado', rows_enc = NULL, result = ?, imported_at = NOW() WHERE id = ?", [JSON.stringify(keep), id]);
  return res;
}

// pacientes criados por este lote que ainda podem ser apagados (sem sessões, registros, pagamentos nem cobranças)
export async function undoable(id) {
  const b = await getBatch(id);
  if (!b || b.kind !== 'pacientes' || b.status !== 'importado') return { ok: false, n: 0 };
  const late = (Date.now() - new Date(`${String(b.imported_at).replace(' ', 'T')}-03:00`)) / 3600e3 > UNDO_HOURS;
  const rows = await q(`SELECT i.entity_id id FROM import_items i JOIN patients p ON p.id = i.entity_id WHERE i.batch_id = ? AND i.action = 'criado'
    AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id) AND NOT EXISTS (SELECT 1 FROM records r WHERE r.patient_id = p.id)
    AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.patient_id = p.id)`, [id]);
  return { ok: !late, late, ids: rows.map((r) => r.id), n: rows.length };
}
export async function undo(id) {
  const u = await undoable(id);
  if (!u.ok) throw new Error(u.late ? `Só dá para desfazer nas primeiras ${UNDO_HOURS} horas.` : 'Nada para desfazer.');
  for (const pid of u.ids) await q('DELETE FROM patients WHERE id = ?', [pid]);
  await q("UPDATE import_batches SET status = 'desfeito', undone_at = NOW() WHERE id = ?", [id]);
  return u.n;
}
// liga as mensagens automáticas (lembretes, aniversário…) dos pacientes criados por um lote
export async function enableMessages(id) {
  const r = await q(`UPDATE patients p JOIN import_items i ON i.entity_id = p.id AND i.batch_id = ? AND i.action = 'criado'
    SET p.whatsapp_optin = 1, p.email_optin = 1, p.sms_optin = 1, p.birthday_optin = 1, p.react_optin = 1, p.survey_optin = 1`, [id]);
  return r.affectedRows;
}
