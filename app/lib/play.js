// Brinquedoteca: jogos terapêuticos para crianças, na teleconsulta (sincronizados) ou no consultório (mesma tela).
// Os jogos rodam no navegador (public/brinquedoteca.js); aqui ficam o catálogo com a ficha clínica de cada jogo
// e o registro do que aconteceu no jogo, que vai para a sessão (dado de saúde: cifrado, só quem registrou vê).
import { q, one, getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { FEATURES } from './html.js';

// Módulo ligado por padrão (Configurações → Brinquedoteca para desligar)
export async function isOn() {
  const v = await getSetting('mod_brinquedoteca').catch(() => null);
  const on = v !== '0';
  FEATURES.brinquedoteca = on;
  return on;
}
export async function setOn(on) { await setSetting('mod_brinquedoteca', on ? '1' : '0'); FEATURES.brinquedoteca = !!on; }

export const GROUPS = { emocoes: 'Emoções', regulacao: 'Calma e ansiedade', cognitivo: 'Atenção e memória', vinculo: 'Vínculo e expressão', tabuleiro: 'Jogos em dupla' };
// ficha clínica de cada jogo (o funcionamento está em public/brinquedoteca.js, com o mesmo id)
export const GAMES = [
  { id: 'termometro', emoji: '🌡️', title: 'Termômetro das Emoções', group: 'emocoes', ages: [4, 12], turn: false,
    goal: 'Nomear a emoção do momento e quanto ela está forte.', how: 'Use no começo e no fim da sessão. A criança escolhe a emoção e pinta o termômetro de 1 a 5.',
    observe: 'Mudança entre o começo e o fim da sessão; emoções que se repetem ao longo das semanas.' },
  { id: 'roleta', emoji: '🎡', title: 'Roleta das Emoções', group: 'emocoes', ages: [5, 12], turn: false,
    goal: 'Falar sobre emoções a partir de situações vividas.', how: 'Gire a roleta. Para a emoção sorteada, a criança conta uma vez em que se sentiu assim (ou o que faz o corpo sentir).',
    observe: 'Emoções evitadas ou difíceis de nomear; o que a criança faz quando sente cada uma.' },
  { id: 'perguntas', emoji: '❓', title: 'Cartas de Perguntas', group: 'vinculo', ages: [5, 12], turn: true,
    goal: 'Abrir conversa de forma leve sobre escola, família, amigos e sentimentos.', how: 'Escolha o baralho (ou escreva as suas perguntas). Cada um vira uma carta na sua vez e responde.',
    observe: 'Temas que geram mais conversa ou resistência.' },
  { id: 'preocupacoes', emoji: '📦', title: 'Caixa das Preocupações', group: 'regulacao', ages: [6, 12], turn: false,
    goal: 'Externalizar preocupações e separar o que dá para resolver do que não está sob controle.', how: 'A criança escreve cada preocupação num papel, separa em “posso fazer algo” ou “não depende de mim” e guarda na caixa.',
    observe: 'Quantidade e tipo de preocupação; capacidade de diferenciar o que está sob controle.' },
  { id: 'balao', emoji: '🎈', title: 'Respiração do Balão', group: 'regulacao', ages: [4, 12], turn: false,
    goal: 'Praticar respiração lenta para acalmar o corpo.', how: 'Siga o balão: encher (inspirar), segurar e esvaziar (expirar). Comece com 3 ciclos.',
    observe: 'Facilidade em seguir o ritmo; como a criança diz que o corpo ficou depois.' },
  { id: 'memoria', emoji: '🧠', title: 'Jogo da Memória', group: 'cognitivo', ages: [4, 12], turn: true,
    goal: 'Memória de trabalho visual, atenção e espera da vez.', how: 'Vire duas cartas por vez. Acertou o par, joga de novo. Escolha 8, 12 ou 16 cartas.',
    observe: 'Estratégia, tolerância ao erro e à espera, reação ao perder.' },
  { id: 'sequencia', emoji: '🔆', title: 'Sequência Luminosa', group: 'cognitivo', ages: [4, 11], turn: false,
    goal: 'Memória sequencial e atenção sustentada.', how: 'Observe as formas que acendem e repita na mesma ordem. A cada acerto a sequência cresce.',
    observe: 'Maior sequência alcançada; impulsividade (toques antes da hora).' },
  { id: 'desenho', emoji: '🎨', title: 'Desenhando Juntos', group: 'vinculo', ages: [3, 12], turn: false,
    goal: 'Expressão livre e vínculo pelo desenho compartilhado.', how: 'Terapeuta e criança desenham no mesmo quadro. Sugestões: “desenhe sua família”, “um lugar onde você se sente bem”.',
    observe: 'Temas, cores e elementos do desenho; como a criança divide o espaço.' },
  { id: 'palavra', emoji: '🔤', title: 'Adivinhe a Palavra', group: 'cognitivo', ages: [6, 12], turn: false,
    goal: 'Vocabulário, raciocínio e tolerância à frustração.', how: 'Descubra a palavra secreta letra por letra antes de estourar os balões. A palavra pode ser sorteada ou escrita pelo terapeuta.',
    observe: 'Estratégia de escolha das letras; reação aos erros.' },
  { id: 'quatro', emoji: '🔴', title: 'Quatro em Linha', group: 'tabuleiro', ages: [6, 12], turn: true,
    goal: 'Planejamento, antecipação e respeito às regras e à vez.', how: 'Cada um solta uma peça por vez numa coluna. Vence quem alinhar quatro (em pé, deitado ou na diagonal).',
    observe: 'Planejamento, controle inibitório, como lida com ganhar e perder.' },
  { id: 'damas', emoji: '⚪', title: 'Damas', group: 'tabuleiro', ages: [6, 12], turn: true,
    goal: 'Raciocínio estratégico, atenção e espera da vez.', how: 'Mova na diagonal, capture pulando a peça do outro e vire dama ao chegar na última linha.',
    observe: 'Planejamento, tolerância à frustração, respeito às regras.' },
];
// catálogo para o navegador (com o nome do grupo)
export const catalog = () => GAMES.map((g) => ({ ...g, groupLabel: GROUPS[g.group] }));
export const byId = Object.fromEntries(GAMES.map((g) => [g.id, g]));

let ready = false;
async function ensure() {
  if (ready) return;
  await q(`CREATE TABLE IF NOT EXISTS play_logs (
    id INT AUTO_INCREMENT PRIMARY KEY, patient_id INT NOT NULL, appointment_id INT NULL, user_id INT NOT NULL,
    game VARCHAR(30) NOT NULL, mode VARCHAR(12) NOT NULL DEFAULT 'online', summary_enc TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (patient_id, created_at), INDEX (appointment_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  ready = true;
}
const dec = (r) => ({ ...r, summary: (() => { try { return decrypt(r.summary_enc); } catch { return ''; } })(), g: byId[r.game] || { title: r.game, emoji: '🎲' } });

export async function log({ patientId, apptId = null, userId, game, mode = 'online', summary }) {
  await ensure();
  if (!byId[game]) throw new Error('Jogo desconhecido.');
  const text = String(summary || '').replace(/\r/g, '').trim().slice(0, 4000);
  if (!text) throw new Error('Nada para registrar.');
  const r = await q('INSERT INTO play_logs (patient_id, appointment_id, user_id, game, mode, summary_enc) VALUES (?, ?, ?, ?, ?, ?)',
    [patientId, apptId || null, userId, game, mode === 'presencial' ? 'presencial' : 'online', encrypt(text)]);
  return r.insertId;
}
// Registros de quem está vendo (o registro é do profissional que jogou)
export async function forSession(userId, patientId, apptId = null, limit = 12) {
  await ensure();
  const rows = apptId
    ? await q('SELECT * FROM play_logs WHERE user_id = ? AND patient_id = ? AND (appointment_id = ? OR DATE(created_at) = CURDATE()) ORDER BY id DESC LIMIT ?', [userId, patientId, apptId, limit])
    : await q('SELECT * FROM play_logs WHERE user_id = ? AND patient_id = ? AND DATE(created_at) = CURDATE() ORDER BY id DESC LIMIT ?', [userId, patientId, limit]);
  return rows.map(dec);
}
export async function history(userId, patientId, limit = 30) {
  await ensure();
  return (await q('SELECT * FROM play_logs WHERE user_id = ? AND patient_id = ? ORDER BY id DESC LIMIT ?', [userId, patientId, limit])).map(dec);
}
export async function remove(userId, id) { await ensure(); await q('DELETE FROM play_logs WHERE id = ? AND user_id = ?', [id, userId]); }
export const ownerOfAppt = (apptId) => one('SELECT a.id, a.patient_id, p.owner_id FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?', [apptId]);
