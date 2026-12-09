'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(ROOT, 'uploads'));
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function nowIso() {
  return new Date().toISOString();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function httpError(status, message, details) {
  const err = new Error(message);
  err.status = status;
  if (details) err.details = details;
  return err;
}

class Validator {
  constructor(body, errors) {
    this.body = body || {};
    this.errors = errors || {};
  }
  str(field, label, { required = false, max = 500, min = 0 } = {}) {
    let v = this.body[field];
    if (v === undefined || v === null) v = '';
    if (typeof v !== 'string') v = String(v);
    v = v.trim();
    if (required && !v) this.errors[field] = `${label} é obrigatório(a).`;
    if (v.length > max) this.errors[field] = `${label} deve ter no máximo ${max} caracteres.`;
    if (v && v.length < min) this.errors[field] = `${label} deve ter no mínimo ${min} caracteres.`;
    return v || null;
  }
  int(field, label, { required = false, min = null, max = null } = {}) {
    const raw = this.body[field];
    if (raw === undefined || raw === null || raw === '') {
      if (required) this.errors[field] = `${label} é obrigatório(a).`;
      return null;
    }
    const n = Number(raw);
    if (!Number.isInteger(n)) { this.errors[field] = `${label} inválido(a).`; return null; }
    if (min !== null && n < min) this.errors[field] = `${label} deve ser maior ou igual a ${min}.`;
    if (max !== null && n > max) this.errors[field] = `${label} deve ser menor ou igual a ${max}.`;
    return n;
  }
  num(field, label, { min = null, max = null } = {}) {
    const raw = this.body[field];
    if (raw === undefined || raw === null || raw === '') return null;
    const n = Number(String(raw).replace(',', '.'));
    if (!Number.isFinite(n)) { this.errors[field] = `${label} inválido(a).`; return null; }
    if (min !== null && n < min) this.errors[field] = `${label} deve ser maior ou igual a ${min}.`;
    if (max !== null && n > max) this.errors[field] = `${label} deve ser menor ou igual a ${max}.`;
    return n;
  }
  date(field, label, { required = false } = {}) {
    const v = this.str(field, label, { required, max: 30 });
    if (v && !/^\d{4}-\d{2}-\d{2}/.test(v)) { this.errors[field] = `${label} deve ser uma data válida.`; return null; }
    return v ? v.slice(0, 10) : null;
  }
  email(field, label, { required = false } = {}) {
    const v = this.str(field, label, { required, max: 200 });
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) this.errors[field] = `${label} inválido(a).`;
    return v;
  }
  enum(field, label, allowed, { required = false, def = null } = {}) {
    const v = this.str(field, label, { required, max: 60 });
    if (!v) return def;
    if (!allowed.includes(v)) { this.errors[field] = `${label} inválido(a).`; return def; }
    return v;
  }
  bool(field, def = false) {
    const v = this.body[field];
    if (v === undefined || v === null || v === '') return def;
    return v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
  }
  json(field, label, def) {
    const v = this.body[field];
    if (v === undefined || v === null || v === '') return def;
    if (typeof v === 'object') return v;
    try { return JSON.parse(v); } catch { this.errors[field] = `${label} inválido(a).`; return def; }
  }
  throwIfErrors() {
    if (Object.keys(this.errors).length) throw httpError(422, 'Verifique os campos destacados.', this.errors);
  }
}

const STATUS_KEYS = ['available', 'in_use', 'borrowed', 'maintenance', 'awaiting_technical', 'awaiting_disposal', 'discarded'];
const CONDITION_KEYS = ['new', 'excellent', 'good', 'regular', 'bad', 'damaged'];
const MOVEMENT_KEYS = ['entry', 'delivery', 'return', 'transfer', 'transfer_department', 'maintenance_send', 'maintenance_return', 'loan', 'loan_return', 'disposal_send'];
const MAINTENANCE_STATUS_KEYS = ['open', 'analysis', 'awaiting_approval', 'awaiting_parts', 'in_progress', 'completed', 'unrepairable'];
const DISPOSAL_REASONS = ['Obsolescência', 'Defeito irreparável', 'Custo de manutenção elevado', 'Dano físico', 'Sem possibilidade de reaproveitamento', 'Outros'];

const DEFAULT_STATUS_META = {
  available: { label: 'Disponível', color: '#16a34a', description: 'Pronto para utilização' },
  in_use: { label: 'Em uso', color: '#2563eb', description: 'Vinculado a um colaborador' },
  borrowed: { label: 'Emprestado', color: '#7c3aed', description: 'Cedido temporariamente' },
  maintenance: { label: 'Em manutenção', color: '#d97706', description: 'Em reparo técnico' },
  awaiting_technical: { label: 'Aguardando avaliação', color: '#ea580c', description: 'Aguardando avaliação técnica' },
  awaiting_disposal: { label: 'Aguardando descarte', color: '#dc2626', description: 'Aguardando aprovação de descarte' },
  discarded: { label: 'Descartado', color: '#64748b', description: 'Baixado do patrimônio' },
};

const DEFAULT_CONDITION_META = {
  new: { label: 'Novo', color: '#059669', description: 'Sem utilização, perfeito estado' },
  excellent: { label: 'Excelente', color: '#0d9488', description: 'Praticamente sem sinais de uso' },
  good: { label: 'Bom', color: '#22c55e', description: 'Funciona com pequenos sinais de uso' },
  regular: { label: 'Regular', color: '#eab308', description: 'Desgaste ou pequenas avarias' },
  bad: { label: 'Ruim', color: '#f97316', description: 'Problemas que comprometem o uso' },
  damaged: { label: 'Danificado', color: '#dc2626', description: 'Não funciona ou danos graves' },
};

const DEFAULT_MOVEMENT_META = {
  entry: { label: 'Entrada de equipamento', icon: 'in' },
  delivery: { label: 'Entrega para colaborador', icon: 'user' },
  return: { label: 'Devolução de colaborador', icon: 'undo' },
  transfer: { label: 'Transferência entre salas', icon: 'move' },
  transfer_department: { label: 'Transferência entre departamentos', icon: 'building' },
  maintenance_send: { label: 'Envio para manutenção', icon: 'tool' },
  maintenance_return: { label: 'Retorno da manutenção', icon: 'check' },
  loan: { label: 'Empréstimo temporário', icon: 'share' },
  loan_return: { label: 'Devolução de empréstimo', icon: 'undo' },
  disposal_send: { label: 'Encaminhamento para descarte', icon: 'trash' },
};

const DEFAULT_MAINTENANCE_META = {
  open: { label: 'Aberta', color: '#dc2626' },
  analysis: { label: 'Em análise', color: '#ea580c' },
  awaiting_approval: { label: 'Aguardando aprovação', color: '#d97706' },
  awaiting_parts: { label: 'Aguardando peças', color: '#ca8a04' },
  in_progress: { label: 'Em manutenção', color: '#2563eb' },
  completed: { label: 'Concluída', color: '#16a34a' },
  unrepairable: { label: 'Sem possibilidade de reparo', color: '#64748b' },
};

const DEFAULT_TECH_SCHEMAS = {
  desktop: [
    { key: 'processor', label: 'Processador', type: 'text', placeholder: 'Intel Core i5-12400' },
    { key: 'ram', label: 'Memória RAM', type: 'text', placeholder: '16 GB DDR4' },
    { key: 'storage', label: 'Armazenamento', type: 'text', placeholder: '512 GB' },
    { key: 'storage_type', label: 'Tipo de armazenamento', type: 'select', options: ['SSD', 'HD', 'SSD + HD', 'NVMe'] },
    { key: 'gpu', label: 'Placa de vídeo', type: 'text', placeholder: 'Intel UHD 730' },
    { key: 'os', label: 'Sistema operacional', type: 'text', placeholder: 'Windows 11 Pro' },
    { key: 'mac', label: 'Endereço MAC', type: 'text', placeholder: 'AA:BB:CC:DD:EE:FF' },
  ],
  notebook: [
    { key: 'processor', label: 'Processador', type: 'text', placeholder: 'Intel Core i7-1165G7' },
    { key: 'ram', label: 'Memória RAM', type: 'text', placeholder: '16 GB' },
    { key: 'storage', label: 'Armazenamento', type: 'text', placeholder: '512 GB' },
    { key: 'storage_type', label: 'Tipo de armazenamento', type: 'select', options: ['SSD', 'HD', 'SSD + HD', 'NVMe'] },
    { key: 'gpu', label: 'Placa de vídeo', type: 'text' },
    { key: 'os', label: 'Sistema operacional', type: 'text' },
    { key: 'mac', label: 'Endereço MAC', type: 'text' },
    { key: 'screen', label: 'Tamanho da tela', type: 'text', placeholder: '15,6"' },
  ],
  monitor: [
    { key: 'size_in', label: 'Tamanho (polegadas)', type: 'text', placeholder: '24' },
    { key: 'resolution', label: 'Resolução', type: 'text', placeholder: '1920 x 1080' },
    { key: 'connection', label: 'Tipo de conexão', type: 'select', options: ['HDMI', 'DisplayPort', 'VGA', 'DVI', 'USB-C', 'HDMI + DisplayPort'] },
    { key: 'panel', label: 'Tipo de painel', type: 'select', options: ['IPS', 'VA', 'TN', 'OLED'] },
  ],
  celular: [
    { key: 'imei', label: 'IMEI', type: 'text' },
    { key: 'storage', label: 'Armazenamento', type: 'text', placeholder: '128 GB' },
    { key: 'ram', label: 'Memória RAM', type: 'text', placeholder: '6 GB' },
    { key: 'phone', label: 'Número de telefone', type: 'text' },
    { key: 'carrier', label: 'Operadora', type: 'select', options: ['Vivo', 'Claro', 'TIM', 'Oi', 'Outra'] },
  ],
  tablet: [
    { key: 'storage', label: 'Armazenamento', type: 'text' },
    { key: 'ram', label: 'Memória RAM', type: 'text' },
    { key: 'screen', label: 'Tamanho da tela', type: 'text' },
    { key: 'connection', label: 'Conectividade', type: 'select', options: ['Wi-Fi', 'Wi-Fi + 4G', 'Wi-Fi + 5G'] },
  ],
  teclado: [
    { key: 'connection', label: 'Tipo de conexão', type: 'select', options: ['USB', 'PS/2', 'Bluetooth', 'Wireless 2.4GHz'] },
    { key: 'layout', label: 'Layout', type: 'select', options: ['ABNT2', 'ABNT', 'US'] },
    { key: 'features', label: 'Características adicionais', type: 'textarea' },
  ],
  mouse: [
    { key: 'connection', label: 'Tipo de conexão', type: 'select', options: ['USB', 'Bluetooth', 'Wireless 2.4GHz'] },
    { key: 'features', label: 'Características adicionais', type: 'textarea' },
  ],
  headset: [
    { key: 'connection', label: 'Tipo de conexão', type: 'select', options: ['USB', 'P2 3.5mm', 'Bluetooth'] },
    { key: 'features', label: 'Características adicionais', type: 'textarea' },
  ],
  impressora: [
    { key: 'connection', label: 'Tipo de conexão', type: 'select', options: ['USB', 'Rede', 'Wi-Fi', 'USB + Rede'] },
    { key: 'technology', label: 'Tecnologia', type: 'select', options: ['Laser', 'Jato de tinta', 'Térmica', 'Matricial'] },
    { key: 'color', label: 'Colorida', type: 'select', options: ['Sim', 'Não'] },
    { key: 'features', label: 'Características adicionais', type: 'textarea' },
  ],
  outros: [
    { key: 'connection', label: 'Tipo de conexão', type: 'select', options: ['USB', 'Rede', 'HDMI', 'Bluetooth', 'Outra'] },
    { key: 'features', label: 'Características adicionais', type: 'textarea' },
  ],
};

function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, active: !!u.active, last_login: u.last_login, created_at: u.created_at };
}

function safeJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function randomId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

function formatMoney(v) {
  if (v === null || v === undefined || v === '') return '—';
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function pagination(query, defaultSize) {
  const whole = (value, fallback) => {
    const n = Math.trunc(Number(value));
    return Number.isSafeInteger(n) && n > 0 ? n : fallback;
  };
  const pageSize = Math.min(200, whole(query.pageSize, defaultSize));
  const page = Math.min(Math.floor(Number.MAX_SAFE_INTEGER / pageSize), whole(query.page, 1));
  return { page, pageSize };
}

module.exports = {
  ROOT, DATA_DIR, UPLOAD_DIR, nowIso, todayIso, httpError, Validator,
  STATUS_KEYS, CONDITION_KEYS, MOVEMENT_KEYS, MAINTENANCE_STATUS_KEYS, DISPOSAL_REASONS,
  DEFAULT_STATUS_META, DEFAULT_CONDITION_META, DEFAULT_MOVEMENT_META, DEFAULT_MAINTENANCE_META,
  DEFAULT_TECH_SCHEMAS, publicUser, safeJson, randomId, formatMoney, pagination,
};
