// Jogos: um arquivo só para o navegador (cartas dos baralhos + os quatro lotes de jogos + o motor), na ordem certa.
// Antes eram 7 arquivos com a versão geral do sistema no endereço: qualquer atualização (até de outra tela) obrigava
// a baixar todos de novo, e o catálogo só aparecia depois do último. Agora a versão é calculada só por este conteúdo,
// o navegador guarda o arquivo por um ano e as outras telas já o baixam com antecedência (prefetch em lib/html.js).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as Decks from './decks.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const FILES = ['brinquedoteca-jogos.js', 'brinquedoteca-jogos2.js', 'brinquedoteca-jogos3.js', 'brinquedoteca-jogos4.js', 'brinquedoteca.js'];
let cache = null;
function build() {
  if (cache) return cache;
  const parts = [`// cartas dos baralhos\n${Decks.script()}`, ...FILES.map((f) => `// ${f}\n${fs.readFileSync(path.join(DIR, f), 'utf8')}`)];
  const body = `${parts.join('\n;\n')}\n`;
  cache = { body, ver: crypto.createHash('sha1').update(body).digest('hex').slice(0, 12) };
  return cache;
}
export const version = () => build().ver;
export const url = () => `/static/jogos.js?v=${version()}`;
export const tag = () => `<script src="${url()}" defer></script>`;
export function serve(req, res) {
  const b = build();
  res.type('application/javascript').set('Cache-Control', req.query.v === b.ver ? 'public, max-age=31536000, immutable' : 'no-cache').send(b.body);
}
