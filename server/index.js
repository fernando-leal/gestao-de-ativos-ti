'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const { execFile } = require('node:child_process');
const { db, ensureDefaults, getSetting } = require('./db');
const { attachUser, requireAuth, requirePasswordChanged, requirePerm } = require('./auth');
const { ROOT, UPLOAD_DIR } = require('./lib');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const app = express();

app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));
app.use(attachUser(db));

// Arquivos estáticos da aplicação
app.use(express.static(path.join(ROOT, 'public'), { index: false }));
app.use('/ajuda', require('./routes/help'));
// Uploads exigem autenticação
app.use('/uploads', requireAuth, requirePasswordChanged, (req, res, next) => {
  const logo = getSetting('company_logo', '');
  if (logo.startsWith('/uploads/logo-') && `/uploads${req.path}` === logo) return next();
  const attachment = db.prepare('SELECT mime FROM attachments WHERE filename = ?').get(path.basename(req.path));
  if (!attachment) return res.sendStatus(404);
  res.type(attachment.mime || 'application/octet-stream');
  return requirePerm('equipment', 'view')(req, res, next);
}, express.static(UPLOAD_DIR, {
  cacheControl: false,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "script-src 'none'; object-src 'none'; base-uri 'none'");
  },
}));

// Rotas da API
const api = express.Router();
api.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
api.get('/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
api.use(require('./routes/auth'));
api.use(requireAuth, requirePasswordChanged);
api.use(require('./routes/dashboard'));
api.use(require('./routes/equipment'));
api.use(require('./routes/locations'));
api.use(require('./routes/collaborators'));
api.use(require('./routes/movements'));
api.use(require('./routes/maintenance'));
api.use(require('./routes/disposals'));
api.use(require('./routes/inventory'));
const reportsRoute = require('./routes/reports');
api.use(reportsRoute.router);
api.use(require('./routes/admin'));
api.use((req, res) => res.status(404).json({ error: 'Recurso não encontrado.' }));
app.use('/api', api);

// SPA
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

// Handler de erros
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.name === 'MulterError') {
    const messages = { LIMIT_FILE_SIZE: 'Arquivo maior que o limite permitido (15 MB).', LIMIT_FILE_COUNT: 'Limite de arquivos excedido.' };
    return res.status(422).json({ error: messages[err.code] || 'Falha no envio do arquivo.' });
  }
  if (err && /Tipo de arquivo/.test(err.message)) return res.status(422).json({ error: err.message });
  const status = err.status || 500;
  if (status >= 500) console.error('[erro]', err);
  if (req.path.startsWith('/api')) {
    return res.status(status).json({ error: status >= 500 ? 'Erro interno do servidor. Tente novamente.' : err.message, details: err.details || null });
  }
  res.status(status).send('Erro interno do servidor.');
});

function prepareVendor() {
  const vendor = path.join(ROOT, 'public', 'vendor');
  fs.mkdirSync(vendor, { recursive: true });
  const chartSrc = path.join(ROOT, 'node_modules', 'chart.js', 'dist', 'chart.umd.js');
  const chartDst = path.join(vendor, 'chart.umd.js');
  if (fs.existsSync(chartSrc) && (!fs.existsSync(chartDst) || fs.statSync(chartDst).size < 1000)) {
    fs.copyFileSync(chartSrc, chartDst);
  }
}

ensureDefaults();
if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  console.error('Crie a primeira conta de administrador com npm run setup antes de iniciar o sistema.');
  db.close();
  process.exit(1);
}
prepareVendor();

const server = app.listen(PORT, HOST, () => {
  const url = `http://localhost:${server.address().port}`;
  console.log('');
  console.log('  ╔══════════════════════════════════════════════════════════╗');
  console.log('  ║   GESTÃO DE ATIVOS DE TI — Sistema de Inventário         ║');
  console.log('  ╚══════════════════════════════════════════════════════════╝');
  console.log(`  Servidor:  ${url}`);
  console.log(`  Empresa:   ${getSetting('company_name', 'Gestão de Ativos de TI')}`);
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    execFile('explorer.exe', [url]);
  }
  console.log('');
});
