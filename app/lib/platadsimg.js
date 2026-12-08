// Imagens dos anúncios da Mentez e do Bem-Estar Mental (Performance Max e vídeo): cada foto enviada vira uma versão
// horizontal 1200×628 e uma quadrada 1200×1200 (recorte central); logotipos viram 1200×1200 com fundo branco.
// Ficam no banco da plataforma, por marca. O logotipo padrão de cada marca é criado sozinho na primeira vez.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as T from './tenancy.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const DEFAULT_LOGO = { mentez: path.join(DIR, 'img', 'mentez', 'app-512.png'), bem: path.join(DIR, 'bem', 'icone.svg') };
export const KINDS = { landscape: 'horizontal', square: 'quadrada', logo: 'logotipo' };

export async function migrate() {
  await T.pq(`CREATE TABLE IF NOT EXISTS plat_ads_images (
    id INT AUTO_INCREMENT PRIMARY KEY, brand VARCHAR(10) NOT NULL, kind VARCHAR(10) NOT NULL, grp VARCHAR(20) NOT NULL, label VARCHAR(120) NULL,
    w INT NOT NULL, h INT NOT NULL, mime VARCHAR(20) NOT NULL, data MEDIUMBLOB NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (brand, kind)
  ) ENGINE=InnoDB`);
}
const grpId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
async function put(brand, kind, grp, label, buf, mime) {
  const m = await sharp(buf).metadata();
  const r = await T.pq('INSERT INTO plat_ads_images (brand, kind, grp, label, w, h, mime, data) VALUES (?,?,?,?,?,?,?,?)', [brand, kind, grp, label, m.width, m.height, mime, buf]);
  return r.insertId;
}
// dataUrl: imagem enviada pelo navegador. kind: 'foto' (gera horizontal + quadrada) ou 'logo'
export async function add(brand, dataUrl, kind, label = '') {
  await migrate();
  const m = /^data:image\/(png|jpe?g|webp|gif|avif|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Envie uma imagem PNG, JPG ou WebP.');
  const src = Buffer.from(m[2], 'base64');
  if (src.length > 10 * 1024 * 1024) throw new Error('Imagem grande demais (máximo 10 MB).');
  let meta; try { meta = await sharp(src).metadata(); } catch { throw new Error('Não consegui ler esta imagem.'); }
  const grp = grpId(); const name = String(label || '').slice(0, 120);
  if (kind === 'logo') {
    if (Math.min(meta.width, meta.height) < 128) throw new Error('O logotipo precisa ter pelo menos 128×128 pixels.');
    const buf = await sharp(src).resize(1200, 1200, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toBuffer();
    return [{ id: await put(brand, 'logo', grp, name, buf, 'image/png'), kind: 'logo' }];
  }
  if (meta.width < 600 || meta.height < 314) throw new Error(`A foto tem ${meta.width}×${meta.height} pixels; o mínimo é 600×314 (o ideal é 1200×1200 ou maior).`);
  const land = await sharp(src).rotate().resize(1200, 628, { fit: 'cover', position: 'attention' }).jpeg({ quality: 85 }).toBuffer();
  const sq = await sharp(src).rotate().resize(1200, 1200, { fit: 'cover', position: 'attention' }).jpeg({ quality: 85 }).toBuffer();
  return [{ id: await put(brand, 'landscape', grp, name, land, 'image/jpeg'), kind: 'landscape' }, { id: await put(brand, 'square', grp, name, sq, 'image/jpeg'), kind: 'square' }];
}
async function ensureDefaultLogo(brand) {
  if (await T.pone("SELECT id FROM plat_ads_images WHERE brand = ? AND kind = 'logo' AND grp = 'padrao'", [brand])) return;
  const f = DEFAULT_LOGO[brand]; if (!f) return;
  const buf = await sharp(f, { density: 300 }).resize(1200, 1200, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toBuffer().catch(() => null);
  if (buf) await put(brand, 'logo', 'padrao', 'Logotipo padrão', buf, 'image/png');
}
export async function list(brand) {
  await migrate(); await ensureDefaultLogo(brand).catch((e) => console.error('logotipo padrão:', e.message));
  return T.pq('SELECT id, kind, grp, label, w, h, created_at FROM plat_ads_images WHERE brand = ? ORDER BY id DESC LIMIT 200', [brand]);
}
export async function get(brand, id) { await migrate(); return T.pone('SELECT * FROM plat_ads_images WHERE brand = ? AND id = ?', [brand, Number(id) || 0]); }
export async function remove(brand, id) { await migrate(); const r = await get(brand, id); if (!r || r.grp === 'padrao') return 0; return (await T.pq('DELETE FROM plat_ads_images WHERE brand = ? AND grp = ?', [brand, r.grp])).affectedRows; }
// ids escolhidos no formulário → buffers por tipo (só da marca)
export async function buffers(brand, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : String(ids || '').split(',')).map(Number).filter(Boolean))].slice(0, 60);
  const out = { landscape: [], square: [], logo: [] };
  if (!list.length) return out;
  const rows = await T.pq(`SELECT kind, data FROM plat_ads_images WHERE brand = ? AND id IN (${list.map(() => '?').join(',')})`, [brand, ...list]);
  for (const r of rows) out[r.kind]?.push(Buffer.from(r.data));
  return out;
}
