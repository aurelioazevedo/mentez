// Quadro “Assinatura digital” das páginas de recibo e de prontuário (não sai na impressão)
import { html, raw, brDateTime } from '../lib/html.js';
import * as SF from '../lib/signfile.js';
import * as ICP from '../lib/icp.js';

export async function signPanel({ kind, ref, userId, flash = null }) {
  const o = await SF.options(userId);
  const last = await SF.latest(kind, ref, kind === 'prontuario' ? userId : null);
  const base = `/assinar/${kind}/${ref}`;
  const what = kind === 'recibo' ? 'o recibo' : 'o prontuário';
  const ways = html`
    ${o.cloud ? (o.cloudSession
      ? html`<form method="post" action="${base}/nuvem" class="inline-form"><span><b>Certificado em nuvem · ${o.cloudLabel}</b><small class="muted"> · sessão já aprovada no celular</small></span><button class="btn">Assinar com ${o.cloudLabel}</button></form>`
      : html`<div class="inline-form"><span><b>Certificado em nuvem · ${o.cloudLabel}</b><small class="muted"> · você aprova no aplicativo ${o.cloudApp}</small></span><a class="btn" href="${base}/nuvem">Assinar com ${o.cloudLabel}</a></div>`) : ''}
    ${o.cert ? html`<form method="post" action="${base}/a1" class="inline-form"><span><b>Certificado A1</b><small class="muted"> · ${o.cert.name}</small></span>
        ${o.cert.remembered ? '' : html`<input type="password" name="senha" placeholder="Senha do certificado" autocomplete="off" required aria-label="Senha do certificado">`}<button class="btn">Assinar com o A1</button></form>` : ''}
    ${!o.cloud && !o.cert ? html`<p class="small">${o.certExpired ? 'O seu certificado A1 venceu. ' : ''}<a class="link" href="/conta#certificado">Cadastre o seu certificado (A1 ou em nuvem)</a> para assinar sem sair do sistema.</p>` : ''}
    <details class="psy-icp-ext"${o.cert || o.cloud ? '' : raw(' open')}><summary><b>Com token A3, outro certificado ou a assinatura gov.br</b></summary><ol class="small">
      <li><a class="btn ghost" href="${base}/base.pdf">Baixar o PDF</a> <small class="muted">(use este botão, não o Imprimir/salvar em PDF do navegador)</small></li>
      <li>Assine no aplicativo da sua certificadora ou em <b>assinador.iti.br</b> (certificado ICP-Brasil ou conta gov.br prata/ouro).</li>
      <li>Envie aqui o arquivo assinado (ex.: <i>…_assinado.pdf</i>): o sistema confere a assinatura e se é o mesmo arquivo.</li></ol>
      <label class="btn ghost file-btn"><input type="file" accept="application/pdf" data-upload="${base}/enviar" hidden>Enviar o PDF assinado</label><p class="small" data-upload-msg></p>
    </details>`;
  return html`${flash ? html`<div class="flash ${flash.type || 'ok'} no-print sign-flash">${flash.text || flash}</div>` : ''}<section class="card psy-icp no-print sign-panel${last ? ' ok' : ''}" id="assinatura">
    ${last ? html`<h2>✓ ${SF.KINDS[kind]} com assinatura digital</h2>
      <p>${last.signer_name}${last.cpf ? ` · CPF ${ICP.maskCpf(last.cpf)}` : ''}${last.issuer ? ` · ${last.issuer}` : ''}<br><small class="muted">em ${brDateTime(last.signed_at)} · ${SF.VIA_LABEL[last.via] || last.via}</small></p>
      <div class="actions"><a class="btn" href="${base}/assinado.pdf">Baixar o PDF assinado</a></div>
      ${kind === 'prontuario' ? html`<p class="muted small">O PDF assinado tem os registros até a data da assinatura. Depois de novos registros, assine de novo.</p>` : ''}
      <details><summary class="small">Assinar de novo</summary>${ways}</details>`
    : html`<h2>Assinatura digital</h2><p class="muted small">Gere ${what} em PDF com assinatura digital (ICP-Brasil, ou gov.br como assinatura avançada). A versão impressa continua igual.</p>${ways}`}
  </section>`;
}
