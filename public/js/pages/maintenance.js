import { api, qs, download } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, fmtMoney, getMeta, emptyState, paginationHtml, bindPagination,
  openModal, confirmDialog, toast, field, serializeForm, clearFormErrors, showFormErrors,
  maintenanceBadge, statusBadge, conditionBadge, mountEquipmentPicker, dateOnly,
} from '../ui.js';

function canWrite(ctx) { return ctx.can('maintenance', 'edit'); }
const STATUS_OPTIONS = (meta) => meta.maintenanceStatuses.map((s) => ({ value: s.key, label: s.label }));

export async function renderMaintenance(container, ctx) {
  const meta = getMeta();
  const query = { ...ctx.query };
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Number(query.pageSize) || 25);
  const data = await api.get(`/maintenance${qs({ ...query, page, pageSize })}`);
  const write = canWrite(ctx);
  const canCreate = ctx.can('maintenance', 'create');

  if (canCreate && ctx.query.new === '1') {
    setTimeout(() => openMaintenanceModal(null, () => ctx.navigate('/maintenance', { replace: true })), 50);
  }

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Manutenções</h1><p class="subtitle">Acompanhe ordens de serviço, custos e o ciclo de vida dos reparos. Equipamentos em manutenção ficam indisponíveis para uso.</p></div>
      <div class="page-actions">
        ${ctx.can('maintenance', 'export') ? `<button class="btn" id="exportMaint">${icon('download', 15)}<span>Exportar</span></button>` : ''}
        ${canCreate ? `<button class="btn btn-primary" id="newMaint">${icon('plus', 15)}<span>Abrir manutenção</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('wrench', 15)}</div></div><div><div class="stat-value">${data.stats.open}</div><div class="stat-label">Em andamento</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('clock', 15)}</div></div><div><div class="stat-value">${fmtMoney(data.stats.estimated_open)}</div><div class="stat-label">Custo estimado em aberto</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('chart', 15)}</div></div><div><div class="stat-value">${fmtMoney(data.stats.total_cost)}</div><div class="stat-label">Custo final acumulado</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon red">${icon('ban', 15)}</div></div><div><div class="stat-value">${data.stats.unrepairable}</div><div class="stat-label">Sem possibilidade de reparo</div></div></div>
    </div>

    <div class="flex gap-6 flex-wrap mb-12">
      <a class="chip ${!query.open && !query.status ? 'active' : ''}" href="#/maintenance">${icon('list', 13)} Todas <b>${data.stats.open}</b></a>
      <a class="chip ${query.open === '1' ? 'active' : ''}" href="#/maintenance?open=1">${icon('wrench', 13)} Em andamento</a>
      ${meta.maintenanceStatuses.map((s) => `<a class="chip ${query.status === s.key ? 'active' : ''}" href="#/maintenance?status=${s.key}">${esc(s.label)}</a>`).join('')}
      <span class="chip" style="margin-left:auto">${icon('clipboard', 13)} ${data.total} ordem(ns)</span>
    </div>

    <form class="filter-bar" id="maintFilter">
      <div class="filter-row">
        <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(query.q || '')}" placeholder="Pesquisar equipamento, defeito, técnico ou empresa..." style="padding-left:34px"></div>
        <div style="width:220px"><select name="status"><option value="">Todas as situações</option>${meta.maintenanceStatuses.map((s) => `<option value="${s.key}" ${query.status === s.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
        <div style="width:160px"><input type="date" name="from" value="${esc(query.from || '')}" title="Abertura a partir de"></div>
        <div style="width:160px"><input type="date" name="to" value="${esc(query.to || '')}" title="Abertura até"></div>
        <button class="btn btn-primary" type="submit">${icon('filter', 15)} Filtrar</button>
        ${Object.keys(query).length ? `<a class="btn btn-ghost" href="#/maintenance">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
    </form>

    <div class="table-card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>#</th><th>Equipamento</th><th>Defeito / tipo</th><th>Situação</th><th>Abertura</th><th>Conclusão</th><th class="num">Custo</th><th>Técnico / empresa</th><th></th></tr></thead>
        <tbody>${data.items.length ? data.items.map((m) => {
          const open = !['completed', 'unrepairable'].includes(m.status);
          return `<tr>
            <td class="mono small">#${m.id}</td>
            <td><a class="cell-main" href="#/equipment/${m.equipment_id}" style="text-decoration:none">${esc(m.equipment_name)}</a><span class="cell-sub mono">${esc(m.equipment_code)} · ${esc(m.category_name || '')}</span></td>
            <td style="max-width:300px"><span class="cell-main" style="font-weight:500">${esc(m.defect.slice(0, 90))}${m.defect.length > 90 ? '…' : ''}</span><span class="cell-sub">${esc(m.type)}${m.company ? ` · ${esc(m.company)}` : ''}</span></td>
            <td>${maintenanceBadge(m.status)}</td>
            <td class="small nowrap">${fmtDate(m.opened_at)}</td>
            <td class="small nowrap">${m.completed_at ? fmtDate(m.completed_at) : '<span class="muted">Em aberto</span>'}</td>
            <td class="num small">${fmtMoney(m.final_cost ?? m.estimated_cost)}</td>
            <td class="small">${esc(m.technician || '—')}${m.company ? `<span class="cell-sub">${esc(m.company)}</span>` : ''}</td>
            <td><div class="actions">
              <button class="icon-btn plain" data-maint-view="${m.id}" title="Detalhes" style="width:30px;height:30px">${icon('eye', 15)}</button>
              ${write && open ? `<button class="btn btn-sm" data-maint-close="${m.id}">${icon('check', 13)} Concluir</button>` : ''}
            </div></td>
          </tr>`;
        }).join('') : `<tr><td colspan="9">${emptyState('wrench', 'Nenhuma manutenção encontrada', 'Abra uma ordem quando um equipamento precisar de reparo ou revisão.')}</td></tr>`}</tbody>
      </table></div>
      ${data.items.length ? paginationHtml(data.page, data.pages, data.total, pageSize) : ''}
    </div>`;

  container.querySelector('#maintFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = {};
    for (const [k, v] of Object.entries(values)) if (v !== '') next[k] = v;
    next.page = 1;
    ctx.navigate(`/maintenance${qs(next)}`);
  });
  bindPagination(container, (p) => ctx.navigate(`/maintenance${qs({ ...query, page: p })}`));
  container.querySelector('#exportMaint')?.addEventListener('click', () => download(`/api/reports/maintenance_history/export${qs({ ...query, format: 'xlsx' })}`));
  const newBtn = container.querySelector('#newMaint');
  if (newBtn) newBtn.addEventListener('click', () => openMaintenanceModal(null, () => ctx.navigate('/maintenance', { replace: true })));
  container.querySelectorAll('[data-maint-view]').forEach((btn) => btn.addEventListener('click', () => openMaintenanceDetail(Number(btn.dataset.maintView), ctx)));
  container.querySelectorAll('[data-maint-close]').forEach((btn) => btn.addEventListener('click', () => openMaintenanceClose(Number(btn.dataset.maintClose), () => ctx.navigate('/maintenance', { replace: true }))));
}

/* ---------- Abrir manutenção ---------- */
export function openMaintenanceModal(initialEquipment, onDone) {
  const meta = getMeta();
  openModal({
    title: 'Abrir ordem de manutenção',
    subtitle: 'O equipamento será marcado como "Em manutenção" e ficará indisponível.',
    size: 'lg',
    body: `<form id="maintForm" class="form-grid cols-3">
      ${initialEquipment ? '' : `<div class="field span-3"><label>Equipamento<span class="req">*</span></label><div id="maintPicker"></div></div>`}
      ${field({ name: 'type', label: 'Tipo', type: 'select', required: true, value: 'Corretiva', options: meta.maintenanceTypes.map((t) => ({ value: t, label: t })) })}
      ${field({ name: 'opened_at', label: 'Data de abertura', type: 'date', value: new Date().toISOString().slice(0, 10) })}
      ${field({ name: 'status', label: 'Situação inicial', type: 'select', value: 'open', options: meta.maintenanceStatuses.filter((s) => !['completed', 'unrepairable'].includes(s.key)).map((s) => ({ value: s.key, label: s.label })) })}
      ${field({ name: 'defect', label: 'Descrição do defeito', type: 'textarea', required: true, span: 3, placeholder: 'Descreva o problema relatado, sintomas e testes realizados...' })}
      ${field({ name: 'technician', label: 'Responsável técnico', value: '' })}
      ${field({ name: 'company', label: 'Empresa / fornecedor', value: '' })}
      ${field({ name: 'estimated_cost', label: 'Custo estimado (R$)', type: 'number', step: '0.01', min: '0' })}
      ${field({ name: 'room_id', label: 'Local da manutenção', type: 'select', value: initialEquipment?.room_id, options: [{ value: '', label: 'Manter localização atual' }, ...meta.rooms.map((r) => ({ value: r.id, label: r.name }))], span: 2 })}
      ${field({ name: 'diagnosis', label: 'Diagnóstico inicial', value: '' })}
      <div class="alert-box info span-3">${icon('info', 17)}<div>Se já existir uma manutenção em andamento para este equipamento, o sistema bloqueará a abertura de outra. Para equipamentos aguardando descarte, o descarte já está em análise.</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveMaint">${icon('wrench', 15)} Abrir manutenção</button>`,
    onMount(el, close) {
      const form = el.querySelector('#maintForm');
      const picker = initialEquipment ? { value: initialEquipment, set() {} } : mountEquipmentPicker(el.querySelector('#maintPicker'), { module: 'maintenance' });
      el.querySelector('#saveMaint').addEventListener('click', async (e) => {
        clearFormErrors(form);
        if (!picker.value) { toast('Selecione o equipamento.', 'warning'); return; }
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await api.post('/maintenance', { ...values, equipment_id: picker.value.id, room_id: values.room_id || null });
          toast(res.message); close(); if (onDone) onDone(res);
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error', 6000); btn.disabled = false; }
      });
    },
  });
}

/* ---------- Detalhe ---------- */
async function openMaintenanceDetail(id, ctx) {
  const data = await api.get(`/maintenance/${id}`);
  const m = data.item;
  const meta = getMeta();
  const write = canWrite(ctx);
  const open = !['completed', 'unrepairable'].includes(m.status);
  openModal({
    title: `Manutenção #${m.id}`,
    subtitle: `${m.equipment_code} · ${m.equipment_name}`,
    size: 'lg',
    body: `<div class="flex gap-8 flex-wrap mb-16">${maintenanceBadge(m.status)} ${statusBadge(m.equipment_status)} ${conditionBadge(m.equipment_condition)} <span class="chip">${icon('wrench', 13)} ${esc(m.type)}</span><span class="chip">${icon('user', 13)} ${esc(m.technician || 'Sem técnico')}</span></div>
      <div class="info-grid">
        <div class="info-item"><div class="k">Abertura</div><div class="v">${fmtDate(m.opened_at)}</div></div>
        <div class="info-item"><div class="k">Conclusão</div><div class="v">${m.completed_at ? fmtDate(m.completed_at) : 'Em aberto'}</div></div>
        <div class="info-item"><div class="k">Empresa / fornecedor</div><div class="v">${esc(m.company || '—')}</div></div>
        <div class="info-item"><div class="k">Localização</div><div class="v">${esc(m.room_name || 'Sem localização')}</div></div>
        <div class="info-item"><div class="k">Custo estimado</div><div class="v">${fmtMoney(m.estimated_cost)}</div></div>
        <div class="info-item"><div class="k">Custo final</div><div class="v">${fmtMoney(m.final_cost)}</div></div>
        <div class="info-item full"><div class="k">Defeito</div><div class="v">${esc(m.defect)}</div></div>
        <div class="info-item full"><div class="k">Diagnóstico</div><div class="v ${m.diagnosis ? '' : 'muted'}">${esc(m.diagnosis || '—')}</div></div>
        <div class="info-item full"><div class="k">Solução aplicada</div><div class="v ${m.solution ? '' : 'muted'}">${esc(m.solution || '—')}</div></div>
        <div class="info-item full"><div class="k">Aberta por</div><div class="v">${esc(m.created_by_name || '—')} · ${fmtDateTime(m.created_at)}</div></div>
      </div>
      ${data.history.length ? `<div class="divider"></div><div class="section-head"><h3 style="font-size:13px">Histórico do equipamento</h3><a class="small" href="#/equipment/${m.equipment_id}">Abrir ficha</a></div><div class="timeline">${data.history.slice(0, 8).map((h) => `<div class="tl-item"><div class="tl-dot blue">${icon('history', 10)}</div><div class="tl-title">${esc(h.title)}</div>${h.description ? `<div class="tl-desc">${esc(h.description)}</div>` : ''}<div class="tl-meta">${esc(h.user_name || 'Sistema')} · ${fmtDateTime(h.created_at)}</div></div>`).join('')}</div>` : ''}`,
    footer: `${write && open ? `<button class="btn btn-danger" id="unrepairableBtn">${icon('ban', 15)} Sem reparo</button><button class="btn btn-success" id="completeBtn">${icon('check', 15)} Concluir manutenção</button>` : ''}
      <button class="btn" data-modal-close>Fechar</button>${write ? `<button class="btn" id="editMaintBtn">${icon('edit', 15)} Editar</button>` : ''}`,
    onMount(el, close) {
      const completeBtn = el.querySelector('#completeBtn');
      if (completeBtn) completeBtn.addEventListener('click', () => { close(); openMaintenanceClose(id, () => ctx.navigate('/maintenance', { replace: true }), 'completed'); });
      const unrep = el.querySelector('#unrepairableBtn');
      if (unrep) unrep.addEventListener('click', () => { close(); openMaintenanceClose(id, () => ctx.navigate('/maintenance', { replace: true }), 'unrepairable'); });
      const editBtn = el.querySelector('#editMaintBtn');
      if (editBtn) editBtn.addEventListener('click', () => { close(); openMaintenanceEdit(m, ctx); });
    },
  });
}

/* ---------- Editar ---------- */
function openMaintenanceEdit(m, ctx) {
  const meta = getMeta();
  openModal({
    title: `Editar manutenção #${m.id}`,
    subtitle: `${m.equipment_code} · ${m.equipment_name}`,
    size: 'lg',
    body: `<form id="maintEditForm" class="form-grid">
      ${field({ name: 'type', label: 'Tipo', type: 'select', value: m.type, options: meta.maintenanceTypes.map((t) => ({ value: t, label: t })) })}
      ${field({ name: 'status', label: 'Situação', type: 'select', value: m.status, options: STATUS_OPTIONS(meta) })}
      ${field({ name: 'opened_at', label: 'Abertura', type: 'date', value: dateOnly(m.opened_at) })}
      ${field({ name: 'technician', label: 'Técnico', value: m.technician })}
      ${field({ name: 'company', label: 'Empresa', value: m.company })}
      ${field({ name: 'estimated_cost', label: 'Custo estimado (R$)', type: 'number', step: '0.01', value: m.estimated_cost })}
      ${field({ name: 'defect', label: 'Defeito', type: 'textarea', value: m.defect, required: true, span: 2 })}
      ${field({ name: 'diagnosis', label: 'Diagnóstico', type: 'textarea', value: m.diagnosis, span: 2 })}
      ${field({ name: 'solution', label: 'Solução', type: 'textarea', value: m.solution, span: 2 })}
      <div class="alert-box info span-2">${icon('info', 17)}<div>Para concluir uma manutenção, use o botão <strong>Concluir</strong> na lista. A conclusão atualiza o equipamento, permite reavaliar a condição e registra a movimentação.</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="saveMaintEdit">${icon('check', 15)} Salvar</button>`,
    onMount(el, close) {
      el.querySelector('#saveMaintEdit').addEventListener('click', async (e) => {
        const form = el.querySelector('#maintEditForm');
        clearFormErrors(form);
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put(`/maintenance/${m.id}`, values); toast(res.message); close(); ctx.navigate('/maintenance', { replace: true }); }
        catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

/* ---------- Concluir ---------- */
async function openMaintenanceClose(id, onDone, preset = 'completed') {
  const data = await api.get(`/maintenance/${id}`);
  const m = data.item;
  const meta = getMeta();
  openModal({
    title: 'Concluir manutenção',
    subtitle: `${m.equipment_code} · ${m.equipment_name}`,
    size: 'lg',
    body: `<form id="maintCloseForm" class="form-grid">
      ${field({ name: 'status', label: 'Resultado', type: 'select', required: true, value: preset, options: [{ value: 'completed', label: 'Concluída — equipamento reparado' }, { value: 'unrepairable', label: 'Sem possibilidade de reparo — enviar para descarte' }] })}
      ${field({ name: 'completed_at', label: 'Data de conclusão', type: 'date', value: new Date().toISOString().slice(0, 10) })}
      ${field({ name: 'final_cost', label: 'Custo final (R$)', type: 'number', step: '0.01', min: '0', value: m.final_cost ?? m.estimated_cost })}
      ${field({ name: 'condition', label: 'Nova condição física', type: 'select', value: m.equipment_condition, options: meta.conditions.map((c) => ({ value: c.key, label: c.label })) })}
      ${field({ name: 'room_id', label: 'Local de retorno', type: 'select', value: m.room_id, options: meta.rooms.map((r) => ({ value: r.id, label: r.name })) })}
      ${field({ name: 'equipment_status', label: 'Destino após reparo', type: 'select', value: 'available', options: [{ value: 'available', label: 'Disponível no estoque' }, { value: 'in_use', label: 'Devolver ao responsável anterior' }] })}
      ${field({ name: 'solution', label: 'Solução aplicada', type: 'textarea', span: 2, placeholder: 'Peças trocadas, procedimentos realizados...' })}
      ${field({ name: 'diagnosis', label: 'Diagnóstico final', type: 'textarea', span: 2, value: m.diagnosis })}
      <div class="alert-box warning span-2">${icon('alertTriangle', 17)}<div>Ao concluir sem reparo, o equipamento ficará <strong>Aguardando descarte</strong> e deverá ser encaminhado ao módulo de descarte. Se o reparo for concluído, o equipamento volta a ficar disponível (ou vinculado ao responsável anterior).</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-success" id="confirmCloseMaint">${icon('check', 15)} Concluir</button>`,
    onMount(el, close) {
      const form = el.querySelector('#maintCloseForm');
      const statusSel = form.elements.status;
      const destField = form.elements.equipment_status.closest('.field');
      const sync = () => { destField.style.display = statusSel.value === 'completed' ? '' : 'none'; };
      statusSel.addEventListener('change', sync); sync();
      el.querySelector('#confirmCloseMaint').addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put(`/maintenance/${m.id}`, values); toast(res.message, 'success', 6000); close(); if (onDone) onDone(res); }
        catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}
