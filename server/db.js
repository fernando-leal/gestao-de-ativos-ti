'use strict';
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const {
  DATA_DIR, nowIso, safeJson, randomId, DEFAULT_STATUS_META, DEFAULT_CONDITION_META,
  DEFAULT_MOVEMENT_META, DEFAULT_MAINTENANCE_META, DISPOSAL_REASONS,
} = require('./lib');
const { DEFAULT_ROLES, normalizePermissions, LEGACY_ROLE_MAP, legacyRoleKey } = require('./permissions');

const dbPath = process.env.DB_PATH || path.join(DATA_DIR, 'inventario.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// ---------- Settings ----------
function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  return row.value;
}
function getSettingJson(key, fallback) {
  return safeJson(getSetting(key), fallback);
}
function setSetting(key, value) {
  const v = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, v);
}

function ensureDefaults() {
  const defaults = {
    company_name: 'Gestão de Ativos de TI',
    company_subtitle: 'Gestão de Ativos de TI',
    company_logo: '',
    equipment_prefix: 'PAT',
    equipment_seq: '1',
    stale_days: '90',
    status_meta: DEFAULT_STATUS_META,
    condition_meta: DEFAULT_CONDITION_META,
    movement_meta: DEFAULT_MOVEMENT_META,
    maintenance_meta: DEFAULT_MAINTENANCE_META,
    disposal_reasons: DISPOSAL_REASONS,
    maintenance_types: ['Corretiva', 'Preventiva', 'Upgrade', 'Troca de peças', 'Limpeza'],
    statuses_enabled: ['available', 'in_use', 'borrowed', 'maintenance', 'awaiting_technical', 'awaiting_disposal', 'discarded'],
    app_url: `http://localhost:${Number(process.env.PORT || 3000)}`,
    support_email: '',
    support_phone: '',
    invite_ttl_hours: '24',
    reset_ttl_minutes: '30',
    password_min_length: '10',
    login_max_attempts: '5',
    login_lock_minutes: '15',
    mail_transport: 'smtp',
    smtp_host: '',
    smtp_port: '587',
    smtp_secure: 'starttls',
    smtp_user: '',
    smtp_pass_enc: '',
    mail_from_email: '',
    mail_from_name: 'Gestão de Ativos de TI',
    mail_reply_to: '',
  };
  const stmt = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) stmt.run(k, typeof v === 'object' ? JSON.stringify(v) : v);
}

function getMeta() {
  const statusMeta = getSettingJson('status_meta', DEFAULT_STATUS_META);
  const conditionMeta = getSettingJson('condition_meta', DEFAULT_CONDITION_META);
  return {
    statuses: Object.keys(statusMeta).map((key) => ({ key, ...statusMeta[key] })),
    conditions: Object.keys(conditionMeta).map((key) => ({ key, ...conditionMeta[key] })),
    movementTypes: Object.entries(getSettingJson('movement_meta', DEFAULT_MOVEMENT_META)).map(([key, v]) => ({ key, ...v })),
    maintenanceStatuses: Object.entries(getSettingJson('maintenance_meta', DEFAULT_MAINTENANCE_META)).map(([key, v]) => ({ key, ...v })),
    maintenanceTypes: getSettingJson('maintenance_types', []),
    disposalReasons: getSettingJson('disposal_reasons', DISPOSAL_REASONS),
    categories: db.prepare('SELECT * FROM categories WHERE active = 1 ORDER BY sort, name').all().map((c) => ({ ...c, technical_schema: safeJson(c.technical_schema, []) })),
    subcategories: db.prepare(`SELECT s.*, c.name AS category_name FROM subcategories s
      JOIN categories c ON c.id = s.category_id WHERE s.active = 1 ORDER BY s.name`).all(),
    brands: db.prepare('SELECT * FROM brands WHERE active = 1 ORDER BY name COLLATE NOCASE').all(),
    units: db.prepare('SELECT * FROM units WHERE active = 1 ORDER BY name COLLATE NOCASE').all(),
    departments: db.prepare(`SELECT d.*, u.name AS unit_name FROM departments d
      LEFT JOIN units u ON u.id = d.unit_id WHERE d.active = 1 ORDER BY d.name COLLATE NOCASE`).all(),
    rooms: db.prepare(`SELECT r.*, u.name AS unit_name, d.name AS department_name,
        (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL) AS equipment_count
      FROM rooms r LEFT JOIN units u ON u.id = r.unit_id
      LEFT JOIN departments d ON d.id = r.department_id
      WHERE r.active = 1 ORDER BY r.name COLLATE NOCASE`).all(),
    collaborators: db.prepare(`SELECT c.id, c.name, c.registration, c.email, c.department_id, c.sector, c.unit_id, c.room_id, c.position, c.active,
        (SELECT COUNT(*) FROM equipment e WHERE e.collaborator_id = c.id AND e.deleted_at IS NULL AND e.status IN ('in_use','borrowed')) AS equipment_count
      FROM collaborators c WHERE c.deleted_at IS NULL AND c.active = 1 ORDER BY c.name COLLATE NOCASE`).all(),
    settings: {
      company_name: getSetting('company_name', 'Gestão de Ativos de TI'),
      company_subtitle: getSetting('company_subtitle', ''),
      company_logo: getSetting('company_logo', ''),
      stale_days: Number(getSetting('stale_days', '90')),
      disposal_reasons: getSettingJson('disposal_reasons', DISPOSAL_REASONS),
      maintenance_types: getSettingJson('maintenance_types', []),
      equipment_prefix: getSetting('equipment_prefix', 'PAT'),
    },
  };
}

// ---------- Código automático ----------
const nextCodeTx = db.transaction(() => {
  const prefix = getSetting('equipment_prefix', 'PAT') || 'PAT';
  let seq = Number(getSetting('equipment_seq', '1')) || 1;
  let code;
  do {
    code = `${prefix}-${String(seq).padStart(5, '0')}`;
    seq += 1;
  } while (db.prepare('SELECT 1 FROM equipment WHERE code = ?').get(code));
  setSetting('equipment_seq', seq);
  return code;
});
function nextEquipmentCode() {
  return nextCodeTx();
}

// ---------- Auditoria / histórico ----------
function logAudit({ user, action, entityType, entityId, details, ip, result = 'success' }) {
  db.prepare(`INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details, ip, created_at, result)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(user ? user.id : null, user ? user.name : 'sistema', action, entityType || null,
      entityId || null, details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null, ip || null, nowIso(), result);
}

function logHistory(equipmentId, eventType, title, description, meta, user) {
  db.prepare(`INSERT INTO equipment_history (equipment_id, event_type, title, description, meta, user_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(equipmentId, eventType, title, description || null,
      meta ? (typeof meta === 'string' ? meta : JSON.stringify(meta)) : null,
      user ? user.id : null, nowIso());
}

// ---------- Alterações de esquema incrementais ----------
function columnExists(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}
function ensureColumn(table, column, definition) {
  if (!columnExists(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
ensureColumn('equipment', 'disposed_at', 'TEXT');
ensureColumn('equipment', 'last_inventory_at', 'TEXT');
ensureColumn('inventory_sessions', 'closed_snapshot', 'TEXT');
ensureColumn('rooms', 'is_storage', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('collaborators', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');

// ---------- Migração incremental de usuários / segurança ----------
ensureColumn('users', 'role_id', 'INTEGER');
ensureColumn('users', 'extra_permissions', "TEXT NOT NULL DEFAULT '{}'");
db.transaction(() => {
  if (!columnExists('users', 'status')) {
    ensureColumn('users', 'status', "TEXT NOT NULL DEFAULT 'active'");
    db.exec("UPDATE users SET status = 'inactive' WHERE active = 0");
  }
})();
ensureColumn('users', 'department_id', 'INTEGER');
ensureColumn('users', 'sector', 'TEXT');
ensureColumn('users', 'position', 'TEXT');
ensureColumn('users', 'phone', 'TEXT');
ensureColumn('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'password_changed_at', 'TEXT');
ensureColumn('users', 'email_verified_at', 'TEXT');
ensureColumn('users', 'invited_at', 'TEXT');
ensureColumn('users', 'invited_by', 'INTEGER');
ensureColumn('users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'locked_until', 'TEXT');
ensureColumn('users', 'session_version', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('audit_logs', 'result', "TEXT");
db.exec('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_users_status ON users(status)');

const seedRoles = db.transaction(() => {
  const keys = DEFAULT_ROLES.map((role) => role.key);
  const placeholders = keys.map(() => '?').join(', ');
  const users = db.prepare(`SELECT u.id, u.role, r.key AS role_key
    FROM users u LEFT JOIN roles r ON r.id = u.role_id
    WHERE r.key IS NULL OR r.key NOT IN (${placeholders})`).all(...keys);
  // As contas são reassociadas abaixo na mesma transação, inclusive em bases antigas sem FK.
  db.prepare(`DELETE FROM roles WHERE key NOT IN (${placeholders})`).run(...keys);

  const insert = db.prepare(`INSERT OR IGNORE INTO roles (key, name, description, is_system, permissions, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const setName = db.prepare('UPDATE roles SET name = ?, updated_at = ? WHERE key = ? AND name COLLATE BINARY <> ?');
  const currentNames = new Map(db.prepare('SELECT key, name FROM roles').all().map((r) => [r.key, r.name]));
  const now = nowIso();
  // Libera os nomes oficiais que antes podiam ser usados em outro perfil.
  for (const role of DEFAULT_ROLES) {
    if (currentNames.has(role.key) && currentNames.get(role.key) !== role.name) {
      setName.run(`perfil-${randomId()}`, now, role.key, role.name);
    }
  }
  for (const role of DEFAULT_ROLES) {
    insert.run(role.key, role.name, role.description || null, role.is_system ? 1 : 0,
      JSON.stringify(normalizePermissions(role.permissions)), now, now);
    setName.run(role.name, now, role.key, role.name);
  }
  const byKey = new Map(db.prepare('SELECT id, key, permissions FROM roles').all().map((r) => [r.key, r]));
  const update = db.prepare('UPDATE users SET role_id = ?, role = ? WHERE id = ?');
  for (const u of users) {
    const key = u.role_key ?? u.role;
    const role = byKey.get(LEGACY_ROLE_MAP.get(key) ?? key) ?? byKey.get('consulta');
    update.run(role.id, legacyRoleKey(role.key, safeJson(role.permissions, {})), u.id);
  }
});
seedRoles.immediate();

module.exports = {
  db, dbPath, getSetting, getSettingJson, setSetting, ensureDefaults, getMeta,
  nextEquipmentCode, logAudit, logHistory, seedRoles,
};
