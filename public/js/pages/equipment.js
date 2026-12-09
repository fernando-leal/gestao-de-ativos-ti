import { api, qs, download } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, fmtMoney, statusBadge, conditionBadge, maintenanceBadge,
  getMeta, statusMeta, conditionMeta, emptyState, paginationHtml, bindPagination, openModal,
  confirmDialog, toast, field, mountEquipmentPicker, iconForCategory, avatar, timeAgo, showFormErrors,
  serializeForm, setFieldError, clearFormErrors,
} from '../ui.js';
import { openMovementModal } from './movements.js';

const VIEW_KEY = 'ti-equipment-view';

function canWrite(ctx) { return ctx.can('equipment', 'edit'); }

function statusChipCounts(summary) {
  return (summary || []).map((s) => `<span class="chip">${esc(statusMeta(s.status).label)} <b>${s.n}</b></span>`).join('');
}

function titleFor(query, mode) {
  if (mode === 'stock') {
    if (query.storage === '1') return ['Equipamentos armazenados', 'Itens disponíveis guardados em salas de estoque e almoxarifado.'];
    if (query.status === 'available') return ['Equipamentos disponíveis', 'Itens prontos para entrega, reaproveitamento ou empréstimo.'];
    if (query.status === 'in_use') return ['Equipamentos em uso', 'Itens atualmente vinculados a colaboradores.'];
    if (query.status === 'borrowed') return ['Equipamentos emprestados', 'Itens cedidos temporariamente e que devem retornar ao estoque.'];
    if (query.status === 'maintenance') return ['Equipamentos em manutenção', 'Itens em reparo técnico e indisponíveis para uso.'];
    if (query.awaiting_disposal === '1') return ['Aguardando descarte', 'Itens separados para avaliação e baixa patrimonial.'];
    return ['Estoque e disponibilidade', 'Visão consolidada do que está disponível, armazenado ou parado na empresa.'];
  }
  return ['Todos os equipamentos', 'Inventário completo do patrimônio de TI, com filtros e pesquisa avançada.'];
}

function optionList(items, selected, placeholder) {
  return `<option value="">${esc(placeholder)}</option>${items.map((i) => {
    const val = typeof i === 'object' ? i.value : i;
    const label = typeof i === 'object' ? i.label : i;
    return `<option value="${esc(val)}" ${String(val) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('')}`;
}

export async function renderEquipmentList(container, ctx) {
  await renderBrowser(container, ctx, { mode: 'equipment' });
}

export async function renderStock(container, ctx) {
  await renderBrowser(container, ctx, { mode: 'stock' });
}

async function renderBrowser(container, ctx, { mode }) {
  const meta = getMeta();
  const query = { ...ctx.query };
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Number(query.pageSize) || (mode === 'stock' ? 24 : 20));
  const params = { ...query, page, pageSize };
  if (mode === 'stock' && !query.status && !query.storage && !query.awaiting_disposal) params.status = 'available';
  const data = await api.get(`/equipment${qs(params)}`);
  let items = data.items;
  let view = mode === 'stock' ? (localStorage.getItem(VIEW_KEY) || 'cards') : (localStorage.getItem(VIEW_KEY) || 'table');
  if (mode === 'stock' && !localStorage.getItem(VIEW_KEY)) view = 'cards';
  if (mode === 'equipment' && !localStorage.getItem(VIEW_KEY)) view = 'table';
  const selected = new Set();
  const [title, subtitle] = titleFor(query, mode);
  const canWriteUser = canWrite(ctx);
  const canCreateUser = ctx.can('equipment', 'create');
  const statusOptions = meta.statuses.map((status) => ({ value: status.key, label: status.label }));
  const selectedStatuses = statusOptions.filter(({ value }) => query.status?.split(',').includes(value));
  if (selectedStatuses.length > 1) {
    statusOptions.unshift({ value: query.status, label: `${selectedStatuses.length} situações selecionadas` });
  }
  const primaryFilters = [
    ['category_id', 'Categoria', 'Todas as categorias', meta.categories.map((c) => ({ value: c.id, label: c.name }))],
    ['condition', 'Condição', 'Todas as condições', meta.conditions.map((c) => ({ value: c.key, label: c.label }))],
    ['status', 'Situação', mode === 'stock' && !query.storage && !query.awaiting_disposal ? 'Disponíveis (padrão)' : 'Todas as situações', statusOptions],
    ['room_id', 'Sala / local', 'Todas as salas', meta.rooms.map((r) => ({ value: r.id, label: r.name }))],
  ];

  const filterHtml = `
    <form class="filter-bar" id="filterForm">
      <div class="filter-row">
        <div class="grow field">
          <div class="input-with-icon">${icon('search', 16)}
            <input type="search" name="q" aria-label="Pesquisar equipamentos" value="${esc(query.q || '')}" placeholder="Pesquisar por nome, código, patrimônio, série ou responsável…" style="padding-left:34px" />
          </div>
        </div>
        <button type="submit" class="btn btn-primary">${icon('filter', 15)} Filtrar</button>
        <button type="button" class="btn" id="toggleMore" aria-controls="moreFilters" aria-expanded="false">${icon('sliders', 15)} Mais filtros</button>
        ${Object.keys(query).some((k) => !['page', 'sort', 'dir', 'pageSize'].includes(k)) ? `<a class="btn btn-ghost" href="${mode === 'stock' ? '#/stock' : '#/equipment'}">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
      <div class="filter-grid equipment-filter-grid">
        ${primaryFilters.map(([name, label, placeholder, options]) => `<div class="field">
          <label for="equipment-filter-${name}">${esc(label)}</label>
          <select name="${name}" id="equipment-filter-${name}">${optionList(options, query[name], placeholder)}</select>
        </div>`).join('')}
      </div>
      <div class="filter-grid hidden" id="moreFilters">
        <div class="field"><label>Fabricante</label><select name="brand_id">${optionList(meta.brands.map((b) => ({ value: b.id, label: b.name })), query.brand_id, 'Todos')}</select></div>
        <div class="field"><label>Departamento</label><select name="department_id">${optionList(meta.departments.map((d) => ({ value: d.id, label: d.name })), query.department_id, 'Todos')}</select></div>
        <div class="field"><label>Unidade</label><select name="unit_id">${optionList(meta.units.map((u) => ({ value: u.id, label: u.name })), query.unit_id, 'Todas')}</select></div>
        <div class="field"><label>Responsável</label><select name="collaborator_id">${optionList(meta.collaborators.map((c) => ({ value: c.id, label: c.name })), query.collaborator_id, 'Todos')}</select></div>
        <div class="field"><label>Cadastrado de</label><input type="date" name="from" value="${esc(query.from || '')}" /></div>
        <div class="field"><label>até</label><input type="date" name="to" value="${esc(query.to || '')}" /></div>
        <div class="field"><label>Ordenar por</label><select name="sort">${optionList([
          { value: 'created_at', label: 'Data de cadastro' }, { value: 'name', label: 'Nome' }, { value: 'code', label: 'Código' },
          { value: 'updated_at', label: 'Última atualização' }, { value: 'acquisition_value', label: 'Valor' },
        ], query.sort, 'Padrão (mais recentes)')}</select></div>
        <div class="field"><label>&nbsp;</label>
          <div style="display:flex;flex-direction:column;gap:5px;padding-top:4px">
            <label class="switch"><input type="checkbox" name="no_location" ${query.no_location === '1' ? 'checked' : ''}><span class="track"></span> Sem localização</label>
            <label class="switch"><input type="checkbox" name="no_responsible" ${query.no_responsible === '1' ? 'checked' : ''}><span class="track"></span> Sem responsável</label>
          </div>
        </div>
        <div class="field"><label>&nbsp;</label>
          <div style="display:flex;flex-direction:column;gap:5px;padding-top:4px">
            <label class="switch"><input type="checkbox" name="available" ${query.available === '1' ? 'checked' : ''}><span class="track"></span> Somente disponíveis</label>
            <label class="switch"><input type="checkbox" name="stale_days" ${query.stale_days ? 'checked' : ''}><span class="track"></span> Parados há +${meta.settings?.stale_days || 90} dias</label>
          </div>
        </div>
        <div class="field"><label>&nbsp;</label>
          <label class="switch"><input type="checkbox" name="demo" ${query.demo === '1' ? 'checked' : ''}><span class="track"></span> Somente demonstração</label>
        </div>
      </div>
    </form>`;

  container.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(title)}</h1><p class="subtitle">${esc(subtitle)}</p></div>
      <div class="page-actions">
        ${ctx.can('equipment', 'export') ? `<button class="btn" id="exportBtn">${icon('download', 15)}<span>Exportar</span></button>` : ''}
        <div class="segmented" id="viewToggle">
          <button data-view="table" class="${view === 'table' ? 'active' : ''}" title="Tabela">${icon('list', 14)}</button>
          <button data-view="cards" class="${view === 'cards' ? 'active' : ''}" title="Cartões">${icon('grid', 14)}</button>
        </div>
        ${canCreateUser ? `<a class="btn btn-primary" href="#/equipment/new">${icon('plus', 15)}<span>Novo equipamento</span></a>` : ''}
      </div>
    </div>
    <div class="flex gap-6 flex-wrap mb-16" id="statusChips">${statusChipCounts(data.summary)}<span class="chip" style="margin-left:auto">${icon('package', 13)} ${data.total} resultado(s)</span></div>
    ${filterHtml}
    <div id="bulkBar" class="card card-pad mb-12" style="display:none;padding:10px 14px">
      <div class="flex items-center gap-10 flex-wrap">
        <strong id="bulkCount" class="small"></strong>
        ${ctx.can('movements', 'create') ? `<button class="btn btn-sm" id="bulkTransfer">${icon('move', 14)} Transferir para sala</button>` : ''}
        ${ctx.can('labels') ? `<a class="btn btn-sm" id="bulkLabels" href="#/labels">${icon('qr', 14)} Gerar etiquetas</a>` : ''}
        <button class="btn btn-sm btn-ghost" id="bulkClear">Limpar seleção</button>
      </div>
    </div>
    <div id="listArea"></div>`;

  // --- filtros
  const form = document.getElementById('filterForm');
  document.getElementById('toggleMore').addEventListener('click', (e) => {
    const collapsed = document.getElementById('moreFilters').classList.toggle('hidden');
    e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(form);
    const next = { ...ctx.query };
    for (const [k, v] of Object.entries(values)) {
      if (k === 'stale_days') { if (v) next.stale_days = meta.settings?.stale_days || 90; else delete next.stale_days; }
      else if (v === true) next[k] = '1';
      else if (v === false || v === '') delete next[k];
      else next[k] = v;
    }
    next.page = 1;
    if (mode === 'stock' && !next.status) delete next.status;
    navigateQuery(mode, next, ctx.navigate);
  });

  // --- exportar
  document.getElementById('exportBtn')?.addEventListener('click', () => {
    const paramsExp = { ...ctx.query };
    if (mode === 'stock' && !paramsExp.status && !paramsExp.storage) paramsExp.status = 'available';
    if (mode === 'stock' && paramsExp.storage === '1') { delete paramsExp.status; }
    paramsExp.format = 'xlsx';
    download(`/api/reports/inventory/export${qs(paramsExp)}`);
  });

  // --- alternar visão
  document.querySelectorAll('#viewToggle [data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      view = btn.dataset.view;
      localStorage.setItem(VIEW_KEY, view);
      document.querySelectorAll('#viewToggle [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
      drawList();
    });
  });

  function renderRow(e) {
    return `<tr class="${selected.has(e.id) ? 'row-selected' : ''}" data-row="${e.id}">
      <td><input type="checkbox" class="checkbox" data-select="${e.id}" ${selected.has(e.id) ? 'checked' : ''} aria-label="Selecionar ${esc(e.code)}"></td>
      <td><a class="cell-code" href="#/equipment/${e.id}">${esc(e.code)}</a></td>
      <td><div style="display:flex;align-items:center;gap:9px">
        <span class="eq-card-icon" style="width:32px;height:32px;flex-basis:32px;border-radius:8px">${icon(iconForCategory(e.category_name), 15)}</span>
        <div style="min-width:0"><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)} ${e.is_demo ? '<span class="demo-tag">Demo</span>' : ''}</a>
        <span class="cell-sub">${esc(e.brand_name || 'Sem fabricante')}${e.model ? ` · ${esc(e.model)}` : ''}${e.serial_number ? ` · SN ${esc(e.serial_number)}` : ''}</span></div>
      </div></td>
      <td><span class="small">${esc(e.category_name || '—')}</span>${e.subcategory_name ? `<span class="cell-sub">${esc(e.subcategory_name)}</span>` : ''}</td>
      <td>${conditionBadge(e.condition)}</td>
      <td>${statusBadge(e.status)}</td>
      <td><span class="small">${esc(e.room_name || 'Sem localização')}</span>${e.cabinet ? `<span class="cell-sub">${esc(e.cabinet)}</span>` : ''}</td>
      <td>${e.collaborator_name ? `<span class="small">${esc(e.collaborator_name)}</span>` : '<span class="muted small">—</span>'}</td>
      <td class="num small">${e.acquisition_value != null ? fmtMoney(e.acquisition_value) : '—'}</td>
      <td class="small nowrap">${fmtDate(e.created_at)}</td>
      <td><div class="actions">
        <a class="icon-btn plain" style="width:30px;height:30px" href="#/equipment/${e.id}" title="Ver ficha">${icon('eye', 15)}</a>
        ${canWriteUser ? `<a class="icon-btn plain" style="width:30px;height:30px" href="#/equipment/${e.id}/edit" title="Editar">${icon('edit', 15)}</a>` : ''}
      </div></td>
    </tr>`;
  }

  function renderCard(e) {
    return `<div class="eq-card ${e.is_demo ? 'demo' : ''}" data-card="${e.id}">
      <div class="eq-card-top">
        <div class="eq-card-icon" style="background:${hex(e.condition)};color:${conditionMeta(e.condition).color}">${icon(iconForCategory(e.category_name), 20)}</div>
        <div style="flex:1;min-width:0">
          <a class="eq-card-title" href="#/equipment/${e.id}" style="text-decoration:none;display:block">${esc(e.name)}</a>
          <span class="eq-card-code">${esc(e.code)}</span>
        </div>
        <input type="checkbox" class="checkbox" data-select="${e.id}" ${selected.has(e.id) ? 'checked' : ''} aria-label="Selecionar">
      </div>
      <div class="eq-card-body">
        <div class="eq-card-badges">${conditionBadge(e.condition)} ${statusBadge(e.status)}</div>
        <div class="eq-card-meta">
          <div>${icon('tag', 13)} ${esc(e.category_name || 'Sem categoria')}${e.brand_name ? ` · ${esc(e.brand_name)}` : ''}</div>
          <div>${icon('mapPin', 13)} ${esc(e.room_name || 'Sem localização')}${e.cabinet ? ` · ${esc(e.cabinet)}` : ''}</div>
          <div>${icon('user', 13)} ${e.collaborator_name ? esc(e.collaborator_name) : 'Sem responsável'}</div>
        </div>
      </div>
      <div class="eq-card-foot">
        <span class="tiny muted">${fmtDate(e.created_at)}</span>
        <div class="flex gap-4">
          ${canWriteUser ? `<a class="icon-btn plain" style="width:28px;height:28px" href="#/equipment/${e.id}/edit" title="Editar">${icon('edit', 14)}</a>` : ''}
          <a class="icon-btn plain" style="width:28px;height:28px" href="#/equipment/${e.id}" title="Ver ficha">${icon('eye', 15)}</a>
        </div>
      </div>
    </div>`;
  }

  function drawList() {
    const area = document.getElementById('listArea');
    if (!area) return;
    if (!items.length) {
      area.innerHTML = `<div class="table-card">${emptyState('package', 'Nenhum equipamento encontrado', 'Ajuste os filtros ou cadastre o primeiro equipamento deste estoque.', canCreateUser ? '<a class="btn btn-primary" href="#/equipment/new">Cadastrar equipamento</a>' : '')}</div>`;
      return;
    }
    if (view === 'cards') {
      area.innerHTML = `<div class="cards-grid">${items.map(renderCard).join('')}</div>
        <div class="table-footer" style="margin-top:14px;border:1px solid var(--border);border-radius:var(--radius)">${paginationInner()}</div>`;
    } else {
      area.innerHTML = `<div class="table-card"><div class="table-wrap"><table class="data">
        <thead><tr>
          <th style="width:36px"><input type="checkbox" class="checkbox" id="selectAll" aria-label="Selecionar todos"></th>
          ${sortTh('code', 'Código', query)}<th>Equipamento</th>${sortTh('category', 'Categoria', query)}
          ${sortTh('condition', 'Condição', query)}${sortTh('status', 'Situação', query)}
          ${sortTh('room', 'Localização', query)}${sortTh('collaborator', 'Responsável', query)}
          ${sortTh('acquisition_value', 'Valor', query)}${sortTh('created_at', 'Cadastro', query)}<th></th>
        </tr></thead><tbody>${items.map(renderRow).join('')}</tbody>
      </table></div>${paginationInner()}</div>`;
    }
    bindListEvents(area);
  }

  function paginationInner() {
    const pag = document.createElement('div');
    pag.innerHTML = paginationHtml(data.page, data.pages, data.total, pageSize);
    const footer = pag.firstElementChild;
    return footer.innerHTML;
  }

  function bindListEvents(area) {
    bindPagination(area, (p) => { navigateQuery(mode, { ...ctx.query, page: p }, ctx.navigate); });
    area.querySelectorAll('[data-select]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = Number(cb.dataset.select);
        if (cb.checked) selected.add(id); else selected.delete(id);
        document.querySelectorAll(`[data-select="${id}"]`).forEach((x) => { x.checked = cb.checked; });
        document.querySelectorAll(`[data-row="${id}"]`).forEach((r) => r.classList.toggle('row-selected', cb.checked));
        updateBulk();
      });
    });
    const selectAll = area.querySelector('#selectAll');
    if (selectAll) {
      selectAll.addEventListener('change', () => {
        items.forEach((e) => { if (selectAll.checked) selected.add(e.id); else selected.delete(e.id); });
        drawList();
        updateBulk();
      });
    }
    area.querySelectorAll('th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        const dir = query.sort === key && query.dir === 'asc' ? 'desc' : 'asc';
        navigateQuery(mode, { ...ctx.query, sort: key, dir, page: 1 }, ctx.navigate);
      });
    });
  }

  function updateBulk() {
    const bar = document.getElementById('bulkBar');
    if (!bar) return;
    bar.style.display = selected.size ? '' : 'none';
    const count = document.getElementById('bulkCount');
    if (count) count.textContent = `${selected.size} equipamento(s) selecionado(s)`;
    const link = document.getElementById('bulkLabels');
    if (link) link.href = `#/labels?ids=${Array.from(selected).join(',')}`;
  }

  drawList();

  const clearBtn = document.getElementById('bulkClear');
  if (clearBtn) clearBtn.addEventListener('click', () => { selected.clear(); drawList(); updateBulk(); });

  const transferBtn = document.getElementById('bulkTransfer');
  if (transferBtn) transferBtn.addEventListener('click', () => openBulkTransfer(Array.from(selected), ctx));

  if (mode === 'stock') {
    // Resumo rápido do estoque
    try {
      const dash = await api.get('/dashboard');
      const chips = document.getElementById('statusChips');
      if (chips) {
        chips.innerHTML = `<a class="chip ${query.status === 'available' ? 'active' : ''}" href="#/stock?status=available">${icon('checkCircle', 13)} Disponíveis <b>${dash.cards.available}</b></a>
          <a class="chip ${query.storage === '1' ? 'active' : ''}" href="#/stock?storage=1">${icon('warehouse', 13)} Armazenados <b>${dash.cards.storage}</b></a>
          <a class="chip" href="#/stock?status=in_use">${icon('userCheck', 13)} Em uso <b>${dash.cards.in_use}</b></a>
          <a class="chip" href="#/stock?status=maintenance">${icon('wrench', 13)} Manutenção <b>${dash.cards.maintenance}</b></a>
          <a class="chip" href="#/stock?stale_days=${dash.alerts.staleDays}">${icon('clock', 13)} Parados +${dash.alerts.staleDays}d <b>${dash.alerts.staleCount}</b></a>
          <span class="chip" style="margin-left:auto">${icon('package', 13)} ${data.total} resultado(s)</span>`;
      }
    } catch { /* mantém resumo por situação */ }
  }
}

function hex(condition) {
  const c = conditionMeta(condition).color;
  return `color-mix(in srgb, ${c} 12%, transparent)`;
}

function sortTh(key, label, query) {
  const active = query.sort === key;
  const ind = active ? (query.dir === 'asc' ? '▲' : '▼') : '';
  return `<th class="sortable" data-sort="${key}">${esc(label)}<span class="sort-ind">${ind}</span></th>`;
}

function navigateQuery(mode, query, navigate) {
  const clean = {};
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    clean[k] = v;
  }
  navigate(`/${mode === 'stock' ? 'stock' : 'equipment'}${qs(clean)}`);
}

async function openBulkTransfer(ids, ctx) {
  const meta = getMeta();
  const modal = openModal({
    title: `Transferir ${ids.length} equipamento(s)`,
    subtitle: 'A movimentação será registrada no histórico de cada equipamento.',
    body: `<form id="bulkTransferForm">
      ${field({ name: 'to_room_id', label: 'Sala de destino', type: 'select', required: true, options: [{ value: '', label: 'Selecione...' }, ...meta.rooms.map((r) => ({ value: r.id, label: `${r.name} — ${r.unit_name || ''}` }))] })}
      ${field({ name: 'notes', label: 'Observações', type: 'textarea', placeholder: 'Motivo da transferência (opcional)' })}
      <div class="alert-box info mt-12">${icon('info', 17)}<div>Equipamentos em manutenção ou descartados não podem ser transferidos. Itens com responsável manterão o vínculo.</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="confirmBulkTransfer">Transferir</button>`,
    onMount(el, close) {
      el.querySelector('#confirmBulkTransfer').addEventListener('click', async (e) => {
        const form = el.querySelector('#bulkTransferForm');
        const values = serializeForm(form);
        if (!values.to_room_id) { toast('Selecione a sala de destino.', 'warning'); return; }
        const btn = e.currentTarget;
        btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Transferindo...';
        let ok = 0; const errors = [];
        for (const id of ids) {
          try {
            await api.post('/movements', { equipment_id: id, type: 'transfer', to_room_id: Number(values.to_room_id), notes: values.notes });
            ok += 1;
          } catch (err) { errors.push(err.message); }
        }
        close();
        if (ok) toast(`${ok} equipamento(s) transferido(s) com sucesso.`);
        if (errors.length) toast(`${errors.length} item(ns) não puderam ser transferidos: ${errors[0]}`, 'warning', 6000);
        ctx.navigate(`/rooms/${values.to_room_id}`);
      });
    },
  });
  return modal;
}

/* =========================================================
   FORMULÁRIO
   ========================================================= */
export async function renderEquipmentForm(container, ctx) {
  const meta = getMeta();
  const isEdit = ctx.mode === 'edit';
  let eq = null;
  if (isEdit) {
    const data = await api.get(`/equipment/${ctx.params[0]}`);
    eq = data.equipment;
    if (eq.deleted_at) throw new Error('Este equipamento está excluído logicamente e não pode ser editado.');
  }
  const title = isEdit ? `Editar ${eq.name}` : 'Cadastrar novo equipamento';
  const selectedCategory = eq?.category_id || '';
  const specs = eq?.specs || {};

  container.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(title)}</h1><p class="subtitle">${isEdit ? `Código ${esc(eq.code)} · alterações relevantes são registradas no histórico.` : 'O código interno será gerado automaticamente. Campos com * são obrigatórios.'}</p></div>
      <div class="page-actions">
        <a class="btn" href="${isEdit ? `#/equipment/${eq.id}` : '#/equipment'}">${icon('arrowLeft', 15)} Voltar</a>
        ${isEdit ? `<a class="btn" target="_blank" href="/api/equipment/${eq.id}/qr-url">${icon('qr', 15)} QR Code</a>` : ''}
      </div>
    </div>
    <form id="equipmentForm" class="card" novalidate>
      <div class="form-section">
        <div class="form-section-head"><div class="form-section-icon">${icon('package', 17)}</div><div><h3>Identificação</h3><p>Informações principais do patrimônio e da aquisição.</p></div></div>
        <div class="form-grid cols-3">
          <div class="field span-3"><label>Código interno</label><div style="display:flex;gap:8px;align-items:center"><input value="${esc(eq ? eq.code : 'Gerado automaticamente ao salvar')}" disabled /><span class="chip">${icon('sparkles', 12)} Automático</span></div></div>
          ${field({ name: 'name', label: 'Nome do equipamento', required: true, value: eq?.name, placeholder: 'Ex.: Notebook Lenovo ThinkPad E14', span: 2 })}
          ${field({ name: 'category_id', label: 'Categoria', type: 'select', required: true, value: selectedCategory, options: meta.categories.map((c) => ({ value: c.id, label: c.name })) })}
          ${field({ name: 'subcategory_id', label: 'Subcategoria', type: 'select', value: eq?.subcategory_id, options: [] })}
          ${field({ name: 'brand_id', label: 'Fabricante / marca', type: 'select', value: eq?.brand_id, options: [{ value: '', label: 'Selecione...' }, ...meta.brands.map((b) => ({ value: b.id, label: b.name }))] })}
          ${field({ name: 'model', label: 'Modelo', value: eq?.model })}
          ${field({ name: 'serial_number', label: 'Número de série', value: eq?.serial_number, hint: 'Opcional, mas não pode duplicar.' })}
          ${field({ name: 'patrimony', label: 'Patrimônio da empresa', value: eq?.patrimony, hint: 'Opcional, mas não pode duplicar.' })}
          ${field({ name: 'extra_code', label: 'Código de identificação adicional', value: eq?.extra_code })}
          ${field({ name: 'acquisition_date', label: 'Data de aquisição', type: 'date', value: eq?.acquisition_date })}
          ${field({ name: 'acquisition_value', label: 'Valor de aquisição (R$)', type: 'number', step: '0.01', min: '0', value: eq?.acquisition_value })}
          ${field({ name: 'invoice_number', label: 'Nota fiscal', value: eq?.invoice_number })}
          ${field({ name: 'supplier', label: 'Fornecedor', value: eq?.supplier })}
          ${field({ name: 'notes', label: 'Observações gerais', type: 'textarea', value: eq?.notes, span: 3 })}
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-head"><div class="form-section-icon">${icon('cpu', 17)}</div><div><h3>Especificações técnicas</h3><p>Os campos variam conforme a categoria selecionada.</p></div></div>
        <div class="form-grid cols-3" id="specsArea"></div>
      </div>

      <div class="form-section">
        <div class="form-section-head"><div class="form-section-icon">${icon('sliders', 17)}</div><div><h3>Campos personalizados</h3><p>Adicione informações específicas deste equipamento.</p></div></div>
        <div id="customFields" class="flex-col gap-6"></div>
        <button type="button" class="btn btn-sm mt-10" id="addCustomField">${icon('plus', 14)} Adicionar campo</button>
      </div>

      <div class="form-section">
        <div class="form-section-head"><div class="form-section-icon">${icon('shieldCheck', 17)}</div><div><h3>Estado de conservação</h3><p>Condição física é diferente da situação operacional.</p></div></div>
        <div class="form-grid">
          ${field({ name: 'condition', label: 'Condição física', type: 'select', required: true, value: eq?.condition || 'good', options: meta.conditions.map((c) => ({ value: c.key, label: `${c.label} — ${c.description || ''}` })) })}
          <div class="field"><label>Resumo da condição</label><div class="alert-box info">${icon('info', 17)}<div id="conditionHint">${esc(conditionMeta(eq?.condition || 'good').description || '')}</div></div></div>
          ${field({ name: 'condition_notes', label: 'Descrição detalhada da condição física', type: 'textarea', value: eq?.condition_notes, span: 2, placeholder: 'Arranhões, avarias, defeitos, peças faltantes...' })}
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-head"><div class="form-section-icon">${icon('activity', 17)}</div><div><h3>Situação e responsável</h3><p>Defina onde o equipamento está e quem é o responsável atual.</p></div></div>
        <div class="form-grid cols-3">
          ${field({ name: 'status', label: 'Situação operacional', type: 'select', required: true, value: eq?.status || 'available', options: meta.statuses.filter((s) => s.key !== 'discarded').map((s) => ({ value: s.key, label: s.label })) })}
          ${field({ name: 'collaborator_id', label: 'Colaborador responsável', type: 'select', value: eq?.collaborator_id, options: [{ value: '', label: 'Sem responsável' }, ...meta.collaborators.map((c) => ({ value: c.id, label: `${c.name}${c.registration ? ` (${c.registration})` : ''} — ${c.department_name || 'Sem depto.'}` }))], hint: 'Obrigatório para "Em uso" e "Emprestado".' })}
          ${field({ name: 'delivery_date', label: 'Data de entrega', type: 'date', value: eq?.delivery_date })}
          ${field({ name: 'delivered_by', label: 'Responsável pela movimentação', value: eq?.delivered_by, placeholder: 'Quem entregou o equipamento' })}
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-head"><div class="form-section-icon">${icon('mapPin', 17)}</div><div><h3>Localização</h3><p>Unidade e departamento são preenchidos a partir da sala selecionada.</p></div></div>
        <div class="form-grid cols-3">
          ${field({ name: 'room_id', label: 'Sala / local', type: 'select', value: eq?.room_id, options: [{ value: '', label: 'Sem localização' }, ...meta.rooms.map((r) => ({ value: r.id, label: `${r.name} — ${r.unit_name || ''}${r.is_storage ? ' (estoque)' : ''}` }))] })}
          ${field({ name: 'cabinet', label: 'Armário / posição de armazenamento', value: eq?.cabinet, placeholder: 'Ex.: Prateleira A1, Gaveta 3' })}
          ${field({ name: 'location_notes', label: 'Observações sobre a localização', value: eq?.location_notes })}
        </div>
        <div class="alert-box info mt-12">${icon('info', 17)}<div>Sem sala definida, o equipamento aparecerá nos alertas de "sem localização" do dashboard.</div></div>
      </div>

      <div class="form-sticky-actions">
        <div class="left">${isEdit ? `Última atualização: ${esc(fmtDateTime(eq.updated_at))}` : 'Novo registro · dados de demonstração não são criados aqui.'}</div>
        <div class="right">
          <a class="btn" href="${isEdit ? `#/equipment/${eq.id}` : '#/equipment'}">Cancelar</a>
          <button type="submit" class="btn btn-primary" id="saveEqBtn">${icon('check', 16)} ${isEdit ? 'Salvar alterações' : 'Cadastrar equipamento'}</button>
        </div>
      </div>
    </form>`;

  const form = document.getElementById('equipmentForm');
  const catSelect = form.elements.category_id;
  const subSelect = form.elements.subcategory_id;
  const specsArea = document.getElementById('specsArea');
  const condSelect = form.elements.condition;
  const statusSelect = form.elements.status;
  const collabSelect = form.elements.collaborator_id;
  let currentSpecs = { ...specs };

  const updateConditionHint = () => {
    const hint = document.getElementById('conditionHint');
    if (hint) hint.textContent = conditionMeta(condSelect.value).description || '';
  };

  const updateSubcategories = (categoryId) => {
    const list = meta.subcategories.filter((s) => String(s.category_id) === String(categoryId));
    subSelect.innerHTML = `<option value="">Nenhuma / não se aplica</option>${list.map((s) => `<option value="${s.id}" ${String(s.id) === String(eq?.subcategory_id || '') ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}`;
  };

  const renderSpecs = (categoryId) => {
    const cat = meta.categories.find((c) => String(c.id) === String(categoryId));
    const schema = cat?.technical_schema || [];
    if (!schema.length) {
      specsArea.innerHTML = `<div class="span-3">${emptyState('cpu', 'Sem campos técnicos para esta categoria', 'Você pode usar os campos personalizados para registrar especificações adicionais.')}</div>`;
      return;
    }
    specsArea.innerHTML = schema.map((f) => {
      const value = currentSpecs[f.key] || '';
      if (f.type === 'select') {
        return `<div class="field" data-field="spec_${f.key}"><label>${esc(f.label)}</label><select data-spec="${esc(f.key)}"><option value="">Selecione...</option>${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(o) === String(value) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
      }
      if (f.type === 'textarea') {
        return `<div class="field span-2" data-field="spec_${f.key}"><label>${esc(f.label)}</label><textarea data-spec="${esc(f.key)}" rows="2">${esc(value)}</textarea></div>`;
      }
      return `<div class="field" data-field="spec_${f.key}"><label>${esc(f.label)}</label><input type="${f.type === 'number' ? 'number' : 'text'}" data-spec="${esc(f.key)}" value="${esc(value)}" placeholder="${esc(f.placeholder || '')}" /></div>`;
    }).join('');
  };

  updateSubcategories(selectedCategory);
  renderSpecs(selectedCategory);
  updateConditionHint();

  catSelect.addEventListener('change', () => {
    collectSpecs();
    updateSubcategories(catSelect.value);
    renderSpecs(catSelect.value);
  });
  condSelect.addEventListener('change', updateConditionHint);

  function collectSpecs() {
    specsArea.querySelectorAll('[data-spec]').forEach((input) => {
      currentSpecs[input.dataset.spec] = input.value.trim();
    });
  }

  // Campos personalizados
  const customBox = document.getElementById('customFields');
  const customRow = (label = '', value = '') => {
    const row = document.createElement('div');
    row.className = 'list-editor-row';
    row.innerHTML = `<input placeholder="Nome do campo" class="cf-label" value="${esc(label)}" style="max-width:230px" />
      <input placeholder="Valor" class="cf-value" value="${esc(value)}" />
      <button type="button" class="icon-btn plain" style="width:32px;height:32px;color:var(--red)">${icon('trash', 15)}</button>`;
    row.querySelector('button').addEventListener('click', () => row.remove());
    customBox.appendChild(row);
  };
  (eq?.custom_fields || []).forEach((f) => customRow(f.label, f.value));
  document.getElementById('addCustomField').addEventListener('click', () => customRow());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    collectSpecs();
    const customFields = Array.from(customBox.querySelectorAll('.list-editor-row')).map((row) => ({
      label: row.querySelector('.cf-label').value.trim(),
      value: row.querySelector('.cf-value').value.trim(),
    })).filter((f) => f.label || f.value);
    const values = serializeForm(form);
    values.specs = currentSpecs;
    values.custom_fields = customFields;
    if (values.subcategory_id === '') values.subcategory_id = null;
    if (values.brand_id === '') values.brand_id = null;
    if (values.room_id === '') values.room_id = null;
    if (values.collaborator_id === '') values.collaborator_id = null;
    if (values.acquisition_value === '') values.acquisition_value = null;
    const btn = document.getElementById('saveEqBtn');
    btn.disabled = true; const old = btn.innerHTML;
    btn.innerHTML = '<span class="spinner"></span> Salvando...';
    try {
      const res = isEdit ? await api.put(`/equipment/${eq.id}`, values) : await api.post('/equipment', values);
      toast(res.message);
      ctx.navigate(`/equipment/${res.equipment.id}`);
    } catch (err) {
      if (!showFormErrors(form, err)) toast(err.message, 'error', 6000);
      else toast('Verifique os campos destacados.', 'warning');
      btn.disabled = false; btn.innerHTML = old;
      const first = form.querySelector('.field.invalid');
      if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

/* =========================================================
   FICHA DETALHADA
   ========================================================= */
export async function renderEquipmentDetail(container, ctx) {
  const id = Number(ctx.params[0]);
  const data = await api.get(`/equipment/${id}`);
  const eq = data.equipment;
  const meta = getMeta();
  const schema = meta.categories.find((c) => c.id === eq.category_id)?.technical_schema || [];
  const canEdit = canWrite(ctx) && !eq.deleted_at && eq.status !== 'discarded';
  const usable = !eq.deleted_at && eq.status !== 'discarded';
  const canMove = usable && ctx.can('movements', 'create');
  const canMaintain = usable && ctx.can('maintenance', 'create');
  const canDispose = usable && ctx.can('disposals', 'create');
  const isAdmin = ctx.can('equipment', 'delete');
  const catIcon = iconForCategory(eq.category_name);

  const tabs = [
    { key: 'overview', label: 'Visão geral', icon: 'info' },
    { key: 'specs', label: 'Especificações', icon: 'cpu' },
    { key: 'location', label: 'Localização', icon: 'mapPin' },
    { key: 'docs', label: 'Documentos', icon: 'paperclip', count: data.attachments.length },
    { key: 'maintenance', label: 'Manutenções', icon: 'wrench', count: data.maintenance.length },
    { key: 'disposals', label: 'Descarte', icon: 'trash', count: data.disposals.length },
    { key: 'movements', label: 'Movimentações', icon: 'activity', count: data.movements.length },
    { key: 'history', label: 'Histórico', icon: 'history', count: data.history.length },
  ].filter((tab) => !['maintenance', 'disposals', 'movements', 'history'].includes(tab.key) || ctx.can(tab.key));

  container.innerHTML = `
    <div class="page-head" style="margin-bottom:14px">
      <div class="detail-head">
        <div class="detail-head-icon">${icon(catIcon, 26)}</div>
        <div class="detail-title">
          <h1>${esc(eq.name)} ${eq.is_demo ? '<span class="demo-tag">Demonstração</span>' : ''}</h1>
          <div class="meta">
            <span class="mono" style="color:var(--primary);font-weight:700">${esc(eq.code)}</span>
            <span class="sep"></span><span>${esc(eq.category_name || 'Sem categoria')}${eq.subcategory_name ? ` · ${esc(eq.subcategory_name)}` : ''}</span>
            <span class="sep"></span><span>${esc(eq.brand_name || 'Sem fabricante')}${eq.model ? ` · ${esc(eq.model)}` : ''}</span>
            ${eq.deleted_at ? '<span class="badge" style="color:var(--red);background:var(--red-soft)">Excluído logicamente</span>' : ''}
          </div>
          <div class="flex gap-6 mt-10 flex-wrap">${statusBadge(eq.status, { lg: true })} ${conditionBadge(eq.condition, { lg: true })} ${eq.patrimony ? `<span class="chip">${icon('tag', 13)} Patrimônio ${esc(eq.patrimony)}</span>` : ''}</div>
        </div>
      </div>
      <div class="page-actions">
        ${canEdit ? `<a class="btn" href="#/equipment/${eq.id}/edit">${icon('edit', 15)} Editar</a>` : ''}
        ${canMove ? `<button class="btn btn-primary" id="moveBtn">${icon('activity', 15)} Movimentar</button>` : ''}
        <div class="dropdown">
          <button class="btn icon-btn" id="moreEqBtn" style="width:38px">${icon('moreHorizontal', 18)}</button>
          <div class="dropdown-menu" id="moreEqMenu" hidden>
            <a class="dropdown-item" href="#/labels?ids=${eq.id}">${icon('qr', 15)} Etiqueta / QR Code</a>
            ${canMaintain ? `<button class="dropdown-item" id="maintBtn">${icon('wrench', 15)} Abrir manutenção</button>` : ''}
            ${canDispose ? `<button class="dropdown-item" id="dispBtn">${icon('trash', 15)} Solicitar descarte</button>` : ''}
            <a class="dropdown-item" href="#/history?equipment_id=${eq.id}">${icon('history', 15)} Histórico completo</a>
            ${isAdmin && !eq.deleted_at ? `<div class="dropdown-sep"></div><button class="dropdown-item danger" id="deleteEqBtn">${icon('trash', 15)} Excluir equipamento</button>` : ''}
            ${isAdmin && eq.deleted_at ? `<div class="dropdown-sep"></div><button class="dropdown-item" id="restoreEqBtn">${icon('refresh', 15)} Restaurar equipamento</button>` : ''}
          </div>
        </div>
      </div>
    </div>

    <div class="detail-layout">
      <div class="card" style="overflow:hidden">
        <div class="detail-tabs" id="detailTabs">${tabs.map((t, i) => `<button class="detail-tab ${i === 0 ? 'active' : ''}" data-tab="${t.key}">${icon(t.icon, 14)} ${esc(t.label)}${t.count ? `<span class="n">${t.count}</span>` : ''}</button>`).join('')}</div>
        <div id="tabPanels"></div>
      </div>
      <div class="detail-side">
        <div class="side-card">
          <h3>Etiqueta e QR Code</h3>
          <div class="qr-box"><img src="/api/equipment/${eq.id}/qr" alt="QR Code ${esc(eq.code)}" /></div>
          <p class="tiny muted mt-8" style="text-align:center">Escaneie para abrir esta ficha no sistema.</p>
          ${ctx.can('labels', 'print') ? `<div class="flex gap-6 mt-12"><a class="btn btn-sm btn-block" href="#/labels?ids=${eq.id}">${icon('print', 14)} Imprimir etiqueta</a></div>` : ''}
        </div>
        <div class="side-card">
          <h3>Resumo do equipamento</h3>
          <div class="side-row"><span class="k">Situação</span><span class="v">${statusBadge(eq.status)}</span></div>
          <div class="side-row"><span class="k">Condição</span><span class="v">${conditionBadge(eq.condition)}</span></div>
          <div class="side-row"><span class="k">Localização</span><span class="v">${esc(eq.room_name || 'Sem localização')}</span></div>
          <div class="side-row"><span class="k">Responsável</span><span class="v">${eq.collaborator_name ? esc(eq.collaborator_name) : '—'}</span></div>
          <div class="side-row"><span class="k">Valor</span><span class="v">${fmtMoney(eq.acquisition_value)}</span></div>
          <div class="side-row"><span class="k">Cadastro</span><span class="v">${fmtDate(eq.created_at)}</span></div>
        </div>
        <div class="side-card">
          <h3>Ações rápidas</h3>
          <div class="flex-col gap-6">
            ${canMove && eq.status === 'available' ? `<button class="btn btn-sm" id="quickDelivery">${icon('userCheck', 14)} Entregar a colaborador</button>
            <button class="btn btn-sm" id="quickLoan">${icon('share', 14)} Emprestar temporariamente</button>` : ''}
            ${canMove && ['in_use', 'borrowed'].includes(eq.status) ? `<button class="btn btn-sm" id="quickReturn">${icon('undo', 14)} Registrar devolução</button>` : ''}
            ${canMove && eq.status === 'available' ? `<button class="btn btn-sm" id="quickMaintenance">${icon('wrench', 14)} Enviar para manutenção</button>` : ''}
            ${canMove && eq.status === 'maintenance' ? `<button class="btn btn-sm" id="quickMaintReturn">${icon('check', 14)} Retorno da manutenção</button>` : ''}
            <a class="btn btn-sm" href="#/movements?equipment_id=${eq.id}">${icon('activity', 14)} Ver movimentações</a>
            <a class="btn btn-sm" href="#/reports?report=inventory">${icon('chart', 14)} Relatório do inventário</a>
          </div>
        </div>
      </div>
    </div>`;

  const panels = {
    overview: overviewPanel(eq, data),
    specs: specsPanel(eq, schema),
    location: locationPanel(eq, data),
    docs: docsPanel(eq, data, ctx),
    maintenance: maintenancePanel(eq, data, canMaintain),
    disposals: disposalsPanel(eq, data, canDispose),
    movements: movementsPanel(data),
    history: historyPanel(data),
  };
  const panelBox = document.getElementById('tabPanels');
  const showTab = (key) => {
    if (!tabs.some((tab) => tab.key === key)) key = 'overview';
    panelBox.innerHTML = `<div class="detail-panel">${panels[key]}</div>`;
    document.querySelectorAll('#detailTabs .detail-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === key));
    bindPanel(key);
  };
  document.querySelectorAll('#detailTabs .detail-tab').forEach((btn) => btn.addEventListener('click', () => showTab(btn.dataset.tab)));
  showTab(new URLSearchParams(location.hash.split('?')[1] || '').get('tab') || 'overview');

  function bindPanel(key) {
    if (key === 'docs') bindDocs();
    if (key === 'maintenance') {
      const btn = panelBox.querySelector('#newMaintFromDetail');
      if (btn) btn.addEventListener('click', () => openMaintenanceFromDetail(eq, ctx, () => ctx.navigate(`/equipment/${eq.id}`)));
    }
    if (key === 'disposals') {
      const btn = panelBox.querySelector('#newDisposalFromDetail');
      if (btn) btn.addEventListener('click', () => openDisposalFromDetail(eq, ctx, () => ctx.navigate(`/equipment/${eq.id}`)));
    }
    if (key === 'history') {
      panelBox.querySelectorAll('[data-filter-history]').forEach((btn) => btn.addEventListener('click', () => {
        panelBox.querySelectorAll('[data-filter-history]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        panelBox.querySelectorAll('[data-h-event]').forEach((row) => {
          row.style.display = btn.dataset.filterHistory === 'all' || row.dataset.hEvent.includes(btn.dataset.filterHistory) ? '' : 'none';
        });
      }));
    }
  }

  async function bindDocs() {
    const form = panelBox.querySelector('#attachmentForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const files = form.querySelector('[name="files"]').files;
      if (!files.length) { toast('Selecione ao menos um arquivo.', 'warning'); return; }
      const fd = new FormData();
      for (const f of files) fd.append('files', f);
      fd.append('kind', form.querySelector('[name="kind"]').value);
      try {
        const res = await api.upload(`/equipment/${eq.id}/attachments`, fd);
        toast(res.message);
        ctx.navigate(`/equipment/${eq.id}?tab=docs`, { replace: true });
      } catch (err) { toast(err.message, 'error'); }
    });
    panelBox.querySelectorAll('[data-del-att]').forEach((btn) => btn.addEventListener('click', async () => {
      if (!await confirmDialog({ title: 'Remover anexo', message: 'O arquivo será removido permanentemente. Deseja continuar?', danger: true, confirmLabel: 'Remover' })) return;
      try { await api.del(`/attachments/${btn.dataset.delAtt}`); toast('Anexo removido.'); ctx.navigate(`/equipment/${eq.id}?tab=docs`, { replace: true }); } catch (err) { toast(err.message, 'error'); }
    }));
  }

  // Ações do cabeçalho
  import('../ui.js').then(({ setupDropdown }) => {
    const trigger = document.getElementById('moreEqBtn');
    const menu = document.getElementById('moreEqMenu');
    if (trigger && menu) setupDropdown(trigger, menu);
  });
  menuClick('moveBtn', () => openMovementModal(eq, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true })));
  menuClick('quickDelivery', () => openMovementModal(eq, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true }), 'delivery'));
  menuClick('quickLoan', () => openMovementModal(eq, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true }), 'loan'));
  menuClick('quickReturn', () => openMovementModal(eq, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true }), 'return'));
  menuClick('quickMaintenance', () => openMovementModal(eq, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true }), 'maintenance_send'));
  menuClick('quickMaintReturn', () => openMovementModal(eq, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true }), 'maintenance_return'));
  menuClick('maintBtn', () => openMaintenanceFromDetail(eq, ctx, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true })));
  menuClick('dispBtn', () => openDisposalFromDetail(eq, ctx, () => ctx.navigate(`/equipment/${eq.id}`, { replace: true })));
  const deleteBtn = document.getElementById('deleteEqBtn');
  if (deleteBtn) deleteBtn.addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Excluir equipamento', message: `Excluir <strong>${esc(eq.name)}</strong>?`, danger: true, confirmLabel: 'Excluir', details: 'A exclusão é lógica: o registro e todo o histórico são preservados e podem ser restaurados por um administrador.' })) return;
    try { const res = await api.del(`/equipment/${eq.id}`); toast(res.message); ctx.navigate('/equipment'); } catch (err) { toast(err.message, 'error'); }
  });
  const restoreBtn = document.getElementById('restoreEqBtn');
  if (restoreBtn) restoreBtn.addEventListener('click', async () => {
    try { const res = await api.post(`/equipment/${eq.id}/restore`); toast(res.message); ctx.navigate(`/equipment/${eq.id}`, { replace: true }); } catch (err) { toast(err.message, 'error'); }
  });

  function menuClick(id, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => {
      const menu = document.getElementById('moreEqMenu');
      if (menu) menu.hidden = true;
      fn();
    });
  }
}

function panel(title, subtitle, body, actions = '') {
  return `<div class="section-head"><div><h2 style="font-size:15px">${esc(title)}</h2>${subtitle ? `<div class="small muted mt-4">${subtitle}</div>` : ''}</div><div class="flex gap-6">${actions}</div></div>${body}`;
}

function overviewPanel(eq, data) {
  const info = (k, v, full = false) => `<div class="info-item ${full ? 'full' : ''}"><div class="k">${esc(k)}</div><div class="v ${v ? '' : 'muted'}">${v || '—'}</div></div>`;
  return panel('Identificação e aquisição', 'Dados cadastrais do equipamento', `<div class="info-grid">
    ${info('Código interno', `<span class="mono">${esc(eq.code)}</span>`)}
    ${info('Patrimônio', eq.patrimony ? esc(eq.patrimony) : '')}
    ${info('Número de série', eq.serial_number ? esc(eq.serial_number) : '')}
    ${info('Código adicional', eq.extra_code)}
    ${info('Categoria', eq.category_name)}
    ${info('Subcategoria', eq.subcategory_name)}
    ${info('Fabricante', eq.brand_name)}
    ${info('Modelo', eq.model)}
    ${info('Data de aquisição', eq.acquisition_date ? fmtDate(eq.acquisition_date) : '')}
    ${info('Valor de aquisição', eq.acquisition_value != null ? fmtMoney(eq.acquisition_value) : '')}
    ${info('Nota fiscal', eq.invoice_number)}
    ${info('Fornecedor', eq.supplier)}
    ${info('Data de entrega', eq.delivery_date ? fmtDate(eq.delivery_date) : '')}
    ${info('Entregue por', eq.delivered_by)}
    <div class="info-item full"><div class="k">Observações gerais</div><div class="v ${eq.notes ? '' : 'muted'}">${esc(eq.notes || '—')}</div></div>
    <div class="info-item full"><div class="k">Descrição da condição física</div><div class="v ${eq.condition_notes ? '' : 'muted'}">${esc(eq.condition_notes || '—')}</div></div>
  </div>
  <div class="divider"></div>
  <div class="flex items-center justify-between gap-12 flex-wrap">
    <div class="flex gap-16 flex-wrap">
      <div class="kpi"><div class="n">${data.movements.length}</div><div class="l">Movimentações</div></div>
      <div class="kpi"><div class="n">${data.maintenance.length}</div><div class="l">Manutenções</div></div>
      <div class="kpi"><div class="n">${data.attachments.length}</div><div class="l">Documentos</div></div>
      <div class="kpi"><div class="n">${data.history.length}</div><div class="l">Eventos</div></div>
    </div>
    <span class="tiny muted">Cadastrado em ${fmtDateTime(eq.created_at)}</span>
  </div>`);
}

function specsPanel(eq, schema) {
  const rows = [];
  for (const f of schema) {
    const v = eq.specs?.[f.key];
    if (v) rows.push(`<div class="spec-item"><div class="k">${esc(f.label)}</div><div class="v">${esc(v)}</div></div>`);
  }
  for (const [k, v] of Object.entries(eq.specs || {})) {
    if (schema.some((f) => f.key === k)) continue;
    if (v) rows.push(`<div class="spec-item"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`);
  }
  for (const f of eq.custom_fields || []) {
    rows.push(`<div class="spec-item"><div class="k">${esc(f.label)}</div><div class="v">${esc(f.value)}</div></div>`);
  }
  return panel('Especificações técnicas', 'Configuradas de acordo com a categoria do equipamento', rows.length
    ? `<div class="spec-grid">${rows.join('')}</div>`
    : emptyState('cpu', 'Nenhuma especificação registrada', 'Edite o equipamento para adicionar processador, memória, armazenamento e outros dados.'));
}

function locationPanel(eq, data) {
  const info = (k, v) => `<div class="info-item"><div class="k">${esc(k)}</div><div class="v ${v ? '' : 'muted'}">${v || '—'}</div></div>`;
  return panel('Localização e responsável', 'Onde está e quem responde por este equipamento', `
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px">
      <div class="card card-pad">
        <div class="flex items-center gap-10 mb-12"><div class="form-section-icon">${icon('mapPin', 16)}</div><div><strong style="font-size:13px">Localização</strong><div class="tiny muted">Sala, armário e observações</div></div></div>
        <div class="info-grid">${info('Unidade', eq.unit_name)}${info('Departamento', eq.department_name)}${info('Sala', eq.room_name)}${info('Armário / posição', eq.cabinet)}</div>
        <div class="info-item mt-12"><div class="k">Observações</div><div class="v ${eq.location_notes ? '' : 'muted'}">${esc(eq.location_notes || '—')}</div></div>
        ${eq.room_name ? `<a class="btn btn-sm mt-12" href="#/rooms/${eq.room_id}">${icon('building', 14)} Abrir sala</a>` : `<div class="alert-box warning mt-12">${icon('alertTriangle', 16)}<div>Equipamento sem localização definida. Corrija na edição.</div></div>`}
      </div>
      <div class="card card-pad">
        <div class="flex items-center gap-10 mb-12"><div class="form-section-icon">${icon('user', 16)}</div><div><strong style="font-size:13px">Responsável</strong><div class="tiny muted">Vínculo atual e histórico</div></div></div>
        ${eq.collaborator_name ? `<div class="flex items-center gap-10 mb-12">${avatar(eq.collaborator_name, 'lg')}<div><div style="font-weight:700">${esc(eq.collaborator_name)}</div><div class="tiny muted">${esc(eq.collaborator_registration || 'Sem matrícula')}</div></div></div>
          <div class="info-grid">${info('Departamento', eq.department_name)}${info('Data de entrega', eq.delivery_date ? fmtDate(eq.delivery_date) : '')}</div>
          <a class="btn btn-sm mt-12" href="#/collaborators/${eq.collaborator_id}">${icon('user', 14)} Abrir ficha do colaborador</a>`
        : `<div class="empty-state" style="padding:20px 0">${icon('user', 28)}<div class="small muted mt-8">Nenhum colaborador vinculado no momento.</div></div>`}
      </div>
    </div>
    <div class="divider"></div>
    <div class="section-head"><h3 style="font-size:13px">Movimentações recentes deste equipamento</h3><a class="small" href="#/movements?equipment_id=${eq.id}">Ver todas</a></div>
    ${data.movements.slice(0, 5).length ? `<div class="timeline">${data.movements.slice(0, 5).map((m) => `<div class="tl-item"><div class="tl-dot blue">${icon('activity', 10)}</div><div class="tl-title">${esc(movementLabel(m.type))} ${m.to_room_name ? `→ ${esc(m.to_room_name)}` : ''}${m.to_collaborator_name ? ` → ${esc(m.to_collaborator_name)}` : ''}</div><div class="tl-desc">${esc(m.notes || '')}</div><div class="tl-meta">${fmtDateTime(m.occurred_at)} · ${esc(m.user_name || 'Sistema')}</div></div>`).join('')}</div>` : `<div class="small muted">Nenhuma movimentação registrada.</div>`}
  `);
}

function docsPanel(eq, data, ctx) {
  const canDelete = ['admin', 'ti'].includes(ctx?.user?.role);
  const kindLabels = { photo: 'Foto do equipamento', damage: 'Foto de avaria', invoice: 'Nota fiscal', report: 'Laudo técnico', maintenance: 'Comprovante de manutenção', other: 'Outro documento' };
  const cards = data.attachments.map((a) => {
    const isImage = (a.mime || '').startsWith('image/');
    return `<div class="card card-pad" style="padding:13px">
      <div class="flex items-start gap-10">
        <div class="eq-card-icon" style="width:38px;height:38px;flex-basis:38px">${isImage ? `<img src="/uploads/${esc(a.filename)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:9px">` : icon('fileText', 18)}</div>
        <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:12.5px;word-break:break-word">${esc(a.original_name)}</div>
        <div class="tiny muted">${esc(kindLabels[a.kind] || a.kind)} · ${(a.size / 1024).toFixed(0)} KB · ${fmtDate(a.created_at)}</div></div>
        <div class="flex gap-2">
          <a class="icon-btn plain" style="width:28px;height:28px" href="/uploads/${esc(a.filename)}" target="_blank" rel="noopener" title="Abrir">${icon('external', 14)}</a>
          ${canDelete ? `<button class="icon-btn plain" style="width:28px;height:28px;color:var(--red)" data-del-att="${a.id}" title="Remover anexo">${icon('trash', 14)}</button>` : ''}
        </div>
      </div>
    </div>`;
  }).join('');
  return panel('Documentos e fotos', 'Fotos, notas fiscais, laudos e comprovantes', `
    ${data.attachments.length ? `<div class="cards-grid" style="grid-template-columns:repeat(auto-fill,minmax(250px,1fr))">${cards}</div>` : emptyState('paperclip', 'Nenhum documento anexado', 'Anexe fotos do equipamento, avarias, nota fiscal ou laudos técnicos.')}
    <div class="divider"></div>
    <form id="attachmentForm" class="form-grid" style="align-items:end">
      <div class="field"><label>Tipo de documento</label><select name="kind">${Object.entries(kindLabels).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
      <div class="field"><label>Arquivos (até 10)</label><input type="file" name="files" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt" /></div>
      <div class="span-2"><button class="btn btn-primary" type="submit">${icon('upload', 15)} Anexar documentos</button> <span class="tiny muted">Imagens, PDF, DOC, XLS ou TXT · máx. 15 MB por arquivo</span></div>
    </form>`);
}

function maintenancePanel(eq, data, canCreate) {
  const rows = data.maintenance.map((m) => `<tr>
    <td><span class="mono small">#${m.id}</span></td>
    <td><span class="cell-main">${esc(m.defect.slice(0, 70))}${m.defect.length > 70 ? '…' : ''}</span><span class="cell-sub">${esc(m.type)} · ${esc(m.company || 'Sem fornecedor')}</span></td>
    <td>${maintenanceBadge(m.status)}</td><td class="small nowrap">${fmtDate(m.opened_at)}</td>
    <td class="small nowrap">${m.completed_at ? fmtDate(m.completed_at) : '—'}</td>
    <td class="num small">${fmtMoney(m.final_cost ?? m.estimated_cost)}</td>
    <td><a class="icon-btn plain" style="width:28px;height:28px" href="#/maintenance?q=${encodeURIComponent(eq.code)}" title="Ver manutenção">${icon('eye', 14)}</a></td></tr>`).join('');
  return panel('Manutenções', 'Histórico completo de reparos e revisões', `
    ${canCreate ? `<div class="flex gap-8 mb-16"><button class="btn btn-sm btn-primary" id="newMaintFromDetail">${icon('plus', 14)} Abrir manutenção</button></div>` : ''}
    ${data.maintenance.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Nº</th><th>Defeito / tipo</th><th>Situação</th><th>Abertura</th><th>Conclusão</th><th class="num">Custo</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : emptyState('wrench', 'Nenhuma manutenção registrada', 'Abra uma ordem quando o equipamento precisar de reparo.')}
  `);
}

function disposalsPanel(eq, data, canCreate) {
  const statusLabels = { pending: ['Pendente', 'amber'], approved: ['Aprovado', 'green'], rejected: ['Rejeitado', 'red'] };
  const rows = data.disposals.map((d) => `<tr>
    <td><span class="mono small">#${d.id}</span></td>
    <td><span class="cell-main">${esc(d.reason)}</span><span class="cell-sub">${esc((d.technical_report || '').slice(0, 60))}</span></td>
    <td><span class="badge" style="color:var(--${statusLabels[d.status]?.[1] || 'gray'});background:${d.status === 'pending' ? 'var(--amber-soft)' : d.status === 'approved' ? 'var(--green-soft)' : 'var(--red-soft)'}">${statusLabels[d.status]?.[0] || d.status}</span></td>
    <td class="small nowrap">${fmtDate(d.requested_at)}</td>
    <td class="small">${esc(d.destination || '—')}</td>
    <td><a class="btn btn-sm" href="#/disposals">${icon('eye', 14)} Abrir</a></td></tr>`).join('');
  return panel('Descarte', 'Processos de baixa patrimonial deste equipamento', `
    ${canCreate ? `<div class="flex gap-8 mb-16"><button class="btn btn-sm btn-primary" id="newDisposalFromDetail">${icon('plus', 14)} Solicitar descarte</button></div>` : ''}
    ${data.disposals.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Nº</th><th>Motivo</th><th>Situação</th><th>Solicitação</th><th>Destino</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : emptyState('trash', 'Nenhum processo de descarte', 'Equipamentos sem condições de uso devem ser avaliados pelo módulo de descarte.')}
  `);
}

function movementLabel(type) {
  const map = { entry: 'Entrada', delivery: 'Entrega', return: 'Devolução', transfer: 'Transferência entre salas', transfer_department: 'Transferência de departamento', maintenance_send: 'Envio para manutenção', maintenance_return: 'Retorno da manutenção', loan: 'Empréstimo', loan_return: 'Devolução de empréstimo', disposal_send: 'Encaminhamento para descarte' };
  return map[type] || type;
}

function movementsPanel(data) {
  const rows = data.movements.map((m) => `<tr>
    <td class="small nowrap">${fmtDateTime(m.occurred_at)}</td>
    <td><span class="cell-main">${esc(movementLabel(m.type))}</span><span class="cell-sub">${esc(m.notes || '')}</span></td>
    <td class="small">${esc(m.from_room_name || '—')} <span class="muted">→</span> ${esc(m.to_room_name || '—')}</td>
    <td class="small">${esc(m.from_collaborator_name || '—')} <span class="muted">→</span> ${esc(m.to_collaborator_name || '—')}</td>
    <td class="small">${esc(m.user_name || 'Sistema')}</td>
  </tr>`).join('');
  return panel('Movimentações', 'Todas as entradas, entregas, devoluções e transferências', data.movements.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Data</th><th>Tipo</th><th>Local</th><th>Responsável</th><th>Usuário</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState('activity', 'Nenhuma movimentação', 'As movimentações registradas aparecerão aqui.'));
}

function historyPanel(data) {
  const types = [
    { key: 'all', label: 'Todos' }, { key: 'movement', label: 'Movimentações' }, { key: 'condition', label: 'Condição' },
    { key: 'maintenance', label: 'Manutenção' }, { key: 'disposal', label: 'Descarte' }, { key: 'edit', label: 'Alterações' },
  ];
  return panel('Linha do tempo', 'Rastreabilidade completa — registros não podem ser apagados por usuários comuns', `
    <div class="tabs" style="margin-bottom:16px">${types.map((t, i) => `<button class="tab ${i === 0 ? 'active' : ''}" data-filter-history="${t.key}">${esc(t.label)}</button>`).join('')}</div>
    ${data.history.length ? `<div class="timeline">${data.history.map((h) => {
      const tone = h.event_type.includes('disposal') ? 'red' : h.event_type.includes('maintenance') ? 'amber' : h.event_type.includes('movement') ? 'blue' : h.event_type.includes('condition') ? 'purple' : 'green';
      return `<div class="tl-item" data-h-event="${esc(h.event_type)}"><div class="tl-dot ${tone}">${historyIcon(h.event_type)}</div>
        <div class="tl-title">${esc(h.title)}</div>
        ${h.description ? `<div class="tl-desc">${esc(h.description)}</div>` : ''}
        <div class="tl-meta"><span class="u">${icon('user', 11)} ${esc(h.user_name || 'Sistema')}</span><span>·</span><span>${fmtDateTime(h.created_at)}</span></div></div>`;
    }).join('')}</div>` : emptyState('history', 'Nenhum evento registrado', 'O histórico é criado automaticamente a partir das operações.')}
  `);
}

function historyIcon(type) {
  if (type.includes('disposal')) return icon('trash', 10);
  if (type.includes('maintenance')) return icon('wrench', 10);
  if (type.includes('movement')) return icon('activity', 10);
  if (type.includes('condition')) return icon('shieldCheck', 10);
  if (type.includes('attachment')) return icon('paperclip', 10);
  if (type.includes('deleted')) return icon('ban', 10);
  return icon('edit', 10);
}

/* Modais de manutenção e descarte acessíveis a partir da ficha */
export function openMaintenanceFromDetail(eq, ctx, onDone) {
  const meta = getMeta();
  const modal = openModal({
    title: 'Abrir manutenção',
    subtitle: `${eq.code} · ${eq.name}`,
    size: 'lg',
    body: `<form id="maintQuickForm" class="form-grid">
      ${field({ name: 'type', label: 'Tipo de manutenção', type: 'select', required: true, options: (meta.settings?.maintenance_types || ['Corretiva', 'Preventiva']).map((t) => ({ value: t, label: t })) })}
      ${field({ name: 'opened_at', label: 'Data de abertura', type: 'date', value: new Date().toISOString().slice(0, 10) })}
      ${field({ name: 'defect', label: 'Descrição do defeito', type: 'textarea', required: true, span: 2, placeholder: 'Descreva o problema identificado...' })}
      ${field({ name: 'technician', label: 'Responsável técnico', value: '' })}
      ${field({ name: 'company', label: 'Empresa / fornecedor', value: '' })}
      ${field({ name: 'estimated_cost', label: 'Custo estimado (R$)', type: 'number', step: '0.01', min: '0' })}
      ${field({ name: 'diagnosis', label: 'Diagnóstico inicial', value: '' })}
      ${field({ name: 'room_id', label: 'Local da manutenção', type: 'select', value: eq.room_id, options: meta.rooms.map((r) => ({ value: r.id, label: r.name })) })}
      ${field({ name: 'status', label: 'Situação', type: 'select', value: 'open', options: meta.maintenanceStatuses.filter((s) => !['completed', 'unrepairable'].includes(s.key)).map((s) => ({ value: s.key, label: s.label })) })}
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveQuickMaint">${icon('wrench', 15)} Abrir manutenção</button>`,
    onMount(el, close) {
      el.querySelector('#saveQuickMaint').addEventListener('click', async (e) => {
        const form = el.querySelector('#maintQuickForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        values.equipment_id = eq.id;
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await api.post('/maintenance', values);
          toast(res.message); close(); if (onDone) onDone();
        } catch (err) {
          if (!showFormErrors(form, err)) toast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
  return modal;
}

export function openDisposalFromDetail(eq, ctx, onDone) {
  const meta = getMeta();
  const reasons = meta.settings?.disposal_reasons || meta.disposalReasons || [];
  const modal = openModal({
    title: 'Solicitar descarte',
    subtitle: `${eq.code} · ${eq.name}`,
    size: 'lg',
    body: `<div class="alert-box warning mb-16">${icon('alertTriangle', 17)}<div>O equipamento ficará com situação <strong>Aguardando descarte</strong> até a aprovação de um administrador. O registro original nunca é excluído.</div></div>
    <form id="dispQuickForm" class="form-grid">
      ${field({ name: 'reason', label: 'Motivo do descarte', type: 'select', required: true, options: reasons.map((r) => ({ value: r, label: r })) })}
      ${field({ name: 'condition', label: 'Condição física', type: 'select', value: eq.condition, options: meta.conditions.map((c) => ({ value: c.key, label: c.label })) })}
      ${field({ name: 'evaluator', label: 'Responsável pela avaliação', value: ctx.user.name })}
      ${field({ name: 'requested_at', label: 'Data da solicitação', type: 'date', value: new Date().toISOString().slice(0, 10) })}
      ${field({ name: 'technical_report', label: 'Laudo técnico / justificativa', type: 'textarea', required: true, span: 2, placeholder: 'Descreva o diagnóstico e a inviabilidade de reaproveitamento...' })}
      ${field({ name: 'destination', label: 'Destino previsto', placeholder: 'Ex.: Reciclagem certificada, doação, leilão...' })}
      ${field({ name: 'notes', label: 'Observações', value: '' })}
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-danger" id="saveQuickDisp">${icon('trash', 15)} Registrar solicitação</button>`,
    onMount(el, close) {
      el.querySelector('#saveQuickDisp').addEventListener('click', async (e) => {
        const form = el.querySelector('#dispQuickForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        values.equipment_id = eq.id;
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await api.post('/disposals', values);
          toast(res.message); close(); if (onDone) onDone();
        } catch (err) {
          if (!showFormErrors(form, err)) toast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
  return modal;
}
