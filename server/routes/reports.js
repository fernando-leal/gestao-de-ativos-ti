'use strict';
const express = require('express');
const XLSX = require('xlsx');
const { db, getMeta } = require('../db');
const { requirePerm } = require('../auth');
const { nowIso, safeJson } = require('../lib');

const router = express.Router();

const conditionLabels = {
  new: 'Novo', excellent: 'Excelente', good: 'Bom', regular: 'Regular', bad: 'Ruim', damaged: 'Danificado',
};
const statusLabels = {
  available: 'Disponível', in_use: 'Em uso', borrowed: 'Emprestado', maintenance: 'Em manutenção',
  awaiting_technical: 'Aguardando avaliação', awaiting_disposal: 'Aguardando descarte', discarded: 'Descartado',
};
const movementLabels = {
  entry: 'Entrada de equipamento', delivery: 'Entrega para colaborador', return: 'Devolução de colaborador',
  transfer: 'Transferência entre salas', transfer_department: 'Transferência entre departamentos',
  maintenance_send: 'Envio para manutenção', maintenance_return: 'Retorno da manutenção',
  loan: 'Empréstimo temporário', loan_return: 'Devolução de empréstimo', disposal_send: 'Encaminhamento para descarte',
};

const EQUIPMENT_COLUMNS = [
  { key: 'code', label: 'Código' },
  { key: 'name', label: 'Equipamento' },
  { key: 'category', label: 'Categoria' },
  { key: 'brand', label: 'Fabricante' },
  { key: 'model', label: 'Modelo' },
  { key: 'serial_number', label: 'Nº de série' },
  { key: 'patrimony', label: 'Patrimônio' },
  { key: 'condition_label', label: 'Condição' },
  { key: 'status_label', label: 'Situação' },
  { key: 'room', label: 'Sala' },
  { key: 'department', label: 'Departamento' },
  { key: 'unit', label: 'Unidade' },
  { key: 'collaborator', label: 'Responsável' },
  { key: 'acquisition_date', label: 'Aquisição' },
  { key: 'acquisition_value', label: 'Valor (R$)' },
  { key: 'created_at', label: 'Cadastro' },
];

const DEFS = {
  inventory: { title: 'Inventário completo de equipamentos', description: 'Todos os equipamentos ativos com identificação, condição, situação e localização.' },
  available: { title: 'Equipamentos disponíveis', description: 'Equipamentos prontos para entrega ou reaproveitamento.' },
  in_use: { title: 'Equipamentos em utilização', description: 'Equipamentos vinculados a colaboradores.' },
  stored_by_room: { title: 'Equipamentos armazenados por sala', description: 'Equipamentos disponíveis em salas de estoque e almoxarifado.' },
  by_collaborator: { title: 'Equipamentos por colaborador', description: 'Relação de equipamentos sob responsabilidade de cada colaborador.' },
  by_category: { title: 'Equipamentos por categoria', description: 'Quantitativos, valores e disponibilidade por categoria.' },
  maintenance: { title: 'Equipamentos em manutenção', description: 'Ordens de manutenção abertas e em andamento.' },
  awaiting_disposal: { title: 'Equipamentos aguardando descarte', description: 'Processos de descarte pendentes de aprovação.' },
  bad_condition: { title: 'Equipamentos em condições ruins', description: 'Equipamentos com condição "Ruim" ou "Danificado".' },
  no_location: { title: 'Equipamentos sem localização', description: 'Equipamentos ativos sem sala definida.' },
  movements: { title: 'Histórico de movimentações', description: 'Todas as movimentações registradas no período.' },
  maintenance_history: { title: 'Histórico de manutenção', description: 'Todas as ordens de manutenção, concluídas ou não.' },
  created_period: { title: 'Equipamentos cadastrados no período', description: 'Equipamentos cadastrados dentro do período informado.' },
  disposal_history: { title: 'Histórico de descartes', description: 'Processos de descarte solicitados, aprovados e rejeitados.' },
  by_room: { title: 'Equipamentos por sala', description: 'Distribuição completa de equipamentos por localização.' },
};

function equipmentWhere(query, { forceStatus = null, forceCondition = null } = {}) {
  const where = ['e.deleted_at IS NULL'];
  const params = [];
  if (query.q) {
    const like = `%${query.q.trim()}%`;
    where.push('(e.name LIKE ? OR e.code LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.model LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (query.category_id) { where.push('e.category_id = ?'); params.push(Number(query.category_id)); }
  if (query.brand_id) { where.push('e.brand_id = ?'); params.push(Number(query.brand_id)); }
  if (query.room_id) { where.push('e.room_id = ?'); params.push(Number(query.room_id)); }
  if (query.department_id) { where.push('e.department_id = ?'); params.push(Number(query.department_id)); }
  if (query.unit_id) { where.push('e.unit_id = ?'); params.push(Number(query.unit_id)); }
  if (query.collaborator_id) { where.push('e.collaborator_id = ?'); params.push(Number(query.collaborator_id)); }
  if (forceStatus) { where.push('e.status = ?'); params.push(forceStatus); }
  else if (query.status) { where.push('e.status = ?'); params.push(query.status); }
  if (forceCondition) { where.push(`e.condition IN (${forceCondition.map(() => '?').join(',')})`); params.push(...forceCondition); }
  else if (query.condition) { where.push('e.condition = ?'); params.push(query.condition); }
  if (query.from) { where.push('date(e.created_at) >= date(?)'); params.push(query.from); }
  if (query.to) { where.push('date(e.created_at) <= date(?)'); params.push(query.to); }
  return { whereSql: `WHERE ${where.join(' AND ')}`, params };
}

function equipmentReport(query, opts = {}) {
  let extra = '';
  if (opts.storage) extra = 'AND r.is_storage = 1';
  if (opts.noLocation) extra = 'AND e.room_id IS NULL';
  if (opts.withCollaborator) extra = "AND e.collaborator_id IS NOT NULL";
  if (opts.groupRoom) { /* ordenação aplicada abaixo */ }
  const { whereSql, params } = equipmentWhere(query, opts);
  const sql = `SELECT e.*, c.name AS category, b.name AS brand, r.name AS room, d.name AS department,
      u.name AS unit, col.name AS collaborator, col.registration AS collaborator_registration
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN brands b ON b.id = e.brand_id
      LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN units u ON u.id = e.unit_id LEFT JOIN collaborators col ON col.id = e.collaborator_id
      ${whereSql} ${extra}
      ORDER BY ${opts.groupRoom ? 'r.name COLLATE NOCASE, e.name COLLATE NOCASE' : 'e.name COLLATE NOCASE'}`;
  const rows = db.prepare(sql).all(...params);
  const columns = [...EQUIPMENT_COLUMNS];
  if (opts.groupRoom) columns.splice(4, 0, { key: 'cabinet', label: 'Armário / posição' });
  return {
    columns,
    rows: rows.map((r) => ({
      id: r.id, code: r.code, name: r.name, category: r.category || '', brand: r.brand || '', model: r.model || '',
      serial_number: r.serial_number || '', patrimony: r.patrimony || '', condition_label: conditionLabels[r.condition] || r.condition,
      status_label: statusLabels[r.status] || r.status, room: r.room || 'Sem localização', department: r.department || '',
      unit: r.unit || '', collaborator: r.collaborator || 'Sem responsável', acquisition_date: r.acquisition_date || '',
      acquisition_value: r.acquisition_value ?? '', created_at: (r.created_at || '').slice(0, 10), cabinet: r.cabinet || '',
    })),
    summary: {
      total: rows.length,
      total_value: rows.reduce((sum, r) => sum + (Number(r.acquisition_value) || 0), 0),
      available: rows.filter((r) => r.status === 'available').length,
      in_use: rows.filter((r) => r.status === 'in_use').length,
    },
  };
}

function getReport(key, query) {
  const def = DEFS[key];
  if (!def) return null;
  let data;

  if (key === 'inventory') data = equipmentReport(query);
  else if (key === 'available') data = equipmentReport(query, { forceStatus: 'available' });
  else if (key === 'in_use') data = equipmentReport(query, { forceStatus: 'in_use' });
  else if (key === 'stored_by_room') data = equipmentReport(query, { forceStatus: 'available', storage: true, groupRoom: true });
  else if (key === 'by_collaborator') data = equipmentReport(query, { withCollaborator: true, groupRoom: true });
  else if (key === 'by_room') data = equipmentReport(query, { groupRoom: true });
  else if (key === 'bad_condition') data = equipmentReport(query, { forceCondition: ['bad', 'damaged'], groupRoom: true });
  else if (key === 'no_location') data = equipmentReport(query, { noLocation: true });
  else if (key === 'awaiting_disposal') data = equipmentReport(query, { forceStatus: 'awaiting_disposal' });
  else if (key === 'created_period') data = equipmentReport(query);
  else if (key === 'by_category') {
    const { whereSql, params } = equipmentWhere(query);
    const rows = db.prepare(`SELECT COALESCE(c.name, 'Sem categoria') AS category,
        COUNT(*) AS total,
        SUM(CASE WHEN e.status = 'available' THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN e.status = 'in_use' THEN 1 ELSE 0 END) AS in_use,
        SUM(CASE WHEN e.status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance,
        SUM(CASE WHEN e.status = 'awaiting_disposal' THEN 1 ELSE 0 END) AS awaiting_disposal,
        SUM(CASE WHEN e.status = 'discarded' THEN 1 ELSE 0 END) AS discarded,
        COALESCE(SUM(e.acquisition_value),0) AS total_value
        FROM equipment e LEFT JOIN categories c ON c.id = e.category_id ${whereSql}
        GROUP BY e.category_id ORDER BY total DESC`).all(...params);
    data = {
      columns: [
        { key: 'category', label: 'Categoria' }, { key: 'total', label: 'Total' },
        { key: 'available', label: 'Disponíveis' }, { key: 'in_use', label: 'Em uso' },
        { key: 'maintenance', label: 'Em manutenção' }, { key: 'awaiting_disposal', label: 'Aguardando descarte' },
        { key: 'discarded', label: 'Descartados' }, { key: 'total_value', label: 'Valor total (R$)' },
      ],
      rows,
      summary: { total: rows.reduce((s, r) => s + r.total, 0), total_value: rows.reduce((s, r) => s + r.total_value, 0), categories: rows.length },
    };
  } else if (key === 'maintenance' || key === 'maintenance_history') {
    const where = [];
    const params = [];
    if (key === 'maintenance') where.push("m.status NOT IN ('completed','unrepairable')");
    if (query.q) { const like = `%${query.q.trim()}%`; where.push('(e.name LIKE ? OR e.code LIKE ? OR m.defect LIKE ?)'); params.push(like, like, like); }
    if (query.status) { where.push('m.status = ?'); params.push(query.status); }
    if (query.from) { where.push('date(m.opened_at) >= date(?)'); params.push(query.from); }
    if (query.to) { where.push('date(m.opened_at) <= date(?)'); params.push(query.to); }
    if (query.room_id) { where.push('e.room_id = ?'); params.push(Number(query.room_id)); }
    if (query.category_id) { where.push('e.category_id = ?'); params.push(Number(query.category_id)); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db.prepare(`SELECT m.*, e.code, e.name AS equipment, c.name AS category, r.name AS room,
        e.condition AS equipment_condition FROM maintenance m JOIN equipment e ON e.id = m.equipment_id
        LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN rooms r ON r.id = e.room_id
        ${whereSql} ORDER BY m.opened_at DESC`).all(...params);
    const labelMeta = safeJson(db.prepare("SELECT value FROM settings WHERE key='maintenance_meta'").get()?.value, {});
    data = {
      columns: [
        { key: 'id', label: 'Nº' }, { key: 'code', label: 'Código' }, { key: 'equipment', label: 'Equipamento' },
        { key: 'category', label: 'Categoria' }, { key: 'defect', label: 'Defeito' }, { key: 'opened_at', label: 'Abertura' },
        { key: 'technician', label: 'Técnico' }, { key: 'company', label: 'Fornecedor' },
        { key: 'estimated_cost', label: 'Custo estimado (R$)' }, { key: 'final_cost', label: 'Custo final (R$)' },
        { key: 'status_label', label: 'Situação' }, { key: 'completed_at', label: 'Conclusão' },
        { key: 'room', label: 'Localização' },
      ],
      rows: rows.map((r) => ({ ...r, equipment: r.equipment, status_label: labelMeta[r.status]?.label || r.status, room: r.room || 'Sem localização' })),
      summary: {
        total: rows.length,
        open: rows.filter((r) => !['completed', 'unrepairable'].includes(r.status)).length,
        total_cost: rows.reduce((s, r) => s + (Number(r.final_cost) || Number(r.estimated_cost) || 0), 0),
      },
    };
  } else if (key === 'movements') {
    const where = [];
    const params = [];
    if (query.q) { const like = `%${query.q.trim()}%`; where.push('(e.name LIKE ? OR e.code LIKE ? OR m.notes LIKE ?)'); params.push(like, like, like); }
    if (query.type) { where.push('m.type = ?'); params.push(query.type); }
    if (query.collaborator_id) { where.push('(m.to_collaborator_id = ? OR m.from_collaborator_id = ?)'); params.push(Number(query.collaborator_id), Number(query.collaborator_id)); }
    if (query.room_id) { where.push('(m.to_room_id = ? OR m.from_room_id = ?)'); params.push(Number(query.room_id), Number(query.room_id)); }
    if (query.department_id) { where.push('(tr.department_id = ? OR fr.department_id = ?)'); params.push(Number(query.department_id), Number(query.department_id)); }
    if (query.from) { where.push('date(m.occurred_at) >= date(?)'); params.push(query.from); }
    if (query.to) { where.push('date(m.occurred_at) <= date(?)'); params.push(query.to); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db.prepare(`SELECT m.id, m.type, m.occurred_at, m.notes, m.from_status, m.to_status,
        e.code, e.name AS equipment, u.name AS user_name,
        fr.name AS from_room, tr.name AS to_room,
        fc.name AS from_collaborator, tc.name AS to_collaborator
        FROM movements m JOIN equipment e ON e.id = m.equipment_id LEFT JOIN users u ON u.id = m.user_id
        LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id
        LEFT JOIN collaborators fc ON fc.id = m.from_collaborator_id LEFT JOIN collaborators tc ON tc.id = m.to_collaborator_id
        ${whereSql} ORDER BY m.occurred_at DESC`).all(...params);
    data = {
      columns: [
        { key: 'id', label: 'Nº' }, { key: 'occurred_at', label: 'Data/hora' }, { key: 'code', label: 'Código' },
        { key: 'equipment', label: 'Equipamento' }, { key: 'type_label', label: 'Tipo de movimentação' },
        { key: 'from_room', label: 'Origem' }, { key: 'to_room', label: 'Destino' },
        { key: 'from_collaborator', label: 'Responsável anterior' }, { key: 'to_collaborator', label: 'Novo responsável' },
        { key: 'user_name', label: 'Usuário' }, { key: 'notes', label: 'Observações' },
      ],
      rows: rows.map((r) => ({
        ...r, from_room: r.from_room || '—', to_room: r.to_room || '—',
        from_collaborator: r.from_collaborator || '—', to_collaborator: r.to_collaborator || '—',
        type_label: movementLabels[r.type] || r.type,
        occurred_at: r.occurred_at ? new Date(r.occurred_at).toLocaleString('pt-BR') : '',
      })),
      summary: { total: rows.length, types: new Set(rows.map((r) => r.type)).size },
    };
  } else if (key === 'disposal_history') {
    const where = [];
    const params = [];
    if (query.status) { where.push('d.status = ?'); params.push(query.status); }
    if (query.from) { where.push('date(d.requested_at) >= date(?)'); params.push(query.from); }
    if (query.to) { where.push('date(d.requested_at) <= date(?)'); params.push(query.to); }
    if (query.q) { const like = `%${query.q.trim()}%`; where.push('(e.name LIKE ? OR e.code LIKE ? OR d.reason LIKE ?)'); params.push(like, like, like); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db.prepare(`SELECT d.*, e.code, e.name AS equipment, c.name AS category, e.condition AS equipment_condition
        FROM disposals d JOIN equipment e ON e.id = d.equipment_id LEFT JOIN categories c ON c.id = e.category_id
        ${whereSql} ORDER BY d.requested_at DESC`).all(...params);
    data = {
      columns: [
        { key: 'id', label: 'Nº' }, { key: 'code', label: 'Código' }, { key: 'equipment', label: 'Equipamento' },
        { key: 'category', label: 'Categoria' }, { key: 'reason', label: 'Motivo' }, { key: 'evaluator', label: 'Avaliador' },
        { key: 'requested_at', label: 'Solicitação' }, { key: 'status_label', label: 'Situação' },
        { key: 'approved_at', label: 'Aprovação' }, { key: 'approved_by', label: 'Aprovado por' },
        { key: 'destination', label: 'Destino' },
      ],
      rows: rows.map((r) => ({ ...r, status_label: { pending: 'Pendente', approved: 'Aprovado', rejected: 'Rejeitado' }[r.status] || r.status })),
      summary: { total: rows.length, approved: rows.filter((r) => r.status === 'approved').length, pending: rows.filter((r) => r.status === 'pending').length },
    };
  }

  if (!data) return null;
  return {
    key, title: def.title, description: def.description, columns: data.columns, rows: data.rows,
    summary: data.summary, total: data.rows.length, generated_at: nowIso(),
    filters: query,
  };
}

router.get('/reports', requirePerm('reports', 'view'), (req, res) => {
  res.json({ items: Object.entries(DEFS).map(([key, d]) => ({ key, ...d })) });
});

router.get('/reports/:key', requirePerm('reports', 'view'), (req, res) => {
  const report = getReport(req.params.key, req.query);
  if (!report) return res.status(404).json({ error: 'Relatório não encontrado.' });
  res.json(report);
});

const moduleExports = new Map([
  ['inventory', 'equipment'], ['by_collaborator', 'collaborators'],
  ['movements', 'movements'], ['maintenance_history', 'maintenance'], ['disposal_history', 'disposals'],
]);

router.get('/reports/:key/export', (req, res, next) => {
  const source = moduleExports.get(req.params.key);
  const module = source && req.user.permissions[source]?.export ? source : 'reports';
  return requirePerm(module, 'export')(req, res, next);
}, (req, res) => {
  const report = getReport(req.params.key, req.query);
  if (!report) return res.status(404).json({ error: 'Relatório não encontrado.' });
  const requested = req.query.columns ? String(req.query.columns).split(',').map((s) => s.trim()).filter(Boolean) : null;
  const columns = requested ? report.columns.filter((c) => requested.includes(c.key)) : report.columns;
  const useColumns = columns.length ? columns : report.columns;
  const format = String(req.query.format || 'xlsx').toLowerCase();
  const safeTitle = report.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  const company = db.prepare("SELECT value FROM settings WHERE key='company_name'").get()?.value || 'Empresa';

  if (format === 'csv') {
    const header = useColumns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(';');
    const lines = report.rows.map((r) => useColumns.map((c) => {
      const value = r[c.key] ?? '';
      const text = typeof value === 'string' && /^\s*[=+@-]/.test(value) ? `'${value}` : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    }).join(';'));
    const csv = `\uFEFF${[header, ...lines].join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.csv"`);
    return res.send(csv);
  }

  const sheetRows = report.rows.map((row) => {
    const obj = {};
    for (const col of useColumns) obj[col.label] = row[col.key] ?? '';
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = useColumns.map((c) => ({ wch: Math.min(45, Math.max(12, c.label.length + 4)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Relatório');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  res.setHeader('X-Company', encodeURIComponent(company));
  res.send(buffer);
});

module.exports = { router, getReport, DEFS };
