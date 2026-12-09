import { api, qs, download } from '../api.js';
import {
  esc, icon, fmtDateTime, statusBadge, conditionBadge, getMeta, statusMeta,
  emptyState, paginationHtml, bindPagination, openModal, field, serializeForm,
  mountEquipmentPicker, clearFormErrors, showFormErrors, toast, dateOnly, avatar,
} from '../ui.js';

const TYPE_LABEL = {
  entry: 'Entrada', delivery: 'Entrega', return: 'Devolução', transfer: 'Transferência entre salas',
  transfer_department: 'Transferência de departamento', maintenance_send: 'Envio para manutenção',
  maintenance_return: 'Retorno da manutenção', loan: 'Empréstimo', loan_return: 'Devolução de empréstimo',
  disposal_send: 'Encaminhamento para descarte',
};
const TYPE_TONE = {
  entry: 'green', delivery: 'blue', return: 'amber', transfer: 'purple', transfer_department: 'purple',
  maintenance_send: 'amber', maintenance_return: 'green', loan: 'blue', loan_return: 'amber', disposal_send: 'red',
};

function canWrite(ctx) { return ctx.can('movements', 'create'); }

export function movementLabel(type) { return TYPE_LABEL[type] || type; }

export async function renderMovements(container, ctx) {
  const meta = getMeta();
  const q = { ...ctx.query };
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(100, Number(q.pageSize) || 30);
  const params = { ...q, page, pageSize };
  const data = await api.get(`/movements${qs(params)}`);
  const query = { ...q };
  const typeCounts = Object.fromEntries((data.byType || []).map((t) => [t.type, t.n]));

  if (canWrite(ctx) && ctx.query.new === '1') {
    setTimeout(() => openMovementModal(null, () => ctx.navigate('/movements', { replace: true }), ctx.query.type || null), 50);
  }

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Movimentações</h1><p class="subtitle">Registre entregas, devoluções, transferências, empréstimos e manutenções. Todo evento é registrado com usuário e data.</p></div>
      <div class="page-actions">
        ${ctx.can('movements', 'export') ? `<button class="btn" id="exportMov">${icon('download', 15)}<span>Exportar</span></button>` : ''}
        ${canWrite(ctx) ? `<button class="btn btn-primary" id="newMovement">${icon('plus', 15)}<span>Nova movimentação</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('activity', 15)}</div></div><div><div class="stat-value">${data.total}</div><div class="stat-label">Movimentações encontradas</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('userCheck', 15)}</div></div><div><div class="stat-value">${typeCounts.delivery || 0}</div><div class="stat-label">Entregas</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('undo', 15)}</div></div><div><div class="stat-value">${(typeCounts.return || 0) + (typeCounts.loan_return || 0)}</div><div class="stat-label">Devoluções</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('move', 15)}</div></div><div><div class="stat-value">${(typeCounts.transfer || 0) + (typeCounts.transfer_department || 0)}</div><div class="stat-label">Transferências</div></div></div>
    </div>

    <form class="filter-bar" id="movFilter">
      <div class="filter-row">
        <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(query.q || '')}" placeholder="Pesquisar equipamento, código ou observação..." style="padding-left:34px"></div>
        <div style="width:200px"><select name="type"><option value="">Todos os tipos</option>${data.types.map((t) => `<option value="${t.key}" ${query.type === t.key ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></div>
        <div style="width:180px"><select name="room_id"><option value="">Todas as salas</option>${meta.rooms.map((r) => `<option value="${r.id}" ${String(query.room_id) === String(r.id) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
        <div style="width:180px"><select name="collaborator_id"><option value="">Todos os colaboradores</option>${meta.collaborators.map((c) => `<option value="${c.id}" ${String(query.collaborator_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        <button class="btn btn-primary" type="submit">${icon('filter', 15)} Filtrar</button>
        ${Object.keys(query).length ? `<a class="btn btn-ghost" href="#/movements">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
      <div class="filter-grid">
        <div class="field"><label>De</label><input type="date" name="from" value="${esc(query.from || '')}"></div>
        <div class="field"><label>Até</label><input type="date" name="to" value="${esc(query.to || '')}"></div>
        <div class="field"><label>Departamento</label><select name="department_id"><option value="">Todos</option>${meta.departments.map((d) => `<option value="${d.id}" ${String(query.department_id) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Itens por página</label><select name="pageSize"><option value="30">30</option><option value="50" ${query.pageSize === '50' ? 'selected' : ''}>50</option><option value="100" ${query.pageSize === '100' ? 'selected' : ''}>100</option></select></div>
      </div>
    </form>

    <div class="table-card">
      <div class="table-wrap">
        <table class="data">
          <thead><tr><th>Data / hora</th><th>Equipamento</th><th>Tipo</th><th>Origem</th><th>Destino</th><th>Usuário</th><th>Observações</th></tr></thead>
          <tbody>
            ${data.items.length ? data.items.map((m) => `<tr>
              <td class="small nowrap">${fmtDateTime(m.occurred_at)}</td>
              <td><a class="cell-main" href="#/equipment/${m.equipment_id}" style="text-decoration:none">${esc(m.equipment_name)}</a><span class="cell-sub mono">${esc(m.equipment_code)}</span></td>
              <td><span class="badge" style="color:var(--${TYPE_TONE[m.type] || 'gray'});background:var(--${TYPE_TONE[m.type] || 'gray'}-soft)"><span class="dot"></span>${esc(movementLabel(m.type))}</span></td>
              <td class="small">${m.from_room_name ? esc(m.from_room_name) : '<span class="muted">—</span>'}${m.from_collaborator_name ? `<span class="cell-sub">${esc(m.from_collaborator_name)}</span>` : ''}</td>
              <td class="small">${m.to_room_name ? esc(m.to_room_name) : '<span class="muted">—</span>'}${m.to_collaborator_name ? `<span class="cell-sub">${esc(m.to_collaborator_name)}</span>` : ''}</td>
              <td class="small"><div class="flex items-center gap-6">${avatar(m.user_name || 'Sistema', 'sm')}<span>${esc(m.user_name || 'Sistema')}</span></div><span class="cell-sub">${esc(m.user_role || '')}</span></td>
              <td class="small" style="max-width:260px"><div style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(m.notes || '—')}</div></td>
            </tr>`).join('') : `<tr><td colspan="7">${emptyState('activity', 'Nenhuma movimentação encontrada', 'Ajuste os filtros ou registre a primeira movimentação.')}</td></tr>`}
          </tbody>
        </table>
      </div>
      ${data.items.length ? paginationHtml(data.page, data.pages, data.total, pageSize) : ''}
    </div>`;

  container.querySelector('#movFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = {};
    for (const [k, v] of Object.entries(values)) if (v !== '') next[k] = v;
    next.page = 1;
    ctx.navigate(`/movements${qs(next)}`);
  });
  bindPagination(container, (p) => ctx.navigate(`/movements${qs({ ...query, page: p })}`));
  container.querySelector('#exportMov')?.addEventListener('click', () => {
    download(`/api/reports/movements/export${qs({ ...query, format: 'xlsx' })}`);
  });
  const newBtn = container.querySelector('#newMovement');
  if (newBtn) newBtn.addEventListener('click', () => openMovementModal(null, () => ctx.navigate('/movements', { replace: true }), ctx.query.type || null));
}

/* =========================================================
   MODAL DE MOVIMENTAÇÃO
   ========================================================= */
export function openMovementModal(initialEquipment = null, onDone = null, presetType = null) {
  const meta = getMeta();
  const typeOptions = [
    { value: 'delivery', label: 'Entrega para colaborador' },
    { value: 'return', label: 'Devolução de colaborador' },
    { value: 'loan', label: 'Empréstimo temporário' },
    { value: 'loan_return', label: 'Devolução de empréstimo' },
    { value: 'transfer', label: 'Transferência entre salas' },
    { value: 'transfer_department', label: 'Transferência entre departamentos' },
    { value: 'entry', label: 'Entrada / retorno ao estoque' },
    { value: 'maintenance_send', label: 'Envio para manutenção' },
    { value: 'maintenance_return', label: 'Retorno da manutenção' },
  ];
  const defaultType = presetType || (initialEquipment?.status === 'in_use' ? 'return'
    : initialEquipment?.status === 'borrowed' ? 'loan_return'
      : initialEquipment?.status === 'maintenance' ? 'maintenance_return' : 'delivery');

  const modal = openModal({
    title: 'Registrar movimentação',
    subtitle: 'As regras de negócio são validadas automaticamente pelo sistema.',
    size: 'lg',
    body: `<form id="movementForm" class="form-grid">
      <div class="field span-2" data-field="equipment_id"><label>Equipamento<span class="req">*</span></label><div id="movementPicker"></div><span class="error"></span></div>
      <div class="field span-2" id="equipmentContext"></div>
      ${field({ name: 'type', label: 'Tipo de movimentação', type: 'select', required: true, value: defaultType, options: typeOptions, span: 2 })}
      <div class="field span-2" id="movementHint"></div>
      <div class="field" data-field="to_collaborator_id" id="fieldCollaborator"><label>Colaborador de destino<span class="req">*</span></label>
        <select name="to_collaborator_id"><option value="">Selecione o colaborador...</option>${meta.collaborators.map((c) => `<option value="${c.id}">${esc(c.name)}${c.registration ? ` (${esc(c.registration)})` : ''} — ${esc(c.department_name || 'Sem depto.')}</option>`).join('')}</select><span class="error"></span></div>
      <div class="field" data-field="to_room_id" id="fieldRoom"><label>Local de destino<span class="req">*</span></label>
        <select name="to_room_id"><option value="">Selecione a sala...</option>${meta.rooms.map((r) => `<option value="${r.id}">${esc(r.name)} — ${esc(r.unit_name || '')}${r.is_storage ? ' (estoque)' : ''}</option>`).join('')}</select><span class="error"></span></div>
      <div class="field" id="fieldCondition"><label>Condição física após a operação</label>
        <select name="condition"><option value="">Manter condição atual</option>${meta.conditions.map((c) => `<option value="${c.key}">${esc(c.label)}</option>`).join('')}</select>
        <span class="hint">A devolução permite reavaliar a condição do equipamento.</span></div>
      <div class="field span-2"><label>Observações</label><textarea name="notes" rows="2" placeholder="Motivo, destino, acessórios entregues, estado do equipamento..."></textarea></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="confirmMovement">${icon('check', 15)} Registrar movimentação</button>`,
    onMount(el, close) {
      const form = el.querySelector('#movementForm');
      const typeSel = form.elements.type;
      const collabField = el.querySelector('#fieldCollaborator');
      const roomField = el.querySelector('#fieldRoom');
      const condField = el.querySelector('#fieldCondition');
      const hint = el.querySelector('#movementHint');
      const context = el.querySelector('#equipmentContext');
      let current = initialEquipment;

      const picker = mountEquipmentPicker(el.querySelector('#movementPicker'), {
        initial: initialEquipment,
        onSelect: (eq) => { current = eq; renderContext(); syncFields(); },
      });

      function renderContext() {
        if (!current) { context.innerHTML = ''; return; }
        context.innerHTML = `<div class="alert-box info">${icon('info', 17)}<div><strong>${esc(current.name)}</strong> · <span class="mono">${esc(current.code)}</span><br>
          Situação atual: ${statusBadge(current.status)} &nbsp; Condição: ${conditionBadge(current.condition)}<br>
          <span class="small muted">Localização: ${esc(current.room_name || 'Sem localização')} · Responsável: ${esc(current.collaborator_name || 'Sem responsável')}</span></div></div>`;
      }

      function syncFields() {
        const type = typeSel.value;
        const st = current?.status;
        const needCollab = ['delivery', 'loan'].includes(type);
        const needRoom = ['entry', 'return', 'loan_return', 'transfer', 'transfer_department', 'maintenance_return'].includes(type);
        collabField.style.display = needCollab ? '' : 'none';
        roomField.style.display = needRoom ? '' : 'none';
        collabField.querySelector('[name="to_collaborator_id"]').required = needCollab;
        roomField.querySelector('[name="to_room_id"]').required = needRoom;
        condField.style.display = ['return', 'loan_return', 'maintenance_return', 'maintenance_send'].includes(type) ? '' : 'none';

        // pré-seleciona sala padrão
        const roomSel = roomField.querySelector('[name="to_room_id"]');
        if (needRoom && current) {
          if (type === 'return' || type === 'loan_return' || type === 'maintenance_return' || type === 'transfer' || type === 'transfer_department') {
            roomSel.value = current.room_id || '';
          }
        }
        if (needCollab && current?.collaborator_id) form.elements.to_collaborator_id.value = current.collaborator_id;

        const hints = {
          delivery: ['green', 'O equipamento será vinculado ao colaborador e ficará como "Em uso". Somente equipamentos disponíveis podem ser entregues.'],
          loan: ['blue', 'O equipamento ficará como "Emprestado" e deverá retornar ao estoque. Somente equipamentos disponíveis podem ser emprestados.'],
          return: ['amber', 'O equipamento voltará para "Disponível" no local informado. Aproveite para reavaliar a condição física.'],
          loan_return: ['amber', 'O empréstimo será encerrado e o equipamento retornará como "Disponível".'],
          transfer: ['purple', 'A localização será atualizada. O responsável atual é mantido.'],
          transfer_department: ['purple', 'A localização e o departamento serão atualizados conforme a sala de destino.'],
          entry: ['green', 'O equipamento será registrado como disponível no local informado.'],
          maintenance_send: ['amber', 'O equipamento será marcado como "Em manutenção" e ficará indisponível. Para abrir a ordem completa, use o módulo de manutenções.'],
          maintenance_return: ['green', 'O equipamento voltará da manutenção como "Disponível" no local informado.'],
        };
        const h = hints[type] || ['info', 'Selecione o tipo de movimentação desejado.'];
        hint.innerHTML = `<div class="alert-box ${h[0] === 'purple' ? 'info' : h[0]}">${icon(type === 'delivery' ? 'userCheck' : type === 'maintenance_send' ? 'wrench' : 'info', 17)}<div>${h[1]}</div></div>`;
        if (st === 'discarded') {
          hint.innerHTML = `<div class="alert-box danger">${icon('ban', 17)}<div>Equipamentos descartados não podem ser movimentados.</div></div>`;
        }
        if (st === 'maintenance' && ['delivery', 'loan'].includes(type)) {
          hint.innerHTML = `<div class="alert-box danger">${icon('alertTriangle', 17)}<div>Equipamento em manutenção não pode ser entregue ou emprestado. Conclua a manutenção primeiro.</div></div>`;
        }
        if (st === 'awaiting_disposal') {
          hint.innerHTML = `<div class="alert-box danger">${icon('alertTriangle', 17)}<div>Equipamento aguardando descarte não pode ser movimentado. Rejeite o descarte para devolvê-lo ao estoque.</div></div>`;
        }
      }

      typeSel.addEventListener('change', syncFields);
      renderContext();
      syncFields();

      el.querySelector('#confirmMovement').addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        if (!picker.value) { showFormErrors(form, { details: { equipment_id: 'Selecione o equipamento.' } }); return; }
        if (['delivery', 'loan'].includes(values.type) && !values.to_collaborator_id) {
          showFormErrors(form, { details: { to_collaborator_id: 'Selecione o colaborador.' } }); return;
        }
        if (['entry', 'return', 'loan_return', 'transfer', 'transfer_department', 'maintenance_return'].includes(values.type) && !values.to_room_id) {
          showFormErrors(form, { details: { to_room_id: 'Selecione o local de destino.' } }); return;
        }
        const btn = e.currentTarget;
        btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Registrando...';
        try {
          const res = await api.post('/movements', {
            equipment_id: picker.value.id,
            type: values.type,
            to_collaborator_id: values.to_collaborator_id || null,
            to_room_id: values.to_room_id || null,
            condition: values.condition || null,
            notes: values.notes || null,
          });
          toast(res.message);
          close();
          if (onDone) onDone(res);
        } catch (err) {
          if (!showFormErrors(form, err)) toast(err.message, 'error', 6000);
          else toast('Verifique os campos destacados.', 'warning');
          btn.disabled = false; btn.innerHTML = `${icon('check', 15)} Registrar movimentação`;
        }
      });
    },
  });
  return modal;
}
