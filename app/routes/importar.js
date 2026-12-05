// Configurações → Importar dados: pacientes e profissionais de outros sistemas (planilha CSV ou Excel).
import express from 'express';
import { audit } from '../lib/db.js';
import { page, html, raw, brDateTime, money } from '../lib/html.js';
import { router, send, int } from '../lib/router.js';
import { q } from '../lib/db.js';
import { TITLES, titleLabel } from '../lib/perm.js';
import { canAddPro } from './subscription.js';
import * as I from '../lib/dataimport.js';

const r = router();
const B = '/configuracoes/importar';
const KIND = { pacientes: 'Pacientes', profissionais: 'Profissionais (equipe)' };
const ACT = { novo: ['realizada', 'Novo'], existe: ['agendada', 'Já existe'], erro: ['cancelada', 'Erro'], repetido: ['falta', 'Repetido'] };
const head = (title, eyebrow = 'Configurações') => html`<header class="ph"><div><p class="eyebrow"><a href="${B}">${eyebrow}</a></p><h1>${title}</h1></div></header>`;

// planilhas-modelo (separadas por ponto e vírgula, abrem direto no Excel brasileiro)
const MODELS = {
  pacientes: ['Nome completo;CPF;Data de nascimento;Celular;E-mail;Endereço;Número;Bairro;Cidade;UF;CEP;Modalidade;Valor da sessão;Profissional;Situação;Observações',
    'Maria Exemplo da Silva;123.456.789-09;15/03/1990;(62) 99999-0000;maria@exemplo.com;Rua 1;100;Centro;Goiânia;GO;74000-000;On-line;150,00;Dra. Ana Souza;Ativo;Prefere horários à noite'],
  profissionais: ['Nome completo;E-mail;Perfil;Tratamento;CRP;Celular;Atende pacientes',
    'Ana Souza;ana@exemplo.com;Psicóloga;Dra.;09/12345;(62) 98888-0000;Sim', 'Carla Lima;recepcao@exemplo.com;Secretária;;;(62) 97777-0000;Não'],
};
r.get('/modelo-:kind.csv', (req, res, next) => {
  const m = MODELS[req.params.kind]; if (!m) return next();
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="modelo-${req.params.kind}.csv"` }).send(`﻿${m.join('\r\n')}\r\n`);
});

r.get('/', async (req, res) => {
  const list = await I.listBatches();
  const upCard = (kind, text) => html`<section class="card stack"><h2>${KIND[kind]}</h2><p class="muted small">${text}</p>
    <div class="actions"><label class="btn file-btn"><input type="file" accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-upload="${B}/enviar?tipo=${kind}" hidden>⬆ Enviar planilha (.xlsx ou .csv)</label>
    <a class="btn ghost" href="${B}/modelo-${kind}.csv">Baixar planilha-modelo</a></div><span class="muted small" data-upload-msg></span></section>`;
  send(res, page(req, { title: 'Importar dados', active: 'config', body: html`${head('Importar dados')}
    <p class="muted">Traga pacientes e profissionais de outro sistema (iClinic, Feegow, PsicoManager, Ninsaúde, planilha do Google…): exporte a lista em Excel ou CSV e envie aqui. Antes de gravar, você liga as colunas aos campos e vê a prévia, com o que é novo, o que já existe e o que tem erro. Nada é gravado até você confirmar.</p>
    <div class="grid2">
      ${upCard('profissionais', 'Comece pela equipe, se for o caso: assim os pacientes já chegam ligados ao profissional responsável. Cada pessoa recebe uma senha provisória, mostrada uma única vez, e troca no primeiro acesso.')}
      ${upCard('pacientes', 'Quem já está cadastrado (mesmo CPF, ou mesmo nome com o mesmo celular, e-mail ou nascimento) não é duplicado: só os campos vazios são completados. Até 5.000 linhas por vez.')}
    </div>
    <section class="card"><h2>Importações</h2>
      ${list.length ? html`<ul class="list">${list.map((b) => { const rs = b.result ? JSON.parse(b.result) : null; return html`<li><a href="${B}/${b.id}"><span>${b.file_name}<small>${KIND[b.kind]} · ${b.total} linhas · enviado ${brDateTime(b.created_at)}${b.who ? ` por ${b.who}` : ''}</small></span>
        <span class="badge b-${b.status === 'importado' ? 'realizada' : b.status === 'desfeito' ? 'cancelada' : 'agendada'}">${b.status === 'importado' ? `Importado · ${rs?.criados ?? 0} novos` : b.status === 'desfeito' ? 'Desfeito' : 'Rascunho (não importado)'}</span></a></li>`; })}</ul>`
      : html`<p class="muted">Nenhuma importação ainda.</p>`}</section>` }));
});

r.post('/enviar', express.raw({ type: () => true, limit: '6mb' }), async (req, res) => {
  const kind = req.query.tipo === 'profissionais' ? 'profissionais' : 'pacientes';
  const buf = Buffer.isBuffer(req.body) ? req.body : null;
  if (!buf || !buf.length) return res.status(400).json({ ok: false, error: 'Arquivo vazio.' });
  let name = 'planilha'; try { name = decodeURIComponent(String(req.get('x-filename') || 'planilha')); } catch { /* nome padrão */ }
  name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 160) || 'planilha';
  try {
    const id = await I.createBatch({ kind, fileName: name, buf, userId: req.user.id });
    await audit(req, 'importar-enviar', `lote:${id} ${kind}`);
    res.json({ ok: true, redirect: `${B}/${id}` });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

async function loadDraft(req) { const b = await I.getBatch(int(req.params.id)); return b; }
const sampleOf = (rows, i) => rows.map((r) => r[i]).filter(Boolean).slice(0, 3);

function readForm(b, body) {
  const fields = new Set(I.FIELDS[b.kind].map((f) => f[0]));
  const mapping = {}; const used = new Set();
  b.headers.forEach((_, i) => { const v = String(body[`col_${i}`] || ''); if (fields.has(v) && (!used.has(v) || /^addr_|notes|address/.test(v))) { mapping[i] = v; used.add(v); } });
  const options = b.kind === 'pacientes'
    ? { owner: int(body.owner) || null, messages: body.messages ? 1 : 0, extras: body.extras ? 1 : 0 }
    : { title: TITLES.includes(body.title) ? body.title : 'Dra.' };
  return { mapping, options };
}

async function draftPage(req, res, b) {
  const rows = b.rows(); const a = await I.analyze(b); const opt = b.options || {};
  const pros = b.kind === 'pacientes' ? await q("SELECT id, name, role FROM users WHERE active = 1 AND role IN ('admin','psicologo') ORDER BY name") : [];
  const fieldOpts = (cur) => html`<option value="">— não importar —</option>${I.FIELDS[b.kind].map(([k, l]) => html`<option value="${k}" ${cur === k ? raw('selected') : ''}>${l}</option>`)}`;
  const missing = b.kind === 'pacientes' ? !Object.values(b.mapping).includes('name') : !Object.values(b.mapping).includes('name') || !Object.values(b.mapping).includes('email');
  const prob = a.items.filter((x) => x.action === 'erro' || x.action === 'repetido' || x.warns?.length);
  const ok = a.items.filter((x) => x.action === 'novo' || x.action === 'existe').slice(0, 15);
  const showRow = (x) => html`<tr><td>${x.line}</td><td>${x.name || '—'}</td><td><span class="badge b-${ACT[x.action][0]}">${ACT[x.action][1]}</span></td>
    <td class="small">${[...(x.errs || []), ...(x.warns || [])].join(' · ') || (b.kind === 'pacientes' && x.data ? [x.data.phone, x.data.email, x.data.birth_date ? x.data.birth_date.split('-').reverse().join('/') : '', x.data.session_fee ? money(x.data.session_fee) : ''].filter(Boolean).join(' · ') : x.data ? [x.data.email, x.data.role, x.data.title, x.data.crp].filter(Boolean).join(' · ') : '')}</td></tr>`;
  const total = b.kind === 'pacientes' ? a.novos + a.existentes : a.novos;
  send(res, page(req, { title: 'Importar dados', active: 'config', body: html`${head(`${KIND[b.kind]}: ${b.file_name}`, 'Importar dados')}
    <form method="post" action="${B}/${b.id}/mapa" class="stack">
      <section class="card stack"><h2>1. Ligue as colunas da planilha aos campos</h2>
        <p class="muted small">Já sugerimos pelo título de cada coluna; confira e ajuste. Colunas sem campo ${b.kind === 'pacientes' ? 'podem ir para as observações (opção abaixo)' : 'são ignoradas'}.</p>
        <div class="imp-map"><div class="imp-row imp-head muted small"><span>Coluna da planilha</span><span>Exemplos</span><span>Campo no Mentez</span></div>
        ${b.headers.map((h, i) => html`<div class="imp-row"><b>${h}</b><span class="small muted imp-ex">${sampleOf(rows, i).join(' · ') || '(vazia)'}</span><select name="col_${i}" aria-label="Campo para ${h}">${fieldOpts(b.mapping[i])}</select></div>`)}</div>
      </section>
      <section class="card stack"><h2>2. Opções</h2>
        ${b.kind === 'pacientes' ? html`
          <label class="fld"><span>Profissional responsável quando a planilha não indicar</span><select name="owner">${pros.map((u) => html`<option value="${u.id}" ${I.defaultOwner(pros, opt.owner) === u.id ? raw('selected') : ''}>${u.name}</option>`)}</select></label>
          <label class="fld check"><input type="checkbox" name="extras" value="1" ${opt.extras !== 0 ? raw('checked') : ''}><span>Guardar as colunas não ligadas (convênio, carteirinha, indicação…) nas observações administrativas do paciente</span></label>
          <label class="fld check"><input type="checkbox" name="messages" value="1" ${opt.messages ? raw('checked') : ''}><span>Os pacientes autorizaram receber mensagens: ligar lembretes de sessão, aniversário e pesquisa para os importados</span></label>
          <p class="muted small">Deixando desmarcado, nenhum paciente importado recebe mensagem automática. Dá para ligar depois, de uma vez, na tela desta importação, ou na ficha de cada um.</p>`
        : html`<label class="fld"><span>Tratamento quando a planilha não indicar</span><select name="title">${TITLES.map((t) => html`<option value="${t}" ${(opt.title || 'Dra.') === t ? raw('selected') : ''}>${titleLabel(t)}</option>`)}</select></label>
          <p class="muted small">Perfis reconhecidos: psicólogo(a)/terapeuta, secretária/recepção, financeiro e administrador. Sem coluna de perfil, todos entram como Psicólogo(a). Profissionais que atendem contam no limite do plano.</p>`}
        <div class="actions"><button class="btn ghost">Atualizar prévia</button></div>
      </section>
    </form>
    <section class="card stack"><h2>3. Prévia</h2>
      ${missing ? html`<p class="flash err">Ligue a coluna do <b>nome</b>${b.kind === 'profissionais' ? html` e a do <b>e-mail</b>` : ''} para continuar.</p>` : ''}
      <div class="kpis"><div class="card"><span>Novos</span><b>${a.novos}</b></div>
        ${b.kind === 'pacientes' ? html`<div class="card"><span>Já cadastrados (só completa)</span><b>${a.existentes}</b></div>` : html`<div class="card"><span>Já existem (ignorados)</span><b>${a.existentes}</b></div>`}
        <div class="card"><span>Com erro (ignorados)</span><b>${a.erros}</b></div><div class="card"><span>Repetidos no arquivo</span><b>${a.repetidos}</b></div><div class="card"><span>Com aviso</span><b>${a.avisos}</b></div></div>
      ${prob.length ? html`<h3>Para conferir</h3><div class="tbl-wrap"><table class="table imp-tab"><thead><tr><th>Linha</th><th>Nome</th><th>Resultado</th><th>Detalhe</th></tr></thead><tbody>${prob.slice(0, 100).map(showRow)}</tbody></table></div>
        ${prob.length > 100 ? html`<p class="muted small">Mostrando 100 de ${prob.length}.</p>` : ''}<p><a class="link" href="${B}/${b.id}/conferir.csv">Baixar a lista completa para conferir (CSV)</a></p>` : ''}
      ${ok.length ? html`<h3>Amostra</h3><div class="tbl-wrap"><table class="table imp-tab"><thead><tr><th>Linha</th><th>Nome</th><th>Resultado</th><th>Dados</th></tr></thead><tbody>${ok.map(showRow)}</tbody></table></div>` : ''}
      <div class="actions">
        <form method="post" action="${B}/${b.id}/importar" data-confirm="${`Importar ${total} ${b.kind === 'pacientes' ? 'paciente(s)' : 'profissional(is)'} agora?`}">
          ${b.headers.map((_, i) => html`<input type="hidden" name="col_${i}" value="${b.mapping[i] || ''}">`)}
          ${b.kind === 'pacientes' ? html`<input type="hidden" name="owner" value="${I.defaultOwner(pros, opt.owner) || ''}">${opt.extras !== 0 ? html`<input type="hidden" name="extras" value="1">` : ''}${opt.messages ? html`<input type="hidden" name="messages" value="1">` : ''}` : html`<input type="hidden" name="title" value="${opt.title || 'Dra.'}">`}
          <button class="btn" ${missing || !total ? raw('disabled') : ''}>Importar ${total} ${b.kind === 'pacientes' ? 'paciente(s)' : 'profissional(is)'}</button></form>
        <form method="post" action="${B}/${b.id}/apagar"><button class="btn ghost danger">Descartar</button></form>
      </div>
      <p class="muted small">A importação usa a prévia acima. Se mudou alguma coluna ou opção, clique em “Atualizar prévia” antes.</p>
    </section>` }));
}

async function donePage(req, res, b, extra = null) {
  const rs = b.result || {}; const u = b.kind === 'pacientes' && b.status === 'importado' ? await I.undoable(b.id) : null;
  send(res, page(req, { title: 'Importar dados', active: 'config', body: html`${head(`${KIND[b.kind]}: ${b.file_name}`, 'Importar dados')}
    <section class="card stack"><h2>${b.status === 'desfeito' ? 'Importação desfeita' : 'Importação concluída'}</h2>
      <p>${brDateTime(b.imported_at)} · <b>${rs.criados || 0}</b> novos${b.kind === 'pacientes' ? html` · <b>${rs.completados || 0}</b> completados · ${rs.iguais || 0} já estavam completos` : ''} · ${rs.ignorados || 0} ignorados (erro, repetidos ou já existentes)${rs.plano ? html` · <b>${rs.plano}</b> fora do limite do plano` : ''}</p>
      ${extra}
      ${b.kind === 'pacientes' && b.status === 'importado' ? html`<div class="actions">
        <a class="btn ghost" href="/pacientes">Ver pacientes</a>
        ${rs.criados ? html`<form method="post" action="${B}/${b.id}/mensagens" data-confirm="Ligar lembretes, aniversário e pesquisa para os pacientes criados nesta importação?"><button class="btn ghost">Ligar mensagens automáticas dos importados</button></form>` : ''}
        ${u?.ok && u.n ? html`<form method="post" action="${B}/${b.id}/desfazer" data-confirm="${`Apagar os ${u.n} pacientes criados nesta importação? Os completados não mudam.`}"><button class="btn ghost danger">Desfazer (${u.n} pacientes)</button></form>` : ''}
      </div><p class="muted small">Desfazer apaga só os pacientes criados por esta importação que ainda não têm sessões, registros nem pagamentos, e só nas primeiras 24 horas. Os dados completados em pacientes que já existiam não são revertidos.</p>` : ''}
      ${b.kind === 'profissionais' ? html`<div class="actions"><a class="btn ghost" href="/usuarios">Ver equipe</a><a class="btn ghost" href="/escala">Configurar a escala de cada um</a></div>` : ''}
    </section>` }));
}

r.get('/:id', async (req, res, next) => {
  const b = await loadDraft(req); if (!b) return next();
  return b.status === 'rascunho' ? draftPage(req, res, b) : donePage(req, res, b);
});
r.post('/:id/mapa', async (req, res, next) => {
  const b = await loadDraft(req); if (!b || b.status !== 'rascunho') return next();
  const { mapping, options } = readForm(b, req.body); await I.saveMapping(b.id, mapping, options);
  res.redirect(`${B}/${b.id}`);
});
r.get('/:id/conferir.csv', async (req, res, next) => {
  const b = await loadDraft(req); if (!b || b.status !== 'rascunho') return next();
  const a = await I.analyze(b); const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Linha', 'Nome', 'Resultado', 'Detalhe'].join(';'), ...a.items.filter((x) => x.action !== 'novo' || x.warns?.length).map((x) => [x.line, cell(x.name), ACT[x.action][1], cell([...(x.errs || []), ...(x.warns || [])].join(' · '))].join(';'))];
  await audit(req, 'importar-conferir', `lote:${b.id}`);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="conferir-importacao-${b.id}.csv"` }).send(`﻿${lines.join('\r\n')}\r\n`);
});
r.post('/:id/importar', async (req, res, next) => {
  const b = await loadDraft(req); if (!b) return next();
  if (b.status !== 'rascunho') return res.redirect(`${B}/${b.id}`);
  const { mapping, options } = readForm(b, req.body); await I.saveMapping(b.id, mapping, options);
  try {
    const out = await I.run(b.id, { canAddPro });
    await audit(req, 'importar-concluir', `lote:${b.id} ${b.kind} ${out.criados} criados ${out.completados} completados`);
    const nb = await I.getBatch(b.id);
    const pw = out.senhas.filter((s) => s.pwd); const blocked = out.senhas.filter((s) => s.erro);
    const extra = b.kind === 'profissionais' ? html`
      ${pw.length ? html`<div class="flash warn">Senhas provisórias: aparecem <b>só agora</b>. Copie e entregue a cada pessoa por um canal privado; no primeiro acesso o sistema pede uma senha nova.</div>
      <div class="tbl-wrap"><table class="table imp-tab"><thead><tr><th>Nome</th><th>E-mail (login)</th><th>Perfil</th><th>Senha provisória</th></tr></thead>
      <tbody>${pw.map((s) => html`<tr><td>${s.name}</td><td>${s.email}</td><td>${s.role}</td><td class="mono">${s.pwd}</td></tr>`)}</tbody></table></div>` : ''}
      ${blocked.length ? html`<div class="flash err"><b>Não importados (limite do plano):</b> ${blocked.map((s) => `${s.name} (${s.email})`).join(', ')}. Cadastre em Equipe → Novo usuário para confirmar o profissional extra, ou mude de plano.</div>` : ''}` : null;
    return donePage(req, res, nb, extra);
  } catch (e) { res.flash(e.message, 'err').redirect(`${B}/${b.id}`); }
});
r.post('/:id/apagar', async (req, res) => { await I.removeBatch(int(req.params.id)); res.flash('Importação descartada; nada foi gravado.').redirect(B); });
r.post('/:id/desfazer', async (req, res) => {
  try { const n = await I.undo(int(req.params.id)); await audit(req, 'importar-desfazer', `lote:${req.params.id} ${n}`); res.flash(`${n} paciente(s) apagado(s).`); } catch (e) { res.flash(e.message, 'err'); }
  res.redirect(`${B}/${req.params.id}`);
});
r.post('/:id/mensagens', async (req, res) => {
  const n = await I.enableMessages(int(req.params.id)); await audit(req, 'importar-mensagens', `lote:${req.params.id} ${n}`);
  res.flash(`Mensagens automáticas ligadas para ${n} paciente(s).`).redirect(`${B}/${req.params.id}`);
});

export default r;
