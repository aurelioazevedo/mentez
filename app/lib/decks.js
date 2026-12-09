// Baralhos terapêuticos (Jogos → Baralhos terapêuticos): conteúdo em conteudo/baralhos/*.md (original da Mentez).
// Cada arquivo vira um jogo; as cartas vão ao navegador por /static/baralhos.js (mesmo motor dos outros jogos).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'conteudo', 'baralhos');

export function parse(text, file = '') {
  const m = String(text).replace(/\r/g, '').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const l of m[1].split('\n')) { const k = l.match(/^([a-z_]+):\s*(.*?)\s*(#.*)?$/); if (k) meta[k[1]] = k[2]; }
  const cats = []; let cur = null;
  for (const l of m[2].split('\n')) {
    const h = l.match(/^##\s+(.+?)\s*$/); if (h) { cur = { name: h[1], cards: [] }; cats.push(cur); continue; }
    const c = l.match(/^-\s+(.+?)\s*$/); if (c && cur) cur.cards.push(c[1].slice(0, 400));
  }
  const id = String(meta.id || path.basename(file, '.md')).toLowerCase().replace(/[^a-z0-9-]/g, '');
  const list = cats.filter((c) => c.cards.length);
  if (!id || !list.length) return null;
  return {
    id: `bar-${id}`, title: meta.titulo || id, emoji: meta.emoji || '🃏',
    ages: [Number(meta.idade_min) || 12, Number(meta.idade_max) || 99],
    goal: meta.objetivo || '', how: meta.como || '', observe: meta.observar || '', cats: list,
  };
}

let cache = null;
export function all() {
  if (cache) return cache;
  let files = []; try { files = fs.readdirSync(DIR).filter((f) => f.endsWith('.md') && f !== 'LEIA-ME.md').sort(); } catch { /* sem pasta */ }
  cache = files.map((f) => { try { return parse(fs.readFileSync(path.join(DIR, f), 'utf8'), f); } catch (e) { console.error('Baralho', f, e.message); return null; } }).filter(Boolean);
  return cache;
}
// entradas do catálogo de Jogos (ficha clínica)
export const games = () => all().map((d) => ({ id: d.id, emoji: d.emoji, title: d.title, group: 'baralhos', ages: d.ages, turn: false, goal: d.goal, how: d.how, observe: d.observe }));
// script para o navegador
export const script = () => `window.MZDecks=${JSON.stringify(all().map((d) => ({ id: d.id, title: d.title, emoji: d.emoji, cats: d.cats }))).replace(/</g, '\\u003c')};`;
// versão do conteúdo (vai no endereço do script: baralho novo ou carta alterada = endereço novo, sem cache antigo)
let ver = null;
export const version = () => (ver ||= crypto.createHash('sha1').update(script()).digest('hex').slice(0, 10));
