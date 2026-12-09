'use strict';
const express = require('express');
const { db, getMeta, getSetting } = require('../db');
const { requirePerm } = require('../auth');

const router = express.Router();

router.get('/dashboard', requirePerm('dashboard', 'view'), (req, res) => {
  const notDeleted = 'e.deleted_at IS NULL';
  const statusCounts = Object.fromEntries(
    db.prepare(`SELECT status, COUNT(*) AS n FROM equipment e WHERE ${notDeleted} GROUP BY status`).all().map((r) => [r.status, r.n]),
  );
  const conditionCounts = Object.fromEntries(
    db.prepare(`SELECT condition, COUNT(*) AS n FROM equipment e WHERE ${notDeleted} GROUP BY condition`).all().map((r) => [r.condition, r.n]),
  );
  const total = Object.values(statusCounts).reduce((a, b) => a + b, 0);
  const storage = db.prepare(`SELECT COUNT(*) AS n FROM equipment e JOIN rooms r ON r.id = e.room_id
      WHERE ${notDeleted} AND e.status = 'available' AND r.is_storage = 1`).get().n;
  const goodCount = (conditionCounts.new || 0) + (conditionCounts.excellent || 0) + (conditionCounts.good || 0);
  const badCount = (conditionCounts.bad || 0) + (conditionCounts.damaged || 0);
  const totalValue = db.prepare(`SELECT COALESCE(SUM(acquisition_value),0) AS n FROM equipment e WHERE ${notDeleted}`).get().n;
  const staleDays = Number(getSetting('stale_days', '90')) || 90;

  const byCategory = db.prepare(`SELECT c.id, COALESCE(c.name, 'Sem categoria') AS name, c.icon, COUNT(e.id) AS count,
      COALESCE(SUM(CASE WHEN e.status = 'available' THEN 1 ELSE 0 END), 0) AS available,
      COALESCE(SUM(CASE WHEN e.id IS NOT NULL AND e.status <> 'available' THEN 1 ELSE 0 END), 0) AS unavailable
      FROM categories c LEFT JOIN equipment e ON e.category_id = c.id AND e.deleted_at IS NULL
      WHERE c.active = 1 OR e.id IS NOT NULL
      GROUP BY c.id ORDER BY count DESC, c.sort`).all();
  const byCondition = db.prepare(`SELECT e.condition AS key, COUNT(*) AS count FROM equipment e
      WHERE ${notDeleted} GROUP BY e.condition`).all();
  const byStatus = db.prepare(`SELECT e.status AS key, COUNT(*) AS count FROM equipment e
      WHERE ${notDeleted} GROUP BY e.status`).all();
  const byRoom = db.prepare(`SELECT COALESCE(r.name, 'Sem localização') AS name, COUNT(*) AS count,
      SUM(CASE WHEN r.is_storage = 1 THEN 1 ELSE 0 END) AS storage
      FROM equipment e LEFT JOIN rooms r ON r.id = e.room_id
      WHERE ${notDeleted} GROUP BY e.room_id ORDER BY count DESC`).all();

  const maintenance = db.prepare(`SELECT m.id, m.status, m.defect, m.opened_at, m.estimated_cost,
      e.id AS equipment_id, e.code, e.name, e.condition,
      CAST(julianday('now') - julianday(m.opened_at) AS INTEGER) AS days_open
      FROM maintenance m JOIN equipment e ON e.id = m.equipment_id
      WHERE e.deleted_at IS NULL AND m.status NOT IN ('completed','unrepairable')
      ORDER BY m.opened_at ASC LIMIT 8`).all();
  const noLocation = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition FROM equipment e
      WHERE ${notDeleted} AND e.room_id IS NULL AND e.status <> 'discarded' ORDER BY e.updated_at DESC LIMIT 8`).all();
  const noResponsible = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition FROM equipment e
      WHERE ${notDeleted} AND e.collaborator_id IS NULL AND e.status IN ('in_use','borrowed','maintenance','awaiting_technical')
      ORDER BY e.updated_at DESC LIMIT 8`).all();
  const awaitingDisposal = db.prepare(`SELECT e.id, e.code, e.name, e.condition, d.id AS disposal_id, d.reason, d.status AS disposal_status, d.requested_at
      FROM equipment e LEFT JOIN disposals d ON d.equipment_id = e.id AND d.status = 'pending'
      WHERE ${notDeleted} AND e.status = 'awaiting_disposal' ORDER BY d.requested_at DESC LIMIT 8`).all();
  const recent = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition, e.created_at, e.is_demo,
      c.name AS category_name, c.icon AS category_icon, r.name AS room_name
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN rooms r ON r.id = e.room_id
      WHERE ${notDeleted} ORDER BY e.created_at DESC LIMIT 8`).all();
  const recentMovements = db.prepare(`SELECT m.id, m.type, m.occurred_at, m.notes, e.id AS equipment_id, e.code AS equipment_code, e.name AS equipment_name,
      u.name AS user_name, tr.name AS to_room_name, tc.name AS to_collaborator_name
      FROM movements m JOIN equipment e ON e.id = m.equipment_id LEFT JOIN users u ON u.id = m.user_id
      LEFT JOIN rooms tr ON tr.id = m.to_room_id LEFT JOIN collaborators tc ON tc.id = m.to_collaborator_id
      WHERE e.deleted_at IS NULL ORDER BY m.occurred_at DESC, m.id DESC LIMIT 8`).all();
  const stale = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition, e.updated_at,
      CAST(julianday('now') - julianday(e.updated_at) AS INTEGER) AS days_idle,
      c.name AS category_name, r.name AS room_name
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN rooms r ON r.id = e.room_id
      WHERE ${notDeleted} AND e.status = 'available' AND julianday('now') - julianday(e.updated_at) >= ?
      ORDER BY days_idle DESC LIMIT 8`).all(staleDays);
  const staleCount = db.prepare(`SELECT COUNT(*) AS n FROM equipment e WHERE ${notDeleted} AND e.status = 'available'
      AND julianday('now') - julianday(e.updated_at) >= ?`).get(staleDays).n;

  const maintenanceCount = db.prepare(`SELECT COUNT(*) AS n FROM maintenance m JOIN equipment e ON e.id = m.equipment_id
      WHERE e.deleted_at IS NULL AND m.status NOT IN ('completed','unrepairable')`).get().n;
  const noLocationCount = db.prepare(`SELECT COUNT(*) AS n FROM equipment e WHERE ${notDeleted} AND e.room_id IS NULL AND e.status <> 'discarded'`).get().n;
  const awaitingDisposalCount = statusCounts.awaiting_disposal || 0;
  const collaborators = db.prepare('SELECT COUNT(*) AS n FROM collaborators WHERE deleted_at IS NULL AND active = 1').get().n;
  const rooms = db.prepare('SELECT COUNT(*) AS n FROM rooms WHERE active = 1').get().n;

  const moveTrend = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
    const row = db.prepare(`SELECT COUNT(*) AS n FROM movements m JOIN equipment e ON e.id = m.equipment_id
        WHERE e.deleted_at IS NULL AND strftime('%Y-%m', m.occurred_at) = ?`).get(key);
    moveTrend.push({ key, label, count: row.n });
  }

  res.json({
    cards: {
      total,
      available: statusCounts.available || 0,
      in_use: statusCounts.in_use || 0,
      borrowed: statusCounts.borrowed || 0,
      storage,
      maintenance: statusCounts.maintenance || 0,
      awaiting_technical: statusCounts.awaiting_technical || 0,
      awaiting_disposal: awaitingDisposalCount,
      discarded: statusCounts.discarded || 0,
      new_count: conditionCounts.new || 0,
      good_count: goodCount,
      bad_count: badCount,
      total_value: totalValue,
      collaborators,
      rooms,
      stale: staleCount,
    },
    conditionCounts,
    byCategory,
    byCondition,
    byStatus,
    byRoom,
    categoryAvailability: byCategory,
    alerts: {
      maintenance, maintenanceCount,
      noLocation, noLocationCount,
      noResponsible, noResponsibleCount: noResponsible.length,
      awaitingDisposal, awaitingDisposalCount,
      recent, recentMovements, stale, staleCount, staleDays,
    },
    movementTrend: moveTrend,
    meta: getMeta(),
  });
});

router.get('/search', requirePerm('dashboard', 'view'), (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ equipment: [], collaborators: [], rooms: [] });
  const like = `%${q}%`;
  const equipment = req.user.permissions.equipment?.view ? db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition, e.serial_number, e.patrimony,
      c.name AS category_name, r.name AS room_name, col.name AS collaborator_name
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id LEFT JOIN rooms r ON r.id = e.room_id
      LEFT JOIN collaborators col ON col.id = e.collaborator_id
      WHERE e.deleted_at IS NULL AND (e.name LIKE ? OR e.code LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.model LIKE ?)
       ORDER BY e.name LIMIT 6`).all(like, like, like, like, like) : [];
  const collaborators = req.user.permissions.collaborators?.view ? db.prepare(`SELECT c.id, c.name, c.registration, c.email, d.name AS department_name
      FROM collaborators c LEFT JOIN departments d ON d.id = c.department_id
       WHERE c.deleted_at IS NULL AND (c.name LIKE ? OR c.registration LIKE ? OR c.email LIKE ?) ORDER BY c.name LIMIT 5`).all(like, like, like) : [];
  const rooms = req.user.permissions.rooms?.view ? db.prepare(`SELECT r.id, r.name, r.code, u.name AS unit_name, d.name AS department_name,
      (SELECT COUNT(*) FROM equipment e WHERE e.room_id = r.id AND e.deleted_at IS NULL) AS equipment_count
      FROM rooms r LEFT JOIN units u ON u.id = r.unit_id LEFT JOIN departments d ON d.id = r.department_id
       WHERE r.active = 1 AND (r.name LIKE ? OR r.code LIKE ?) ORDER BY r.name LIMIT 5`).all(like, like) : [];
  res.json({ equipment, collaborators, rooms });
});

module.exports = router;
