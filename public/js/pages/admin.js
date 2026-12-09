import { api, qs, download } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, fmtNumber, getMeta, emptyState, openModal,
  confirmDialog, toast, field, serializeForm, clearFormErrors, showFormErrors, avatar,
  setMetaCache,
} from '../ui.js';

const STATUS = {
  pending: { label: 'Aguardando ativação', color: 'amber' },
  active: { label: 'Ativo', color: 'green' },
  blocked: { label: 'Bloqueado', color: 'red' },
  inactive: { label: 'Inativo', color: 'gray' },
};

function statusBadgeUser(status) {
  const s = STATUS[status] || STATUS.inactive;
  return `<span class="badge" style="color:var(--${s.color});background:var(--${s.color}-soft)"><span class="dot"></span>${esc(s.label)}</span>`;
}

function roleBadge(u) {
  return `<span class="badge blue">${esc(u.role_name || u.role)}</span>`;
}

/* =========================================================
   USUÁRIOS
   ========================================================= */
export async function renderUsers(container, ctx) {
  const data = await api.get(`/users${qs(ctx.query)}`);
  const items = data.items;
  const canCreate = ctx.can('users', 'create');
  const canAudit = ctx.can('audit');
  const canEdit = ctx.can('users', 'edit');
  const canDelete = ctx.can('users', 'delete');
  const f = ctx.query;

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Usuários e permissões</h1><p class="subtitle">Gerencie contas, convites, situação de acesso e o perfil de cada usuário. Toda ação administrativa é auditada.</p></div>
      <div class="page-actions">
        ${ctx.can('roles', 'view') ? `<a class="btn" href="#/roles">${icon('shieldCheck', 15)}<span>Perfis e permissões</span></a>` : ''}
        ${canCreate ? `<button class="btn btn-primary" id="newUser">${icon('plus', 15)}<span>Convidar usuário</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(5,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('users', 15)}</div></div><div><div class="stat-value">${data.stats.total}</div><div class="stat-label">Total de usuários</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('checkCircle', 15)}</div></div><div><div class="stat-value">${data.stats.active}</div><div class="stat-label">Contas ativas</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('mail', 15)}</div></div><div><div class="stat-value">${data.stats.pending}</div><div class="stat-label">Aguardando ativação</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon red">${icon('lock', 15)}</div></div><div><div class="stat-value">${data.stats.blocked}</div><div class="stat-label">Bloqueados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('shieldCheck', 15)}</div></div><div><div class="stat-value">${data.stats.admins}</div><div class="stat-label">Administradores</div></div></div>
    </div>

    <form class="filter-bar" id="userFilters">
      <div class="filter-search">${icon('search', 15)}<input name="q" value="${esc(f.q || '')}" placeholder="Buscar por nome, e-mail, setor ou cargo..."></div>
      <select name="department_id"><option value="">Todos os departamentos</option>${data.departments.map((d) => `<option value="${d.id}" ${String(f.department_id) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
      <select name="role_id"><option value="">Todos os perfis</option>${data.roles.map((r) => `<option value="${r.id}" ${String(f.role_id) === String(r.id) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
      <select name="status"><option value="">Todas as situações</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>
      <input type="date" name="from" value="${esc(f.from || '')}" title="Cadastrados a partir de">
      <input type="date" name="to" value="${esc(f.to || '')}" title="Cadastrados até">
      <button type="submit" class="btn">${icon('filter', 14)} Filtrar</button>
      <a class="btn btn-ghost" href="#/users">Limpar</a>
    </form>

    <div class="table-card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Usuário</th><th>Departamento</th><th>Perfil</th><th>Situação</th><th>Criado em</th><th>Último acesso</th><th></th></tr></thead>
        <tbody>${items.length ? items.map((u) => `<tr>
          <td><div class="flex items-center gap-10">${avatar(u.name, 'sm')}<div><div class="cell-main" style="font-weight:600">${esc(u.name)}</div><span class="cell-sub">${esc(u.email)}${u.id === ctx.user.id ? ' · você' : ''}</span></div></div></td>
          <td class="small">${esc(u.department_name || '—')}${u.sector ? `<div class="cell-sub">${esc(u.sector)}</div>` : ''}</td>
          <td>${roleBadge(u)}</td>
          <td>${statusBadgeUser(u.status)}</td>
          <td class="small nowrap">${fmtDate(u.created_at)}</td>
          <td class="small nowrap">${u.last_login ? fmtDateTime(u.last_login) : '<span class="muted">Nunca acessou</span>'}</td>
          <td>
            <button class="icon-btn plain" data-menu-btn="${u.id}" aria-label="Ações de ${esc(u.name)}">${icon('moreHorizontal', 16)}</button>
            <template data-menu="${u.id}">
              <button class="dropdown-item" data-user-action="permissions" data-id="${u.id}">${icon('shieldCheck', 14)} Ver permissões</button>
              ${canAudit ? `<button class="dropdown-item" data-user-action="activity" data-id="${u.id}">${icon('history', 14)} Histórico de atividade</button>` : ''}
              ${canEdit ? `<div class="dropdown-sep"></div><button class="dropdown-item" data-user-action="edit" data-id="${u.id}">${icon('edit', 14)} Editar usuário</button>` : ''}
              ${canEdit && u.status === 'pending' ? `<button class="dropdown-item" data-user-action="resend" data-id="${u.id}">${icon('send', 14)} Reenviar convite</button>` : ''}
              ${canEdit && u.status === 'active' ? `<button class="dropdown-item" data-user-action="reset" data-id="${u.id}">${icon('key', 14)} Solicitar redefinição de senha</button>` : ''}
              ${canEdit && u.id !== ctx.user.id && ['blocked', 'inactive'].includes(u.status) ? `<button class="dropdown-item" data-user-action="activate" data-id="${u.id}">${icon('checkCircle', 14)} Reativar conta</button>` : ''}
              ${canEdit && u.id !== ctx.user.id && u.status === 'active' ? `<button class="dropdown-item" data-user-action="block" data-id="${u.id}">${icon('lock', 14)} Bloquear conta</button>` : ''}
              ${canDelete && u.id !== ctx.user.id && u.status !== 'inactive' ? `<div class="dropdown-sep"></div><button class="dropdown-item danger" data-user-action="deactivate" data-id="${u.id}">${icon('userX', 14)} Desativar conta</button>` : ''}
              ${canDelete && u.id !== ctx.user.id && !u.has_asset_records ? `<button class="dropdown-item danger" data-user-action="delete">${icon('trash', 14)} Excluir usuário</button>` : ''}
              ${canDelete && u.id !== ctx.user.id && u.has_asset_records ? '<p class="small muted">A conta tem registros patrimoniais e só pode ser desativada.</p>' : ''}
            </template>
          </td>
        </tr>`).join('') : `<tr><td colspan="7">${emptyState('users', 'Nenhum usuário encontrado', 'Ajuste os filtros ou convide um novo usuário.')}</td></tr>`}</tbody>
      </table></div>
    </div>`;

  container.querySelector('#userFilters').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.currentTarget);
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(values)) if (v) params.set(k, v);
    ctx.navigate(`/users${params.toString() ? `?${params}` : ''}`);
  });

  if (canCreate) {
    container.querySelector('#newUser').addEventListener('click', () => openUserModal(null, data, ctx));
  }

  const actions = {
    permissions: (u) => showPermissions(u, ctx),
    activity: showActivity,
    edit: (u) => openUserModal(u, data, ctx),
    resend: (u) => resendInvite(u, ctx),
    reset: (u) => sendReset(u, ctx),
    activate: (u) => changeStatus(u, 'active', ctx),
    block: (u) => changeStatus(u, 'blocked', ctx),
    deactivate: (u) => deactivateUser(u, ctx),
    delete: (u) => deleteUser(u, ctx),
  };
  container.querySelectorAll('[data-menu-btn]').forEach((button) => button.addEventListener('click', () => {
    const u = items.find((item) => String(item.id) === button.dataset.menuBtn);
    openModal({
      title: u.name,
      subtitle: u.email,
      body: `<div class="flex-col gap-6">${container.querySelector(`[data-menu="${u.id}"]`).innerHTML}</div>`,
      onMount(el, close) {
        el.querySelectorAll('[data-user-action]').forEach((action) => action.addEventListener('click', () => {
          close();
          actions[action.dataset.userAction](u);
        }));
      },
    });
  }));
}

function openUserModal(user, data, ctx) {
  const isEdit = !!user;
  const self = isEdit && user.id === ctx.user.id;
  openModal({
    title: isEdit ? 'Editar usuário' : 'Convidar novo usuário',
    subtitle: isEdit
      ? 'Alterações de perfil e situação são aplicadas no próximo carregamento da sessão do usuário.'
      : 'O usuário será criado como “Aguardando ativação” e receberá um convite por e-mail.',
    size: 'md',
    body: `<form id="userForm" class="form-grid">
      ${field({ name: 'name', label: 'Nome completo', required: true, value: user?.name, span: 2 })}
      ${field({ name: 'email', label: 'E-mail corporativo', type: 'email', required: true, value: user?.email, span: 2, disabled: self })}
      ${field({ name: 'department_id', label: 'Departamento', type: 'select', value: user?.department_id || '', options: [{ value: '', label: 'Sem departamento' }, ...data.departments.map((d) => ({ value: d.id, label: d.name }))] })}
      ${field({ name: 'sector', label: 'Setor', value: user?.sector || '', placeholder: 'Ex.: Infraestrutura' })}
      ${field({ name: 'position', label: 'Cargo', value: user?.position || '', placeholder: 'Ex.: Analista de TI' })}
      ${field({ name: 'phone', label: 'Telefone / ramal', value: user?.phone || '', placeholder: '(11) 99999-0000' })}
      ${field({ name: 'role_id', label: 'Perfil de acesso', type: 'select', required: true, value: user?.role_id || '', options: [{ value: '', label: 'Selecione um perfil' }, ...data.roles.map((r) => ({ value: r.id, label: r.name }))], disabled: self, hint: self ? 'Você não pode alterar seu próprio perfil.' : 'Define as permissões do usuário.' })}
      ${isEdit ? field({ name: 'status', label: 'Situação da conta', type: 'select', value: user?.status || 'active', options: Object.entries(STATUS).map(([k, v]) => ({ value: k, label: v.label })), disabled: self, hint: self ? 'Você não pode alterar a situação da própria conta.' : '' }) : ''}
      ${!isEdit ? `<div class="span-2">
        ${field({ name: 'access_method', label: 'Primeiro acesso', type: 'select', options: [{ value: 'invite', label: 'Convite por e-mail' }, { value: 'temporary', label: 'Senha temporária (entrega por canal seguro)' }] })}
        <fieldset id="temporaryFields" hidden disabled class="form-grid">
          ${field({ name: 'temporary_password', label: 'Senha temporária', type: 'password', required: true })}
          ${field({ name: 'confirm_temporary_password', label: 'Confirme a senha temporária', type: 'password', required: true })}
        </fieldset>
      </div>` : ''}
      ${!self ? `<details class="span-2"><summary>Permissões adicionais para este usuário</summary>
        <div class="perm-table-wrap"><table class="perm-table">
          <thead><tr><th>Módulo</th>${getMeta().actions.map((a) => `<th>${esc(a.label)}</th>`).join('')}</tr></thead>
          <tbody>${getMeta().modules.filter((m) => m.group !== 'Administração' && m.key !== 'audit').map((m) => `<tr>
            <th scope="row">${esc(m.label)}</th>${getMeta().actions.map((a) => `<td class="center">
              <input type="checkbox" class="checkbox" data-extra="${m.key}.${a.key}" aria-label="${esc(`${m.label}: ${a.label}`)}" ${user?.extra_permissions?.[m.key]?.[a.key] ? 'checked' : ''}>
            </td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
      </details>` : ''}
      <div class="alert-box info span-2">${icon('shieldCheck', 17)}<div>${isEdit ? 'Perfis definem as permissões. Para ajustar o que este usuário pode fazer, edite o perfil em <a href="#/roles">Perfis e permissões</a>.' : 'O convite é individual, de uso único e expira conforme a validade configurada. O usuário define a própria senha no primeiro acesso.'}</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveUser">${icon('check', 15)} ${isEdit ? 'Salvar usuário' : 'Criar e enviar convite'}</button>`,
    onMount(el, close) {
      const form = el.querySelector('#userForm');
      form.elements.access_method?.addEventListener('change', () => {
        const temporary = form.elements.access_method.value === 'temporary';
        const fields = form.querySelector('#temporaryFields');
        fields.hidden = !temporary;
        fields.disabled = !temporary;
        el.querySelector('#saveUser').textContent = temporary ? 'Criar usuário' : 'Criar e enviar convite';
      });
      el.querySelector('#saveUser').addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        if (self) values.email = user.email;
        if (!isEdit) values.status = 'pending';
        if (values.department_id) values.department_id = Number(values.department_id); else delete values.department_id;
        if (values.role_id) values.role_id = Number(values.role_id);
        if (values.access_method !== 'temporary') {
          delete values.temporary_password;
          delete values.confirm_temporary_password;
        }
        if (!self) {
          values.extra_permissions = {};
          for (const input of form.querySelectorAll('[data-extra]:checked')) {
            const [module, action] = input.dataset.extra.split('.');
            (values.extra_permissions[module] ??= {})[action] = true;
          }
        }
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const res = isEdit ? await api.put(`/users/${user.id}`, values) : await api.post('/users', values);
          toast(res.message, res.warning ? 'warning' : 'success', res.warning ? 8000 : 4200);
          close();
          if (res.invite_url) showLinkModal('Convite de acesso', res.invite_url, 'Envie este link ao usuário. Ele é de uso único.');
          ctx.navigate('/users', { replace: true });
        } catch (err) {
          if (!showFormErrors(form, err)) toast(err.message, 'error', 7000);
          btn.disabled = false;
        }
      });
    },
  });
}

function showLinkModal(title, url, hint) {
  openModal({
    title,
    subtitle: hint,
    body: `<div class="field"><label>Link</label><input value="${esc(url)}" readonly onclick="this.select()"></div>
      <div class="alert-box warning">${icon('info', 17)}<div>Modo local de e-mail ativo. Em produção, o link é enviado diretamente ao destinatário e não deve ser compartilhado.</div></div>`,
    footer: `<button class="btn" data-modal-close>Fechar</button><button class="btn btn-primary" id="copyLink">${icon('copy', 15)} Copiar link</button>`,
    onMount(el) {
      el.querySelector('#copyLink').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { el.querySelector('input').select(); toast('Selecione e copie o link.', 'warning'); }
      });
    },
  });
}

function showPermissions(u, ctx) {
  const modules = getMeta().modules || [];
  const actions = getMeta().actions || [];
  openModal({
    title: `Permissões — ${u.name}`,
    subtitle: `Perfil de acesso: ${u.role_name || u.role}`,
    size: 'lg',
    body: `<div class="perm-readonly">
      ${modules.map((m) => {
        const allowed = actions.filter((a) => u.permissions?.[m.key]?.[a.key]);
        return `<div class="perm-row"><div class="pr-module">${icon(m.icon || 'box', 15)}<span>${esc(m.label)}</span></div>
          <div class="pr-actions">${allowed.length ? allowed.map((a) => `<span class="chip green">${esc(a.label)}</span>`).join('') : '<span class="small muted">Sem acesso</span>'}</div></div>`;
      }).join('')}
    </div>`,
    footer: `<button class="btn" data-modal-close>Fechar</button>${ctx.can('roles', 'edit') ? `<a class="btn btn-primary" href="#/roles">${icon('edit', 15)} Editar perfil</a>` : ''}`,
  });
}

async function showActivity(u) {
  const modal = openModal({
    title: `Atividade — ${u.name}`,
    subtitle: u.email,
    size: 'lg',
    body: `<div class="loading-page" style="min-height:120px"><span class="spinner"></span></div>`,
  });
  try {
    const data = await api.get(`/users/${u.id}/activity`);
    modal.el.querySelector('.modal-body').innerHTML = data.items.length ? `<div class="timeline">${data.items.map((a) => `
      <div class="timeline-item"><div class="ti-dot"></div><div class="ti-body">
        <div class="ti-title">${esc(a.action)}</div>
        <div class="ti-sub">${esc(a.details || '')}${a.ip ? ` · IP ${esc(a.ip)}` : ''}</div>
        <div class="ti-time">${esc(fmtDateTime(a.created_at))}</div>
      </div></div>`).join('')}</div>` : `<div class="empty-state small"><p>Nenhuma atividade registrada.</p></div>`;
  } catch (err) {
    modal.el.querySelector('.modal-body').innerHTML = `<div class="alert-box danger">${icon('alertTriangle', 17)}<div>${esc(err.message)}</div></div>`;
  }
}

async function resendInvite(u, ctx) {
  if (!await confirmDialog({ title: 'Reenviar convite', message: `Reenviar o convite para <strong>${esc(u.email)}</strong>?`, confirmLabel: 'Reenviar convite', details: 'O link anterior será invalidado imediatamente.' })) return;
  try {
    const res = await api.post(`/users/${u.id}/resend-invite`);
    toast(res.message);
    if (res.invite_url) showLinkModal('Convite reenviado', res.invite_url, 'Link de uso único gerado para o usuário.');
    ctx.navigate('/users', { replace: true });
  } catch (err) { toast(err.message, 'error', 7000); }
}

async function sendReset(u, ctx) {
  if (!await confirmDialog({ title: 'Redefinição de senha', message: `Enviar link de redefinição para <strong>${esc(u.email)}</strong>?`, confirmLabel: 'Enviar link', details: 'O usuário receberá um link de uso único. Nenhuma senha é enviada por e-mail.' })) return;
  try {
    const res = await api.post(`/users/${u.id}/send-reset`);
    toast(res.message);
    if (res.reset_url) showLinkModal('Redefinição de senha', res.reset_url, 'Link de uso único gerado para o usuário.');
    ctx.navigate('/users', { replace: true });
  } catch (err) { toast(err.message, 'error', 7000); }
}

async function changeStatus(u, status, ctx) {
  const labels = { active: 'reativar', blocked: 'bloquear' };
  if (!await confirmDialog({
    title: `${status === 'active' ? 'Reativar' : 'Bloquear'} conta`,
    message: `${status === 'active' ? 'Reativar' : 'Bloquear'} o acesso de <strong>${esc(u.name)}</strong>?`,
    confirmLabel: status === 'active' ? 'Reativar' : 'Bloquear',
    danger: status === 'blocked',
    details: status === 'blocked' ? 'O usuário será desconectado imediatamente e não poderá entrar. O histórico é preservado.' : 'O usuário poderá voltar a acessar o sistema com as permissões do perfil.',
  })) return;
  try {
    const res = await api.post(`/users/${u.id}/status`, { status });
    toast(res.message);
    ctx.navigate('/users', { replace: true });
  } catch (err) { toast(err.message, 'error', 7000); }
}

async function deactivateUser(u, ctx) {
  if (!await confirmDialog({
    title: 'Desativar conta', message: `Desativar o acesso de <strong>${esc(u.name)}</strong>?`, danger: true, confirmLabel: 'Desativar',
    details: 'A conta não poderá mais entrar no sistema. O histórico de atividades e os registros de equipamentos são preservados.',
  })) return;
  try {
    const res = await api.del(`/users/${u.id}`);
    toast(res.message);
    ctx.navigate('/users', { replace: true });
  } catch (err) { toast(err.message, 'error', 7000); }
}

async function deleteUser(u, ctx) {
  if (!await confirmDialog({
    title: 'Excluir usuário',
    message: `Excluir permanentemente a conta de <strong>${esc(u.name)}</strong>?`,
    details: 'A conta e seus convites serão removidos. Os registros de auditoria serão mantidos.',
    danger: true,
    confirmLabel: 'Excluir definitivamente',
  })) return;
  try {
    const res = await api.del(`/users/${u.id}/permanent`);
    toast(res.message);
    ctx.navigate(`/users${qs(ctx.query)}`, { replace: true });
  } catch (err) { toast(err.message, 'error', 7000); }
}

/* =========================================================
   PERFIS E PERMISSÕES
   ========================================================= */
export async function renderRoles(container, ctx) {
  const data = await api.get('/roles');
  const modules = data.modules;
  const actions = data.actions;
  const canEdit = ctx.can('roles', 'edit');
  let selected = data.items.find((role) => String(role.id) === ctx.query.id) || data.items[0] || null;

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Perfis e permissões</h1><p class="subtitle">Consulte e ajuste as permissões dos três perfis de acesso do sistema.</p></div>
    </div>

    <div class="roles-layout">
      <aside class="card roles-list">
        <div class="card-head"><div><h2>Perfis</h2><p class="muted small">${data.items.length} perfil(is)</p></div></div>
        <div id="roleList">${data.items.map((r) => `<button class="role-item ${selected && r.id === selected.id ? 'active' : ''}" data-role="${r.id}">
          <span class="ri-icon">${icon(r.key === 'admin' ? 'shieldCheck' : 'shield', 16)}</span>
          <span class="ri-body"><span class="ri-name">${esc(r.name)}${r.is_system ? ' <span class="chip tiny-chip">padrão</span>' : ''}</span><span class="ri-sub">${r.user_count} usuário(s)</span></span>
          ${icon('chevronRight', 14)}
        </button>`).join('')}</div>
      </aside>
      <section class="card roles-editor" id="roleEditor"></section>
    </div>`;

  const editor = container.querySelector('#roleEditor');

  function renderEditor() {
    if (!selected) {
      editor.innerHTML = `<div class="empty-state"><h3>Nenhum perfil disponível</h3></div>`;
      return;
    }
    const role = data.items.find((r) => r.id === selected.id) || selected;
    const isAdmin = role.key === 'admin';
    const lockedModules = isAdmin ? ['users', 'roles', 'settings'] : [];
    editor.innerHTML = `
      <div class="card-head">
        <div><h2>${esc(role.name)}</h2><p class="muted small">${esc(role.description || 'Sem descrição')}</p></div>
        <div class="flex gap-8">
          ${canEdit ? `<button class="btn btn-primary btn-sm" id="saveRole">${icon('check', 14)} Salvar permissões</button>` : ''}
        </div>
      </div>
      <div class="card-pad">
        <div class="form-grid mb-16">
          ${field({ name: 'role_name', label: 'Nome do perfil', value: role.name, disabled: true })}
          ${field({ name: 'role_description', label: 'Descrição', value: role.description || '', disabled: !canEdit })}
          ${canEdit ? `<div class="field span-2"><label>Copiar permissões de outro perfil</label>
            <div class="flex gap-8"><select id="copyFrom"><option value="">Selecione um perfil...</option>${data.items.filter((r) => r.id !== role.id).map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select>
            <button type="button" class="btn" id="copyPerms">${icon('copy', 14)} Copiar</button></div>
            <span class="hint">Marca as mesmas permissões do perfil escolhido. Salve para aplicar.</span></div>` : ''}
        </div>
        <div class="perm-toolbar">
          <div class="small muted">${isAdmin ? 'O perfil Administrador mantém acesso total às áreas administrativas por segurança.' : 'Marque as ações permitidas em cada módulo.'}</div>
          <div class="flex gap-8">
            <button type="button" class="btn btn-sm" data-perm-all="1" ${canEdit ? '' : 'disabled'}>Marcar tudo</button>
            <button type="button" class="btn btn-sm" data-perm-all="0" ${canEdit ? '' : 'disabled'}>Desmarcar tudo</button>
          </div>
        </div>
        <div class="perm-table-wrap"><table class="perm-table">
          <thead><tr><th>Módulo</th>${actions.map((a) => `<th>${esc(a.label)}</th>`).join('')}</tr></thead>
          <tbody>${modules.map((m) => `<tr data-module="${m.key}">
            <td><div class="perm-module">${icon(m.icon || 'box', 14)}<span>${esc(m.label)}</span></div></td>
            ${actions.map((a) => {
              const checked = role.permissions?.[m.key]?.[a.key] === true;
              const locked = lockedModules.includes(m.key) || !canEdit;
              return `<td class="center"><label class="check"><input type="checkbox" data-perm="${m.key}.${a.key}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''}><span></span></label></td>`;
            }).join('')}
          </tr>`).join('')}</tbody>
        </table></div>
      </div>`;

    if (canEdit) {
      editor.querySelector('#saveRole').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const description = editor.querySelector('[name="role_description"]').value.trim();
        const permissions = {};
        for (const m of modules) {
          permissions[m.key] = {};
          for (const a of actions) {
            const cb = editor.querySelector(`[data-perm="${m.key}.${a.key}"]`);
            permissions[m.key][a.key] = !!cb?.checked;
          }
        }
        btn.disabled = true;
        try {
          const res = await api.put(`/roles/${role.id}`, { description, permissions });
          toast(res.message);
          ctx.navigate(`/roles?id=${role.id}`, { replace: true });
        } catch (err) { toast(err.message, 'error', 7000); btn.disabled = false; }
      });
      editor.querySelector('#copyPerms')?.addEventListener('click', () => {
        const id = Number(editor.querySelector('#copyFrom').value);
        if (!id) return;
        const source = data.items.find((r) => r.id === id);
        if (!source) return;
        editor.querySelectorAll('[data-perm]').forEach((cb) => {
          if (cb.disabled) return;
          const [m, a] = cb.dataset.perm.split('.');
          cb.checked = source.permissions?.[m]?.[a] === true;
        });
        toast(`Permissões de “${source.name}” aplicadas ao editor. Salve para confirmar.`, 'info');
      });
    }
    editor.querySelectorAll('[data-perm-all]').forEach((btn) => btn.addEventListener('click', () => {
      const on = btn.dataset.permAll === '1';
      editor.querySelectorAll('[data-perm]').forEach((cb) => { if (!cb.disabled) cb.checked = on; });
    }));
  }

  container.querySelectorAll('[data-role]').forEach((btn) => btn.addEventListener('click', () => {
    selected = data.items.find((r) => String(r.id) === btn.dataset.role);
    container.querySelectorAll('[data-role]').forEach((x) => x.classList.toggle('active', x === btn));
    renderEditor();
  }));

  renderEditor();
}

/* =========================================================
   CATEGORIAS, SUBCATEGORIAS E FABRICANTES
   ========================================================= */
export async function renderCategories(container, ctx) {
  const catData = await api.get('/categories');
  const items = catData.items;
  const subcategories = catData.subcategories;
  const brands = catData.brands;
  const canCreate = ctx.can('categories', 'create');
  const canEdit = ctx.can('categories', 'edit');
  const canDelete = ctx.can('categories', 'delete');

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Categorias e listas</h1><p class="subtitle">Configure categorias, campos técnicos por tipo de equipamento, subcategorias e fabricantes usados nos cadastros.</p></div>
      <div class="page-actions">
        ${canCreate ? `<button class="btn" id="newBrand">${icon('tag', 15)}<span>Novo fabricante</span></button>` : ''}
        ${canCreate ? `<button class="btn btn-primary" id="newCategory">${icon('plus', 15)}<span>Nova categoria</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('tag', 15)}</div></div><div><div class="stat-value">${items.length}</div><div class="stat-label">Categorias</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('layers', 15)}</div></div><div><div class="stat-value">${subcategories.length}</div><div class="stat-label">Subcategorias</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('award', 15)}</div></div><div><div class="stat-value">${brands.length}</div><div class="stat-label">Fabricantes</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('package', 15)}</div></div><div><div class="stat-value">${items.reduce((s, c) => s + c.equipment_count, 0)}</div><div class="stat-label">Equipamentos classificados</div></div></div>
    </div>

    <div class="detail-layout">
      <div class="flex-col gap-16">
        <div class="card">
          <div class="section-head" style="padding:18px 20px;margin:0;border-bottom:1px solid var(--border)"><div><h2 style="font-size:15px">Categorias de equipamento</h2><div class="small muted mt-4">Cada categoria pode ter campos técnicos próprios, exibidos no cadastro do equipamento.</div></div></div>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Categoria</th><th>Campos técnicos</th><th class="num">Equipamentos</th><th>Status</th>${canEdit || canDelete ? '<th></th>' : ''}</tr></thead>
            <tbody>${items.length ? items.map((c) => `<tr>
              <td><div class="flex items-center gap-10"><span class="ec-icon" style="width:34px;height:34px;flex-basis:34px">${icon(c.icon || 'box', 16)}</span><div><div class="cell-main" style="font-weight:600">${esc(c.name)}</div><span class="cell-sub">Ordem ${c.sort}${c.technical_schema.length ? ` · ${c.technical_schema.length} campo(s)` : ''}</span></div></div></td>
              <td class="small">${c.technical_schema.length ? c.technical_schema.map((f) => `<span class="chip" style="margin:2px 2px 0 0">${esc(f.label)}</span>`).join('') : '<span class="muted">Nenhum campo extra</span>'}</td>
              <td class="num">${c.equipment_count}</td>
              <td>${c.active ? '<span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Ativa</span>' : '<span class="badge">Inativa</span>'}</td>
              ${canEdit || canDelete ? `<td><div class="actions">
                ${canEdit ? `<button class="icon-btn plain" data-edit-cat="${c.id}" title="Editar" style="width:30px;height:30px">${icon('edit', 15)}</button>` : ''}
                ${canDelete ? `<button class="icon-btn plain" data-del-cat="${c.id}" title="Excluir" style="width:30px;height:30px;color:var(--red)">${icon('trash', 15)}</button>` : ''}
              </div></td>` : ''}
            </tr>`).join('') : `<tr><td colspan="5">${emptyState('tag', 'Nenhuma categoria', 'Cadastre categorias para classificar os equipamentos.')}</td></tr>`}</tbody>
          </table></div>
        </div>

        <div class="card">
          <div class="section-head" style="padding:18px 20px;margin:0;border-bottom:1px solid var(--border)"><div><h2 style="font-size:15px">Subcategorias</h2><div class="small muted mt-4">Detalhamento opcional dentro de cada categoria.</div></div></div>
          <div class="card-pad">
            ${items.map((c) => {
              const subs = subcategories.filter((s) => s.category_id === c.id);
              return `<div class="subcat-group">
                <div class="subcat-head"><span>${icon(c.icon || 'box', 14)} <b>${esc(c.name)}</b></span><span class="small muted">${subs.length} subcategoria(s)</span></div>
                <div class="tag-list">
                  ${subs.map((s) => `<span class="tag">${esc(s.name)}${canDelete ? ` <button data-del-sub="${s.id}" title="Remover">${icon('x', 10)}</button>` : ''}</span>`).join('')}
                  ${canCreate ? `<button class="btn btn-sm btn-ghost" data-add-sub="${c.id}">${icon('plus', 12)} Adicionar</button>` : ''}
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="detail-side">
        <div class="side-card">
          <div class="flex items-center justify-between mb-8"><h3>Fabricantes</h3>${canCreate ? `<button class="icon-btn plain" id="newBrandSide" style="width:28px;height:28px" title="Novo fabricante">${icon('plus', 15)}</button>` : ''}</div>
          <div class="tag-list" style="margin-top:0">
            ${brands.length ? brands.map((b) => `<span class="tag">${esc(b.name)}${b.active ? '' : ' (inativo)'}${canDelete ? ` <button data-del-brand="${b.id}" title="Remover">${icon('x', 10)}</button>` : ''}</span>`).join('') : '<span class="small muted">Nenhum fabricante cadastrado.</span>'}
          </div>
        </div>
        <div class="side-card">
          <h3>Dicas</h3>
          <p class="small muted">Campos técnicos personalizados permitem registrar detalhes como memória, processador, potência ou número de portas. Eles aparecem na ficha do equipamento e podem ser usados em filtros.</p>
        </div>
      </div>
    </div>`;

  container.querySelector('#newCategory')?.addEventListener('click', () => openCategoryModal(null, ctx));
  container.querySelector('#newBrand')?.addEventListener('click', () => openBrandModal(ctx));
  container.querySelector('#newBrandSide')?.addEventListener('click', () => openBrandModal(ctx));
  container.querySelectorAll('[data-edit-cat]').forEach((b) => b.addEventListener('click', () => openCategoryModal(items.find((c) => String(c.id) === b.dataset.editCat), ctx)));
  container.querySelectorAll('[data-del-cat]').forEach((b) => b.addEventListener('click', async () => {
    const cat = items.find((c) => String(c.id) === b.dataset.delCat);
    if (!await confirmDialog({ title: 'Excluir categoria', message: `Excluir a categoria <strong>${esc(cat.name)}</strong>?`, danger: true, confirmLabel: 'Excluir', details: cat.equipment_count ? 'Como existem equipamentos vinculados, a categoria será apenas desativada.' : 'A categoria será removida permanentemente.' })) return;
    try { const res = await api.del(`/categories/${cat.id}`); toast(res.message); ctx.navigate('/categories', { replace: true }); } catch (err) { toast(err.message, 'error'); }
  }));
  container.querySelectorAll('[data-add-sub]').forEach((b) => b.addEventListener('click', () => openSubcategoryModal(Number(b.dataset.addSub), ctx)));
  container.querySelectorAll('[data-del-sub]').forEach((b) => b.addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Remover subcategoria', message: 'Remover esta subcategoria?', danger: true, confirmLabel: 'Remover' })) return;
    try { const res = await api.del(`/subcategories/${b.dataset.delSub}`); toast(res.message); ctx.navigate('/categories', { replace: true }); } catch (err) { toast(err.message, 'error', 6000); }
  }));
  container.querySelectorAll('[data-del-brand]').forEach((b) => b.addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Remover fabricante', message: 'Remover este fabricante?', danger: true, confirmLabel: 'Remover', details: 'Se estiver em uso, ele será apenas desativado.' })) return;
    try { const res = await api.del(`/brands/${b.dataset.delBrand}`); toast(res.message); ctx.navigate('/categories', { replace: true }); } catch (err) { toast(err.message, 'error', 6000); }
  }));
}

function openCategoryModal(cat, ctx) {
  const isEdit = !!cat;
  let schema = cat ? cat.technical_schema.map((f) => ({ ...f })) : [];
  const modal = openModal({
    title: isEdit ? 'Editar categoria' : 'Nova categoria',
    subtitle: 'Defina os campos técnicos que serão solicitados no cadastro de equipamentos desta categoria.',
    size: 'lg',
    body: `<form id="categoryForm" class="form-grid">
      ${field({ name: 'name', label: 'Nome da categoria', required: true, value: cat?.name, placeholder: 'Ex.: Notebook' })}
      ${field({ name: 'icon', label: 'Ícone', type: 'select', value: cat?.icon || 'box', options: ['box', 'monitor', 'laptop', 'printer', 'smartphone', 'server', 'wifi', 'phone', 'tablet', 'keyboard', 'mouse', 'headphones', 'hardDrive', 'cpu', 'package', 'tag'].map((i) => ({ value: i, label: i })) })}
      ${field({ name: 'sort', label: 'Ordem de exibição', type: 'number', value: cat?.sort ?? 0 })}
      <div class="field"><label class="switch"><input type="checkbox" name="active" ${cat ? (cat.active ? 'checked' : '') : 'checked'}><span class="track"></span> Categoria ativa</label></div>
      <div class="field span-2"><div class="section-head" style="margin-bottom:8px"><label style="font-size:12px;font-weight:600">Campos técnicos personalizados</label><button type="button" class="btn btn-sm btn-ghost" id="addSchemaField">${icon('plus', 12)} Adicionar campo</button></div>
        <div id="schemaEditor" class="schema-editor"></div>
        <span class="hint">Exemplos: Memória RAM, Processador, Capacidade, Portas, Voltagem. Cada campo aparece na ficha do equipamento.</span></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveCategory">${icon('check', 15)} Salvar categoria</button>`,
    onMount(el, close) {
      const editor = el.querySelector('#schemaEditor');
      const renderSchema = () => {
        editor.innerHTML = schema.length ? schema.map((f, i) => `<div class="schema-row" data-i="${i}">
          <input placeholder="chave (ex: ram)" value="${esc(f.key || '')}" data-schema="key">
          <input placeholder="Rótulo exibido" value="${esc(f.label || '')}" data-schema="label">
          <select data-schema="type">${[['text', 'Texto'], ['number', 'Número'], ['select', 'Seleção'], ['textarea', 'Texto longo']].map(([v, l]) => `<option value="${v}" ${f.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <input placeholder="Opções separadas por vírgula (seleção)" value="${esc((f.options || []).join(', '))}" data-schema="options">
          <button type="button" class="icon-btn plain" data-remove-schema="${i}" style="color:var(--red)">${icon('x', 14)}</button>
        </div>`).join('') : '<div class="small muted">Nenhum campo personalizado. A categoria usará apenas os campos padrão.</div>';
        editor.querySelectorAll('[data-remove-schema]').forEach((b) => b.addEventListener('click', () => { schema.splice(Number(b.dataset.removeSchema), 1); renderSchema(); }));
        editor.querySelectorAll('[data-schema]').forEach((input) => {
          const i = Number(input.closest('.schema-row').dataset.i);
          input.addEventListener('input', () => {
            const key = input.dataset.schema;
            if (key === 'options') schema[i].options = input.value.split(',').map((s) => s.trim()).filter(Boolean);
            else schema[i][key] = input.value;
          });
        });
      };
      renderSchema();
      el.querySelector('#addSchemaField').addEventListener('click', () => {
        schema.push({ key: '', label: '', type: 'text', options: [] });
        renderSchema();
        const rows = editor.querySelectorAll('.schema-row');
        rows[rows.length - 1]?.querySelector('[data-schema="key"]')?.focus();
      });
      el.querySelector('#saveCategory').addEventListener('click', async (e) => {
        const form = el.querySelector('#categoryForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        values.icon = values.icon || 'box';
        values.sort = Number(values.sort) || 0;
        values.technical_schema = schema.filter((f) => f.key && f.label);
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = isEdit ? await api.put(`/categories/${cat.id}`, values) : await api.post('/categories', values);
          toast(res.message); close();
          refreshMeta(); ctx.navigate('/categories', { replace: true });
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
  return modal;
}

function openSubcategoryModal(categoryId, ctx) {
  openModal({
    title: 'Nova subcategoria',
    size: 'md',
    body: `<form id="subForm">${field({ name: 'name', label: 'Nome da subcategoria', required: true, placeholder: 'Ex.: Ultrabook' })}</form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveSub">${icon('check', 15)} Salvar</button>`,
    onMount(el, close) {
      const form = el.querySelector('#subForm');
      el.querySelector('#saveSub').addEventListener('click', async (e) => {
        const values = serializeForm(form);
        if (!values.name) { toast('Informe o nome.', 'warning'); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.post(`/categories/${categoryId}/subcategories`, values); toast(res.message); close(); refreshMeta(); ctx.navigate('/categories', { replace: true }); } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

function openBrandModal(ctx) {
  openModal({
    title: 'Novo fabricante',
    size: 'md',
    body: `<form id="brandForm">${field({ name: 'name', label: 'Nome do fabricante', required: true, placeholder: 'Ex.: Dell, HP, Lenovo...' })}</form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveBrand">${icon('check', 15)} Salvar</button>`,
    onMount(el, close) {
      const form = el.querySelector('#brandForm');
      el.querySelector('#saveBrand').addEventListener('click', async (e) => {
        const values = serializeForm(form);
        if (!values.name) { toast('Informe o nome do fabricante.', 'warning'); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.post('/brands', values); toast(res.message); close(); refreshMeta(); ctx.navigate('/categories', { replace: true }); } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

async function refreshMeta() {
  try { const meta = await api.get('/meta'); setMetaCache(meta); } catch { /* ignore */ }
}

/* =========================================================
   CONFIGURAÇÕES
   ========================================================= */
export async function renderSettings(container, ctx) {
  const [data, info, demo, email] = await Promise.all([
    api.get('/settings'), api.get('/admin/info'), api.get('/admin/demo-count'),
    ctx.user.role === 'admin' ? api.get('/email/settings') : null,
  ]);
  const s = data.settings;
  const canEdit = ctx.can('settings', 'edit');

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Configurações do sistema</h1><p class="subtitle">Identidade visual, regras de negócio, e-mail, segurança e manutenção do banco de dados.</p></div>
    </div>

    <div class="settings-layout">
      <nav class="settings-nav" id="settingsNav">
        <button class="active" data-settings-tab="general">${icon('settings', 15)} Geral e identidade</button>
        <button data-settings-tab="labels">${icon('tag', 15)} Rótulos e status</button>
        <button data-settings-tab="lists">${icon('list', 15)} Listas auxiliares</button>
        ${email ? `<button data-settings-tab="email">${icon('mail', 15)} E-mail e convites</button>` : ''}
        <button data-settings-tab="security">${icon('shield', 15)} Segurança</button>
        <button data-settings-tab="data">${icon('database', 15)} Dados e backup</button>
      </nav>
      <div class="settings-panel" id="settingsPanel"></div>
    </div>`;

  const panel = container.querySelector('#settingsPanel');
  container.querySelectorAll('[data-settings-tab]').forEach((b) => b.addEventListener('click', () => {
    container.querySelectorAll('[data-settings-tab]').forEach((x) => x.classList.toggle('active', x === b));
    panel.innerHTML = tabHtml(b.dataset.settingsTab);
    bindTab(b.dataset.settingsTab);
  }));
  panel.innerHTML = tabHtml('general');
  bindTab('general');

  function tabHtml(tab) {
    if (tab === 'general') {
      return `<form id="generalForm">
        <div class="settings-section">
          <h3>Identidade da empresa</h3>
          <p class="desc">Aparece na barra lateral, nas etiquetas e nos relatórios impressos.</p>
          <div class="flex gap-20 items-center mb-16 flex-wrap">
            <div class="logo-preview">${s.company_logo ? `<img src="${esc(s.company_logo)}" alt="Logo">` : icon('monitor', 24)}</div>
            <div class="flex-col gap-6">
              <input type="file" id="logoFile" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden>
              ${canEdit ? `<div class="flex gap-6"><button type="button" class="btn btn-sm" id="uploadLogo">${icon('upload', 14)} Enviar logotipo</button>${s.company_logo ? `<button type="button" class="btn btn-sm btn-ghost" id="removeLogo">${icon('trash', 14)} Remover</button>` : ''}</div>` : ''}
              <span class="tiny muted">PNG, JPG, WEBP, GIF ou SVG · até 3 MB</span>
            </div>
          </div>
          <div class="form-grid">
            ${field({ name: 'company_name', label: 'Nome da empresa', required: true, value: s.company_name || '', span: 2, disabled: !canEdit })}
            ${field({ name: 'company_subtitle', label: 'Subtítulo / descrição', value: s.company_subtitle || '', span: 2, disabled: !canEdit })}
          </div>
        </div>
        <div class="settings-section">
          <h3>Regras e códigos</h3>
          <p class="desc">O código de patrimônio é gerado automaticamente no formato PREFIXO-0000.</p>
          <div class="form-grid">
            ${field({ name: 'equipment_prefix', label: 'Prefixo dos códigos', value: s.equipment_prefix || 'TI', hint: '2 a 8 letras ou números. Ex.: TI → TI-0001', maxlength: 8, disabled: !canEdit })}
            ${field({ name: 'stale_days', label: 'Dias para considerar equipamento parado', type: 'number', min: 1, max: 3650, value: s.stale_days || 90, disabled: !canEdit })}
          </div>
        </div>
        ${canEdit ? `<div class="flex gap-8"><button type="button" class="btn btn-primary" id="saveGeneral">${icon('check', 15)} Salvar configurações</button></div>` : ''}
      </form>`;
    }
    if (tab === 'labels') {
      const groups = [
        ['status_meta', 'Situações do equipamento', 'Disponível, em uso, manutenção, descarte...'],
        ['condition_meta', 'Condições físicas', 'Novo, bom, regular, danificado...'],
        ['movement_meta', 'Tipos de movimentação', 'Entrega, devolução, transferência...'],
        ['maintenance_meta', 'Situações de manutenção', 'Aberta, em andamento, concluída...'],
      ];
      return `<form id="labelsForm">
        ${groups.map(([key, title, desc]) => `<div class="settings-section">
          <h3>${esc(title)}</h3><p class="desc">${esc(desc)}</p>
          <div class="label-editor">
            ${Object.entries(s[key] || {}).map(([k, v]) => `<div class="label-row">
              <span class="lr-key mono">${esc(k)}</span>
              <input name="${key}.${k}" value="${esc(v.label || k)}" maxlength="60" placeholder="Rótulo exibido" ${canEdit ? '' : 'disabled'}>
              <span class="badge" style="color:var(--${v.color || 'gray'});background:var(--${v.color || 'gray'}-soft)"><span class="dot"></span>${esc(v.label || k)}</span>
            </div>`).join('')}
          </div>
        </div>`).join('')}
        <div class="alert-box info mb-16">${icon('info', 17)}<div>Os rótulos alteram apenas o texto exibido no sistema. As chaves internas permanecem as mesmas para preservar relatórios e histórico.</div></div>
        ${canEdit ? `<button type="button" class="btn btn-primary" id="saveLabels">${icon('check', 15)} Salvar rótulos</button>` : ''}
      </form>`;
    }
    if (tab === 'lists') {
      return `<form id="listsForm">
        <div class="settings-section">
          <h3>Motivos de descarte</h3>
          <p class="desc">Sugestões exibidas ao solicitar a baixa de um equipamento.</p>
          ${canEdit ? `<div class="tag-input"><input id="newDisposalReason" placeholder="Novo motivo de descarte..."><button type="button" class="btn" id="addDisposalReason">${icon('plus', 14)} Adicionar</button></div>` : ''}
          <div class="tag-list" id="disposalReasonsList">${(s.disposal_reasons || []).map((r, i) => `<span class="tag">${esc(r)}${canEdit ? ` <button type="button" data-remove-reason="${i}">${icon('x', 10)}</button>` : ''}</span>`).join('') || '<span class="small muted">Nenhum motivo cadastrado.</span>'}</div>
        </div>
        <div class="settings-section">
          <h3>Tipos de manutenção</h3>
          <p class="desc">Opções exibidas ao abrir uma ordem de serviço.</p>
          ${canEdit ? `<div class="tag-input"><input id="newMaintType" placeholder="Novo tipo de manutenção..."><button type="button" class="btn" id="addMaintType">${icon('plus', 14)} Adicionar</button></div>` : ''}
          <div class="tag-list" id="maintTypesList">${(s.maintenance_types || []).map((r, i) => `<span class="tag">${esc(r)}${canEdit ? ` <button type="button" data-remove-mtype="${i}">${icon('x', 10)}</button>` : ''}</span>`).join('') || '<span class="small muted">Nenhum tipo cadastrado.</span>'}</div>
        </div>
        ${canEdit ? `<button type="button" class="btn btn-primary" id="saveLists">${icon('check', 15)} Salvar listas</button>` : ''}
      </form>`;
    }
    if (tab === 'email') {
      if (!email) return `<div class="alert-box warning">${icon('alertTriangle', 17)}<div>Não foi possível carregar as configurações de e-mail.</div></div>`;
      const c = email.config;
      return `<form id="emailForm">
        <div class="settings-section">
          <h3>Servidor de envio</h3>
          <p class="desc">Usado para convites, recuperação de senha e notificações. A senha SMTP é armazenada criptografada.</p>
          <div class="form-grid">
            ${field({ name: 'mail_transport', label: 'Modo de envio', type: 'select', value: c.mail_transport, options: [{ value: 'smtp', label: 'SMTP (produção)' }, { value: 'file', label: 'Arquivo local (testes)' }], hint: 'No modo local, os e-mails são gravados em data/mail-outbox.', disabled: !canEdit })}
            ${field({ name: 'smtp_secure', label: 'Segurança', type: 'select', value: c.smtp_secure, options: [{ value: 'starttls', label: 'STARTTLS' }, { value: 'ssl', label: 'SSL/TLS' }, { value: 'none', label: 'Sem criptografia' }], disabled: !canEdit })}
            ${field({ name: 'smtp_host', label: 'Servidor SMTP', value: c.smtp_host, placeholder: 'smtp.empresa.com', disabled: !canEdit })}
            ${field({ name: 'smtp_port', label: 'Porta', type: 'number', value: c.smtp_port, min: 1, max: 65535, disabled: !canEdit })}
            ${field({ name: 'smtp_user', label: 'Usuário SMTP', value: c.smtp_user, autocomplete: 'off', disabled: !canEdit })}
            ${field({ name: 'smtp_pass', label: 'Senha / credencial de aplicativo', type: 'password', placeholder: c.smtp_has_password ? '•••••••• (deixe em branco para manter)' : 'Informe a senha SMTP', disabled: !canEdit })}
          </div>
        </div>
        <div class="settings-section">
          <h3>Remetente e links</h3>
          <div class="form-grid">
            ${field({ name: 'mail_from_email', label: 'E-mail remetente', type: 'email', value: c.mail_from_email, placeholder: 'nao-responda@empresa.com', disabled: !canEdit })}
            ${field({ name: 'mail_from_name', label: 'Nome do remetente', value: c.mail_from_name, disabled: !canEdit })}
            ${field({ name: 'mail_reply_to', label: 'Responder para (opcional)', type: 'email', value: c.mail_reply_to, disabled: !canEdit })}
            ${field({ name: 'app_url', label: 'URL pública do sistema', value: c.app_url, placeholder: 'https://inventario.empresa.com', hint: 'Usada nos links de convite e recuperação.', disabled: !canEdit })}
            ${field({ name: 'support_email', label: 'E-mail de suporte', type: 'email', value: c.support_email, disabled: !canEdit })}
            ${field({ name: 'support_phone', label: 'Telefone de suporte', value: c.support_phone, disabled: !canEdit })}
            ${field({ name: 'invite_ttl_hours', label: 'Validade do convite (horas)', type: 'number', min: 1, max: 168, value: c.invite_ttl_hours, disabled: !canEdit })}
            ${field({ name: 'reset_ttl_minutes', label: 'Validade da recuperação (minutos)', type: 'number', min: 15, max: 30, value: Math.min(30, c.reset_ttl_minutes), disabled: !canEdit })}
          </div>
        </div>
        ${canEdit ? `<div class="flex gap-8 mb-16"><button type="button" class="btn btn-primary" id="saveEmail">${icon('check', 15)} Salvar configurações de e-mail</button></div>
        <div class="settings-section">
          <h3>Teste de envio</h3>
          <p class="desc">Valida a conexão e envia uma mensagem de teste.</p>
          <div class="tag-input"><input type="email" id="testEmailTo" value="${esc(ctx.user.email)}" placeholder="destinatario@empresa.com"><button type="button" class="btn" id="sendTestEmail">${icon('send', 14)} Enviar teste</button></div>
        </div>` : ''}
        <div class="settings-section">
          <h3>Modelos de e-mail</h3>
          <p class="desc">Modelos profissionais com a identidade do sistema.</p>
          <div class="tag-list">${email.templates.map((t) => `<span class="chip">${icon('mail', 12)} ${esc(t.label)}</span>`).join('')}</div>
        </div>
        <div class="settings-section">
          <h3>Últimos envios</h3>
          <div class="table-wrap"><table class="data compact">
            <thead><tr><th>Destinatário</th><th>Modelo</th><th>Situação</th><th>Data</th></tr></thead>
            <tbody>${email.log.length ? email.log.map((l) => `<tr>
              <td class="small">${esc(l.to_email)}</td>
              <td class="small">${esc(l.template || '—')}</td>
              <td>${l.status === 'failed' ? `<span class="badge red">Falhou</span>` : l.status === 'file' ? `<span class="badge amber">Arquivo local</span>` : `<span class="badge green">Enviado</span>`}${l.error ? `<div class="cell-sub">${esc(l.error)}</div>` : ''}</td>
              <td class="small nowrap">${fmtDateTime(l.created_at)}</td>
            </tr>`).join('') : '<tr><td colspan="4" class="muted small">Nenhum envio registrado.</td></tr>'}</tbody>
          </table></div>
        </div>
      </form>`;
    }
    if (tab === 'security') {
      return `<form id="securityForm">
        <div class="settings-section">
          <h3>Política de senha</h3>
          <p class="desc">A senha deve ter no mínimo 10 caracteres, com maiúscula, minúscula, número e caractere especial. O hash usa scrypt com parâmetros reforçados.</p>
          <div class="form-grid">
            ${field({ name: 'password_min_length', label: 'Tamanho mínimo da senha', type: 'number', min: 10, max: 64, value: s.password_min_length || 10, disabled: !canEdit })}
          </div>
        </div>
        <div class="settings-section">
          <h3>Proteção contra força bruta</h3>
          <p class="desc">Após o limite de tentativas, a conta é temporariamente bloqueada.</p>
          <div class="form-grid">
            ${field({ name: 'login_max_attempts', label: 'Tentativas antes do bloqueio', type: 'number', min: 3, max: 10, value: s.login_max_attempts || 5, disabled: !canEdit })}
            ${field({ name: 'login_lock_minutes', label: 'Minutos de bloqueio', type: 'number', min: 1, max: 120, value: s.login_lock_minutes || 15, disabled: !canEdit })}
          </div>
        </div>
        <div class="settings-section">
          <h3>Sessões e tokens</h3>
          <div class="info-grid">
            <div class="info-item"><div class="k">Sessão normal</div><div class="v">12 horas</div></div>
            <div class="info-item"><div class="k">Manter conectado</div><div class="v">30 dias</div></div>
            <div class="info-item"><div class="k">Invalidação</div><div class="v">Troca de senha, bloqueio ou desativação encerram todas as sessões</div></div>
            <div class="info-item"><div class="k">Tokens de convite/redefinição</div><div class="v">Uso único, armazenados apenas como hash</div></div>
          </div>
        </div>
        ${canEdit ? `<button type="button" class="btn btn-primary" id="saveSecurity">${icon('check', 15)} Salvar segurança</button>` : ''}
      </form>`;
    }
    // data
    return `<div class="settings-section">
        <h3>Informações do banco de dados</h3>
        <p class="desc">Todos os dados são gravados em SQLite no servidor local.</p>
        <div class="info-grid">
          <div class="info-item"><div class="k">Arquivo</div><div class="v mono small">data/inventario.db</div></div>
          <div class="info-item"><div class="k">Tamanho</div><div class="v">${(info.dbSize / 1024 / 1024).toFixed(2)} MB</div></div>
          <div class="info-item"><div class="k">Equipamentos ativos</div><div class="v">${fmtNumber(info.counts.equipment)}</div></div>
          <div class="info-item"><div class="k">Movimentações</div><div class="v">${fmtNumber(info.counts.movements)}</div></div>
          <div class="info-item"><div class="k">Manutenções</div><div class="v">${fmtNumber(info.counts.maintenance)}</div></div>
          <div class="info-item"><div class="k">Descartes</div><div class="v">${fmtNumber(info.counts.disposals)}</div></div>
          <div class="info-item"><div class="k">Anexos</div><div class="v">${fmtNumber(info.counts.attachments)}</div></div>
          <div class="info-item"><div class="k">Registros de auditoria</div><div class="v">${fmtNumber(info.counts.audit)}</div></div>
          <div class="info-item"><div class="k">Usuários</div><div class="v">${fmtNumber(info.counts.users)}</div></div>
          <div class="info-item"><div class="k">Versão do sistema</div><div class="v">${esc(info.version)}</div></div>
          <div class="info-item"><div class="k">Node.js</div><div class="v">${esc(info.node)}</div></div>
        </div>
      </div>
      <div class="settings-section">
        <h3>Backup</h3>
        <p class="desc">Baixe uma cópia completa do banco de dados para guardar em local seguro.</p>
        ${ctx.user.role === 'admin' && canEdit ? `<button class="btn btn-primary" id="backupBtn">${icon('download', 15)} Baixar backup do banco</button>` : ''}
        <span class="small muted" style="margin-left:10px">Recomendado antes de remover dados de demonstração.</span>
      </div>
      <div class="settings-section">
        <h3 style="color:var(--red)">Dados de demonstração</h3>
        <p class="desc">O sistema foi entregue com equipamentos e colaboradores marcados como demonstração. Remova-os antes de começar a usar em produção.</p>
        <div class="alert-box ${demo.equipment ? 'warning' : 'info'} mb-16">${icon(demo.equipment ? 'alertTriangle' : 'checkCircle', 17)}<div>${demo.equipment} equipamento(s) e ${demo.collaborators} colaborador(es) de demonstração no banco. Equipamentos reais <strong>nunca</strong> são afetados.</div></div>
        ${canEdit ? `<button class="btn btn-danger" id="purgeDemo" ${demo.equipment ? '' : 'disabled'}>${icon('trash', 15)} Remover dados de demonstração</button>` : ''}
      </div>
      <div class="settings-section">
        <h3>Servidor</h3>
        <p class="desc">Informações de execução. Reinicie o processo após alterações estruturais.</p>
        <div class="flex gap-8 flex-wrap">
          <span class="chip">${icon('clock', 13)} Ativo há ${Math.floor(info.uptime / 60)} min</span>
          <span class="chip">${icon('server', 13)} Node ${esc(info.node)}</span>
          <span class="chip">${icon('shield', 13)} Auditoria ativa</span>
        </div>
      </div>`;
  }

  function bindTab(tab) {
    if (tab === 'general') {
      const form = panel.querySelector('#generalForm');
      const logoFile = panel.querySelector('#logoFile');
      panel.querySelector('#uploadLogo')?.addEventListener('click', () => logoFile.click());
      logoFile?.addEventListener('change', async () => {
        const file = logoFile.files[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('logo', file);
        try {
          const res = await api.upload('/settings/logo', fd);
          toast(res.message);
          refreshMeta();
          ctx.navigate('/settings', { replace: true });
        } catch (err) { toast(err.message, 'error', 6000); }
      });
      panel.querySelector('#removeLogo')?.addEventListener('click', async () => {
        try { const res = await api.del('/settings/logo'); toast(res.message); refreshMeta(); ctx.navigate('/settings', { replace: true }); } catch (err) { toast(err.message, 'error'); }
      });
      panel.querySelector('#saveGeneral')?.addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put('/settings', values); toast(res.message); refreshMeta(); btn.disabled = false; }
        catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    }

    if (tab === 'labels') {
      const form = panel.querySelector('#labelsForm');
      panel.querySelector('#saveLabels')?.addEventListener('click', async (e) => {
        const payload = {};
        ['status_meta', 'condition_meta', 'movement_meta', 'maintenance_meta'].forEach((group) => { payload[group] = {}; });
        for (const input of form.querySelectorAll('input[name]')) {
          const [group, key] = input.name.split('.');
          payload[group][key] = { label: input.value };
        }
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put('/settings', payload); toast(res.message); refreshMeta(); ctx.navigate('/settings', { replace: true }); }
        catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      });
    }

    if (tab === 'lists') {
      let reasons = [...(s.disposal_reasons || [])];
      let mtypes = [...(s.maintenance_types || [])];
      const renderReasons = () => {
        panel.querySelector('#disposalReasonsList').innerHTML = reasons.length
          ? reasons.map((r, i) => `<span class="tag">${esc(r)}${canEdit ? ` <button type="button" data-remove-reason="${i}">${icon('x', 10)}</button>` : ''}</span>`).join('')
          : '<span class="small muted">Nenhum motivo cadastrado.</span>';
        panel.querySelectorAll('[data-remove-reason]').forEach((b) => b.addEventListener('click', () => { reasons.splice(Number(b.dataset.removeReason), 1); renderReasons(); }));
      };
      const renderTypes = () => {
        panel.querySelector('#maintTypesList').innerHTML = mtypes.length
          ? mtypes.map((r, i) => `<span class="tag">${esc(r)}${canEdit ? ` <button type="button" data-remove-mtype="${i}">${icon('x', 10)}</button>` : ''}</span>`).join('')
          : '<span class="small muted">Nenhum tipo cadastrado.</span>';
        panel.querySelectorAll('[data-remove-mtype]').forEach((b) => b.addEventListener('click', () => { mtypes.splice(Number(b.dataset.removeMtype), 1); renderTypes(); }));
      };
      renderReasons(); renderTypes();
      const addReason = () => {
        const input = panel.querySelector('#newDisposalReason');
        const v = input.value.trim();
        if (!v) return;
        reasons.push(v); input.value = ''; renderReasons();
      };
      const addType = () => {
        const input = panel.querySelector('#newMaintType');
        const v = input.value.trim();
        if (!v) return;
        mtypes.push(v); input.value = ''; renderTypes();
      };
      panel.querySelector('#addDisposalReason')?.addEventListener('click', addReason);
      panel.querySelector('#newDisposalReason')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addReason(); } });
      panel.querySelector('#addMaintType')?.addEventListener('click', addType);
      panel.querySelector('#newMaintType')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addType(); } });
      panel.querySelector('#saveLists')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await api.put('/settings', { disposal_reasons: reasons, maintenance_types: mtypes });
          toast(res.message); refreshMeta(); btn.disabled = false;
        } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      });
    }

    if (tab === 'email') {
      const form = panel.querySelector('#emailForm');
      panel.querySelector('#saveEmail')?.addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        for (const key of ['smtp_port', 'invite_ttl_hours', 'reset_ttl_minutes']) {
          if (values[key] !== undefined && values[key] !== '') values[key] = Number(values[key]);
        }
        if (!values.smtp_pass) delete values.smtp_pass;
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put('/email/settings', values); toast(res.message); ctx.navigate('/settings', { replace: true }); }
        catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error', 7000); btn.disabled = false; }
      });
      panel.querySelector('#sendTestEmail')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const to = panel.querySelector('#testEmailTo').value.trim();
        btn.disabled = true;
        try { const res = await api.post('/email/test', { to }); toast(res.message, 'success', 8000); }
        catch (err) { toast(err.message, 'error', 8000); }
        finally { btn.disabled = false; }
      });
    }

    if (tab === 'security') {
      const form = panel.querySelector('#securityForm');
      panel.querySelector('#saveSecurity')?.addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        for (const key of Object.keys(values)) values[key] = Number(values[key]);
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put('/settings', values); toast(res.message); btn.disabled = false; }
        catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    }

    if (tab === 'data') {
      panel.querySelector('#backupBtn')?.addEventListener('click', () => { download('/api/admin/backup'); toast('Backup iniciado. Verifique seus downloads.'); });
      const purge = panel.querySelector('#purgeDemo');
      if (purge) purge.addEventListener('click', async () => {
        if (!await confirmDialog({
          title: 'Remover dados de demonstração',
          message: 'Remover todos os equipamentos e colaboradores de demonstração?',
          danger: true, confirmLabel: 'Remover dados demo',
          details: 'Esta ação é irreversível. Somente registros marcados como demonstração serão apagados. Equipamentos, movimentações e históricos reais são preservados. Recomendamos baixar um backup antes.',
        })) return;
        try { const res = await api.post('/admin/demo/remove'); toast(res.message, 'success', 7000); ctx.navigate('/settings', { replace: true }); } catch (err) { toast(err.message, 'error'); }
      });
    }
  }
}
