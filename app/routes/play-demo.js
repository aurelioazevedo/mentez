// Demonstração pública dos Jogos (app.mentez.com.br/experimente/jogos), exibida dentro do site mentez.com.br.
// Só dois jogos (Termômetro das Emoções e Baralho das Emoções), no modo de uma tela só, sem login e sem salvar nada.
import * as Decks from '../lib/decks.js';
import * as T from '../lib/tenancy.js';
import * as Play from '../lib/play.js';
import { bare, html, raw, VERSION } from '../lib/html.js';
import { send } from '../lib/router.js';

export const DEMO_GAMES = ['termometro', 'bar-emocoes'];
const json = (o) => raw(JSON.stringify(o).replace(/</g, '\\u003c'));

// sites que podem exibir a demonstração num quadro (produção e o site do ambiente de testes)
function framers() {
  const b = T.baseDomain();
  return [...new Set(['https://mentez.com.br', 'https://www.mentez.com.br', `https://${b}`, `https://www.${b}`, `https://site.${b}`])].join(' ');
}

export function mount(handle) {
  handle.get('/experimente/jogos', (req, res) => {
    const catalog = Play.catalog().filter((g) => DEMO_GAMES.includes(g.id));
    const open = DEMO_GAMES.includes(String(req.query.jogo || '')) ? String(req.query.jogo) : null;
    const csp = String(res.get('Content-Security-Policy') || '').replace(/frame-ancestors [^;]*/, `frame-ancestors 'self' ${framers()}`);
    res.removeHeader('X-Frame-Options');
    res.set({ 'Content-Security-Policy': csp, 'Cache-Control': 'public, max-age=300' });
    send(res, bare('Experimente os Jogos', html`<main class="bq-demo">
      <section class="bq-page" data-bq-page data-mode="estudo"></section>
      <script type="application/json" id="bq-cfg">${json({ catalog, proName: 'Terapeuta', canLog: false, open })}</script>
      <script src="/static/baralhos.js?v=${Decks.version()}" defer></script><script src="/static/brinquedoteca-jogos.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos2.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos3.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca-jogos4.js?v=${VERSION}" defer></script><script src="/static/brinquedoteca.js?v=${VERSION}" defer></script>
    </main>`, 'bare bq-kid-body bq-demo-body', req, { suffix: 'Mentez' }));
  });
}
