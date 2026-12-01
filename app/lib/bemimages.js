// Imagens dos artigos do blog do Bem-Estar Mental: uma foto de banco de imagens grátis por artigo,
// escolhida sozinha pelo tema (sem repetir) ou trocada no Painel. Gravada leve: WebP 1200 px (capa) e 480 px (cartões).
import sharp from 'sharp';
import * as T from './tenancy.js';
import * as Stock from './stock.js';

let ok = false;
export async function migrate() {
  if (ok) return;
  await T.pq(`CREATE TABLE IF NOT EXISTS bem_images (post_id INT PRIMARY KEY, big MEDIUMBLOB NOT NULL, small MEDIUMBLOB NOT NULL, w INT NOT NULL, h INT NOT NULL,
    bytes INT NOT NULL DEFAULT 0, alt VARCHAR(300) NULL, credit TEXT NULL, src_key VARCHAR(60) NULL, v INT NOT NULL DEFAULT 1, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (src_key)) ENGINE=InnoDB`);
  const flag = await T.pone("SELECT v FROM platform_settings WHERE k = 'bem_img_v'").catch(() => null);
  if (flag?.v !== '2') { await T.pq("DELETE FROM bem_images WHERE src_key LIKE 'openverse:%'"); await T.pq("INSERT INTO platform_settings (k, v) VALUES ('bem_img_v', '2') ON DUPLICATE KEY UPDATE v = '2'"); }
  ok = true;
}
export const infoOf = async (postId) => { await migrate(); return T.pone('SELECT post_id, w, h, bytes, alt, credit, src_key, v FROM bem_images WHERE post_id = ?', [postId]); };
export async function infoMany(ids) { await migrate(); if (!ids.length) return new Map(); const rows = await T.pq('SELECT post_id, w, h, alt, credit, v FROM bem_images WHERE post_id IN (?)', [ids]); return new Map(rows.map((r) => [r.post_id, r])); }
export async function data(postId, size) { await migrate(); return T.pone(`SELECT ${size === 'small' ? 'small' : 'big'} d, v FROM bem_images WHERE post_id = ?`, [postId]); }
export async function remove(postId) { await migrate(); await T.pq('DELETE FROM bem_images WHERE post_id = ?', [postId]); }

// Grava a foto escolhida (substitui a anterior)
export async function setFromItem(postId, item) {
  await migrate();
  const img = await Stock.fetchImage(item, { maxW: 1200, quality: 64 });
  const small = await sharp(img.data).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 58, effort: 6 }).toBuffer();
  await T.pq(`INSERT INTO bem_images (post_id, big, small, w, h, bytes, alt, credit, src_key) VALUES (?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE big = VALUES(big), small = VALUES(small), w = VALUES(w), h = VALUES(h), bytes = VALUES(bytes), alt = VALUES(alt), credit = VALUES(credit), src_key = VALUES(src_key), v = v + 1`,
  [postId, img.data, small, img.w, img.h, img.data.length + small.length, String(item.alt || '').slice(0, 300), Stock.creditJson(item), Stock.keyOf(item).slice(0, 60)]);
  return { bytes: img.data.length + small.length };
}
// Escolha automática pelo tema, sem repetir foto já usada em outro artigo
export async function auto(post) {
  await migrate();
  const used = new Set((await T.pq('SELECT src_key FROM bem_images WHERE src_key IS NOT NULL AND post_id <> ?', [post.id])).map((r) => r.src_key));
  let it = null; let first = null;
  for (const q of Stock.queries(post.title, post.tema)) { // da busca mais específica à mais simples
    for (let page = 1; page <= 4 && !it; page++) { // páginas já usadas por outros artigos do mesmo tema: segue para as próximas
      const items = await Stock.search(q, { per: 15, page, auto: true });
      if (!items.length) break;
      first = first || items[0];
      it = items.find((x) => !used.has(Stock.keyOf(x).slice(0, 60))) || null;
    }
    if (it) break;
  }
  it = it || first;
  if (!it) return null;
  await setFromItem(post.id, it);
  return it;
}
// Tarefa periódica: dá foto aos artigos prontos que ainda não têm (poucos por vez)
let running = false;
export async function tick(limit = 4) {
  if (running) return; running = true;
  try {
    await migrate();
    if (!(await Stock.readyAuto())) return;
    const rows = await T.pq("SELECT p.id, p.title, p.tema FROM bem_posts p LEFT JOIN bem_images i ON i.post_id = p.id WHERE i.post_id IS NULL AND p.status IN ('revisao','fila','publicado') AND p.body IS NOT NULL ORDER BY p.status = 'publicado' DESC, p.id DESC LIMIT ?", [limit]);
    for (const p of rows) await auto(p).catch((e) => console.error(`imagem do artigo ${p.id}:`, e.message));
  } finally { running = false; }
}
export const creditOf = (r) => { try { return r?.credit ? JSON.parse(r.credit) : null; } catch { return null; } };
