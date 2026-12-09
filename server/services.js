'use strict';
const { nowIso, httpError, safeJson, STATUS_KEYS, CONDITION_KEYS, MOVEMENT_KEYS, DEFAULT_MOVEMENT_META } = require('./lib');
const { logAudit, logHistory, getSettingJson } = require('./db');

const EQUIPMENT_SELECT = `
  SELECT e.*, c.name AS category_name, c.icon AS category_icon,
    sc.name AS subcategory_name, b.name AS brand_name,
    r.name AS room_name, r.is_storage, r.code AS room_code,
    d.name AS department_name, u.name AS unit_name,
    col.name AS collaborator_name, col.registration AS collaborator_registration,
    (SELECT COUNT(*) FROM attachments a WHERE a.equipment_id = e.id) AS attachment_count,
    (SELECT COUNT(*) FROM maintenance m WHERE m.equipment_id = e.id) AS maintenance_count,
    (SELECT status FROM maintenance m WHERE m.equipment_id = e.id AND m.status NOT IN ('completed','unrepairable') ORDER BY m.id DESC LIMIT 1) AS open_maintenance_status,
    (SELECT COUNT(*) FROM equipment_history h WHERE h.equipment_id = e.id) AS history_count
  FROM equipment e
  LEFT JOIN categories c ON c.id = e.category_id
  LEFT JOIN subcategories sc ON sc.id = e.subcategory_id
  LEFT JOIN brands b ON b.id = e.brand_id
  LEFT JOIN rooms r ON r.id = e.room_id
  LEFT JOIN departments d ON d.id = e.department_id
  LEFT JOIN units u ON u.id = e.unit_id
  LEFT JOIN collaborators col ON col.id = e.collaborator_id`;

function hydrateEquipment(row) {
  if (!row) return null;
  return {
    ...row,
    is_storage: !!row.is_storage,
    is_demo: !!row.is_demo,
    specs: safeJson(row.specs, {}),
    custom_fields: safeJson(row.custom_fields, []),
  };
}

function getEquipmentRow(db, id, { includeDeleted = false } = {}) {
  const row = db.prepare(`${EQUIPMENT_SELECT} WHERE e.id = ?${includeDeleted ? '' : ' AND e.deleted_at IS NULL'}`).get(id);
  return hydrateEquipment(row);
}

function getEquipmentByCode(db, code) {
  return hydrateEquipment(db.prepare(`${EQUIPMENT_SELECT} WHERE e.code = ? AND e.deleted_at IS NULL`).get(code));
}

function requireEquipment(db, id) {
  const eq = getEquipmentRow(db, id);
  if (!eq) throw httpError(404, 'Equipamento não encontrado.');
  return eq;
}

function getMovementMeta() {
  return getSettingJson('movement_meta', DEFAULT_MOVEMENT_META);
}

function ensureRoom(db, roomId) {
  if (!roomId) return null;
  const room = db.prepare('SELECT * FROM rooms WHERE id = ? AND active = 1').get(roomId);
  if (!room) throw httpError(422, 'Localização (sala) inválida.', { to_room_id: 'Sala não encontrada.' });
  return room;
}

function ensureCollaborator(db, collabId) {
  if (!collabId) return null;
  const c = db.prepare('SELECT * FROM collaborators WHERE id = ? AND deleted_at IS NULL').get(collabId);
  if (!c) throw httpError(422, 'Colaborador inválido.', { to_collaborator_id: 'Colaborador não encontrado.' });
  if (!c.active) throw httpError(422, 'Colaborador inativo não pode receber equipamentos.', { to_collaborator_id: 'Colaborador inativo.' });
  return c;
}

/**
 * Executa uma movimentação aplicando todas as regras de negócio e registrando histórico.
 */
function performMovement(db, options) {
  return db.transaction(applyMovement).immediate(db, options);
}

function applyMovement(db, { equipmentId, type, body = {}, user, ip }) {
  if (!MOVEMENT_KEYS.includes(type)) throw httpError(422, 'Tipo de movimentação inválido.');
  const eq = requireEquipment(db, equipmentId);
  if (eq.status === 'discarded') throw httpError(409, 'Equipamento descartado não pode ser movimentado.');
  if (eq.open_maintenance_status && type !== 'maintenance_send') {
    throw httpError(409, 'Conclua a ordem de manutenção antes de movimentar o equipamento.');
  }

  const toRoomId = body.to_room_id ? Number(body.to_room_id) : null;
  const toCollabId = body.to_collaborator_id ? Number(body.to_collaborator_id) : null;
  const room = ensureRoom(db, toRoomId);
  const collab = ensureCollaborator(db, toCollabId);
  const notes = body.notes ? String(body.notes).trim().slice(0, 2000) : null;
  const condition = body.condition && CONDITION_KEYS.includes(body.condition) ? body.condition : null;

  let newStatus = eq.status;
  let newRoomId = toRoomId || eq.room_id || null;
  let newCollabId = eq.collaborator_id || null;
  let deliveryDate = eq.delivery_date || null;

  const requireRoom = () => {
    if (!room) throw httpError(422, 'Selecione o local de destino.', { to_room_id: 'Local de destino é obrigatório.' });
  };
  const requireCollab = () => {
    if (!collab) throw httpError(422, 'Selecione o colaborador.', { to_collaborator_id: 'Colaborador é obrigatório.' });
  };
  const blockMaintenance = () => {
    if (eq.status === 'maintenance') throw httpError(409, 'Equipamento em manutenção não pode ser entregue ou emprestado. Conclua a manutenção primeiro.');
  };

  switch (type) {
    case 'entry': {
      if (['in_use', 'borrowed', 'maintenance'].includes(eq.status)) {
        throw httpError(409, 'Registre a devolução ou o retorno da manutenção antes de dar entrada no estoque.');
      }
      requireRoom();
      newStatus = 'available';
      newCollabId = null;
      deliveryDate = null;
      break;
    }
    case 'delivery': {
      blockMaintenance();
      if (eq.status !== 'available') throw httpError(409, 'Somente equipamentos disponíveis podem ser entregues.');
      if (eq.collaborator_id) throw httpError(409, 'Este equipamento já está vinculado a outro colaborador.');
      requireCollab();
      newStatus = 'in_use';
      newCollabId = collab.id;
      newRoomId = room ? room.id : (collab.room_id || eq.room_id || null);
      deliveryDate = nowIso();
      break;
    }
    case 'return': {
      if (!['in_use', 'borrowed'].includes(eq.status)) throw httpError(409, 'O equipamento não está vinculado a um colaborador.');
      requireRoom();
      newStatus = 'available';
      newCollabId = null;
      deliveryDate = null;
      break;
    }
    case 'transfer':
    case 'transfer_department': {
      requireRoom();
      if (eq.status === 'maintenance') throw httpError(409, 'Conclua a manutenção antes de transferir o equipamento.');
      if (room.id === eq.room_id) throw httpError(422, 'O equipamento já está nesta sala.');
      newRoomId = room.id;
      break;
    }
    case 'maintenance_send': {
      if (eq.status === 'maintenance') throw httpError(409, 'Equipamento já está em manutenção.');
      if (eq.status === 'awaiting_disposal') throw httpError(409, 'Equipamento aguardando descarte não pode ir para manutenção.');
      newStatus = 'maintenance';
      newCollabId = null;
      deliveryDate = null;
      break;
    }
    case 'maintenance_return': {
      if (eq.status !== 'maintenance') throw httpError(409, 'O equipamento não está em manutenção.');
      requireRoom();
      newStatus = 'available';
      newCollabId = null;
      deliveryDate = null;
      break;
    }
    case 'loan': {
      blockMaintenance();
      if (eq.status !== 'available') throw httpError(409, 'Somente equipamentos disponíveis podem ser emprestados.');
      requireCollab();
      newStatus = 'borrowed';
      newCollabId = collab.id;
      newRoomId = room ? room.id : (collab.room_id || eq.room_id || null);
      deliveryDate = nowIso();
      break;
    }
    case 'loan_return': {
      if (eq.status !== 'borrowed') throw httpError(409, 'O equipamento não está emprestado.');
      requireRoom();
      newStatus = 'available';
      newCollabId = null;
      deliveryDate = null;
      break;
    }
    case 'disposal_send': {
      if (eq.status === 'awaiting_disposal') throw httpError(409, 'Equipamento já está aguardando descarte.');
      newStatus = 'awaiting_disposal';
      newCollabId = null;
      deliveryDate = null;
      break;
    }
    default:
      throw httpError(422, 'Tipo de movimentação inválido.');
  }

  if (eq.status === 'awaiting_disposal' && !['disposal_send'].includes(type)) {
    throw httpError(409, 'Equipamento aguardando descarte não pode ser movimentado. Rejeite o descarte para devolvê-lo ao estoque.');
  }

  const timestamp = nowIso();
  const result = db.prepare(`INSERT INTO movements
      (equipment_id, type, from_room_id, to_room_id, from_collaborator_id, to_collaborator_id,
       from_status, to_status, from_condition, to_condition, notes, occurred_at, user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(equipmentId, type, eq.room_id, newRoomId, eq.collaborator_id, newCollabId,
      eq.status, newStatus, eq.condition, condition || eq.condition, notes, timestamp, user ? user.id : null);

  const destination = newRoomId === eq.room_id ? null
    : db.prepare('SELECT unit_id, department_id FROM rooms WHERE id = ?').get(newRoomId);
  db.prepare(`UPDATE equipment SET status = ?, room_id = ?, unit_id = ?, department_id = ?, collaborator_id = ?, delivery_date = ?,
              delivered_by = ?, condition = ?, updated_at = ? WHERE id = ?`)
    .run(newStatus, newRoomId, destination ? destination.unit_id : eq.unit_id,
      destination ? destination.department_id : eq.department_id, newCollabId, deliveryDate,
      ['delivery', 'loan'].includes(type) && user ? user.name : (newCollabId ? eq.delivered_by : null),
      condition || eq.condition, timestamp, equipmentId);
  if (condition) {
    logHistory(equipmentId, 'condition', 'Condição física atualizada', `Condição alterada de ${eq.condition} para ${condition}.`, null, user);
  }

  const meta = getMovementMeta()[type] || { label: type };
  let description = notes || '';
  logHistory(equipmentId, `movement:${type}`, meta.label, description, {
    movement_id: result.lastInsertRowid,
    from_room_id: eq.room_id, to_room_id: newRoomId,
    from_collaborator_id: eq.collaborator_id, to_collaborator_id: newCollabId,
    from_status: eq.status, to_status: newStatus,
  }, user);
  logAudit({
    user, action: 'movimentacao', entityType: 'equipment', entityId: equipmentId,
    details: `${meta.label} — ${eq.code}${newRoomId ? ` → sala ${newRoomId}` : ''}`, ip,
  });

  return {
    id: result.lastInsertRowid,
    equipment: getEquipmentRow(db, equipmentId),
    from_status: eq.status,
    to_status: newStatus,
  };
}

module.exports = {
  EQUIPMENT_SELECT, hydrateEquipment, getEquipmentRow, getEquipmentByCode, requireEquipment,
  performMovement, ensureRoom, ensureCollaborator, getMovementMeta,
};
