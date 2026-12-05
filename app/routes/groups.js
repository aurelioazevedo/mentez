// Agenda → Grupos: atendimento em grupo.
// Cadastro do grupo, participantes (com fila de espera própria), encontros (um bloco na agenda),
// presença de cada um, registro do encontro (só a equipe do grupo) e evolução individual de cada participante.
import { q, one, audit } from '../lib/db.js';
import { page, agendaTabs, html, raw, brDate, money, weekday } from '../lib/html.js';
import { router, send, int, str } from '../lib/router.js';
import { can, ownOnly, patientScope, canSeePatient, proName, forbidden } from '../lib/perm.js';
import * as G from '../lib/groups.js';
import * as Flow from '../lib/flow.js';
import * as Rec from '../lib/records.js';
import * as Consent from '../lib/consent.js';
import * as Tenancy from '../lib/tenancy.js';
import { todayLocal, addMinutes, isYmd, isHm, longDate } from '../lib/time.js';

const r = router();
const BASE = '/agenda/grupos';
const nm = (p) => p.social_name || p.name;
const first = (p) => String(nm(p)).trim().split(/\s+/)[0];
const pros = () => q("SELECT id, name, title, crp, (google_refresh_enc IS NOT NULL AND google_error IS NULL) gconn FROM users WHERE active = 1 AND role IN ('admin','psicologo') ORDER BY role = 'admin' DESC, name");
const baseUrl = (req) => (Tenancy.env('PUBLIC_URL') || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const sel = (on) => (on ? raw('selected') : '');
const whenTxt = (at) => `${weekday(at)}, ${brDate(at)} às ${String(at).slice(11, 16)}`;
const slotTxt = (g) => (g.weekday !== null && g.weekday !== undefined && g.time ? `${G.DAYS[g.weekday]}s, ${g.time}` : 'Sem horário fixo');

async function loadGroup(req, id) {
  const g = await G.get(int(id));
  if (!g) return null;
  if (!G.canSee(req.user, g)) throw forbidden();
  return g;
}
async function loadSession(req, id) {
  const s = await G.session(int(id));
  if (!s) return null;
  const g = await loadGroup(req, s.group_id);
  return g ? { s, g } : null;
}
// Pacientes que o usuário pode pôr no grupo
async function patientsFor(req) {
  const sc = patientScope(req.user);
  return q(`SELECT p.id, p.name, p.social_name, p.owner_id, p.phone FROM patients p WHERE p.status IN ('ativo','pausa') AND p.demo = 0 ${sc.sql} ORDER BY p.name`, sc.params);
}

// ---------- lista ----------
r.get('/', async (req, res) => {
  const all = req.query.todos === '1';
  const groups = await G.list(req.user, { all });
  const next = {};
  for (const g of groups) next[g.id] = await one("SELECT starts_at FROM group_sessions WHERE group_id = ? AND status = 'agendada' AND starts_at >= NOW() ORDER BY starts_at LIMIT 1", [g.id]);
  send(res, page(req, {
    title: 'Grupos', active: 'agenda',
    body: html`<header class="ph"><div><p class="eyebrow">Agenda</p><h1>Grupos</h1>
        <p class="muted">Atendimento em grupo: cada encontro aparece como um só bloco na agenda, mas lembrete, presença, cobrança e evolução continuam individuais — nenhum participante vê os dados dos outros.</p></div>
      <div class="ph-actions"><a class="btn" href="${BASE}/novo">+ Novo grupo</a></div></header>
    ${agendaTabs('grupos')}
    ${groups.length ? html`<div class="grp-list">${groups.map((g) => html`<a class="card grp-card ${g.active ? '' : 'off'}" href="${BASE}/${g.id}">
        <div class="grp-top"><b>${g.name}</b>${g.active ? '' : html`<span class="badge b-cancelada">Encerrado</span>`}</div>
        <small class="muted">${g.kind || 'Grupo'} · ${g.modality === 'online' ? 'On-line' : 'Presencial'}${g.place ? ` · ${g.place}` : ''}</small>
        <p>${slotTxt(g)} · ${g.duration_min} min</p>
        <p class="grp-occ"><span class="grp-bar"><i style="width:${Math.min(100, Math.round((g.n_active / g.capacity) * 100))}%"></i></span> ${g.n_active}/${g.capacity} vagas ocupadas${g.n_wait ? html` · <b>${g.n_wait}</b> na espera` : ''}</p>
        <small>${proName({ name: g.pro_name, title: g.pro_title })}${g.co_name ? ` e ${proName({ name: g.co_name, title: g.co_title })}` : ''}</small>
        <small class="muted">${next[g.id] ? `Próximo encontro: ${whenTxt(next[g.id].starts_at)}` : 'Nenhum encontro marcado'}</small>
      </a>`)}</div>`
    : html`<section class="card empty"><h2>Nenhum grupo ainda</h2><p class="muted">Cadastre um grupo com o dia e o horário fixos, as vagas e o valor por participante. Depois, inclua os pacientes e marque os encontros.</p><a class="btn" href="${BASE}/novo">Cadastrar o primeiro grupo</a></section>`}
    <p class="muted small">${all ? html`<a class="link" href="${BASE}">Mostrar só os grupos ativos</a>` : html`<a class="link" href="${BASE}?todos=1">Mostrar também os grupos encerrados</a>`}</p>`,
  }));
});

// ---------- cadastro ----------
async function groupForm(req, g, action, title) {
  const list = await pros();
  const own = ownOnly(req.user);
  const owner = g.owner_id || req.user.id;
  return html`<form method="post" action="${action}" class="card form-grid grp-form">
    <h2 class="span2">${title}</h2>
    <label class="fld span2"><span>Nome do grupo *</span><input name="name" required maxlength="120" value="${g.name || ''}" placeholder="Ex.: Grupo de ansiedade — quintas"></label>
    <label class="fld"><span>Tipo</span><input name="kind" list="grp-kinds" maxlength="60" value="${g.kind || ''}" placeholder="Psicoterapia de grupo"><datalist id="grp-kinds">${G.KINDS.map((k) => html`<option value="${k}">`)}</datalist></label>
    <label class="fld"><span>Vagas</span><input type="number" name="capacity" min="2" max="60" value="${g.capacity || 8}"></label>
    <label class="fld"><span>Profissional responsável *</span><select name="owner_id" ${own ? raw('disabled') : ''}>${list.map((u) => html`<option value="${u.id}" ${sel(u.id === owner)}>${proName(u)}</option>`)}</select>
      ${own ? html`<input type="hidden" name="owner_id" value="${owner}">` : ''}</label>
    <label class="fld"><span>Co-terapeuta <small class="muted">(opcional)</small></span><select name="cotherapist_id"><option value="">Sem co-terapeuta</option>${list.filter((u) => u.id !== owner || !g.id).map((u) => html`<option value="${u.id}" ${sel(u.id === g.cotherapist_id)}>${proName(u)}</option>`)}</select></label>
    <label class="fld"><span>Dia fixo</span><select name="weekday"><option value="">Sem dia fixo</option>${[1, 2, 3, 4, 5, 6, 0].map((d) => html`<option value="${d}" ${sel(g.weekday === d)}>${G.DAYS[d]}</option>`)}</select></label>
    <label class="fld"><span>Horário</span><input type="time" name="time" step="300" value="${g.time || ''}"></label>
    <label class="fld"><span>Duração do encontro (min)</span><input type="number" name="duration_min" min="20" max="240" value="${g.duration_min || 90}"></label>
    <label class="fld"><span>Valor por participante, por encontro (R$)</span><input name="fee" inputmode="decimal" value="${g.fee != null ? String(g.fee).replace('.', ',') : ''}" placeholder="Ex.: 90,00"><small class="muted">Vazio ou zero: sem cobrança.</small></label>
    <label class="fld"><span>Modalidade</span><select name="modality" data-grp-mod><option value="presencial" ${sel(g.modality !== 'online')}>Presencial</option><option value="online" ${sel(g.modality === 'online')}>On-line</option></select></label>
    <label class="fld"><span>Sala / local</span><input name="place" maxlength="120" value="${g.place || ''}" placeholder="Ex.: Sala 2"></label>
    <fieldset class="fld span2 grp-online"><legend>Sala on-line — a mesma para todo o grupo</legend>
      <label class="fld check"><input type="radio" name="tele_provider" value="meet" ${(g.tele_provider || (g.id ? 'manual' : 'meet')) === 'meet' ? raw('checked') : ''}><span><b>Google Meet — criar o link automaticamente</b><br><small class="muted">O link é criado pela Google Agenda do(a) responsável (um evento semanal “Grupo · nome”, sem nome de participante).${list.some((u) => u.id === owner && !u.gconn) ? html` <b>${(list.find((u) => u.id === owner)?.name || '').split(' ')[0]} ainda não conectou a Google Agenda</b> — conecte em <a class="link" href="/conta">Minha conta</a>.` : ''}</small></span></label>
      <label class="fld check"><input type="radio" name="tele_provider" value="manual" ${(g.tele_provider || (g.id ? 'manual' : 'meet')) === 'manual' ? raw('checked') : ''}><span>Usar um link que eu já tenho (Meet, Zoom…)</span></label>
      <label class="fld grp-link"><span>Link da sala</span><input name="meeting_link" type="url" maxlength="500" value="${g.tele_provider === 'meet' ? '' : g.meeting_link || ''}" placeholder="https://…"></label>
      ${g.tele_provider === 'meet' && g.meeting_link ? html`<p class="muted small grp-meet-now">Link atual do Meet: <a class="link" href="${g.meeting_link}" target="_blank" rel="noopener">${g.meeting_link}</a></p>` : ''}
      <small class="muted">Cada participante recebe o link no próprio lembrete, sem ver quem mais participa.</small>
    </fieldset>
    <label class="fld span2"><span>Observação para a equipe</span><input name="notes" maxlength="500" value="${g.notes || ''}"></label>
    <div class="actions span2"><button class="btn">${g.id ? 'Salvar' : 'Cadastrar grupo'}</button><a class="btn ghost" href="${g.id ? `${BASE}/${g.id}` : BASE}">Cancelar</a></div>
  </form>`;
}
function checkForm(req, d) {
  if (!d.name) return 'Informe o nome do grupo.';
  if (!d.owner_id) return 'Escolha o(a) profissional responsável.';
  if (ownOnly(req.user) && d.owner_id !== req.user.id && d.cotherapist_id !== req.user.id) return 'Você precisa ser o(a) responsável ou o(a) co-terapeuta do grupo.';
  if (d.cotherapist_id === d.owner_id) d.cotherapist_id = null;
  if (d.modality === 'online' && d.tele_provider === 'manual' && d.meeting_link && !/^https:\/\//i.test(d.meeting_link)) return 'O link da sala on-line precisa começar com https://';
  return null;
}
r.get('/novo', async (req, res) => {
  send(res, page(req, { title: 'Novo grupo', active: 'agenda', body: html`<header class="ph"><div><p class="eyebrow">Agenda · Grupos</p><h1>Novo grupo</h1></div></header>
    ${agendaTabs('grupos')}${await groupForm(req, {}, BASE, 'Dados do grupo')}` }));
});
r.post('/', async (req, res) => {
  const d = G.readForm(req.body, { int, str });
  if (ownOnly(req.user)) d.owner_id = req.user.id;
  const err = checkForm(req, d);
  if (err) return res.flash(err, 'err').redirect(`${BASE}/novo`);
  if (d.tele_provider === 'meet') d.meeting_link = null;
  const id = await G.create(d, req.user.id);
  await audit(req, 'grupo-criar', `group:${id}`);
  const meet = d.tele_provider === 'meet' ? await G.syncMeet(id) : {};
  res.flash(`Grupo cadastrado.${meet.link ? ' Link do Google Meet criado.' : ''} Agora inclua os participantes e marque os encontros.${meet.error ? ` Atenção: ${meet.error}` : ''}`, meet.error ? 'warn' : 'ok').redirect(`${BASE}/${id}`);
});

// ---------- encontro: presença, registro do grupo e evoluções ----------
r.get('/encontro/:sid', async (req, res, next) => {
  const x = await loadSession(req, req.params.sid);
  if (!x) return next();
  const { s, g } = x;
  const appts = await G.sessionAppts(s.id);
  const staff = G.isStaff(req.user, g);
  const clin = staff && can(req.user, 'prontuario');
  const fin = can(req.user, 'financeiro') || can(req.user, 'meufin');
  const n = G.note(s);
  const evo = {};
  if (clin) {
    for (const a of appts) {
      const rec = await one("SELECT id, content_enc, format FROM records WHERE appointment_id = ? AND patient_id = ? AND author_id = ? AND kind = 'evolucao' ORDER BY id DESC LIMIT 1", [a.id, a.patient_id, req.user.id]);
      if (rec) evo[a.id] = (await Rec.get(rec.id, a.patient_id, req.user.id))?.text || '';
    }
  }
  const past = s.starts_at <= `${todayLocal()} 23:59:59`;
  const present = appts.filter((a) => a.status === 'realizada');
  send(res, page(req, {
    title: `Encontro — ${g.name}`, active: 'agenda',
    body: html`<header class="ph"><div><p class="eyebrow"><a href="${BASE}/${g.id}">${g.name}</a> · ${weekday(s.starts_at)}, ${longDate(s.starts_at.slice(0, 10))} · ${s.starts_at.slice(11, 16)}–${addMinutes(s.starts_at, s.duration_min).slice(11, 16)}</p>
        <h1>Encontro do grupo</h1>
        <p class="muted">${g.modality === 'online' ? 'On-line' : 'Presencial'}${g.place ? ` · ${g.place}` : ''} · ${proName({ name: g.pro_name, title: g.pro_title })}${g.co_name ? ` e ${proName({ name: g.co_name, title: g.co_title })}` : ''}</p></div>
      <div class="ph-actions">${s.status === 'cancelada' ? html`<span class="badge b-cancelada">Cancelado</span>` : html`<span class="badge b-${s.status}">${s.status === 'realizada' ? 'Realizado' : 'Marcado'}</span>
        ${g.modality === 'online' && g.meeting_link ? html`<a class="btn" href="${g.meeting_link}" target="_blank" rel="noopener">Abrir a sala on-line</a>` : ''}`}</div></header>
    ${agendaTabs('grupos')}
    ${s.status === 'cancelada' ? html`<p class="flash warn">Este encontro foi cancelado. As sessões dos participantes foram canceladas sem cobrança.</p>` : ''}
    <form method="post" action="${BASE}/encontro/${s.id}/presenca" class="card grp-att">
      <h2>Presença <small class="muted">${present.length} de ${appts.length} vieram</small></h2>
      ${!past && s.status !== 'cancelada' ? html`<p class="muted small">Marque a presença no dia do encontro. Antes disso, aqui aparece quem confirmou pelo lembrete.</p>` : ''}
      ${appts.length ? html`<ul class="list grp-att-list">${appts.map((a) => html`<li>
        <div class="grp-who"><b>${nm(a)}</b>
          ${(() => { const wa = a.wa_reply === 'confirmou' ? '✓ confirmou' : a.wa_reply === 'remarcar' ? 'pediu para remarcar' : a.wa_reminder_at ? 'lembrete enviado' : '';
            const pay = fin && a.pay_id ? html`<a class="link" href="/financeiro/${a.pay_id}">${a.pay_paid ? 'pago' : 'cobrança em aberto — Pix, recibo e nota'}</a>` : '';
            return wa || pay ? html`<small class="muted">${wa}${wa && pay ? ' · ' : ''}${pay}</small>` : ''; })()}</div>
        <div class="seg grp-seg" role="radiogroup" aria-label="Presença de ${first(a)}">
          ${['realizada', 'falta', 'cancelada', 'agendada'].map((st) => html`<label><input type="radio" name="att_${a.id}" value="${st}" ${(a.status === st || (st === 'agendada' && ['confirmada', 'aguardando', 'em_atendimento'].includes(a.status))) ? raw('checked') : ''} ${s.status === 'cancelada' ? raw('disabled') : ''}><span>${G.ATT[st]}</span></label>`)}
        </div></li>`)}</ul>` : html`<p class="muted">Nenhum participante neste encontro.</p>`}
      ${s.status !== 'cancelada' && appts.length ? html`<div class="actions"><button class="btn">Salvar presença</button></div>
      <p class="muted small">“Veio” gera a cobrança da sessão com o valor do grupo${g.fee ? ` (${money(g.fee)})` : ''}; “Faltou” segue a regra de faltas da clínica; “Justificou” não cobra.</p>` : ''}
    </form>

    ${clin ? html`<form method="post" action="${BASE}/encontro/${s.id}/registro" class="card grp-rec">
      <h2>Registro do encontro <small class="muted">— só a equipe do grupo lê</small></h2>
      <p class="muted small">Fica no grupo, não no prontuário de cada participante.</p>
      <label class="fld"><span>Tema</span><input name="theme" maxlength="300" value="${n.theme || ''}"></label>
      <label class="fld"><span>Dinâmica / técnica usada</span><textarea name="dynamic" rows="3">${n.dynamic || ''}</textarea></label>
      <label class="fld"><span>Clima do grupo e processo</span><textarea name="mood" rows="3">${n.mood || ''}</textarea></label>
      <label class="fld"><span>Combinados e próximo encontro</span><textarea name="next" rows="2">${n.next || ''}</textarea></label>
      <h3>Evolução de cada participante <small class="muted">— vai para o prontuário de cada um</small></h3>
      <p class="flash warn small">Escreva só sobre a pessoa: não cite nomes, falas ou detalhes dos outros participantes.</p>
      ${present.length ? present.map((a) => html`<label class="fld"><span>${nm(a)}</span><textarea name="evo_${a.id}" rows="3" placeholder="Como ${first(a)} participou, o que trouxe, como reagiu…">${evo[a.id] || ''}</textarea></label>`)
      : html`<p class="muted small">Marque a presença primeiro: aparece um campo de evolução para cada participante que veio.</p>`}
      <div class="actions"><button class="btn">Salvar registro</button></div>
    </form>` : staff ? '' : html`<p class="muted small">O registro do encontro e as evoluções ficam só com a equipe do grupo.</p>`}

    ${s.status === 'agendada' && !appts.some((a) => a.status === 'realizada') ? html`<form method="post" action="${BASE}/encontro/${s.id}/cancelar" data-confirm="Cancelar este encontro? As sessões de todos os participantes serão canceladas, sem cobrança. Avise o grupo.">
      <button class="btn ghost danger-text">Cancelar o encontro</button></form>` : ''}`,
  }));
});

r.post('/encontro/:sid/presenca', async (req, res, next) => {
  const x = await loadSession(req, req.params.sid);
  if (!x) return next();
  const { s } = x;
  if (s.status === 'cancelada') return res.redirect(`${BASE}/encontro/${s.id}`);
  let n = 0;
  for (const a of await G.sessionAppts(s.id)) {
    const want = req.body[`att_${a.id}`];
    if (!['realizada', 'falta', 'cancelada', 'agendada'].includes(want)) continue;
    const cur = ['confirmada', 'aguardando', 'em_atendimento'].includes(a.status) ? 'agendada' : a.status;
    if (want === cur) continue;
    await Flow.setStatus(a.id, want, req.user.id);
    n += 1;
  }
  await G.refreshSession(s.id);
  await audit(req, 'grupo-presenca', `group_session:${s.id} n:${n}`);
  res.flash(n ? 'Presença salva.' : 'Nada mudou.', 'ok').redirect(`${BASE}/encontro/${s.id}`);
});

r.post('/encontro/:sid/registro', async (req, res, next) => {
  const x = await loadSession(req, req.params.sid);
  if (!x) return next();
  const { s, g } = x;
  if (!G.isStaff(req.user, g) || !can(req.user, 'prontuario')) throw forbidden();
  await G.saveNote(s.id, req.body, req.user.id);
  let n = 0;
  for (const a of await G.sessionAppts(s.id)) {
    if (a.status !== 'realizada') continue;
    const text = String(req.body[`evo_${a.id}`] ?? '').trim().slice(0, 20000);
    const rec = await one("SELECT id FROM records WHERE appointment_id = ? AND patient_id = ? AND author_id = ? AND kind = 'evolucao' ORDER BY id DESC LIMIT 1", [a.id, a.patient_id, req.user.id]);
    const d = { content: text, format: 'texto', kind: 'evolucao', demand: '', diagnosis: null };
    if (rec) {
      const old = await Rec.get(rec.id, a.patient_id, req.user.id);
      if (text && old?.text !== text) { await Rec.update(rec.id, { ...d, demand: old.demandStored ? old.demand : '', diagnosis: old.hypothesis || old.cid10.length || old.cid11.length ? { hypothesis: old.hypothesis, cid10: old.cid10, cid11: old.cid11 } : null }, a.starts_at.slice(0, 10)); n += 1; }
    } else if (text) { await Rec.create(a.patient_id, req.user.id, d, { date: a.starts_at.slice(0, 10), apptId: a.id }); n += 1; }
  }
  await audit(req, 'grupo-registro', `group_session:${s.id} evolucoes:${n}`);
  res.flash(`Registro do encontro salvo${n ? ` · ${n} evolução(ões) no prontuário` : ''}.`, 'ok').redirect(`${BASE}/encontro/${s.id}`);
});

r.post('/encontro/:sid/cancelar', async (req, res, next) => {
  const x = await loadSession(req, req.params.sid);
  if (!x) return next();
  await G.cancelSession(x.s.id);
  await audit(req, 'grupo-encontro-cancelar', `group_session:${x.s.id}`);
  res.flash('Encontro cancelado. Lembre-se de avisar os participantes.', 'ok').redirect(`${BASE}/${x.g.id}`);
});

// ---------- grupo ----------
r.get('/:gid', async (req, res, next) => {
  if (!/^\d+$/.test(req.params.gid)) return next();
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  const ms = await G.members(g.id);
  const act = ms.filter((m) => m.status === 'ativo'); const wait = ms.filter((m) => m.status === 'espera'); const left = ms.filter((m) => m.status === 'saiu');
  const inG = new Set(ms.filter((m) => m.status !== 'saiu').map((m) => m.patient_id));
  const pts = (await patientsFor(req)).filter((p) => !inG.has(p.id));
  const upcoming = await G.sessions(g.id); const past = await G.sessions(g.id, { past: true, limit: 12 });
  const full = act.length >= g.capacity;
  const termOn = (await Consent.templates()).sigilo_grupo?.active;
  const seeName = (m) => canSeePatient(req.user, { owner_id: m.p_owner });
  const term = (m) => (m.term_status === 'aceito' ? html`<span class="wa-tag ok">✓ Termo de sigilo aceito${m.term_at ? ` em ${brDate(m.term_at)}` : ''}</span>`
    : m.term_status === 'pendente' ? html`<span class="wa-tag">Termo de sigilo enviado</span>` : m.term_status === 'recusado' ? html`<span class="wa-tag warn">Recusou o termo de sigilo</span>` : html`<span class="wa-tag warn">Sem termo de sigilo</span>`);
  send(res, page(req, {
    title: g.name, active: 'agenda',
    body: html`<header class="ph"><div><p class="eyebrow"><a href="${BASE}">Grupos</a> · ${g.kind || 'Grupo'}</p><h1>${g.name}</h1>
        <p class="muted">${slotTxt(g)} · ${g.duration_min} min · ${g.modality === 'online' ? 'On-line' : 'Presencial'}${g.place ? ` · ${g.place}` : ''} · ${g.fee ? `${money(g.fee)} por participante` : 'sem cobrança'}<br>
        ${proName({ name: g.pro_name, title: g.pro_title })}${g.co_name ? html` · co-terapeuta: ${proName({ name: g.co_name, title: g.co_title })}` : ''}</p></div>
      <div class="ph-actions"><a class="btn ghost" href="${BASE}/${g.id}/editar">Editar</a>
        <form method="post" action="${BASE}/${g.id}/ativo" ${g.active ? raw('data-confirm="Encerrar o grupo? Os encontros futuros serão cancelados (sem cobrança)."') : ''}><input type="hidden" name="on" value="${g.active ? 0 : 1}"><button class="btn ghost">${g.active ? 'Encerrar grupo' : 'Reabrir grupo'}</button></form></div></header>
    ${agendaTabs('grupos')}
    ${!g.active ? html`<p class="flash warn">Grupo encerrado.</p>` : ''}
    ${g.active && g.modality === 'online' ? html`<section class="card grp-meet">
      ${g.meeting_link ? html`<p><b>Sala on-line${g.tele_provider === 'meet' ? ' (Google Meet)' : ''}:</b> <a class="link" href="${g.meeting_link}" target="_blank" rel="noopener">${g.meeting_link}</a> <button type="button" class="chip" data-copy-text="${g.meeting_link}">Copiar</button></p>
        ${g.tele_provider === 'meet' ? html`<form method="post" action="${BASE}/${g.id}/meet" data-confirm="Criar um novo link do Meet? O link atual deixa de ser usado nos próximos encontros."><input type="hidden" name="novo" value="1"><button class="chip">Gerar novo link</button></form>` : ''}`
      : g.tele_provider === 'meet' ? html`<p class="flash warn">O link do Google Meet ainda não foi criado.${g.google_error ? ` ${g.google_error}` : ''}</p>
        <form method="post" action="${BASE}/${g.id}/meet"><button class="btn">Criar link do Meet</button></form>`
      : html`<p class="flash warn">Grupo on-line sem link da sala. <a class="link" href="${BASE}/${g.id}/editar">Escolher o Google Meet ou informar um link</a>.</p>`}
    </section>` : ''}
    <div class="grp-cols">
    <section class="card">
      <h2>Participantes <small class="muted">${act.length}/${g.capacity}</small></h2>
      ${act.length ? html`<ul class="list grp-mem">${act.map((m) => html`<li><div><b>${seeName(m) ? html`<a href="/pacientes/${m.patient_id}">${nm(m)}</a>` : nm(m)}</b> <small class="muted">desde ${brDate(m.joined_at)}</small><br>${term(m)}</div>
        <div class="grp-acts">${termOn ? html`<form method="post" action="${BASE}/${g.id}/participantes/${m.patient_id}/termo"><button class="chip">${m.term_status === 'aceito' ? 'Reenviar termo' : 'Enviar termo de sigilo'}</button></form>` : ''}
          <form method="post" action="${BASE}/${g.id}/participantes/${m.patient_id}/sair" data-confirm="${first(m)} sai do grupo? As sessões futuras no grupo serão canceladas."><button class="chip">Saiu do grupo</button></form></div></li>`)}</ul>`
      : html`<p class="muted">Nenhum participante ainda.</p>`}
      ${g.active ? html`<form method="post" action="${BASE}/${g.id}/participantes" class="grp-add">
        <label class="fld"><span>Incluir paciente</span><select name="patient_id" required data-patient-combo data-quick="${can(req.user, 'cadastro') ? 1 : 0}" data-prof="${g.owner_id || ''}"><option value="">Escolha…</option>${pts.map((p) => html`<option value="${p.id}" data-phone="${p.phone || ''}">${nm(p)}</option>`)}</select></label>
        <label class="fld check"><input type="checkbox" name="espera" value="1" ${full ? raw('checked disabled') : ''}><span>Pôr na fila de espera do grupo${full ? ' (grupo cheio)' : ''}</span></label>
        <div class="actions"><button class="btn">${full ? 'Pôr na espera' : 'Incluir'}</button></div>
        <p class="muted small">Quem entra ganha uma sessão em cada encontro já marcado a partir de hoje. ${termOn ? 'Envie o termo de sigilo do grupo a cada participante.' : ''}</p>
      </form>` : ''}
      ${wait.length ? html`<h3>Fila de espera do grupo</h3><ol class="list grp-mem">${wait.map((m) => html`<li><div><b>${nm(m)}</b> <small class="muted">desde ${brDate(m.created_at)}</small></div>
        <div class="grp-acts">${!full ? html`<form method="post" action="${BASE}/${g.id}/participantes/${m.patient_id}/ativar"><button class="chip">Entrar no grupo</button></form>` : ''}
          <form method="post" action="${BASE}/${g.id}/participantes/${m.patient_id}/espera-sair"><button class="chip">Tirar da espera</button></form></div></li>`)}</ol>` : ''}
      ${left.length ? html`<details><summary class="muted small">Já participaram (${left.length})</summary><ul class="list grp-mem">${left.map((m) => html`<li><div>${nm(m)} <small class="muted">${brDate(m.joined_at)} a ${brDate(m.left_at)}</small></div></li>`)}</ul></details>` : ''}
    </section>
    <section class="card">
      <h2>Encontros</h2>
      ${upcoming.length ? html`<ul class="list grp-ses">${upcoming.map((s) => html`<li class="${s.status === 'cancelada' ? 'muted' : ''}"><a href="${BASE}/encontro/${s.id}"><b>${whenTxt(s.starts_at)}</b></a>
        <small>${s.status === 'cancelada' ? 'cancelado' : `${s.n_in} participante(s)`}</small></li>`)}</ul>` : html`<p class="muted">Nenhum encontro marcado.</p>`}
      ${g.active ? html`<form method="post" action="${BASE}/${g.id}/encontros" class="form-grid grp-gen">
        ${g.weekday !== null && g.time ? html`<label class="fld"><span>Marcar as próximas</span><select name="weeks">${[1, 2, 4, 8, 12, 16].map((w) => html`<option value="${w}" ${sel(w === 4)}>${w} semana(s)</option>`)}</select></label>
        <label class="fld"><span>A partir de</span><input type="date" name="from" value="${todayLocal()}" min="${todayLocal()}"></label>
        <div class="actions span2"><button class="btn ghost" name="modo" value="semanas">Marcar encontros (${slotTxt(g)})</button></div>` : ''}
        <details class="span2"><summary class="muted small">Encontro avulso (outro dia ou horário)</summary><div class="form-grid">
          <label class="fld"><span>Data</span><input type="date" name="date" min="${todayLocal()}"></label>
          <label class="fld"><span>Horário</span><input type="time" name="time" step="300" value="${g.time || ''}"></label>
          <div class="actions span2"><button class="btn ghost" name="modo" value="avulso">Marcar encontro avulso</button></div></div></details>
      </form>` : ''}
      ${past.length ? html`<h3>Anteriores</h3><ul class="list grp-ses">${past.map((s) => html`<li class="${s.status === 'cancelada' ? 'muted' : ''}"><a href="${BASE}/encontro/${s.id}">${whenTxt(s.starts_at)}</a>
        <small>${s.status === 'cancelada' ? 'cancelado' : s.status === 'realizada' ? `${s.n_came} vieram` : 'presença não marcada'}</small></li>`)}</ul>` : ''}
    </section>
    </div>
    ${g.notes ? html`<p class="muted small">Observação: ${g.notes}</p>` : ''}`,
  }));
});

r.get('/:gid/editar', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  send(res, page(req, { title: 'Editar grupo', active: 'agenda', body: html`<header class="ph"><div><p class="eyebrow">Agenda · Grupos</p><h1>${g.name}</h1></div></header>
    ${agendaTabs('grupos')}${await groupForm(req, g, `${BASE}/${g.id}`, 'Editar grupo')}` }));
});
r.post('/:gid', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  const d = G.readForm(req.body, { int, str });
  if (ownOnly(req.user) && g.owner_id !== req.user.id) d.owner_id = g.owner_id;
  const err = checkForm(req, d);
  if (err) return res.flash(err, 'err').redirect(`${BASE}/${g.id}/editar`);
  if (d.tele_provider === 'meet') d.meeting_link = g.tele_provider === 'meet' ? g.meeting_link : null;
  await G.update(g.id, d);
  await audit(req, 'grupo-editar', `group:${g.id}`);
  const meet = await G.syncMeet(g.id); // cria, ajusta o horário ou remove o evento do Meet
  res.flash(`Grupo salvo.${meet.link && meet.link !== g.meeting_link ? ' Link do Google Meet criado.' : ''} Link e modalidade valem para os próximos encontros.${meet.error ? ` Atenção: ${meet.error}` : ''}`, meet.error ? 'warn' : 'ok').redirect(`${BASE}/${g.id}`);
});
r.post('/:gid/meet', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  const out = await G.syncMeet(g.id, { renew: req.body.novo === '1' });
  await audit(req, 'grupo-meet', `group:${g.id} ${out.link ? 'ok' : 'erro'}`);
  res.flash(out.link ? (req.body.novo === '1' ? 'Novo link do Meet criado. Os próximos lembretes já levam o link novo.' : 'Link do Google Meet pronto.') : out.error || 'Nada a fazer.', out.link ? 'ok' : 'err').redirect(`${BASE}/${g.id}`);
});
r.post('/:gid/ativo', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  await G.setActive(g.id, req.body.on === '1');
  await audit(req, req.body.on === '1' ? 'grupo-reabrir' : 'grupo-encerrar', `group:${g.id}`);
  res.flash(req.body.on === '1' ? 'Grupo reaberto.' : 'Grupo encerrado. Os encontros futuros foram cancelados.', 'ok').redirect(`${BASE}/${g.id}`);
});

r.post('/:gid/participantes', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  const p = await one('SELECT id, name, social_name, owner_id FROM patients WHERE id = ?', [int(req.body.patient_id)]);
  if (!p) return res.flash('Escolha o paciente.', 'err').redirect(`${BASE}/${g.id}`);
  if (!canSeePatient(req.user, p)) throw forbidden();
  const out = await G.addMember(g, p.id, { wait: !!req.body.espera });
  await audit(req, 'grupo-participante', `group:${g.id} patient:${p.id} ${out.status}`);
  const msg = out.already ? `${nm(p)} já participa do grupo.` : out.status === 'espera' ? `${nm(p)} entrou na fila de espera do grupo${out.full ? ' (grupo cheio)' : ''}.` : `${nm(p)} entrou no grupo${out.created ? ` e foi incluído(a) em ${out.created} encontro(s) já marcado(s)` : ''}.`;
  res.flash(msg, 'ok').redirect(`${BASE}/${g.id}`);
});
r.post('/:gid/participantes/:pid/:acao', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  const m = await G.memberOf(g.id, int(req.params.pid));
  if (!m) return next();
  const p = await one('SELECT * FROM patients WHERE id = ?', [m.patient_id]);
  const acao = req.params.acao;
  if (acao === 'sair') { await G.removeMember(g, m.patient_id); res.flash(`${nm(p)} saiu do grupo. As sessões futuras no grupo foram canceladas.`, 'ok'); }
  else if (acao === 'ativar') {
    if ((await G.activeCount(g.id)) >= g.capacity) res.flash('O grupo está cheio.', 'err');
    else { const out = await G.addMember(g, m.patient_id); res.flash(`${nm(p)} entrou no grupo${out.created ? ` e foi incluído(a) em ${out.created} encontro(s)` : ''}.`, 'ok'); }
  } else if (acao === 'espera-sair') { await G.dropWait(g, m.patient_id); res.flash(`${nm(p)} saiu da fila de espera do grupo.`, 'ok'); }
  else if (acao === 'termo') {
    const owner = await one('SELECT name, title, crp FROM users WHERE id = ?', [g.owner_id]);
    const out = await Consent.sendLink(p, ['sigilo_grupo'], req.user.id, { base: baseUrl(req), extra: { grupo: `“${g.name}”`, profissional: owner ? proName(owner) : '', crp: owner?.crp || '' } });
    if (!out) res.flash('O termo de sigilo do grupo está desativado em Configurações → Termos.', 'err');
    else {
      await q('UPDATE group_members SET term_link_id = ? WHERE id = ?', [out.link.id, m.id]);
      res.flash(`${Consent.sentText(out)}${out.wa?.ok || out.email?.ok ? '' : ` Link: ${out.url}`}`, out.wa?.ok || out.email?.ok ? 'ok' : 'warn');
    }
  } else return next();
  await audit(req, `grupo-${acao}`, `group:${g.id} patient:${m.patient_id}`);
  res.redirect(`${BASE}/${g.id}`);
});

r.post('/:gid/encontros', async (req, res, next) => {
  const g = await loadGroup(req, req.params.gid);
  if (!g) return next();
  if (!g.active) return res.redirect(`${BASE}/${g.id}`);
  if (req.body.modo === 'avulso') {
    if (!isYmd(req.body.date) || !isHm(req.body.time)) return res.flash('Informe a data e o horário do encontro.', 'err').redirect(`${BASE}/${g.id}`);
    const out = await G.createSession(g, `${req.body.date} ${req.body.time}:00`, req.user.id);
    await audit(req, 'grupo-encontro', `group:${g.id} session:${out.id}`);
    return res.flash(out.existed ? 'Já existe um encontro nesse horário.' : 'Encontro marcado.', out.existed ? 'warn' : 'ok').redirect(`${BASE}/encontro/${out.id}`);
  }
  const weeks = [1, 2, 4, 8, 12, 16].includes(int(req.body.weeks)) ? int(req.body.weeks) : 4;
  const from = isYmd(req.body.from) && req.body.from >= todayLocal() ? req.body.from : todayLocal();
  const out = await G.generate(g, from, weeks, req.user.id);
  if (out.error) return res.flash(out.error, 'err').redirect(`${BASE}/${g.id}`);
  if (g.modality === 'online' && g.tele_provider === 'meet' && !g.meeting_link) await G.syncMeet(g.id);
  await audit(req, 'grupo-encontros', `group:${g.id} n:${out.created}`);
  res.flash(out.created ? `${out.created} encontro(s) marcado(s). Cada participante recebe o próprio lembrete.` : 'Esses encontros já estavam marcados.', 'ok').redirect(`${BASE}/${g.id}`);
});

export default r;
