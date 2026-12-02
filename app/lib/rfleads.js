// Base de prospecção a partir dos Dados Abertos do CNPJ (Receita Federal): empresas ATIVAS com o CNAE 8650-0/03
// (atividades de psicologia e psicanálise), como atividade principal (psicólogo/consultório) ou secundária (clínica).
// Os arquivos públicos (≈7 GB por mês) são baixados um por vez no servidor, lidos em fluxo e apagados.
// Uso: convidar para o Bem-Estar Mental (só por e-mail, com “não quero receber”) e prospecção da equipe.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as T from './tenancy.js';

const DAV = () => (process.env.RF_DAV || 'https://arquivos.receitafederal.gov.br/public.php/webdav').replace(/\/$/, '');
const TOKEN = () => process.env.RF_TOKEN || 'YggdBLfdninEJX9'; // compartilhamento público “CNPJ” da Receita
const AUTH = () => `Basic ${Buffer.from(`${TOKEN()}:`).toString('base64')}`;
export const CNAE = '8650003';
export const KIND = { psicologo: 'Psicólogo(a) / consultório', clinica: 'Clínica (psicologia como atividade secundária)' };
export const LST = { novo: 'Novo', convidado: 'Convidado', descartado: 'Descartado' };

let ok = false;
export async function migrate() {
  if (ok) return;
  await T.pq(`CREATE TABLE IF NOT EXISTS dir_leads (cnpj CHAR(14) PRIMARY KEY, basico CHAR(8) NOT NULL, kind VARCHAR(10) NOT NULL, razao VARCHAR(160) NULL, fantasia VARCHAR(160) NULL,
    person VARCHAR(120) NULL, email VARCHAR(160) NULL, email_ok TINYINT NOT NULL DEFAULT 0, phone1 VARCHAR(13) NULL, phone2 VARCHAR(13) NULL, mobile VARCHAR(13) NULL,
    city VARCHAR(80) NULL, uf CHAR(2) NULL, opened DATE NULL, month CHAR(7) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'novo', invite_id INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX (basico), INDEX (uf, city), INDEX (status), INDEX (email), INDEX (opened)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq(`CREATE TABLE IF NOT EXISTS dir_rf_runs (id INT AUTO_INCREMENT PRIMARY KEY, month CHAR(7) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'rodando', step VARCHAR(160) NULL,
    found INT NOT NULL DEFAULT 0, error VARCHAR(300) NULL, beat DATETIME NULL, by_email VARCHAR(160) NULL, started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at DATETIME NULL) ENGINE=InnoDB`);
  await T.pq('ALTER TABLE dir_rf_runs ADD COLUMN beat DATETIME NULL').catch(() => {});
  ok = true;
  await stale();
}
// Importação “rodando” sem sinal de vida há 5 min foi interrompida (reinício do servidor)
async function stale() { await T.pq("UPDATE dir_rf_runs SET status = 'interrompido', finished_at = NOW() WHERE status = 'rodando' AND COALESCE(beat, started_at) < DATE_SUB(NOW(), INTERVAL 5 MINUTE)"); }

// ---------- Receita (WebDAV público) ----------
async function ls(dir = '/') {
  const r = await fetch(`${DAV()}${dir}`, { method: 'PROPFIND', headers: { Depth: '1', Authorization: AUTH() } });
  if (!r.ok && r.status !== 207) throw new Error(`Receita respondeu ${r.status} ao listar ${dir}`);
  const t = await r.text();
  return [...t.matchAll(/<d:response>([\s\S]*?)<\/d:response>/g)].map((m) => ({ href: decodeURIComponent((m[1].match(/<d:href>([^<]+)/) || [])[1] || ''), size: Number((m[1].match(/<d:getcontentlength>(\d+)/) || [])[1] || 0) }));
}
export async function latestMonth() {
  const months = (await ls('/')).map((x) => (x.href.match(/\/(\d{4}-\d{2})\/$/) || [])[1]).filter(Boolean).sort();
  if (!months.length) throw new Error('Não encontrei os meses na base da Receita.');
  return months[months.length - 1];
}
async function download(month, file, dest) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(`${DAV()}/${month}/${file}`, { headers: { Authorization: AUTH() } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(dest));
      return;
    } catch (e) { if (i === 3) throw new Error(`${file}: ${e.message}`); await new Promise((ok2) => setTimeout(ok2, 15000 * i)); }
  }
}
// Lê as linhas do (único) arquivo dentro do zip, em latin1, sem carregar tudo na memória
async function eachLine(zipFile, fn) {
  const un = spawn('unzip', ['-p', zipFile], { stdio: ['ignore', 'pipe', 'pipe'] });
  un.stdout.setEncoding('latin1');
  const rl = readline.createInterface({ input: un.stdout, crlfDelay: Infinity });
  let n = 0;
  for await (const line of rl) { n++; fn(line); }
  await new Promise((ok2) => (un.exitCode != null ? ok2() : un.on('close', ok2)));
  return n;
}
const cols = (line) => line.replace(/^"|"\s*$/g, '').split('";"');

// ---------- limpeza dos dados ----------
const BIZ = new Set('FUNDACAO PSICOLOGIA PSICOLOGICA PSICOLOGICO PSICOLOGOS PSICOLOGAS PSICOLOGO PSICOLOGA CLINICA CLINICAS CONSULTORIO CENTRO SERVICOS SERVICO SAUDE INSTITUTO ESPACO NUCLEO ASSOCIACAO TERAPIA TERAPIAS TERAPEUTICO TERAPEUTICA PSICANALISE PSICANALITICA ATENDIMENTO ASSESSORIA CONSULTORIA GESTAO EDUCACAO DESENVOLVIMENTO HUMANO MENTAL BEM ESTAR VIDA EMPRESARIAL COMERCIO LTDA ME EPP EIRELI SS SOCIEDADE UNIPESSOAL INDIVIDUAL SIMPLES LIMITADA CIA MEDICA MEDICO MULTIDISCIPLINAR INTEGRADA INTEGRADO NEUROPSICOLOGIA FONOAUDIOLOGIA FISIOTERAPIA NUTRICAO GRUPO REDE HOSPITAL LABORATORIO CURSOS TREINAMENTOS INTEGRAL HOLISTICA'.split(' '));
const CONN = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', '&']);
const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const title = (s) => String(s || '').toLowerCase().replace(/(^|\s)(\S)/g, (a, sp, c) => sp + c.toUpperCase()).replace(/\s(D[aeo]s?|E)\s/g, (m) => m.toLowerCase());
// Nome da pessoa a partir da razão social (ex.: “MARIA DA SILVA PSICOLOGIA LTDA” → “Maria da Silva”); null se for nome de empresa
export function personName(razao) {
  let w = String(razao || '').replace(/[\d.\-/]+/g, ' ').replace(/[^A-Za-zÀ-ÿ&\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const isBiz = (x) => BIZ.has(strip(x).toUpperCase());
  const edge = (x) => isBiz(x) || CONN.has(strip(x).toUpperCase());
  const ORG = /^(INSTITUTO|CENTRO|ASSOCIACAO|HOSPITAL|GRUPO|REDE|NUCLEO|ESPACO|FUNDACAO)$/;
  if (w.length && ORG.test(strip(w[0]).toUpperCase())) return null; // instituições costumam homenagear alguém: não é a pessoa
  while (w.length && edge(w[0])) w.shift();
  while (w.length && edge(w[w.length - 1])) w.pop();
  if (w.length < 2 || w.length > 6 || w.some(isBiz) || w.some((x) => x.length === 1 && !CONN.has(x.toUpperCase()))) return null;
  return title(w.join(' ')).slice(0, 120);
}
const ACCT = /contab|contador|cont[aá]bil|escrit|assessor|fiscal|tribut|consultoriacont|declara|impost|rh@|nfe|notafiscal/i;
const emailOf = (e) => { const x = String(e || '').trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(x) ? x.slice(0, 160) : null; };
function phoneOf(ddd, tel) {
  const d = String(ddd || '').replace(/\D/g, '').replace(/^0+/, ''); let t = String(tel || '').replace(/\D/g, '');
  if (d.length !== 2 || t.length < 8 || t.length > 9) return null;
  if (t.length === 8 && /^[6-9]/.test(t)) t = `9${t}`; // celular no formato antigo
  return `${d}${t}`;
}
const isMobile = (p) => !!p && p.length === 11 && p[2] === '9';

// ---------- importação ----------
let running = false; let progress = null;
export const isRunning = () => running;
export const live = () => progress;
async function step(runId, text, found) { progress = { text, found, at: Date.now() }; await T.pq('UPDATE dir_rf_runs SET step = ?, found = ? WHERE id = ?', [text.slice(0, 160), found, runId]).catch(() => {}); }

export async function start(by = '') {
  await migrate();
  await stale();
  if (running || await T.pone("SELECT id FROM dir_rf_runs WHERE status = 'rodando'")) throw new Error('Já há uma importação em andamento.');
  const month = await latestMonth();
  const id = (await T.pq('INSERT INTO dir_rf_runs (month, by_email, beat) VALUES (?,?,NOW())', [month, String(by).slice(0, 160)])).insertId;
  running = true;
  // processo separado (com limite de memória): se ele cair, o sistema continua no ar e a tela mostra o erro
  const child = fork(fileURLToPath(new URL('./rfleads-worker.js', import.meta.url)), [String(id), month], { execArgv: ['--max-old-space-size=320'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const hb = setInterval(() => T.pq('UPDATE dir_rf_runs SET beat = NOW() WHERE id = ?', [id]).catch(() => {}), 60e3); hb.unref();
  child.on('exit', async (code, sig) => {
    clearInterval(hb); running = false;
    await T.pq("UPDATE dir_rf_runs SET status = 'erro', error = ?, finished_at = NOW() WHERE id = ? AND status = 'rodando'", [`A importação parou (${sig || `código ${code}`}). Tente de novo.`, id]).catch(() => {});
  });
  return { id, month };
}

// Roda dentro do processo separado (rfleads-worker.js). Grava aos poucos no banco para usar pouca memória.
const INS = 'INSERT INTO dir_leads (cnpj, basico, kind, fantasia, person, email, email_ok, phone1, phone2, mobile, city, uf, opened, month) VALUES ';
const UPD = ` ON DUPLICATE KEY UPDATE kind = VALUES(kind), fantasia = VALUES(fantasia), person = VALUES(person), email = VALUES(email), email_ok = VALUES(email_ok),
  phone1 = VALUES(phone1), phone2 = VALUES(phone2), mobile = VALUES(mobile), city = VALUES(city), uf = VALUES(uf), opened = VALUES(opened), month = VALUES(month)`;
export async function runImport(id, month) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-'));
  try {
    const files = (await ls(`/${month}/`)).map((x) => path.basename(x.href)).filter((f) => /\.zip$/i.test(f));
    const est = files.filter((f) => /^Estabelecimentos\d*\.zip$/i.test(f)).sort();
    const emp = files.filter((f) => /^Empresas\d*\.zip$/i.test(f)).sort();
    if (!est.length || !emp.length) throw new Error(`Arquivos do mês ${month} incompletos na Receita.`);
    await step(id, 'Baixando a tabela de municípios', 0);
    const mz = path.join(dir, 'mun.zip'); await download(month, 'Municipios.zip', mz);
    const MUN = new Map(); await eachLine(mz, (l) => { const c = cols(l); if (c[0]) MUN.set(c[0], title(c[1])); }); fs.rmSync(mz, { force: true });
    // 1) estabelecimentos ativos com o CNAE → gravados em lotes
    const bas = new Set(); let total = 0; let buf = [];
    const flush = async () => { if (!buf.length) return; const part = buf; buf = []; await T.pq(INS + part.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',') + UPD, part.flat()); };
    for (const [i, f] of est.entries()) {
      await step(id, `Estabelecimentos: baixando ${i + 1} de ${est.length}`, total);
      const z = path.join(dir, f); await download(month, f, z);
      await step(id, `Estabelecimentos: lendo ${i + 1} de ${est.length}`, total);
      const pend = [];
      await eachLine(z, (l) => {
        if (!l.includes(CNAE)) return;
        const c = cols(l); if (c.length < 28 || c[5] !== '02') return; // 02 = ativa
        const main = c[11] === CNAE; if (!main && !String(c[12] || '').split(',').includes(CNAE)) return;
        const p1 = phoneOf(c[21], c[22]); const p2 = phoneOf(c[23], c[24]);
        const op = /^\d{8}$/.test(c[10]) ? `${c[10].slice(0, 4)}-${c[10].slice(4, 6)}-${c[10].slice(6, 8)}` : null;
        const fant = title(c[4]).slice(0, 160) || null; const email = emailOf(c[27]);
        bas.add(`${c[0]}`); total++;
        buf.push([`${c[0]}${c[1]}${c[2]}`, `${c[0]}`, main ? 'psicologo' : 'clinica', fant, null, email, email && !ACCT.test(email) ? 1 : 0, p1, p2, [p1, p2].find(isMobile) || null,
          MUN.get(c[20]) || null, /^[A-Z]{2}$/.test(c[19]) ? `${c[19]}` : null, op, month]);
        if (buf.length >= 1000) pend.push(flush());
      });
      await Promise.all(pend); await flush();
      fs.rmSync(z, { force: true });
    }
    // 2) razão social (Empresas) só dos CNPJs encontrados → nome da pessoa
    let rz = [];
    const flushRz = async () => {
      if (!rz.length) return; const part = rz; rz = [];
      const w = part.map(() => 'WHEN ? THEN ?').join(' ');
      await T.pq(`UPDATE dir_leads SET razao = CASE basico ${w} END, person = CASE basico ${w} END WHERE basico IN (${part.map(() => '?').join(',')})`,
        [...part.flatMap((x) => [x[0], x[1]]), ...part.flatMap((x) => [x[0], x[2]]), ...part.map((x) => x[0])]);
    };
    for (const [i, f] of emp.entries()) {
      await step(id, `Empresas: baixando ${i + 1} de ${emp.length}`, total);
      const z = path.join(dir, f); await download(month, f, z);
      await step(id, `Empresas: lendo ${i + 1} de ${emp.length}`, total);
      const pend = [];
      await eachLine(z, (l) => {
        const b = l.slice(1, 9); if (!bas.has(b)) return;
        const razao = String(cols(l)[1] || '').trim();
        rz.push([`${b}`, title(razao.replace(/\b\d{11}\b/g, '')).trim().slice(0, 160) || null, personName(razao)]);
        if (rz.length >= 500) pend.push(flushRz());
      });
      await Promise.all(pend); await flushRz();
      fs.rmSync(z, { force: true });
    }
    // 3) e-mail repetido em 3+ CNPJs = quase sempre do contador; quem saiu da base (fechou) e não foi contatado sai da lista
    await step(id, 'Conferindo e-mails e empresas que fecharam', total);
    await T.pq(`UPDATE dir_leads l JOIN (SELECT email FROM dir_leads WHERE email IS NOT NULL GROUP BY email HAVING COUNT(*) >= 3) d ON d.email = l.email SET l.email_ok = 0`);
    await T.pq("DELETE FROM dir_leads WHERE month <> ? AND status = 'novo'", [month]);
    await syncStatus();
    await T.pq("UPDATE dir_rf_runs SET status = 'concluido', step = ?, found = ?, finished_at = NOW() WHERE id = ?", [`Concluído: ${total} empresas ativas`, total, id]);
  } catch (e) {
    await T.pq("UPDATE dir_rf_runs SET status = 'erro', error = ?, finished_at = NOW() WHERE id = ?", [String(e.message).slice(0, 300), id]).catch(() => {});
    throw e;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Marca como convidado quem já está nos convites (por e-mail)
export async function syncStatus() {
  await migrate();
  await T.pq("UPDATE dir_leads l JOIN dir_invites i ON i.email = l.email SET l.status = 'convidado', l.invite_id = i.id WHERE l.email IS NOT NULL AND l.status = 'novo'").catch(() => {});
}
export async function runs(n = 5) { await migrate(); return T.pq('SELECT * FROM dir_rf_runs ORDER BY id DESC LIMIT ?', [n]); }

// ---------- consulta ----------
export function where(f) {
  const w = ['1=1']; const a = [];
  if (f.uf) { w.push('l.uf = ?'); a.push(f.uf); }
  if (f.city) { w.push('l.city LIKE ?'); a.push(`%${f.city}%`); }
  if (f.kind) { w.push('l.kind = ?'); a.push(f.kind); }
  if (f.st) { w.push('l.status = ?'); a.push(f.st); }
  if (f.email === '1') w.push('l.email_ok = 1');
  if (f.mobile === '1') w.push('l.mobile IS NOT NULL');
  if (f.person === '1') w.push('l.person IS NOT NULL');
  if (/^\d{4}$/.test(f.since || '')) { w.push('l.opened >= ?'); a.push(`${f.since}-01-01`); }
  if (f.q) { w.push('(l.razao LIKE ? OR l.fantasia LIKE ? OR l.person LIKE ? OR l.email LIKE ? OR l.cnpj = ?)'); a.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`, `%${f.q}%`, f.q.replace(/\D/g, '')); }
  return { sql: w.join(' AND '), args: a };
}
const SEL = 'SELECT l.*, i.status inv_status FROM dir_leads l LEFT JOIN dir_invites i ON i.id = l.invite_id';
export async function search(f, { limit = 100, offset = 0 } = {}) {
  await migrate();
  const { sql, args } = where(f);
  const [rows, tot] = await Promise.all([T.pq(`${SEL} WHERE ${sql} ORDER BY l.opened DESC, l.cnpj LIMIT ? OFFSET ?`, [...args, limit, offset]), T.pone(`SELECT COUNT(*) n FROM dir_leads l WHERE ${sql}`, args)]);
  return { rows, total: Number(tot?.n || 0) };
}
export async function summary() {
  await migrate();
  const r = await T.pone(`SELECT COUNT(*) total, SUM(kind = 'psicologo') psi, SUM(email_ok = 1) email, SUM(mobile IS NOT NULL) mobile, SUM(person IS NOT NULL) person,
    SUM(kind = 'psicologo' AND person IS NOT NULL AND email_ok = 1 AND status = 'novo') invitable, SUM(status = 'convidado') invited, MAX(month) month FROM dir_leads`);
  const ufs = await T.pq('SELECT uf, COUNT(*) n FROM dir_leads WHERE uf IS NOT NULL GROUP BY uf ORDER BY n DESC');
  return { ...Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [k, k === 'month' ? v : Number(v || 0)])), ufs };
}
export async function byCnpjs(list) { await migrate(); if (!list.length) return []; return T.pq(`SELECT * FROM dir_leads WHERE cnpj IN (${list.map(() => '?').join(',')})`, list); }
export async function discard(list) { await migrate(); if (!list.length) return 0; return (await T.pq(`UPDATE dir_leads SET status = 'descartado' WHERE cnpj IN (${list.map(() => '?').join(',')})`, list)).affectedRows; }
// convite em massa: só psicologia como atividade principal (clínica com psicologia secundária costuma ser médica/multiprofissional)
export async function invitable(f, max) { const { sql, args } = where({ ...f, st: 'novo' }); return T.pq(`SELECT * FROM dir_leads l WHERE ${sql} AND l.kind = 'psicologo' AND l.person IS NOT NULL AND l.email_ok = 1 ORDER BY l.opened DESC LIMIT ?`, [...args, max]); }
export const fmtPhone = (p) => (!p ? '' : p.length === 11 ? `(${p.slice(0, 2)}) ${p.slice(2, 7)}-${p.slice(7)}` : `(${p.slice(0, 2)}) ${p.slice(2, 6)}-${p.slice(6)}`);
export const fmtCnpj = (c) => String(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

// Recalcula o nome da pessoa a partir da razão social (manutenção, sem baixar a base de novo)
export async function recomputePersons() {
  await migrate(); let n = 0;
  const rows = await T.pq('SELECT cnpj, razao FROM dir_leads');
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500).map((r) => [r.cnpj, r.razao ? personName(r.razao) : null]);
    await T.pq(`UPDATE dir_leads SET person = CASE cnpj ${part.map(() => 'WHEN ? THEN ?').join(' ')} END WHERE cnpj IN (${part.map(() => '?').join(',')})`, [...part.flat(), ...part.map((x) => x[0])]);
    n += part.length;
  }
  return n;
}
