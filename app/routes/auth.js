import * as Tenancy from '../lib/tenancy.js';
import bcrypt from 'bcryptjs';
import { q, one, audit } from '../lib/db.js';
import { bare, html, logoTag, appLogo } from '../lib/html.js';
import { router, send, str } from '../lib/router.js';
import { startSession, startPending, pendingUser, endSession } from '../lib/auth.js';
import { safeEqual, verifyTotp, decrypt } from '../lib/crypto.js';
import { homeFor } from '../lib/perm.js';
import * as PwReset from '../lib/pwreset.js';

const r = router();

const shell = (title, inner, msg) => bare(title, html`
<div class="auth">
  <div class="auth-card">
    ${appLogo('auth-logo')}
    <p class="eyebrow">Sistema do consultório</p>
    <h1>${title}</h1>
    ${msg ? html`<div class="flash ${msg.type || 'err'}">${msg.text}</div>` : ''}
    ${inner}
  </div>
  <p class="auth-foot">Acesso restrito · Dados protegidos pela LGPD</p>
</div>`, 'bare auth-bg');

async function hasUsers() {
  return !!(await one('SELECT id FROM users LIMIT 1'));
}

// ---------- primeiro acesso ----------
r.get('/setup', async (req, res) => {
  if (await hasUsers()) return res.redirect('/login');
  send(res, shell('Primeiro acesso', html`
    <form method="post" action="/setup" class="stack">
      <label class="fld"><span>Código de convite</span><input name="token" required autocomplete="off" value="${String(req.query.codigo || '').slice(0, 80)}"></label>
      <label class="fld"><span>Seu nome completo</span><input name="name" required maxlength="120" autocomplete="name"></label>
      <label class="fld"><span>CRP</span><input name="crp" maxlength="30" placeholder="00/00000"></label>
      <label class="fld"><span>E-mail de acesso</span><input type="email" name="email" required autocomplete="username"></label>
      <label class="fld"><span>Senha (mínimo 10 caracteres)</span><input type="password" name="password" minlength="10" required autocomplete="new-password"></label>
      <label class="fld"><span>Repita a senha</span><input type="password" name="password2" minlength="10" required autocomplete="new-password"></label>
      <button class="btn" type="submit">Criar acesso</button>
    </form>`, req.flash));
});

r.post('/setup', async (req, res) => {
  if (await hasUsers()) return res.redirect('/login');
  const { token, name, email, password, password2 } = req.body;
  const expected = Tenancy.env('SETUP_TOKEN');
  if (!expected || !safeEqual(str(token), expected)) return res.flash('Código de instalação inválido.', 'err').redirect('/setup');
  if (!password || password.length < 10 || password !== password2) return res.flash('As senhas precisam ser iguais e ter pelo menos 10 caracteres.', 'err').redirect('/setup');
  const hash = await bcrypt.hash(password, 12);
  await q("INSERT INTO users (name, crp, email, role, password_hash) VALUES (?, ?, ?, 'admin', ?)", [str(name, 120), str(req.body.crp, 30) || null, str(email, 190).toLowerCase(), hash]);
  if (Tenancy.multi()) await Tenancy.setSecretEnv(Tenancy.current().id, 'SETUP_TOKEN', null).catch(() => {}); // convite de uso único
  res.flash('Acesso criado. Entre com seu e-mail e senha.').redirect('/login');
});

// ---------- login ----------
r.get('/login', async (req, res) => {
  if (req.user) return res.redirect('/');
  if (!(await hasUsers())) return res.redirect('/setup');
  send(res, shell('Entrar', html`
    ${req.query.trocar ? html`<p class="flash ok">Entre com o perfil que vai usar agora.</p>` : ''}
    <form method="post" action="/login" class="stack">
      <label class="fld"><span>E-mail</span><input type="email" name="email" required autocomplete="username" autofocus></label>
      <label class="fld"><span>Senha</span><input type="password" name="password" required autocomplete="current-password"></label>
      <button class="btn" type="submit">Entrar</button>
    </form>
    <p class="center small"><a class="link" href="/esqueci-senha">Esqueci minha senha</a></p>`, req.flash));
});

async function tooManyAttempts(ip) {
  const row = await one('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND attempted_at > (NOW() - INTERVAL 15 MINUTE)', [ip]);
  return row.n >= 8;
}

r.post('/login', async (req, res) => {
  if (await tooManyAttempts(req.ip)) return res.flash('Muitas tentativas. Aguarde 15 minutos.', 'err').redirect('/login');
  const user = await one('SELECT * FROM users WHERE email = ?', [str(req.body.email, 190).toLowerCase()]);
  const ok = user && (await bcrypt.compare(String(req.body.password || ''), user.password_hash));
  if (ok && !user.active) return res.flash('Este acesso está desativado. Fale com a administradora.', 'err').redirect('/login');
  if (!ok) {
    await q('INSERT INTO login_attempts (ip) VALUES (?)', [req.ip]);
    return res.flash('E-mail ou senha incorretos.', 'err').redirect('/login');
  }
  if (user.totp_enabled) {
    startPending(res, user);
    return res.redirect('/login/2fa');
  }
  await finishLogin(req, res, user, 'login');
});

r.get('/login/2fa', (req, res) => {
  if (!pendingUser(req)) return res.redirect('/login');
  send(res, shell('Verificação em duas etapas', html`
    <p class="muted">Digite o código de 6 dígitos do seu aplicativo autenticador.</p>
    <form method="post" action="/login/2fa" class="stack">
      <label class="fld"><span>Código</span><input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" autocomplete="one-time-code" required autofocus></label>
      <button class="btn" type="submit">Confirmar</button>
    </form>`, req.flash));
});

r.post('/login/2fa', async (req, res) => {
  const p = pendingUser(req);
  if (!p) return res.redirect('/login');
  if (await tooManyAttempts(req.ip)) return res.flash('Muitas tentativas. Aguarde 15 minutos.', 'err').redirect('/login');
  const user = await one('SELECT * FROM users WHERE id = ?', [p.uid]);
  if (!user || !user.active || !verifyTotp(decrypt(user.totp_secret), req.body.code)) {
    await q('INSERT INTO login_attempts (ip) VALUES (?)', [req.ip]);
    return res.flash('Código inválido.', 'err').redirect('/login/2fa');
  }
  await finishLogin(req, res, user, 'login-2fa');
});

async function finishLogin(req, res, user, action) {
  await q('DELETE FROM login_attempts WHERE ip = ?', [req.ip]);
  await q('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  startSession(res, user);
  req.user = user;
  await audit(req, action);
  res.redirect(user.must_change_password ? '/conta/trocar-senha' : homeFor(user));
}

// ---------- esqueci minha senha (link por e-mail, uso único, vale 1 hora) ----------
async function mailOk() {
  if (!Tenancy.multi()) return false;
  const PC = await import('../lib/platcomm.js');
  return PC.mailReady(await PC.mailConfig());
}
r.get('/esqueci-senha', async (req, res) => {
  if (req.user) return res.redirect('/');
  const ok = await mailOk().catch(() => false);
  send(res, shell('Esqueci minha senha', ok ? html`
    <p class="muted">Digite o e-mail de acesso. Se ele estiver cadastrado, enviamos um link para você criar uma senha nova. O link vale por 1 hora.</p>
    <form method="post" action="/esqueci-senha" class="stack">
      <label class="fld"><span>E-mail</span><input type="email" name="email" required autocomplete="username" autofocus></label>
      <button class="btn" type="submit">Enviar link</button>
    </form>
    <p class="center small"><a class="link" href="/login">Voltar para o login</a></p>` : html`
    <p class="muted">Peça para quem administra a clínica redefinir a sua senha em <b>Usuários</b>. Se você é a administradora ou o administrador, fale com o suporte da Mentez.</p>
    <p class="center small"><a class="link" href="/login">Voltar para o login</a></p>`, req.flash));
});
r.post('/esqueci-senha', async (req, res) => {
  const done = () => res.flash('Se o e-mail estiver cadastrado, você vai receber o link em alguns minutos. Confira também a caixa de spam.', 'ok').redirect('/login');
  if (await tooManyAttempts(req.ip)) return res.flash('Muitas tentativas. Aguarde 15 minutos.', 'err').redirect('/esqueci-senha');
  await q('INSERT INTO login_attempts (ip) VALUES (?)', [req.ip]); // conta como tentativa: evita disparos em massa
  const email = str(req.body.email, 190).toLowerCase();
  const user = email ? await one('SELECT id, name, email, active FROM users WHERE email = ?', [email]) : null;
  if (!user || !user.active || !(await mailOk().catch(() => false))) return done();
  try {
    const { url } = await PwReset.create(user.id, { origin: 'esqueci' });
    const PC = await import('../lib/platcomm.js');
    const clinic = Tenancy.current()?.name || 'sua clínica';
    await PC.mailSend(user.email, 'Criar uma senha nova — Mentez',
      `Olá, ${String(user.name || '').split(' ')[0]}!\n\nRecebemos um pedido para criar uma senha nova no sistema de ${clinic}. O link vale por 1 hora e só pode ser usado uma vez.\n\nSe não foi você, ignore este e-mail: a sua senha atual continua valendo.`,
      { label: 'Criar senha nova', url });
    await q("INSERT INTO audit_log (user_id, action, target, ip) VALUES (?, 'senha-esqueci-link', ?, ?)", [user.id, `user:${user.id}`, req.ip]).catch(() => {});
  } catch (e) { console.error('Esqueci a senha:', e.message); }
  done();
});

// ---------- criar a senha nova pelo link ----------
r.get('/redefinir-senha/:tok', async (req, res) => {
  const v = await PwReset.check(req.params.tok);
  if (!v) return send(res, shell('Link inválido', html`<p class="muted">Este link já foi usado ou expirou. Peça um novo em <a class="link" href="/esqueci-senha">Esqueci minha senha</a>.</p>`, req.flash));
  send(res, shell('Criar senha nova', html`
    <p class="muted">Acesso de <b>${v.user.email}</b>. Depois de salvar, as sessões abertas em outros aparelhos são encerradas.${v.reset.reset_2fa ? ' A verificação em duas etapas será desligada: você pode ligar de novo em Minha conta.' : ''}</p>
    <form method="post" action="/redefinir-senha/${req.params.tok}" class="stack">
      <input type="email" name="email" value="${v.user.email}" autocomplete="username" hidden>
      <label class="fld"><span>Senha nova (mínimo 10 caracteres)</span><input type="password" name="password" minlength="10" required autocomplete="new-password" autofocus></label>
      <label class="fld"><span>Repita a senha</span><input type="password" name="password2" minlength="10" required autocomplete="new-password"></label>
      <button class="btn" type="submit">Salvar senha nova</button>
    </form>`, req.flash));
});
r.post('/redefinir-senha/:tok', async (req, res) => {
  const v = await PwReset.check(req.params.tok);
  if (!v) return res.redirect(`/redefinir-senha/${encodeURIComponent(String(req.params.tok).slice(0, 80))}`);
  const { password, password2 } = req.body;
  if (!password || String(password).length < 10 || password !== password2) return res.flash('A senha precisa ter 10+ caracteres e ser repetida igual.', 'err').redirect(`/redefinir-senha/${req.params.tok}`);
  if (!(await PwReset.apply(v.reset, await bcrypt.hash(String(password), 12)))) return res.redirect('/login');
  await q("INSERT INTO audit_log (user_id, action, target, ip) VALUES (?, 'senha-redefinida-link', ?, ?)", [v.user.id, `user:${v.user.id}`, req.ip]).catch(() => {});
  res.flash('Senha nova salva. Entre com o seu e-mail e a senha nova.', 'ok').redirect('/login');
});

r.post('/logout', async (req, res) => {
  if (req.user) await audit(req, 'logout');
  endSession(res);
  res.redirect(req.query.trocar ? '/login?trocar=1' : '/login');
});

export default r;
