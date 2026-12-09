'use strict';

const prompts = require('prompts');
const { db, ensureDefaults, getSetting, logAudit } = require('./db');
const { hashPassword } = require('./auth');
const { validatePassword } = require('./security');
const { Validator, nowIso } = require('./lib');

const hasUsers = db.prepare('SELECT 1 FROM users LIMIT 1');

const createAdministrator = db.transaction((answers) => {
  if (hasUsers.get()) throw new Error('A instalação já possui usuários.');
  const validator = new Validator(answers);
  const name = validator.str('name', 'Nome', { required: true, max: 150 });
  const email = validator.email('email', 'E-mail', { required: true });
  validator.throwIfErrors();
  const policy = validatePassword(answers.password, { minLength: Number(getSetting('password_min_length', '10')) });
  if (!policy.ok) throw new Error(policy.errors.join('; '));
  if (answers.password !== answers.confirmPassword) throw new Error('As senhas não coincidem.');

  const { id: roleId } = db.prepare("SELECT id FROM roles WHERE key = 'admin'").get();
  const now = nowIso();
  const { lastInsertRowid: id } = db.prepare(`INSERT INTO users
    (name, email, password_hash, role, role_id, status, active, created_at, password_changed_at)
    VALUES (?, ?, ?, 'admin', ?, 'active', 1, ?, ?)`)
    .run(name, email.toLowerCase(), hashPassword(answers.password), roleId, now, now);
  logAudit({ user: { id, name }, action: 'administrador_inicial_criado', entityType: 'user', entityId: id });
});

async function setup() {
  if (process.argv.includes('--check')) {
    process.exitCode = hasUsers.get() ? 0 : 3;
    return;
  }
  if (hasUsers.get()) {
    console.log('A instalação já possui usuários. Entre com sua conta existente.');
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Abra um terminal interativo para criar o administrador.');
  }

  ensureDefaults();
  const minLength = Number(getSetting('password_min_length', '10'));
  console.log('Primeiro acesso: crie a conta de administrador desta instalação.');
  const answers = await prompts([
    { type: 'text', name: 'name', message: 'Nome', validate: (value) => value.trim() !== '' || 'Informe seu nome.' },
    { type: 'text', name: 'email', message: 'E-mail', validate: (value) => {
      const errors = {};
      new Validator({ email: value }, errors).email('email', 'E-mail', { required: true });
      return errors.email || true;
    } },
    { type: 'password', name: 'password', message: `Senha (mín. ${minLength} caracteres)`, validate: (value) => {
      const policy = validatePassword(value, { minLength });
      return policy.ok || policy.errors.join('; ');
    } },
    { type: 'password', name: 'confirmPassword', message: 'Confirme a senha' },
  ]);
  if (!answers.confirmPassword) throw new Error('Configuração cancelada.');
  createAdministrator.immediate(answers);
  console.log('Conta de administrador criada.');
}

if (require.main === module) {
  setup().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  }).finally(() => db.close());
}

module.exports = { createAdministrator };
