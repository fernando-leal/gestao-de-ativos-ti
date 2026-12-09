'use strict';
const express = require('express');
const { httpError, MOVEMENT_KEYS, pagination } = require('../lib');
const { db, getMeta } = require('../db');
const { requirePerm } = require('../auth');
const { performMovement } = require('../services');

const router = express.Router();

router.get('/movements', requirePerm('movements', 'view'), (req, res) => {
  const where = [];
  const params = [];
  const q = String(req.query.q || '').trim();
  if (q) {
    const like = `%${q}%`;
    where.push('(e.name LIKE ? OR e.code LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR m.notes LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (req.query.equipment_id) { where.push('m.equipment_id = ?'); params.push(Number(req.query.equipment_id)); }
  if (req.query.type) { where.push('m.type = ?'); params.push(req.query.type); }
  if (req.query.collaborator_id) { where.push('(m.to_collaborator_id = ? OR m.from_collaborator_id = ?)'); params.push(Number(req.query.collaborator_id), Number(req.query.collaborator_id)); }
  if (req.query.room_id) { where.push('(m.to_room_id = ? OR m.from_room_id = ?)'); params.push(Number(req.query.room_id), Number(req.query.room_id)); }
  if (req.query.department_id) { where.push('(tr.department_id = ? OR fr.department_id = ?)'); params.push(Number(req.query.department_id), Number(req.query.department_id)); }
  if (req.query.from) { where.push('date(m.occurred_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(m.occurred_at) <= date(?)'); params.push(req.query.to); }
  if (req.query.user_id) { where.push('m.user_id = ?'); params.push(Number(req.query.user_id)); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { page, pageSize } = pagination(req.query, 30);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM movements m JOIN equipment e ON e.id = m.equipment_id
      LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id ${whereSql}`).get(...params).n;
  const rows = db.prepare(`SELECT m.*, e.code AS equipment_code, e.name AS equipment_name, e.category_id,
      c.name AS category_name, u.name AS user_name, u.role AS user_role,
      fr.name AS from_room_name, tr.name AS to_room_name,
      fc.name AS from_collaborator_name, tc.name AS to_collaborator_name
      FROM movements m JOIN equipment e ON e.id = m.equipment_id
      LEFT JOIN categories c ON c.id = e.category_id
      LEFT JOIN users u ON u.id = m.user_id
      LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id
      LEFT JOIN collaborators fc ON fc.id = m.from_collaborator_id LEFT JOIN collaborators tc ON tc.id = m.to_collaborator_id
      ${whereSql} ORDER BY m.occurred_at DESC, m.id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);
  const byType = db.prepare(`SELECT m.type, COUNT(*) AS n FROM movements m JOIN equipment e ON e.id = m.equipment_id
      LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id ${whereSql} GROUP BY m.type`).all(...params);
  res.json({
    items: rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)),
    byType, types: getMeta().movementTypes,
  });
});

router.post('/movements', requirePerm('movements', 'create'), (req, res) => {
  const equipmentId = Number(req.body.equipment_id);
  if (!equipmentId) throw httpError(422, 'Selecione o equipamento.', { equipment_id: 'Equipamento obrigatório.' });
  if (!MOVEMENT_KEYS.includes(req.body.type)) throw httpError(422, 'Selecione o tipo de movimentação.', { type: 'Tipo inválido.' });
  const result = performMovement(db, {
    equipmentId,
    type: req.body.type,
    body: req.body,
    user: req.user,
    ip: req.ip,
  });
  res.status(201).json({ ...result, message: 'Movimentação registrada com sucesso.' });
});

router.get('/movements/:id', requirePerm('movements', 'view'), (req, res) => {
  const row = db.prepare(`SELECT m.*, e.code AS equipment_code, e.name AS equipment_name, u.name AS user_name,
      fr.name AS from_room_name, tr.name AS to_room_name, fc.name AS from_collaborator_name, tc.name AS to_collaborator_name
      FROM movements m JOIN equipment e ON e.id = m.equipment_id LEFT JOIN users u ON u.id = m.user_id
      LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id
      LEFT JOIN collaborators fc ON fc.id = m.from_collaborator_id LEFT JOIN collaborators tc ON tc.id = m.to_collaborator_id
      WHERE m.id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Movimentação não encontrada.' });
  res.json({ item: row });
});

module.exports = router;
