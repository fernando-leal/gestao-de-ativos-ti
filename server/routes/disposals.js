'use strict';
const express = require('express');
const { Validator, httpError, nowIso, CONDITION_KEYS } = require('../lib');
const { db, logAudit, logHistory, getSettingJson } = require('../db');
const { requirePerm } = require('../auth');
const { performMovement, getEquipmentRow } = require('../services');

const router = express.Router();

const DISP_SELECT = `SELECT d.*, e.code AS equipment_code, e.name AS equipment_name, e.status AS equipment_status,
  e.condition AS equipment_condition, e.serial_number, e.patrimony, e.acquisition_value, e.room_id,
  r.name AS room_name, c.name AS category_name, b.name AS brand_name,
  u.name AS created_by_name, col.name AS collaborator_name
  FROM disposals d JOIN equipment e ON e.id = d.equipment_id
  LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN categories c ON c.id = e.category_id
  LEFT JOIN brands b ON b.id = e.brand_id LEFT JOIN users u ON u.id = d.created_by
  LEFT JOIN collaborators col ON col.id = e.collaborator_id`;

router.get('/disposals', requirePerm('disposals', 'view'), (req, res) => {
  const where = [];
  const params = [];
  if (req.query.q) {
    const like = `%${String(req.query.q).trim()}%`;
    where.push('(e.name LIKE ? OR e.code LIKE ? OR d.reason LIKE ? OR d.evaluator LIKE ?)');
    params.push(like, like, like, like);
  }
  if (req.query.status) { where.push('d.status = ?'); params.push(req.query.status); }
  if (req.query.reason) { where.push('d.reason = ?'); params.push(req.query.reason); }
  if (req.query.from) { where.push('date(d.requested_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(d.requested_at) <= date(?)'); params.push(req.query.to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`${DISP_SELECT} ${whereSql} ORDER BY (d.status = 'pending') DESC, d.requested_at DESC`).all(...params);
  const stats = {
    pending: db.prepare("SELECT COUNT(*) AS n FROM disposals WHERE status = 'pending'").get().n,
    approved: db.prepare("SELECT COUNT(*) AS n FROM disposals WHERE status = 'approved'").get().n,
    rejected: db.prepare("SELECT COUNT(*) AS n FROM disposals WHERE status = 'rejected'").get().n,
    total: db.prepare('SELECT COUNT(*) AS n FROM disposals').get().n,
  };
  res.json({ items: rows, total: rows.length, stats, reasons: getSettingJson('disposal_reasons', []) });
});

router.get('/disposals/:id', requirePerm('disposals', 'view'), (req, res) => {
  const row = db.prepare(`${DISP_SELECT} WHERE d.id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Processo de descarte não encontrado.' });
  const history = db.prepare(`SELECT h.*, u.name AS user_name FROM equipment_history h LEFT JOIN users u ON u.id = h.user_id
      WHERE h.equipment_id = ? ORDER BY h.created_at DESC LIMIT 50`).all(row.equipment_id);
  res.json({ item: row, history });
});

router.post('/disposals', requirePerm('disposals', 'create'), (req, res) => {
  const equipmentId = Number(req.body.equipment_id);
  if (!equipmentId) throw httpError(422, 'Selecione o equipamento.', { equipment_id: 'Equipamento obrigatório.' });
  const eq = getEquipmentRow(db, equipmentId);
  if (!eq) throw httpError(404, 'Equipamento não encontrado.');
  if (eq.status === 'discarded') throw httpError(409, 'Equipamento já foi descartado.');
  if (['in_use', 'borrowed'].includes(eq.status)) throw httpError(409, 'Registre a devolução do equipamento antes de solicitar o descarte.');
  const openMaint = db.prepare(`SELECT id FROM maintenance WHERE equipment_id = ? AND status NOT IN ('completed','unrepairable')`).get(equipmentId);
  if (openMaint) throw httpError(409, `Existe uma manutenção em andamento (#${openMaint.id}). Conclua-a antes de solicitar o descarte.`);
  const pending = db.prepare(`SELECT id FROM disposals WHERE equipment_id = ? AND status = 'pending'`).get(equipmentId);
  if (pending) throw httpError(409, `Já existe uma solicitação de descarte pendente (#${pending.id}).`);

  const v = new Validator(req.body);
  const reason = v.str('reason', 'Motivo do descarte', { required: true, max: 150 });
  const condition = v.enum('condition', 'Condição física', CONDITION_KEYS, { def: eq.condition });
  const technicalReport = v.str('technical_report', 'Laudo técnico', { max: 5000 });
  const evaluator = v.str('evaluator', 'Responsável pela avaliação', { max: 150 });
  const requestedAt = v.date('requested_at', 'Data da solicitação') || new Date().toISOString().slice(0, 10);
  const destination = v.str('destination', 'Destino do equipamento', { max: 200 });
  const notes = v.str('notes', 'Observações', { max: 3000 });
  v.throwIfErrors();

  const now = nowIso();
  const id = db.prepare(`INSERT INTO disposals (equipment_id, reason, condition, technical_report, evaluator, requested_at,
      destination, notes, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`)
    .run(equipmentId, reason, condition, technicalReport, evaluator, requestedAt, destination, notes, req.user.id, now, now).lastInsertRowid;

  if (eq.status !== 'awaiting_disposal') {
    performMovement(db, {
      equipmentId, type: 'disposal_send',
      body: { to_room_id: eq.room_id, notes: `Solicitação de descarte #${id}: ${reason}` },
      user: req.user, ip: req.ip,
    });
  }
  logHistory(equipmentId, 'disposal_request', 'Solicitação de descarte registrada', `#${id} — ${reason}. Aguardando aprovação.`, { disposal_id: id, reason }, req.user);
  logAudit({ user: req.user, action: 'descarte_solicitado', entityType: 'disposal', entityId: id, details: `${eq.code} — ${reason}`, ip: req.ip });
  res.status(201).json({ item: db.prepare(`${DISP_SELECT} WHERE d.id = ?`).get(id), message: 'Solicitação de descarte registrada. Aguardando aprovação do administrador.' });
});

router.put('/disposals/:id', requirePerm('disposals', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const record = db.prepare('SELECT * FROM disposals WHERE id = ?').get(id);
  if (!record) throw httpError(404, 'Processo de descarte não encontrado.');
  if (record.status !== 'pending') throw httpError(409, 'Somente solicitações pendentes podem ser editadas.');
  const v = new Validator(req.body);
  const reason = v.str('reason', 'Motivo do descarte', { required: true, max: 150 });
  const condition = v.enum('condition', 'Condição física', CONDITION_KEYS, { def: record.condition });
  const technicalReport = v.str('technical_report', 'Laudo técnico', { max: 5000 });
  const evaluator = v.str('evaluator', 'Responsável pela avaliação', { max: 150 });
  const requestedAt = v.date('requested_at', 'Data da solicitação') || record.requested_at;
  const destination = v.str('destination', 'Destino do equipamento', { max: 200 });
  const notes = v.str('notes', 'Observações', { max: 3000 });
  v.throwIfErrors();
  db.prepare(`UPDATE disposals SET reason=?, condition=?, technical_report=?, evaluator=?, requested_at=?, destination=?, notes=?, updated_at=? WHERE id=?`)
    .run(reason, condition, technicalReport, evaluator, requestedAt, destination, notes, nowIso(), id);
  logAudit({ user: req.user, action: 'descarte_edicao', entityType: 'disposal', entityId: id, details: reason, ip: req.ip });
  res.json({ item: db.prepare(`${DISP_SELECT} WHERE d.id = ?`).get(id), message: 'Solicitação atualizada.' });
});

router.put('/disposals/:id/approve', requirePerm('disposals', 'approve'), (req, res) => {
  const id = Number(req.params.id);
  const record = db.prepare('SELECT * FROM disposals WHERE id = ?').get(id);
  if (!record) throw httpError(404, 'Processo de descarte não encontrado.');
  if (record.status !== 'pending') throw httpError(409, 'Somente solicitações pendentes podem ser aprovadas.');
  const destination = req.body.destination ? String(req.body.destination).trim().slice(0, 200) : record.destination;
  if (!destination) throw httpError(422, 'Informe o destino do equipamento para aprovar o descarte.', { destination: 'Destino obrigatório.' });
  const eq = getEquipmentRow(db, record.equipment_id);
  if (!eq) throw httpError(409, 'Restaure o equipamento antes de aprovar o descarte.');
  const now = nowIso();
  const approvedBy = req.user.name;
  db.prepare(`UPDATE disposals SET status = 'approved', approved_at = ?, approved_by = ?, destination = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?`)
    .run(now.slice(0, 10), approvedBy, destination, req.body.notes || null, now, id);
  db.prepare(`UPDATE equipment SET status = 'discarded', disposed_at = ?, collaborator_id = NULL, delivery_date = NULL, updated_at = ? WHERE id = ?`)
    .run(now, now, eq.id);
  logHistory(eq.id, 'disposal_approved', 'Descarte aprovado — equipamento baixado', `Aprovado por ${approvedBy}. Destino: ${destination}.`, { disposal_id: id, approved_by: approvedBy, destination }, req.user);
  logAudit({ user: req.user, action: 'descarte_aprovado', entityType: 'disposal', entityId: id, details: `${eq.code} — destino ${destination}`, ip: req.ip });
  res.json({ item: db.prepare(`${DISP_SELECT} WHERE d.id = ?`).get(id), message: 'Descarte aprovado. Equipamento baixado do patrimônio sem exclusão do registro.' });
});

router.put('/disposals/:id/reject', requirePerm('disposals', 'approve'), (req, res) => {
  const id = Number(req.params.id);
  const record = db.prepare('SELECT * FROM disposals WHERE id = ?').get(id);
  if (!record) throw httpError(404, 'Processo de descarte não encontrado.');
  if (record.status !== 'pending') throw httpError(409, 'Somente solicitações pendentes podem ser rejeitadas.');
  const eq = getEquipmentRow(db, record.equipment_id);
  if (!eq) throw httpError(409, 'Restaure o equipamento antes de rejeitar o descarte.');
  const now = nowIso();
  const justification = req.body.notes ? String(req.body.notes).trim().slice(0, 3000) : null;
  db.prepare(`UPDATE disposals SET status='rejected', approved_at=?, approved_by=?, notes = COALESCE(?, notes), updated_at=? WHERE id=?`)
    .run(now.slice(0, 10), req.user.name, justification, now, id);
  if (eq.status === 'awaiting_disposal') {
    db.prepare(`UPDATE equipment SET status = 'available', updated_at = ? WHERE id = ?`).run(now, eq.id);
  }
  logHistory(eq.id, 'disposal_rejected', 'Solicitação de descarte rejeitada', justification || 'Equipamento devolvido ao estoque.', { disposal_id: id }, req.user);
  logAudit({ user: req.user, action: 'descarte_rejeitado', entityType: 'disposal', entityId: id, details: eq.code, ip: req.ip });
  res.json({ item: db.prepare(`${DISP_SELECT} WHERE d.id = ?`).get(id), message: 'Descarte rejeitado. O equipamento retornou para disponível.' });
});

module.exports = router;
