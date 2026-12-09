'use strict';
const express = require('express');
const { Validator, httpError, nowIso, MAINTENANCE_STATUS_KEYS, DEFAULT_MAINTENANCE_META, pagination } = require('../lib');
const { db, logAudit, logHistory, getSettingJson } = require('../db');
const { requirePerm } = require('../auth');
const { performMovement, getEquipmentRow } = require('../services');

const router = express.Router();

const MAINT_SELECT = `SELECT m.*, e.code AS equipment_code, e.name AS equipment_name, e.status AS equipment_status,
  e.condition AS equipment_condition, e.room_id, e.collaborator_id, r.name AS room_name,
  c.name AS category_name, b.name AS brand_name, u.name AS created_by_name, col.name AS collaborator_name
  FROM maintenance m JOIN equipment e ON e.id = m.equipment_id
  LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN brands b ON b.id = e.brand_id
  LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN users u ON u.id = m.created_by
  LEFT JOIN collaborators col ON col.id = e.collaborator_id`;

function validateMaintenance(body, partial = null) {
  const v = new Validator(body);
  const type = v.str('type', 'Tipo de manutenção', { required: true, max: 80 }) || 'Corretiva';
  const defect = v.str('defect', 'Descrição do defeito', { required: true, max: 3000 });
  const openedAt = v.date('opened_at', 'Data de abertura');
  const technician = v.str('technician', 'Responsável técnico', { max: 150 });
  const company = v.str('company', 'Empresa / fornecedor', { max: 150 });
  const estimatedCost = v.num('estimated_cost', 'Custo estimado', { min: 0 });
  const finalCost = v.num('final_cost', 'Custo final', { min: 0 });
  const completedAt = v.date('completed_at', 'Data de conclusão');
  const diagnosis = v.str('diagnosis', 'Diagnóstico técnico', { max: 3000 });
  const solution = v.str('solution', 'Solução aplicada', { max: 3000 });
  const status = v.enum('status', 'Situação', MAINTENANCE_STATUS_KEYS, { required: false, def: partial ? partial.status : 'open' });
  v.throwIfErrors();
  return { type, defect, opened_at: openedAt, technician, company, estimated_cost: estimatedCost, final_cost: finalCost, completed_at: completedAt, diagnosis, solution, status };
}

router.get('/maintenance', requirePerm('maintenance', 'view'), (req, res) => {
  const where = [];
  const params = [];
  if (req.query.q) {
    const like = `%${String(req.query.q).trim()}%`;
    where.push('(e.name LIKE ? OR e.code LIKE ? OR m.defect LIKE ? OR m.company LIKE ? OR m.technician LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (req.query.status) {
    const list = String(req.query.status).split(',').filter((s) => MAINTENANCE_STATUS_KEYS.includes(s));
    if (list.length) { where.push(`m.status IN (${list.map(() => '?').join(',')})`); params.push(...list); }
  }
  if (req.query.equipment_id) { where.push('m.equipment_id = ?'); params.push(Number(req.query.equipment_id)); }
  if (req.query.open === '1') where.push("m.status NOT IN ('completed','unrepairable')");
  if (req.query.from) { where.push('date(m.opened_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(m.opened_at) <= date(?)'); params.push(req.query.to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { page, pageSize } = pagination(req.query, 25);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM maintenance m JOIN equipment e ON e.id = m.equipment_id ${whereSql}`).get(...params).n;
  const rows = db.prepare(`${MAINT_SELECT} ${whereSql} ORDER BY (m.status IN ('completed','unrepairable')) ASC, m.opened_at DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);
  const statusMeta = getSettingJson('maintenance_meta', DEFAULT_MAINTENANCE_META);
  const summary = db.prepare(`SELECT m.status, COUNT(*) AS n FROM maintenance m JOIN equipment e ON e.id = m.equipment_id ${whereSql} GROUP BY m.status`).all(...params)
    .map((s) => ({ ...s, label: statusMeta[s.status]?.label || s.status, color: statusMeta[s.status]?.color }));
  const stats = {
    open: db.prepare("SELECT COUNT(*) AS n FROM maintenance WHERE status NOT IN ('completed','unrepairable')").get().n,
    total_cost: db.prepare('SELECT COALESCE(SUM(final_cost),0) AS n FROM maintenance').get().n,
    estimated_open: db.prepare("SELECT COALESCE(SUM(estimated_cost),0) AS n FROM maintenance WHERE status NOT IN ('completed','unrepairable')").get().n,
    unrepairable: db.prepare("SELECT COUNT(*) AS n FROM maintenance WHERE status = 'unrepairable'").get().n,
  };
  res.json({
    items: rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)),
    summary, stats, statusMeta, types: getSettingJson('maintenance_types', []),
  });
});

router.get('/maintenance/:id', requirePerm('maintenance', 'view'), (req, res) => {
  const row = db.prepare(`${MAINT_SELECT} WHERE m.id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Manutenção não encontrada.' });
  const history = db.prepare(`SELECT h.*, u.name AS user_name FROM equipment_history h
      LEFT JOIN users u ON u.id = h.user_id WHERE h.equipment_id = ? ORDER BY h.created_at DESC LIMIT 50`).all(row.equipment_id);
  res.json({ item: row, history });
});

const openMaintenance = db.transaction((req) => {
  const equipmentId = Number(req.body.equipment_id);
  if (!equipmentId) throw httpError(422, 'Selecione o equipamento.', { equipment_id: 'Equipamento obrigatório.' });
  const eq = getEquipmentRow(db, equipmentId);
  if (!eq) throw httpError(404, 'Equipamento não encontrado.');
  if (eq.status === 'discarded') throw httpError(409, 'Equipamento descartado não pode entrar em manutenção.');
  if (eq.status === 'awaiting_disposal') throw httpError(409, 'Equipamento aguardando descarte não pode entrar em manutenção.');
  const existing = db.prepare(`SELECT id FROM maintenance WHERE equipment_id = ? AND status NOT IN ('completed','unrepairable')`).get(equipmentId);
  if (existing) throw httpError(409, `Já existe uma manutenção em andamento (#${existing.id}). Conclua-a antes de abrir outra.`);
  const data = validateMaintenance(req.body);
  if (!data.opened_at) data.opened_at = new Date().toISOString().slice(0, 10);
  if (data.status === 'completed' || data.status === 'unrepairable') throw httpError(422, 'Abra a manutenção com situação em andamento e depois registre a conclusão.');
  const now = nowIso();
  const id = db.prepare(`INSERT INTO maintenance (equipment_id, type, defect, opened_at, technician, company, estimated_cost, final_cost,
      completed_at, diagnosis, solution, status, created_by, created_at, updated_at)
      VALUES (@equipment_id, @type, @defect, @opened_at, @technician, @company, @estimated_cost, @final_cost,
      @completed_at, @diagnosis, @solution, @status, @created_by, @created_at, @updated_at)`)
    .run({ ...data, equipment_id: equipmentId, created_by: req.user.id, created_at: now, updated_at: now }).lastInsertRowid;

  if (eq.status !== 'maintenance') {
    performMovement(db, {
      equipmentId, type: 'maintenance_send',
      body: { to_room_id: req.body.room_id || eq.room_id, notes: `Manutenção #${id} aberta: ${data.defect}` },
      user: req.user, ip: req.ip,
    });
  }
  logHistory(equipmentId, 'maintenance_open', 'Manutenção aberta', `#${id} — ${data.defect}`, { maintenance_id: id, status: data.status }, req.user);
  logAudit({ user: req.user, action: 'manutencao_aberta', entityType: 'maintenance', entityId: id, details: `${eq.code} — ${data.defect.slice(0, 120)}`, ip: req.ip });
  return { item: db.prepare(`${MAINT_SELECT} WHERE m.id = ?`).get(id), message: 'Manutenção registrada e equipamento marcado como "Em manutenção".' };
});

router.post('/maintenance', requirePerm('maintenance', 'create'), (req, res) => {
  res.status(201).json(openMaintenance.immediate(req));
});

const updateMaintenance = db.transaction((req) => {
  const id = Number(req.params.id);
  const record = db.prepare('SELECT * FROM maintenance WHERE id = ?').get(id);
  if (!record) throw httpError(404, 'Manutenção não encontrada.');
  const eq = getEquipmentRow(db, record.equipment_id);
  if (!eq) throw httpError(409, 'Restaure o equipamento antes de alterar a manutenção.');
  const wasClosed = ['completed', 'unrepairable'].includes(record.status);
  const data = validateMaintenance(req.body, record);
  if (!data.opened_at) data.opened_at = record.opened_at;
  if (wasClosed && data.status !== record.status) throw httpError(409, 'Manutenção concluída não pode ser reaberta.');
  const now = nowIso();
  const isClosing = !wasClosed && ['completed', 'unrepairable'].includes(data.status);
  if (isClosing && !data.completed_at) data.completed_at = now.slice(0, 10);

  db.prepare(`UPDATE maintenance SET type=@type, defect=@defect, opened_at=@opened_at, technician=@technician, company=@company,
      estimated_cost=@estimated_cost, final_cost=@final_cost, completed_at=@completed_at, diagnosis=@diagnosis, solution=@solution,
      status=@status, updated_at=@updated_at WHERE id=@id`)
    .run({ ...data, updated_at: now, id });

  if (record.status !== data.status && !isClosing) {
    logHistory(record.equipment_id, 'maintenance_status', 'Situação da manutenção atualizada', `#${id}: ${record.status} → ${data.status}.`, { maintenance_id: id, status: data.status }, req.user);
  }

  if (isClosing) {
    const condition = req.body.condition && ['new', 'excellent', 'good', 'regular', 'bad', 'damaged'].includes(req.body.condition) ? req.body.condition : null;
    let newStatus = 'available';
    let message = '';

    if (data.status === 'completed') {
      const requestedStatus = req.body.equipment_status === 'in_use' ? 'in_use' : 'available';
      const hasCollab = !!eq.collaborator_id;
      newStatus = requestedStatus === 'in_use' && hasCollab ? 'in_use' : 'available';
      const targetRoom = req.body.room_id || eq.room_id;
      if (eq.status === 'maintenance' && targetRoom) {
        performMovement(db, {
          equipmentId: eq.id, type: 'maintenance_return',
          body: { to_room_id: targetRoom, notes: `Manutenção #${id} concluída. ${data.solution || ''}`.trim(), condition },
          user: req.user, ip: req.ip,
        });
      }
      db.prepare(`UPDATE equipment SET status = ?, condition = ?, room_id = ?, collaborator_id = ?, delivery_date = ?, updated_at = ? WHERE id = ?`)
        .run(newStatus, condition || eq.condition, targetRoom || eq.room_id, newStatus === 'in_use' ? eq.collaborator_id : null,
          newStatus === 'in_use' ? (eq.delivery_date || now.slice(0, 10)) : null, now, eq.id);
      message = newStatus === 'in_use'
        ? 'Manutenção concluída. Equipamento devolvido ao colaborador responsável.'
        : 'Manutenção concluída. Equipamento disponível novamente.';
    } else {
      db.prepare(`UPDATE equipment SET status = 'awaiting_disposal', condition = ?, updated_at = ? WHERE id = ?`)
        .run(condition || eq.condition, now, eq.id);
      logHistory(eq.id, 'maintenance_unrepairable', 'Manutenção sem possibilidade de reparo', `#${id} — ${data.diagnosis || data.defect}. Encaminhe o equipamento para descarte.`, { maintenance_id: id }, req.user);
      message = 'Manutenção encerrada sem reparo. Equipamento marcado como "Aguardando descarte".';
    }
    logHistory(eq.id, 'maintenance_close', `Manutenção #${id} ${data.status === 'completed' ? 'concluída' : 'sem reparo'}`, data.solution || data.diagnosis || null, { maintenance_id: id, status: data.status, final_cost: data.final_cost }, req.user);
    if (condition) logHistory(eq.id, 'condition', 'Condição física reavaliada', `Nova condição: ${condition}.`, null, req.user);
    logAudit({ user: req.user, action: 'manutencao_concluida', entityType: 'maintenance', entityId: id, details: `${eq.code} — ${data.status}`, ip: req.ip });
    return { item: db.prepare(`${MAINT_SELECT} WHERE m.id = ?`).get(id), message };
  }

  logAudit({ user: req.user, action: 'manutencao_edicao', entityType: 'maintenance', entityId: id, details: `${eq.code} — status ${data.status}`, ip: req.ip });
  return { item: db.prepare(`${MAINT_SELECT} WHERE m.id = ?`).get(id), message: 'Manutenção atualizada.' };
});

router.put('/maintenance/:id', requirePerm('maintenance', 'edit'), (req, res) => {
  res.json(updateMaintenance.immediate(req));
});

module.exports = router;
