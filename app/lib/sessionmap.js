// Mapa mental da sessão: organiza visualmente o registro (evolução) em ramos — queixas, emoções, pensamentos,
// comportamentos, relações, recursos, intervenções, combinados e pontos de atenção.
// Só o autor do registro vê e edita (mesma regra do prontuário). Guardado cifrado.
// Com IA (opcional): só com a autorização de IA do paciente; o texto vai sem nome, CPF, telefone e com nomes de
// terceiros trocados por “Pessoa 1, 2…” (destrocados só na tela). A IA organiza o que foi escrito: não diagnostica.
import { q, one } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import * as PsyDocs from './psydocs.js';

// Todos os ramos possíveis: [chave, nome, cor, o que a IA põe ali]. Cada abordagem usa uma seleção deles.
export const TYPES = [
  ['queixas', 'Queixas e situações', '#E07A5F', 'queixas e situações relatadas'], ['emocoes', 'Emoções', '#D1495B', 'emoções e sentimentos'],
  ['pensamentos', 'Pensamentos e crenças', '#8065E8', 'pensamentos e crenças'], ['comportamentos', 'Comportamentos', '#3D7FD9', 'comportamentos'],
  ['relacoes', 'Pessoas e relações', '#C98A1B', 'pessoas e relações'], ['recursos', 'Recursos e forças', '#17915A', 'recursos e forças'],
  ['intervencoes', 'Intervenções', '#04857E', 'intervenções e técnicas usadas na sessão'], ['combinados', 'Combinados e tarefas', '#5B6472', 'tarefas, combinados e próximos passos'],
  ['atencao', 'Pontos de atenção', '#B42318', 'pontos de atenção e risco'],
  // TCC
  ['situacoes', 'Situações-gatilho', '#E07A5F', 'situações que dispararam as reações'], ['automaticos', 'Pensamentos automáticos', '#8065E8', 'pensamentos automáticos relatados'],
  ['crencas', 'Crenças', '#5A3FC0', 'crenças centrais e intermediárias, só se escritas no registro'], ['fisicas', 'Reações físicas', '#C2577A', 'reações físicas e sintomas corporais'],
  ['distorcoes', 'Distorções cognitivas', '#7A5BB5', 'distorções cognitivas, só se a(o) psicóloga(o) as nomeou no registro'],
  // ACT
  ['valores', 'Valores', '#17915A', 'valores e o que importa para o paciente'], ['acao', 'Ação comprometida', '#3D7FD9', 'ações comprometidas com valores'],
  ['fusao', 'Fusão cognitiva', '#8065E8', 'pensamentos com os quais o paciente está fundido'], ['esquiva', 'Esquiva experiencial', '#E07A5F', 'tentativas de evitar ou controlar experiências internas'],
  ['aceitacao', 'Aceitação e abertura', '#0F9DB3', 'movimentos de aceitação e abertura'], ['presente', 'Contato com o presente', '#C98A1B', 'contato com o momento presente'],
  ['eu_contexto', 'Eu como contexto', '#5B8DB8', 'perspectiva de si como contexto, se escrita'],
  // Psicodinâmica
  ['afetos', 'Afetos', '#D1495B', 'afetos que apareceram'], ['associacoes', 'Sonhos, lapsos e associações', '#8065E8', 'sonhos, lapsos e associações trazidos'],
  ['historia', 'História e vínculos primários', '#C98A1B', 'história de vida e vínculos primários'], ['repeticoes', 'Repetições', '#E07A5F', 'repetições e padrões que se repetem'],
  ['defesas', 'Defesas', '#5A3FC0', 'mecanismos de defesa, só se a(o) psicóloga(o) os nomeou no registro'], ['transferencia', 'Transferência e contratransferência', '#3D7FD9', 'transferência e contratransferência, só se escritas'],
  // Sistêmica
  ['vinculos', 'Pessoas e vínculos', '#C98A1B', 'pessoas do sistema familiar e social e os vínculos'], ['interacoes', 'Padrões de interação', '#3D7FD9', 'padrões de interação e ciclos entre as pessoas'],
  ['papeis', 'Papéis e regras', '#8065E8', 'papéis, regras e lealdades do sistema'], ['ciclo', 'Momento do ciclo de vida', '#0F9DB3', 'momento do ciclo de vida familiar e transições'],
  // Humanista / centrada na pessoa
  ['experiencia', 'Experiência relatada', '#E07A5F', 'experiências relatadas pelo paciente'], ['significados', 'Significados', '#8065E8', 'significados que o paciente atribui'],
  ['necessidades', 'Necessidades', '#3D7FD9', 'necessidades expressas'], ['autoconceito', 'Autoconceito', '#C2577A', 'como o paciente se percebe'],
];
const T = Object.fromEntries(TYPES.map((t) => [t[0], t]));
// Abordagens: os ramos de cada uma (todas terminam em combinados e pontos de atenção)
export const MODELS = {
  geral: { label: 'Geral', keys: ['queixas', 'emocoes', 'pensamentos', 'comportamentos', 'relacoes', 'recursos', 'intervencoes', 'combinados', 'atencao'] },
  tcc: { label: 'TCC', keys: ['situacoes', 'automaticos', 'crencas', 'emocoes', 'fisicas', 'comportamentos', 'distorcoes', 'recursos', 'intervencoes', 'combinados', 'atencao'] },
  act: { label: 'ACT', keys: ['valores', 'acao', 'fusao', 'esquiva', 'aceitacao', 'presente', 'eu_contexto', 'intervencoes', 'combinados', 'atencao'] },
  psicodinamica: { label: 'Psicodinâmica / psicanalítica', keys: ['queixas', 'afetos', 'associacoes', 'historia', 'repeticoes', 'defesas', 'transferencia', 'intervencoes', 'combinados', 'atencao'] },
  sistemica: { label: 'Sistêmica', keys: ['queixas', 'vinculos', 'interacoes', 'papeis', 'ciclo', 'recursos', 'intervencoes', 'combinados', 'atencao'] },
  humanista: { label: 'Humanista / centrada na pessoa', keys: ['experiencia', 'emocoes', 'significados', 'necessidades', 'autoconceito', 'recursos', 'intervencoes', 'combinados', 'atencao'] },
};
export const modelOf = (k) => (MODELS[k] ? k : 'geral');
export const typesOf = (model) => MODELS[modelOf(model)].keys.map((k) => ({ k, l: T[k][1], c: T[k][2] }));

let ok = false;
async function migrate() {
  if (ok) return;
  await q(`CREATE TABLE IF NOT EXISTS record_maps (id INT AUTO_INCREMENT PRIMARY KEY, record_id INT NOT NULL, patient_id INT NOT NULL, author_id INT NOT NULL,
    map_enc MEDIUMTEXT NOT NULL, source VARCHAR(8) NOT NULL DEFAULT 'manual', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY (record_id), INDEX (patient_id, author_id)) ENGINE=InnoDB`);
  ok = true;
}

// Mapa vazio (para montar à mão)
export const blank = (center = '', model = 'geral') => ({ center: center || 'Tema da sessão', model: modelOf(model), branches: MODELS[modelOf(model)].keys.map((k) => ({ type: k, items: [] })) });
// Limpa e valida o que vem do navegador ou da IA
export function clean(m) {
  const cut = (s, n) => String(s ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, n);
  const model = modelOf(m?.model);
  const out = { center: cut(m?.center, 120) || 'Tema da sessão', model, branches: [] };
  const by = new Map((Array.isArray(m?.branches) ? m.branches : []).map((b) => [b?.type, b]));
  for (const k of MODELS[model].keys) {
    const b = by.get(k);
    const items = (Array.isArray(b?.items) ? b.items : []).map((it) => ({ t: cut(it?.t ?? it?.texto, 160), q: cut(it?.q ?? it?.trecho, 300) })).filter((it) => it.t).slice(0, 12);
    out.branches.push({ type: k, items });
  }
  return out;
}
export async function get(recordId, authorId) {
  await migrate();
  const r = await one('SELECT * FROM record_maps WHERE record_id = ? AND author_id = ?', [recordId, authorId]);
  if (!r) return null;
  try { return { ...clean(JSON.parse(decrypt(r.map_enc))), source: r.source, updated_at: r.updated_at }; } catch { return null; }
}
export async function save(rec, authorId, map, source = 'manual') {
  await migrate();
  const m = clean(map);
  await q(`INSERT INTO record_maps (record_id, patient_id, author_id, map_enc, source) VALUES (?,?,?,?,?)
    ON DUPLICATE KEY UPDATE map_enc = VALUES(map_enc), source = IF(VALUES(source) = 'ia', 'ia', source)`, [rec.id, rec.patient_id, authorId, encrypt(JSON.stringify(m)), source]);
  return m;
}
// Abordagem usada no último mapa deste profissional (para já vir escolhida)
export async function lastModel(authorId) {
  await migrate();
  const r = await one('SELECT map_enc FROM record_maps WHERE author_id = ? ORDER BY updated_at DESC LIMIT 1', [authorId]);
  try { return r ? modelOf(JSON.parse(decrypt(r.map_enc)).model) : 'geral'; } catch { return 'geral'; }
}
export async function remove(recordId, authorId) { await migrate(); await q('DELETE FROM record_maps WHERE record_id = ? AND author_id = ?', [recordId, authorId]); }
// Registros deste profissional que já têm mapa (para a linha do tempo)
export async function idsFor(patientId, authorId) { await migrate(); return new Set((await q('SELECT record_id FROM record_maps WHERE patient_id = ? AND author_id = ?', [patientId, authorId])).map((r) => r.record_id)); }

// ---------- nomes de terceiros → “Pessoa N” (e de volta) ----------
const STOP = new Set('A O As Os E Um Uma De Da Do Das Dos Em No Na Nos Nas Para Por Com Sem Que Se Ele Ela Eles Elas Eu Você Voce Nós Nos Isso Esse Essa Este Esta Ao À Mas Quando Como Também Tambem Já Ja Não Nao Sim Hoje Ontem Amanhã Amanha Depois Antes Sessão Sessao Paciente Psicóloga Psicologa Psicólogo Psicologo Terapia Deus Brasil Natal Páscoa Pascoa Janeiro Fevereiro Março Marco Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro Segunda Terça Terca Quarta Quinta Sexta Sábado Sabado Domingo TCC ACT CID DSM CFP CVV SAMU UBS CAPS SUS WhatsApp Instagram Google Covid Relata Refere Traz Trouxe Apresenta Apresentou Demonstra Demonstrou Foi Foram Houve Há Ha Após Apos Durante Sobre Entre Mãe Mae Pai Irmã Irma Irmão Irmao Filho Filha Esposa Esposo Marido Namorado Namorada Chefe Avó Avo Avô Tia Tio Amiga Amigo Demanda Registro Anamnese Evolução Evolucao Muito Muita Pouco Pouca Nada Nunca Sempre Raramente Frequentemente Bastante Nenhum Nenhuma Algum Alguma Outro Outra Todos Todas Tudo Talvez Às As Sobre Sim Não Moderado Moderada Leve Grave Às vezes'.split(' ').map((w) => w.toLowerCase()));
export function maskPeople(text) {
  const map = new Map(); let n = 0;
  // nome = palavra com maiúscula no MEIO da frase (não no início, nem depois de “:”, nem no começo da linha)
  const out = String(text || '').replace(/([^.!?:\n\s"“(][ \t])([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{2,}(?:\s(?:d[aeo]s?\s)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{2,})*)/g, (all, pre, name) => {
    const first = name.split(/\s/)[0];
    if (STOP.has(first.toLowerCase())) return all;
    if (!map.has(name)) map.set(name, `Pessoa ${++n}`);
    return pre + map.get(name);
  });
  return { text: out, back: [...map.entries()].map(([nm, tag]) => [tag, nm]) };
}
function unmask(s, back, first) {
  let t = String(s || '');
  for (const [tag, nm] of back.sort((a, b) => b[0].length - a[0].length)) t = t.split(tag).join(nm);
  return t.replace(/\{paciente\}/g, first);
}

const system = (model) => {
  const M = MODELS[modelOf(model)];
  const ramos = M.keys.map((k) => `${k} (${T[k][3]})`).join(', ');
  return `Você ajuda psicólogas e psicólogos no Brasil a visualizar o registro de uma sessão como um mapa mental${model !== 'geral' ? `, com os ramos da abordagem ${M.label}` : ''}.
Você recebe o registro (evolução) escrito pela(o) psicóloga(o), sem identificação. Organize SOMENTE o que está escrito nele, nos ramos:
${ramos}.
Regras:
- Nunca invente, interprete além do texto, diagnostique ou sugira CID, hipótese ou conduta. Não atribua conceitos teóricos que a(o) psicóloga(o) não escreveu.
- Cada item: frase curta (até 8 palavras), em português, e o trecho do registro de onde veio (citação curta e literal).
- Refira-se ao paciente como {paciente}. Mantenha “Pessoa 1”, “Pessoa 2”… exatamente como estão; para outras pessoas, use a relação (mãe, chefe…).
- Ramo sem conteúdo: lista vazia. No máximo 6 itens por ramo.
- "centro": o tema principal da sessão em até 6 palavras.
Responda só com um JSON válido, sem nada antes ou depois:
{"centro": "...", "ramos": {${M.keys.map((k) => `"${k}": [{"texto": "...", "trecho": "..."}]`).join(', ')}}}`;
};

// Gera o mapa com IA a partir do registro (o profissional revisa e salva)
export async function generate(rec, patient, userId, model = 'geral') {
  model = modelOf(model);
  const src = [rec.demand ? `Demanda trazida: ${rec.demand}` : '', rec.text || ''].filter(Boolean).join('\n\n').trim();
  if (src.length < 40) return { ok: false, error: 'O registro é curto demais para montar o mapa. Escreva a evolução primeiro (ou monte o mapa à mão).' };
  const doc = await PsyDocs.aiConfig();
  const k = await PsyDocs.aiKeyFor(doc, userId);
  if (k.error) return { ok: false, error: k.error };
  const masked = maskPeople(PsyDocs.pseudonymize(src, patient));
  const w = await PsyDocs.aiWrite(k, system(model), `Registro da sessão (sem identificação):\n"""\n${masked.text.slice(0, 20000)}\n"""`, { effort: 'low' });
  if (w.model) await PsyDocs.logUse(userId, k, 'mapa', w.model, w.inTok, w.outTok, w.cost);
  if (!w.ok) return { ok: false, error: w.refusal ? 'A IA não conseguiu montar este mapa. Monte à mão a partir do registro.' : w.error };
  let j;
  try { j = JSON.parse(w.text.slice(w.text.indexOf('{'), w.text.lastIndexOf('}') + 1)); } catch { return { ok: false, error: 'A IA não devolveu o mapa no formato esperado. Tente de novo.' }; }
  const first = String(patient.social_name || patient.name || 'paciente').trim().split(/\s+/)[0];
  const un = (s) => unmask(s, masked.back, first);
  const map = { center: un(j.centro), model, branches: MODELS[model].keys.map((k2) => ({ type: k2, items: (j.ramos?.[k2] || []).map((it) => ({ t: un(it.texto), q: un(it.trecho) })) })) };
  return { ok: true, map: clean(map), cost: w.cost || 0 };
}
