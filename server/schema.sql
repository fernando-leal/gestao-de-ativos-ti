PRAGMA foreign_keys = ON;

-- ============ PERFIS DE ACESSO ============
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  description TEXT,
  is_system INTEGER NOT NULL DEFAULT 0,
  permissions TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ============ USUÁRIOS ============
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'consulta',
  role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
  extra_permissions TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','blocked','inactive')),
  active INTEGER NOT NULL DEFAULT 1,
  department_id INTEGER,
  sector TEXT,
  position TEXT,
  phone TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  password_changed_at TEXT,
  email_verified_at TEXT,
  invited_at TEXT,
  invited_by INTEGER,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  session_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login TEXT
);

-- Tokens de convite e recuperação (armazenados apenas como hash)
CREATE TABLE IF NOT EXISTS auth_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('invite','reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id, type);

CREATE TABLE IF NOT EXISTS revoked_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

-- Histórico de e-mails enviados / falhas
CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL,
  subject TEXT,
  template TEXT,
  status TEXT NOT NULL DEFAULT 'sent',
  error TEXT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_log_date ON email_log(created_at);

-- ============ LOCALIZAÇÕES ============
CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE,
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE(name, unit_id)
);

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE,
  code TEXT,
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  sector TEXT,
  floor TEXT,
  description TEXT,
  manager TEXT,
  notes TEXT,
  is_storage INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE(name, unit_id)
);

-- ============ CATÁLOGOS ============
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  icon TEXT DEFAULT 'box',
  technical_schema TEXT NOT NULL DEFAULT '[]',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subcategories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(category_id, name)
);

CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- ============ COLABORADORES ============
CREATE TABLE IF NOT EXISTS collaborators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  registration TEXT UNIQUE COLLATE NOCASE,
  email TEXT,
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  sector TEXT,
  position TEXT,
  room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  extension TEXT,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_collab_dept ON collaborators(department_id);

-- ============ EQUIPAMENTOS ============
CREATE TABLE IF NOT EXISTS equipment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  subcategory_id INTEGER REFERENCES subcategories(id) ON DELETE SET NULL,
  brand_id INTEGER REFERENCES brands(id) ON DELETE SET NULL,
  model TEXT,
  serial_number TEXT,
  patrimony TEXT,
  extra_code TEXT,
  acquisition_date TEXT,
  invoice_number TEXT,
  acquisition_value REAL,
  supplier TEXT,
  specs TEXT NOT NULL DEFAULT '{}',
  custom_fields TEXT NOT NULL DEFAULT '[]',
  condition TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('new','excellent','good','regular','bad','damaged')),
  condition_notes TEXT,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','in_use','borrowed','maintenance','awaiting_technical','awaiting_disposal','discarded')),
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  cabinet TEXT,
  location_notes TEXT,
  collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  delivery_date TEXT,
  delivered_by TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_eq_status ON equipment(status);
CREATE INDEX IF NOT EXISTS idx_eq_category ON equipment(category_id);
CREATE INDEX IF NOT EXISTS idx_eq_room ON equipment(room_id);
CREATE INDEX IF NOT EXISTS idx_eq_collab ON equipment(collaborator_id);
CREATE INDEX IF NOT EXISTS idx_eq_deleted ON equipment(deleted_at);
CREATE UNIQUE INDEX IF NOT EXISTS ux_eq_serial ON equipment(serial_number) WHERE serial_number IS NOT NULL AND serial_number <> '' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_eq_patrimony ON equipment(patrimony) WHERE patrimony IS NOT NULL AND patrimony <> '' AND deleted_at IS NULL;

-- ============ MOVIMENTAÇÕES ============
CREATE TABLE IF NOT EXISTS movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE RESTRICT,
  type TEXT NOT NULL,
  from_room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  to_room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  from_collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  to_collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  from_status TEXT,
  to_status TEXT,
  from_condition TEXT,
  to_condition TEXT,
  notes TEXT,
  occurred_at TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_mov_eq ON movements(equipment_id);
CREATE INDEX IF NOT EXISTS idx_mov_date ON movements(occurred_at);

-- ============ MANUTENÇÃO ============
CREATE TABLE IF NOT EXISTS maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE RESTRICT,
  type TEXT NOT NULL DEFAULT 'corrective',
  defect TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  technician TEXT,
  company TEXT,
  estimated_cost REAL,
  final_cost REAL,
  completed_at TEXT,
  diagnosis TEXT,
  solution TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','analysis','awaiting_approval','awaiting_parts','in_progress','completed','unrepairable')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maint_eq ON maintenance(equipment_id);
CREATE INDEX IF NOT EXISTS idx_maint_status ON maintenance(status);

-- ============ DESCARTE ============
CREATE TABLE IF NOT EXISTS disposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  condition TEXT,
  technical_report TEXT,
  evaluator TEXT,
  requested_at TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT,
  destination TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_disp_eq ON disposals(equipment_id);

-- ============ ANEXOS ============
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'photo',
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

-- ============ HISTÓRICO / AUDITORIA ============
CREATE TABLE IF NOT EXISTS equipment_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  meta TEXT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hist_eq ON equipment_history(equipment_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id INTEGER,
  details TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_logs(created_at);

-- ============ INVENTÁRIO FÍSICO ============
CREATE TABLE IF NOT EXISTS inventory_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  started_at TEXT NOT NULL,
  closed_at TEXT,
  closed_snapshot TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES inventory_sessions(id) ON DELETE CASCADE,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  scanned_at TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(session_id, equipment_id)
);

-- ============ CONFIGURAÇÕES ============
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
