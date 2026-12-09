import { api, qs, download } from '../api.js';
import {
  esc, icon, avatar, fmtDate, fmtDateTime, fmtMoney, getMeta, emptyState, openModal,
  confirmDialog, toast, field, serializeForm, clearFormErrors, showFormErrors,
  statusBadge, conditionBadge, mountEquipmentPicker, paginationHtml, bindPagination, initials,
} from '../ui.js';

function canWrite(ctx) { return ctx.can('collaborators', 'edit'); }
function isAdmin(ctx) { return ctx.can('collaborators', 'delete'); }

export async function renderCollaborators(container, ctx) {
  const meta = getMeta();
  const query = { ...ctx.query };
  const data = await api.get(`/collaborators${qs(query)}`);
  const items = data.items;
  const write = canWrite(ctx);
  const canCreate = ctx.can('collaborators', 'create');
  const onlyEquipped = query.with_equipment === '1';
  const totalEquipment = items.reduce((s, c) => s + c.equipment_count, 0);

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Colaboradores</h1><p class="subtitle">Cadastre responsáveis, acompanhe equipamentos vinculados e consulte o histórico de entregas e devoluções.</p></div>
      <div class="page-actions">
        <div class="segmented">
          <a class="btn btn-sm ${!onlyEquipped ? 'btn-primary' : ''}" href="#/collaborators${qs({ ...query, view: null, with_equipment: null })}">${icon('users', 14)} Todos</a>
          <a class="btn btn-sm ${onlyEquipped ? 'btn-primary' : ''}" href="#/collaborators${qs({ ...query, with_equipment: 1 })}">${icon('packageCheck', 14)} Com equipamentos</a>
        </div>
        ${ctx.can('collaborators', 'export') ? `<button class="btn" id="exportCollab">${icon('download', 15)}<span>Exportar</span></button>` : ''}
        ${canCreate ? `<button class="btn btn-primary" id="newCollab">${icon('plus', 15)}<span>Novo colaborador</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('users', 15)}</div></div><div><div class="stat-value">${items.length}</div><div class="stat-label">Colaboradores listados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('userCheck', 15)}</div></div><div><div class="stat-value">${items.filter((c) => c.active).length}</div><div class="stat-label">Ativos</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('package', 15)}</div></div><div><div class="stat-value">${totalEquipment}</div><div class="stat-label">Equipamentos vinculados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('user', 15)}</div></div><div><div class="stat-value">${items.filter((c) => c.equipment_count === 0).length}</div><div class="stat-label">Sem equipamentos</div></div></div>
    </div>

    <form class="filter-bar" id="collabFilter">
      <div class="filter-row">
        <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(query.q || '')}" placeholder="Pesquisar por nome, matrícula, e-mail ou cargo..." style="padding-left:34px"></div>
        <div style="width:210px"><select name="department_id"><option value="">Todos os departamentos</option>${meta.departments.map((d) => `<option value="${d.id}" ${String(query.department_id) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
        <div style="width:170px"><select name="active"><option value="">Todos</option><option value="1" ${query.active === '1' ? 'selected' : ''}>Somente ativos</option><option value="0" ${query.active === '0' ? 'selected' : ''}>Somente inativos</option></select></div>
        <button class="btn btn-primary" type="submit">${icon('filter', 15)} Filtrar</button>
        ${Object.keys(query).length ? `<a class="btn btn-ghost" href="#/collaborators">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
    </form>

    <div class="table-card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Colaborador</th><th>Matrícula</th><th>Departamento</th><th>Unidade</th><th>Cargo</th><th class="num">Equipamentos</th><th class="num">Valor</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${items.length ? items.map((c) => `<tr>
            <td><div class="flex items-center gap-10">${avatar(c.name, 'sm')}<div style="min-width:0"><a class="cell-main" href="#/collaborators/${c.id}" style="text-decoration:none">${esc(c.name)}</a>${c.email ? `<span class="cell-sub">${esc(c.email)}</span>` : ''}</div></div></td>
            <td class="mono small">${esc(c.registration || '—')}</td>
            <td class="small">${esc(c.department_name || '—')}</td>
            <td class="small">${esc(c.unit_name || '—')}</td>
            <td class="small">${esc(c.position || '—')}</td>
            <td class="num">${c.equipment_count ? `<a href="#/collaborators/${c.id}" style="font-weight:700">${c.equipment_count}</a>` : '<span class="muted">0</span>'}</td>
            <td class="num small">${fmtMoney(c.equipment_value)}</td>
            <td>${c.active ? '<span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Ativo</span>' : '<span class="badge">Inativo</span>'}</td>
            <td><div class="actions">
              <a class="icon-btn plain" style="width:30px;height:30px" href="#/collaborators/${c.id}" title="Ficha">${icon('eye', 15)}</a>
              ${write ? `<button class="icon-btn plain" data-edit-collab="${c.id}" title="Editar" style="width:30px;height:30px">${icon('edit', 15)}</button>` : ''}
              ${isAdmin(ctx) ? `<button class="icon-btn plain" data-del-collab="${c.id}" title="Excluir" style="width:30px;height:30px;color:var(--red)">${icon('trash', 15)}</button>` : ''}
            </div></td>
          </tr>`).join('') : `<tr><td colspan="9">${emptyState('users', 'Nenhum colaborador encontrado', 'Ajuste os filtros ou cadastre o primeiro colaborador.')}</td></tr>`}
        </tbody>
      </table></div>
    </div>`;

  container.querySelector('#collabFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = { ...ctx.query };
    for (const [k, v] of Object.entries(values)) { if (v === '') delete next[k]; else next[k] = v; }
    ctx.navigate(`/collaborators${qs(next)}`);
  });
  container.querySelector('#exportCollab')?.addEventListener('click', () => {
    download(`/api/reports/by_collaborator/export${qs({ ...query, format: 'xlsx' })}`);
  });
  const newBtn = container.querySelector('#newCollab');
  if (newBtn) newBtn.addEventListener('click', () => openCollaboratorModal(null, meta, ctx));
  container.querySelectorAll('[data-edit-collab]').forEach((btn) => btn.addEventListener('click', () => {
    openCollaboratorModal(items.find((c) => String(c.id) === btn.dataset.editCollab), meta, ctx);
  }));
  container.querySelectorAll('[data-del-collab]').forEach((btn) => btn.addEventListener('click', async () => {
    const c = items.find((x) => String(x.id) === btn.dataset.delCollab);
    if (!await confirmDialog({
      title: 'Excluir colaborador', message: `Excluir <strong>${esc(c.name)}</strong>?`, danger: true, confirmLabel: 'Excluir',
      details: 'A exclusão é lógica: o histórico é preservado. Colaboradores com equipamentos vinculados não podem ser excluídos antes da devolução.',
    })) return;
    try { const res = await api.del(`/collaborators/${c.id}`); toast(res.message); ctx.navigate('/collaborators', { replace: true }); } catch (err) { toast(err.message, 'error', 6000); }
  }));
}

/* ---------- Modal de colaborador ---------- */
function openCollaboratorModal(collab, meta, ctx) {
  const isEdit = !!collab;
  const filteredDepartments = (unitId) => meta.departments.filter((d) => !unitId || String(d.unit_id) === String(unitId));
  openModal({
    title: isEdit ? 'Editar colaborador' : 'Novo colaborador',
    subtitle: isEdit ? 'Alterações no cadastro não afetam o histórico de equipamentos.' : 'O colaborador poderá receber equipamentos após o cadastro.',
    size: 'lg',
    body: `<form id="collabForm" class="form-grid cols-3">
      ${field({ name: 'name', label: 'Nome completo', required: true, value: collab?.name, span: 2, placeholder: 'Nome do colaborador' })}
      ${field({ name: 'registration', label: 'Matrícula', value: collab?.registration, placeholder: 'Ex.: 10452' })}
      ${field({ name: 'email', label: 'E-mail corporativo', type: 'email', value: collab?.email, placeholder: 'nome@empresa.com' })}
      ${field({ name: 'position', label: 'Cargo', value: collab?.position, placeholder: 'Ex.: Analista de Suporte' })}
      ${field({ name: 'sector', label: 'Setor', value: collab?.sector })}
      ${field({ name: 'unit_id', label: 'Unidade', type: 'select', value: collab?.unit_id, options: [{ value: '', label: 'Selecione...' }, ...meta.units.map((u) => ({ value: u.id, label: u.name }))] })}
      <div class="field"><label>Departamento</label><select name="department_id" id="collabDepartment"><option value="">Sem departamento</option>${filteredDepartments(collab?.unit_id).map((d) => `<option value="${d.id}" ${String(d.id) === String(collab?.department_id || '') ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      ${field({ name: 'room_id', label: 'Sala / local de trabalho', type: 'select', value: collab?.room_id, options: [{ value: '', label: 'Sem sala' }, ...meta.rooms.map((r) => ({ value: r.id, label: `${r.name} — ${r.unit_name || ''}` }))] })}
      ${field({ name: 'extension', label: 'Ramal', value: collab?.extension })}
      ${field({ name: 'phone', label: 'Telefone', value: collab?.phone })}
      ${field({ name: 'notes', label: 'Observações', type: 'textarea', value: collab?.notes, span: 3 })}
      <div class="field span-3"><label class="switch"><input type="checkbox" name="active" ${collab ? (collab.active ? 'checked' : '') : 'checked'}><span class="track"></span> Colaborador ativo</label></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveCollab">${icon('check', 15)} Salvar colaborador</button>`,
    onMount(el, close) {
      const form = el.querySelector('#collabForm');
      const unitSel = form.elements.unit_id;
      const depSel = el.querySelector('#collabDepartment');
      unitSel.addEventListener('change', () => {
        depSel.innerHTML = `<option value="">Sem departamento</option>${filteredDepartments(unitSel.value).map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}`;
      });
      el.querySelector('#saveCollab').addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        values.unit_id = values.unit_id || null; values.department_id = values.department_id || null; values.room_id = values.room_id || null;
        e.currentTarget.disabled = true;
        try {
          const res = isEdit ? await api.put(`/collaborators/${collab.id}`, values) : await api.post('/collaborators', values);
          toast(res.message); close(); ctx.navigate(isEdit ? `/collaborators/${collab.id}` : '/collaborators', { replace: true });
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); e.currentTarget.disabled = false; }
      });
    },
  });
}

/* =========================================================
   FICHA DO COLABORADOR
   ========================================================= */
export async function renderCollaboratorDetail(container, ctx) {
  const id = Number(ctx.params[0]);
  const data = await api.get(`/collaborators/${id}`);
  const c = data.collaborator;
  const meta = getMeta();
  const write = canWrite(ctx);
  const activeEquipment = data.equipment.filter((e) => ['in_use', 'borrowed'].includes(e.status));

  container.innerHTML = `
    <div class="page-head">
      <div><a class="btn btn-sm" href="#/collaborators">${icon('arrowLeft', 14)} Colaboradores</a></div>
      <div class="page-actions">
        <a class="btn" href="mailto:${esc(c.email || '')}" ${c.email ? '' : 'style="display:none"'}>${icon('mail', 15)}<span>Enviar e-mail</span></a>
        ${ctx.can('collaborators', 'print') ? `<button class="btn" id="printCollab">${icon('print', 15)}<span>Imprimir ficha</span></button>` : ''}
        ${write ? `<button class="btn" id="editCollabDetail">${icon('edit', 15)}<span>Editar</span></button>` : ''}
        ${ctx.can('movements', 'create') ? `<button class="btn btn-primary" id="assignEquipment">${icon('userCheck', 15)}<span>Entregar equipamento</span></button>` : ''}
      </div>
    </div>

    <div class="card mb-16">
      <div class="profile-head">
        ${avatar(c.name, 'lg')}
        <div class="profile-info">
          <h1>${esc(c.name)} ${c.active ? '' : '<span class="badge">Inativo</span>'}</h1>
          <div class="sub">${esc(c.position || 'Cargo não informado')}${c.registration ? ` · Matrícula ${esc(c.registration)}` : ''}</div>
          <div class="profile-tags">
            ${c.department_name ? `<span class="chip">${icon('layers', 13)} ${esc(c.department_name)}</span>` : ''}
            ${c.unit_name ? `<span class="chip">${icon('building', 13)} ${esc(c.unit_name)}</span>` : ''}
            ${c.room_name ? `<span class="chip">${icon('mapPin', 13)} ${esc(c.room_name)}</span>` : ''}
            ${c.email ? `<span class="chip">${icon('mail', 13)} ${esc(c.email)}</span>` : ''}
            ${c.extension ? `<span class="chip">${icon('phoneCall', 13)} Ramal ${esc(c.extension)}</span>` : ''}
            ${c.phone ? `<span class="chip">${icon('phone', 13)} ${esc(c.phone)}</span>` : ''}
          </div>
        </div>
        <div class="kpi-row">
          <div class="kpi text-center"><div class="n">${data.stats.current}</div><div class="l">Equipamentos atuais</div></div>
          <div class="kpi text-center"><div class="n">${data.stats.returned}</div><div class="l">Devoluções</div></div>
          <div class="kpi text-center"><div class="n">${data.stats.total_history}</div><div class="l">Movimentações</div></div>
        </div>
      </div>
    </div>

    <div class="detail-layout">
      <div class="flex-col gap-16">
        <div class="card">
          <div class="section-head" style="padding:18px 20px;margin:0;border-bottom:1px solid var(--border)">
            <div><h2 style="font-size:15px">Equipamentos sob responsabilidade</h2><div class="small muted mt-4">${activeEquipment.length} item(ns) em uso ou emprestado(s)</div></div>
            <span class="chip">${fmtMoney(c.equipment_value)} em patrimônio</span>
          </div>
          ${data.equipment.length ? `<div class="table-wrap"><table class="data" style="min-width:640px">
            <thead><tr><th>Equipamento</th><th>Categoria</th><th>Situação</th><th>Condição</th><th>Entrega</th><th></th></tr></thead>
            <tbody>${data.equipment.map((e) => `<tr>
              <td><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)}</a><span class="cell-sub mono">${esc(e.code)}${e.serial_number ? ` · SN ${esc(e.serial_number)}` : ''}</span></td>
              <td class="small">${esc(e.category_name || '—')}</td>
              <td>${statusBadge(e.status)}</td>
              <td>${conditionBadge(e.condition)}</td>
              <td class="small">${e.delivery_date ? fmtDate(e.delivery_date) : '—'}</td>
              <td><a class="icon-btn plain" style="width:30px;height:30px" href="#/equipment/${e.id}" title="Abrir ficha">${icon('eye', 15)}</a></td>
            </tr>`).join('')}</tbody></table></div>`
            : `<div class="card-pad">${emptyState('package', 'Nenhum equipamento vinculado', 'Este colaborador não possui equipamentos no momento.', ctx.can('movements', 'create') ? `<button class="btn btn-primary" id="assignEmpty">Entregar equipamento</button>` : '')}</div>`}
        </div>

        <div class="card card-pad">
          <div class="section-head"><div><h2 style="font-size:15px">Histórico de movimentações</h2><div class="small muted mt-4">Entregas, devoluções e transferências envolvendo este colaborador</div></div><a class="small" href="#/movements?collaborator_id=${c.id}">Ver no módulo</a></div>
          ${data.history.length ? `<div class="timeline">${data.history.map((m) => `<div class="tl-item">
            <div class="tl-dot ${m.to_collaborator_id === c.id ? 'blue' : 'amber'}">${icon(m.to_collaborator_id === c.id ? 'arrowRight' : 'arrowLeft', 10)}</div>
            <div class="tl-title">${esc(m.type === 'delivery' ? 'Entrega' : m.type === 'loan' ? 'Empréstimo' : m.type === 'return' ? 'Devolução' : m.type === 'loan_return' ? 'Devolução de empréstimo' : m.type)} — <a href="#/equipment/${m.equipment_id}">${esc(m.equipment_name)}</a></div>
            <div class="tl-desc">${esc(m.equipment_code)}${m.from_room_name || m.to_room_name ? ` · ${esc(m.from_room_name || '—')} → ${esc(m.to_room_name || '—')}` : ''}${m.notes ? ` · ${esc(m.notes)}` : ''}</div>
            <div class="tl-meta"><span class="u">${icon('user', 11)} ${esc(m.user_name || 'Sistema')}</span><span>·</span><span>${fmtDateTime(m.occurred_at)}</span></div>
          </div>`).join('')}</div>` : `<div class="small muted">Nenhuma movimentação registrada.</div>`}
        </div>
      </div>

      <div class="detail-side">
        <div class="side-card">
          <h3>Dados cadastrais</h3>
          <div class="side-row"><span class="k">Matrícula</span><span class="v">${esc(c.registration || '—')}</span></div>
          <div class="side-row"><span class="k">E-mail</span><span class="v" style="word-break:break-all">${esc(c.email || '—')}</span></div>
          <div class="side-row"><span class="k">Cargo</span><span class="v">${esc(c.position || '—')}</span></div>
          <div class="side-row"><span class="k">Setor</span><span class="v">${esc(c.sector || '—')}</span></div>
          <div class="side-row"><span class="k">Unidade</span><span class="v">${esc(c.unit_name || '—')}</span></div>
          <div class="side-row"><span class="k">Departamento</span><span class="v">${esc(c.department_name || '—')}</span></div>
          <div class="side-row"><span class="k">Sala</span><span class="v">${esc(c.room_name || '—')}</span></div>
          <div class="side-row"><span class="k">Ramal</span><span class="v">${esc(c.extension || '—')}</span></div>
          <div class="side-row"><span class="k">Telefone</span><span class="v">${esc(c.phone || '—')}</span></div>
          <div class="side-row"><span class="k">Cadastro</span><span class="v">${fmtDate(c.created_at)}</span></div>
        </div>
        ${c.notes ? `<div class="side-card"><h3>Observações</h3><p class="small muted">${esc(c.notes)}</p></div>` : ''}
      </div>
    </div>`;

  const editBtn = container.querySelector('#editCollabDetail');
  if (editBtn) editBtn.addEventListener('click', () => openCollaboratorModal(c, meta, ctx));
  const assign = container.querySelector('#assignEquipment') || container.querySelector('#assignEmpty');
  if (assign) assign.addEventListener('click', () => openAssignModal(c, () => ctx.navigate(`/collaborators/${c.id}`, { replace: true })));
  container.querySelector('#printCollab')?.addEventListener('click', () => printCollaborator(c, data));
}

function openAssignModal(collaborator, onDone) {
  openModal({
    title: 'Entregar equipamento',
    subtitle: `${esc(collaborator.name)} — apenas equipamentos disponíveis podem ser entregues.`,
    size: 'md',
    body: `<form id="assignForm" class="form-grid">
      <div class="field span-2"><label>Equipamento disponível<span class="req">*</span></label><div id="assignPicker"></div><span class="hint">Busque por nome, código, patrimônio ou número de série.</span></div>
      ${field({ name: 'condition', label: 'Condição física na entrega', type: 'select', value: 'good', options: getMeta().conditions.map((x) => ({ value: x.key, label: x.label })) })}
      ${field({ name: 'notes', label: 'Observações da entrega', value: '', placeholder: 'Acessórios, termos, etc.' })}
      <div class="alert-box info span-2">${icon('info', 17)}<div>O equipamento ficará <strong>Em uso</strong> e vinculado a este colaborador. A movimentação será registrada com data e usuário.</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="confirmAssign">${icon('userCheck', 15)} Registrar entrega</button>`,
    onMount(el, close) {
      const picker = mountEquipmentPicker(el.querySelector('#assignPicker'), { status: 'available' });
      const form = el.querySelector('#assignForm');
      el.querySelector('#confirmAssign').addEventListener('click', async (e) => {
        if (!picker.value) { toast('Selecione um equipamento disponível.', 'warning'); return; }
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await api.post('/movements', {
            equipment_id: picker.value.id,
            type: 'delivery',
            to_collaborator_id: collaborator.id,
            to_room_id: collaborator.room_id || null,
            condition: values.condition || null,
            notes: values.notes || null,
          });
          toast(res.message); close(); if (onDone) onDone();
        } catch (err) { toast(err.message, 'error', 6000); btn.disabled = false; }
      });
    },
  });
}

function printCollaborator(c, data) {
  const rows = data.equipment.map((e) => `<tr><td>${esc(e.code)}</td><td>${esc(e.name)}</td><td>${esc(e.category_name || '')}</td><td>${esc(e.serial_number || '')}</td><td>${esc(e.status)}</td><td>${e.delivery_date ? fmtDate(e.delivery_date) : '—'}</td></tr>`).join('');
  import('../ui.js').then(({ printHtml }) => printHtml(`Ficha do colaborador — ${c.name}`, `
    <div class="print-head"><div><h1>${esc(c.name)}</h1><div class="sub">${esc(c.position || '')} · Matrícula ${esc(c.registration || '—')} · ${esc(c.department_name || 'Sem departamento')}</div></div>
    <div class="print-meta">E-mail: ${esc(c.email || '—')}<br>Unidade: ${esc(c.unit_name || '—')}<br>Emitido em ${new Date().toLocaleString('pt-BR')}</div></div>
    <div class="print-summary"><div class="ps"><div class="n">${data.equipment.length}</div><div class="l">Equipamentos</div></div><div class="ps"><div class="n">${data.stats.current}</div><div class="l">Em posse</div></div><div class="ps"><div class="n">${data.stats.returned}</div><div class="l">Devoluções</div></div></div>
    <table class="print-table"><thead><tr><th>Código</th><th>Equipamento</th><th>Categoria</th><th>Nº série</th><th>Situação</th><th>Entrega</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Nenhum equipamento vinculado.</td></tr>'}</tbody></table>`, 'collaborators'));
}
