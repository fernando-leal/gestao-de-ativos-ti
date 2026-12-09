'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./lib');

const KEY_FILE = path.join(DATA_DIR, 'secrets.key');

function loadKey() {
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 32) {
    return crypto.createHash('sha256').update(process.env.APP_SECRET).digest();
  }
  try {
    const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (raw.length >= 32) return Buffer.from(raw, 'hex');
  } catch { /* cria abaixo */ }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key.toString('hex'), { mode: 0o600 });
  return key;
}

const KEY = loadKey();

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function encryptSecret(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

function decryptSecret(value) {
  if (!value) return '';
  try {
    const [version, ivB64, tagB64, dataB64] = String(value).split(':');
    if (version !== 'v1') return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

const PASSWORD_RULES = [
  { key: 'length', label: 'Mínimo de 10 caracteres', test: (p, min) => p.length >= min },
  { key: 'upper', label: 'Pelo menos uma letra maiúscula', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'Pelo menos uma letra minúscula', test: (p) => /[a-z]/.test(p) },
  { key: 'digit', label: 'Pelo menos um número', test: (p) => /\d/.test(p) },
  { key: 'special', label: 'Pelo menos um caractere especial', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

function validatePassword(password, { minLength = 10 } = {}) {
  const p = String(password || '');
  const failed = PASSWORD_RULES.filter((r) => !r.test(p, minLength));
  return {
    ok: failed.length === 0,
    rules: PASSWORD_RULES.map((r) => ({ key: r.key, label: r.label.replace('10', String(minLength)), ok: r.test(p, minLength) })),
    errors: failed.map((r) => r.label.replace('10', String(minLength))),
  };
}

function passwordStrength(password) {
  const p = String(password || '');
  if (!p) return { score: 0, label: 'Muito fraca' };
  let score = 0;
  if (p.length >= 10) score += 1;
  if (p.length >= 14) score += 1;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score += 1;
  if (/\d/.test(p)) score += 1;
  if (/[^A-Za-z0-9]/.test(p)) score += 1;
  const capped = Math.min(4, score);
  const labels = ['Muito fraca', 'Fraca', 'Razoável', 'Forte', 'Muito forte'];
  return { score: capped, label: labels[capped] };
}

module.exports = {
  randomToken, hashToken, encryptSecret, decryptSecret,
  validatePassword, passwordStrength, PASSWORD_RULES,
};
