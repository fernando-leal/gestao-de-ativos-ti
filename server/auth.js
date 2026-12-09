'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR, publicUser, safeJson } = require('./lib');
const { effectivePermissions, can } = require('./permissions');

const SECRET_FILE = path.join(DATA_DIR, 'session.secret');
let secret;
try {
  secret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  if (!secret) throw new Error('empty');
} catch {
  secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
}

const SESSION_HOURS = 12;
const REMEMBER_DAYS = 30;
const COOKIE = 'ti_session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString('hex');
  return `scrypt-v2$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [algo, salt, hash] = String(stored).split('$');
    if (!['scrypt', 'scrypt-v2'].includes(algo) || !salt || !hash) return false;
    const legacy = algo === 'scrypt';
    const candidate = crypto.scryptSync(password, salt, 64, {
      N: legacy ? 16384 : 32768, r: 8, p: legacy ? 1 : 3, maxmem: 64 * 1024 * 1024,
    }).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig, extra] = token.split('.');
  if (extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      try { out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim()); }
      catch { /* Ignora cookies malformados. */ }
    }
  }
  return out;
}

function setSessionCookie(res, user, { remember = false } = {}) {
  const secure = res.req.secure || process.env.NODE_ENV === 'production';
  const persistent = remember && secure && !user.must_change_password;
  const maxAge = persistent ? REMEMBER_DAYS * 24 * 3600 : SESSION_HOURS * 3600;
  const token = sign({
    uid: user.id,
    sv: Number(user.session_version) || 1,
    nonce: crypto.randomBytes(16).toString('base64url'),
    exp: Date.now() + maxAge * 1000,
  });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure,
    ...(persistent ? { maxAge: maxAge * 1000 } : {}),
  });
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

function sessionUser(row) {
  if (!row) return null;
  const permissions = effectivePermissions(safeJson(row.role_permissions, {}), safeJson(row.extra_permissions, {}));
  if (row.role_key !== 'admin') {
    for (const moduleKey of ['roles', 'audit']) permissions[moduleKey] = {};
    for (const action of ['create', 'edit', 'delete']) permissions.users[action] = false;
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role_key || row.role,
    role_id: row.role_id,
    role_key: row.role_key || row.role,
    role_name: row.role_name || row.role_key || row.role,
    permissions,
    status: row.status || (row.active ? 'active' : 'inactive'),
    active: (row.status || 'active') === 'active' && !!row.active,
    must_change_password: !!row.must_change_password,
    department_id: row.department_id || null,
    sector: row.sector || null,
    position: row.position || null,
    phone: row.phone || null,
    last_login: row.last_login,
    created_at: row.created_at,
    password_changed_at: row.password_changed_at,
    email_verified_at: row.email_verified_at,
  };
}

const USER_QUERY = `SELECT u.*, r.key AS role_key, r.name AS role_name, r.permissions AS role_permissions
  FROM users u LEFT JOIN roles r ON r.id = u.role_id`;

function attachUser(db) {
  return (req, res, next) => {
    req.user = null;
    const token = parseCookies(req.headers.cookie)[COOKIE];
    const payload = verifyToken(token);
    if (payload) {
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      if (db.prepare('SELECT 1 FROM revoked_sessions WHERE token_hash = ?').get(hash)) return next();
      const row = db.prepare(`${USER_QUERY} WHERE u.id = ?`).get(payload.uid);
      if (row && row.active && (row.status || 'active') === 'active') {
        const currentVersion = Number(row.session_version) || 1;
        if (Number(payload.sv) === currentVersion) {
          req.user = sessionUser(row);
          req.revocableSession = { hash, expiresAt: payload.exp };
        }
      }
    }
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
  next();
}

function requirePasswordChanged(req, res, next) {
  if (req.user?.must_change_password) {
    return res.status(403).json({ error: 'Defina uma nova senha para continuar.', code: 'password_change_required' });
  }
  next();
}

function requirePerm(moduleKey, action = 'view') {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    if (!can(req.user.permissions, moduleKey, action)) {
      return res.status(403).json({ error: 'Você não tem permissão para executar esta operação.', code: 'forbidden' });
    }
    next();
  };
}

function requireAnyPerm(moduleKey, actions = ['view']) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    if (!actions.some((a) => can(req.user.permissions, moduleKey, a))) {
      return res.status(403).json({ error: 'Você não tem permissão para executar esta operação.', code: 'forbidden' });
    }
    next();
  };
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    if (!roles.includes(req.user.role) && !roles.includes(req.user.role_key)) {
      return res.status(403).json({ error: 'Você não tem permissão para esta ação.' });
    }
    next();
  };
}

// Compatibilidade com rotas antigas: escrita genérica / administração.
const requireWrite = requireAnyPerm('equipment', ['create', 'edit', 'delete']);
const requireAdmin = requirePerm('settings', 'edit');

module.exports = {
  hashPassword, verifyPassword, sign, verifyToken, parseCookies, sessionUser, USER_QUERY,
  setSessionCookie, clearSessionCookie, attachUser, requireAuth, requireRole,
  requirePerm, requireAnyPerm, requireWrite, requireAdmin, requirePasswordChanged,
  SESSION_HOURS, REMEMBER_DAYS, COOKIE,
};
