// Instrumentos (PHQ-9, GAD-7, DASS-21, PCL-5…): aba na ficha do paciente, catálogo, aplicação na sessão, envio por link/WhatsApp/portal e página do paciente.
import { q, one, audit } from '../lib/db.js';
import { botFields } from '../lib/ratelimit.js';
import { page, bare, html, raw, brDate, brDateTime, logoTag } from '../lib/html.js';
import { router, send, int } from '../lib/router.js';
import { canSeePatient, forbidden } from '../lib/perm.js';
import * as S from '../lib/scales.js';
import { CATEGORY, RESPONDENT } from '../lib/instruments.js';
import * as WA from '../lib/whatsapp.js';
import * as Fin from '../lib/fin.js';

const nm = (p) => p.social_name || p.name;

// ---------- formulário (paciente ou sessão) ----------
export function scaleForm(inst, { action = '', submit = 'Enviar respostas', staff = false } = {}) {
  const I = S.INSTRUMENTS[inst];
  const sec = Object.fromEntries((I.sections || []).map((x) => [x.from - 1, x.title]));
  return html`<form method="post" ${action ? raw(`action="${action}"`) : ''} class="scale-form stack" data-scale-form>
    ${staff ? '' : botFields()}<p class="sc-intro">${I.intro}</p>
    ${I.itemDefs.map((it, i) => html`${sec[i] ? html`<h3 class="sc-sec">${sec[i]}</h3>` : ''}<fieldset class="sc-item"><legend><span class="sc-n">${i + 1}</span>${it.t}</legend>
      <div class="sc-opts ${it.options.length > 5 ? 'many' : ''}" style="--n:${it.options.length}">${it.options.map(([l, v]) => html`<label><input type="radio" name="a${i}" value="${v}" required><span>${l}</span></label>`)}</div></fieldset>`)}
    ${I.func ? html`<fieldset class="sc-item sc-func"><legend>${S.FUNC_Q} <small class="muted">(opcional)</small></legend>
      <div class="sc-opts">${S.FUNC_OPTS.map((l, v) => html`<label><input type="radio" name="func" value="${v}"><span>${l}</span></label>`)}</div></fieldset>` : ''}
    ${staff ? '' : html`<p class="muted small">Não existe resposta certa ou errada. Suas respostas vão só para a sua psicóloga.</p>`}
    <div class="actions"><button class="btn big">${submit}</button></div>
  </form>`;
}
const readAnswers = (inst, b) => S.INSTRUMENTS[inst].itemDefs.map((_, i) => (b[`a${i}`] === undefined ? NaN : Number(b[`a${i}`])));
// Depois de responder: agradecimento; se o item 9 do PHQ-9 foi marcado, recursos de ajuda imediata
export const thanks = (r) => html`<section class="card sc-done"><h2>Obrigado! Suas respostas foram enviadas.</h2><p>Sua psicóloga vai ver o resultado e conversar com você na próxima sessão.</p></section>
  ${r?.alert ? html`<section class="card sc-help" role="alert"><h2>Você não está sozinho(a)</h2><p>Se você estiver pensando em se machucar, procure ajuda agora:</p>
    <ul><li><b>CVV — 188</b> (ligação gratuita, 24 horas) ou chat em <a href="https://cvv.org.br" target="_blank" rel="noopener">cvv.org.br</a></li><li><b>SAMU — 192</b> ou o pronto-socorro mais próximo em caso de emergência</li></ul>
    <p>Sua psicóloga foi avisada e vai entrar em contato.</p></section>` : ''}`;

// ---------- gráfico de evolução (por escala/subescala, com faixas quando houver) ----------
const subScore = (p, key, I) => (key === I.primaryKey ? p.score : p.sub?.[key]?.score);
function evolution(inst, pts0, sc) {
  const I = S.INSTRUMENTS[inst];
  const pts = pts0.map((p) => ({ ...p, score: subScore(p, sc.key, I) })).filter((p) => p.score != null);
  if (!pts.length) return html`<p class="muted small">Ainda sem respostas.</p>`;
  const n = pts.length; const max = sc.max || 1; const bands = sc.bands || [];
  const lab = (v) => (bands.length ? ` — ${S.bandLabel(inst, v, sc.key).toLowerCase()}` : '');
  const X = (i) => (n === 1 ? 50 : 4 + (i / (n - 1)) * 92); const Y = (v) => 100 - (v / max) * 100;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(2)},${Y(p.score).toFixed(2)}`).join(' ');
  return html`<figure class="sc-chart" data-bi aria-label="Evolução do ${I.short}${sc.key !== I.primaryKey || I.scales.length > 1 ? ` — ${sc.label}` : ''}">
    ${I.scales.length > 1 ? html`<figcaption class="small"><b>${sc.label}</b> <span class="muted">(0–${max})</span></figcaption>` : ''}
    <div class="sc-plot ${bands.length ? '' : 'nob'}">
      ${bands.map(([a, b, l], k) => html`<div class="sc-band b${k}" style="bottom:${((a / max) * 100).toFixed(2)}%;height:${(((Math.min((bands[k + 1]?.[0] ?? max + 1), max + 0.0001) - a) / max) * 100).toFixed(2)}%"><span>${l}</span></div>`)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" vector-effect="non-scaling-stroke"/></svg>
      ${pts.map((p, i) => html`<i class="sc-dot b${Math.max(0, S.band(inst, p.score, sc.key))}" style="left:${X(i).toFixed(2)}%;top:${Y(p.score).toFixed(2)}%" data-tip="${brDate(p.date)}: ${p.score} pontos${lab(p.score)}" tabindex="0"></i>`)}
    </div>
    <div class="sc-x">${pts.map((p, i) => html`<span style="left:${X(i).toFixed(2)}%">${n <= 8 || i === 0 || i === n - 1 || i % Math.ceil(n / 6) === 0 ? brDate(p.date).slice(0, 5) : ''}</span>`)}</div>
    <details class="bi-data"><summary>Ver dados em tabela</summary><table class="tbl small"><tbody>${pts.map((p) => html`<tr><td>${brDate(p.date)}</td><td class="num">${p.score}</td>${bands.length ? html`<td>${S.bandLabel(inst, p.score, sc.key)}</td>` : ''}</tr>`)}</tbody></table></details>
  </figure>`;
}
function change(inst, pts) {
  const I = S.INSTRUMENTS[inst];
  if (pts.length < 2) return '';
  const first = pts[0].score; const last = pts[pts.length - 1].score; const prev = pts[pts.length - 2].score;
  const d = last - prev; const dt = last - first;
  const tags = [];
  if (I.mcid && first - last >= I.mcid) tags.push(['good', `melhora clinicamente significativa (−${first - last} pontos desde a 1ª aplicação)`]);
  else if (I.mcid && last - first >= I.mcid) tags.push(['bad', `piora clinicamente significativa (+${last - first} pontos desde a 1ª aplicação)`]);
  if (I.responseFrom && first >= I.responseFrom && last <= first / 2) tags.push(['good', 'resposta: redução de 50% ou mais']);
  if (I.remissionBelow && first >= (I.responseFrom || 0) && last < I.remissionBelow) tags.push(['good', `remissão (abaixo de ${I.remissionBelow} pontos)`]);
  const nm1 = I.scales.length > 1 ? `${I.scales.find((x) => x.key === I.primaryKey).label} · ` : '';
  return html`<p class="sc-change">${nm1}última: <b>${last}</b> (${d === 0 ? 'igual à anterior' : `${d > 0 ? '+' : '−'}${Math.abs(d)} vs anterior`}) · 1ª aplicação: ${first} (${dt === 0 ? 'igual' : `${dt > 0 ? '+' : '−'}${Math.abs(dt)}`})
    ${tags.map(([t, l]) => html`<span class="sc-tag ${t}">${l}</span>`)}</p>`;
}
const chartScales = (I) => (I.bands.length ? I.scales.filter((x) => x.key === I.primaryKey || x.chart) : I.scales);
const resSummary = (I, x) => {
  const main = `${x.score} pontos${I.bands.length ? ` (${S.bandLabel(I.key, x.score).toLowerCase()})` : ''}`;
  if (I.scales.length < 2) return main;
  if (!I.bands.length) return I.scales.map((sc) => `${sc.label}: ${subScore(x, sc.key, I) ?? '—'}`).join(' · ');
  return `${main} · ${I.scales.filter((sc) => sc.key !== I.primaryKey).map((sc) => `${sc.abbr || sc.label} ${subScore(x, sc.key, I) ?? '—'}`).join(' · ')}`;
};

// ---------- aba “Escalas” na ficha ----------
export async function patientTab(req, p) {
  const [hist, plans, alerts] = await Promise.all([S.history(p.id), S.plans(p.id), S.unseenAlerts(p.id)]);
  const waOn = WA.ready(await WA.config());
  const done = hist.filter((h) => h.status === 'respondido' && h.res);
  const pend = hist.filter((h) => h.status === 'pendente');
  const planOf = (k) => plans.find((x) => x.instrument === k);
  const used = Object.values(S.INSTRUMENTS).filter((I) => hist.some((h) => h.instrument === I.key) || planOf(I.key));
  const groups = {};
  for (const I of Object.values(S.INSTRUMENTS)) (groups[I.category] ||= []).push(I);
  const alertMsg = (al) => { const h = hist.find((x) => x.id === al.id); const I = S.INSTRUMENTS[al.instrument]; return h?.res?.alerts?.[0] || I?.alerts?.[0]?.msg || 'Marcou um item crítico.'; };
  return html`
    ${alerts.length ? html`<div class="flash err sc-alert" role="alert"><b>⚠️ Atenção:</b> no ${S.INSTRUMENTS[alerts[0].instrument]?.short || 'questionário'} de ${brDateTime(alerts[0].answered_at)}, ${nm(p)}: ${alertMsg(alerts[0])}
      <form method="post" action="/escalas/${alerts[0].id}/visto" class="inline"><button class="btn ghost btn-sm">Ciente — marcar como visto</button></form></div>` : ''}
    <section class="card"><h2>Aplicar ou enviar</h2>
      <form method="post" action="/escalas/enviar" class="form-grid">
        <input type="hidden" name="patient_id" value="${p.id}">
        <label class="fld"><span>Instrumento</span><select name="instrument">${Object.entries(groups).map(([c, l]) => html`<optgroup label="${CATEGORY[c] || c}">${l.map((I) => html`<option value="${I.key}">${I.short} — ${I.domain.toLowerCase()}${I.respondent !== 'paciente' ? ` (responde: ${RESPONDENT[I.respondent].toLowerCase()})` : ''}</option>`)}</optgroup>`)}</select></label>
        <label class="fld"><span>Como</span><select name="mode">
          ${waOn && p.whatsapp_optin && p.phone ? html`<option value="whatsapp">Enviar o link pelo WhatsApp</option>` : ''}
          <option value="portal">Deixar no portal do paciente</option><option value="link">Só gerar o link</option><option value="sessao">Aplicar agora, na sessão</option></select></label>
        <label class="fld"><span>Prazo para responder</span><select name="days"><option value="3">3 dias</option><option value="7" selected>7 dias</option><option value="14">14 dias</option></select></label>
        <div class="actions"><button class="btn">Continuar</button></div>
      </form>
      <p class="muted small">A mensagem do WhatsApp não diz o assunto do questionário. O paciente não vê pontuação: o resultado fica só com você. <a class="link" href="/instrumentos">Ver o catálogo de instrumentos</a></p>
    </section>
    ${pend.length ? html`<section class="card"><h2>Aguardando resposta</h2><ul class="plain">${pend.map((h) => html`<li class="sc-pend"><b>${S.INSTRUMENTS[h.instrument]?.short || h.instrument}</b> · ${S.VIA[h.via] || h.via} · enviado em ${brDate(h.created_at)} · até ${brDate(h.expires_at)}${String(h.expires_at) < new Date(Date.now() - 3 * 3600e3).toISOString().replace('T', ' ') ? html` <span class="muted">(expirado)</span>` : ''}
      <span class="sc-acts"><button type="button" class="btn ghost btn-sm" data-copy-text="${S.urlOf(h.id)}">Copiar link</button>
      <form method="post" action="/escalas/${h.id}/cancelar" class="inline"><button class="btn ghost btn-sm">Cancelar</button></form></span></li>`)}</ul></section>` : ''}
    ${used.length ? '' : html`<p class="muted">Nenhum instrumento aplicado ainda. Escolha um acima: o resultado e a evolução aparecem aqui.</p>`}
    ${used.map((I) => {
      const pts = done.filter((h) => h.instrument === I.key).map((h) => ({ id: h.id, date: h.answered_at, score: h.res.score, sub: h.res.sub, ans: h.ans, via: h.via, alert: h.alert })).sort((a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : a.id - b.id));
      const pl = planOf(I.key); const last = pts[pts.length - 1];
      return html`<section class="card sc-inst" id="escala-${I.key}"><header class="bi-ph"><div><h2>${I.short} <small class="muted">· ${I.domain}</small></h2>
          <p class="muted small">${pts.length ? `${pts.length} aplicação(ões) · última em ${brDate(last.date)}: ${resSummary(I, last)}` : 'Ainda sem respostas.'}</p></div>
        <form method="post" action="/escalas/plano" class="inline sc-plan"><input type="hidden" name="patient_id" value="${p.id}"><input type="hidden" name="instrument" value="${I.key}">
          <label class="small">Reaplicar automaticamente <select name="every" data-autosubmit><option value="0">não</option>${[[14, 'a cada 2 semanas'], [28, 'a cada 4 semanas'], [56, 'a cada 8 semanas'], [84, 'a cada 12 semanas']].map(([d, l]) => html`<option value="${d}" ${pl?.every_days === d ? raw('selected') : ''}>${l}</option>`)}</select></label>
          ${pl ? html`<small class="muted">próxima: ${brDate(pl.next_at)}</small>` : ''}</form></header>
        ${change(I.key, pts)}
        <div class="${chartScales(I).length > 1 ? 'sc-multi' : ''}">${chartScales(I).map((sc) => evolution(I.key, pts, sc))}</div>
        ${pts.length ? html`<details class="sc-hist"><summary>Respostas de cada aplicação</summary>${pts.slice().reverse().map((x) => html`<div class="sc-app"><p><b>${brDate(x.date)}</b> · ${resSummary(I, x)} · ${S.VIA[x.via] || x.via}${x.alert ? html` · <span class="err-txt">item crítico positivo</span>` : ''}</p>
          <ol class="sc-ans">${I.itemDefs.map((it, i) => html`<li class="${I.alerts.some((al) => al.idx === i && x.ans?.a?.[i] >= al.min) ? 'alert' : ''}"><span>${it.t}</span><b>${it.options.find(([, v]) => v === x.ans?.a?.[i])?.[0] || '—'}</b></li>`)}</ol>
          ${x.ans?.f != null ? html`<p class="small muted">Dificuldade no dia a dia: ${S.FUNC_OPTS[x.ans.f]}</p>` : ''}</div>`)}</details>` : ''}
        <p class="muted small">${I.bands.length ? `Faixas: ${I.bands.map(([a, b, l]) => `${a}–${b} ${l.toLowerCase()}`).join(' · ')}. ` : ''}${I.note ? `${I.note} ` : ''}Instrumento de rastreio e acompanhamento: não substitui a avaliação clínica. ${I.source}</p>
      </section>`;
    })}`;
}

// ---------- ações da equipe ----------
export const staff = router();
async function patientOf(req, id) {
  const p = await one('SELECT * FROM patients WHERE id = ?', [int(id)]);
  if (!p) return null;
  if (!canSeePatient(req.user, p)) throw forbidden();
  return p;
}
async function appOf(req) {
  const a = await one('SELECT s.*, p.owner_id powner FROM scale_apps s JOIN patients p ON p.id = s.patient_id WHERE s.id = ?', [int(req.params.id)]);
  if (!a) return null;
  if (!canSeePatient(req.user, { owner_id: a.powner })) throw forbidden();
  return a;
}
const back = (pid, inst) => `/pacientes/${pid}?aba=escalas${inst ? `#escala-${inst}` : ''}`;
staff.post('/enviar', async (req, res, next) => {
  const p = await patientOf(req, req.body.patient_id); if (!p) return next();
  const inst = S.INSTRUMENTS[req.body.instrument] ? req.body.instrument : null;
  if (!inst) return res.flash('Escolha o questionário.', 'err').redirect(back(p.id));
  if (req.body.mode === 'sessao') return res.redirect(`/escalas/aplicar/${p.id}/${inst}`);
  const days = [3, 7, 14].includes(int(req.body.days)) ? int(req.body.days) : 7;
  const id = await S.create(p.id, inst, { via: req.body.mode === 'whatsapp' ? 'whatsapp' : req.body.mode === 'portal' ? 'portal' : 'link', userId: req.user.id, days });
  await audit(req, 'escala-enviar', `patient:${p.id} ${inst}`);
  if (req.body.mode === 'whatsapp') {
    const r = await S.sendWhatsApp(id, req.user.id);
    return res.flash(r.ok ? `${S.INSTRUMENTS[inst].short} enviado pelo WhatsApp.` : `Link criado, mas o WhatsApp falhou: ${r.error}. Copie o link abaixo.`, r.ok ? 'ok' : 'warn').redirect(back(p.id));
  }
  res.flash(req.body.mode === 'portal' ? `${S.INSTRUMENTS[inst].short} disponível no portal do paciente.` : `Link do ${S.INSTRUMENTS[inst].short} criado: ${S.urlOf(id)}`).redirect(back(p.id));
});
staff.get('/aplicar/:pid/:inst', async (req, res, next) => {
  const p = await patientOf(req, req.params.pid); const I = S.INSTRUMENTS[req.params.inst];
  if (!p || !I) return next();
  send(res, page(req, { title: I.short, active: 'pacientes', body: html`<header class="ph"><div><p class="eyebrow">${nm(p)} · aplicação na sessão</p><h1>${I.title}</h1></div><div class="ph-actions"><a class="btn ghost" href="${back(p.id)}">Voltar</a></div></header>
    <section class="card">${scaleForm(I.key, { submit: 'Salvar respostas', staff: true })}</section>` }));
});
staff.post('/aplicar/:pid/:inst', async (req, res, next) => {
  const p = await patientOf(req, req.params.pid); const I = S.INSTRUMENTS[req.params.inst];
  if (!p || !I) return next();
  const id = await S.create(p.id, I.key, { via: 'sessao', userId: req.user.id, days: 1 });
  const r = await S.answer(id, readAnswers(I.key, req.body), req.body.func);
  if (!r || r.error) { await q("UPDATE scale_apps SET status = 'cancelado' WHERE id = ?", [id]); return res.flash(r?.error || 'Não foi possível salvar.', 'err').redirect(`/escalas/aplicar/${p.id}/${I.key}`); }
  if (r.alert) await q('UPDATE scale_apps SET alert_seen_at = NOW(), alert_seen_by = ? WHERE id = ?', [req.user.id, id]); // aplicado com a psicóloga presente
  await audit(req, 'escala-aplicar', `patient:${p.id} ${I.key}`);
  res.flash(`${I.short}: ${resSummary(I, r)}.${r.alert ? ` Atenção: ${r.alerts[0]}` : ''}`, r.alert ? 'warn' : 'ok').redirect(back(p.id, I.key));
});
staff.post('/plano', async (req, res, next) => {
  const p = await patientOf(req, req.body.patient_id); if (!p) return next();
  const every = [0, 14, 28, 56, 84].includes(int(req.body.every)) ? int(req.body.every) : 0;
  await S.setPlan(p.id, req.body.instrument, every, req.user.id);
  await audit(req, 'escala-plano', `patient:${p.id} ${req.body.instrument} ${every}`);
  res.flash(every ? `Reaplicação automática a cada ${every / 7} semanas (pelo WhatsApp ou portal).` : 'Reaplicação automática desligada.').redirect(back(p.id, req.body.instrument));
});
staff.post('/:id/cancelar', async (req, res, next) => {
  const a = await appOf(req); if (!a) return next();
  await q("UPDATE scale_apps SET status = 'cancelado' WHERE id = ? AND status = 'pendente'", [a.id]);
  res.flash('Envio cancelado.').redirect(back(a.patient_id));
});
staff.post('/:id/visto', async (req, res, next) => {
  const a = await appOf(req); if (!a) return next();
  await q('UPDATE scale_apps SET alert_seen_at = NOW(), alert_seen_by = ? WHERE id = ?', [req.user.id, a.id]);
  await audit(req, 'escala-alerta-visto', `scale:${a.id}`);
  res.redirect(back(a.patient_id));
});

// ---------- catálogo de instrumentos ----------
export const catalog = router();
const ageTxt = (I) => (I.ages ? (I.ages[1] >= 99 ? `a partir de ${I.ages[0]} anos` : `${I.ages[0]} a ${I.ages[1]} anos`) : '');
catalog.get('/', (req, res) => {
  const qy = String(req.query.q || '').trim().toLowerCase(); const cat = String(req.query.cat || '');
  const all = Object.values(S.INSTRUMENTS);
  const list = all.filter((I) => (!cat || I.category === cat) && (!qy || `${I.short} ${I.title} ${I.domain}`.toLowerCase().includes(qy)));
  const cats = [...new Set(all.map((I) => I.category))];
  send(res, page(req, { title: 'Instrumentos', active: 'instrumentos', body: html`<header class="ph"><div><p class="eyebrow">Avaliação e acompanhamento</p><h1>Instrumentos</h1>
      <p class="muted">${all.length} instrumentos de uso livre, com versão brasileira. Aplique pela ficha do paciente (aba Escalas): na sessão, por link, WhatsApp ou portal.</p></div></header>
    <form class="filters" method="get"><input type="search" name="q" value="${req.query.q || ''}" placeholder="Buscar por nome ou tema" aria-label="Buscar">
      <select name="cat" data-autosubmit><option value="">Todas as áreas</option>${cats.map((c) => html`<option value="${c}" ${c === cat ? raw('selected') : ''}>${CATEGORY[c] || c}</option>`)}</select></form>
    <div class="ins-grid">${list.map((I) => html`<a class="ins-card" href="/instrumentos/${I.key}"><h3>${I.short}</h3><p class="small">${I.title}</p><p class="muted small">${I.domain}</p>
      <div class="ins-meta"><span>${I.itemDefs.length} itens</span><span>~${I.minutes} min</span>${ageTxt(I) ? html`<span>${ageTxt(I)}</span>` : ''}<span>${RESPONDENT[I.respondent]}</span></div></a>`)}</div>
    ${list.length ? '' : html`<p class="muted">Nenhum instrumento encontrado.</p>`}
    <p class="muted small">Só entram aqui instrumentos de uso livre cuja versão brasileira e licença foram conferidas na fonte oficial. Testes de uso restrito (SATEPSI/editoras) não são reproduzidos.</p>` }));
});
catalog.get('/:key', (req, res, next) => {
  const I = S.INSTRUMENTS[req.params.key]; if (!I) return next();
  send(res, page(req, { title: I.short, active: 'instrumentos', body: html`<header class="ph"><div><p class="eyebrow"><a class="link" href="/instrumentos">Instrumentos</a> · ${CATEGORY[I.category] || ''}</p><h1>${I.title}</h1><p class="muted">${I.domain}</p></div></header>
    <section class="card"><h2>Resumo</h2><ul class="plain">
      <li><b>Itens:</b> ${I.itemDefs.length} · <b>Tempo:</b> cerca de ${I.minutes} min · <b>Público:</b> ${ageTxt(I) || '—'} · <b>Quem responde:</b> ${RESPONDENT[I.respondent]}</li>
      <li><b>Pontuação:</b> ${I.scales.map((sc) => `${sc.label} (${sc.rule === 'mean' ? 'média' : sc.rule === 'count' ? `nº de itens ≥ ${sc.atLeast}` : 'soma'}${sc.mult > 1 ? ` × ${sc.mult}` : ''}, 0–${sc.max})`).join('; ')}</li>
      ${I.bands.length ? html`<li><b>Faixas:</b> ${I.bands.map(([a, b, l]) => `${a}–${b} ${l.toLowerCase()}`).join(' · ')}</li>` : ''}
      ${I.alerts.length ? html`<li><b>Alerta automático:</b> ${I.alerts.map((a) => `item ${a.idx + 1}`).join(', ')} (você recebe uma notificação na hora)</li>` : ''}
      ${I.note ? html`<li>${I.note}</li>` : ''}
      <li><b>Fonte:</b> ${I.source}</li><li><b>Licença:</b> ${I.license}</li>${I.validation ? html`<li><b>Validação brasileira:</b> ${I.validation}</li>` : ''}</ul></section>
    <section class="card"><h2>Itens</h2><p class="sc-intro">${I.intro}</p><ol class="sc-ans">${I.itemDefs.map((it) => html`<li><span>${it.t}${it.rev ? html` <small class="muted">(invertido)</small>` : ''}</span></li>`)}</ol>
      <p class="muted small">Opções: ${I.options.map(([l, v]) => `${v} = ${l}`).join(' · ')}</p></section>` }));
});

// ---------- página do paciente (link) ----------
export const publicScale = router();
async function shellPub(req, title, inner) {
  const clinic = await Fin.clinic();
  return bare(title, html`<main class="legal scale-pub">${logoTag('legal-logo-img', 150)}${inner}
    <p class="muted small">Dúvidas: WhatsApp ${clinic.phone} · Em caso de crise: CVV 188 (24 h) · SAMU 192</p></main>`, 'bare legal-page', req);
}
const loadPub = async (tok) => { const id = S.idOfToken(tok); return id ? one('SELECT s.*, p.name, p.social_name FROM scale_apps s JOIN patients p ON p.id = s.patient_id WHERE s.id = ?', [id]) : null; };
publicScale.get('/:tok', async (req, res) => {
  const a = await loadPub(req.params.tok);
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  if (!a || a.status === 'cancelado') return res.status(404).send(String(await shellPub(req, 'Link inválido', html`<h1>Link inválido</h1><p>Este questionário não existe ou foi cancelado.</p>`)));
  const I = S.INSTRUMENTS[a.instrument];
  if (a.status === 'respondido') return send(res, await shellPub(req, I.short, html`<h1>Questionário já respondido</h1><p>Obrigado, ${WA.firstName(a)}! Suas respostas já foram enviadas.</p>`));
  if (String(a.expires_at) < new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 19).replace('T', ' ')) return send(res, await shellPub(req, I.short, html`<h1>Prazo encerrado</h1><p>O prazo para responder terminou. Peça um novo link à sua psicóloga.</p>`));
  if (!a.opened_at) await q('UPDATE scale_apps SET opened_at = NOW() WHERE id = ?', [a.id]);
  send(res, await shellPub(req, I.short, html`<h1>Olá, ${WA.firstName(a)}!</h1><p class="lead">${I.title}</p>${scaleForm(I.key)}`));
});
publicScale.post('/:tok', async (req, res) => {
  const a = await loadPub(req.params.tok);
  if (!a || a.status !== 'pendente') return res.redirect(`/e/${req.params.tok}`);
  const r = await S.answer(a.id, readAnswers(a.instrument, req.body), req.body.func);
  if (!r || r.error) return res.redirect(`/e/${req.params.tok}`);
  res.set('Cache-Control', 'no-store');
  send(res, await shellPub(req, 'Obrigado', thanks(r)));
});
export { readAnswers };
