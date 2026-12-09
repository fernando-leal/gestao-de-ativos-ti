'use strict';
const express = require('express');
const { Validator, httpError, nowIso } = require('../lib');
const { db, logAudit } = require('../db');
const { requirePerm } = require('../auth');

const router = express.Router();

const COLLAB_SELECT = `SELECT c.*, u.name AS unit_name, d.name AS department_name, r.name AS room_name,
  (SELECT COUNT(*) FROM equipment e WHERE e.collaborator_id = c.id AND e.deleted_at IS NULL AND e.status IN ('in_use','borrowed')) AS equipment_count,
  (SELECT COALESCE(SUM(e.acquisition_value),0) FROM equipment e WHERE e.collaborator_id = c.id AND e.deleted_at IS NULL AND e.status IN ('in_use','borrowed')) AS equipment_value
  FROM collaborators c LEFT JOIN units u ON u.id = c.unit_id
  LEFT JOIN departments d ON d.id = c.department_id LEFT JOIN rooms r ON r.id = c.room_id`;

function validateCollab(body, existingId = 0) {
  const v = new Validator(body);
  const name = v.str('name', 'Nome completo', { required: true, max: 200 });
  const registration = v.str('registration', 'Matrícula', { max: 60 });
  const email = v.email('email', 'E-mail corporativo');
  const unitId = v.int('unit_id', 'Unidade');
  const departmentId = v.int('department_id', 'Departamento');
  const sector = v.str('sector', 'Setor', { max: 150 });
  const position = v.str('position', 'Cargo', { max: 150 });
  const roomId = v.int('room_id', 'Sala');
  const extension = v.str('extension', 'Ramal', { max: 30 });
  const phone = v.str('phone', 'Telefone', { max: 40 });
  const active = v.bool('active', true);
  const notes = v.str('notes', 'Observações', { max: 2000 });
  v.throwIfErrors();
  if (registration) {
    const dup = db.prepare('SELECT id, name FROM collaborators WHERE registration = ? COLLATE NOCASE AND id <> ?').get(registration, existingId);
    if (dup) throw httpError(409, `Matrícula já utilizada por ${dup.name}.`, { registration: 'Matrícula duplicada.' });
  }
  if (email) {
    const dup = db.prepare('SELECT id, name FROM collaborators WHERE email = ? COLLATE NOCASE AND id <> ?').get(email, existingId);
    if (dup) throw httpError(409, `E-mail já utilizado por ${dup.name}.`, { email: 'E-mail duplicado.' });
  }
  if (departmentId && !db.prepare('SELECT 1 FROM departments WHERE id = ?').get(departmentId)) throw httpError(422, 'Departamento inválido.', { department_id: 'Departamento não encontrado.' });
  if (roomId && !db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(roomId)) throw httpError(422, 'Sala inválida.', { room_id: 'Sala não encontrada.' });
  return { name, registration, email, unit_id: unitId, department_id: departmentId, sector, position, room_id: roomId, extension, phone, active: active ? 1 : 0, notes };
}

router.get('/collaborators', requirePerm('collaborators', 'view'), (req, res) => {
  const where = ['c.deleted_at IS NULL'];
  const params = [];
  if (req.query.q) {
    const like = `%${String(req.query.q).trim()}%`;
    where.push('(c.name LIKE ? OR c.registration LIKE ? OR c.email LIKE ? OR c.position LIKE ?)');
    params.push(like, like, like, like);
  }
  if (req.query.department_id) { where.push('c.department_id = ?'); params.push(Number(req.query.department_id)); }
  if (req.query.unit_id) { where.push('c.unit_id = ?'); params.push(Number(req.query.unit_id)); }
  if (req.query.active === '0') where.push('c.active = 0');
  if (req.query.active === '1') where.push('c.active = 1');
  if (req.query.with_equipment === '1') where.push("EXISTS (SELECT 1 FROM equipment e WHERE e.collaborator_id = c.id AND e.deleted_at IS NULL AND e.status IN ('in_use','borrowed'))");
  if (req.query.without_equipment === '1') where.push("NOT EXISTS (SELECT 1 FROM equipment e WHERE e.collaborator_id = c.id AND e.deleted_at IS NULL AND e.status IN ('in_use','borrowed'))");
  const rows = db.prepare(`${COLLAB_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.name COLLATE NOCASE`).all(...params);
  res.json({ items: rows, total: rows.length });
});

router.get('/collaborators/:id', requirePerm('collaborators', 'view'), (req, res) => {
  const id = Number(req.params.id);
  const collaborator = db.prepare(`${COLLAB_SELECT} WHERE c.id = ?`).get(id);
  if (!collaborator) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  const equipment = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition, e.delivery_date, e.serial_number, e.patrimony,
      c.name AS category_name, b.name AS brand_name, e.model, r.name AS room_name
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN brands b ON b.id = e.brand_id
      LEFT JOIN rooms r ON r.id = e.room_id WHERE e.collaborator_id = ? AND e.deleted_at IS NULL ORDER BY e.name`).all(id);
  const history = db.prepare(`SELECT m.*, e.code AS equipment_code, e.name AS equipment_name, u.name AS user_name,
      tr.name AS to_room_name, fr.name AS from_room_name
      FROM movements m JOIN equipment e ON e.id = m.equipment_id LEFT JOIN users u ON u.id = m.user_id
      LEFT JOIN rooms tr ON tr.id = m.to_room_id LEFT JOIN rooms fr ON fr.id = m.from_room_id
      WHERE m.to_collaborator_id = ? OR m.from_collaborator_id = ?
      ORDER BY m.occurred_at DESC LIMIT 100`).all(id, id);
  const returned = db.prepare(`SELECT COUNT(DISTINCT m.equipment_id) AS n FROM movements m
      WHERE m.from_collaborator_id = ? AND m.type IN ('return','loan_return')`).get(id).n;
  res.json({
    collaborator, equipment, history, stats: {
      current: equipment.filter((e) => ['in_use', 'borrowed'].includes(e.status)).length,
      returned,
      total_history: history.length,
    },
  });
});

router.post('/collaborators', requirePerm('collaborators', 'create'), (req, res) => {
  const data = validateCollab(req.body);
  const id = db.prepare(`INSERT INTO collaborators (name, registration, email, unit_id, department_id, sector, position, room_id, extension, phone, active, notes, created_at)
      VALUES (@name, @registration, @email, @unit_id, @department_id, @sector, @position, @room_id, @extension, @phone, @active, @notes, @created_at)`)
    .run({ ...data, created_at: nowIso() }).lastInsertRowid;
  logAudit({ user: req.user, action: 'cadastro', entityType: 'collaborator', entityId: id, details: data.name, ip: req.ip });
  res.status(201).json({ item: db.prepare(`${COLLAB_SELECT} WHERE c.id = ?`).get(id), message: 'Colaborador cadastrado.' });
});

router.put('/collaborators/:id', requirePerm('collaborators', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM collaborators WHERE id = ? AND deleted_at IS NULL').get(id)) throw httpError(404, 'Colaborador não encontrado.');
  const data = validateCollab(req.body, id);
  db.prepare(`UPDATE collaborators SET name=@name, registration=@registration, email=@email, unit_id=@unit_id, department_id=@department_id,
      sector=@sector, position=@position, room_id=@room_id, extension=@extension, phone=@phone, active=@active, notes=@notes WHERE id=@id`)
    .run({ ...data, id });
  logAudit({ user: req.user, action: 'edicao', entityType: 'collaborator', entityId: id, details: data.name, ip: req.ip });
  res.json({ item: db.prepare(`${COLLAB_SELECT} WHERE c.id = ?`).get(id), message: 'Colaborador atualizado.' });
});

router.delete('/collaborators/:id', requirePerm('collaborators', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const collab = db.prepare('SELECT * FROM collaborators WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!collab) throw httpError(404, 'Colaborador não encontrado.');
  const linked = db.prepare(`SELECT COUNT(*) AS n FROM equipment WHERE collaborator_id = ? AND deleted_at IS NULL AND status IN ('in_use','borrowed')`).get(id).n;
  if (linked) throw httpError(409, 'Este colaborador possui equipamentos vinculados. Registre a devolução antes de excluí-lo.');
  db.prepare('UPDATE collaborators SET deleted_at = ?, active = 0 WHERE id = ?').run(nowIso(), id);
  logAudit({ user: req.user, action: 'exclusao_logica', entityType: 'collaborator', entityId: id, details: collab.name, ip: req.ip });
  res.json({ message: 'Colaborador removido (exclusão lógica). O histórico foi preservado.' });
});

module.exports = router;
