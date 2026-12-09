'use strict';
const express = require('express');
const { Validator, httpError, nowIso, safeJson } = require('../lib');
const { db, logAudit } = require('../db');
const { requirePerm } = require('../auth');
const { EQUIPMENT_SELECT, hydrateEquipment } = require('../services');

const router = express.Router();

const SESSION_SELECT = `SELECT s.id, s.name, s.room_id, s.status, s.started_at, s.closed_at, s.created_by,
  r.name AS room_name, u.name AS created_by_name,
  COALESCE(json_extract(s.closed_snapshot, '$.stats.expected'),
    (SELECT COUNT(*) FROM equipment e WHERE e.room_id = s.room_id AND e.deleted_at IS NULL)) AS expected_count,
  COALESCE(json_extract(s.closed_snapshot, '$.stats.scanned'),
    (SELECT COUNT(*) FROM inventory_scans sc WHERE sc.session_id = s.id)) AS scanned_count
  FROM inventory_sessions s LEFT JOIN rooms r ON r.id = s.room_id LEFT JOIN users u ON u.id = s.created_by`;

router.get('/inventory', requirePerm('inventory', 'view'), (req, res) => {
  const items = db.prepare(`${SESSION_SELECT} ORDER BY s.started_at DESC`).all();
  res.json({ items });
});

router.post('/inventory', requirePerm('inventory', 'create'), (req, res) => {
  const v = new Validator(req.body);
  const name = v.str('name', 'Nome do inventário', { required: true, max: 150 });
  const roomId = v.int('room_id', 'Sala', { required: true });
  v.throwIfErrors();
  if (!db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(roomId)) throw httpError(422, 'Sala inválida.', { room_id: 'Sala não encontrada.' });
  const id = db.prepare('INSERT INTO inventory_sessions (name, room_id, status, started_at, created_by) VALUES (?, ?, \'open\', ?, ?)')
    .run(name, roomId, nowIso(), req.user.id).lastInsertRowid;
  logAudit({ user: req.user, action: 'inventario_iniciado', entityType: 'inventory', entityId: id, details: `${name}`, ip: req.ip });
  res.status(201).json({ item: db.prepare(`${SESSION_SELECT} WHERE s.id = ?`).get(id), message: 'Inventário iniciado. Escaneie os QR Codes dos equipamentos.' });
});

function inventoryResults(session) {
  const id = session.id;
  const scanned = db.prepare(`SELECT sc.scanned_at, sc.id AS scan_id, e.id, e.code, e.name, e.status, e.condition,
      e.room_id, r.name AS current_room, c.name AS category_name, u.name AS scanned_by_name
      FROM inventory_scans sc JOIN equipment e ON e.id = sc.equipment_id
      LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN categories c ON c.id = e.category_id
      LEFT JOIN users u ON u.id = sc.user_id
      WHERE sc.session_id = ? ORDER BY sc.scanned_at DESC`).all(id);
  const expected = db.prepare(`SELECT e.id, e.code, e.name, e.status, e.condition, e.room_id, c.name AS category_name,
      (SELECT COUNT(*) FROM inventory_scans sc WHERE sc.session_id = ? AND sc.equipment_id = e.id) AS found
      FROM equipment e LEFT JOIN categories c ON c.id = e.category_id
      WHERE e.room_id = ? AND e.deleted_at IS NULL ORDER BY e.name`).all(id, session.room_id);
  const scannedIds = new Set(scanned.map((s) => s.id));
  const missing = expected.filter((e) => !scannedIds.has(e.id));
  const unexpected = scanned.filter((s) => s.room_id !== session.room_id);
  return {
    expected, scanned, missing, unexpected,
    stats: {
      expected: expected.length, scanned: scanned.length, found: expected.length - missing.length,
      missing: missing.length, unexpected: unexpected.length,
      progress: expected.length ? Math.round(((expected.length - missing.length) / expected.length) * 100) : 0,
    },
  };
}

router.get('/inventory/:id', requirePerm('inventory', 'view'), (req, res) => {
  const id = Number(req.params.id);
  const session = db.prepare(`${SESSION_SELECT} WHERE s.id = ?`).get(id);
  if (!session) throw httpError(404, 'Inventário não encontrado.');
  const snapshot = safeJson(db.prepare('SELECT closed_snapshot FROM inventory_sessions WHERE id = ?').get(id)?.closed_snapshot, null);
  res.json({ session, ...(snapshot || inventoryResults(session)) });
});

const scanInventory = db.transaction((req) => {
  const id = Number(req.params.id);
  const session = db.prepare('SELECT id, status, room_id FROM inventory_sessions WHERE id = ?').get(id);
  if (!session) throw httpError(404, 'Inventário não encontrado.');
  if (session.status === 'closed') throw httpError(409, 'Este inventário já foi encerrado.');
  const raw = String(req.body.code || '').trim();
  if (!raw) throw httpError(422, 'Informe o código do equipamento ou escaneie o QR Code.');
  let code = raw;
  try {
    const parsed = new URL(raw);
    const hash = parsed.hash || '';
    const match = hash.match(/\/scan\/([^/?]+)/);
    if (match) code = decodeURIComponent(match[1]);
  } catch { /* não é URL */ }
  const equipment = hydrateEquipment(db.prepare(`${EQUIPMENT_SELECT} WHERE (e.code = ? OR e.patrimony = ? OR e.serial_number = ? OR e.extra_code = ?) AND e.deleted_at IS NULL`)
    .get(code, code, code, code));
  if (!equipment) throw httpError(404, `Nenhum equipamento encontrado para "${code}".`);
  const existing = db.prepare('SELECT * FROM inventory_scans WHERE session_id = ? AND equipment_id = ?').get(id, equipment.id);
  if (existing) throw httpError(409, `Equipamento ${equipment.code} já foi escaneado neste inventário.`);
  db.prepare('INSERT INTO inventory_scans (session_id, equipment_id, scanned_at, user_id) VALUES (?, ?, ?, ?)')
    .run(id, equipment.id, nowIso(), req.user.id);
  db.prepare('UPDATE equipment SET last_inventory_at = ? WHERE id = ?').run(nowIso(), equipment.id);
  return {
    equipment,
    warning: equipment.room_id !== session.room_id
      ? `Atenção: este equipamento está registrado em "${equipment.room_name || 'Sem localização'}", não na sala inventariada.`
      : null,
    message: `Equipamento ${equipment.code} conferido.`,
  };
});

router.post('/inventory/:id/scan', requirePerm('inventory', 'edit'), (req, res) => {
  res.json(scanInventory.immediate(req));
});

router.post('/inventory/:id/close', requirePerm('inventory', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  db.transaction(() => {
    const session = db.prepare('SELECT id, name, status, room_id FROM inventory_sessions WHERE id = ?').get(id);
    if (!session) throw httpError(404, 'Inventário não encontrado.');
    if (session.status === 'closed') throw httpError(409, 'Inventário já está encerrado.');
    db.prepare("UPDATE inventory_sessions SET status = 'closed', closed_at = ?, closed_snapshot = ? WHERE id = ?")
      .run(nowIso(), JSON.stringify(inventoryResults(session)), id);
    logAudit({ user: req.user, action: 'inventario_encerrado', entityType: 'inventory', entityId: id, details: session.name, ip: req.ip });
  }).immediate();
  res.json({ message: 'Inventário encerrado. Consulte as divergências encontradas.' });
});

router.delete('/inventory/:id', requirePerm('inventory', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const session = db.prepare('SELECT * FROM inventory_sessions WHERE id = ?').get(id);
  if (!session) throw httpError(404, 'Inventário não encontrado.');
  db.prepare('DELETE FROM inventory_sessions WHERE id = ?').run(id);
  logAudit({ user: req.user, action: 'inventario_removido', entityType: 'inventory', entityId: id, details: session.name, ip: req.ip });
  res.json({ message: 'Inventário removido.' });
});

module.exports = router;
