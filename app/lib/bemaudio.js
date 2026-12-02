// Bem-Estar Mental · artigos em áudio (voz neural gerada na própria VPS, sem custo por uso; a voz é escolhida no Painel)
// e vinhetas de publicidade (Mentez para profissionais, portal para pacientes) lidas pela mesma voz.
// O artigo é enviado ao serviço de voz parágrafo por parágrafo; os trechos em MP3 (CBR, sem cabeçalhos) são emendados
// e o tempo de início de cada parágrafo fica guardado para o player destacar o trecho que está sendo lido.
import crypto from 'node:crypto';
import * as T from './tenancy.js';

// vozes do serviço (infra/tts/server.py). Piper: nativas do português do Brasil. Kokoro: mais expressivas, mas com sotaque estrangeiro.
export const VOICES = [
  ['piper:faber', 'Faber', 'masculina, português do Brasil (nativa)'],
  ['piper:cadu', 'Cadu', 'masculina, português do Brasil (nativa)'],
  ['piper:jeff', 'Jeff', 'masculina, português do Brasil (nativa)'],
  ['pm_alex', 'Alex', 'masculina, sotaque estrangeiro (voz antiga)'],
  ['pf_dora', 'Dora', 'feminina, sotaque estrangeiro'],
];
export const DEFAULT_VOICE = 'piper:faber';
export let VOICE = DEFAULT_VOICE;
export let VOICE_NAME = 'Faber';
export const voiceName = (v) => (VOICES.find((x) => x[0] === v) || [0, v])[1];
const setVoice = (v) => { const x = VOICES.find((y) => y[0] === v) || VOICES[0]; VOICE = x[0]; VOICE_NAME = x[1]; };
const TTS = () => String(process.env.MENTEZ_TTS_URL || 'http://tts:8000').replace(/\/+$/, '');
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');

export async function migrate() {
  await T.pq(`CREATE TABLE IF NOT EXISTS bem_audio (post_id INT PRIMARY KEY, hash CHAR(40) NOT NULL, mp3 MEDIUMBLOB NOT NULL, duration DECIMAL(8,2) NOT NULL,
    timings TEXT NOT NULL, voice VARCHAR(20) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`);
  await T.pq(`CREATE TABLE IF NOT EXISTS bem_spots (id INT AUTO_INCREMENT PRIMARY KEY, audience VARCHAR(12) NOT NULL DEFAULT 'paciente', name VARCHAR(80) NOT NULL,
    speech VARCHAR(600) NOT NULL, title VARCHAR(120) NOT NULL, body VARCHAR(300) NULL, cta VARCHAR(40) NOT NULL, url VARCHAR(300) NOT NULL,
    weight TINYINT NOT NULL DEFAULT 1, active TINYINT(1) NOT NULL DEFAULT 1, mp3 MEDIUMBLOB NULL, mp3_hash CHAR(40) NULL, duration DECIMAL(6,2) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await T.pq(`CREATE TABLE IF NOT EXISTS bem_spot_stats (day DATE NOT NULL, spot_id INT NOT NULL, kind VARCHAR(6) NOT NULL, n INT NOT NULL DEFAULT 0,
    PRIMARY KEY (day, spot_id, kind)) ENGINE=InnoDB`);
  if (!(await T.pone('SELECT id FROM bem_spots LIMIT 1'))) for (const s of DEFAULT_SPOTS) await saveSpot(0, s);
}

// mensagens iniciais (editáveis no Painel → Bem-Estar Mental → Publicidade)
const DEFAULT_SPOTS = [
  { audience: 'paciente', name: 'Portal · encontrar psicólogo', speech: 'Procurando um psicólogo? No Bem-Estar Mental você encontra profissionais com CRP conferido, atendimento on-line ou perto de você, e agenda direto, sem complicação.', title: 'Encontre um psicólogo', body: 'Profissionais com CRP conferido, on-line ou perto de você. Agende direto.', cta: 'Buscar psicólogos', url: '/psicologos', weight: 3 },
  { audience: 'paciente', name: 'Portal · on-line', speech: 'Sabia que a terapia on-line funciona tão bem quanto a presencial para muita gente? No Bem-Estar Mental você encontra psicólogos que atendem por vídeo, de onde você estiver.', title: 'Terapia on-line', body: 'Psicólogos que atendem por vídeo, de onde você estiver.', cta: 'Ver quem atende on-line', url: '/psicologos/online', weight: 2 },
  { audience: 'profissional', name: 'Mentez · sistema', speech: 'Você é psicólogo ou psicóloga? Com a Mentez, sua agenda, o prontuário e a teleconsulta ficam num só lugar, com lembretes automáticos no WhatsApp. Conheça em mentez ponto com ponto bê erre.', title: 'Para psicólogos: Mentez', body: 'Agenda, prontuário, teleconsulta e lembretes no WhatsApp num só lugar.', cta: 'Conhecer a Mentez', url: 'https://mentez.com.br', weight: 2 },
  { audience: 'profissional', name: 'Portal · perfil grátis', speech: 'Você é psicólogo? Crie seu perfil grátis no Bem-Estar Mental e seja encontrado por quem procura ajuda. Sem comissão sobre as sessões.', title: 'Psicólogo? Crie seu perfil grátis', body: 'Seja encontrado por quem procura ajuda. Sem comissão.', cta: 'Criar perfil grátis', url: '/para-profissionais', weight: 2 },
  { audience: 'crise', name: 'Apoio em crise (CVV)', speech: 'Se você está passando por um momento muito difícil, você não precisa enfrentar isso sozinho. Ligue cento e oitenta e oito, o CVV, de graça e a qualquer hora, ou cento e noventa e dois, o SAMU.', title: 'Precisa de ajuda agora?', body: 'Ligue 188 (CVV, 24 horas, gratuito) ou 192 (SAMU).', cta: 'Ligar para o CVV', url: 'tel:188', weight: 1 },
];
export const AUDIENCES = { paciente: 'Quem procura ajuda (portal)', profissional: 'Profissionais (Mentez e perfil)', crise: 'Apoio em crise (no lugar dos anúncios)' };

// ---------- texto do artigo em trechos (mesma ordem dos blocos do Markdown na página) ----------
// ---------- pronúncia: palavras estrangeiras escritas "como se fala" (só no áudio; o texto da página não muda) ----------
export const PRON_DEFAULT = [
  ['on-line', 'onláine'], ['online', 'onláine'], ['off-line', 'ofláine'], ['offline', 'ofláine'], ['burnout', 'bârnaut'], ['mindfulness', 'máindfulness'],
  ['coach', 'côutch'], ['coaching', 'côutching'], ['feedback', 'fídbéck'], ['home office', 'rôum ófis'], ['podcast', 'pódquést'], ['app', 'ép'], ['apps', 'éps'],
  ['WhatsApp', 'uótsap'], ['e-mail', 'imêil'], ['email', 'imêil'], ['site', 'sáite'], ['sites', 'sáites'], ['link', 'linque'], ['check-up', 'chéquap'],
  ['gaslighting', 'guésláiting'], ['ghosting', 'gôusting'], ['bullying', 'búlin'], ['cyberbullying', 'sáiber búlin'], ['self-care', 'sélf quér'],
  ['workaholic', 'uorcarólic'], ['stalker', 'stóquer'], ['crush', 'crâsh'], ['match', 'métch'], ['delivery', 'delíveri'], ['smartphone', 'smartfôun'],
  ['games', 'guêimes'], ['game', 'guêime'], ['gamer', 'guêimer'], ['playlist', 'plêilist'], ['insight', 'insáit'], ['insights', 'insáits'], ['timing', 'táiming'],
  ['performance', 'perfórmance'], ['networking', 'nétuorquing'], ['startup', 'startâp'], ['TDAH', 'tê dê á agá'], ['TCC', 'tê cê cê'], ['TOC', 'tóque'],
  ['TEA', 'tê é á'], ['CRP', 'cê erre pê'], ['CFP', 'cê éfe pê'], ['CVV', 'cê vê vê'], ['SAMU', 'sâmu'], ['SUS', 'sus'], ['ACT', 'á cê tê'], ['EMDR', 'é eme dê erre'],
];
let PRON = { at: 0, list: PRON_DEFAULT };
export async function loadPron(force = false) {
  if (!force && Date.now() - PRON.at < 60e3) return PRON.list;
  try {
    const r = await T.pone("SELECT v FROM platform_settings WHERE k = 'bem_pron'"); PRON = { at: Date.now(), list: r?.v ? JSON.parse(r.v) : PRON_DEFAULT };
    const v = await T.pone("SELECT v FROM platform_settings WHERE k = 'bem_voice'"); setVoice(v?.v || DEFAULT_VOICE);
  } catch { PRON.at = Date.now(); }
  return PRON.list;
}
// troca a voz: todos os áudios (artigos e vinhetas) são refeitos na fila, um por vez
export async function saveVoice(v) {
  if (!VOICES.some((x) => x[0] === v)) throw new Error('Voz desconhecida.');
  await T.pq("INSERT INTO platform_settings (k, v) VALUES ('bem_voice', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [v]);
  await loadPron(true); return VOICE_NAME;
}
export async function savePron(text) {
  const list = String(text || '').split('\n').map((l) => l.split('=').map((x) => x.trim())).filter((x) => x.length === 2 && x[0] && x[1] && x[0].length <= 40 && x[1].length <= 60).slice(0, 400);
  await T.pq("INSERT INTO platform_settings (k, v) VALUES ('bem_pron', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [JSON.stringify(list)]);
  await loadPron(true); return list.length;
}
const escRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// troca as palavras inteiras (sem diferenciar maiúsculas) pela grafia de pronúncia; as mais longas primeiro ("home office" antes de "office")
export function speak(text) {
  let t = String(text || '');
  for (const [w, say] of [...PRON.list].sort((a, b) => b[0].length - a[0].length)) {
    t = t.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escRe(w)}(?=$|[^\\p{L}\\p{N}])`, 'giu'), `$1${say}`);
  }
  return t;
}
const plain = (s) => String(s || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1$2').replace(/\s+/g, ' ').trim();
export function segments(post) {
  const out = [{ text: `${plain(post.title)}.`, pause: 0.8 }];
  let para = [];
  const flush = () => { if (para.length) { out.push({ text: plain(para.join(' ')), pause: 0.45 }); para = []; } };
  for (const raw of String(post.body || '').replace(/\r/g, '').split('\n')) {
    const l = raw.trim(); let m;
    if (!l) { flush(); continue; }
    if ((m = /^#{1,4}\s+(.+)$/.exec(l))) { flush(); out.push({ text: `${plain(m[1]).replace(/[.:]?$/, '.')}`, pause: 0.7 }); continue; }
    if ((m = /^>\s?(.+)$/.exec(l))) { flush(); out.push({ text: plain(m[1]), pause: 0.45 }); continue; }
    if ((m = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(l))) { flush(); out.push({ text: `${plain(m[1]).replace(/[^.!?:;]$/, '$&.')}`, pause: 0.3 }); continue; }
    para.push(l);
  }
  flush();
  return out.filter((s) => s.text.replace(/[.\s]/g, '')).map((s) => ({ ...s, text: speak(s.text) }));
}
const postHash = (post) => sha(`${VOICE}|v2|${segments(post).map((x) => x.text).join('|')}`); // muda se o texto falado mudar (inclusive a pronúncia)

// ---------- serviço de voz ----------
export async function ttsUp() {
  try { const r = await fetch(`${TTS()}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; }
}
// o serviço lista as vozes que tem (um serviço antigo, sem a lista, não recebe pedidos de vozes que não conhece)
export async function voiceUp(voice) {
  try { const r = await fetch(`${TTS()}/voices`, { signal: AbortSignal.timeout(4000) }); return r.ok && (await r.json()).includes(voice); } catch { return false; }
}
async function synth(text, pause = 0.35, voice = VOICE) {
  let last = null;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${TTS()}/synth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice, pause }), signal: AbortSignal.timeout(10 * 60e3) });
      if (!r.ok) throw new Error(`serviço de voz: ${r.status} ${(await r.text()).slice(0, 120)}`);
      return { mp3: Buffer.from(await r.arrayBuffer()), duration: Number(r.headers.get('x-duration')) || 0 };
    } catch (e) { last = e; await new Promise((ok) => setTimeout(ok, 3000 * (i + 1))); }
  }
  throw last;
}

// prévia para o Painel (testar a pronúncia antes de salvar)
export async function preview(text, voice) { await loadPron(); return synth(speak(String(text || '').slice(0, 400)), 0.2, VOICES.some((x) => x[0] === voice) ? voice : VOICE); }

// ---------- áudio dos artigos ----------
export const audioOf = (postId) => T.pone('SELECT post_id, hash, duration, timings, voice, created_at FROM bem_audio WHERE post_id = ?', [postId]);
export const audioData = (postId) => T.pone('SELECT mp3, hash FROM bem_audio WHERE post_id = ?', [postId]);
// depois de trocar a voz, o áudio na voz anterior continua no ar até o novo ficar pronto
export async function audioFresh(post) { await loadPron(); const a = await audioOf(post.id); return a && (a.hash === postHash(post) || a.voice !== VOICE) ? a : null; }
export async function removeAudio(postId) { await T.pq('DELETE FROM bem_audio WHERE post_id = ?', [postId]); }
export async function generatePost(postId) {
  await loadPron();
  const post = await T.pone('SELECT id, title, body FROM bem_posts WHERE id = ?', [postId]);
  if (!post?.body) return false;
  const segs = segments(post); const bufs = []; const timings = []; let t = 0;
  for (const s of segs) { const r = await synth(s.text, s.pause); timings.push(Math.round(t * 100) / 100); bufs.push(r.mp3); t += r.duration; }
  await T.pq('REPLACE INTO bem_audio (post_id, hash, mp3, duration, timings, voice) VALUES (?,?,?,?,?,?)', [post.id, postHash(post), Buffer.concat(bufs), Math.round(t * 100) / 100, JSON.stringify(timings), VOICE]);
  return true;
}

// ---------- vinhetas ----------
export const spots = async () => { await loadPron(); return T.pq('SELECT id, audience, name, speech, title, body, cta, url, weight, active, duration, mp3_hash, updated_at FROM bem_spots ORDER BY audience, id'); };
export const spotById = (id) => T.pone('SELECT id, audience, name, speech, title, body, cta, url, weight, active, duration, mp3_hash FROM bem_spots WHERE id = ?', [id]);
export const spotAudio = (id) => T.pone('SELECT mp3, mp3_hash hash FROM bem_spots WHERE id = ? AND mp3 IS NOT NULL', [id]);
const spotHash = (s) => sha(`${VOICE}|v2|${speak(s.speech)}`);
const str = (v, n) => String(v ?? '').trim().slice(0, n);
export async function saveSpot(id, b) {
  const v = { audience: AUDIENCES[b.audience] ? b.audience : 'paciente', name: str(b.name, 80), speech: str(b.speech, 600), title: str(b.title, 120), body: str(b.body, 300) || null, cta: str(b.cta, 40), url: str(b.url, 300), weight: Math.max(0, Math.min(9, Number(b.weight) || 1)), active: b.active === undefined || b.active === true || b.active === '1' ? 1 : 0 };
  if (!v.name || !v.speech || !v.title || !v.cta || !v.url) throw new Error('Preencha nome, texto falado, título, botão e link.');
  if (!/^(https:\/\/|\/|tel:|mailto:)/.test(v.url)) throw new Error('O link precisa começar com https://, / (página do portal) ou tel:.');
  if (id) await T.pq('UPDATE bem_spots SET audience = ?, name = ?, speech = ?, title = ?, body = ?, cta = ?, url = ?, weight = ?, active = ? WHERE id = ?', [...Object.values(v), id]);
  else id = (await T.pq('INSERT INTO bem_spots (audience, name, speech, title, body, cta, url, weight, active) VALUES (?,?,?,?,?,?,?,?,?)', Object.values(v))).insertId;
  return id;
}
export const removeSpot = (id) => T.pq('DELETE FROM bem_spots WHERE id = ?', [id]);
async function generateSpot(s) {
  const r = await synth(speak(s.speech), 0.4);
  await T.pq('UPDATE bem_spots SET mp3 = ?, mp3_hash = ?, duration = ? WHERE id = ?', [r.mp3, spotHash(s), Math.round(r.duration * 100) / 100, s.id]);
}
export const spotReady = (s) => s.mp3_hash && s.mp3_hash === spotHash(s);

// artigos sobre crise, suicídio ou autolesão: sem anúncios (no lugar, a mensagem de apoio do CVV)
export const sensitive = (post) => /suic|autoles|automutil|se machucar|tirar a pr[oó]pria vida|ideia[s]? de morte|crise/i.test(`${post.title} ${post.keyword || ''}`);
const pickWeighted = (list) => { const tot = list.reduce((a, s) => a + s.weight, 0); let r = Math.random() * tot; for (const s of list) { r -= s.weight; if (r < 0) return s; } return list[0]; };
// vinheta do início e do fim (públicos diferentes quando possível) e o cartão do meio do artigo
export async function placementFor(post) {
  await loadPron();
  const all = (await spots()).filter((s) => s.active && s.weight > 0);
  if (sensitive(post)) { const c = all.find((s) => s.audience === 'crise'); return { start: null, end: c && spotReady(c) ? c : null, card: c || null, crisis: true }; }
  const ads = all.filter((s) => s.audience !== 'crise');
  const ready = ads.filter(spotReady);
  const start = ready.length ? pickWeighted(ready) : null;
  const rest = ready.filter((s) => start && s.audience !== start.audience);
  const end = rest.length ? pickWeighted(rest) : null;
  const cardPool = ads.filter((s) => !start || s.id !== start.id);
  return { start, end, card: cardPool.length ? pickWeighted(cardPool) : null, crisis: false };
}
export async function spotStat(id, kind) {
  if (!['view', 'play', 'click', 'skip'].includes(kind) || !(Number(id) > 0)) return;
  const day = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  await T.pq('INSERT INTO bem_spot_stats (day, spot_id, kind, n) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE n = n + 1', [day, Number(id), kind]).catch(() => {});
}
export async function spotStats(days = 30) {
  const rows = await T.pq('SELECT spot_id, kind, SUM(n) n FROM bem_spot_stats WHERE day >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY spot_id, kind', [days]);
  const out = {}; for (const r of rows) (out[r.spot_id] ||= { view: 0, play: 0, click: 0, skip: 0 })[r.kind] = Number(r.n);
  return out;
}

// ---------- fila (um áudio de cada vez, em segundo plano) ----------
export const queue = { busy: false, current: '', error: '', done: 0 };
export async function pending() {
  await loadPron();
  const posts = await T.pq("SELECT p.id, p.title, p.body, a.hash FROM bem_posts p LEFT JOIN bem_audio a ON a.post_id = p.id WHERE p.status IN ('fila','publicado') AND p.body IS NOT NULL ORDER BY p.status = 'publicado' DESC, COALESCE(p.publish_at, p.updated_at)");
  return posts.filter((p) => p.hash !== postHash(p));
}
export async function tick() {
  if (queue.busy) return;
  await loadPron();
  const sp = (await T.pq('SELECT id, speech, mp3_hash FROM bem_spots WHERE active = 1')).filter((s) => !spotReady(s));
  const posts = await pending();
  if (!sp.length && !posts.length) return;
  if (!(await ttsUp())) { queue.error = 'O serviço de voz não está respondendo. A fila continua sozinha quando ele voltar.'; return; }
  if (!(await voiceUp(VOICE))) { queue.error = `A voz ${VOICE_NAME} ainda não está disponível no serviço de voz. A fila continua sozinha quando ela estiver.`; return; }
  queue.busy = true; queue.error = '';
  try {
    for (const s of sp) { queue.current = `vinheta ${s.id}`; await generateSpot(s); }
    for (const p of posts.slice(0, 6)) { queue.current = p.title; await generatePost(p.id); queue.done++; } // até 6 por rodada; a próxima rodada continua
  } catch (e) { queue.error = `Falha ao gerar áudio: ${e.message}`; console.error('bem áudio:', e.message); }
  finally { queue.busy = false; queue.current = ''; }
}
export function kick() { setTimeout(() => tick().catch((e) => console.error('bem áudio:', e.message)), 500); }

// envio do MP3 com suporte a Range (Safari e a barra de progresso pedem pedaços)
export function sendMp3(req, res, buf, etag, cache = 'public, max-age=86400') {
  res.set({ 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': cache, ETag: `"${etag}"` });
  if (req.headers['if-none-match'] === `"${etag}"`) return res.status(304).end();
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m) {
    let start = m[1] === '' ? buf.length - Number(m[2]) : Number(m[1]); let end = m[1] !== '' && m[2] !== '' ? Number(m[2]) : buf.length - 1;
    start = Math.max(0, start); end = Math.min(end, buf.length - 1);
    if (start > end) return res.status(416).set('Content-Range', `bytes */${buf.length}`).end();
    res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${buf.length}`, 'Content-Length': String(end - start + 1) });
    return res.end(buf.subarray(start, end + 1));
  }
  res.set('Content-Length', String(buf.length)).end(buf);
}
