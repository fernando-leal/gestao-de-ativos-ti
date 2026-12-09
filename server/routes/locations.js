'use strict';
const express = require('express');
const { Validator, httpError, nowIso } = require('../lib');
const { db, logAudit, getMeta } = require('../db');
const { requirePerm } = require('../auth');
const { performMovement } = require('../services');

const router = express.Router();

function nameIsDuplicated(table, name, id = 0, extraWhere = '', extraParams = []) {
  return !!db.prepare(`SELECT 1 FROM ${table} WHERE name = ? COLLATE NOCASE AND id <> ? ${extraWhere}`).get(name, id, ...extraParams);
}

// ---------------- Unidades ----------------
router.get('/units', requirePerm('locations', 'view'), (req, res) => {
  const rows = db.prepare(`SELECT u.*,
      (SELECT COUNT(*) FROM rooms r WHERE r.unit_id = u.id AND r.active = 1) AS room_count,
      (SELECT COUNT(*) FROM equipment e WHERE e.unit_id = u.id AND e.deleted_at IS NULL) AS equipment_count
      FROM units u ORDER BY u.name COLLATE NOCASE`).all();
  res.json({ items: rows });
});

router.post('/units', requirePerm('locations', 'create'), (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da unidade', { required: true, max: 150 });
  const description = v.str('description', 'Descrição', { max: 1000 });
  const active = v.bool('active', true);
  v.throwIfErrors();
  if (nameIsDuplicated('units', name)) throw httpError(409, 'Já existe uma unidade com este nome.', { name: 'Nome duplicado.' });
  const id = db.prepare('INSERT INTO units (name, description, active, created_at) VALUES (?, ?, ?, ?)').run(name, description, active ? 1 : 0, nowIso()).lastInsertRowid;
  logAudit({ user: req.user, action: 'cadastro', entityType: 'unit', entityId: id, details: name, ip: req.ip });
  res.status(201).json({ item: db.prepare('SELECT * FROM units WHERE id = ?').get(id), message: 'Unidade cadastrada.' });
});

router.put('/units/:id', requirePerm('locations', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM units WHERE id = ?').get(id)) throw httpError(404, 'Unidade não encontrada.');
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da unidade', { required: true, max: 150 });
  const description = v.str('description', 'Descrição', { max: 1000 });
  const active = v.bool('active', true);
  v.throwIfErrors();
  if (nameIsDuplicated('units', name, id)) throw httpError(409, 'Já existe uma unidade com este nome.', { name: 'Nome duplicado.' });
  db.prepare('UPDATE units SET name = ?, description = ?, active = ? WHERE id = ?').run(name, description, active ? 1 : 0, id);
  logAudit({ user: req.user, action: 'edicao', entityType: 'unit', entityId: id, details: name, ip: req.ip });
  res.json({ item: db.prepare('SELECT * FROM units WHERE id = ?').get(id), message: 'Unidade atualizada.' });
});

router.delete('/units/:id', requirePerm('locations', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const unit = db.prepare('SELECT * FROM units WHERE id = ?').get(id);
  if (!unit) throw httpError(404, 'Unidade não encontrada.');
  const refs = db.prepare('SELECT COUNT(*) AS n FROM rooms WHERE unit_id = ?').get(id).n;
  if (refs) {
    db.prepare('UPDATE units SET active = 0 WHERE id = ?').run(id);
    return res.json({ message: 'Unidade possui salas vinculadas e foi desativada (exclusão lógica).' });
  }
  db.prepare('DELETE FROM units WHERE id = ?').run(id);
  logAudit({ user: req.user, action: 'exclusao', entityType: 'unit', entityId: id, details: unit.name, ip: req.ip });
  res.json({ message: 'Unidade removida.' });
});

// ---------------- Departamentos ----------------
router.get('/departments', requirePerm('locations', 'view'), (req, res) => {
  const rows = db.prepare(`SELECT d.*, u.name AS unit_name,
      (SELECT COUNT(*) FROM rooms r WHERE r.department_id = d.id AND r.active = 1) AS room_count,
      (SELECT COUNT(*) FROM equipment e WHERE e.department_id = d.id AND e.deleted_at IS NULL) AS equipment_count
      FROM departments d LEFT JOIN units u ON u.id = d.unit_id ORDER BY d.name COLLATE NOCASE`).all();
  res.json({ items: rows });
});

router.post('/departments', requirePerm('locations', 'create'), (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome do departamento', { required: true, max: 150 });
  const unitId = v.int('unit_id', 'Unidade', { required: true });
  v.throwIfErrors();
  if (!db.prepare('SELECT 1 FROM units WHERE id = ?').get(unitId)) throw httpError(422, 'Unidade inválida.', { unit_id: 'Unidade não encontrada.' });
  if (nameIsDuplicated('departments', name, 0, 'AND unit_id = ?', [unitId])) throw httpError(409, 'Já existe este departamento na unidade.', { name: 'Nome duplicado.' });
  const id = db.prepare('INSERT INTO departments (name, unit_id, active, created_at) VALUES (?, ?, 1, ?)').run(name, unitId, nowIso()).lastInsertRowid;
  logAudit({ user: req.user, action: 'cadastro', entityType: 'department', entityId: id, details: name, ip: req.ip });
  res.status(201).json({ item: db.prepare('SELECT * FROM departments WHERE id = ?').get(id), message: 'Departamento cadastrado.' });
});

router.put('/departments/:id', requirePerm('locations', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const dep = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
  if (!dep) throw httpError(404, 'Departamento não encontrado.');
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome do departamento', { required: true, max: 150 });
  const unitId = v.int('unit_id', 'Unidade', { required: true });
  const active = v.bool('active', true);
  v.throwIfErrors();
  if (nameIsDuplicated('departments', name, id, 'AND unit_id = ?', [unitId])) throw httpError(409, 'Já existe este departamento na unidade.', { name: 'Nome duplicado.' });
  db.prepare('UPDATE departments SET name = ?, unit_id = ?, active = ? WHERE id = ?').run(name, unitId, active ? 1 : 0, id);
  logAudit({ user: req.user, action: 'edicao', entityType: 'department', entityId: id, details: name, ip: req.ip });
  res.json({ item: db.prepare('SELECT * FROM departments WHERE id = ?').get(id), message: 'Departamento atualizado.' });
});

router.delete('/departments/:id', requirePerm('locations', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const dep = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
  if (!dep) throw httpError(404, 'Departamento não encontrado.');
  const refs = db.prepare('SELECT COUNT(*) AS n FROM rooms WHERE department_id = ?').get(id).n;
  if (refs) {
    db.prepare('UPDATE departments SET active = 0 WHERE id = ?').run(id);
    return res.json({ message: 'Departamento possui salas vinculadas e foi desativado.' });
  }
  db.prepare('DELETE FROM departments WHERE id = ?').run(id);
  logAudit({ user: req.user, action: 'exclusao', entityType: 'department', entityId: id, details: dep.name, ip: req.ip });
  res.json({ message: 'Departamento removido.' });
});

// ---------------- Salas ----------------
const ROOM_STATS_SELECT = `
  SELECT r.*, u.name AS unit_name, d.name AS department_name,
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL) AS total_equipment,
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL AND e.status = 'available') AS available_count,
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL AND e.status = 'in_use') AS in_use_count,
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL AND e.status = 'borrowed') AS borrowed_count,
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL AND e.status = 'maintenance') AS maintenance_count,
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL AND e.status = 'awaiting_disposal') AS disposal_count,
    (SELECT COALESCE(SUM(e.acquisition_value),0) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL) AS total_value
  FROM rooms r LEFT JOIN units u ON u.id = r.unit_id LEFT JOIN departments d ON d.id = r.department_id`;

router.get('/rooms', requirePerm('rooms', 'view'), (req, res) => {
  const rows = db.prepare(`${ROOM_STATS_SELECT} ORDER BY r.name COLLATE NOCASE`).all();
  res.json({ items: rows });
});

router.get('/rooms/:id', requirePerm('rooms', 'view'), (req, res) => {
  const id = Number(req.params.id);
  const room = db.prepare(`${ROOM_STATS_SELECT} WHERE r.id = ?`).get(id);
  if (!room) throw httpError(404, 'Sala não encontrada.');
  const equipment = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition, e.serial_number, e.patrimony,
      e.cabinet, e.updated_at, c.name AS category_name, b.name AS brand_name, e.model,
      col.name AS collaborator_name
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN brands b ON b.id = e.brand_id
      LEFT JOIN collaborators col ON col.id = e.collaborator_id
      WHERE e.room_id = ? AND e.deleted_at IS NULL ORDER BY e.name`).all(id);
  const movements = db.prepare(`SELECT m.*, u.name AS user_name, e.code AS equipment_code, e.name AS equipment_name,
      fr.name AS from_room_name, tr.name AS to_room_name
      FROM movements m JOIN equipment e ON e.id = m.equipment_id LEFT JOIN users u ON u.id = m.user_id
      LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id
      WHERE (m.to_room_id = ? OR m.from_room_id = ?) ORDER BY m.occurred_at DESC LIMIT 30`).all(id, id);
  res.json({ room, equipment, movements });
});

router.post('/rooms', requirePerm('rooms', 'create'), (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da sala', { required: true, max: 150 });
  const code = v.str('code', 'Identificação', { max: 60 });
  const unitId = v.int('unit_id', 'Unidade', { required: true });
  const departmentId = v.int('department_id', 'Departamento');
  const sector = v.str('sector', 'Setor', { max: 150 });
  const floor = v.str('floor', 'Andar', { max: 60 });
  const description = v.str('description', 'Descrição', { max: 1000 });
  const manager = v.str('manager', 'Responsável pelo local', { max: 150 });
  const notes = v.str('notes', 'Observações', { max: 1000 });
  const isStorage = v.bool('is_storage', false);
  v.throwIfErrors();
  if (!db.prepare('SELECT 1 FROM units WHERE id = ?').get(unitId)) throw httpError(422, 'Unidade inválida.', { unit_id: 'Unidade não encontrada.' });
  if (departmentId && !db.prepare('SELECT 1 FROM departments WHERE id = ?').get(departmentId)) throw httpError(422, 'Departamento inválido.', { department_id: 'Departamento não encontrado.' });
  if (nameIsDuplicated('rooms', name, 0, 'AND unit_id = ?', [unitId])) throw httpError(409, 'Já existe uma sala com este nome na unidade.', { name: 'Nome duplicado.' });
  const id = db.prepare(`INSERT INTO rooms (name, code, unit_id, department_id, sector, floor, description, manager, notes, is_storage, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`)
    .run(name, code, unitId, departmentId, sector, floor, description, manager, notes, isStorage ? 1 : 0, nowIso()).lastInsertRowid;
  logAudit({ user: req.user, action: 'cadastro', entityType: 'room', entityId: id, details: name, ip: req.ip });
  res.status(201).json({ item: db.prepare(`${ROOM_STATS_SELECT} WHERE r.id = ?`).get(id), message: 'Sala cadastrada.' });
});

router.put('/rooms/:id', requirePerm('rooms', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(id)) throw httpError(404, 'Sala não encontrada.');
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome da sala', { required: true, max: 150 });
  const code = v.str('code', 'Identificação', { max: 60 });
  const unitId = v.int('unit_id', 'Unidade', { required: true });
  const departmentId = v.int('department_id', 'Departamento');
  const sector = v.str('sector', 'Setor', { max: 150 });
  const floor = v.str('floor', 'Andar', { max: 60 });
  const description = v.str('description', 'Descrição', { max: 1000 });
  const manager = v.str('manager', 'Responsável pelo local', { max: 150 });
  const notes = v.str('notes', 'Observações', { max: 1000 });
  const isStorage = v.bool('is_storage', false);
  const active = v.bool('active', true);
  v.throwIfErrors();
  if (nameIsDuplicated('rooms', name, id, 'AND unit_id = ?', [unitId])) throw httpError(409, 'Já existe uma sala com este nome na unidade.', { name: 'Nome duplicado.' });
  db.prepare(`UPDATE rooms SET name=?, code=?, unit_id=?, department_id=?, sector=?, floor=?, description=?, manager=?, notes=?, is_storage=?, active=? WHERE id=?`)
    .run(name, code, unitId, departmentId, sector, floor, description, manager, notes, isStorage ? 1 : 0, active ? 1 : 0, id);
  logAudit({ user: req.user, action: 'edicao', entityType: 'room', entityId: id, details: name, ip: req.ip });
  res.json({ item: db.prepare(`${ROOM_STATS_SELECT} WHERE r.id = ?`).get(id), message: 'Sala atualizada.' });
});

router.delete('/rooms/:id', requirePerm('rooms', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
  if (!room) throw httpError(404, 'Sala não encontrada.');
  const refs = db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE room_id = ? AND deleted_at IS NULL').get(id).n;
  if (refs) throw httpError(409, 'Não é possível excluir uma sala com equipamentos vinculados. Transfira os equipamentos primeiro.');
  db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
  logAudit({ user: req.user, action: 'exclusao', entityType: 'room', entityId: id, details: room.name, ip: req.ip });
  res.json({ message: 'Sala removida.' });
});

router.post('/rooms/:id/transfer', requirePerm('rooms', 'edit'), requirePerm('movements', 'create'), (req, res) => {
  const id = Number(req.params.id);
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
  if (!room) throw httpError(404, 'Sala não encontrada.');
  const toRoomId = Number(req.body.to_room_id);
  if (!toRoomId) throw httpError(422, 'Selecione a sala de destino.', { to_room_id: 'Destino obrigatório.' });
  if (toRoomId === id) throw httpError(422, 'A sala de destino deve ser diferente da origem.');
  if (!db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(toRoomId)) throw httpError(422, 'Sala de destino inválida.');
  const ids = Array.isArray(req.body.equipment_ids) ? req.body.equipment_ids.map(Number).filter(Boolean) : [];
  if (!ids.length) throw httpError(422, 'Selecione ao menos um equipamento.');
  const results = [];
  const getSource = db.prepare('SELECT room_id FROM equipment WHERE id = ? AND deleted_at IS NULL');
  const transfer = db.transaction((equipmentId) => {
    if (getSource.get(equipmentId)?.room_id !== id) {
      throw httpError(409, 'O equipamento não está na sala de origem.');
    }
    performMovement(db, { equipmentId, type: 'transfer', body: { to_room_id: toRoomId, notes: req.body.notes }, user: req.user, ip: req.ip });
  });
  for (const eqId of ids) {
    try {
      transfer.immediate(eqId);
      results.push({ id: eqId, ok: true });
    } catch (e) {
      results.push({ id: eqId, ok: false, error: e.message });
    }
  }
  const okCount = results.filter((r) => r.ok).length;
  res.json({ results, message: `${okCount} equipamento(s) transferido(s) para ${db.prepare('SELECT name FROM rooms WHERE id = ?').get(toRoomId).name}.` });
});

// ---------------- Mapa visual ----------------
router.get('/locations/map', requirePerm('rooms', 'view'), (req, res) => {
  const rooms = db.prepare(`${ROOM_STATS_SELECT} WHERE r.active = 1 ORDER BY u.name, r.name`).all();
  const byUnit = [];
  for (const room of rooms) {
    let group = byUnit.find((g) => g.unit === (room.unit_name || 'Sem unidade'));
    if (!group) {
      group = { unit: room.unit_name || 'Sem unidade', rooms: [], total: 0, available: 0 };
      byUnit.push(group);
    }
    group.rooms.push(room);
    group.total += room.total_equipment;
    group.available += room.available_count;
  }
  res.json({ byUnit, meta: getMeta() });
});

module.exports = router;
