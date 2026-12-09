import { api, qs } from '../api.js';
import {
  esc, icon, fmtMoney, fmtDate, fmtDateTime, getMeta, openModal, confirmDialog, toast,
  field, serializeForm, clearFormErrors, showFormErrors, emptyState, statusBadge, conditionBadge,
  iconForCategory, avatar, statusMeta, movementMeta, timeAgo,
} from '../ui.js';
import { movementLabel } from './movements.js';


/* =========================================================
   MAPA VISUAL
   ========================================================= */
export async function renderMap(container, ctx) {
  const data = await api.get('/locations/map');
  const totals = data.byUnit.reduce((acc, g) => {
    acc.rooms += g.rooms.length; acc.total += g.total; acc.available += g.available;
    return acc;
  }, { rooms: 0, total: 0, available: 0 });
  const storageRooms = data.byUnit.flatMap((g) => g.rooms).filter((r) => r.is_storage);

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Mapa do estoque</h1><p class="subtitle">Distribuição visual dos equipamentos por unidade e sala. Clique em uma sala para ver os itens e realizar transferências.</p></div>
      <div class="page-actions">
        <a class="btn" href="#/stock?status=available">${icon('checkCircle', 15)}<span>Disponíveis</span></a>
        <a class="btn" href="#/locations?tab=rooms">${icon('mapPin', 15)}<span>Gerenciar salas</span></a>
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('building', 15)}</div></div><div><div class="stat-value">${data.byUnit.length}</div><div class="stat-label">Unidades</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('mapPin', 15)}</div></div><div><div class="stat-value">${totals.rooms}</div><div class="stat-label">Salas ativas</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon">${icon('package', 15)}</div></div><div><div class="stat-value">${totals.total}</div><div class="stat-label">Equipamentos alocados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('warehouse', 15)}</div></div><div><div class="stat-value">${storageRooms.length}</div><div class="stat-label">Salas de estoque</div></div></div>
    </div>

    <div class="card card-pad mb-16">
      <div class="flex items-center gap-16 flex-wrap">
        <span class="small" style="font-weight:600">Legenda:</span>
        <span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Disponível</span>
        <span class="badge" style="color:var(--blue);background:var(--blue-soft)"><span class="dot"></span>Em uso</span>
        <span class="badge" style="color:var(--purple);background:var(--purple-soft)"><span class="dot"></span>Emprestado</span>
        <span class="badge" style="color:var(--amber);background:var(--amber-soft)"><span class="dot"></span>Manutenção</span>
        <span class="badge" style="color:var(--red);background:var(--red-soft)"><span class="dot"></span>Aguardando descarte</span>
        <span class="chip" style="margin-left:auto">${icon('warehouse', 13)} Salas com fundo especial são estoque/almoxarifado</span>
      </div>
    </div>

    <div id="mapArea">
      ${data.byUnit.length ? data.byUnit.map((group) => `<div class="map-unit">
        <div class="map-unit-head">
          <div class="form-section-icon" style="width:30px;height:30px;flex-basis:30px">${icon('building', 15)}</div>
          <h3>${esc(group.unit)}</h3>
          <span class="muted">${group.rooms.length} sala(s) · ${group.total} equipamento(s) · ${group.available} disponível(is)</span>
        </div>
        <div class="map-grid">
          ${group.rooms.map((r) => {
            const total = Number(r.total_equipment) || 0;
            const parts = [
              { n: r.available_count, color: 'var(--green)' },
              { n: r.in_use_count, color: 'var(--blue)' },
              { n: r.borrowed_count, color: 'var(--purple)' },
              { n: r.maintenance_count, color: 'var(--amber)' },
              { n: r.disposal_count, color: 'var(--red)' },
            ];
            return `<div class="map-room ${r.is_storage ? 'storage' : ''}" data-room="${r.id}">
              <div class="map-room-head">
                <div><div class="map-room-name">${esc(r.name)}</div><div class="map-room-code">${esc(r.code || '')} ${r.floor ? `· ${esc(r.floor)}` : ''}</div></div>
                ${r.is_storage ? `<span class="badge" style="color:var(--purple);background:var(--purple-soft)">${icon('warehouse', 11)} Estoque</span>` : ''}
              </div>
              <div class="map-room-total">${total}<span>equipamento(s)</span></div>
              <div class="map-room-bars">${parts.map((p) => `<i style="width:${total ? (Number(p.n) / total) * 100 : 0}%;background:${p.color}"></i>`).join('')}</div>
              <div class="map-room-foot"><span><b>${r.available_count}</b> disp.</span><span><b>${r.in_use_count}</b> uso</span><span><b>${r.maintenance_count}</b> manut.</span><span>${fmtMoney(r.total_value)}</span></div>
            </div>`;
          }).join('')}
        </div>
      </div>`).join('') : emptyState('map', 'Nenhuma sala cadastrada', 'Cadastre unidades e salas para visualizar o mapa do estoque.', '<a class="btn btn-primary" href="#/locations?tab=units">Cadastrar unidade</a>')}
    </div>`;

  container.querySelectorAll('[data-room]').forEach((card) => {
    card.addEventListener('click', () => ctx.navigate(`/rooms/${card.dataset.room}`));
  });
}

/* =========================================================
   UNIDADES / DEPARTAMENTOS / SALAS
   ========================================================= */
export async function renderLocations(container, ctx) {
  const tab = ['units', 'departments', 'rooms'].includes(ctx.query.tab) ? ctx.query.tab : ctx.can('rooms') ? 'rooms' : 'units';
  const meta = getMeta();
  const [unitsData, departmentsData, roomsData] = await Promise.all([
    ctx.can('locations') ? api.get('/units') : { items: meta.units },
    ctx.can('locations') ? api.get('/departments') : { items: meta.departments },
    ctx.can('rooms') ? api.get('/rooms') : { items: [] },
  ]);
  const units = unitsData.items;
  const departments = departmentsData.items;
  const rooms = roomsData.items;
  const module = tab === 'rooms' ? 'rooms' : 'locations';
  const canCreate = ctx.can(module, 'create');
  const write = ctx.can(module, 'edit');
  const admin = ctx.can(module, 'delete');

  const tabs = [
    { key: 'rooms', label: 'Salas e locais', icon: 'mapPin', n: rooms.length },
    { key: 'units', label: 'Unidades', icon: 'building', n: units.length },
    { key: 'departments', label: 'Departamentos', icon: 'layers', n: departments.length },
  ].filter((item) => ctx.can(item.key === 'rooms' ? 'rooms' : 'locations'));

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Locais e estrutura</h1><p class="subtitle">Organize unidades, departamentos e salas. A sala define unidade, departamento e localização dos equipamentos.</p></div>
      <div class="page-actions">
        <a class="btn" href="#/map">${icon('map', 15)}<span>Mapa visual</span></a>
        ${canCreate ? `<button class="btn btn-primary" id="newLocationBtn">${icon('plus', 15)}<span>${tab === 'rooms' ? 'Nova sala' : tab === 'units' ? 'Nova unidade' : 'Novo departamento'}</span></button>` : ''}
      </div>
    </div>

    <div class="tabs">
      ${tabs.map((t) => `<button class="tab ${tab === t.key ? 'active' : ''}" data-tab="${t.key}">${icon(t.icon, 14)} ${esc(t.label)}<span class="n">${t.n}</span></button>`).join('')}
    </div>
    <div id="locationsArea"></div>`;

  container.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => ctx.navigate(`/locations?tab=${btn.dataset.tab}`)));

  const area = document.getElementById('locationsArea');

  if (tab === 'rooms') {
    area.innerHTML = rooms.length ? `<div class="entity-grid">
      ${rooms.map((r) => `<div class="entity-card" data-open-room="${r.id}">
        <div class="ec-head">
          <div class="ec-icon ${r.is_storage ? '' : ''}" style="${r.is_storage ? 'background:var(--purple-soft);color:var(--purple)' : ''}">${icon(r.is_storage ? 'warehouse' : 'mapPin', 18)}</div>
          <div style="flex:1;min-width:0">
            <div class="ec-title">${esc(r.name)} ${r.is_storage ? '<span class="badge" style="color:var(--purple);background:var(--purple-soft)">Estoque</span>' : ''}</div>
            <div class="ec-sub">${esc(r.unit_name || 'Sem unidade')}${r.department_name ? ` · ${esc(r.department_name)}` : ''}${r.floor ? ` · ${esc(r.floor)}` : ''}${r.active ? '' : ' · Inativa'}</div>
          </div>
          ${write ? `<button class="icon-btn plain" data-edit-room="${r.id}" title="Editar sala" style="width:30px;height:30px">${icon('edit', 14)}</button>` : ''}
        </div>
        <div class="ec-stats">
          <div class="ec-stat"><div class="n">${r.total_equipment}</div><div class="l">Equipamentos</div></div>
          <div class="ec-stat"><div class="n" style="color:var(--green)">${r.available_count}</div><div class="l">Disponíveis</div></div>
          <div class="ec-stat"><div class="n" style="color:var(--blue)">${r.in_use_count}</div><div class="l">Em uso</div></div>
        </div>
        <div class="ec-foot">
          ${r.sector ? `<span class="chip">${icon('layers', 12)} ${esc(r.sector)}</span>` : ''}
          ${r.manager ? `<span class="chip">${icon('user', 12)} ${esc(r.manager)}</span>` : ''}
          <span class="chip" style="margin-left:auto">${fmtMoney(r.total_value)}</span>
        </div>
      </div>`).join('')}
    </div>` : `<div class="card card-pad">${emptyState('mapPin', 'Nenhuma sala cadastrada', 'Salas são obrigatórias para localizar equipamentos e montar o mapa do estoque.', canCreate ? '<button class="btn btn-primary" id="emptyNewRoom">Cadastrar sala</button>' : '')}</div>`;

    area.querySelectorAll('[data-open-room]').forEach((card) => card.addEventListener('click', (e) => {
      if (e.target.closest('[data-edit-room]')) return;
      ctx.navigate(`/rooms/${card.dataset.openRoom}`);
    }));
    area.querySelectorAll('[data-edit-room]').forEach((btn) => btn.addEventListener('click', () => {
      const room = rooms.find((r) => String(r.id) === btn.dataset.editRoom);
      openRoomModal(room, units, departments, ctx);
    }));
    const emptyBtn = area.querySelector('#emptyNewRoom');
    if (emptyBtn) emptyBtn.addEventListener('click', () => openRoomModal(null, units, departments, ctx));
  }

  if (tab === 'units') {
    area.innerHTML = units.length ? `<div class="table-card"><div class="table-wrap"><table class="data">
      <thead><tr><th>Unidade</th><th>Descrição</th><th class="num">Salas</th><th class="num">Equipamentos</th><th>Status</th><th></th></tr></thead>
      <tbody>${units.map((u) => `<tr>
        <td><span class="cell-main">${esc(u.name)}</span><span class="cell-sub">${esc(u.description || 'Sem descrição')}</span></td>
        <td class="small">${esc(u.description || '—')}</td>
        <td class="num">${u.room_count}</td>
        <td class="num">${u.equipment_count}</td>
        <td>${u.active ? '<span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Ativa</span>' : '<span class="badge">Inativa</span>'}</td>
        <td><div class="actions">
          ${write ? `<button class="icon-btn plain" data-edit-unit="${u.id}" title="Editar">${icon('edit', 14)}</button>` : ''}
          ${admin ? `<button class="icon-btn plain" data-del-unit="${u.id}" title="Excluir" style="color:var(--red)">${icon('trash', 14)}</button>` : ''}
        </div></td>
      </tr>`).join('')}</tbody></table></div></div>`
      : `<div class="card card-pad">${emptyState('building', 'Nenhuma unidade cadastrada', 'Cadastre a matriz ou filiais para organizar as salas.')}</div>`;

    area.querySelectorAll('[data-edit-unit]').forEach((btn) => btn.addEventListener('click', () => {
      openUnitModal(units.find((u) => String(u.id) === btn.dataset.editUnit), ctx);
    }));
    area.querySelectorAll('[data-del-unit]').forEach((btn) => btn.addEventListener('click', async () => {
      const unit = units.find((u) => String(u.id) === btn.dataset.delUnit);
      if (!await confirmDialog({ title: 'Remover unidade', message: `Remover a unidade <strong>${esc(unit.name)}</strong>?`, danger: true, confirmLabel: 'Remover', details: 'Se houver salas vinculadas, a unidade será apenas desativada para preservar o histórico.' })) return;
      try { const res = await api.del(`/units/${unit.id}`); toast(res.message); ctx.navigate('/locations?tab=units', { replace: true }); } catch (err) { toast(err.message, 'error'); }
    }));
  }

  if (tab === 'departments') {
    area.innerHTML = departments.length ? `<div class="table-card"><div class="table-wrap"><table class="data">
      <thead><tr><th>Departamento</th><th>Unidade</th><th class="num">Salas</th><th class="num">Equipamentos</th><th>Status</th><th></th></tr></thead>
      <tbody>${departments.map((d) => `<tr>
        <td><span class="cell-main">${esc(d.name)}</span></td>
        <td class="small">${esc(d.unit_name || '—')}</td>
        <td class="num">${d.room_count}</td>
        <td class="num">${d.equipment_count}</td>
        <td>${d.active ? '<span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Ativo</span>' : '<span class="badge">Inativo</span>'}</td>
        <td><div class="actions">
          ${write ? `<button class="icon-btn plain" data-edit-dep="${d.id}" title="Editar">${icon('edit', 14)}</button>` : ''}
          ${admin ? `<button class="icon-btn plain" data-del-dep="${d.id}" title="Excluir" style="color:var(--red)">${icon('trash', 14)}</button>` : ''}
        </div></td>
      </tr>`).join('')}</tbody></table></div></div>`
      : `<div class="card card-pad">${emptyState('layers', 'Nenhum departamento cadastrado', 'Departamentos ajudam a filtrar relatórios e distribuir responsabilidades.')}</div>`;

    area.querySelectorAll('[data-edit-dep]').forEach((btn) => btn.addEventListener('click', () => {
      openDepartmentModal(departments.find((d) => String(d.id) === btn.dataset.editDep), units, ctx);
    }));
    area.querySelectorAll('[data-del-dep]').forEach((btn) => btn.addEventListener('click', async () => {
      const dep = departments.find((d) => String(d.id) === btn.dataset.delDep);
      if (!await confirmDialog({ title: 'Remover departamento', message: `Remover o departamento <strong>${esc(dep.name)}</strong>?`, danger: true, confirmLabel: 'Remover', details: 'Se houver salas vinculadas, ele será apenas desativado.' })) return;
      try { const res = await api.del(`/departments/${dep.id}`); toast(res.message); ctx.navigate('/locations?tab=departments', { replace: true }); } catch (err) { toast(err.message, 'error'); }
    }));
  }

  const newBtn = document.getElementById('newLocationBtn');
  if (newBtn) newBtn.addEventListener('click', () => {
    if (tab === 'rooms') openRoomModal(null, units, departments, ctx);
    else if (tab === 'units') openUnitModal(null, ctx);
    else openDepartmentModal(null, units, ctx);
  });
}

/* ---------- Modais de estrutura ---------- */
function openUnitModal(unit, ctx) {
  const isEdit = !!unit;
  openModal({
    title: isEdit ? 'Editar unidade' : 'Nova unidade',
    size: 'md',
    body: `<form id="unitForm" class="form-grid">
      ${field({ name: 'name', label: 'Nome da unidade', required: true, value: unit?.name, placeholder: 'Ex.: Matriz — São Paulo', span: 2 })}
      ${field({ name: 'description', label: 'Descrição', type: 'textarea', value: unit?.description, placeholder: 'Endereço, observações...', span: 2 })}
      <div class="field span-2"><label class="switch"><input type="checkbox" name="active" ${unit ? (unit.active ? 'checked' : '') : 'checked'}><span class="track"></span> Unidade ativa</label></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveUnit">${icon('check', 15)} Salvar</button>`,
    onMount(el, close) {
      el.querySelector('#saveUnit').addEventListener('click', async (e) => {
        const form = el.querySelector('#unitForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        e.currentTarget.disabled = true;
        try {
          const res = isEdit ? await api.put(`/units/${unit.id}`, values) : await api.post('/units', values);
          toast(res.message); close(); ctx.navigate('/locations?tab=units', { replace: true });
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); e.currentTarget.disabled = false; }
      });
    },
  });
}

function openDepartmentModal(dep, units, ctx) {
  const isEdit = !!dep;
  openModal({
    title: isEdit ? 'Editar departamento' : 'Novo departamento',
    size: 'md',
    body: `<form id="depForm" class="form-grid">
      ${field({ name: 'name', label: 'Nome do departamento', required: true, value: dep?.name, placeholder: 'Ex.: Tecnologia da Informação' })}
      ${field({ name: 'unit_id', label: 'Unidade', type: 'select', required: true, value: dep?.unit_id, options: units.map((u) => ({ value: u.id, label: u.name })) })}
      <div class="field span-2"><label class="switch"><input type="checkbox" name="active" ${dep ? (dep.active ? 'checked' : '') : 'checked'}><span class="track"></span> Departamento ativo</label></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveDep">${icon('check', 15)} Salvar</button>`,
    onMount(el, close) {
      el.querySelector('#saveDep').addEventListener('click', async (e) => {
        const form = el.querySelector('#depForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        e.currentTarget.disabled = true;
        try {
          const res = isEdit ? await api.put(`/departments/${dep.id}`, values) : await api.post('/departments', values);
          toast(res.message); close(); ctx.navigate('/locations?tab=departments', { replace: true });
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); e.currentTarget.disabled = false; }
      });
    },
  });
}

function openRoomModal(room, units, departments, ctx) {
  const isEdit = !!room;
  openModal({
    title: isEdit ? 'Editar sala' : 'Nova sala',
    subtitle: 'A unidade e o departamento dos equipamentos serão herdados da sala selecionada.',
    size: 'lg',
    body: `<form id="roomForm" class="form-grid">
      ${field({ name: 'name', label: 'Nome da sala', required: true, value: room?.name, placeholder: 'Ex.: Sala 204 — Suporte TI' })}
      ${field({ name: 'code', label: 'Identificação / código', value: room?.code, placeholder: 'Ex.: S-204' })}
      ${field({ name: 'unit_id', label: 'Unidade', type: 'select', required: true, value: room?.unit_id, options: units.map((u) => ({ value: u.id, label: u.name })) })}
      <div class="field"><label>Departamento</label><select name="department_id"><option value="">Sem departamento</option>${departments.map((d) => `<option value="${d.id}" ${String(d.id) === String(room?.department_id || '') ? 'selected' : ''}>${esc(d.name)} — ${esc(d.unit_name || '')}</option>`).join('')}</select></div>
      ${field({ name: 'sector', label: 'Setor', value: room?.sector, placeholder: 'Ex.: Infraestrutura' })}
      ${field({ name: 'floor', label: 'Andar / piso', value: room?.floor, placeholder: 'Ex.: 2º andar' })}
      ${field({ name: 'manager', label: 'Responsável pelo local', value: room?.manager, placeholder: 'Nome do gestor da sala' })}
      <div class="field"><label class="switch"><input type="checkbox" name="is_storage" ${room?.is_storage ? 'checked' : ''}><span class="track"></span> Esta sala é de estoque/almoxarifado</label>
        <span class="hint">Equipamentos disponíveis em salas de estoque contam como "armazenados".</span></div>
      ${field({ name: 'description', label: 'Descrição', type: 'textarea', value: room?.description, span: 2 })}
      ${field({ name: 'notes', label: 'Observações', type: 'textarea', value: room?.notes, span: 2 })}
      ${isEdit ? `<div class="field span-2"><label class="switch"><input type="checkbox" name="active" ${room.active ? 'checked' : ''}><span class="track"></span> Sala ativa</label></div>` : ''}
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveRoom">${icon('check', 15)} Salvar sala</button>`,
    onMount(el, close) {
      el.querySelector('#saveRoom').addEventListener('click', async (e) => {
        const form = el.querySelector('#roomForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        if (values.department_id === '') values.department_id = null;
        e.currentTarget.disabled = true;
        try {
          const res = isEdit ? await api.put(`/rooms/${room.id}`, values) : await api.post('/rooms', values);
          toast(res.message); close(); ctx.navigate('/locations?tab=rooms', { replace: true });
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); e.currentTarget.disabled = false; }
      });
    },
  });
}

/* =========================================================
   DETALHE DA SALA
   ========================================================= */
export async function renderRoomDetail(container, ctx) {
  const id = Number(ctx.params[0]);
  const data = await api.get(`/rooms/${id}`);
  const room = data.room;
  const meta = getMeta();
  const write = ctx.can('rooms', 'edit') && ctx.can('movements', 'create');
  const canCreateEquipment = ctx.can('equipment', 'create');
  const selected = new Set();

  container.innerHTML = `
    <div class="page-head">
      <div class="detail-head">
        <div class="detail-head-icon">${icon(room.is_storage ? 'warehouse' : 'mapPin', 26)}</div>
        <div class="detail-title">
          <h1>${esc(room.name)} ${room.is_storage ? '<span class="badge" style="color:var(--purple);background:var(--purple-soft)">Estoque</span>' : ''}</h1>
          <div class="meta"><span>${esc(room.unit_name || 'Sem unidade')}</span><span class="sep"></span><span>${esc(room.department_name || 'Sem departamento')}</span>${room.code ? `<span class="sep"></span><span class="mono">${esc(room.code)}</span>` : ''}${room.floor ? `<span class="sep"></span><span>${esc(room.floor)}</span>` : ''}</div>
        </div>
      </div>
      <div class="page-actions">
        ${canCreateEquipment ? `<a class="btn" href="#/equipment/new?room_id=${room.id}">${icon('plus', 15)}<span>Novo equipamento</span></a>` : ''}
        ${write ? `<button class="btn" id="transferRoomBtn">${icon('move', 15)}<span>Transferir itens</span></button>` : ''}
        <a class="btn" href="#/locations?tab=rooms">${icon('arrowLeft', 15)} Voltar</a>
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(5,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon">${icon('package', 15)}</div></div><div><div class="stat-value">${room.total_equipment}</div><div class="stat-label">Equipamentos</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('checkCircle', 15)}</div></div><div><div class="stat-value">${room.available_count}</div><div class="stat-label">Disponíveis</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('userCheck', 15)}</div></div><div><div class="stat-value">${room.in_use_count}</div><div class="stat-label">Em uso</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('wrench', 15)}</div></div><div><div class="stat-value">${room.maintenance_count}</div><div class="stat-label">Em manutenção</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('activity', 15)}</div></div><div><div class="stat-value">${fmtMoney(room.total_value)}</div><div class="stat-label">Valor total</div></div></div>
    </div>

    <div class="detail-layout">
      <div class="flex-col gap-16">
        <div class="card">
          <div class="section-head" style="padding:18px 20px;margin:0;border-bottom:1px solid var(--border)">
            <div><h2 style="font-size:15px">Equipamentos nesta sala</h2><div class="small muted mt-4">${data.equipment.length} item(ns) · selecione para transferir em lote</div></div>
            <div class="flex gap-6">
              <span class="chip">${icon('checkCircle', 13)} ${room.available_count} disponíveis</span>
            </div>
          </div>
          ${data.equipment.length ? `<div class="table-wrap"><table class="data" style="min-width:680px">
            <thead><tr>${write ? '<th style="width:36px"><input type="checkbox" class="checkbox" id="roomSelectAll"></th>' : ''}<th>Equipamento</th><th>Situação</th><th>Condição</th><th>Localização detalhada</th><th>Responsável</th></tr></thead>
            <tbody>${data.equipment.map((e) => `<tr data-eq-row="${e.id}">
              ${write ? `<td><input type="checkbox" class="checkbox" data-room-select="${e.id}"></td>` : ''}
              <td><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)}</a><span class="cell-sub mono">${esc(e.code)} · ${esc(e.category_name || '')}</span></td>
              <td>${statusBadge(e.status)}</td>
              <td>${conditionBadge(e.condition)}</td>
              <td class="small">${esc(e.cabinet || '—')}</td>
              <td class="small">${esc(e.collaborator_name || 'Sem responsável')}</td>
            </tr>`).join('')}</tbody></table></div>`
            : `<div class="card-pad">${emptyState('package', 'Nenhum equipamento nesta sala', 'Cadastre um equipamento ou transfira itens de outra localização.', write ? `<a class="btn btn-primary" href="#/equipment/new?room_id=${room.id}">Cadastrar equipamento</a>` : '')}</div>`}
        </div>

        <div class="card card-pad">
          <div class="section-head"><div><h2 style="font-size:15px">Movimentações recentes</h2><div class="small muted mt-4">Entradas e saídas desta sala</div></div><a class="small" href="#/movements?room_id=${room.id}">Ver todas</a></div>
          ${data.movements.length ? `<div class="timeline">${data.movements.map((m) => `<div class="tl-item">
            <div class="tl-dot ${m.to_room_id === room.id ? 'green' : 'amber'}">${icon(m.to_room_id === room.id ? 'arrowDownUp' : 'move', 10)}</div>
            <div class="tl-title">${esc(movementLabel(m.type))} — <a href="#/equipment/${m.equipment_id}">${esc(m.equipment_name)}</a></div>
            <div class="tl-desc">${esc(m.from_room_name || '—')} → ${esc(m.to_room_name || '—')}${m.notes ? ` · ${esc(m.notes)}` : ''}</div>
            <div class="tl-meta"><span class="u">${icon('user', 11)} ${esc(m.user_name || 'Sistema')}</span><span>·</span><span>${fmtDateTime(m.occurred_at)}</span></div>
          </div>`).join('')}</div>` : `<div class="small muted">Nenhuma movimentação registrada para esta sala.</div>`}
        </div>
      </div>

      <div class="detail-side">
        <div class="side-card">
          <h3>Dados da sala</h3>
          <div class="side-row"><span class="k">Unidade</span><span class="v">${esc(room.unit_name || '—')}</span></div>
          <div class="side-row"><span class="k">Departamento</span><span class="v">${esc(room.department_name || '—')}</span></div>
          <div class="side-row"><span class="k">Setor</span><span class="v">${esc(room.sector || '—')}</span></div>
          <div class="side-row"><span class="k">Andar</span><span class="v">${esc(room.floor || '—')}</span></div>
          <div class="side-row"><span class="k">Responsável</span><span class="v">${esc(room.manager || '—')}</span></div>
          <div class="side-row"><span class="k">Estoque</span><span class="v">${room.is_storage ? 'Sim' : 'Não'}</span></div>
          <div class="side-row"><span class="k">Status</span><span class="v">${room.active ? 'Ativa' : 'Inativa'}</span></div>
        </div>
        ${room.description ? `<div class="side-card"><h3>Descrição</h3><p class="small muted">${esc(room.description)}</p></div>` : ''}
        <div class="side-card">
          <h3>Ações</h3>
          <div class="flex-col gap-6">
            ${ctx.can('rooms', 'print') ? `<button class="btn btn-sm" id="printRoomBtn">${icon('print', 14)} Imprimir lista da sala</button>` : ''}
            ${ctx.can('labels') ? `<a class="btn btn-sm" href="#/labels?room_id=${room.id}">${icon('qr', 14)} Etiquetas da sala</a>` : ''}
            ${ctx.can('inventory', 'create') ? `<a class="btn btn-sm" href="#/inventory?room_id=${room.id}&new=1">${icon('scan', 14)} Inventariar sala</a>` : ''}
          </div>
        </div>
      </div>
    </div>`;

  container.querySelectorAll('[data-room-select]').forEach((cb) => cb.addEventListener('change', () => {
    const eqId = Number(cb.dataset.roomSelect);
    if (cb.checked) selected.add(eqId); else selected.delete(eqId);
    container.querySelectorAll(`[data-eq-row="${eqId}"]`).forEach((row) => row.classList.toggle('row-selected', cb.checked));
  }));
  const selectAll = container.querySelector('#roomSelectAll');
  if (selectAll) selectAll.addEventListener('change', () => {
    data.equipment.forEach((e) => { if (selectAll.checked) selected.add(e.id); else selected.delete(e.id); });
    container.querySelectorAll('[data-room-select]').forEach((cb) => { cb.checked = selectAll.checked; });
    container.querySelectorAll('[data-eq-row]').forEach((row) => row.classList.toggle('row-selected', selectAll.checked));
  });

  const transferBtn = container.querySelector('#transferRoomBtn');
  if (transferBtn) transferBtn.addEventListener('click', () => {
    if (!selected.size) {
      openModal({
        title: 'Transferir itens desta sala',
        subtitle: 'Selecione os equipamentos na lista para transferir em lote.',
        body: `<div class="alert-box info">${icon('info', 17)}<div>Marque os equipamentos na lista desta sala e clique novamente em <strong>Transferir itens</strong>.</div></div>`,
        footer: `<button class="btn" data-modal-close>Entendi</button>`,
      });
      return;
    }
    openTransferModal(Array.from(selected), room.id, meta, ctx, () => ctx.navigate(`/rooms/${room.id}`, { replace: true }));
  });

  container.querySelector('#printRoomBtn')?.addEventListener('click', () => printRoom(room, data.equipment));
}

function openTransferModal(ids, fromRoomId, meta, ctx, onDone) {
  openModal({
    title: `Transferir ${ids.length} equipamento(s)`,
    subtitle: 'Cada transferência é registrada individualmente no histórico.',
    body: `<form id="transferForm" class="form-grid">
      <div class="field span-2"><label>Sala de destino<span class="req">*</span></label><select name="to_room_id" required><option value="">Selecione...</option>${meta.rooms.filter((r) => r.id !== fromRoomId).map((r) => `<option value="${r.id}">${esc(r.name)} — ${esc(r.unit_name || '')}${r.is_storage ? ' (estoque)' : ''}</option>`).join('')}</select></div>
      ${field({ name: 'notes', label: 'Observações', type: 'textarea', span: 2, placeholder: 'Motivo da transferência...' })}
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="doTransfer">${icon('move', 15)} Transferir</button>`,
    onMount(el, close) {
      el.querySelector('#doTransfer').addEventListener('click', async (e) => {
        const form = el.querySelector('#transferForm');
        const values = serializeForm(form);
        if (!values.to_room_id) { toast('Selecione a sala de destino.', 'warning'); return; }
        const btn = e.currentTarget; btn.disabled = true;
        let ok = 0; const errors = [];
        for (const eqId of ids) {
          try { await api.post('/movements', { equipment_id: eqId, type: 'transfer', to_room_id: Number(values.to_room_id), notes: values.notes }); ok += 1; }
          catch (err) { errors.push(err.message); }
        }
        close();
        if (ok) toast(`${ok} equipamento(s) transferido(s) com sucesso.`);
        if (errors.length) toast(`${errors.length} item(ns) não puderam ser transferidos: ${errors[0]}`, 'warning', 6000);
        if (onDone) onDone();
      });
    },
  });
}

function printRoom(room, equipment) {
  const rows = equipment.map((e) => `<tr><td>${esc(e.code)}</td><td>${esc(e.name)}</td><td>${esc(e.category_name || '')}</td><td>${esc(e.serial_number || '')}</td><td>${esc(statusMeta(e.status).label)}</td><td>${esc(e.cabinet || '')}</td></tr>`).join('');
  import('../ui.js').then(({ printHtml }) => printHtml(`Lista da sala ${room.name}`, `
    <div class="print-head"><div><h1>Lista de equipamentos — ${esc(room.name)}</h1><div class="sub">${esc(room.unit_name || '')}${room.department_name ? ` · ${esc(room.department_name)}` : ''}${room.code ? ` · ${esc(room.code)}` : ''}</div></div>
    <div class="print-meta">Total: ${equipment.length} equipamento(s)<br>Gerado em ${new Date().toLocaleString('pt-BR')}</div></div>
    <table class="print-table"><thead><tr><th>Código</th><th>Equipamento</th><th>Categoria</th><th>Nº série</th><th>Situação</th><th>Armário</th></tr></thead><tbody>${rows}</tbody></table>
  `, 'rooms'));
}
