'use strict';
const express = require('express');
const { Validator, httpError, nowIso } = require('../lib');
const { db, logAudit, getSetting } = require('../db');
const {
  verifyPassword, hashPassword, setSessionCookie, clearSessionCookie, requireAuth,
  sessionUser, USER_QUERY, requirePasswordChanged,
} = require('../auth');
const { randomToken, hashToken, validatePassword } = require('../security');
const { sendTemplate } = require('../mailer');

const router = express.Router();
const attempts = new Map();
const recoveryAttempts = new Map();

function clientIp(req) {
  return req.ip || 'unknown';
}

function rateLimit(map, key, max, windowMs, message) {
  const now = Date.now();
  if (map.size >= 2000) {
    for (const [entryKey, value] of map) if (value.reset <= now) map.delete(entryKey);
    if (!map.has(key) && map.size >= 2000) return { blocked: true, error: message.replace('{min}', '15') };
  }
  const entry = map.get(key) || { count: 0, reset: now + windowMs };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs; }
  if (entry.count >= max) {
    const minutes = Math.max(1, Math.ceil((entry.reset - now) / 60000));
    return { blocked: true, error: message.replace('{min}', String(minutes)) };
  }
  entry.count += 1;
  map.set(key, entry);
  return { blocked: false, entry };
}

function appUrl(req) {
  const configured = (getSetting('app_url', '') || '').replace(/\/+$/, '');
  if (configured) return configured;
  throw httpError(422, 'Configure a URL pública do sistema antes de enviar links de acesso.');
}

function findUserByEmail(email) {
  return db.prepare(`${USER_QUERY} WHERE u.email = ? COLLATE NOCASE`).get(email);
}

function findUserById(id) {
  return db.prepare(`${USER_QUERY} WHERE u.id = ?`).get(id);
}

const issueToken = db.transaction(({ userId, type, ttlMs, createdBy, ip }) => {
  const raw = randomToken(32);
  const now = nowIso();
  const expires = new Date(Date.now() + ttlMs).toISOString();
  db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND type = ? AND used_at IS NULL')
    .run(now, userId, type);
  db.prepare(`INSERT INTO auth_tokens (user_id, type, token_hash, expires_at, used_at, created_at, created_by, ip)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?)`)
    .run(userId, type, hashToken(raw), expires, now, createdBy || null, ip || null);
  return { raw, expires };
});

function readToken(raw, type) {
  if (!raw || typeof raw !== 'string' || raw.length < 20) return null;
  const row = db.prepare(`SELECT * FROM auth_tokens WHERE token_hash = ? AND type = ? AND used_at IS NULL`)
    .get(hashToken(raw), type);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  return row;
}

function consumeToken(row) {
  const now = nowIso();
  const result = db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?')
    .run(now, row.id, now);
  if (!result.changes) throw httpError(400, 'Link inválido, expirado ou já utilizado.');
}

function inviteTtlMs() {
  const hours = Math.max(1, Math.min(168, Number(getSetting('invite_ttl_hours', '24')) || 24));
  return hours * 3600 * 1000;
}
function resetTtlMs() {
  const minutes = Math.max(15, Math.min(30, Number(getSetting('reset_ttl_minutes', '30')) || 30));
  return minutes * 60 * 1000;
}
function passwordMinLength() {
  return Math.max(10, Math.min(64, Number(getSetting('password_min_length', '10')) || 10));
}

function validatePasswordPayload(v, password, confirm, field = 'password') {
  const policy = validatePassword(password, { minLength: passwordMinLength() });
  if (!policy.ok) v.errors[field] = `A senha não atende à política: ${policy.errors.join('; ')}.`;
  if (password !== confirm) v.errors.confirm_password = 'As senhas não coincidem.';
  return policy;
}

function passwordField(v, field) {
  const value = v.body[field];
  if (typeof value === 'string' && value.length > 0 && value.length <= 200) return value;
  v.errors[field] = 'Informe uma senha de até 200 caracteres.';
  return '';
}

function audit(req, action, details, entityId, entityType = 'auth') {
  const isFailure = /falhou|bloquead|pendente|inativa|inexistente/.test(action);
  const user = entityId && entityType === 'auth' && action !== 'logout'
    ? db.prepare('SELECT id, name FROM users WHERE id = ?').get(entityId) : req.user;
  logAudit({ user, action, entityType, entityId: entityId || null, details, ip: clientIp(req), result: isFailure ? 'failure' : 'success' });
}

router.get('/auth/password-policy', (req, res) => {
  res.json({ min_length: passwordMinLength() });
});

/* =========================================================
   LOGIN / LOGOUT
   ========================================================= */
router.post('/auth/login', (req, res) => {
  const v = new Validator(req.body);
  const email = v.email('email', 'E-mail', { required: true });
  const password = passwordField(v, 'password');
  const remember = v.bool('remember', false);
  v.throwIfErrors();

  const ip = clientIp(req);
  const ipLimit = rateLimit(attempts, ip, 50, 15 * 60 * 1000,
    'Muitas tentativas de login. Tente novamente em {min} minuto(s).');
  if (ipLimit.blocked) return res.status(429).json({ error: ipLimit.error });
  const limit = rateLimit(attempts, `${ip}|${email.toLowerCase()}`, 12, 15 * 60 * 1000,
    'Muitas tentativas de login. Tente novamente em {min} minuto(s).');
  if (limit.blocked) {
    audit(req, 'login_bloqueado_temporariamente', `Limite de tentativas para ${email}`, null);
    return res.status(429).json({ error: limit.error });
  }

  const user = findUserByEmail(email);
  if (!user) {
    audit(req, 'login_falhou', `E-mail não cadastrado: ${email}`, null);
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  if (user.status === 'pending') {
    audit(req, 'login_conta_pendente', email, user.id);
    return res.status(403).json({ error: 'Conta aguardando ativação. Verifique seu e-mail ou solicite um novo convite ao administrador.', code: 'pending' });
  }
  if (user.status === 'blocked') {
    audit(req, 'login_conta_bloqueada', email, user.id);
    return res.status(403).json({ error: 'Conta bloqueada. Entre em contato com o administrador.', code: 'blocked' });
  }
  if (user.status === 'inactive' || !user.active) {
    audit(req, 'login_conta_inativa', email, user.id);
    return res.status(403).json({ error: 'Conta inativa. Entre em contato com o administrador.', code: 'inactive' });
  }

  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    const minutes = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000));
    audit(req, 'login_conta_bloqueada_tentativas', email, user.id);
    return res.status(423).json({ error: `Conta temporariamente bloqueada por tentativas inválidas. Tente novamente em ${minutes} minuto(s).`, code: 'locked' });
  }

  if (!verifyPassword(password, user.password_hash)) {
    const maxAttempts = Math.max(3, Math.min(10, Number(getSetting('login_max_attempts', '5')) || 5));
    const lockMinutes = Math.max(1, Math.min(120, Number(getSetting('login_lock_minutes', '15')) || 15));
    const failed = (user.locked_until ? 0 : user.failed_attempts || 0) + 1;
    if (failed >= maxAttempts) {
      const until = new Date(Date.now() + lockMinutes * 60000).toISOString();
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(failed, until, user.id);
      audit(req, 'conta_bloqueada_por_tentativas', `${email} — ${failed} tentativas`, user.id);
      return res.status(423).json({ error: `Conta temporariamente bloqueada por ${lockMinutes} minuto(s) após ${failed} tentativas inválidas.`, code: 'locked' });
    }
    db.prepare('UPDATE users SET failed_attempts = ? WHERE id = ?').run(failed, user.id);
    audit(req, 'login_falhou', `Senha inválida para ${email} (${failed} tentativa(s))`, user.id);
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  db.prepare('UPDATE users SET last_login = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?').run(nowIso(), user.id);
  setSessionCookie(res, user, { remember });
  attempts.delete(`${ip}|${email.toLowerCase()}`);
  logAudit({ user, action: 'login', entityType: 'auth', entityId: user.id, details: email, ip });

  const fresh = findUserById(user.id);
  res.json({
    user: sessionUser(fresh),
    must_change_password: !!fresh.must_change_password,
    message: fresh.must_change_password ? 'Defina uma nova senha para continuar.' : 'Login realizado com sucesso.',
  });
});

router.post('/auth/logout', (req, res) => {
  if (req.revocableSession) {
    const { hash, expiresAt } = req.revocableSession;
    db.transaction(() => {
      db.prepare('DELETE FROM revoked_sessions WHERE expires_at <= ?').run(Date.now());
      db.prepare('INSERT OR IGNORE INTO revoked_sessions (token_hash, expires_at) VALUES (?, ?)').run(hash, expiresAt);
      audit(req, 'logout', req.user.email, req.user.id);
    })();
  }
  clearSessionCookie(res);
  res.json({ message: 'Sessão encerrada.' });
});

router.get('/auth/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Não autenticado.' });
  res.json({ user: req.user });
});

/* =========================================================
   RECUPERAÇÃO DE SENHA
   ========================================================= */
router.post('/auth/forgot-password', async (req, res, next) => {
  try {
    const v = new Validator(req.body);
    const email = v.email('email', 'E-mail', { required: true });
    v.throwIfErrors();
    const ip = clientIp(req);
    const ipLimit = rateLimit(recoveryAttempts, ip, 25, 15 * 60 * 1000,
      'Muitas solicitações de recuperação. Tente novamente em {min} minuto(s).');
    if (ipLimit.blocked) return res.status(429).json({ error: ipLimit.error });
    const limit = rateLimit(recoveryAttempts, `${ip}|${email.toLowerCase()}`, 5, 15 * 60 * 1000,
      'Muitas solicitações de recuperação. Tente novamente em {min} minuto(s).');
    if (limit.blocked) return res.status(429).json({ error: limit.error });

    const generic = { message: 'Se o endereço informado estiver cadastrado e habilitado, você receberá as instruções para redefinir sua senha.' };
    const user = findUserByEmail(email);
    if (!user || user.status !== 'active' || !user.active) {
      audit(req, 'recuperacao_solicitada_inexistente', email, user?.id || null);
      return res.json(generic);
    }

    res.json(generic);
    try {
      const url = appUrl(req);
      const token = issueToken({ userId: user.id, type: 'reset', ttlMs: resetTtlMs(), ip });
      const link = `${url}/#/reset?token=${encodeURIComponent(token.raw)}`;
      const minutes = Math.round(resetTtlMs() / 60000);
      await sendTemplate('reset', {
        to: user.email,
        user,
        link,
        expiresText: `${minutes} minutos`,
        userId: user.id,
      });
    } catch (mailErr) {
      audit(req, 'recuperacao_email_falhou', `${email}: ${mailErr.message}`, user.id);
    }
    audit(req, 'recuperacao_solicitada', email, user.id);
  } catch (err) { next(err); }
});

router.get('/auth/reset/:token', (req, res) => {
  const row = readToken(req.params.token, 'reset');
  if (!row) return res.status(400).json({ error: 'Link inválido, expirado ou já utilizado. Solicite uma nova recuperação de senha.', code: 'invalid_token' });
  const user = db.prepare('SELECT id, name, email, status FROM users WHERE id = ?').get(row.user_id);
  if (!user || user.status !== 'active') return res.status(400).json({ error: 'Conta indisponível para redefinição de senha.', code: 'invalid_token' });
  res.json({ valid: true, name: user.name, email: user.email, expires_at: row.expires_at });
});

router.post('/auth/reset-password', (req, res) => {
  const v = new Validator(req.body);
  const token = v.str('token', 'Token', { required: true, max: 300 });
  const password = passwordField(v, 'password');
  const confirm = passwordField(v, 'confirm_password');
  validatePasswordPayload(v, password, confirm);
  v.throwIfErrors();

  const row = readToken(token, 'reset');
  if (!row) throw httpError(400, 'Link inválido, expirado ou já utilizado. Solicite uma nova recuperação de senha.');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user || user.status !== 'active' || !user.active) throw httpError(400, 'Conta indisponível para redefinição de senha.');

  db.transaction(() => {
    consumeToken(row);
    db.prepare(`UPDATE users SET password_hash = ?, password_changed_at = ?, must_change_password = 0,
      failed_attempts = 0, locked_until = NULL, session_version = session_version + 1 WHERE id = ?`)
      .run(hashPassword(password), nowIso(), user.id);
  })();
  audit(req, 'senha_redefinida', user.email, user.id);
  sendTemplate('password_changed', { to: user.email, user, userId: user.id }).catch(() => {});
  res.json({ message: 'Senha redefinida com sucesso. Você já pode entrar com a nova senha.' });
});

/* =========================================================
   CONVITE / ATIVAÇÃO
   ========================================================= */
router.get('/auth/invite/:token', (req, res) => {
  const row = readToken(req.params.token, 'invite');
  if (!row) return res.status(400).json({ error: 'Convite inválido, expirado ou já utilizado. Solicite um novo convite ao administrador.', code: 'invalid_token' });
  const user = db.prepare('SELECT id, name, email, status FROM users WHERE id = ?').get(row.user_id);
  if (!user || user.status !== 'pending') return res.status(400).json({ error: 'Este convite não está mais disponível.', code: 'invalid_token' });
  res.json({ valid: true, name: user.name, email: user.email, expires_at: row.expires_at });
});

router.post('/auth/activate', (req, res) => {
  const v = new Validator(req.body);
  const token = v.str('token', 'Token', { required: true, max: 300 });
  const password = passwordField(v, 'password');
  const confirm = passwordField(v, 'confirm_password');
  validatePasswordPayload(v, password, confirm);
  v.throwIfErrors();

  const row = readToken(token, 'invite');
  if (!row) throw httpError(400, 'Convite inválido, expirado ou já utilizado. Solicite um novo convite ao administrador.');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user || user.status !== 'pending') throw httpError(400, 'Este convite não está mais disponível.');

  db.transaction(() => {
    consumeToken(row);
    db.prepare(`UPDATE users SET password_hash = ?, status = 'active', active = 1, must_change_password = 0,
      password_changed_at = ?, email_verified_at = ?, last_login = ?, failed_attempts = 0, locked_until = NULL,
      session_version = session_version + 1 WHERE id = ?`)
      .run(hashPassword(password), nowIso(), nowIso(), nowIso(), user.id);
  })();
  audit(req, 'conta_ativada', user.email, user.id);
  sendTemplate('activated', { to: user.email, user, userId: user.id }).catch(() => {});

  const fresh = findUserById(user.id);
  setSessionCookie(res, fresh, { remember: false });
  res.json({ message: 'Conta ativada com sucesso. Bem-vindo(a)!', user: sessionUser(fresh) });
});

/* =========================================================
   SENHA E PERFIL
   ========================================================= */
router.post('/auth/change-password', requireAuth, (req, res) => {
  const v = new Validator(req.body);
  const current = passwordField(v, 'current_password');
  const next = passwordField(v, 'new_password');
  const confirm = passwordField(v, 'confirm_password');
  validatePasswordPayload(v, next, confirm, 'new_password');
  v.throwIfErrors();

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!row) throw httpError(404, 'Usuário não encontrado.');
  if (!verifyPassword(current, row.password_hash)) throw httpError(422, 'Senha atual incorreta.', { current_password: 'Senha incorreta.' });
  if (verifyPassword(next, row.password_hash)) throw httpError(422, 'A nova senha deve ser diferente da senha atual.', { new_password: 'Escolha uma senha diferente.' });

  db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash = ?, password_changed_at = ?, must_change_password = 0,
      session_version = session_version + 1 WHERE id = ?`)
      .run(hashPassword(next), nowIso(), row.id);
    db.prepare("UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND type = 'reset' AND used_at IS NULL").run(nowIso(), row.id);
  })();
  audit(req, 'senha_alterada', req.user.email, req.user.id);
  sendTemplate('password_changed', { to: row.email, user: row, userId: row.id }).catch(() => {});

  const fresh = findUserById(row.id);
  setSessionCookie(res, fresh, { remember: false });
  res.json({ message: 'Senha alterada com sucesso. As demais sessões foram encerradas.', user: sessionUser(fresh) });
});

router.get('/auth/profile', requireAuth, requirePasswordChanged, (req, res) => {
  const row = findUserById(req.user.id);
  if (!row) throw httpError(404, 'Usuário não encontrado.');
  const activity = db.prepare(`SELECT id, action, details, created_at FROM audit_logs WHERE user_id = ?
    ORDER BY created_at DESC, id DESC LIMIT 8`).all(req.user.id);
  res.json({
    user: {
      ...sessionUser(row),
      department_name: row.department_id ? db.prepare('SELECT name FROM departments WHERE id = ?').get(row.department_id)?.name : null,
    },
    activity,
  });
});

router.put('/auth/profile', requireAuth, requirePasswordChanged, (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome', { required: true, max: 150 });
  const phone = v.str('phone', 'Telefone', { max: 40 });
  v.throwIfErrors();
  db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone, req.user.id);
  audit(req, 'perfil_atualizado', `${req.user.email} — ${name}`, req.user.id, 'user');
  const fresh = findUserById(req.user.id);
  res.json({ message: 'Perfil atualizado com sucesso.', user: sessionUser(fresh) });
});

module.exports = router;
module.exports.issueToken = issueToken;
module.exports.readToken = readToken;
module.exports.consumeToken = consumeToken;
module.exports.inviteTtlMs = inviteTtlMs;
module.exports.resetTtlMs = resetTtlMs;
module.exports.passwordMinLength = passwordMinLength;
module.exports.appUrl = appUrl;
module.exports.clientIp = clientIp;
