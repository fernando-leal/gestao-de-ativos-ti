'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { cp, mkdtemp, readFile, readdir, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const XLSX = require('xlsx');

test('Sistema de ativos em SQLite isolado', { timeout: 60000 }, async (t) => {
  const root = path.resolve(__dirname, '..');
  const fixture = await mkdtemp(path.join(tmpdir(), 'inventario-qa-'));
  const dataDir = path.join(fixture, 'data');
  const env = { ...process.env, PORT: '0', HOST: '127.0.0.1', NODE_ENV: 'test', DB_PATH: '',
    DATA_DIR: dataDir, UPLOAD_DIR: path.join(fixture, 'uploads'), NODE_PATH: path.join(root, 'node_modules') };
  await cp(path.join(root, 'server'), path.join(fixture, 'server'), { recursive: true });
  await cp(path.join(root, 'docs'), path.join(fixture, 'docs'), { recursive: true });
  await cp(path.join(root, 'test', 'fixtures'), path.join(fixture, 'test', 'fixtures'), { recursive: true });
  execFileSync(process.execPath, ['-e', `
    const { db } = require('./server/db');
    const { createAdministrator } = require('./server/setup');
    const assert = require('node:assert/strict');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
    const password = 'SenhaDeTeste#2026';
    const input = { name: 'Administrador QA', email: 'qa-admin@example.test', password, confirmPassword: password };
    assert.throws(() => createAdministrator.immediate({ ...input, confirmPassword: 'outra' }), /não coincidem/);
    createAdministrator.immediate(input);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
    assert.throws(() => createAdministrator.immediate(input), /já possui usuários/);
    db.prepare('DELETE FROM audit_logs').run();
    db.prepare('DELETE FROM users').run();
    db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('users', 'audit_logs')").run();
    require('./test/fixtures/seed').seed(db);
    db.close();
  `], { cwd: fixture, env });
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: fixture,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stopped = once(server, 'close');
  t.after(async () => {
    server.kill();
    await stopped;
    await rm(fixture, { recursive: true, force: true });
  });

  let errors = '';
  server.stderr.setEncoding('utf8').on('data', (chunk) => { errors += chunk; });
  const origin = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error(`Servidor não iniciou: ${errors}`)), 10000);
    server.once('error', (error) => { clearTimeout(timeout); reject(error); });
    server.once('exit', () => { clearTimeout(timeout); reject(new Error(errors || 'Servidor encerrou.')); });
    server.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk;
      const port = output.match(/Servidor:\s+http:\/\/localhost:(\d+)/)?.[1];
      if (port) { clearTimeout(timeout); resolve(`http://127.0.0.1:${port}`); }
    });
  });

  function client() {
    let cookie = '';
    return async (method, endpoint, body, status = 200) => {
      const headers = cookie ? { Cookie: cookie } : {};
      if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
      }
      const res = await fetch(origin + endpoint, { method, headers, body });
      const session = res.headers.get('set-cookie');
      if (session) cookie = session.split(';')[0];
      const type = res.headers.get('content-type') || '';
      const data = type.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
      const safeEndpoint = endpoint.replace(/(invite|reset)\/[A-Za-z0-9_-]+$/, '$1/[token]');
      assert.equal(res.status, status, `${method} ${safeEndpoint}: ${data.error || res.status}`);
      return data;
    };
  }

  const admin = client();
  const viewer = client();
  const anonymous = client();
  const login = (use, email, password, status) => use('POST', '/api/auth/login', { email, password }, status);
  await anonymous('GET', '/api/health');
  await anonymous('GET', '/api/equipment', undefined, 401);
  const { user: actingAdmin } = await login(admin, 'admin@empresa.com', 'admin123');
  const { user: viewerUser } = await login(viewer, 'consulta@empresa.com', 'consulta123');
  const { categories, rooms, roles, collaborators } = await admin('GET', '/api/meta');
  const help = (await viewer('GET', '/ajuda/')).toString();
  const anchors = [...help.matchAll(/href="#([^"]+)"/g)].map(([, fragment]) => decodeURIComponent(fragment));
  assert.ok(anchors.includes('inventário-físico'));
  assert.ok(anchors.every((anchor) => help.includes(`id="${anchor}"`)), 'O sumário aponta para títulos existentes.');
  assert.ok(help.includes('src="/ajuda/imagens/inventario.png"'));
  assert.equal((await viewer('GET', '/ajuda/imagens/inventario.png')).readUInt32BE(0), 0x89504e47);
  await anonymous('GET', '/ajuda/imagens/inventario.png', undefined, 401);
  const equipment = async (data) => (await admin('POST', '/api/equipment', {
    name: 'Equipamento QA', category_id: categories[0].id, condition: 'good', status: 'available', ...data,
  }, 201)).equipment;

  await t.test('Catálogos, locais, colaboradores e filtros de equipamentos', async () => {
    const { id: category } = await admin('POST', '/api/categories', { name: 'Categoria QA' }, 201);
    const { id: subcategory } = await admin('POST', `/api/categories/${category}/subcategories`, { name: 'Subcategoria QA' }, 201);
    const { id: brand } = await admin('POST', '/api/brands', { name: 'Fabricante QA' }, 201);
    await admin('PUT', `/api/categories/${category}`, { name: 'Categoria QA Atualizada' });
    const { item: unit } = await admin('POST', '/api/units', { name: 'Unidade QA' }, 201);
    const { item: dept } = await admin('POST', '/api/departments', { name: 'Departamento QA', unit_id: unit.id }, 201);
    const { item: room } = await admin('POST', '/api/rooms', { name: 'Sala QA', unit_id: unit.id, department_id: dept.id }, 201);
    await admin('GET', '/api/locations/map');
    const person = { name: 'Pessoa QA', registration: 'QA-01', room_id: room.id };
    const { item: collaborator } = await admin('POST', '/api/collaborators', person, 201);
    await admin('PUT', `/api/collaborators/${collaborator.id}`, { ...person, sector: 'TI' });
    assert.equal((await admin('GET', `/api/collaborators/${collaborator.id}`)).collaborator.sector, 'TI');
    await admin('POST', '/api/collaborators', person, 409);
    const item = await equipment({ category_id: category, subcategory_id: subcategory, brand_id: brand, room_id: room.id, serial_number: 'QA-1' });
    const filtered = await admin('GET', `/api/equipment?category_id=${category}&condition=good&status=available&room_id=${room.id}`);
    assert.deepEqual(filtered.items.map(({ id }) => id), [item.id]);
    const paged = await admin('GET', '/api/equipment?page=1.5&pageSize=3.2&sort=desconhecido');
    assert.equal(paged.page, 1);
    assert.equal(paged.items.length, 3);
    const updated = { ...item, name: 'Equipamento QA Editado' };
    assert.equal((await admin('PUT', `/api/equipment/${item.id}`, updated)).equipment.name, updated.name);
    await admin('POST', '/api/equipment', updated, 409);
    await admin('DELETE', `/api/equipment/${item.id}`);
    await admin('GET', `/api/equipment/by-code/${item.code}`, undefined, 404);
    const conflict = await equipment({ serial_number: item.serial_number });
    await admin('POST', `/api/equipment/${item.id}/restore`, undefined, 409);
    await admin('DELETE', `/api/equipment/${conflict.id}`);
    await admin('POST', `/api/equipment/${item.id}/restore`);
    await admin('GET', `/api/equipment/by-code/${item.code}`);
    await admin('DELETE', `/api/collaborators/${collaborator.id}`);
  });

  await t.test('Movimentações, anexos, QR, manutenção e descarte', async () => {
    const source = rooms[0];
    const target = rooms.find((room) => room.unit_id !== source.unit_id);
    assert.ok(target);
    const item = await equipment({ room_id: source.id });
    const wrongSource = await admin('POST', `/api/rooms/${target.id}/transfer`, { to_room_id: source.id, equipment_ids: [item.id] });
    assert.equal(wrongSource.results[0].ok, false);
    const moved = await admin('POST', '/api/movements', { equipment_id: item.id, type: 'transfer', to_room_id: target.id }, 201);
    assert.equal(moved.equipment.room_id, target.id);
    assert.equal(moved.equipment.unit_id, target.unit_id);
    assert.equal(moved.equipment.department_id, target.department_id);
    await admin('GET', `/api/movements/${moved.id}`);
    for (const [send, back] of [['delivery', 'return'], ['loan', 'loan_return']]) {
      await admin('POST', '/api/movements', { equipment_id: item.id, type: send, to_collaborator_id: collaborators[0].id }, 201);
      await admin('POST', '/api/movements', { equipment_id: item.id, type: back, to_room_id: target.id }, 201);
    }
    const files = new FormData();
    files.append('files', new Blob(['Anexo QA'], { type: 'text/plain' }), 'nota.txt');
    await admin('POST', `/api/equipment/${item.id}/attachments`, files, 201);
    const [attachment] = (await admin('GET', `/api/equipment/${item.id}`)).attachments;
    assert.equal((await admin('GET', `/uploads/${attachment.filename}`)).toString(), 'Anexo QA');
    await anonymous('GET', `/uploads/${attachment.filename}`, undefined, 401);
    await admin('DELETE', `/api/attachments/${attachment.id}`);
    await admin('GET', `/uploads/${attachment.filename}`, undefined, 404);
    assert.equal((await admin('GET', `/api/labels/equipment/${item.id}/qr`)).readUInt32BE(0), 0x89504e47);
    assert.ok((await admin('GET', `/api/labels/equipment?ids=${item.id}`)).items.some(({ id }) => id === item.id));
    await admin('POST', '/api/print/labels');
    const work = { equipment_id: item.id, type: 'Corretiva', defect: 'Teste de manutenção' };
    await admin('POST', '/api/maintenance', { ...work, room_id: -1 }, 422);
    const { item: maintenance } = await admin('POST', '/api/maintenance', work, 201);
    await admin('POST', '/api/movements', { equipment_id: item.id, type: 'transfer', to_room_id: source.id }, 409);
    await admin('POST', '/api/movements', { equipment_id: item.id, type: 'entry', to_room_id: source.id }, 409);
    await admin('POST', '/api/movements', { equipment_id: item.id, type: 'maintenance_return', to_room_id: source.id }, 409);
    await admin('PUT', `/api/maintenance/${maintenance.id}`, { ...work, status: 'completed', room_id: -1 }, 422);
    assert.equal((await admin('GET', `/api/maintenance/${maintenance.id}`)).item.status, 'open');
    await admin('PUT', `/api/maintenance/${maintenance.id}`, { ...work, status: 'completed', room_id: source.id });
    const proposal = { equipment_id: item.id, reason: 'Teste de descarte' };
    const rejected = (await admin('POST', '/api/disposals', proposal, 201)).item;
    await admin('DELETE', `/api/equipment/${item.id}`, undefined, 409);
    await viewer('PUT', `/api/disposals/${rejected.id}/approve`, { destination: 'QA' }, 403);
    await admin('PUT', `/api/disposals/${rejected.id}/reject`, { notes: 'Teste' });
    const approved = (await admin('POST', '/api/disposals', proposal, 201)).item;
    await admin('PUT', `/api/disposals/${approved.id}/approve`, { destination: 'Reciclagem QA' });
    const detail = await admin('GET', `/api/equipment/${item.id}`);
    assert.equal(detail.equipment.status, 'discarded');
    assert.ok(detail.history.some((entry) => entry.event_type === 'disposal_approved'));
  });

  await t.test('Inventário: leituras, duplicatas, divergência e histórico após transferência', async () => {
    const source = rooms[0];
    const target = rooms[1];
    const item = await equipment({ room_id: source.id });
    const other = await equipment({ room_id: target.id });
    const { item: session } = await admin('POST', '/api/inventory', { name: 'Inventário QA', room_id: source.id }, 201);
    await admin('POST', `/api/inventory/${session.id}/scan`, { code: `${origin}/#/scan/${item.code}` });
    await admin('POST', `/api/inventory/${session.id}/scan`, { code: item.code }, 409);
    assert.ok((await admin('POST', `/api/inventory/${session.id}/scan`, { code: other.code })).warning);
    await admin('POST', `/api/inventory/${session.id}/close`);
    const before = await admin('GET', `/api/inventory/${session.id}`);
    assert.equal(before.stats.unexpected, 1);
    await admin('POST', '/api/movements', { equipment_id: item.id, type: 'transfer', to_room_id: target.id }, 201);
    assert.deepEqual(await admin('GET', `/api/inventory/${session.id}`), before);
    await admin('POST', `/api/inventory/${session.id}/scan`, { code: other.code }, 409);
  });

  await t.test('Perfis, convite, senha, permissões, exclusão e auditoria', async () => {
    const { items: profiles } = await admin('GET', '/api/roles');
    const names = ['Administrador', 'Consulta', 'Equipe de TI'];
    assert.deepEqual(profiles.map((p) => p.name), names);
    assert.deepEqual(roles.map((p) => p.name).sort(), names);
    assert.deepEqual((await admin('GET', '/api/users')).roles.map((p) => p.name), names);
    const role = profiles.find((r) => r.key === 'consulta');
    await admin('POST', '/api/roles', { name: 'QA' }, 404);
    await admin('DELETE', `/api/roles/${role.id}`, undefined, 404);
    await admin('PUT', `/api/roles/${role.id}`, { name: 'QA' }, 422);
    await admin('PUT', '/api/email/settings', { mail_transport: 'file', app_url: origin, smtp_pass: 'credencial exclusiva de teste' });
    const { config } = await admin('GET', '/api/email/settings');
    assert.equal(config.smtp_has_password, true);
    assert.equal(config.smtp_pass, undefined);
    await admin('POST', '/api/email/test', { to: 'qa@example.test' });
    await viewer('GET', '/api/users', undefined, 403);
    await viewer('GET', '/api/audit', undefined, 403);
    await viewer('POST', '/api/equipment', {}, 403);
    await viewer('GET', '/api/reports/inventory/export', undefined, 403);
    const email = 'qa@example.test';
    const invited = await admin('POST', '/api/users', { name: 'Pessoa QA', email, role_id: role.id }, 201);
    const tokenFrom = (url) => new URLSearchParams(new URL(url).hash.split('?')[1]).get('token');
    const password = 'SenhaForte#2026';
    const change = { password, confirm_password: password };
    await login(anonymous, email, password, 403);
    const repeated = await admin('POST', `/api/users/${invited.id}/resend-invite`);
    await anonymous('GET', `/api/auth/invite/${tokenFrom(invited.invite_url)}`, undefined, 400);
    const token = tokenFrom(repeated.invite_url);
    const invitedClient = client();
    await invitedClient('POST', '/api/auth/activate', { token, ...change });
    await anonymous('GET', `/api/auth/invite/${token}`, undefined, 400);
    await invitedClient('GET', '/api/equipment');
    await admin('PUT', `/api/roles/${role.id}`, { permissions: { reports: { view: true } } });
    await invitedClient('GET', '/api/equipment', undefined, 403);
    await invitedClient('GET', '/api/reports');
    await admin('PUT', `/api/roles/${role.id}`, { description: role.description, permissions: role.permissions });
    const requested = await anonymous('POST', '/api/auth/forgot-password', { email });
    assert.deepEqual(requested, await anonymous('POST', '/api/auth/forgot-password', { email: 'missing@example.test' }));
    const reset = await admin('POST', `/api/users/${invited.id}/send-reset`);
    await anonymous('POST', '/api/auth/reset-password', { token: tokenFrom(reset.reset_url), ...change });
    await invitedClient('GET', '/api/auth/me', undefined, 401);
    await login(invitedClient, email, password);
    await invitedClient('PUT', '/api/auth/profile', { name: 'Perfil QA', role_id: actingAdmin.role_id });
    assert.equal((await invitedClient('GET', '/api/auth/profile')).user.role_id, role.id);
    await invitedClient('POST', '/api/auth/change-password', {
      current_password: password, new_password: 'NovaSenha#2026', confirm_password: 'NovaSenha#2026',
    });
    await admin('POST', `/api/users/${invited.id}/status`, { status: 'blocked' });
    await invitedClient('GET', '/api/auth/me', undefined, 401);
    await login(invitedClient, email, 'NovaSenha#2026', 403);
    await admin('DELETE', `/api/users/${invited.id}/permanent`);
    await admin('GET', `/api/users/${invited.id}`, undefined, 404);
    const linked = (await admin('GET', '/api/users')).items.find((u) => u.id !== actingAdmin.id && u.has_asset_records);
    assert.ok(linked);
    await admin('DELETE', `/api/users/${linked.id}/permanent`, undefined, 409);
    const { id: temporary } = await admin('POST', '/api/users', {
      name: 'Temporário QA', email: 'temporario@example.test', role_id: viewerUser.role_id,
      access_method: 'temporary', temporary_password: password, confirm_temporary_password: password,
    }, 201);
    await login(invitedClient, 'temporario@example.test', password);
    await invitedClient('GET', '/api/equipment', undefined, 403);
    await admin('DELETE', `/api/users/${temporary}`);
    assert.equal((await admin('GET', `/api/users/${temporary}`)).user.status, 'inactive');
    const actions = (await admin('GET', '/api/audit?pageSize=200')).items.map((record) => record.action);
    for (const action of ['conta_ativada', 'senha_redefinida', 'senha_alterada', 'usuario_excluido']) assert.ok(actions.includes(action));
    const outbox = path.join(fixture, 'data', 'mail-outbox');
    const mail = await readdir(outbox);
    const metadata = await Promise.all(mail.filter((name) => name.endsWith('.json')).map(async (name) => {
      return JSON.parse(await readFile(path.join(outbox, name), 'utf8'));
    }));
    for (const template of ['invite', 'activated', 'reset', 'password_changed', 'blocked', 'test']) {
      assert.ok(metadata.some((entry) => entry.template === template), template);
    }
  });

  await t.test('Logout revoga somente a sessão usada; tentativas de login são limitadas', async () => {
    const anotherSession = client();
    await login(anotherSession, 'consulta@empresa.com', 'consulta123');
    const response = await fetch(`${origin}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'consulta@empresa.com', password: 'consulta123' }),
    });
    const headers = { Cookie: response.headers.get('set-cookie').split(';')[0] };
    assert.equal((await fetch(`${origin}/api/auth/logout`, { method: 'POST', headers })).status, 200);
    assert.equal((await fetch(`${origin}/api/auth/me`, { headers })).status, 401);
    await anotherSession('GET', '/api/auth/me');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await login(anonymous, 'consulta@empresa.com', 'senha inválida', attempt === 5 ? 423 : 401);
    }
    await login(anonymous, 'consulta@empresa.com', 'consulta123', 423);
  });

  await t.test('Dashboard, relatórios, exportações, configurações e backup', async () => {
    const dashboard = await admin('GET', '/api/dashboard');
    assert.ok(dashboard.cards.total > 0);
    await admin('GET', '/api/search?q=QA');
    await admin('GET', '/api/history');
    const reports = (await admin('GET', '/api/reports')).items;
    assert.equal(reports.length, 15);
    for (const { key } of reports) assert.ok((await admin('GET', `/api/reports/${key}`)).columns.length > 0, key);
    const csv = await admin('GET', '/api/reports/inventory/export?format=csv&columns=code');
    assert.match(csv.toString(), /Código/);
    const workbook = XLSX.read(await admin('GET', '/api/reports/inventory/export?format=xlsx'));
    assert.equal(workbook.SheetNames.length, 1);
    const settings = await admin('GET', '/api/settings');
    await admin('PUT', '/api/settings', { company_name: 'QA', stale_days: 55 });
    assert.equal((await admin('GET', '/api/settings')).settings.stale_days, '55');
    const logo = new FormData();
    const invalidLogo = new FormData();
    invalidLogo.append('logo', new Blob(['arquivo incompatível'], { type: 'text/plain' }), 'qa.txt');
    await admin('POST', '/api/settings/logo', invalidLogo, 422);
    logo.append('logo', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'qa.png');
    const uploaded = await admin('POST', '/api/settings/logo', logo);
    assert.equal((await admin('GET', uploaded.logo)).readUInt32BE(0), 0x89504e47);
    await admin('DELETE', '/api/settings/logo');
    await admin('PUT', '/api/settings', { company_name: settings.settings.company_name });
    const backup = path.join(fixture, 'verified-backup.db');
    await writeFile(backup, await admin('GET', '/api/admin/backup'));
    const database = new Database(backup, { readonly: true });
    try {
      assert.equal(database.pragma('integrity_check', { simple: true }), 'ok');
      assert.deepEqual(database.pragma('foreign_key_check'), []);
    } finally { database.close(); }
    await admin('POST', '/api/admin/demo/remove');
    assert.equal((await admin('GET', '/api/admin/demo-count')).equipment, 0);
    assert.ok((await admin('GET', '/api/equipment')).total > 0);
  });
});
