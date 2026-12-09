'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const {
  Validator, httpError, nowIso, safeJson, STATUS_KEYS, CONDITION_KEYS,
  DEFAULT_STATUS_META, DEFAULT_CONDITION_META, UPLOAD_DIR, randomId, pagination,
} = require('../lib');
const { getMeta, logAudit, logHistory, nextEquipmentCode, db } = require('../db');
const { EQUIPMENT_SELECT, hydrateEquipment, getEquipmentRow, requireEquipment } = require('../services');
const { requirePerm } = require('../auth');

const router = express.Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, `${Date.now()}-${randomId(6)}${path.extname(file.originalname).slice(0, 12)}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    const allowed = /^(image\/(jpeg|png|webp|gif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/vnd\.ms-excel|text\/plain)$/;
    if (!allowed.test(file.mimetype)) return cb(new Error('Tipo de arquivo não permitido. Use imagens, PDF, DOC, DOCX, XLS, XLSX ou TXT.'));
    cb(null, true);
  },
});

function specString(v) {
  if (v === undefined || v === null) return '';
  return String(v).trim().slice(0, 1000);
}

function validateEquipmentPayload(body, existing = null) {
  const v = new Validator(body);
  const name = v.str('name', 'Nome do equipamento', { required: true, max: 200 });
  const categoryId = v.int('category_id', 'Categoria', { required: true });
  const subcategoryId = v.int('subcategory_id', 'Subcategoria');
  const brandId = v.int('brand_id', 'Fabricante');
  const model = v.str('model', 'Modelo', { max: 150 });
  const serial = v.str('serial_number', 'Número de série', { max: 120 });
  const patrimony = v.str('patrimony', 'Patrimônio', { max: 120 });
  const extraCode = v.str('extra_code', 'Código adicional', { max: 120 });
  const acquisitionDate = v.date('acquisition_date', 'Data de aquisição');
  const invoiceNumber = v.str('invoice_number', 'Nota fiscal', { max: 100 });
  const acquisitionValue = v.num('acquisition_value', 'Valor de aquisição', { min: 0 });
  const supplier = v.str('supplier', 'Fornecedor', { max: 150 });
  const condition = v.enum('condition', 'Condição', CONDITION_KEYS, { required: true });
  const conditionNotes = v.str('condition_notes', 'Descrição da condição', { max: 2000 });
  let status = v.enum('status', 'Situação', STATUS_KEYS, { required: true, def: 'available' });
  const roomId = v.int('room_id', 'Sala');
  const cabinet = v.str('cabinet', 'Armário / posição', { max: 150 });
  const locationNotes = v.str('location_notes', 'Observações de localização', { max: 1000 });
  const collaboratorId = v.int('collaborator_id', 'Responsável');
  const deliveryDate = v.date('delivery_date', 'Data de entrega');
  const deliveredBy = v.str('delivered_by', 'Entregue por', { max: 150 });
  const notes = v.str('notes', 'Observações', { max: 3000 });
  const specs = v.json('specs', 'Especificações', {});
  const customFields = v.json('custom_fields', 'Campos personalizados', []);
  v.throwIfErrors();

  if (!Number.isInteger(categoryId)) throw httpError(422, 'Categoria é obrigatória.', { category_id: 'Selecione uma categoria.' });

  const category = db.prepare('SELECT * FROM categories WHERE id = ? AND active = 1').get(categoryId);
  if (!category) throw httpError(422, 'Categoria inválida.', { category_id: 'Categoria não encontrada.' });
  if (subcategoryId) {
    const sub = db.prepare('SELECT * FROM subcategories WHERE id = ? AND category_id = ?').get(subcategoryId, categoryId);
    if (!sub) throw httpError(422, 'Subcategoria inválida.', { subcategory_id: 'Subcategoria não pertence à categoria.' });
  }
  if (brandId && !db.prepare('SELECT 1 FROM brands WHERE id = ?').get(brandId)) {
    throw httpError(422, 'Fabricante inválido.', { brand_id: 'Fabricante não encontrado.' });
  }

  let unitId = null;
  let departmentId = null;
  let room = null;
  if (roomId) {
    room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
    if (!room) throw httpError(422, 'Sala inválida.', { room_id: 'Sala não encontrada.' });
    unitId = room.unit_id;
    departmentId = room.department_id;
  } else {
    unitId = v.int('unit_id', 'Unidade');
    departmentId = v.int('department_id', 'Departamento');
    v.throwIfErrors();
    if (unitId && !db.prepare('SELECT 1 FROM units WHERE id = ?').get(unitId)) {
      throw httpError(422, 'Unidade inválida.', { unit_id: 'Unidade não encontrada.' });
    }
    if (departmentId) {
      const department = db.prepare('SELECT unit_id FROM departments WHERE id = ?').get(departmentId);
      if (!department || (unitId && department.unit_id && department.unit_id !== unitId)) {
        throw httpError(422, 'Departamento inválido para a unidade.', { department_id: 'Selecione um departamento compatível.' });
      }
      unitId ||= department.unit_id;
    }
  }

  let collaborator = null;
  if (collaboratorId) {
    collaborator = db.prepare('SELECT * FROM collaborators WHERE id = ? AND deleted_at IS NULL').get(collaboratorId);
    if (!collaborator) throw httpError(422, 'Responsável inválido.', { collaborator_id: 'Colaborador não encontrado.' });
  }

  if (['in_use', 'borrowed'].includes(status) && !collaboratorId) {
    throw httpError(422, 'Informe o responsável para equipamentos em uso ou emprestados.', { collaborator_id: 'Responsável é obrigatório para esta situação.' });
  }
  if (['maintenance', 'awaiting_disposal', 'discarded'].includes(status) && collaboratorId) {
    throw httpError(422, 'Equipamentos nesta situação não podem ter responsável vinculado.', { collaborator_id: 'Remova o responsável ou altere a situação.' });
  }
  if (status === 'discarded') {
    throw httpError(422, 'A baixa de equipamentos deve ser feita pelo módulo de Descarte.', { status: 'Use o módulo de descarte para baixar o patrimônio.' });
  }
  if (existing && existing.status === 'discarded') {
    throw httpError(409, 'Equipamento descartado não pode ser editado. Consulte o histórico e o processo de descarte.');
  }
  if (existing && status !== existing.status) {
    const hasPendingDisposal = db.prepare("SELECT 1 FROM disposals WHERE equipment_id = ? AND status = 'pending'").get(existing.id);
    if (existing.open_maintenance_status || hasPendingDisposal) {
      throw httpError(409, 'Altere a situação pelo processo de manutenção ou descarte em andamento.');
    }
  }

  const dupSerial = serial ? db.prepare('SELECT id, code FROM equipment WHERE serial_number = ? COLLATE NOCASE AND deleted_at IS NULL AND id <> ?').get(serial, existing ? existing.id : 0) : null;
  if (dupSerial) throw httpError(409, `Número de série já cadastrado no equipamento ${dupSerial.code}.`, { serial_number: 'Número de série duplicado.' });
  const dupPatrimony = patrimony ? db.prepare('SELECT id, code FROM equipment WHERE patrimony = ? COLLATE NOCASE AND deleted_at IS NULL AND id <> ?').get(patrimony, existing ? existing.id : 0) : null;
  if (dupPatrimony) throw httpError(409, `Patrimônio já cadastrado no equipamento ${dupPatrimony.code}.`, { patrimony: 'Patrimônio duplicado.' });

  const cleanSpecs = {};
  for (const [key, val] of Object.entries(specs || {})) {
    const s = specString(val);
    if (s) cleanSpecs[String(key).slice(0, 60)] = s;
  }
  const cleanCustom = Array.isArray(customFields)
    ? customFields.slice(0, 30).map((f) => ({ label: String(f.label || '').slice(0, 100), value: String(f.value || '').slice(0, 500) })).filter((f) => f.label || f.value)
    : [];

  return {
    name, category_id: categoryId, subcategory_id: subcategoryId, brand_id: brandId, model,
    serial_number: serial, patrimony, extra_code: extraCode, acquisition_date: acquisitionDate,
    invoice_number: invoiceNumber, acquisition_value: acquisitionValue, supplier,
    specs: JSON.stringify(cleanSpecs), custom_fields: JSON.stringify(cleanCustom),
    condition, condition_notes: conditionNotes, status,
    unit_id: unitId, department_id: departmentId, room_id: roomId,
    cabinet, location_notes: locationNotes,
    collaborator_id: ['in_use', 'borrowed'].includes(status) ? collaboratorId : null,
    delivery_date: ['in_use', 'borrowed'].includes(status) ? (deliveryDate || (existing ? existing.delivery_date : new Date().toISOString().slice(0, 10))) : null,
    delivered_by: deliveredBy, notes,
  };
}

function parseListFilters(query) {
  const where = [];
  const params = [];
  const q = String(query.q || '').trim();
  if (q) {
    where.push(`(e.name LIKE ? OR e.code LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.model LIKE ? OR b.name LIKE ? OR col.name LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like);
  }
  const eq = (field, value) => { if (value !== undefined && value !== null && value !== '') { where.push(`${field} = ?`); params.push(value); } };
  eq('e.category_id', query.category_id);
  eq('e.subcategory_id', query.subcategory_id);
  eq('e.brand_id', query.brand_id);
  eq('e.condition', query.condition);
  eq('e.unit_id', query.unit_id);
  eq('e.department_id', query.department_id);
  eq('e.room_id', query.room_id);
  eq('e.collaborator_id', query.collaborator_id);
  if (query.status) {
    const list = String(query.status).split(',').filter((s) => STATUS_KEYS.includes(s));
    if (list.length) where.push(`e.status IN (${list.map(() => '?').join(',')})`), params.push(...list);
  }
  if (query.condition_list) {
    const list = String(query.condition_list).split(',').filter((s) => CONDITION_KEYS.includes(s));
    if (list.length) where.push(`e.condition IN (${list.map(() => '?').join(',')})`), params.push(...list);
  }
  if (query.no_location === '1') where.push('e.room_id IS NULL');
  if (query.no_responsible === '1') where.push("(e.collaborator_id IS NULL AND e.status IN ('available','maintenance','awaiting_technical','awaiting_disposal'))");
  if (query.available === '1') where.push("e.status = 'available'");
  if (query.storage === '1') where.push("e.status = 'available' AND r.is_storage = 1");
  if (query.awaiting_disposal === '1') where.push("e.status = 'awaiting_disposal'");
  if (query.maintenance === '1') where.push("e.status = 'maintenance'");
  if (query.demo === '1') where.push('e.is_demo = 1');
  if (query.from) { where.push('date(e.created_at) >= date(?)'); params.push(query.from); }
  if (query.to) { where.push('date(e.created_at) <= date(?)'); params.push(query.to); }
  if (query.stale_days) {
    where.push(`e.status = 'available' AND julianday('now') - julianday(COALESCE(e.updated_at, e.created_at)) >= ?`);
    params.push(Number(query.stale_days) || 90);
  }
  if (query.include_deleted === '1') { /* sem filtro */ } else where.push('e.deleted_at IS NULL');
  return { where, params };
}

const SORT_MAP = {
  code: 'e.code', name: 'e.name COLLATE NOCASE', status: 'e.status', condition: 'e.condition',
  created_at: 'e.created_at', updated_at: 'e.updated_at', category: 'category_name COLLATE NOCASE',
  brand: 'brand_name COLLATE NOCASE', room: 'room_name COLLATE NOCASE', collaborator: 'collaborator_name COLLATE NOCASE',
  acquisition_value: 'e.acquisition_value', acquisition_date: 'e.acquisition_date',
};

router.get('/equipment', requirePerm('equipment', 'view'), (req, res) => {
  const { where, params } = parseListFilters(req.query);
  const { page, pageSize } = pagination(req.query, 25);
  const sortKey = Object.hasOwn(SORT_MAP, req.query.sort) ? SORT_MAP[req.query.sort] : 'e.created_at';
  const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const total = db.prepare(`SELECT COUNT(*) AS n FROM equipment e
    LEFT JOIN brands b ON b.id = e.brand_id
    LEFT JOIN rooms r ON r.id = e.room_id
    LEFT JOIN collaborators col ON col.id = e.collaborator_id ${whereSql}`).get(...params).n;
  const rows = db.prepare(`${EQUIPMENT_SELECT} ${whereSql} ORDER BY ${sortKey} ${dir} LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize).map(hydrateEquipment);

  const statusSummary = db.prepare(`SELECT e.status, COUNT(*) AS n FROM equipment e
    LEFT JOIN brands b ON b.id = e.brand_id
    LEFT JOIN rooms r ON r.id = e.room_id
    LEFT JOIN collaborators col ON col.id = e.collaborator_id
    ${whereSql} GROUP BY e.status`).all(...params);

  res.json({ items: rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), summary: statusSummary });
});

router.get('/equipment/by-code/:code', requirePerm('equipment', 'view'), (req, res) => {
  const code = String(req.params.code).trim();
  const row = db.prepare(`${EQUIPMENT_SELECT} WHERE (e.code = ? OR e.patrimony = ? OR e.serial_number = ? OR e.extra_code = ?) AND e.deleted_at IS NULL`)
    .get(code, code, code, code);
  if (!row) return res.status(404).json({ error: 'Equipamento não encontrado para este código.' });
  res.json({ equipment: hydrateEquipment(row) });
});

router.get('/equipment/:id', requirePerm('equipment', 'view'), (req, res) => {
  const eq = getEquipmentRow(db, Number(req.params.id), { includeDeleted: true });
  if (!eq) return res.status(404).json({ error: 'Equipamento não encontrado.' });
  const history = db.prepare(`SELECT h.*, u.name AS user_name FROM equipment_history h
      LEFT JOIN users u ON u.id = h.user_id WHERE h.equipment_id = ? ORDER BY h.created_at DESC, h.id DESC`).all(eq.id);
  const movements = db.prepare(`SELECT m.*, u.name AS user_name,
        fr.name AS from_room_name, tr.name AS to_room_name,
        fc.name AS from_collaborator_name, tc.name AS to_collaborator_name
      FROM movements m LEFT JOIN users u ON u.id = m.user_id
      LEFT JOIN rooms fr ON fr.id = m.from_room_id LEFT JOIN rooms tr ON tr.id = m.to_room_id
      LEFT JOIN collaborators fc ON fc.id = m.from_collaborator_id LEFT JOIN collaborators tc ON tc.id = m.to_collaborator_id
      WHERE m.equipment_id = ? ORDER BY m.occurred_at DESC, m.id DESC`).all(eq.id);
  const maintenance = db.prepare(`SELECT m.*, u.name AS created_by_name FROM maintenance m
      LEFT JOIN users u ON u.id = m.created_by WHERE m.equipment_id = ? ORDER BY m.opened_at DESC`).all(eq.id);
  const disposals = db.prepare('SELECT * FROM disposals WHERE equipment_id = ? ORDER BY requested_at DESC').all(eq.id);
  const attachments = db.prepare(`SELECT a.*, u.name AS uploaded_by_name FROM attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by WHERE a.equipment_id = ? ORDER BY a.created_at DESC`).all(eq.id);
  const duplicateSerial = eq.serial_number ? db.prepare('SELECT COUNT(*) AS n FROM equipment WHERE serial_number = ? AND deleted_at IS NULL').get(eq.serial_number).n : 0;
  res.json({
    equipment: eq,
    history: req.user.permissions.history?.view ? history.map((h) => ({ ...h, meta: safeJson(h.meta, null) })) : [],
    movements: req.user.permissions.movements?.view ? movements : [],
    maintenance: req.user.permissions.maintenance?.view ? maintenance : [],
    disposals: req.user.permissions.disposals?.view ? disposals : [],
    attachments,
    meta: { duplicateSerial, statuses: getMeta().statuses, conditions: getMeta().conditions },
    qr_url: `/api/equipment/${eq.id}/qr`,
  });
});

router.post('/equipment', requirePerm('equipment', 'create'), (req, res) => {
  const payload = validateEquipmentPayload(req.body);
  const now = nowIso();
  const code = nextEquipmentCode();
  const id = db.prepare(`INSERT INTO equipment
    (code, name, category_id, subcategory_id, brand_id, model, serial_number, patrimony, extra_code,
     acquisition_date, invoice_number, acquisition_value, supplier, specs, custom_fields, condition,
     condition_notes, status, unit_id, department_id, room_id, cabinet, location_notes,
     collaborator_id, delivery_date, delivered_by, notes, created_by, updated_by, created_at, updated_at)
    VALUES (@code, @name, @category_id, @subcategory_id, @brand_id, @model, @serial_number, @patrimony, @extra_code,
     @acquisition_date, @invoice_number, @acquisition_value, @supplier, @specs, @custom_fields, @condition,
     @condition_notes, @status, @unit_id, @department_id, @room_id, @cabinet, @location_notes,
     @collaborator_id, @delivery_date, @delivered_by, @notes, @created_by, @updated_by, @created_at, @updated_at)`)
    .run({ ...payload, code, created_by: req.user.id, updated_by: req.user.id, created_at: now, updated_at: now }).lastInsertRowid;

  logHistory(id, 'created', 'Equipamento cadastrado', `Código ${code} gerado automaticamente.`, { code }, req.user);
  if (payload.collaborator_id) {
    logHistory(id, 'delivery', 'Equipamento vinculado a colaborador', 'Vínculo registrado no cadastro inicial.', null, req.user);
  }
  logAudit({ user: req.user, action: 'cadastro', entityType: 'equipment', entityId: id, details: `${code} — ${payload.name}`, ip: req.ip });
  res.status(201).json({ equipment: getEquipmentRow(db, id), message: `Equipamento ${code} cadastrado com sucesso.` });
});

router.put('/equipment/:id', requirePerm('equipment', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const existing = requireEquipment(db, id);
  const payload = validateEquipmentPayload(req.body, existing);
  const now = nowIso();
  db.prepare(`UPDATE equipment SET
    name=@name, category_id=@category_id, subcategory_id=@subcategory_id, brand_id=@brand_id, model=@model,
    serial_number=@serial_number, patrimony=@patrimony, extra_code=@extra_code, acquisition_date=@acquisition_date,
    invoice_number=@invoice_number, acquisition_value=@acquisition_value, supplier=@supplier, specs=@specs,
    custom_fields=@custom_fields, condition=@condition, condition_notes=@condition_notes, status=@status,
    unit_id=@unit_id, department_id=@department_id, room_id=@room_id, cabinet=@cabinet, location_notes=@location_notes,
    collaborator_id=@collaborator_id, delivery_date=@delivery_date, delivered_by=@delivered_by, notes=@notes,
    updated_by=@updated_by, updated_at=@updated_at WHERE id=@id`)
    .run({ ...payload, updated_by: req.user.id, updated_at: now, id });

  const statusMeta = { ...DEFAULT_STATUS_META, ...getMeta().statuses.reduce((a, s) => ({ ...a, [s.key]: s }), {}) };
  const condMeta = { ...DEFAULT_CONDITION_META, ...getMeta().conditions.reduce((a, c) => ({ ...a, [c.key]: c }), {}) };
  const events = [];
  if (existing.status !== payload.status) events.push(['status', 'Situação atualizada', `De "${statusMeta[existing.status]?.label || existing.status}" para "${statusMeta[payload.status]?.label || payload.status}".`]);
  if (existing.condition !== payload.condition) events.push(['condition', 'Condição física atualizada', `De "${condMeta[existing.condition]?.label || existing.condition}" para "${condMeta[payload.condition]?.label || payload.condition}".`]);
  if ((existing.room_id || null) !== (payload.room_id || null)) {
    const oldRoom = existing.room_id ? db.prepare('SELECT name FROM rooms WHERE id = ?').get(existing.room_id) : null;
    const newRoom = payload.room_id ? db.prepare('SELECT name FROM rooms WHERE id = ?').get(payload.room_id) : null;
    events.push(['location', 'Localização alterada', `De "${oldRoom?.name || 'Sem localização'}" para "${newRoom?.name || 'Sem localização'}".`]);
  }
  if ((existing.collaborator_id || null) !== (payload.collaborator_id || null)) {
    const oldC = existing.collaborator_id ? db.prepare('SELECT name FROM collaborators WHERE id = ?').get(existing.collaborator_id) : null;
    const newC = payload.collaborator_id ? db.prepare('SELECT name FROM collaborators WHERE id = ?').get(payload.collaborator_id) : null;
    events.push(['collaborator', 'Responsável alterado', `De "${oldC?.name || 'Sem responsável'}" para "${newC?.name || 'Sem responsável'}".`]);
  }
  if (existing.name !== payload.name) events.push(['edit', 'Nome alterado', `De "${existing.name}" para "${payload.name}".`]);
  if ((existing.serial_number || '') !== (payload.serial_number || '')) events.push(['edit', 'Número de série atualizado', `De "${existing.serial_number || '—'}" para "${payload.serial_number || '—'}".`]);
  if ((existing.patrimony || '') !== (payload.patrimony || '')) events.push(['edit', 'Patrimônio atualizado', `De "${existing.patrimony || '—'}" para "${payload.patrimony || '—'}".`]);
  if ((existing.acquisition_value || null) !== (payload.acquisition_value || null)) events.push(['edit', 'Valor de aquisição atualizado', `De "${existing.acquisition_value ?? '—'}" para "${payload.acquisition_value ?? '—'}".`]);
  for (const [type, title, desc] of events) logHistory(id, type, title, desc, null, req.user);
  if (!events.length) logHistory(id, 'edit', 'Cadastro atualizado', 'Informações cadastrais revisadas sem alteração de campos-chave.', null, req.user);
  logAudit({ user: req.user, action: 'edicao', entityType: 'equipment', entityId: id, details: `${existing.code} — ${payload.name}`, ip: req.ip });

  res.json({ equipment: getEquipmentRow(db, id), message: 'Equipamento atualizado com sucesso.' });
});

router.delete('/equipment/:id', requirePerm('equipment', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const eq = requireEquipment(db, id);
  if (eq.status === 'discarded') throw httpError(409, 'Equipamento descartado já está baixado e não pode ser excluído.');
  const openMaint = db.prepare(`SELECT COUNT(*) AS n FROM maintenance WHERE equipment_id = ? AND status NOT IN ('completed','unrepairable')`).get(id).n;
  if (openMaint) throw httpError(409, 'Conclua ou cancele as manutenções abertas antes de excluir o equipamento.');
  if (db.prepare("SELECT 1 FROM disposals WHERE equipment_id = ? AND status = 'pending'").get(id)) {
    throw httpError(409, 'Resolva a solicitação de descarte pendente antes de excluir o equipamento.');
  }
  const now = nowIso();
  db.prepare('UPDATE equipment SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(now, now, req.user.id, id);
  logHistory(id, 'deleted', 'Equipamento excluído (exclusão lógica)', 'O registro foi preservado para auditoria e pode ser restaurado por um administrador.', null, req.user);
  logAudit({ user: req.user, action: 'exclusao_logica', entityType: 'equipment', entityId: id, details: `${eq.code} — ${eq.name}`, ip: req.ip });
  res.json({ message: 'Equipamento excluído com exclusão lógica. O histórico foi preservado.' });
});

router.post('/equipment/:id/restore', requirePerm('equipment', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  const eq = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
  if (!eq) throw httpError(404, 'Equipamento não encontrado.');
  if (eq.deleted_at) {
    const conflict = db.prepare(`SELECT code FROM equipment WHERE id <> ? AND deleted_at IS NULL
      AND ((serial_number = ? COLLATE NOCASE AND serial_number <> '') OR (patrimony = ? COLLATE NOCASE AND patrimony <> ''))`)
      .get(id, eq.serial_number, eq.patrimony);
    if (conflict) throw httpError(409, `Série ou patrimônio em uso no equipamento ${conflict.code}.`);
    db.prepare('UPDATE equipment SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(nowIso(), id);
    logHistory(id, 'restored', 'Equipamento restaurado', 'Registro reativado por um administrador.', null, req.user);
    logAudit({ user: req.user, action: 'restauracao', entityType: 'equipment', entityId: id, details: eq.code, ip: req.ip });
  }
  res.json({ equipment: getEquipmentRow(db, id), message: 'Equipamento restaurado.' });
});

// ---------- Histórico global ----------
router.get('/history', requirePerm('history', 'view'), (req, res) => {
  const where = [];
  const params = [];
  if (req.query.equipment_id) { where.push('h.equipment_id = ?'); params.push(Number(req.query.equipment_id)); }
  if (req.query.event_type) { where.push('h.event_type = ?'); params.push(req.query.event_type); }
  if (req.query.user_id) { where.push('h.user_id = ?'); params.push(Number(req.query.user_id)); }
  if (req.query.q) {
    const like = `%${String(req.query.q).trim()}%`;
    where.push('(e.name LIKE ? OR e.code LIKE ? OR h.title LIKE ? OR h.description LIKE ?)');
    params.push(like, like, like, like);
  }
  if (req.query.from) { where.push('date(h.created_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(h.created_at) <= date(?)'); params.push(req.query.to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { page, pageSize } = pagination(req.query, 40);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM equipment_history h JOIN equipment e ON e.id = h.equipment_id ${whereSql}`).get(...params).n;
  const items = db.prepare(`SELECT h.*, e.code AS equipment_code, e.name AS equipment_name, u.name AS user_name
      FROM equipment_history h JOIN equipment e ON e.id = h.equipment_id LEFT JOIN users u ON u.id = h.user_id
      ${whereSql} ORDER BY h.created_at DESC, h.id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize)
    .map((h) => ({ ...h, meta: safeJson(h.meta, null) }));
  const eventTypes = db.prepare(`SELECT h.event_type, COUNT(*) AS n FROM equipment_history h
      JOIN equipment e ON e.id = h.equipment_id GROUP BY h.event_type ORDER BY h.event_type`).all();
  res.json({ items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), eventTypes });
});

// ---------- QR Code ----------
router.get('/labels/equipment', requirePerm('labels', 'view'), equipmentChoices);
router.get('/equipment-choices/:module', (req, res, next) => {
  if (!['movements', 'maintenance', 'disposals'].includes(req.params.module)) return res.sendStatus(404);
  return requirePerm(req.params.module, 'create')(req, res, next);
}, equipmentChoices);

function equipmentChoices(req, res) {
  const { where, params } = parseListFilters({ room_id: req.query.room_id, q: String(req.query.q || ''), status: req.query.status });
  const ids = String(req.query.ids || '').split(',').map(Number).filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, 60);
  if (ids.length) {
    where.push(`e.id IN (${ids.map(() => '?').join(',')})`);
    params.push(...ids);
  }
  const items = db.prepare(`SELECT e.id, e.name, e.code, e.status, e.room_id, e.patrimony, e.serial_number,
      c.name AS category_name, r.name AS room_name
    FROM equipment e LEFT JOIN categories c ON c.id = e.category_id
    LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN brands b ON b.id = e.brand_id
    LEFT JOIN collaborators col ON col.id = e.collaborator_id
    WHERE ${where.join(' AND ')} ORDER BY e.name COLLATE NOCASE LIMIT ?`)
    .all(...params, req.params.module ? 8 : 200);
  res.json({ items });
}

router.get('/equipment/:id/qr', requirePerm('equipment', 'view'), sendQr);
router.get('/labels/equipment/:id/qr', requirePerm('labels', 'view'), sendQr);

async function sendQr(req, res, next) {
  try {
    const eq = requireEquipment(db, Number(req.params.id));
    const QRCode = require('qrcode');
    const url = `${req.protocol}://${req.get('host')}/#/scan/${encodeURIComponent(eq.code)}`;
    const size = Math.min(600, Math.max(120, Number(req.query.size) || 300));
    const buffer = await QRCode.toBuffer(url, { width: size, margin: 1, color: { dark: '#0b1220', light: '#ffffff' }, errorCorrectionLevel: 'M' });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (err) { next(err); }
}

router.get('/equipment/:id/qr-url', requirePerm('equipment', 'view'), (req, res) => {
  const eq = requireEquipment(db, Number(req.params.id));
  res.json({ url: `${req.protocol}://${req.get('host')}/#/scan/${encodeURIComponent(eq.code)}`, qr: `/api/equipment/${eq.id}/qr` });
});

// ---------- Anexos ----------
router.post('/equipment/:id/attachments', requirePerm('equipment', 'edit'), (req, res, next) => {
  req.equipment = requireEquipment(db, Number(req.params.id));
  next();
}, upload.array('files', 10), (req, res) => {
  const eq = req.equipment;
  const files = req.files || [];
  if (!files.length) throw httpError(422, 'Selecione ao menos um arquivo.');
  const kind = ['photo', 'damage', 'invoice', 'report', 'maintenance', 'other'].includes(req.body.kind) ? req.body.kind : 'photo';
  const ins = db.prepare(`INSERT INTO attachments (equipment_id, kind, filename, original_name, mime, size, uploaded_by, created_at)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const created = [];
  for (const f of files) {
    const id = ins.run(eq.id, kind, f.filename, f.originalname, f.mimetype, f.size, req.user.id, nowIso()).lastInsertRowid;
    created.push({ id, filename: f.filename, original_name: f.originalname, kind, mime: f.mimetype, size: f.size });
  }
  logHistory(eq.id, 'attachment', 'Documentos anexados', `${files.length} arquivo(s) anexado(s) (${kind}).`, null, req.user);
  logAudit({ user: req.user, action: 'anexo', entityType: 'equipment', entityId: eq.id, details: files.map((f) => f.originalname).join(', '), ip: req.ip });
  res.status(201).json({ attachments: created, message: `${files.length} arquivo(s) anexado(s) com sucesso.` });
});

router.delete('/attachments/:id', requirePerm('equipment', 'edit'), (req, res) => {
  const att = db.prepare('SELECT * FROM attachments WHERE id = ?').get(Number(req.params.id));
  if (!att) throw httpError(404, 'Anexo não encontrado.');
  db.prepare('DELETE FROM attachments WHERE id = ?').run(att.id);
  try { fs.unlinkSync(path.join(UPLOAD_DIR, att.filename)); } catch { /* arquivo já removido */ }
  logAudit({ user: req.user, action: 'remocao_anexo', entityType: 'equipment', entityId: att.equipment_id, details: att.original_name, ip: req.ip });
  res.json({ message: 'Anexo removido.' });
});

module.exports = router;
