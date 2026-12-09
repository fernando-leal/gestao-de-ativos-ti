import { api, onUnauthorized, ApiError } from './api.js';
import {
  esc, icon, toast, openModal, setMetaCache, getMeta, avatar, statusMeta, statusBadge,
  fmtDateTime, setupDropdown, debounce, field, serializeForm, showFormErrors,
  bindPasswordStrength,
} from './ui.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderEquipmentList, renderEquipmentForm, renderEquipmentDetail, renderStock } from './pages/equipment.js';
import { renderMap, renderLocations, renderRoomDetail } from './pages/locations.js';
import { renderCollaborators, renderCollaboratorDetail } from './pages/collaborators.js';
import { renderMovements } from './pages/movements.js';
import { renderMaintenance } from './pages/maintenance.js';
import { renderDisposals } from './pages/disposals.js';
import { renderHistory, renderAudit } from './pages/history.js';
import { renderReports } from './pages/reports.js';
import { renderLabels } from './pages/labels.js';
import { renderInventory } from './pages/inventory.js';
import { renderUsers, renderRoles, renderCategories, renderSettings } from './pages/admin.js';
import { renderProfile } from './pages/profile.js';

const state = {
  user: null,
  meta: null,
  route: '/dashboard',
  query: {},
  permissions: {},
};

const ROLE_LABELS = { admin: 'Administrador', ti: 'Equipe de TI', viewer: 'Consulta' };

const NAV = [
  { group: 'Visão geral', items: [
    { label: 'Dashboard', icon: 'dashboard', hash: '#/dashboard', match: ['/dashboard'], title: 'Dashboard', crumb: 'Visão geral', perm: ['dashboard', 'view'] },
  ] },
  { group: 'Patrimônio', items: [
    { label: 'Todos os equipamentos', icon: 'package', hash: '#/equipment', match: ['/equipment'], title: 'Equipamentos', crumb: 'Patrimônio', perm: ['equipment', 'view'] },
    { label: 'Cadastrar equipamento', icon: 'plus', hash: '#/equipment/new', match: ['/equipment/new'], title: 'Cadastrar equipamento', crumb: 'Patrimônio', perm: ['equipment', 'create'] },
    { label: 'Disponíveis', icon: 'checkCircle', hash: '#/stock?status=available', match: ['/stock'], title: 'Equipamentos disponíveis', crumb: 'Patrimônio', perm: ['equipment', 'view'] },
    { label: 'Em uso', icon: 'userCheck', hash: '#/stock?status=in_use', title: 'Equipamentos em uso', crumb: 'Patrimônio', perm: ['equipment', 'view'] },
    { label: 'Armazenados', icon: 'warehouse', hash: '#/stock?storage=1', title: 'Equipamentos armazenados', crumb: 'Patrimônio', perm: ['equipment', 'view'] },
    { label: 'Emprestados', icon: 'share', hash: '#/stock?status=borrowed', title: 'Equipamentos emprestados', crumb: 'Patrimônio', perm: ['equipment', 'view'] },
  ] },
  { group: 'Localização', items: [
    { label: 'Mapa do estoque', icon: 'map', hash: '#/map', match: ['/map'], title: 'Mapa do estoque', crumb: 'Localização', perm: ['rooms', 'view'] },
    { label: 'Unidades', icon: 'building', hash: '#/locations?tab=units', match: ['/locations'], title: 'Unidades', crumb: 'Localização', perm: ['locations', 'view'] },
    { label: 'Departamentos', icon: 'layers', hash: '#/locations?tab=departments', title: 'Departamentos', crumb: 'Localização', perm: ['locations', 'view'] },
    { label: 'Salas', icon: 'mapPin', hash: '#/locations?tab=rooms', title: 'Salas e locais', crumb: 'Localização', perm: ['rooms', 'view'] },
  ] },
  { group: 'Pessoas', items: [
    { label: 'Colaboradores', icon: 'users', hash: '#/collaborators', match: ['/collaborators'], title: 'Colaboradores', crumb: 'Pessoas', perm: ['collaborators', 'view'] },
    { label: 'Equipamentos por colaborador', icon: 'packageCheck', hash: '#/collaborators?view=equipment', title: 'Equipamentos por colaborador', crumb: 'Pessoas', perm: ['collaborators', 'view'] },
  ] },
  { group: 'Operações', items: [
    { label: 'Movimentações', icon: 'activity', hash: '#/movements', match: ['/movements'], title: 'Movimentações', crumb: 'Operações', perm: ['movements', 'view'] },
    { label: 'Manutenções', icon: 'wrench', hash: '#/maintenance', match: ['/maintenance'], title: 'Manutenções', crumb: 'Operações', badge: 'maintenance', perm: ['maintenance', 'view'] },
    { label: 'Descartes', icon: 'trash', hash: '#/disposals', match: ['/disposals'], title: 'Controle de descarte', crumb: 'Operações', badge: 'disposals', perm: ['disposals', 'view'] },
    { label: 'Inventário físico', icon: 'scan', hash: '#/inventory', match: ['/inventory'], title: 'Inventário físico', crumb: 'Operações', perm: ['inventory', 'view'] },
  ] },
  { group: 'Controle', items: [
    { label: 'Histórico', icon: 'history', hash: '#/history', match: ['/history'], title: 'Histórico e rastreabilidade', crumb: 'Controle', perm: ['history', 'view'] },
    { label: 'Auditoria', icon: 'shield', hash: '#/audit', match: ['/audit'], title: 'Log de auditoria', crumb: 'Controle', perm: ['audit', 'view'] },
  ] },
  { group: 'Relatórios', items: [
    { label: 'Relatórios gerais', icon: 'chart', hash: '#/reports', match: ['/reports'], title: 'Relatórios e exportações', crumb: 'Relatórios', perm: ['reports', 'view'] },
    { label: 'Etiquetas e QR Code', icon: 'qr', hash: '#/labels', match: ['/labels'], title: 'Etiquetas e QR Code', crumb: 'Relatórios', perm: ['labels', 'view'] },
  ] },
  { group: 'Administração', items: [
    { label: 'Usuários', icon: 'userCheck', hash: '#/users', match: ['/users'], title: 'Usuários e permissões', crumb: 'Administração', perm: ['users', 'view'] },
    { label: 'Perfis e permissões', icon: 'shieldCheck', hash: '#/roles', match: ['/roles'], title: 'Perfis e permissões', crumb: 'Administração', perm: ['roles', 'view'] },
    { label: 'Categorias e listas', icon: 'tag', hash: '#/categories', match: ['/categories'], title: 'Categorias e listas', crumb: 'Administração', perm: ['categories', 'view'] },
    { label: 'Configurações', icon: 'settings', hash: '#/settings', match: ['/settings'], title: 'Configurações do sistema', crumb: 'Administração', perm: ['settings', 'view'] },
  ] },
];

function hasPerm(moduleKey, action = 'view') {
  return state.user?.permissions?.[moduleKey]?.[action] === true;
}

function canItem(item) {
  if (!item?.perm) return true;
  return hasPerm(item.perm[0], item.perm[1] || 'view');
}

function firstAllowedHash() {
  for (const group of NAV) {
    for (const item of group.items) {
      if (canItem(item) && !item.hash.includes('?status=') && !item.hash.includes('?storage=')) return item.hash;
    }
  }
  return '#/profile';
}

function quickCreateMenuHtml() {
  const items = [];
  if (hasPerm('equipment', 'create')) items.push(`<a class="dropdown-item" href="#/equipment/new">${icon('package', 15)} Cadastrar equipamento</a>`);
  if (hasPerm('movements', 'create')) {
    items.push(`<a class="dropdown-item" href="#/movements?new=1">${icon('activity', 15)} Registrar movimentação</a>`);
    items.push(`<a class="dropdown-item" href="#/movements?new=1&type=delivery">${icon('userCheck', 15)} Entregar equipamento</a>`);
    items.push(`<a class="dropdown-item" href="#/movements?new=1&type=return">${icon('undo', 15)} Registrar devolução</a>`);
  }
  if (hasPerm('maintenance', 'create')) items.push(`<a class="dropdown-item" href="#/maintenance?new=1">${icon('wrench', 15)} Abrir manutenção</a>`);
  if (hasPerm('disposals', 'create')) items.push(`<a class="dropdown-item" href="#/disposals?new=1">${icon('trash', 15)} Solicitar descarte</a>`);
  if (hasPerm('inventory', 'view')) items.push(`<a class="dropdown-item" href="#/inventory">${icon('scan', 15)} Inventário físico</a>`);
  if (!items.length) return '';
  return `<div class="dropdown hide-sm">
    <button class="btn btn-primary" id="quickCreateBtn">${icon('plus', 16)}<span>Novo</span>${icon('chevronDown', 13)}</button>
    <div class="dropdown-menu" id="quickCreateMenu" hidden>
      <div class="dropdown-label">Ações rápidas</div>
      ${items.join('')}
    </div>
  </div>`;
}

/* =========================================================
   LOGIN
   ========================================================= */
function renderLogin({ message = '' } = {}) {
  const root = document.getElementById('root');
  document.title = 'Entrar · Gestão de Ativos de TI';
  root.innerHTML = `
    <div class="login-page">
      <section class="login-brand">
        <div class="brand">
          <div class="brand-logo">${icon('monitor', 22)}</div>
          <div><div class="brand-name">Gestão de Ativos de TI</div><div class="brand-sub">Inventário inteligente</div></div>
        </div>
        <div class="login-hero">
          <div class="hero-kicker">Controle total do patrimônio</div>
          <h1>Todo o patrimônio de TI da empresa, em um só lugar.</h1>
          <p>Centralize equipamentos, localizações, responsáveis e movimentações. Saiba em segundos o que está disponível, onde está guardado e o que precisa de atenção.</p>
          <div class="login-features">
            <div class="login-feature"><div class="fi">${icon('package', 16)}</div><div><div class="ft">Inventário centralizado</div><div class="fd">Equipamentos, condições, localizações e documentos.</div></div></div>
            <div class="login-feature"><div class="fi">${icon('activity', 16)}</div><div><div class="ft">Rastreabilidade completa</div><div class="fd">Histórico de movimentações, manutenções e descartes.</div></div></div>
            <div class="login-feature"><div class="fi">${icon('qr', 16)}</div><div><div class="ft">QR Code e inventário físico</div><div class="fd">Consulte equipamentos pelo celular e confira o estoque.</div></div></div>
          </div>
        </div>
        <div class="login-foot">© ${new Date().getFullYear()} · Sistema de Gestão de Ativos de TI</div>
      </section>
      <section class="login-panel">
        <div class="login-card">
          <h2>Bem-vindo de volta</h2>
          <p class="sub">Acesse com suas credenciais corporativas para continuar.</p>
          ${message ? `<div class="alert-box warning login-error">${icon('alertTriangle', 17)}<div>${esc(message)}</div></div>` : ''}
          <div class="login-error" id="loginError" style="display:none"></div>
          <form id="loginForm" novalidate>
            ${field({ name: 'email', label: 'E-mail corporativo', type: 'email', placeholder: 'voce@empresa.com', required: true })}
            <div class="field" data-field="password">
              <label>Senha<span class="req">*</span></label>
              <div style="position:relative">
                <input type="password" name="password" placeholder="Sua senha" required style="padding-right:42px" />
                <button type="button" id="togglePassword" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);border:none;background:transparent;color:var(--muted);cursor:pointer;padding:6px;display:grid;place-items:center">${icon('eye', 17)}</button>
              </div>
              <span class="error"></span>
            </div>
            <div class="flex items-center justify-between mb-16" style="gap:12px;flex-wrap:wrap">
              ${location.protocol === 'https:' ? `<label class="switch" style="font-size:12.5px"><input type="checkbox" name="remember"><span class="track"></span> Manter conectado</label>` : ''}
              <button type="button" id="forgotLink" style="border:none;background:transparent;color:var(--primary);font-size:12.5px;cursor:pointer;font-weight:600">Esqueceu sua senha?</button>
            </div>
            <button type="submit" class="btn btn-primary btn-lg btn-block" id="loginBtn">Entrar no sistema ${icon('arrowRight', 17)}</button>
          </form>
          <p class="login-hint" style="margin-top:14px">Primeiro acesso? Use o link de ativação enviado ao seu e-mail corporativo.</p>
          <p class="login-hint">Acesso restrito. As ações são registradas em log de auditoria.</p>
        </div>
      </section>
    </div>`;

  const form = document.getElementById('loginForm');
  document.getElementById('togglePassword').addEventListener('click', (e) => {
    const input = form.elements.password;
    input.type = input.type === 'password' ? 'text' : 'password';
    e.currentTarget.innerHTML = icon(input.type === 'password' ? 'eye' : 'eyeOff', 17);
  });
  document.getElementById('forgotLink').addEventListener('click', () => navigate('/forgot'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorBox = document.getElementById('loginError');
    errorBox.style.display = 'none';
    const btn = document.getElementById('loginBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Entrando...';
    try {
      const data = await api.post('/auth/login', {
        email: form.elements.email.value,
        password: form.elements.password.value,
        remember: form.elements.remember?.checked ?? false,
      });
      state.user = data.user;
      state.permissions = data.user.permissions || {};
      if (data.must_change_password) {
        renderSetPassword({ forced: true });
        return;
      }
      await afterLogin();
    } catch (err) {
      errorBox.style.display = '';
      errorBox.className = 'alert-box danger login-error';
      errorBox.innerHTML = `${icon('alertTriangle', 17)}<div>${esc(err.message)}</div>`;
      btn.disabled = false;
      btn.innerHTML = `Entrar no sistema ${icon('arrowRight', 17)}`;
    }
  });
}

/* =========================================================
   TELAS PÚBLICAS DE ACESSO (recuperação, convite, troca obrigatória)
   ========================================================= */
function authShell({ title, subtitle, body, footer = '' }) {
  const root = document.getElementById('root');
  document.title = `${title} · Gestão de Ativos de TI`;
  root.innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="auth-brand">
          <div class="brand-logo">${icon('monitor', 22)}</div>
          <div><div class="brand-name">Gestão de Ativos de TI</div><div class="brand-sub">Inventário inteligente</div></div>
        </div>
        <h1>${esc(title)}</h1>
        <p class="auth-sub">${subtitle}</p>
        ${body}
        ${footer}
        <div class="auth-foot">© ${new Date().getFullYear()} · Acesso restrito e monitorado por auditoria.</div>
      </div>
    </div>`;
  return root;
}

function passwordFields({ current = false, name = 'new_password' } = {}) {
  return `
    ${current ? `<div class="field" data-field="current_password"><label>Senha atual<span class="req">*</span></label>
      <div class="pw-wrap"><input type="password" name="current_password" required autocomplete="current-password" /><button type="button" class="pw-toggle" data-toggle="current_password" aria-label="Mostrar senha">${icon('eye', 17)}</button></div><span class="error"></span></div>` : ''}
    <div class="field" data-field="${name}"><label>Nova senha<span class="req">*</span></label>
      <div class="pw-wrap"><input type="password" name="${name}" required autocomplete="new-password" /><button type="button" class="pw-toggle" data-toggle="${name}" aria-label="Mostrar senha">${icon('eye', 17)}</button></div>
      <div class="pw-meter" data-meter></div><span class="error"></span></div>
    <div class="field" data-field="confirm_password"><label>Confirmar nova senha<span class="req">*</span></label>
      <div class="pw-wrap"><input type="password" name="confirm_password" required autocomplete="new-password" /><button type="button" class="pw-toggle" data-toggle="confirm_password" aria-label="Mostrar senha">${icon('eye', 17)}</button></div><span class="error"></span></div>
    <div class="pw-rules" data-rules></div>`;
}

function bindPasswordWidgets(scope) {
  scope.querySelectorAll('.pw-toggle').forEach((btn) => btn.addEventListener('click', () => {
    const input = scope.querySelector(`[name="${btn.dataset.toggle}"]`);
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    btn.innerHTML = icon(input.type === 'password' ? 'eye' : 'eyeOff', 17);
    btn.setAttribute('aria-label', input.type === 'password' ? 'Mostrar senha' : 'Ocultar senha');
  }));
  const input = scope.querySelector('[name="new_password"], [name="password"]');
  if (input) {
    api.get('/auth/password-policy').catch(() => ({ min_length: 10 })).then(({ min_length }) => {
      bindPasswordStrength(input, scope.querySelector('[data-meter]'), scope.querySelector('[data-rules]'), min_length);
    });
  }
}

function renderForgot() {
  const root = authShell({
    title: 'Recuperar acesso',
    subtitle: 'Informe seu e-mail corporativo. Se a conta existir e estiver ativa, enviaremos as instruções para redefinir a senha.',
    body: `<form id="forgotForm" novalidate>
      <div id="forgotError" class="login-error" style="display:none"></div>
      <div id="forgotOk" class="alert-box success" style="display:none"></div>
      <div class="field" data-field="email"><label>E-mail corporativo<span class="req">*</span></label>
        <input type="email" name="email" placeholder="voce@empresa.com" required autocomplete="username" /><span class="error"></span></div>
      <button type="submit" class="btn btn-primary btn-lg btn-block" id="forgotBtn">Enviar instruções</button>
    </form>`,
    footer: `<div class="auth-links"><a href="#/login">${icon('arrowLeft', 14)} Voltar para o login</a></div>`,
  });
  const form = root.querySelector('#forgotForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorBox = root.querySelector('#forgotError');
    const okBox = root.querySelector('#forgotOk');
    const btn = root.querySelector('#forgotBtn');
    errorBox.style.display = 'none';
    okBox.style.display = 'none';
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Enviando...';
    try {
      const res = await api.post('/auth/forgot-password', { email: form.elements.email.value });
      okBox.style.display = '';
      okBox.innerHTML = `${icon('checkCircle', 17)}<div>${esc(res.message)}</div>`;
      form.reset();
    } catch (err) {
      errorBox.style.display = '';
      errorBox.className = 'alert-box danger login-error';
      errorBox.innerHTML = `${icon('alertTriangle', 17)}<div>${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = 'Enviar instruções';
    }
  });
}

async function renderReset(token) {
  const root = authShell({
    title: 'Criar nova senha',
    subtitle: 'Defina uma senha forte e exclusiva para sua conta.',
    body: `<div class="loading-page" style="min-height:120px"><span class="spinner"></span></div>`,
  });
  const card = root.querySelector('.auth-card');
  try {
    const info = await api.get(`/auth/reset/${encodeURIComponent(token)}`);
    card.querySelector('.auth-sub').innerHTML = `Redefinição para <strong>${esc(info.email)}</strong>. O link é de uso único.`;
    card.insertAdjacentHTML('beforeend', `<form id="resetForm" novalidate>
      <div id="resetError" class="login-error" style="display:none"></div>
      ${passwordFields({ name: 'password' })}
      <button type="submit" class="btn btn-primary btn-lg btn-block" id="resetBtn">Salvar nova senha</button>
    </form><div class="auth-links"><a href="#/login">${icon('arrowLeft', 14)} Voltar para o login</a></div>`);
    card.querySelector('.loading-page')?.remove();
    const form = card.querySelector('#resetForm');
    bindPasswordWidgets(form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorBox = card.querySelector('#resetError');
      errorBox.style.display = 'none';
      const val = serializeForm(form);
      const btn = card.querySelector('#resetBtn');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Salvando...';
      try {
        const res = await api.post('/auth/reset-password', {
          token, password: val.password, confirm_password: val.confirm_password,
        });
        authShell({
          title: 'Senha redefinida',
          subtitle: 'Sua nova senha já está ativa. Todas as sessões anteriores foram encerradas por segurança.',
          body: `<div class="alert-box success">${icon('checkCircle', 18)}<div>${esc(res.message)}</div></div>
            <a class="btn btn-primary btn-lg btn-block" href="#/login">Entrar no sistema ${icon('arrowRight', 17)}</a>`,
        });
      } catch (err) {
        if (!showFormErrors(form, err)) {
          errorBox.style.display = '';
          errorBox.className = 'alert-box danger login-error';
          errorBox.innerHTML = `${icon('alertTriangle', 17)}<div>${esc(err.message)}</div>`;
        }
        btn.disabled = false;
        btn.innerHTML = 'Salvar nova senha';
      }
    });
  } catch (err) {
    card.querySelector('.auth-sub')?.remove();
    card.querySelector('.loading-page')?.remove();
    card.insertAdjacentHTML('beforeend', `<div class="alert-box danger">${icon('alertTriangle', 17)}<div>${esc(err.message)}</div></div>
      <div class="auth-links"><a href="#/forgot">Solicitar novo link</a><a href="#/login">Voltar para o login</a></div>`);
  }
}

async function renderActivate(token) {
  const root = authShell({
    title: 'Ativar minha conta',
    subtitle: 'Confirme seu e-mail e crie sua senha pessoal para começar.',
    body: `<div class="loading-page" style="min-height:120px"><span class="spinner"></span></div>`,
  });
  const card = root.querySelector('.auth-card');
  try {
    const info = await api.get(`/auth/invite/${encodeURIComponent(token)}`);
    card.querySelector('.auth-sub').innerHTML = `Olá, <strong>${esc(info.name)}</strong>. Ative a conta <strong>${esc(info.email)}</strong> criando sua senha.`;
    card.insertAdjacentHTML('beforeend', `<form id="activateForm" novalidate>
      <div id="activateError" class="login-error" style="display:none"></div>
      ${passwordFields({ name: 'password' })}
      <button type="submit" class="btn btn-primary btn-lg btn-block" id="activateBtn">Ativar conta e entrar</button>
    </form>`);
    card.querySelector('.loading-page')?.remove();
    const form = card.querySelector('#activateForm');
    bindPasswordWidgets(form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorBox = card.querySelector('#activateError');
      errorBox.style.display = 'none';
      const val = serializeForm(form);
      const btn = card.querySelector('#activateBtn');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Ativando...';
      try {
        const res = await api.post('/auth/activate', {
          token, password: val.password, confirm_password: val.confirm_password,
        });
        state.user = res.user;
        state.permissions = res.user?.permissions || {};
        toast(res.message);
        history.replaceState(null, '', '#/dashboard');
        await afterLogin();
      } catch (err) {
        if (!showFormErrors(form, err)) {
          errorBox.style.display = '';
          errorBox.className = 'alert-box danger login-error';
          errorBox.innerHTML = `${icon('alertTriangle', 17)}<div>${esc(err.message)}</div>`;
        }
        btn.disabled = false;
        btn.innerHTML = 'Ativar conta e entrar';
      }
    });
  } catch (err) {
    card.querySelector('.auth-sub')?.remove();
    card.querySelector('.loading-page')?.remove();
    card.insertAdjacentHTML('beforeend', `<div class="alert-box danger">${icon('alertTriangle', 17)}<div>${esc(err.message)}</div></div>
      <div class="auth-links"><a href="#/login">Voltar para o login</a></div>`);
  }
}

function renderSetPassword({ forced = false } = {}) {
  const root = authShell({
    title: forced ? 'Defina sua nova senha' : 'Alterar senha',
    subtitle: forced
      ? 'Sua conta usa uma senha temporária. Crie uma senha pessoal forte para liberar o acesso ao sistema.'
      : 'Informe a senha atual e escolha uma nova senha forte.',
    body: `<form id="setPasswordForm" novalidate>
      <div id="setPasswordError" class="login-error" style="display:none"></div>
      ${passwordFields({ current: true })}
      <button type="submit" class="btn btn-primary btn-lg btn-block" id="setPasswordBtn">Salvar nova senha</button>
    </form>`,
    footer: forced ? '' : `<div class="auth-links"><a href="#/dashboard">${icon('arrowLeft', 14)} Voltar ao sistema</a></div>`,
  });
  const form = root.querySelector('#setPasswordForm');
  bindPasswordWidgets(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorBox = root.querySelector('#setPasswordError');
    errorBox.style.display = 'none';
    const val = serializeForm(form);
    const btn = root.querySelector('#setPasswordBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Salvando...';
    try {
      const res = await api.post('/auth/change-password', {
        current_password: val.current_password,
        new_password: val.new_password,
        confirm_password: val.confirm_password,
      });
      state.user = res.user;
      state.permissions = res.user?.permissions || {};
      toast(res.message);
      if (forced) {
        history.replaceState(null, '', '#/dashboard');
        await afterLogin();
      } else {
        location.hash = '#/dashboard';
        await afterLogin();
      }
    } catch (err) {
      if (!showFormErrors(form, err)) {
        errorBox.style.display = '';
        errorBox.className = 'alert-box danger login-error';
        errorBox.innerHTML = `${icon('alertTriangle', 17)}<div>${esc(err.message)}</div>`;
      }
      btn.disabled = false;
      btn.innerHTML = 'Salvar nova senha';
    }
  });
}

function handlePublicRoute(path, query) {
  if (path === '/forgot') { renderForgot(); return true; }
  if (path === '/reset') { renderReset(query.token || ''); return true; }
  if (path === '/activate') { renderActivate(query.token || ''); return true; }
  return false;
}

/* =========================================================
   PÓS-LOGIN
   ========================================================= */
async function afterLogin() {
  if (state.user?.must_change_password) {
    renderSetPassword({ forced: true });
    return;
  }
  const meta = await api.get('/meta');
  setMetaCache(meta);
  state.meta = meta;
  state.user = meta.user || state.user;
  state.permissions = state.user?.permissions || {};
  if (state.user?.must_change_password) {
    renderSetPassword({ forced: true });
    return;
  }
  const saved = sessionStorage.getItem('ti-next');
  sessionStorage.removeItem('ti-next');
  const target = saved || (location.hash === '#/login' ? '' : location.hash) || firstAllowedHash();
  history.replaceState(null, '', target);
  renderApp();
  if (target.startsWith('#/scan/') && hasPerm('equipment')) return handleScan(decodeURIComponent(target.slice(8)));
  renderRoute();
}

/* =========================================================
   LAYOUT
   ========================================================= */
function renderApp() {
  const root = document.getElementById('root');
  const company = state.meta?.settings?.company_name || 'Gestão de Ativos de TI';
  const logo = state.meta?.settings?.company_logo || '';
  const subtitle = state.meta?.settings?.company_subtitle || 'Gestão de Ativos de TI';
  const user = state.user;

  const navHtml = NAV.map((group) => {
    const items = group.items.filter(canItem);
    if (!items.length) return '';
    return `<div class="nav-group"><div class="nav-label">${esc(group.group)}</div>
      ${items.map((item) => `<a class="nav-item" href="${item.hash}" data-nav="${item.match?.[0] || item.hash.split('?')[0].replace('#', '')}">
        ${icon(item.icon, 18)}<span>${esc(item.label)}</span>${item.badge ? `<span class="nav-badge" id="navBadge-${item.badge}" hidden></span>` : ''}
      </a>`).join('')}</div>`;
  }).join('');

  root.innerHTML = `
  <div class="app-shell">
    <aside class="sidebar" id="sidebar">
      <div class="brand">
        <div class="brand-logo">${logo ? `<img src="${esc(logo)}" alt="${esc(company)}" />` : icon('monitor', 22)}</div>
        <div style="min-width:0"><div class="brand-name">${esc(company)}</div><div class="brand-sub">${esc(subtitle)}</div></div>
      </div>
      <div class="sidebar-scroll">${navHtml}</div>
      <div class="sidebar-footer">
        <a class="nav-item sidebar-help" href="/ajuda/" target="_blank" rel="noopener" aria-label="Ajuda e manual (nova aba)">
          ${icon('helpCircle', 18)}<span>Ajuda e manual</span>${icon('external', 14, 'help-external')}
        </a>
        <div class="sidebar-user">
          ${avatar(user.name)}
          <div class="sidebar-user-info"><div class="sidebar-user-name">${esc(user.name)}</div><div class="sidebar-user-role">${esc(user.role_name || user.role)}</div></div>
          <button class="icon-btn plain" id="sidebarLogout" title="Sair" style="color:#8fa4c4;border:none;background:transparent">${icon('logout', 17)}</button>
        </div>
        <div class="sidebar-actions">
          <button class="btn btn-sm" id="themeToggleSidebar">${icon('moon', 14)} Tema</button>
          ${hasPerm('settings', 'view') ? `<a class="btn btn-sm" href="#/settings">${icon('settings', 14)}</a>` : ''}
        </div>
      </div>
    </aside>
    <div class="sidebar-overlay" id="sidebarOverlay" hidden></div>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn topbar-menu-btn" id="menuToggle" aria-label="Abrir menu">${icon('menu', 19)}</button>
        <div class="topbar-title">
          <div class="topbar-breadcrumb" id="topbarCrumb"><span>Visão geral</span></div>
          <div class="topbar-heading" id="topbarHeading">Dashboard</div>
        </div>
        <div class="topbar-spacer"></div>
        <div class="global-search" id="globalSearch">
          ${icon('search', 17, 'search-icon')}
          <input type="search" id="globalSearchInput" placeholder="Buscar equipamento, patrimônio, série..." autocomplete="off" aria-label="Pesquisa global" />
          <kbd>Ctrl K</kbd>
          <div id="searchResults" hidden></div>
        </div>
        <div class="topbar-actions">
          ${quickCreateMenuHtml()}
          ${hasPerm('dashboard') ? `<button class="icon-btn hide-sm" id="notifBtn" aria-label="Alertas">${icon('bell', 18)}<span class="badge-count" id="notifCount" hidden>0</span></button>` : ''}
          <button class="icon-btn" id="themeToggle" aria-label="Alternar tema">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', 18)}</button>
          <div class="dropdown">
            <button class="icon-btn plain" id="userBtn" style="width:auto;padding:0 4px;gap:7px;border:none;background:transparent">${avatar(user.name, 'sm')}${icon('chevronDown', 13)}</button>
            <div class="dropdown-menu" id="userMenu" hidden>
              <div class="dropdown-label">${esc(user.email)}</div>
              <div class="dropdown-item" style="cursor:default;pointer-events:none"><span class="tiny muted">${esc(user.role_name || user.role)}</span></div>
              <div class="dropdown-sep"></div>
              <a class="dropdown-item" href="#/profile">${icon('user', 15)} Meu perfil</a>
              <button class="dropdown-item" id="passwordBtn">${icon('key', 15)} Alterar senha</button>
              ${hasPerm('settings', 'view') ? `<a class="dropdown-item" href="#/settings">${icon('settings', 15)} Configurações</a>` : ''}
              <div class="dropdown-sep"></div>
              <button class="dropdown-item danger" id="logoutBtn">${icon('logout', 15)} Sair</button>
            </div>
          </div>
        </div>
      </header>
      <main class="content" id="page"></main>
    </div>
  </div>`;

  // Mobile sidebar
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const closeSidebar = () => { sidebar.classList.remove('open'); overlay.hidden = true; };
  document.getElementById('menuToggle').addEventListener('click', () => {
    sidebar.classList.add('open'); overlay.hidden = false;
  });
  overlay.addEventListener('click', closeSidebar);
  sidebar.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', closeSidebar));

  // Dropdowns
  const quickBtn = document.getElementById('quickCreateBtn');
  if (quickBtn) {
    setupDropdown(quickBtn, document.getElementById('quickCreateMenu'));
    document.getElementById('quickCreateMenu').addEventListener('click', () => { document.getElementById('quickCreateMenu').hidden = true; });
  }
  setupDropdown(document.getElementById('userBtn'), document.getElementById('userMenu'));
  document.getElementById('userMenu').addEventListener('click', () => { document.getElementById('userMenu').hidden = true; });

  // Theme
  const toggleTheme = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('ti-theme', next);
    document.getElementById('themeToggle').innerHTML = icon(next === 'dark' ? 'sun' : 'moon', 18);
    const themeBtn = document.getElementById('themeToggleSidebar');
    if (themeBtn) themeBtn.innerHTML = `${icon(next === 'dark' ? 'sun' : 'moon', 14)} Tema`;
    renderRoute();
  };
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);
  document.getElementById('themeToggleSidebar').addEventListener('click', toggleTheme);

  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('sidebarLogout').addEventListener('click', logout);
  const profileBtn = document.getElementById('profileBtn');
  if (profileBtn) profileBtn.addEventListener('click', openProfileModal);
  document.getElementById('passwordBtn').addEventListener('click', openPasswordModal);

  // Notifications
  document.getElementById('notifBtn')?.addEventListener('click', openNotifications);
  if (hasPerm('dashboard')) loadNotificationCount();

  // Global search
  if (hasPerm('dashboard') && ['equipment', 'collaborators', 'rooms'].some((module) => hasPerm(module))) initGlobalSearch();
  else document.getElementById('globalSearch')?.remove();
}

async function logout() {
  try { await api.post('/auth/logout'); } catch { /* ignore */ }
  state.user = null;
  state.meta = null;
  sessionStorage.removeItem('ti-next');
  location.hash = '';
  renderLogin({ message: 'Sessão encerrada com segurança.' });
}

function openProfileModal() {
  const u = state.user;
  const modal = openModal({
    title: 'Meu perfil',
    subtitle: 'Informações da sua conta de acesso',
    body: `<div class="flex items-center gap-16 mb-20">${avatar(u.name, 'lg')}<div><h2 style="font-size:18px">${esc(u.name)}</h2><div class="muted small">${esc(u.email)}</div></div></div>
      <div class="info-grid">
        <div class="info-item"><div class="k">Perfil de acesso</div><div class="v">${esc(u.role_name || u.role)}</div></div>
        <div class="info-item"><div class="k">Último acesso</div><div class="v">${esc(fmtDateTime(u.last_login))}</div></div>
        <div class="info-item"><div class="k">Conta criada em</div><div class="v">${esc(fmtDateTime(u.created_at))}</div></div>
        <div class="info-item"><div class="k">Status</div><div class="v" style="color:var(--green)">Ativa</div></div>
      </div>
      <div class="alert-box info mt-20">${icon('shieldCheck', 17)}<div>Seu perfil <strong>${esc(u.role_name || u.role)}</strong> define quais operações você pode realizar. Todas as ações são registradas em auditoria.</div></div>`,
    footer: `<button class="btn" data-modal-close>Fechar</button>`,
  });
  return modal;
}

function openPasswordModal() {
  const modal = openModal({
    title: 'Alterar senha',
    subtitle: 'Sua nova senha deve atender à política de segurança.',
    body: `<form id="passwordForm" novalidate>
      <div id="passwordError" class="login-error" style="display:none"></div>
      ${passwordFields({ current: true })}
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="savePasswordBtn">Salvar nova senha</button>`,
    onMount(el, close) {
      bindPasswordWidgets(el);
      el.querySelector('#savePasswordBtn').addEventListener('click', async (e) => {
        const form = el.querySelector('#passwordForm');
        const val = serializeForm(form);
        const btn = e.currentTarget;
        const errorBox = el.querySelector('#passwordError');
        errorBox.style.display = 'none';
        btn.disabled = true;
        try {
          const res = await api.post('/auth/change-password', {
            current_password: val.current_password,
            new_password: val.new_password,
            confirm_password: val.confirm_password,
          });
          state.user = res.user;
          state.permissions = res.user?.permissions || {};
          toast(res.message);
          close();
          renderApp();
          renderRoute();
        } catch (err) {
          if (!showFormErrors(form, err)) {
            errorBox.style.display = '';
            errorBox.className = 'alert-box danger login-error';
            errorBox.innerHTML = `${icon('alertTriangle', 17)}<div>${esc(err.message)}</div>`;
          }
          btn.disabled = false;
        }
      });
    },
  });
  return modal;
}

async function openNotifications() {
  const menu = openModal({
    title: 'Alertas do sistema',
    subtitle: 'Pendências que precisam de atenção',
    body: '<div class="loading-page" style="min-height:120px"><span class="spinner"></span></div>',
    size: 'md',
  });
  try {
    const data = await api.get('/dashboard');
    const a = data.alerts;
    const item = (iconName, color, title, sub, href) => `<a class="alert-item" href="${href}" style="padding-left:0;padding-right:0">${iconName}</a>`;
    menu.el.querySelector('.modal-body').innerHTML = `
      <div class="alert-list" style="max-height:65vh">
        <a class="alert-item" href="#/maintenance" style="padding-left:0;padding-right:0">
          <div class="ai-icon amber">${icon('wrench', 16)}</div>
          <div class="ai-body"><div class="ai-title">${a.maintenanceCount} manutenção(ões) em andamento</div><div class="ai-sub">Equipamentos aguardando reparo ou peças</div></div>
          <div class="ai-right">${icon('chevronRight', 15)}</div></a>
        <a class="alert-item" href="#/disposals" style="padding-left:0;padding-right:0">
          <div class="ai-icon red">${icon('trash', 16)}</div>
          <div class="ai-body"><div class="ai-title">${a.awaitingDisposalCount} descarte(s) aguardando aprovação</div><div class="ai-sub">Solicitações pendentes de análise</div></div>
          <div class="ai-right">${icon('chevronRight', 15)}</div></a>
        <a class="alert-item" href="#/stock?no_location=1" style="padding-left:0;padding-right:0">
          <div class="ai-icon amber">${icon('mapPin', 16)}</div>
          <div class="ai-body"><div class="ai-title">${a.noLocationCount} equipamento(s) sem localização</div><div class="ai-sub">Defina a sala para manter o inventário confiável</div></div>
          <div class="ai-right">${icon('chevronRight', 15)}</div></a>
        <a class="alert-item" href="#/stock?stale_days=${a.staleDays}" style="padding-left:0;padding-right:0">
          <div class="ai-icon blue">${icon('clock', 16)}</div>
          <div class="ai-body"><div class="ai-title">${a.staleCount} equipamento(s) parados há mais de ${a.staleDays} dias</div><div class="ai-sub">Oportunidades de reaproveitamento</div></div>
          <div class="ai-right">${icon('chevronRight', 15)}</div></a>
      </div>`;
    menu.el.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => menu.close()));
  } catch (err) {
    menu.el.querySelector('.modal-body').innerHTML = `<div class="alert-box danger">${icon('alertTriangle', 17)}<div>${esc(err.message)}</div></div>`;
  }
}

async function loadNotificationCount() {
  try {
    const data = await api.get('/dashboard');
    const total = data.alerts.maintenanceCount + data.alerts.awaitingDisposalCount + data.alerts.noLocationCount;
    const el = document.getElementById('notifCount');
    if (el) {
      if (total > 0) { el.hidden = false; el.textContent = total > 9 ? '9+' : String(total); } else el.hidden = true;
    }
    const mBadge = document.getElementById('navBadge-maintenance');
    if (mBadge && data.alerts.maintenanceCount) { mBadge.hidden = false; mBadge.textContent = data.alerts.maintenanceCount; }
    const dBadge = document.getElementById('navBadge-disposals');
    if (dBadge && data.alerts.awaitingDisposalCount) { dBadge.hidden = false; dBadge.textContent = data.alerts.awaitingDisposalCount; dBadge.classList.add('danger'); }
  } catch { /* silencioso */ }
}

function initGlobalSearch() {
  const input = document.getElementById('globalSearchInput');
  const box = document.getElementById('searchResults');
  const doSearch = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { box.hidden = true; return; }
    try {
      const data = await api.get(`/search?q=${encodeURIComponent(q)}`);
      const sections = [];
      if (data.equipment.length) {
        sections.push(`<div class="search-group-label">Equipamentos</div>${data.equipment.map((e) => `
          <a class="search-item" href="#/equipment/${e.id}" data-close-search>
            <span class="si-icon">${icon('package', 15)}</span>
            <span style="flex:1;min-width:0"><span class="si-title">${esc(e.name)}</span><span class="si-sub">${esc(e.code)} · ${esc(e.category_name || 'Sem categoria')} · ${esc(e.room_name || 'Sem localização')}</span></span>
            ${statusBadge(e.status)}
          </a>`).join('')}`);
      }
      if (data.collaborators.length) {
        sections.push(`<div class="search-group-label">Colaboradores</div>${data.collaborators.map((c) => `
          <a class="search-item" href="#/collaborators/${c.id}" data-close-search>
            ${avatar(c.name, 'sm')}
            <span style="flex:1;min-width:0"><span class="si-title">${esc(c.name)}</span><span class="si-sub">${esc(c.registration || 'Sem matrícula')} · ${esc(c.department_name || 'Sem departamento')}</span></span>
            ${icon('arrowRight', 14)}
          </a>`).join('')}`);
      }
      if (data.rooms.length) {
        sections.push(`<div class="search-group-label">Salas e locais</div>${data.rooms.map((r) => `
          <a class="search-item" href="#/rooms/${r.id}" data-close-search>
            <span class="si-icon">${icon('mapPin', 15)}</span>
            <span style="flex:1;min-width:0"><span class="si-title">${esc(r.name)}</span><span class="si-sub">${esc(r.unit_name || '')} · ${r.equipment_count} equipamento(s)</span></span>
            ${icon('arrowRight', 14)}
          </a>`).join('')}`);
      }
      box.innerHTML = sections.length ? sections.join('') : `<div class="search-empty">Nenhum resultado para "${esc(q)}".</div>`;
      box.classList.add('search-results');
      box.hidden = false;
      box.querySelectorAll('[data-close-search]').forEach((a) => a.addEventListener('click', () => {
        box.hidden = true; input.value = '';
      }));
    } catch { /* ignore */ }
  }, 280);
  input.addEventListener('input', () => {
    if (!input.value.trim()) { box.hidden = true; }
    doSearch();
  });
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) doSearch(); });
  document.addEventListener('click', (e) => {
    if (!document.getElementById('globalSearch')?.contains(e.target)) box.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); input.focus(); input.select();
    }
    if (e.key === 'Escape') box.hidden = true;
  });
}

/* =========================================================
   ROUTER
   ========================================================= */
function matchRoute(path) {
  const routes = [
    { re: /^\/dashboard$/, title: 'Dashboard', crumb: 'Visão geral', perm: ['dashboard', 'view'], render: (c, ctx) => renderDashboard(c, ctx) },
    { re: /^\/profile$/, title: 'Meu perfil', crumb: 'Conta', render: (c, ctx) => renderProfile(c, ctx) },
    { re: /^\/equipment\/new$/, title: 'Cadastrar equipamento', crumb: 'Patrimônio', perm: ['equipment', 'create'], render: (c, ctx) => renderEquipmentForm(c, { ...ctx, mode: 'new' }) },
    { re: /^\/equipment\/(\d+)\/edit$/, title: 'Editar equipamento', crumb: 'Patrimônio', perm: ['equipment', 'edit'], render: (c, ctx) => renderEquipmentForm(c, { ...ctx, mode: 'edit' }) },
    { re: /^\/equipment\/(\d+)$/, title: 'Ficha do equipamento', crumb: 'Patrimônio', perm: ['equipment', 'view'], render: (c, ctx) => renderEquipmentDetail(c, ctx) },
    { re: /^\/equipment$/, title: 'Equipamentos', crumb: 'Patrimônio', perm: ['equipment', 'view'], render: (c, ctx) => renderEquipmentList(c, ctx) },
    { re: /^\/stock$/, title: 'Controle de estoque', crumb: 'Patrimônio', perm: ['equipment', 'view'], render: (c, ctx) => renderStock(c, ctx) },
    { re: /^\/map$/, title: 'Mapa do estoque', crumb: 'Localização', perm: ['rooms', 'view'], render: (c, ctx) => renderMap(c, ctx) },
    { re: /^\/locations$/, title: 'Locais', crumb: 'Localização', perm: ['locations', 'view'], render: (c, ctx) => renderLocations(c, ctx) },
    { re: /^\/rooms\/(\d+)$/, title: 'Detalhes da sala', crumb: 'Localização', perm: ['rooms', 'view'], render: (c, ctx) => renderRoomDetail(c, ctx) },
    { re: /^\/collaborators$/, title: 'Colaboradores', crumb: 'Pessoas', perm: ['collaborators', 'view'], render: (c, ctx) => renderCollaborators(c, ctx) },
    { re: /^\/collaborators\/(\d+)$/, title: 'Ficha do colaborador', crumb: 'Pessoas', perm: ['collaborators', 'view'], render: (c, ctx) => renderCollaboratorDetail(c, ctx) },
    { re: /^\/movements$/, title: 'Movimentações', crumb: 'Operações', perm: ['movements', 'view'], render: (c, ctx) => renderMovements(c, ctx) },
    { re: /^\/maintenance$/, title: 'Manutenções', crumb: 'Operações', perm: ['maintenance', 'view'], render: (c, ctx) => renderMaintenance(c, ctx) },
    { re: /^\/disposals$/, title: 'Controle de descarte', crumb: 'Operações', perm: ['disposals', 'view'], render: (c, ctx) => renderDisposals(c, ctx) },
    { re: /^\/inventory$/, title: 'Inventário físico', crumb: 'Operações', perm: ['inventory', 'view'], render: (c, ctx) => renderInventory(c, ctx) },
    { re: /^\/history$/, title: 'Histórico', crumb: 'Controle', perm: ['history', 'view'], render: (c, ctx) => renderHistory(c, ctx) },
    { re: /^\/audit$/, title: 'Auditoria', crumb: 'Controle', perm: ['audit', 'view'], render: (c, ctx) => renderAudit(c, ctx) },
    { re: /^\/reports$/, title: 'Relatórios', crumb: 'Relatórios', perm: ['reports', 'view'], render: (c, ctx) => renderReports(c, ctx) },
    { re: /^\/labels$/, title: 'Etiquetas e QR Code', crumb: 'Relatórios', perm: ['labels', 'view'], render: (c, ctx) => renderLabels(c, ctx) },
    { re: /^\/users$/, title: 'Usuários', crumb: 'Administração', perm: ['users', 'view'], render: (c, ctx) => renderUsers(c, ctx) },
    { re: /^\/roles$/, title: 'Perfis e permissões', crumb: 'Administração', perm: ['roles', 'view'], render: (c, ctx) => renderRoles(c, ctx) },
    { re: /^\/categories$/, title: 'Categorias e listas', crumb: 'Administração', perm: ['categories', 'view'], render: (c, ctx) => renderCategories(c, ctx) },
    { re: /^\/settings$/, title: 'Configurações', crumb: 'Administração', perm: ['settings', 'view'], render: (c, ctx) => renderSettings(c, ctx) },
  ];
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) return { ...r, params: m.slice(1) };
  }
  if (path === '/' || path === '') return routes[0];
  return null;
}

function routeAllowed(route, query) {
  if (route?.re.test('/locations')) {
    if (query.tab === 'rooms') return hasPerm('rooms');
    return query.tab ? hasPerm('locations') : hasPerm('locations') || hasPerm('rooms');
  }
  return canItem(route);
}

function omitUnauthorizedLinks(container) {
  for (const link of container.querySelectorAll('a[href^="#/"]')) {
    const [path, search] = link.getAttribute('href').slice(1).split('?');
    const route = matchRoute(path);
    const query = Object.fromEntries(new URLSearchParams(search));
    if (routeAllowed(route, query) &&
        !(query.new === '1' && route?.perm && !hasPerm(route.perm[0], 'create'))) continue;
    if (link.matches('.btn, .icon-btn, .dropdown-item, .small')) {
      link.remove();
    } else {
      const text = document.createElement('span');
      text.className = link.className;
      text.replaceChildren(...link.childNodes);
      link.replaceWith(text);
    }
  }
}

const appRoot = document.getElementById('root');
new MutationObserver(() => {
  if (state.user && appRoot.querySelector('.app-shell')) omitUnauthorizedLinks(appRoot);
}).observe(appRoot, { childList: true, subtree: true });

async function renderRoute() {
  if (!state.user) return;
  const raw = location.hash.slice(1) || '/dashboard';
  const [pathPart, queryString = ''] = raw.split('?');
  const path = pathPart || '/dashboard';
  const query = Object.fromEntries(new URLSearchParams(queryString));
  state.route = path;
  state.query = query;
  const container = document.getElementById('page');
  if (!container) return;

  const route = matchRoute(path);
  if (route && !routeAllowed(route, query)) {
    navigate(firstAllowedHash(), { replace: true });
    return;
  }
  const navPath = path.split('/').slice(0, 2).join('/') || '/dashboard';
  document.querySelectorAll('.nav-item').forEach((a) => {
    a.classList.toggle('active', a.getAttribute('data-nav') === navPath);
  });

  const crumb = document.getElementById('topbarCrumb');
  const heading = document.getElementById('topbarHeading');
  if (route) {
    crumb.innerHTML = `<span>${esc(route.crumb)}</span><span class="sep">/</span><span>${esc(route.title)}</span>`;
    heading.textContent = route.title;
    document.title = `${route.title} · Gestão de Ativos de TI`;
  }

  if (!route) {
    container.innerHTML = `<div class="empty-state"><div class="icon">${icon('helpCircle', 26)}</div><h3>Página não encontrada</h3><p>A página que você procura não existe ou foi movida.</p><a href="#/dashboard" class="btn btn-primary">Voltar ao dashboard</a></div>`;
    return;
  }
  container.innerHTML = `<div class="loading-page"><span class="spinner lg"></span><span class="small">Carregando ${esc(route.title.toLowerCase())}...</span></div>`;
  try {
    await route.render(container, {
      query, params: route.params, navigate, user: state.user, meta: state.meta,
      can: hasPerm,
      changePassword: openPasswordModal,
      canAny: (pairs) => pairs.some(([m, a]) => hasPerm(m, a)),
      permissions: state.user?.permissions || {},
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) { showLoginAgain(); return; }
    console.error(err);
    container.innerHTML = `<div class="card card-pad" style="max-width:620px;margin:40px auto">
      <div class="alert-box danger">${icon('alertTriangle', 18)}<div><strong>Não foi possível carregar a página.</strong><br>${esc(err.message || 'Erro inesperado.')}</div></div>
      <div class="mt-16 flex gap-8"><button class="btn" onclick="location.reload()">${icon('refresh', 15)} Recarregar</button><a class="btn btn-primary" href="#/dashboard">Ir para o dashboard</a></div>
    </div>`;
  }
}

export function navigate(hash, { replace = false } = {}) {
  const target = hash.startsWith('#') ? hash : `#${hash}`;
  if (replace) {
    history.replaceState(null, '', target);
    renderRoute();
  } else if (location.hash === target) {
    renderRoute();
  } else {
    location.hash = target;
  }
}

/* =========================================================
   SCAN / BOOT
   ========================================================= */
async function handleScan(code) {
  const container = document.getElementById('page');
  container.innerHTML = `<div class="loading-page"><span class="spinner lg"></span><span class="small">Localizando equipamento ${esc(code)}...</span></div>`;
  try {
    const data = await api.get(`/equipment/by-code/${encodeURIComponent(code)}`);
    history.replaceState(null, '', `#/equipment/${data.equipment.id}`);
    renderRoute();
  } catch (err) {
    const route = matchRoute('/dashboard');
    document.getElementById('topbarHeading').textContent = 'Consulta por QR Code';
    container.innerHTML = `<div class="scan-page"><div class="scan-card">
      <div class="detail-head-icon" style="margin:0 auto 14px;background:var(--red-soft);color:var(--red)">${icon('qr', 26)}</div>
      <h1>Equipamento não encontrado</h1>
      <p class="muted mt-8">${esc(err.message)}</p>
      <div class="flex gap-8 mt-20" style="justify-content:center"><a class="btn" href="#/dashboard">Dashboard</a><a class="btn btn-primary" href="#/equipment">Ver equipamentos</a></div>
    </div></div>`;
  }
}

async function boot() {
  const savedTheme = localStorage.getItem('ti-theme');
  document.documentElement.dataset.theme = savedTheme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  onUnauthorized(() => {
    if (state.user) showLoginAgain();
  });

  const rawHash = location.hash.slice(1) || '/dashboard';
  const [pathPart, queryString = ''] = rawHash.split('?');
  const path = pathPart || '/dashboard';
  const query = Object.fromEntries(new URLSearchParams(queryString));
  if (path === '/login') {
    state.user = null;
    renderLogin();
    return;
  }
  if (handlePublicRoute(path, query)) return;
  try {
    const data = await api.get('/auth/me');
    state.user = data.user;
    if (state.user?.must_change_password) { renderSetPassword({ forced: true }); return; }
    const meta = await api.get('/meta');
    setMetaCache(meta);
    state.meta = meta;
    state.user = meta.user || state.user;
    state.permissions = state.user?.permissions || {};
    if (state.user?.must_change_password) { renderSetPassword({ forced: true }); return; }
    if (path === '/login') {
      history.replaceState(null, '', '#/dashboard');
  renderApp();
      renderRoute();
      return;
    }
    renderApp();
    if (path.startsWith('/scan/') && hasPerm('equipment')) {
      const code = decodeURIComponent(path.replace('/scan/', ''));
      await handleScan(code);
      return;
    }
    if (!location.hash) history.replaceState(null, '', '#/dashboard');
    renderRoute();
  } catch (err) {
    if (path !== '/dashboard' && path !== '/') sessionStorage.setItem('ti-next', `#${rawHash}`);
    renderLogin({ message: err.status === 401 && sessionStorage.getItem('ti-next') ? 'Faça login para consultar o equipamento escaneado.' : '' });
  }
}

function showLoginAgain() {
  state.user = null;
  state.meta = null;
  if (location.hash && location.hash !== '#/login') sessionStorage.setItem('ti-next', location.hash);
  renderLogin({ message: 'Sua sessão expirou. Faça login novamente para continuar.' });
}

window.addEventListener('hashchange', () => {
  const raw = location.hash.slice(1) || '/dashboard';
  const [pathPart, queryString = ''] = raw.split('?');
  const path = pathPart || '/dashboard';
  const query = Object.fromEntries(new URLSearchParams(queryString));
  if (state.user?.must_change_password) { renderSetPassword({ forced: true }); return; }
  if (handlePublicRoute(path, query)) return;
  if (path === '/login' || !state.user) { state.user = null; renderLogin(); return; }
  if (!document.getElementById('page')) renderApp();
  if (path.startsWith('/scan/') && hasPerm('equipment')) {
    handleScan(decodeURIComponent(path.replace('/scan/', '')));
  } else {
    renderRoute();
  }
});

boot();
