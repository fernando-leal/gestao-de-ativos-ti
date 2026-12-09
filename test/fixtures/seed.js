'use strict';
const { nowIso, DEFAULT_TECH_SCHEMAS, DEFAULT_DISPOSAL_REASONS } = require('../../server/lib');
const { hashPassword } = require('../../server/auth');
const { nextEquipmentCode } = require('../../server/db');

const DAY = 86400000;
const BASE = Date.now();
const ago = (days, hours = 0) => new Date(BASE - days * DAY - hours * 3600000).toISOString();
const dateAgo = (days) => new Date(BASE - days * DAY).toISOString().slice(0, 10);

function seed(db) {
  const hasUsers = db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0;
  if (hasUsers) return false;
  const hasEquip = db.prepare('SELECT COUNT(*) AS n FROM equipment').get().n > 0;
  if (hasEquip) return false;

  const run = db.transaction(() => {
    // ---------------- Usuários ----------------
    const roleId = (key) => db.prepare('SELECT id FROM roles WHERE key = ?').get(key)?.id || null;
    const insertUser = db.prepare(`INSERT INTO users (name, email, password_hash, role, role_id, status, active, created_at, password_changed_at)
                                   VALUES (?, ?, ?, ?, ?, 'active', 1, ?, ?)`);
    insertUser.run('Administrador do Sistema', 'admin@empresa.com', hashPassword('admin123'), 'admin', roleId('admin'), ago(420), ago(420));
    insertUser.run('Pedro Almeida', 'ti@empresa.com', hashPassword('ti123'), 'ti', roleId('tecnico_ti'), ago(400), ago(400));
    insertUser.run('Consulta Auditoria', 'consulta@empresa.com', hashPassword('consulta123'), 'viewer', roleId('consulta'), ago(380), ago(380));
    const admin = { id: 1, name: 'Administrador do Sistema' };
    const tiUser = { id: 2, name: 'Pedro Almeida' };

    // ---------------- Unidades ----------------
    const insUnit = db.prepare('INSERT INTO units (name, description, active, created_at) VALUES (?, ?, 1, ?)');
    const unitMatriz = insUnit.run('Matriz – São Paulo', 'Unidade principal', ago(400)).lastInsertRowid;
    const unitCampinas = insUnit.run('Filial – Campinas', 'Unidade regional', ago(380)).lastInsertRowid;

    // ---------------- Departamentos ----------------
    const insDept = db.prepare('INSERT INTO departments (name, unit_id, active, created_at) VALUES (?, ?, 1, ?)');
    const depts = {};
    const deptDefs = [
      ['Tecnologia da Informação', unitMatriz],
      ['Administrativo', unitMatriz],
      ['Financeiro', unitMatriz],
      ['Recursos Humanos', unitMatriz],
      ['Comercial', unitMatriz],
      ['Diretoria', unitMatriz],
      ['Operações', unitCampinas],
    ];
    for (const [name, unit] of deptDefs) depts[name] = insDept.run(name, unit, ago(390)).lastInsertRowid;

    // ---------------- Salas ----------------
    const insRoom = db.prepare(`INSERT INTO rooms (name, code, unit_id, department_id, sector, floor, description, manager, notes, is_storage, active, created_at)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`);
    const rooms = {};
    const roomDefs = [
      ['Sala de TI', 'TI-01', unitMatriz, depts['Tecnologia da Informação'], 'Suporte Técnico', '2º andar', 'Sala da equipe de TI e bancada de suporte', 'Pedro Almeida', 'Acesso restrito à equipe de TI', 0],
      ['Almoxarifado', 'ALM-01', unitMatriz, depts['Administrativo'], 'Materiais', 'Térreo', 'Depósito central de materiais e equipamentos', 'Fernanda Lima', 'Equipamentos aguardando destinação', 1],
      ['Estoque de Equipamentos', 'EST-01', unitMatriz, depts['Tecnologia da Informação'], 'Estoque de TI', '2º andar', 'Estoque de equipamentos de TI prontos para uso', 'Pedro Almeida', 'Inventário mensal obrigatório', 1],
      ['Sala de Manutenção', 'MAN-01', unitMatriz, depts['Tecnologia da Informação'], 'Suporte Técnico', 'Subsolo', 'Bancada de manutenção e reparos', 'Carlos Técnico', 'Equipamentos em reparo', 1],
      ['Recepção', 'REC-01', unitMatriz, depts['Administrativo'], 'Atendimento', 'Térreo', 'Recepção da unidade matriz', 'Fernanda Lima', '', 0],
      ['Sala Administrativa', 'ADM-01', unitMatriz, depts['Administrativo'], 'Administração', '1º andar', 'Sala da equipe administrativa', 'Fernanda Lima', '', 0],
      ['Sala de Reuniões', 'REU-01', unitMatriz, depts['Diretoria'], 'Reuniões', '3º andar', 'Sala de reuniões principal', 'Juliana Rocha', 'Projetor e TV disponíveis', 0],
      ['Financeiro', 'FIN-01', unitMatriz, depts['Financeiro'], 'Contabilidade', '1º andar', 'Sala do departamento financeiro', 'Maria Oliveira', '', 0],
      ['Recursos Humanos', 'RH-01', unitMatriz, depts['Recursos Humanos'], 'Pessoas', '1º andar', 'Sala do RH', 'Ana Costa', '', 0],
      ['Comercial', 'COM-01', unitMatriz, depts['Comercial'], 'Vendas', '3º andar', 'Sala da equipe comercial', 'Carlos Souza', '', 0],
      ['Sala de TI – Campinas', 'TI-CPS', unitCampinas, depts['Operações'], 'Suporte Técnico', '1º andar', 'Sala de TI da filial Campinas', 'Rafael Martins', '', 0],
      ['Operações – Campinas', 'OPS-CPS', unitCampinas, depts['Operações'], 'Logística', 'Térreo', 'Sala de operações da filial', 'Rafael Martins', '', 0],
    ];
    for (const [name, code, unit, dept, sector, floor, desc, manager, notes, storage] of roomDefs) {
      rooms[name] = insRoom.run(name, code, unit, dept, sector, floor, desc, manager, notes, storage, ago(395)).lastInsertRowid;
    }

    // ---------------- Categorias ----------------
    const insCat = db.prepare('INSERT INTO categories (name, icon, technical_schema, sort, active, created_at) VALUES (?, ?, ?, ?, 1, ?)');
    const cats = {};
    const catDefs = [
      ['Desktop', 'monitor', DEFAULT_TECH_SCHEMAS.desktop, 1],
      ['Notebook', 'laptop', DEFAULT_TECH_SCHEMAS.notebook, 2],
      ['Monitor', 'display', DEFAULT_TECH_SCHEMAS.monitor, 3],
      ['Celular', 'phone', DEFAULT_TECH_SCHEMAS.celular, 4],
      ['Tablet', 'tablet', DEFAULT_TECH_SCHEMAS.tablet, 5],
      ['Teclado', 'keyboard', DEFAULT_TECH_SCHEMAS.teclado, 6],
      ['Mouse', 'mouse', DEFAULT_TECH_SCHEMAS.mouse, 7],
      ['Headset', 'headset', DEFAULT_TECH_SCHEMAS.headset, 8],
      ['Impressora', 'printer', DEFAULT_TECH_SCHEMAS.impressora, 9],
      ['Outros Periféricos', 'box', DEFAULT_TECH_SCHEMAS.outros, 10],
    ];
    for (const [name, icon, schema, sort] of catDefs) {
      cats[name] = insCat.run(name, icon, JSON.stringify(schema), sort, ago(400)).lastInsertRowid;
    }

    const insSub = db.prepare('INSERT INTO subcategories (category_id, name, active) VALUES (?, ?, 1)');
    const subs = {};
    const subDefs = {
      Desktop: ['Corporativo', 'Workstation', 'All-in-One'],
      Notebook: ['Corporativo', 'Ultrafino', 'Workstation'],
      Monitor: ['LED', 'IPS', 'Ultrawide'],
      Celular: ['Android', 'iOS'],
      Tablet: ['Android', 'iPadOS'],
      Teclado: ['Membrana', 'Mecânico', 'Sem fio'],
      Mouse: ['Óptico', 'Sem fio'],
      Headset: ['Com fio', 'Bluetooth'],
      Impressora: ['Laser', 'Jato de tinta', 'Térmica'],
      'Outros Periféricos': ['Webcam', 'Dock Station', 'Adaptador'],
    };
    for (const [cat, list] of Object.entries(subDefs)) {
      subs[cat] = {};
      for (const name of list) subs[cat][name] = insSub.run(cats[cat], name).lastInsertRowid;
    }

    const insBrand = db.prepare('INSERT INTO brands (name, active, created_at) VALUES (?, 1, ?)');
    const brands = {};
    for (const name of ['Dell', 'Lenovo', 'HP', 'LG', 'Samsung', 'Apple', 'Logitech', 'Acer', 'Asus', 'Positivo', 'Multilaser', 'Intelbras', 'Epson', 'JBL', 'Kingston']) {
      brands[name] = insBrand.run(name, ago(400)).lastInsertRowid;
    }

    // ---------------- Colaboradores ----------------
    const insCollab = db.prepare(`INSERT INTO collaborators (name, registration, email, unit_id, department_id, sector, position, room_id, extension, phone, active, notes, is_demo, created_at)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?)`);
    const collabs = {};
    const collabDefs = [
      ['João Silva', 'MAT-1001', 'joao.silva@empresa.com', unitMatriz, depts['Tecnologia da Informação'], 'Suporte Técnico', 'Analista de Suporte', rooms['Sala de TI'], '2201', '(11) 98888-1001', 'Colaborador de demonstração'],
      ['Maria Oliveira', 'MAT-1002', 'maria.oliveira@empresa.com', unitMatriz, depts['Financeiro'], 'Contabilidade', 'Analista Financeiro', rooms.Financeiro, '3102', '(11) 98888-1002', 'Colaboradora de demonstração'],
      ['Carlos Souza', 'MAT-1003', 'carlos.souza@empresa.com', unitMatriz, depts.Comercial, 'Vendas', 'Gerente Comercial', rooms.Comercial, '4101', '(11) 98888-1003', 'Colaborador de demonstração'],
      ['Ana Costa', 'MAT-1004', 'ana.costa@empresa.com', unitMatriz, depts['Recursos Humanos'], 'Pessoas', 'Analista de RH', rooms['Recursos Humanos'], '3301', '(11) 98888-1004', 'Colaboradora de demonstração'],
      ['Pedro Almeida', 'MAT-1005', 'pedro.almeida@empresa.com', unitMatriz, depts['Tecnologia da Informação'], 'Infraestrutura', 'Coordenador de TI', rooms['Sala de TI'], '2200', '(11) 98888-1005', 'Colaborador de demonstração'],
      ['Fernanda Lima', 'MAT-1006', 'fernanda.lima@empresa.com', unitMatriz, depts.Administrativo, 'Administração', 'Assistente Administrativo', rooms['Sala Administrativa'], '3001', '(11) 98888-1006', 'Colaboradora de demonstração'],
      ['Rafael Martins', 'MAT-1007', 'rafael.martins@empresa.com', unitCampinas, depts['Operações'], 'Logística', 'Supervisor de Operações', rooms['Operações – Campinas'], '5101', '(19) 98888-1007', 'Colaborador de demonstração'],
      ['Juliana Rocha', 'MAT-1008', 'juliana.rocha@empresa.com', unitMatriz, depts.Diretoria, 'Direção', 'Diretora Executiva', rooms['Sala de Reuniões'], '1001', '(11) 98888-1008', 'Colaboradora de demonstração'],
    ];
    for (const c of collabDefs) {
      collabs[c[0]] = insCollab.run(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], ago(300)).lastInsertRowid;
    }

    // ---------------- Equipamentos ----------------
    const insEq = db.prepare(`INSERT INTO equipment
      (code, name, category_id, subcategory_id, brand_id, model, serial_number, patrimony, extra_code,
       acquisition_date, invoice_number, acquisition_value, supplier, specs, custom_fields, condition,
       condition_notes, status, unit_id, department_id, room_id, cabinet, location_notes,
       collaborator_id, delivery_date, delivered_by, notes, is_demo, created_by, updated_by, created_at, updated_at, disposed_at)
      VALUES (@code, @name, @category_id, @subcategory_id, @brand_id, @model, @serial_number, @patrimony, @extra_code,
       @acquisition_date, @invoice_number, @acquisition_value, @supplier, @specs, '[]', @condition,
       @condition_notes, @status, @unit_id, @department_id, @room_id, @cabinet, @location_notes,
       @collaborator_id, @delivery_date, @delivered_by, @notes, 1, 1, 1, @created_at, @updated_at, @disposed_at)`);

    const equipment = {};
    const addEq = (key, d) => {
      const room = d.room ? db.prepare('SELECT * FROM rooms WHERE id = ?').get(d.room) : null;
      const id = insEq.run({
        code: nextEquipmentCode(),
        name: d.name,
        category_id: cats[d.category],
        subcategory_id: d.sub ? subs[d.category][d.sub] : null,
        brand_id: brands[d.brand] || null,
        model: d.model || null,
        serial_number: d.serial || null,
        patrimony: d.patrimony || null,
        extra_code: d.extra || null,
        acquisition_date: d.acq || null,
        invoice_number: d.invoice || null,
        acquisition_value: d.value ?? null,
        supplier: d.supplier || null,
        specs: JSON.stringify(d.specs || {}),
        condition: d.condition,
        condition_notes: d.condition_notes || null,
        status: d.status,
        unit_id: room ? room.unit_id : (d.unit || null),
        department_id: room ? room.department_id : (d.dept || null),
        room_id: d.room || null,
        cabinet: d.cabinet || null,
        location_notes: d.location_notes || null,
        collaborator_id: d.collab || null,
        delivery_date: d.delivery || null,
        delivered_by: d.delivered_by || null,
        notes: d.notes || null,
        created_at: d.created_at || ago(30),
        updated_at: d.updated_at || d.created_at || ago(30),
        disposed_at: d.disposed_at || null,
      }).lastInsertRowid;
      equipment[key] = id;
      db.prepare(`INSERT INTO equipment_history (equipment_id, event_type, title, description, meta, user_id, created_at)
                  VALUES (?, 'created', 'Equipamento cadastrado', ?, ?, 1, ?)`)
        .run(id, `Código ${db.prepare('SELECT code FROM equipment WHERE id = ?').get(id).code} gerado automaticamente.`, JSON.stringify({ status: d.status }), d.created_at || ago(30));
      return id;
    };

    // Movimentação de seed com histórico
    const move = (eqId, type, { at, toRoom = null, toCollab = null, notes = '', status, condition = null, label }) => {
      const eq = db.prepare('SELECT * FROM equipment WHERE id = ?').get(eqId);
      const newStatus = status || eq.status;
      db.prepare(`INSERT INTO movements (equipment_id, type, from_room_id, to_room_id, from_collaborator_id, to_collaborator_id,
        from_status, to_status, from_condition, to_condition, notes, occurred_at, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2)`)
        .run(eqId, type, eq.room_id, toRoom, eq.collaborator_id, toCollab, eq.status, newStatus, eq.condition, condition || eq.condition, notes, at);
      db.prepare(`UPDATE equipment SET status = ?, room_id = ?, collaborator_id = ?, delivery_date = ?, updated_at = ?
                  WHERE id = ?`)
        .run(newStatus, toRoom, toCollab, toCollab ? at.slice(0, 10) : null, at, eqId);
      db.prepare(`INSERT INTO equipment_history (equipment_id, event_type, title, description, meta, user_id, created_at)
                  VALUES (?, ?, ?, ?, ?, 2, ?)`)
        .run(eqId, `movement:${type}`, label, notes || null, JSON.stringify({ type, toRoom, toCollab }), at);
    };

    const eq1 = addEq('desktopDell', {
      name: 'Desktop Dell OptiPlex 7090', category: 'Desktop', sub: 'Corporativo', brand: 'Dell', model: 'OptiPlex 7090',
      serial: 'SN-DL-7090-001', patrimony: '202300101', acq: '2023-03-10', value: 5200, supplier: 'Dell Brasil', invoice: 'NF-10231',
      specs: { processor: 'Intel Core i5-10500', ram: '16 GB DDR4', storage: '512 GB', storage_type: 'SSD', gpu: 'Intel UHD 630', os: 'Windows 11 Pro', mac: 'A4:BB:6D:11:22:01' },
      condition: 'good', status: 'available', room: rooms['Sala de TI'], cabinet: 'Prateleira A1',
      notes: 'Equipamento de demonstração', created_at: ago(400),
    });
    const eq2 = addEq('notebookLenovo', {
      name: 'Notebook Lenovo ThinkPad E14', category: 'Notebook', sub: 'Corporativo', brand: 'Lenovo', model: 'ThinkPad E14 Gen 4',
      serial: 'SN-LN-E14-002', patrimony: '202300102', acq: '2023-05-22', value: 6800, supplier: 'Lenovo Brasil', invoice: 'NF-10444',
      specs: { processor: 'Intel Core i7-1165G7', ram: '16 GB', storage: '512 GB', storage_type: 'NVMe', gpu: 'Intel Iris Xe', os: 'Windows 11 Pro', mac: 'A4:BB:6D:11:22:02', screen: '14"' },
      condition: 'excellent', status: 'in_use', room: rooms['Sala de TI'], collab: collabs['João Silva'], delivery: dateAgo(90), delivered_by: 'Pedro Almeida',
      notes: 'Equipamento de demonstração', created_at: ago(360), updated_at: ago(90),
    });
    const eq3 = addEq('monitorLG', {
      name: 'Monitor LG 24MK430H', category: 'Monitor', sub: 'LED', brand: 'LG', model: '24MK430H',
      serial: 'SN-LG-24-003', patrimony: '202300103', acq: '2023-02-15', value: 950, supplier: 'Magazine Luiza',
      specs: { size_in: '24', resolution: '1920 x 1080', connection: 'HDMI', panel: 'IPS' },
      condition: 'good', status: 'available', room: rooms.Almoxarifado, cabinet: 'B2',
      notes: 'Equipamento de demonstração', created_at: ago(350),
    });
    const eq4 = addEq('celSamsung', {
      name: 'Celular Samsung Galaxy A54', category: 'Celular', sub: 'Android', brand: 'Samsung', model: 'Galaxy A54 5G',
      serial: 'SN-SM-A54-004', patrimony: '202300104', acq: '2023-08-01', value: 2100, supplier: 'Samsung Store', invoice: 'NF-10999',
      specs: { imei: '356789012345678', storage: '128 GB', ram: '6 GB', phone: '(11) 97777-0044', carrier: 'Vivo' },
      condition: 'regular', status: 'maintenance', room: rooms['Sala de Manutenção'],
      condition_notes: 'Tela com trinca no canto inferior direito e bateria com autonomia reduzida.', notes: 'Equipamento de demonstração', created_at: ago(300), updated_at: ago(20),
    });
    const eq5 = addEq('tecladoLogi', {
      name: 'Teclado Logitech K120', category: 'Teclado', sub: 'Membrana', brand: 'Logitech', model: 'K120',
      serial: 'SN-LG-K120-005', acq: '2026-10-20', value: 79.9, supplier: 'Kabum',
      specs: { connection: 'USB', layout: 'ABNT2', features: 'Teclado ABNT2 com fio, resistente a respingos.' },
      condition: 'new', status: 'available', room: rooms['Estoque de Equipamentos'], cabinet: 'Caixa 03',
      notes: 'Equipamento de demonstração', created_at: ago(25),
    });
    const eq6 = addEq('mouseDell', {
      name: 'Mouse Dell MS116', category: 'Mouse', sub: 'Óptico', brand: 'Dell', model: 'MS116',
      serial: 'SN-DL-MS116-006', acq: '2023-03-10', value: 59.9, supplier: 'Dell Brasil',
      specs: { connection: 'USB', features: 'Mouse óptico 1000 DPI, com fio.' },
      condition: 'good', status: 'available', room: rooms['Sala de TI'], cabinet: 'Gaveta 2',
      notes: 'Equipamento de demonstração', created_at: ago(340),
    });
    const eq7 = addEq('notebookHP', {
      name: 'Notebook HP EliteBook 840 G5', category: 'Notebook', sub: 'Corporativo', brand: 'HP', model: 'EliteBook 840 G5',
      serial: 'SN-HP-840-007', patrimony: '201900207', acq: '2019-04-18', value: 7400, supplier: 'HP Brasil',
      specs: { processor: 'Intel Core i5-8250U', ram: '8 GB', storage: '256 GB', storage_type: 'SSD', gpu: 'Intel UHD 620', os: 'Windows 10 Pro', mac: 'A4:BB:6D:11:22:07' },
      condition: 'bad', status: 'awaiting_disposal', room: rooms.Almoxarifado, cabinet: 'Prateleira D',
      condition_notes: 'Não liga. Placa-mãe com oxidação e carcaça trincada.', notes: 'Equipamento de demonstração', created_at: ago(1200), updated_at: ago(10),
    });
    const eq8 = addEq('desktopAcer', {
      name: 'Desktop Acer Veriton X2660G', category: 'Desktop', sub: 'Corporativo', brand: 'Acer', model: 'Veriton X2660G',
      serial: 'SN-AC-X2660-008', patrimony: '202600108', acq: '2026-11-05', value: 4300, supplier: 'Acer Brasil', invoice: 'NF-12001',
      specs: { processor: 'Intel Core i5-9400', ram: '8 GB DDR4', storage: '1 TB', storage_type: 'HD', gpu: 'Intel UHD 630', os: 'Windows 11 Pro', mac: 'A4:BB:6D:11:22:08' },
      condition: 'new', status: 'available', room: rooms['Estoque de Equipamentos'], cabinet: 'Prateleira C1',
      notes: 'Equipamento de demonstração', created_at: ago(12),
    });
    const eq9 = addEq('monitorDell', {
      name: 'Monitor Dell P2419H', category: 'Monitor', sub: 'IPS', brand: 'Dell', model: 'P2419H',
      serial: 'SN-DL-P24-009', patrimony: '202200109', acq: '2022-06-10', value: 1250, supplier: 'Dell Brasil',
      specs: { size_in: '24', resolution: '1920 x 1080', connection: 'HDMI + DisplayPort', panel: 'IPS' },
      condition: 'excellent', status: 'in_use', room: rooms.Financeiro, collab: collabs['Maria Oliveira'], delivery: dateAgo(200), delivered_by: 'Pedro Almeida',
      notes: 'Equipamento de demonstração', created_at: ago(600), updated_at: ago(200),
    });
    const eq10 = addEq('impressoraHP', {
      name: 'Impressora HP LaserJet Pro M404dn', category: 'Impressora', sub: 'Laser', brand: 'HP', model: 'LaserJet Pro M404dn',
      serial: 'SN-HP-M404-010', patrimony: '202100110', acq: '2021-09-12', value: 2800, supplier: 'HP Brasil',
      specs: { connection: 'USB + Rede', technology: 'Laser', color: 'Não', features: 'Duplex automático, 40 ppm.' },
      condition: 'good', status: 'in_use', room: rooms.Recepção, collab: collabs['Fernanda Lima'], delivery: dateAgo(300), delivered_by: 'Pedro Almeida',
      notes: 'Equipamento de demonstração', created_at: ago(750), updated_at: ago(300),
    });
    const eq11 = addEq('headsetJBL', {
      name: 'Headset JBL Quantum 100', category: 'Headset', sub: 'Com fio', brand: 'JBL', model: 'Quantum 100',
      serial: 'SN-JBL-Q100-011', acq: '2024-02-18', value: 299, supplier: 'Fast Shop',
      specs: { connection: 'P2 3.5mm', features: 'Headset com microfone destacável.' },
      condition: 'excellent', status: 'borrowed', room: rooms.Comercial, collab: collabs['Carlos Souza'], delivery: dateAgo(30), delivered_by: 'Pedro Almeida',
      notes: 'Empréstimo para gravação de treinamento. Equipamento de demonstração.', created_at: ago(280), updated_at: ago(30),
    });
    const eq12 = addEq('tabletSamsung', {
      name: 'Tablet Samsung Galaxy Tab A8', category: 'Tablet', sub: 'Android', brand: 'Samsung', model: 'Galaxy Tab A8',
      serial: 'SN-SM-TABA8-012', patrimony: '202300112', acq: '2023-07-20', value: 1800, supplier: 'Samsung Store',
      specs: { storage: '64 GB', ram: '4 GB', screen: '10,5"', connection: 'Wi-Fi' },
      condition: 'good', status: 'in_use', room: rooms['Recursos Humanos'], collab: collabs['Ana Costa'], delivery: dateAgo(150), delivered_by: 'Pedro Almeida',
      notes: 'Equipamento de demonstração', created_at: ago(500), updated_at: ago(150),
    });
    const eq13 = addEq('celiPhone', {
      name: 'Celular Apple iPhone 12', category: 'Celular', sub: 'iOS', brand: 'Apple', model: 'iPhone 12 128GB',
      serial: 'SN-AP-IP12-013', patrimony: '202200113', acq: '2022-11-03', value: 5200, supplier: 'iPlace',
      specs: { imei: '352099001761481', storage: '128 GB', ram: '4 GB', phone: '(11) 96666-0013', carrier: 'Claro' },
      condition: 'excellent', status: 'in_use', room: rooms['Sala de Reuniões'], collab: collabs['Juliana Rocha'], delivery: dateAgo(400), delivered_by: 'Pedro Almeida',
      notes: 'Equipamento de demonstração', created_at: ago(700), updated_at: ago(400),
    });
    const eq14 = addEq('notebookDellLat', {
      name: 'Notebook Dell Latitude 3420', category: 'Notebook', sub: 'Corporativo', brand: 'Dell', model: 'Latitude 3420',
      serial: 'SN-DL-3420-014', patrimony: '202200114', acq: '2022-04-25', value: 5600, supplier: 'Dell Brasil',
      specs: { processor: 'Intel Core i5-1135G7', ram: '8 GB', storage: '256 GB', storage_type: 'SSD', gpu: 'Intel Iris Xe', os: 'Windows 11 Pro', mac: 'A4:BB:6D:11:22:14', screen: '14"' },
      condition: 'good', status: 'available', room: rooms.Almoxarifado, cabinet: 'Prateleira A3',
      notes: 'Equipamento de demonstração. Sem uso há mais de 120 dias.', created_at: ago(500), updated_at: ago(140),
    });
    const eq15 = addEq('mouseLogi', {
      name: 'Mouse Logitech M170', category: 'Mouse', sub: 'Sem fio', brand: 'Logitech', model: 'M170',
      serial: 'SN-LG-M170-015', acq: '2024-05-10', value: 69.9, supplier: 'Kabum',
      specs: { connection: 'Wireless 2.4GHz', features: 'Mouse sem fio com receptor USB.' },
      condition: 'regular', status: 'in_use', room: rooms['Sala de TI'], collab: collabs['Pedro Almeida'], delivery: dateAgo(210), delivered_by: 'Administrador do Sistema',
      condition_notes: 'Scroll com ruído e pequeno desgaste na pintura.', notes: 'Equipamento de demonstração', created_at: ago(210), updated_at: ago(210),
    });
    const eq16 = addEq('tecladoMulti', {
      name: 'Teclado Multilaser TC193', category: 'Teclado', sub: 'Membrana', brand: 'Multilaser', model: 'TC193',
      serial: 'SN-ML-TC193-016', acq: '2020-02-10', value: 45, supplier: 'Multilaser',
      specs: { connection: 'USB', layout: 'ABNT2', features: 'Teclado básico.' },
      condition: 'damaged', status: 'awaiting_disposal', room: rooms['Estoque de Equipamentos'],
      condition_notes: 'Teclas quebradas e cabo rompido.', notes: 'Equipamento de demonstração', created_at: ago(900), updated_at: ago(5),
    });
    const eq17 = addEq('monitorSamsung', {
      name: 'Monitor Samsung S22F350', category: 'Monitor', sub: 'LED', brand: 'Samsung', model: 'S22F350',
      serial: 'SN-SM-S22-017', acq: '2021-08-30', value: 700, supplier: 'Samsung Store',
      specs: { size_in: '21,5', resolution: '1920 x 1080', connection: 'HDMI', panel: 'TN' },
      condition: 'regular', status: 'available', room: rooms['Sala de TI – Campinas'], cabinet: 'Armário 1',
      condition_notes: 'Base com riscos e brilho levemente reduzido.', notes: 'Equipamento de demonstração', created_at: ago(480), updated_at: ago(95),
    });
    const eq18 = addEq('desktopLenovo', {
      name: 'Desktop Lenovo ThinkCentre M720', category: 'Desktop', sub: 'Corporativo', brand: 'Lenovo', model: 'ThinkCentre M720q',
      serial: 'SN-LN-M720-018', patrimony: '202100118', acq: '2021-03-15', value: 3900, supplier: 'Lenovo Brasil',
      specs: { processor: 'Intel Core i5-8400T', ram: '8 GB', storage: '256 GB', storage_type: 'SSD', gpu: 'Intel UHD 630', os: 'Windows 11 Pro', mac: 'A4:BB:6D:11:22:18' },
      condition: 'good', status: 'maintenance', room: rooms['Sala de Manutenção'],
      condition_notes: 'Não liga após oscilação de energia. Fonte suspeita.', notes: 'Equipamento de demonstração', created_at: ago(800), updated_at: ago(12),
    });
    const eq19 = addEq('notebookPositivo', {
      name: 'Notebook Positivo Motion Q464C', category: 'Notebook', sub: 'Corporativo', brand: 'Positivo', model: 'Motion Q464C',
      serial: 'SN-PO-Q464-019', acq: '2021-01-20', value: 3200, supplier: 'Positivo Tecnologia',
      specs: { processor: 'Intel Celeron N4020', ram: '4 GB', storage: '128 GB', storage_type: 'SSD', gpu: 'Intel UHD 600', os: 'Windows 11 Home', mac: 'A4:BB:6D:11:22:19', screen: '14"' },
      condition: 'regular', status: 'available', room: rooms['Estoque de Equipamentos'], cabinet: 'Prateleira B',
      condition_notes: 'Carcaça com riscos e dobradiça esquerda folgada.', notes: 'Equipamento de demonstração. Parado há mais de 180 dias.', created_at: ago(300), updated_at: ago(200),
    });
    const eq20 = addEq('headsetLogi', {
      name: 'Headset Logitech H390', category: 'Headset', sub: 'Com fio', brand: 'Logitech', model: 'H390',
      serial: 'SN-LG-H390-020', acq: '2024-01-08', value: 249, supplier: 'Kabum',
      specs: { connection: 'USB', features: 'Headset USB com microfone com cancelamento de ruído.' },
      condition: 'good', status: 'available', room: rooms.Almoxarifado, cabinet: 'Caixa 05',
      notes: 'Equipamento de demonstração', created_at: ago(60),
    });
    const eq21 = addEq('impressoraEpson', {
      name: 'Impressora Epson EcoTank L3250', category: 'Impressora', sub: 'Jato de tinta', brand: 'Epson', model: 'EcoTank L3250',
      serial: 'SN-EP-L3250-021', patrimony: '202400121', acq: '2024-03-12', value: 1500, supplier: 'Epson Brasil',
      specs: { connection: 'Wi-Fi', technology: 'Jato de tinta', color: 'Sim', features: 'Tanque de tinta, impressão e cópia colorida.' },
      condition: 'excellent', status: 'in_use', room: rooms.Financeiro, collab: collabs['Maria Oliveira'], delivery: dateAgo(120), delivered_by: 'Pedro Almeida',
      notes: 'Equipamento de demonstração', created_at: ago(250), updated_at: ago(120),
    });
    const eq22 = addEq('tabletApple', {
      name: 'Tablet Apple iPad 9ª geração', category: 'Tablet', sub: 'iPadOS', brand: 'Apple', model: 'iPad 9 64GB',
      serial: 'SN-AP-IPAD9-022', patrimony: '202600122', acq: '2026-09-15', value: 3400, supplier: 'iPlace', invoice: 'NF-11888',
      specs: { storage: '64 GB', ram: '3 GB', screen: '10,2"', connection: 'Wi-Fi' },
      condition: 'new', status: 'available', room: rooms['Estoque de Equipamentos'], cabinet: 'Gaveta 1',
      notes: 'Equipamento de demonstração', created_at: ago(40),
    });
    const eq23 = addEq('desktopPositivo', {
      name: 'Desktop Positivo Master D320', category: 'Desktop', sub: 'Corporativo', brand: 'Positivo', model: 'Master D320',
      serial: 'SN-PO-D320-023', patrimony: '201700223', acq: '2017-05-10', value: 2600, supplier: 'Positivo Tecnologia',
      specs: { processor: 'Intel Core i3-7100', ram: '4 GB', storage: '500 GB', storage_type: 'HD', gpu: 'Intel HD 630', os: 'Windows 10 Pro', mac: 'A4:BB:6D:11:22:23' },
      condition: 'damaged', status: 'discarded', room: null,
      condition_notes: 'Equipamento não liga, com corrosão na placa-mãe.', notes: 'Baixado em processo de descarte aprovado. Equipamento de demonstração.',
      created_at: ago(1400), updated_at: ago(45), disposed_at: ago(45),
    });

    // ---------------- Movimentações de demonstração ----------------
    move(eq2, 'delivery', { at: ago(90, 3), toRoom: rooms['Sala de TI'], toCollab: collabs['João Silva'], status: 'in_use', label: 'Entrega para colaborador', notes: 'Notebook entregue para uso no suporte técnico.' });
    move(eq9, 'delivery', { at: ago(200, 2), toRoom: rooms.Financeiro, toCollab: collabs['Maria Oliveira'], status: 'in_use', label: 'Entrega para colaborador', notes: 'Monitor para estação de trabalho.' });
    move(eq10, 'delivery', { at: ago(300, 5), toRoom: rooms.Recepção, toCollab: collabs['Fernanda Lima'], status: 'in_use', label: 'Entrega para colaborador', notes: 'Impressora instalada na recepção.' });
    move(eq12, 'delivery', { at: ago(150, 4), toRoom: rooms['Recursos Humanos'], toCollab: collabs['Ana Costa'], status: 'in_use', label: 'Entrega para colaborador', notes: 'Tablet para entrevistas.' });
    move(eq13, 'delivery', { at: ago(400, 6), toRoom: rooms['Sala de Reuniões'], toCollab: collabs['Juliana Rocha'], status: 'in_use', label: 'Entrega para colaborador', notes: 'Aparelho corporativo da diretoria.' });
    move(eq15, 'delivery', { at: ago(210, 1), toRoom: rooms['Sala de TI'], toCollab: collabs['Pedro Almeida'], status: 'in_use', condition: 'regular', label: 'Entrega para colaborador', notes: 'Uso diário em suporte.' });
    move(eq21, 'delivery', { at: ago(120, 2), toRoom: rooms.Financeiro, toCollab: collabs['Maria Oliveira'], status: 'in_use', label: 'Entrega para colaborador', notes: 'Impressora do financeiro.' });
    move(eq11, 'loan', { at: ago(30, 2), toRoom: rooms.Comercial, toCollab: collabs['Carlos Souza'], status: 'borrowed', label: 'Empréstimo temporário', notes: 'Empréstimo para gravação de treinamento (30 dias).' });
    move(eq1, 'transfer', { at: ago(250, 2), toRoom: rooms['Sala de TI'], status: 'available', label: 'Transferência entre salas', notes: 'Equipamento remanejado para a sala de TI.' });
    move(eq14, 'transfer', { at: ago(170, 3), toRoom: rooms.Almoxarifado, status: 'available', label: 'Transferência entre salas', notes: 'Devolvido ao almoxarifado após troca de equipamento.' });
    move(eq19, 'transfer', { at: ago(200, 1), toRoom: rooms['Estoque de Equipamentos'], status: 'available', label: 'Transferência entre salas', notes: 'Equipamento sem uso enviado ao estoque.' });
    move(eq3, 'transfer', { at: ago(80, 2), toRoom: rooms.Almoxarifado, status: 'available', label: 'Transferência entre salas', notes: 'Monitor reservado para reposição.' });
    move(eq17, 'transfer_department', { at: ago(95, 3), toRoom: rooms['Sala de TI – Campinas'], status: 'available', label: 'Transferência entre departamentos', notes: 'Transferido para a filial de Campinas.' });

    // Envios para manutenção
    move(eq4, 'maintenance_send', { at: ago(20, 2), toRoom: rooms['Sala de Manutenção'], status: 'maintenance', label: 'Envio para manutenção', notes: 'Tela trincada, orçamento em avaliação.' });
    move(eq18, 'maintenance_send', { at: ago(12, 4), toRoom: rooms['Sala de Manutenção'], status: 'maintenance', label: 'Envio para manutenção', notes: 'Fonte queimada, aguardando peça.' });
    move(eq7, 'maintenance_send', { at: ago(70, 2), toRoom: rooms['Sala de Manutenção'], status: 'maintenance', condition: 'bad', label: 'Envio para manutenção', notes: 'Diagnóstico de placa-mãe.' });
    move(eq7, 'maintenance_return', { at: ago(55, 1), toRoom: rooms.Almoxarifado, status: 'available', condition: 'bad', label: 'Retorno da manutenção', notes: 'Reparo inviável. Encaminhado para avaliação de descarte.' });
    move(eq7, 'disposal_send', { at: ago(10, 2), toRoom: rooms.Almoxarifado, status: 'awaiting_disposal', label: 'Encaminhamento para descarte', notes: 'Aguardando aprovação da diretoria.' });
    move(eq16, 'disposal_send', { at: ago(5, 3), toRoom: rooms['Estoque de Equipamentos'], status: 'awaiting_disposal', label: 'Encaminhamento para descarte', notes: 'Teclado sem conserto.' });
    move(eq23, 'disposal_send', { at: ago(45, 2), toRoom: null, status: 'discarded', label: 'Encaminhamento para descarte', notes: 'Baixa patrimonial aprovada.' });

    // ---------------- Manutenções ----------------
    const insMaint = db.prepare(`INSERT INTO maintenance (equipment_id, type, defect, opened_at, technician, company, estimated_cost, final_cost,
      completed_at, diagnosis, solution, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2, ?, ?)`);
    insMaint.run(eq4, 'Corretiva', 'Tela trincada e bateria com baixa autonomia.', ago(20, 2), 'Carlos Técnico', 'Assistec Reparos', 450, null, null,
      'Display precisa ser substituído; bateria com 68% de saúde.', null, 'in_progress', ago(20, 2), ago(20, 2));
    insMaint.run(eq18, 'Corretiva', 'Não liga após queda de energia.', ago(12, 4), 'Carlos Técnico', 'Lenovo Care', 380, null, null,
      'Fonte de alimentação queimada.', null, 'awaiting_parts', ago(12, 4), ago(12, 4));
    insMaint.run(eq7, 'Corretiva', 'Não liga e apresenta cheiro de queimado.', ago(70, 2), 'Carlos Técnico', 'Assistec Reparos', 1200, 0, ago(55, 1),
      'Placa-mãe oxidada e curto no circuito de carga.', 'Reparo inviável. Equipamento liberado para descarte.', 'unrepairable', ago(70, 2), ago(55, 1));
    insMaint.run(eq14, 'Preventiva', 'Limpeza e revisão preventiva.', ago(65, 2), 'Carlos Técnico', 'Assistec Reparos', 80, 80, ago(62, 2),
      'Equipamento em bom estado geral.', 'Limpeza interna, troca de pasta térmica e atualização de BIOS.', 'completed', ago(65, 2), ago(62, 2));
    insMaint.run(eq23, 'Corretiva', 'Equipamento não liga.', ago(60, 2), 'Carlos Técnico', 'Assistec Reparos', 900, 0, ago(50, 2),
      'Corrosão severa na placa-mãe.', 'Sem possibilidade de reparo.', 'unrepairable', ago(60, 2), ago(50, 2));

    // ---------------- Descartes ----------------
    const insDisp = db.prepare(`INSERT INTO disposals (equipment_id, reason, condition, technical_report, evaluator, requested_at, approved_at,
      approved_by, destination, notes, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2, ?, ?)`);
    insDisp.run(eq7, 'Defeito irreparável', 'bad', 'Laudo técnico 2026/045: placa-mãe oxidada, reparo economicamente inviável.', 'Pedro Almeida', ago(10, 2), null, null, null,
      'Solicitação de baixa patrimonial pendente de aprovação.', 'pending', ago(10, 2), ago(10, 2));
    insDisp.run(eq16, 'Dano físico', 'damaged', 'Teclas quebradas e cabo rompido. Custo de reparo superior ao valor do equipamento.', 'Pedro Almeida', ago(5, 3), null, null, null,
      'Aguardando aprovação.', 'pending', ago(5, 3), ago(5, 3));
    insDisp.run(eq23, 'Obsolescência', 'damaged', 'Laudo técnico 2026/012: corrosão na placa-mãe e componentes obsoletos.', 'Pedro Almeida', ago(60, 2), ago(45, 2), 'Administrador do Sistema', 'Reciclagem certificada – Descarte Verde',
      'Baixa aprovada pela diretoria. Equipamento retirado do patrimônio.', 'approved', ago(60, 2), ago(45, 2));

    // ---------------- Histórico de manutenção/descarte ----------------
    const hist = db.prepare(`INSERT INTO equipment_history (equipment_id, event_type, title, description, meta, user_id, created_at) VALUES (?, ?, ?, ?, ?, 2, ?)`);
    hist.run(eq4, 'maintenance', 'Manutenção aberta', 'Tela trincada e bateria com baixa autonomia.', null, ago(20, 2));
    hist.run(eq18, 'maintenance', 'Manutenção aberta', 'Não liga após queda de energia.', null, ago(12, 4));
    hist.run(eq7, 'disposal', 'Solicitação de descarte', 'Defeito irreparável – aguardando aprovação.', null, ago(10, 2));
    hist.run(eq16, 'disposal', 'Solicitação de descarte', 'Dano físico – aguardando aprovação.', null, ago(5, 3));
    hist.run(eq23, 'disposal', 'Descarte aprovado', 'Destino: Reciclagem certificada – Descarte Verde.', null, ago(45, 2));

    // ---------------- Inventário físico ----------------
    const sessionId = db.prepare(`INSERT INTO inventory_sessions (name, room_id, status, started_at, closed_at, created_by)
                                  VALUES (?, ?, 'closed', ?, ?, 2)`).run('Inventário Sala de TI – Novembro/2026', rooms['Sala de TI'], ago(3, 2), ago(3, 1)).lastInsertRowid;
    const insScan = db.prepare('INSERT INTO inventory_scans (session_id, equipment_id, scanned_at, user_id) VALUES (?, ?, ?, 2)');
    for (const [id, at] of [[eq1, ago(3, 2)], [eq2, ago(3, 1.8)], [eq6, ago(3, 1.5)], [eq15, ago(3, 1.2)]]) insScan.run(sessionId, id, at);
    db.prepare('UPDATE equipment SET last_inventory_at = ? WHERE id IN (?, ?, ?, ?)').run(ago(3, 1), eq1, eq2, eq6, eq15);

    // ---------------- Auditoria ----------------
    const insAudit = db.prepare(`INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details, ip, created_at)
                                 VALUES (?, ?, ?, ?, ?, ?, '127.0.0.1', ?)`);
    insAudit.run(2, 'Pedro Almeida', 'cadastro', 'equipment', eq8, 'Equipamento Desktop Acer Veriton cadastrado', ago(12, 4));
    insAudit.run(2, 'Pedro Almeida', 'movimentacao', 'equipment', eq11, 'Empréstimo temporário para Carlos Souza', ago(30, 2));
    insAudit.run(1, 'Administrador do Sistema', 'aprovacao_descarte', 'disposal', 3, 'Descarte aprovado e equipamento baixado', ago(45, 2));
    insAudit.run(2, 'Pedro Almeida', 'manutencao', 'equipment', eq18, 'Manutenção aberta', ago(12, 4));

    // ---------------- Configurações extras ----------------
    db.prepare(`UPDATE settings SET value = '24' WHERE key = 'equipment_seq'`).run();
    db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded_at', ?)`).run(nowIso());
  });

  run();
  return true;
}

module.exports = { seed };
