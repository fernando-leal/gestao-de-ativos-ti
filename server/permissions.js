'use strict';

/**
 * Catálogo central de módulos e ações do sistema.
 * O backend e o frontend compartilham esta mesma estrutura (via /api/meta).
 */
const ACTIONS = [
  { key: 'view', label: 'Visualizar' },
  { key: 'create', label: 'Cadastrar' },
  { key: 'edit', label: 'Editar' },
  { key: 'delete', label: 'Excluir' },
  { key: 'approve', label: 'Aprovar' },
  { key: 'export', label: 'Exportar' },
  { key: 'print', label: 'Imprimir' },
];

const MODULES = [
  { key: 'dashboard', label: 'Dashboard', group: 'Visão geral', icon: 'dashboard', description: 'Indicadores, gráficos e alertas.' },
  { key: 'equipment', label: 'Equipamentos', group: 'Patrimônio', icon: 'package', description: 'Cadastro, ficha, anexos e QR Code dos equipamentos.' },
  { key: 'categories', label: 'Categorias', group: 'Patrimônio', icon: 'tag', description: 'Categorias, subcategorias, fabricantes e campos técnicos.' },
  { key: 'locations', label: 'Localizações', group: 'Localização', icon: 'building', description: 'Unidades e departamentos.' },
  { key: 'rooms', label: 'Salas', group: 'Localização', icon: 'mapPin', description: 'Salas, estoques e transferências entre salas.' },
  { key: 'collaborators', label: 'Colaboradores', group: 'Pessoas', icon: 'users', description: 'Colaboradores e equipamentos vinculados.' },
  { key: 'movements', label: 'Movimentações', group: 'Operações', icon: 'activity', description: 'Entregas, devoluções, empréstimos e transferências.' },
  { key: 'maintenance', label: 'Manutenções', group: 'Operações', icon: 'wrench', description: 'Ordens de serviço e ciclo de manutenção.' },
  { key: 'disposals', label: 'Descartes', group: 'Operações', icon: 'trash', description: 'Solicitações e aprovação de baixa patrimonial.' },
  { key: 'inventory', label: 'Inventário físico', group: 'Operações', icon: 'scan', description: 'Conferência de estoque por leitura de QR Code.' },
  { key: 'labels', label: 'Etiquetas e QR Code', group: 'Relatórios', icon: 'qr', description: 'Geração e impressão de etiquetas patrimoniais.' },
  { key: 'reports', label: 'Relatórios', group: 'Relatórios', icon: 'chart', description: 'Relatórios gerenciais e exportações.' },
  { key: 'history', label: 'Histórico', group: 'Controle', icon: 'history', description: 'Linha do tempo e rastreabilidade dos equipamentos.' },
  { key: 'audit', label: 'Auditoria', group: 'Controle', icon: 'shield', description: 'Log de segurança e operações do sistema.' },
  { key: 'users', label: 'Usuários', group: 'Administração', icon: 'userCheck', description: 'Contas, convites e situação dos usuários.' },
  { key: 'roles', label: 'Perfis e permissões', group: 'Administração', icon: 'shieldCheck', description: 'Perfis de acesso e matriz de permissões.' },
  { key: 'settings', label: 'Configurações', group: 'Administração', icon: 'settings', description: 'Identidade, listas, e-mail e backup.' },
];

const MODULE_KEYS = MODULES.map((m) => m.key);
const ACTION_KEYS = ACTIONS.map((a) => a.key);

function emptyPermissions() {
  const out = {};
  for (const m of MODULE_KEYS) {
    out[m] = {};
    for (const a of ACTION_KEYS) out[m][a] = false;
  }
  return out;
}

function grant(perms, modules, actions) {
  for (const m of modules) {
    if (!perms[m]) perms[m] = {};
    for (const a of actions) perms[m][a] = true;
  }
}

/** Normaliza qualquer estrutura recebida, garantindo todas as chaves. */
function normalizePermissions(raw) {
  const out = emptyPermissions();
  if (!raw || typeof raw !== 'object') return out;
  for (const m of MODULE_KEYS) {
    const src = raw[m];
    if (!src || typeof src !== 'object') continue;
    for (const a of ACTION_KEYS) out[m][a] = src[a] === true || src[a] === 1 || src[a] === '1';
  }
  return out;
}

function can(permissions, moduleKey, action) {
  if (!permissions) return false;
  return permissions[moduleKey]?.[action] === true;
}

function effectivePermissions(role, extra) {
  const permissions = normalizePermissions(role);
  const grants = normalizePermissions(extra);
  for (const moduleKey of MODULE_KEYS) {
    if (['users', 'roles', 'audit', 'settings'].includes(moduleKey)) continue;
    for (const action of ACTION_KEYS) {
      permissions[moduleKey][action] ||= grants[moduleKey][action];
    }
  }
  return permissions;
}

function canAny(permissions, moduleKey, actions = ACTION_KEYS) {
  return actions.some((a) => can(permissions, moduleKey, a));
}

function allPermissions() {
  const out = emptyPermissions();
  grant(out, MODULE_KEYS, ACTION_KEYS);
  return out;
}

function buildDefaultRoles() {
  const roles = [];

  roles.push({
    key: 'admin',
    name: 'Administrador',
    description: 'Acesso completo ao sistema, incluindo usuários, perfis, configurações e aprovação de descartes.',
    is_system: 1,
    permissions: allPermissions(),
  });

  const tecnico = emptyPermissions();
  grant(tecnico, ['dashboard', 'equipment', 'categories', 'locations', 'rooms', 'collaborators', 'movements', 'maintenance', 'disposals', 'inventory', 'labels', 'reports', 'history'], ['view']);
  grant(tecnico, ['equipment'], ['view', 'create', 'edit', 'export', 'print']);
  grant(tecnico, ['collaborators'], ['view', 'create', 'edit']);
  grant(tecnico, ['movements'], ['view', 'create', 'export', 'print']);
  grant(tecnico, ['maintenance'], ['view', 'create', 'edit', 'export', 'print']);
  grant(tecnico, ['disposals'], ['view', 'create', 'export', 'print']);
  grant(tecnico, ['inventory'], ['view', 'create', 'edit', 'export', 'print']);
  grant(tecnico, ['labels'], ['view', 'print']);
  grant(tecnico, ['reports'], ['view', 'export', 'print']);
  grant(tecnico, ['history'], ['view', 'export', 'print']);
  roles.push({
    // Mantém a chave do antigo perfil Técnico e seu ID nas bases existentes.
    key: 'tecnico_ti',
    name: 'Equipe de TI',
    description: 'Operação do dia a dia: equipamentos, colaboradores, movimentações, manutenção e inventário.',
    is_system: 1,
    permissions: tecnico,
  });

  const consulta = emptyPermissions();
  grant(consulta, ['dashboard', 'equipment', 'locations', 'rooms', 'collaborators', 'movements', 'maintenance', 'disposals', 'inventory', 'reports', 'history'], ['view']);
  grant(consulta, ['labels'], ['view', 'print']);
  roles.push({
    key: 'consulta',
    name: 'Consulta',
    description: 'Somente leitura das informações operacionais do inventário.',
    is_system: 1,
    permissions: consulta,
  });

  return roles;
}

const DEFAULT_ROLES = buildDefaultRoles();

/** Mapeia os perfis anteriores que foram agrupados. */
const LEGACY_ROLE_MAP = new Map([
  ['ti', 'tecnico_ti'],
  ['gerente_ti', 'tecnico_ti'],
  ['auxiliar_ti', 'tecnico_ti'],
  ['viewer', 'consulta'],
  ['auditor', 'consulta'],
]);

function legacyRoleKey(roleKey, permissions) {
  if (roleKey === 'admin') return 'admin';
  if (roleKey === 'viewer') return 'viewer';
  if (roleKey === 'ti') return 'ti';
  const perms = permissions || {};
  const writes = MODULE_KEYS.some((m) => ['create', 'edit', 'delete', 'approve'].some((a) => can(perms, m, a)));
  return writes ? 'ti' : 'viewer';
}

module.exports = {
  ACTIONS, MODULES, MODULE_KEYS, ACTION_KEYS, DEFAULT_ROLES, LEGACY_ROLE_MAP,
  emptyPermissions, normalizePermissions, effectivePermissions, can, canAny, allPermissions, legacyRoleKey,
};
