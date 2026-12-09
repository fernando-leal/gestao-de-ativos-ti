'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const {
  Validator, httpError, nowIso, randomId, UPLOAD_DIR, DATA_DIR, STATUS_KEYS, CONDITION_KEYS,
  MOVEMENT_KEYS, MAINTENANCE_STATUS_KEYS, safeJson, pagination,
} = require('../lib');
const { db, getMeta, getSetting, getSettingJson, setSetting, logAudit } = require('../db');
const { requirePerm, requireRole } = require('../auth');
const { hashPassword } = require('../auth');
const {
  MODULES, ACTIONS, normalizePermissions, effectivePermissions, legacyRoleKey,
} = require('../permissions');
const { randomToken, validatePassword, encryptSecret } = require('../security');
const { sendTemplate, sendMail, mailConfig } = require('../mailer');
const { issueToken, inviteTtlMs, resetTtlMs, appUrl, clientIp } = require('./auth');

const router = express.Router();
const adminOnly = requireRole('admin');

router.use(['/roles', '/audit', '/email', '/admin/backup'], adminOnly);
router.use('/users', (req, res, next) => {
  if (req.method === 'GET' && !/\/activity\/?$/.test(req.path)) return next();
  return adminOnly(req, res, next);
});

const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      const extension = file.mimetype.split('/')[1].split('+')[0];
      cb(null, `logo-${Date.now()}-${randomId(4)}.${extension}`);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.mimetype)) return cb(httpError(422, 'Envie uma imagem PNG, JPG, WEBP, GIF ou SVG.'));
    cb(null, true);
  },
});

function audit(req, action, details, entityType, entityId) {
  logAudit({ user: req.user, action, entityType: entityType || null, entityId: entityId || null, details,
    ip: clientIp(req), result: action.endsWith('_falhou') ? 'failure' : 'success' });
}

function publicAppUrl(value) {
  if (!String(value).trim()) return '';
  try {
    const url = new URL(String(value).trim());
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/+$/, '');
    }
  } catch { /* Mensagem de validação abaixo. */ }
  throw httpError(422, 'URL da aplicação inválida.', { app_url: 'Use uma URL completa, sem credenciais, consulta ou fragmento.' });
}
function rolePermissions(role) {
  return normalizePermissions(safeJson(role?.permissions, {}));
}

function getRole(id) {
  return db.prepare('SELECT * FROM roles WHERE id = ?').get(Number(id));
}

function activeAdminCount(excludeId = 0) {
  return db.prepare(`SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
    WHERE r.key = 'admin' AND u.status = 'active' AND u.active = 1 AND u.id <> ?`).get(excludeId).n;
}

const hasAssetRecordsSql = `(
  EXISTS (SELECT 1 FROM equipment WHERE created_by = u.id OR updated_by = u.id)
  OR EXISTS (SELECT 1 FROM movements WHERE user_id = u.id)
  OR EXISTS (SELECT 1 FROM maintenance WHERE created_by = u.id)
  OR EXISTS (SELECT 1 FROM disposals WHERE created_by = u.id)
  OR EXISTS (SELECT 1 FROM attachments WHERE uploaded_by = u.id)
  OR EXISTS (SELECT 1 FROM equipment_history WHERE user_id = u.id)
  OR EXISTS (SELECT 1 FROM inventory_sessions WHERE created_by = u.id)
  OR EXISTS (SELECT 1 FROM inventory_scans WHERE user_id = u.id)
  OR EXISTS (SELECT 1 FROM audit_logs WHERE user_id = u.id
    AND entity_type IN ('equipment', 'movement', 'maintenance', 'disposal', 'inventory'))
)`;

function userDetail(id) {
  return db.prepare(`SELECT u.*, r.key AS role_key, r.name AS role_name, r.permissions AS role_permissions,
      d.name AS department_name, ${hasAssetRecordsSql} AS has_asset_records
    FROM users u LEFT JOIN roles r ON r.id = u.role_id
    LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`).get(id);
}

function publicUserRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role_id: row.role_id,
    role: row.role_key || row.role,
    role_name: row.role_name || row.role_key || row.role,
    status: row.status || (row.active ? 'active' : 'inactive'),
    active: !!row.active,
    department_id: row.department_id,
    department_name: row.department_name || null,
    sector: row.sector,
    position: row.position,
    phone: row.phone,
    must_change_password: !!row.must_change_password,
    password_changed_at: row.password_changed_at,
    email_verified_at: row.email_verified_at,
    invited_at: row.invited_at,
    created_at: row.created_at,
    last_login: row.last_login,
    action_count: row.action_count,
    has_asset_records: !!row.has_asset_records,
    extra_permissions: safeJson(row.extra_permissions, {}),
    permissions: effectivePermissions(safeJson(row.role_permissions, {}), safeJson(row.extra_permissions, {})),
  };
}

/* =========================================================
   META
   ========================================================= */
router.get('/meta', (req, res) => {
  const roles = req.user.permissions.users?.view || req.user.permissions.roles?.view
    ? db.prepare('SELECT id, key, name, description, is_system FROM roles ORDER BY is_system DESC, name COLLATE NOCASE').all() : [];
  const meta = getMeta();
  const permissions = req.user.permissions;
  if (!permissions.collaborators?.view && !permissions.movements?.create &&
      !permissions.equipment?.create && !permissions.equipment?.edit && !permissions.equipment?.view) {
    meta.collaborators = [];
  } else if (!permissions.collaborators?.view) {
    meta.collaborators = meta.collaborators.map(({ id, name, registration, department_id }) => ({ id, name, registration, department_id }));
  }
  res.json({
    ...meta,
    user: req.user,
    roles: roles.map((r) => ({ ...r, is_system: !!r.is_system })),
    modules: MODULES,
    actions: ACTIONS,
    password_policy: {
      min_length: Math.max(10, Number(getSetting('password_min_length', '10')) || 10),
    },
  });
});

router.post('/print/:module', (req, res, next) => {
  if (!['reports', 'labels', 'rooms', 'collaborators', 'inventory'].includes(req.params.module)) return res.sendStatus(404);
  return requirePerm(req.params.module, 'view')(req, res, next);
}, (req, res, next) => requirePerm(req.params.module, 'print')(req, res, next), (req, res) => {
  audit(req, 'impressao_autorizada', req.params.module, req.params.module);
  res.json({ ok: true });
});

/* =========================================================
   USUÁRIOS
   ========================================================= */
router.get('/users', requirePerm('users', 'view'), (req, res) => {
  const where = [];
  const params = [];
  if (req.query.q) {
    const like = `%${String(req.query.q).trim()}%`;
    where.push('(u.name LIKE ? OR u.email LIKE ? OR u.sector LIKE ? OR u.position LIKE ?)');
    params.push(like, like, like, like);
  }
  if (req.query.status) { where.push('u.status = ?'); params.push(String(req.query.status)); }
  if (req.query.role_id) { where.push('u.role_id = ?'); params.push(Number(req.query.role_id)); }
  if (req.query.department_id) { where.push('u.department_id = ?'); params.push(Number(req.query.department_id)); }
  if (req.query.from) { where.push('date(u.created_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(u.created_at) <= date(?)'); params.push(req.query.to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const items = db.prepare(`SELECT u.*, r.key AS role_key, r.name AS role_name, r.permissions AS role_permissions,
      d.name AS department_name,
      ${hasAssetRecordsSql} AS has_asset_records,
      (SELECT COUNT(*) FROM audit_logs a WHERE a.user_id = u.id) AS action_count
    FROM users u LEFT JOIN roles r ON r.id = u.role_id
    LEFT JOIN departments d ON d.id = u.department_id
    ${whereSql} ORDER BY u.name COLLATE NOCASE`).all(...params);

  const stats = {
    total: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
    active: db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'active'").get().n,
    pending: db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'").get().n,
    blocked: db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'blocked'").get().n,
    inactive: db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'inactive'").get().n,
    admins: db.prepare("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.key = 'admin' AND u.status = 'active'").get().n,
  };

  const roles = db.prepare('SELECT id, key, name, is_system FROM roles ORDER BY name COLLATE NOCASE').all();
  const departments = db.prepare('SELECT id, name FROM departments WHERE active = 1 ORDER BY name COLLATE NOCASE').all();
  res.json({ items: items.map(publicUserRow), stats, roles, departments });
});

router.get('/users/:id', requirePerm('users', 'view'), (req, res) => {
  const row = userDetail(Number(req.params.id));
  if (!row) throw httpError(404, 'Usuário não encontrado.');
  res.json({ user: publicUserRow(row) });
});

router.get('/users/:id/activity', requirePerm('users', 'view'), (req, res) => {
  const id = Number(req.params.id);
  const items = db.prepare(`SELECT id, action, entity_type, entity_id, details, ip, created_at
    FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`).all(id);
  res.json({ items });
});

function validateUserBody(body, { existing = null } = {}) {
  const v = new Validator(body);
  const name = v.str('name', 'Nome completo', { required: true, max: 150 });
  const email = v.email('email', 'E-mail corporativo', { required: true });
  const roleId = v.int('role_id', 'Perfil de acesso', { required: !existing }) || existing?.role_id;
  const departmentId = v.int('department_id', 'Departamento');
  const sector = v.str('sector', 'Setor', { max: 100 });
  const position = v.str('position', 'Cargo', { max: 100 });
  const phone = v.str('phone', 'Telefone', { max: 40 });
  const status = v.enum('status', 'Situação', ['pending', 'active', 'blocked', 'inactive'], { def: existing?.status || 'pending' });
  v.throwIfErrors();

  const role = getRole(roleId);
  if (!role) throw httpError(422, 'Perfil de acesso inválido.', { role_id: 'Selecione um perfil válido.' });
  const dup = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id <> ?').get(email, existing ? existing.id : 0);
  if (dup) throw httpError(409, 'Já existe um usuário com este e-mail.', { email: 'E-mail já cadastrado.' });
  if (departmentId && !db.prepare('SELECT 1 FROM departments WHERE id = ?').get(departmentId)) {
    throw httpError(422, 'Departamento inválido.', { department_id: 'Departamento não encontrado.' });
  }
  const extra = effectivePermissions({}, body?.extra_permissions ?? safeJson(existing?.extra_permissions, {}));
  return { name, email, role, roleId, departmentId, sector, position, phone, status, extra };
}

router.post('/users', requirePerm('users', 'create'), async (req, res, next) => {
  try {
    const data = validateUserBody(req.body);
    const legacy = legacyRoleKey(data.role.key, rolePermissions(data.role));
    const temporary = req.body?.access_method === 'temporary';
    const password = temporary ? req.body.temporary_password : randomToken(24);
    if (temporary) {
      const minLength = Number(getSetting('password_min_length', '10'));
      const policy = validatePassword(password, { minLength });
      if (typeof password !== 'string' || password.length > 200 || password !== req.body.confirm_temporary_password || !policy.ok) {
        throw httpError(422, 'Verifique a política de senha e a confirmação.', { temporary_password: policy.errors.join('; ') || 'Senha ou confirmação inválida.' });
      }
    }
    const url = temporary ? null : appUrl(req);
    const id = db.prepare(`INSERT INTO users (name, email, password_hash, role, role_id, status, active,
        department_id, sector, position, phone, must_change_password, invited_at, invited_by, created_at, extra_permissions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(data.name, data.email, hashPassword(password), legacy, data.roleId, temporary ? 'active' : 'pending', Number(temporary),
        data.departmentId, data.sector, data.position, data.phone, Number(temporary), temporary ? null : nowIso(),
        req.user.id, nowIso(), JSON.stringify(data.extra)).lastInsertRowid;

    if (temporary) {
      audit(req, 'usuario_criado', `${data.email} — troca obrigatória no primeiro acesso`, 'user', id);
      return res.status(201).json({ id, message: 'Usuário criado. A senha temporária deverá ser trocada no primeiro acesso.' });
    }

    const token = issueToken({ userId: id, type: 'invite', ttlMs: inviteTtlMs(), createdBy: req.user.id, ip: clientIp(req) });
    const inviteUrl = `${url}/#/activate?token=${encodeURIComponent(token.raw)}`;
    const hours = Math.round(inviteTtlMs() / 3600000);
    let warning = null;
    try {
      await sendTemplate('invite', {
        to: data.email, user: { id, name: data.name, email: data.email }, link: inviteUrl,
        expiresText: `${hours} hora(s)`, userId: id,
      });
    } catch (mailErr) {
      warning = mailErr.message;
      audit(req, 'convite_email_falhou', `${data.email}: ${mailErr.message}`, 'user', id);
    }
    audit(req, 'usuario_convidado', `${data.name} (${data.email}) — perfil ${data.role.name}`, 'user', id);
    res.status(201).json({
      id,
      message: warning
        ? 'Usuário criado, mas o convite não pôde ser enviado. Reenvie o convite após revisar as configurações de e-mail.'
        : 'Usuário criado e convite enviado por e-mail.',
      warning,
      invite_url: mailConfig().transport === 'file' ? inviteUrl : undefined,
    });
  } catch (err) { next(err); }
});

router.put('/users/:id', requirePerm('users', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const existing = userDetail(id);
  if (!existing) throw httpError(404, 'Usuário não encontrado.');
  const data = validateUserBody(req.body, { existing });
  const isSelf = id === req.user.id;
  const wasAdmin = existing.role_key === 'admin';
  const willAdmin = data.role.key === 'admin';

  if (isSelf && (data.roleId !== existing.role_id || data.status !== existing.status ||
      req.body?.extra_permissions !== undefined || data.email !== existing.email)) {
    throw httpError(409, 'Você não pode remover seu próprio acesso de administrador nem desativar sua conta.');
  }
  if (data.status === 'active' && existing.status !== 'active' && existing.invited_at && !existing.password_changed_at && !existing.email_verified_at) {
    throw httpError(409, 'Esta conta precisa concluir a ativação por convite.');
  }
  if (wasAdmin && !willAdmin && activeAdminCount(id) === 0) {
    throw httpError(409, 'É necessário manter ao menos um administrador ativo no sistema.');
  }
  if (data.status !== 'active' && existing.role_key === 'admin' && activeAdminCount(id) === 0) {
    throw httpError(409, 'É necessário manter ao menos um administrador ativo no sistema.');
  }

  const legacy = legacyRoleKey(data.role.key, rolePermissions(data.role));
  const statusChanged = data.status !== existing.status;
  const emailChanged = data.email !== existing.email;
  const invalidate = statusChanged || emailChanged;
  db.transaction(() => {
    db.prepare(`UPDATE users SET name = ?, email = ?, role = ?, role_id = ?, status = ?, active = ?,
      department_id = ?, sector = ?, position = ?, phone = ?, extra_permissions = ?,
      session_version = session_version + ?, email_verified_at = CASE WHEN ? THEN NULL ELSE email_verified_at END WHERE id = ?`)
      .run(data.name, data.email, legacy, data.roleId, data.status, data.status === 'active' ? 1 : 0,
        data.departmentId, data.sector, data.position, data.phone, JSON.stringify(data.extra),
        Number(invalidate), Number(emailChanged), id);
    if (invalidate) db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(nowIso(), id);
  })();

  if (statusChanged) {
    const action = data.status === 'blocked' ? 'usuario_bloqueado' : data.status === 'inactive' ? 'usuario_desativado' : data.status === 'active' ? 'usuario_ativado' : 'usuario_status_alterado';
    audit(req, action, `${data.name} (${data.email})`, 'user', id);
    if (data.status === 'blocked') sendTemplate('blocked', { to: data.email, user: { name: data.name }, userId: id }).catch(() => {});
  }
  if (data.roleId !== existing.role_id ||
      JSON.stringify(data.extra) !== JSON.stringify(effectivePermissions({}, safeJson(existing.extra_permissions, {})))) {
    audit(req, 'permissoes_usuario_alteradas', `${existing.role_name || existing.role} → ${data.role.name}`, 'user', id);
  }
  audit(req, 'usuario_editado', `${data.name} (${data.email}) — perfil ${data.role.name}`, 'user', id);
  res.json({ message: 'Usuário atualizado com sucesso.' });
});

router.delete('/users/:id', requirePerm('users', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const existing = userDetail(id);
  if (!existing) throw httpError(404, 'Usuário não encontrado.');
  if (id === req.user.id) throw httpError(409, 'Você não pode desativar sua própria conta.');
  if (existing.role_key === 'admin' && activeAdminCount(id) === 0) {
    throw httpError(409, 'É necessário manter ao menos um administrador ativo no sistema.');
  }
  db.transaction(() => {
    db.prepare("UPDATE users SET status = 'inactive', active = 0, session_version = session_version + 1 WHERE id = ?").run(id);
    db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(nowIso(), id);
  })();
  audit(req, 'usuario_desativado', `${existing.name} (${existing.email})`, 'user', id);
  res.json({ message: 'Usuário desativado. O histórico de atividades foi preservado.' });
});

router.delete('/users/:id/permanent', requirePerm('users', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  db.transaction(() => {
    const account = userDetail(id);
    if (!account) throw httpError(404, 'Usuário não encontrado.');
    if (id === req.user.id) throw httpError(409, 'Você não pode excluir sua própria conta.');
    if (account.role_key === 'admin' && account.active && activeAdminCount(id) === 0) {
      throw httpError(409, 'É necessário manter ao menos um administrador ativo no sistema.');
    }
    if (account.has_asset_records) {
      throw httpError(409, 'Este usuário possui registros patrimoniais. Desative a conta para preservar o histórico.');
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    audit(req, 'usuario_excluido', `${account.name} (${account.email})`, 'user', id);
  }).immediate();
  res.json({ message: 'Usuário excluído. Os registros de auditoria foram preservados.' });
});

router.post('/users/:id/status', requirePerm('users', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const existing = userDetail(id);
  if (!existing) throw httpError(404, 'Usuário não encontrado.');
  const status = String(req.body?.status || '');
  if (!['pending', 'active', 'blocked', 'inactive'].includes(status)) throw httpError(422, 'Situação inválida.');
  if (id === req.user.id && status !== 'active') throw httpError(409, 'Você não pode bloquear ou desativar sua própria conta.');
  if (status === 'active' && existing.status !== 'active' && existing.invited_at && !existing.password_changed_at && !existing.email_verified_at) {
    throw httpError(409, 'Esta conta precisa concluir a ativação por convite.');
  }
  if (existing.role_key === 'admin' && status !== 'active' && activeAdminCount(id) === 0) {
    throw httpError(409, 'É necessário manter ao menos um administrador ativo no sistema.');
  }
  db.transaction(() => {
    db.prepare('UPDATE users SET status = ?, active = ?, session_version = session_version + 1 WHERE id = ?')
      .run(status, status === 'active' ? 1 : 0, id);
    db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(nowIso(), id);
  })();
  const labels = { pending: 'aguardando ativação', active: 'ativa', blocked: 'bloqueada', inactive: 'inativa' };
  audit(req, `usuario_${status}`, `${existing.name} (${existing.email}) — conta ${labels[status]}`, 'user', id);
  if (status === 'blocked') sendTemplate('blocked', { to: existing.email, user: { name: existing.name }, userId: id }).catch(() => {});
  res.json({ message: `Situação da conta alterada para ${labels[status]}.` });
});

router.post('/users/:id/resend-invite', requirePerm('users', 'edit'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const user = userDetail(id);
    if (!user) throw httpError(404, 'Usuário não encontrado.');
    if (user.status !== 'pending') throw httpError(409, 'Este usuário não está aguardando ativação.');
    const token = issueToken({ userId: id, type: 'invite', ttlMs: inviteTtlMs(), createdBy: req.user.id, ip: clientIp(req) });
    const link = `${appUrl(req)}/#/activate?token=${encodeURIComponent(token.raw)}`;
    const hours = Math.round(inviteTtlMs() / 3600000);
    await sendTemplate('invite', { to: user.email, user, link, expiresText: `${hours} hora(s)`, userId: id });
    db.prepare('UPDATE users SET invited_at = ?, invited_by = ? WHERE id = ?').run(nowIso(), req.user.id, id);
    audit(req, 'convite_reenviado', `${user.name} (${user.email})`, 'user', id);
    res.json({ message: 'Convite reenviado. O token anterior foi invalidado.', invite_url: mailConfig().transport === 'file' ? link : undefined });
  } catch (err) { next(err); }
});

router.post('/users/:id/send-reset', requirePerm('users', 'edit'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const user = userDetail(id);
    if (!user) throw httpError(404, 'Usuário não encontrado.');
    if (user.status !== 'active') throw httpError(409, 'Só é possível enviar redefinição para contas ativas.');
    const token = issueToken({ userId: id, type: 'reset', ttlMs: resetTtlMs(), createdBy: req.user.id, ip: clientIp(req) });
    const link = `${appUrl(req)}/#/reset?token=${encodeURIComponent(token.raw)}`;
    const minutes = Math.round(resetTtlMs() / 60000);
    await sendTemplate('reset', { to: user.email, user, link, expiresText: `${minutes} minutos`, userId: id });
    audit(req, 'redefinicao_solicitada_admin', `${user.name} (${user.email})`, 'user', id);
    res.json({ message: 'E-mail de redefinição de senha enviado.', reset_url: mailConfig().transport === 'file' ? link : undefined });
  } catch (err) { next(err); }
});

/* =========================================================
   PERFIS E PERMISSÕES
   ========================================================= */
router.get('/roles', requirePerm('roles', 'view'), (req, res) => {
  const items = db.prepare(`SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
    FROM roles r ORDER BY r.is_system DESC, r.name COLLATE NOCASE`).all()
    .map((r) => ({ ...r, is_system: !!r.is_system, permissions: rolePermissions(r) }));
  res.json({ items, modules: MODULES, actions: ACTIONS });
});

router.put('/roles/:id', requirePerm('roles', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const role = getRole(id);
  if (!role) throw httpError(404, 'Perfil não encontrado.');
  const v = new Validator(req.body);
  const description = v.str('description', 'Descrição', { max: 300 });
  v.throwIfErrors();
  if (req.body?.name !== undefined && req.body.name !== role.name) {
    throw httpError(422, 'O nome do perfil é fixo.');
  }
  let perms = normalizePermissions(req.body?.permissions);
  if (role.key === 'admin') {
    for (const mod of ['users', 'roles', 'settings']) {
      for (const action of ACTIONS.map((a) => a.key)) perms[mod][action] = true;
    }
  }
  db.prepare('UPDATE roles SET description = ?, permissions = ?, updated_at = ? WHERE id = ?')
    .run(description, JSON.stringify(perms), nowIso(), id);
  audit(req, 'perfil_atualizado', `${role.name} — permissões atualizadas`, 'role', id);
  res.json({ message: 'Perfil e permissões salvos. As alterações valem imediatamente para todos os usuários do perfil.' });
});

/* =========================================================
   AUDITORIA
   ========================================================= */
router.get('/audit', requirePerm('audit', 'view'), (req, res) => {
  const where = [];
  const params = [];
  if (req.query.q) {
    const like = `%${String(req.query.q).trim()}%`;
    where.push('(a.user_name LIKE ? OR a.action LIKE ? OR a.details LIKE ? OR a.entity_type LIKE ?)');
    params.push(like, like, like, like);
  }
  if (req.query.user_id) { where.push('a.user_id = ?'); params.push(Number(req.query.user_id)); }
  if (req.query.action) { where.push('a.action = ?'); params.push(req.query.action); }
  if (req.query.entity_type) { where.push('a.entity_type = ?'); params.push(req.query.entity_type); }
  if (req.query.from) { where.push('date(a.created_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(a.created_at) <= date(?)'); params.push(req.query.to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { page, pageSize } = pagination(req.query, 40);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM audit_logs a ${whereSql}`).get(...params).n;
  const items = db.prepare(`SELECT a.*, u.name AS current_user_name FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
      ${whereSql} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize);
  const actions = db.prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action').all().map((r) => r.action);
  res.json({ items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), actions });
});

/* =========================================================
   CONFIGURAÇÕES
   ========================================================= */
router.get('/settings', requirePerm('settings', 'view'), (req, res) => {
  const data = {};
  for (const row of db.prepare('SELECT key, value FROM settings').all()) data[row.key] = row.value;
  delete data.smtp_pass_enc;
  res.json({
    settings: {
      ...data,
      status_meta: getSettingJson('status_meta', {}),
      condition_meta: getSettingJson('condition_meta', {}),
      movement_meta: getSettingJson('movement_meta', {}),
      maintenance_meta: getSettingJson('maintenance_meta', {}),
      disposal_reasons: getSettingJson('disposal_reasons', []),
      maintenance_types: getSettingJson('maintenance_types', []),
      smtp_has_password: !!getSetting('smtp_pass_enc', ''),
    },
    categories: db.prepare('SELECT * FROM categories ORDER BY sort, name').all().map((c) => ({ ...c, technical_schema: safeJson(c.technical_schema, []) })),
    subcategories: db.prepare('SELECT * FROM subcategories ORDER BY name').all(),
    brands: db.prepare('SELECT * FROM brands ORDER BY name COLLATE NOCASE').all(),
    dbPath: 'data/inventario.db',
  });
});

router.put('/settings', requirePerm('settings', 'edit'), (req, res) => {
  db.transaction(() => saveSettings(req))();
  res.json({ message: 'Configurações salvas com sucesso.' });
});

function saveSettings(req) {
  const allowed = ['company_name', 'company_subtitle', 'company_logo', 'equipment_prefix', 'stale_days', 'disposal_reasons', 'maintenance_types', 'status_meta', 'condition_meta', 'movement_meta', 'maintenance_meta', 'app_url', 'support_email', 'support_phone', 'invite_ttl_hours', 'reset_ttl_minutes', 'password_min_length', 'login_max_attempts', 'login_lock_minutes'];
  const b = req.body || {};
  if (b.company_name !== undefined) {
    const name = String(b.company_name).trim();
    if (!name || name.length > 150) throw httpError(422, 'Nome da empresa inválido.', { company_name: 'Informe um nome de até 150 caracteres.' });
    setSetting('company_name', name);
  }
  if (b.company_subtitle !== undefined) setSetting('company_subtitle', String(b.company_subtitle).slice(0, 150));
  if (b.company_logo !== undefined) setSetting('company_logo', String(b.company_logo).slice(0, 300));
  if (b.equipment_prefix !== undefined) {
    const prefix = String(b.equipment_prefix).trim().toUpperCase();
    if (!/^[A-Z0-9]{2,8}$/.test(prefix)) throw httpError(422, 'Prefixo deve ter 2 a 8 letras/números.', { equipment_prefix: 'Prefixo inválido.' });
    setSetting('equipment_prefix', prefix);
  }
  if (b.stale_days !== undefined) {
    const n = Number(b.stale_days);
    if (!Number.isFinite(n) || n < 1 || n > 3650) throw httpError(422, 'Dias sem uso inválido.', { stale_days: 'Use um valor entre 1 e 3650.' });
    setSetting('stale_days', Math.round(n));
  }
  if (b.disposal_reasons !== undefined) {
    if (!Array.isArray(b.disposal_reasons)) throw httpError(422, 'Motivos de descarte inválidos.');
    setSetting('disposal_reasons', b.disposal_reasons.map((s) => String(s).slice(0, 150)).filter(Boolean).slice(0, 50));
  }
  if (b.maintenance_types !== undefined) {
    if (!Array.isArray(b.maintenance_types)) throw httpError(422, 'Tipos de manutenção inválidos.');
    setSetting('maintenance_types', b.maintenance_types.map((s) => String(s).slice(0, 80)).filter(Boolean).slice(0, 50));
  }
  if (b.app_url !== undefined) {
    if (req.user.role !== 'admin') throw httpError(403, 'Somente administradores podem alterar links de acesso.');
    setSetting('app_url', publicAppUrl(b.app_url));
  }
  if (b.support_email !== undefined) setSetting('support_email', String(b.support_email).slice(0, 200));
  if (b.support_phone !== undefined) setSetting('support_phone', String(b.support_phone).slice(0, 60));
  for (const [key, min, max] of [['invite_ttl_hours', 1, 168], ['reset_ttl_minutes', 15, 30], ['password_min_length', 10, 64], ['login_max_attempts', 3, 10], ['login_lock_minutes', 1, 120]]) {
    if (b[key] !== undefined) {
      const n = Number(b[key]);
      if (!Number.isFinite(n) || n < min || n > max) throw httpError(422, `Valor inválido para ${key}.`);
      setSetting(key, Math.round(n));
    }
  }
  for (const [key, keys] of [['status_meta', STATUS_KEYS], ['condition_meta', CONDITION_KEYS], ['movement_meta', MOVEMENT_KEYS], ['maintenance_meta', MAINTENANCE_STATUS_KEYS]]) {
    if (b[key] !== undefined) {
      if (typeof b[key] !== 'object' || Array.isArray(b[key])) throw httpError(422, 'Configuração inválida.');
      const current = getSettingJson(key, {});
      const next = { ...current };
      for (const k of keys) {
        if (b[key][k]) {
          next[k] = {
            ...current[k],
            label: String(b[key][k].label || current[k]?.label || k).slice(0, 80),
            ...(b[key][k].color ? { color: String(b[key][k].color).slice(0, 20) } : {}),
            ...(b[key][k].description !== undefined ? { description: String(b[key][k].description).slice(0, 300) } : {}),
          };
        }
      }
      setSetting(key, next);
    }
  }
  audit(req, 'configuracao_alterada', Object.keys(b).filter((k) => allowed.includes(k)).join(', '), 'settings');
}

router.post('/settings/logo', requirePerm('settings', 'edit'), logoUpload.single('logo'), (req, res) => {
  if (!req.file) throw httpError(422, 'Selecione uma imagem.');
  const old = getSetting('company_logo', '');
  setSetting('company_logo', `/uploads/${req.file.filename}`);
  if (old && old.startsWith('/uploads/')) {
    try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(old))); } catch { /* ignore */ }
  }
  audit(req, 'logo_alterado', req.file.originalname, 'settings');
  res.json({ logo: `/uploads/${req.file.filename}`, message: 'Logotipo atualizado.' });
});

router.delete('/settings/logo', requirePerm('settings', 'edit'), (req, res) => {
  const old = getSetting('company_logo', '');
  setSetting('company_logo', '');
  if (old && old.startsWith('/uploads/')) {
    try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(old))); } catch { /* ignore */ }
  }
  audit(req, 'logo_removido', '', 'settings');
  res.json({ message: 'Logotipo removido.' });
});

/* =========================================================
   CONFIGURAÇÃO DE E-MAIL
   ========================================================= */
router.get('/email/settings', requirePerm('settings', 'view'), (req, res) => {
  const cfg = mailConfig();
  res.json({
    config: {
      mail_transport: cfg.transport,
      smtp_host: cfg.host,
      smtp_port: cfg.port,
      smtp_secure: cfg.security,
      smtp_user: cfg.user,
      smtp_has_password: !!getSetting('smtp_pass_enc', ''),
      mail_from_email: cfg.fromEmail,
      mail_from_name: cfg.fromName,
      mail_reply_to: cfg.replyTo,
      app_url: cfg.appUrl,
      support_email: cfg.supportEmail,
      support_phone: cfg.supportPhone,
      invite_ttl_hours: Number(getSetting('invite_ttl_hours', '24')) || 24,
      reset_ttl_minutes: Number(getSetting('reset_ttl_minutes', '30')) || 30,
    },
    log: db.prepare(`SELECT e.*, u.name AS user_name FROM email_log e LEFT JOIN users u ON u.id = e.user_id
      ORDER BY e.created_at DESC, e.id DESC LIMIT 20`).all(),
    templates: [
      { key: 'invite', label: 'Convite de acesso' },
      { key: 'activated', label: 'Confirmação de ativação' },
      { key: 'reset', label: 'Recuperação de senha' },
      { key: 'password_changed', label: 'Confirmação de alteração de senha' },
      { key: 'blocked', label: 'Bloqueio de conta' },
      { key: 'admin_notification', label: 'Notificação administrativa' },
    ],
  });
});

router.put('/email/settings', requirePerm('settings', 'edit'), (req, res) => {
  db.transaction(() => saveEmailSettings(req))();
  res.json({ message: 'Configurações de e-mail salvas.' });
});

function saveEmailSettings(req) {
  const b = req.body || {};
  if (b.mail_transport !== undefined) {
    if (!['smtp', 'file'].includes(b.mail_transport)) throw httpError(422, 'Modo de envio inválido.');
    setSetting('mail_transport', b.mail_transport);
  }
  if (b.smtp_host !== undefined) setSetting('smtp_host', String(b.smtp_host).trim().slice(0, 200));
  if (b.smtp_port !== undefined) {
    const n = Number(b.smtp_port);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw httpError(422, 'Porta SMTP inválida.', { smtp_port: 'Use uma porta entre 1 e 65535.' });
    setSetting('smtp_port', n);
  }
  if (b.smtp_secure !== undefined) {
    if (!['none', 'starttls', 'ssl'].includes(b.smtp_secure)) throw httpError(422, 'Segurança SMTP inválida.');
    setSetting('smtp_secure', b.smtp_secure);
  }
  if (b.smtp_user !== undefined) setSetting('smtp_user', String(b.smtp_user).trim().slice(0, 200));
  if (b.smtp_pass) setSetting('smtp_pass_enc', encryptSecret(String(b.smtp_pass)));
  if (b.clear_password) setSetting('smtp_pass_enc', '');
  if (b.mail_from_email !== undefined) {
    const email = String(b.mail_from_email).trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(422, 'E-mail remetente inválido.', { mail_from_email: 'Informe um e-mail válido.' });
    setSetting('mail_from_email', email);
  }
  if (b.mail_from_name !== undefined) setSetting('mail_from_name', String(b.mail_from_name).trim().slice(0, 120));
  if (b.mail_reply_to !== undefined) setSetting('mail_reply_to', String(b.mail_reply_to).trim().slice(0, 200));
  if (b.app_url !== undefined) {
    setSetting('app_url', publicAppUrl(b.app_url));
  }
  if (b.support_email !== undefined) setSetting('support_email', String(b.support_email).trim().slice(0, 200));
  if (b.support_phone !== undefined) setSetting('support_phone', String(b.support_phone).trim().slice(0, 60));
  if (b.invite_ttl_hours !== undefined) {
    const n = Number(b.invite_ttl_hours);
    if (!Number.isFinite(n) || n < 1 || n > 168) throw httpError(422, 'Validade do convite deve ficar entre 1 e 168 horas.');
    setSetting('invite_ttl_hours', Math.round(n));
  }
  if (b.reset_ttl_minutes !== undefined) {
    const n = Number(b.reset_ttl_minutes);
    if (!Number.isFinite(n) || n < 15 || n > 30) throw httpError(422, 'Validade da recuperação deve ficar entre 15 e 30 minutos.');
    setSetting('reset_ttl_minutes', Math.round(n));
  }
  audit(req, 'email_configurado', 'Configurações de envio de e-mail atualizadas', 'settings');
}

router.post('/email/test', requirePerm('settings', 'edit'), async (req, res, next) => {
  try {
    const to = String(req.body?.to || req.user.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw httpError(422, 'Informe um e-mail de destino válido.');
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:20px auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">
        <h2 style="margin:0 0 8px;color:#1d4ed8">Teste de envio concluído</h2>
        <p style="color:#334155;line-height:1.6">Mensagem de teste do Sistema de Gestão de Ativos de TI.</p>
        <p style="color:#64748b;font-size:12px">Enviado em ${new Date().toLocaleString('pt-BR')}.</p></div>`;
    const delivery = await sendMail({ to, subject: 'Teste de e-mail — Gestão de Ativos de TI', html, template: 'test', userId: req.user.id });
    audit(req, 'email_teste', `Teste de envio para ${to}`, 'settings');
    res.json({ message: delivery.mode === 'file'
      ? 'Mensagem de teste gravada em data/mail-outbox.'
      : `E-mail de teste enviado para ${to}.` });
  } catch (err) { next(err); }
});

router.get('/email/log', requirePerm('settings', 'view'), (req, res) => {
  const items = db.prepare(`SELECT e.*, u.name AS user_name FROM email_log e LEFT JOIN users u ON u.id = e.user_id
    ORDER BY e.created_at DESC, e.id DESC LIMIT 100`).all();
  res.json({ items });
});

/* =========================================================
   CATEGORIAS / SUBCATEGORIAS / MARCAS
   ========================================================= */
router.get('/categories', requirePerm('categories', 'view'), (req, res) => {
  const items = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM equipment e WHERE e.category_id = c.id AND e.deleted_at IS NULL) AS equipment_count
      FROM categories c ORDER BY c.sort, c.name`).all().map((c) => ({ ...c, technical_schema: safeJson(c.technical_schema, []) }));
  const subcategories = db.prepare('SELECT * FROM subcategories ORDER BY name').all();
  const brands = db.prepare('SELECT * FROM brands ORDER BY name COLLATE NOCASE').all();
  res.json({ items, subcategories, brands });
});

router.post('/categories', requirePerm('categories', 'create'), (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da categoria', { required: true, max: 100 });
  const icon = v.str('icon', 'Ícone', { max: 40 }) || 'box';
  const schema = v.json('technical_schema', 'Campos técnicos', []);
  const sort = v.int('sort', 'Ordem') || 0;
  v.throwIfErrors();
  if (!Array.isArray(schema)) throw httpError(422, 'Campos técnicos inválidos.');
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE').get(name)) throw httpError(409, 'Já existe uma categoria com este nome.', { name: 'Nome duplicado.' });
  const cleanSchema = schema.slice(0, 40).map((f) => ({ key: String(f.key || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40), label: String(f.label || '').slice(0, 100), type: ['text', 'number', 'select', 'textarea'].includes(f.type) ? f.type : 'text', placeholder: String(f.placeholder || '').slice(0, 100), options: Array.isArray(f.options) ? f.options.map((o) => String(o).slice(0, 80)) : [] })).filter((f) => f.key && f.label);
  const id = db.prepare('INSERT INTO categories (name, icon, technical_schema, sort, active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
    .run(name, icon, JSON.stringify(cleanSchema), sort, nowIso()).lastInsertRowid;
  audit(req, 'categoria_criada', name, 'category', id);
  res.status(201).json({ id, message: 'Categoria criada.' });
});

router.put('/categories/:id', requirePerm('categories', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!cat) throw httpError(404, 'Categoria não encontrada.');
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da categoria', { required: true, max: 100 });
  const icon = v.str('icon', 'Ícone', { max: 40 }) || 'box';
  const sort = v.int('sort', 'Ordem') || 0;
  const active = v.bool('active', true);
  const schema = req.body.technical_schema !== undefined ? v.json('technical_schema', 'Campos técnicos', []) : safeJson(cat.technical_schema, []);
  v.throwIfErrors();
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE AND id <> ?').get(name, id)) throw httpError(409, 'Já existe uma categoria com este nome.', { name: 'Nome duplicado.' });
  const cleanSchema = Array.isArray(schema) ? schema.slice(0, 40).map((f) => ({ key: String(f.key || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40), label: String(f.label || '').slice(0, 100), type: ['text', 'number', 'select', 'textarea'].includes(f.type) ? f.type : 'text', placeholder: String(f.placeholder || '').slice(0, 100), options: Array.isArray(f.options) ? f.options.map((o) => String(o).slice(0, 80)) : [] })).filter((f) => f.key && f.label) : [];
  db.prepare('UPDATE categories SET name=?, icon=?, technical_schema=?, sort=?, active=? WHERE id=?')
    .run(name, icon, JSON.stringify(cleanSchema), sort, active ? 1 : 0, id);
  audit(req, 'categoria_editada', name, 'category', id);
  res.json({ message: 'Categoria atualizada.' });
});

router.delete('/categories/:id', requirePerm('categories', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!cat) throw httpError(404, 'Categoria não encontrada.');
  const refs = db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE category_id = ? AND deleted_at IS NULL').get(id).n;
  if (refs) {
    db.prepare('UPDATE categories SET active = 0 WHERE id = ?').run(id);
    return res.json({ message: 'Categoria possui equipamentos e foi desativada (não aparece em novos cadastros).' });
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  audit(req, 'categoria_removida', cat.name, 'category', id);
  res.json({ message: 'Categoria removida.' });
});

router.post('/categories/:id/subcategories', requirePerm('categories', 'create'), (req, res) => {
  const categoryId = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) throw httpError(404, 'Categoria não encontrada.');
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da subcategoria', { required: true, max: 100 });
  v.throwIfErrors();
  if (db.prepare('SELECT 1 FROM subcategories WHERE category_id = ? AND name = ? COLLATE NOCASE').get(categoryId, name)) throw httpError(409, 'Subcategoria já existe.');
  const id = db.prepare('INSERT INTO subcategories (category_id, name, active) VALUES (?, ?, 1)').run(categoryId, name).lastInsertRowid;
  res.status(201).json({ id, message: 'Subcategoria criada.' });
});

router.delete('/subcategories/:id', requirePerm('categories', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const sub = db.prepare('SELECT * FROM subcategories WHERE id = ?').get(id);
  if (!sub) throw httpError(404, 'Subcategoria não encontrada.');
  const refs = db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE subcategory_id = ? AND deleted_at IS NULL').get(id).n;
  if (refs) throw httpError(409, 'Subcategoria em uso por equipamentos. Desative-a em vez de excluir.');
  db.prepare('DELETE FROM subcategories WHERE id = ?').run(id);
  res.json({ message: 'Subcategoria removida.' });
});

router.post('/brands', requirePerm('categories', 'create'), (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome do fabricante', { required: true, max: 100 });
  v.throwIfErrors();
  if (db.prepare('SELECT 1 FROM brands WHERE name = ? COLLATE NOCASE').get(name)) throw httpError(409, 'Fabricante já cadastrado.', { name: 'Nome duplicado.' });
  const id = db.prepare('INSERT INTO brands (name, active, created_at) VALUES (?, 1, ?)').run(name, nowIso()).lastInsertRowid;
  res.status(201).json({ id, message: 'Fabricante cadastrado.' });
});

router.delete('/brands/:id', requirePerm('categories', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(id);
  if (!brand) throw httpError(404, 'Fabricante não encontrado.');
  const refs = db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE brand_id = ? AND deleted_at IS NULL').get(id).n;
  if (refs) {
    db.prepare('UPDATE brands SET active = 0 WHERE id = ?').run(id);
    return res.json({ message: 'Fabricante em uso e foi desativado.' });
  }
  db.prepare('DELETE FROM brands WHERE id = ?').run(id);
  res.json({ message: 'Fabricante removido.' });
});

/* =========================================================
   MANUTENÇÃO DO BANCO
   ========================================================= */
router.get('/admin/demo-count', requirePerm('settings', 'view'), (req, res) => {
  const equipment = db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE is_demo = 1').get().n;
  const collaborators = db.prepare('SELECT COUNT(*) AS n FROM collaborators WHERE is_demo = 1').get().n;
  res.json({ equipment, collaborators });
});

router.post('/admin/demo/remove', requirePerm('settings', 'edit'), (req, res) => {
  const ids = db.prepare('SELECT id FROM equipment WHERE is_demo = 1').all().map((r) => r.id);
  const count = ids.length;
  const remove = db.transaction(() => {
    for (const id of ids) {
      db.prepare('DELETE FROM inventory_scans WHERE equipment_id = ?').run(id);
      db.prepare('DELETE FROM attachments WHERE equipment_id = ?').run(id);
      db.prepare('DELETE FROM equipment_history WHERE equipment_id = ?').run(id);
      db.prepare('DELETE FROM movements WHERE equipment_id = ?').run(id);
      db.prepare('DELETE FROM maintenance WHERE equipment_id = ?').run(id);
      db.prepare('DELETE FROM disposals WHERE equipment_id = ?').run(id);
      db.prepare('DELETE FROM equipment WHERE id = ?').run(id);
    }
    db.prepare(`DELETE FROM collaborators AS c WHERE is_demo = 1
      AND NOT EXISTS (SELECT 1 FROM equipment WHERE collaborator_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM movements WHERE from_collaborator_id = c.id OR to_collaborator_id = c.id)`).run();
  });
  remove();
  audit(req, 'dados_demo_removidos', `${count} equipamento(s) de demonstração removido(s)`, 'system');
  res.json({ message: `${count} equipamento(s) de demonstração removido(s). Os dados reais foram preservados.` });
});

router.get('/admin/backup', requirePerm('settings', 'edit'), async (req, res, next) => {
  try {
    const name = `backup-inventario-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`;
    const tmp = path.join(DATA_DIR, `backup-${randomId(6)}.db`);
    await db.backup(tmp);
    audit(req, 'backup', name, 'system');
    res.download(tmp, name, () => { try { fs.unlinkSync(tmp); } catch { /* ignore */ } });
  } catch (err) { next(err); }
});

router.get('/admin/info', requirePerm('settings', 'view'), (req, res) => {
  const counts = {
    equipment: db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE deleted_at IS NULL').get().n,
    movements: db.prepare('SELECT COUNT(*) AS n FROM movements').get().n,
    maintenance: db.prepare('SELECT COUNT(*) AS n FROM maintenance').get().n,
    disposals: db.prepare('SELECT COUNT(*) AS n FROM disposals').get().n,
    audit: db.prepare('SELECT COUNT(*) AS n FROM audit_logs').get().n,
    users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
    attachments: db.prepare('SELECT COUNT(*) AS n FROM attachments').get().n,
  };
  let dbSize = 0;
  try { dbSize = fs.statSync(path.join(__dirname, '..', '..', 'data', 'inventario.db')).size; } catch { /* ignore */ }
  res.json({ counts, dbSize, version: '1.1.0', node: process.version, uptime: process.uptime() });
});

module.exports = router;
