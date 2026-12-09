import { api, qs, download } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, fmtMoney, getMeta, emptyState, paginationHtml, bindPagination,
  openModal, confirmDialog, toast, field, serializeForm, clearFormErrors, showFormErrors,
  statusBadge, conditionBadge, mountEquipmentPicker, dateOnly,
} from '../ui.js';

function canWrite(ctx) { return ctx.can('disposals', 'edit'); }
function isAdmin(ctx) { return ctx.can('disposals', 'approve'); }

const STATUS_META = {
  pending: { label: 'Pendente', tone: 'amber', icon: 'clock' },
  approved: { label: 'Aprovado', tone: 'green', icon: 'checkCircle' },
  rejected: { label: 'Rejeitado', tone: 'red', icon: 'xCircle' },
};

export async function renderDisposals(container, ctx) {
  const meta = getMeta();
  const query = { ...ctx.query };
  const data = await api.get(`/disposals${qs(query)}`);
  const items = data.items;
  const write = canWrite(ctx);
  const canCreate = ctx.can('disposals', 'create');
  const admin = isAdmin(ctx);
  const activeStatus = query.status || 'pending';

  if (canCreate && ctx.query.new === '1') {
    const presetId = ctx.query.equipment_id ? Number(ctx.query.equipment_id) : null;
    setTimeout(() => openDisposalModal(null, data.reasons, meta, () => ctx.navigate('/disposals', { replace: true }), presetId), 50);
  }

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Controle de descarte</h1><p class="subtitle">Solicite a baixa de equipamentos com laudo técnico. A aprovação é exclusiva do administrador e o registro é mantido para auditoria.</p></div>
      <div class="page-actions">
        ${ctx.can('disposals', 'export') ? `<button class="btn" id="exportDisposal">${icon('download', 15)}<span>Exportar</span></button>` : ''}
        ${canCreate ? `<button class="btn btn-danger" id="newDisposal">${icon('trash', 15)}<span>Solicitar descarte</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('clock', 15)}</div></div><div><div class="stat-value">${data.stats.pending}</div><div class="stat-label">Pendentes de aprovação</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('checkCircle', 15)}</div></div><div><div class="stat-value">${data.stats.approved}</div><div class="stat-label">Aprovados / baixados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon red">${icon('xCircle', 15)}</div></div><div><div class="stat-value">${data.stats.rejected}</div><div class="stat-label">Rejeitados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('clipboard', 15)}</div></div><div><div class="stat-value">${data.stats.total}</div><div class="stat-label">Processos no total</div></div></div>
    </div>

    <div class="flex gap-6 flex-wrap mb-12">
      <a class="chip ${!query.status ? 'active' : ''}" href="#/disposals">${icon('list', 13)} Todos <b>${data.stats.total}</b></a>
      <a class="chip ${query.status === 'pending' ? 'active' : ''}" href="#/disposals?status=pending">${icon('clock', 13)} Pendentes <b>${data.stats.pending}</b></a>
      <a class="chip ${query.status === 'approved' ? 'active' : ''}" href="#/disposals?status=approved">${icon('checkCircle', 13)} Aprovados</a>
      <a class="chip ${query.status === 'rejected' ? 'active' : ''}" href="#/disposals?status=rejected">${icon('xCircle', 13)} Rejeitados</a>
      <span class="chip" style="margin-left:auto">${icon('shieldCheck', 13)} Aprovação restrita ao administrador</span>
    </div>

    <form class="filter-bar" id="disposalFilter">
      <div class="filter-row">
        <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(query.q || '')}" placeholder="Pesquisar equipamento, código, motivo ou avaliador..." style="padding-left:34px"></div>
        <div style="width:190px"><select name="status"><option value="">Todas as situações</option>${Object.entries(STATUS_META).map(([k, v]) => `<option value="${k}" ${query.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
        <div style="width:210px"><select name="reason"><option value="">Todos os motivos</option>${(data.reasons || []).map((r) => `<option value="${esc(r)}" ${query.reason === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
        <div style="width:150px"><input type="date" name="from" value="${esc(query.from || '')}" title="Solicitado a partir de"></div>
        <div style="width:150px"><input type="date" name="to" value="${esc(query.to || '')}" title="Solicitado até"></div>
        <button class="btn btn-primary" type="submit">${icon('filter', 15)} Filtrar</button>
        ${Object.keys(query).length ? `<a class="btn btn-ghost" href="#/disposals">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
    </form>

    <div class="table-card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>#</th><th>Equipamento</th><th>Motivo</th><th>Avaliação</th><th>Situação</th><th>Solicitado</th><th>Aprovação</th><th></th></tr></thead>
        <tbody>${items.length ? items.map((d) => {
          const st = STATUS_META[d.status] || STATUS_META.pending;
          return `<tr>
            <td class="mono small">#${d.id}</td>
            <td><a class="cell-main" href="#/equipment/${d.equipment_id}" style="text-decoration:none">${esc(d.equipment_name)}</a><span class="cell-sub mono">${esc(d.equipment_code)} · ${esc(d.category_name || 'Sem categoria')}</span></td>
            <td style="max-width:280px"><span class="cell-main" style="font-weight:500">${esc(d.reason)}</span><span class="cell-sub">${esc(d.destination || 'Destino não definido')}</span></td>
            <td class="small">${conditionBadge(d.condition)}${d.evaluator ? `<span class="cell-sub">${esc(d.evaluator)}</span>` : ''}</td>
            <td><span class="badge" style="color:var(--${st.tone});background:var(--${st.tone}-soft)"><span class="dot"></span>${st.label}</span></td>
            <td class="small nowrap">${fmtDate(d.requested_at)}<span class="cell-sub">${esc(d.created_by_name || '')}</span></td>
            <td class="small nowrap">${d.approved_at ? fmtDate(d.approved_at) : '<span class="muted">—</span>'}${d.approved_by ? `<span class="cell-sub">${esc(d.approved_by)}</span>` : ''}</td>
            <td><div class="actions">
              <button class="icon-btn plain" data-view-disposal="${d.id}" title="Detalhes" style="width:30px;height:30px">${icon('eye', 15)}</button>
              ${admin && d.status === 'pending' ? `<button class="btn btn-sm btn-success" data-approve="${d.id}">${icon('check', 13)} Aprovar</button>` : ''}
              ${admin && d.status === 'pending' ? `<button class="icon-btn plain" data-reject="${d.id}" title="Rejeitar" style="width:30px;height:30px;color:var(--red)">${icon('x', 15)}</button>` : ''}
              ${write && d.status === 'pending' ? `<button class="icon-btn plain" data-edit-disposal="${d.id}" title="Editar" style="width:30px;height:30px">${icon('edit', 15)}</button>` : ''}
            </div></td>
          </tr>`;
        }).join('') : `<tr><td colspan="8">${emptyState('trash', 'Nenhum processo de descarte encontrado', 'Solicite a baixa de equipamentos sem condição de uso. Todo descarte passa por aprovação.', canCreate ? '<a class="btn btn-primary" href="#/disposals?new=1">Solicitar descarte</a>' : '')}</td></tr>`}</tbody>
      </table></div>
    </div>`;

  container.querySelector('#disposalFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = {};
    for (const [k, v] of Object.entries(values)) if (v !== '') next[k] = v;
    ctx.navigate(`/disposals${qs(next)}`);
  });
  container.querySelector('#exportDisposal')?.addEventListener('click', () => download(`/api/reports/disposal_history/export${qs({ ...query, format: 'xlsx' })}`));
  const newBtn = container.querySelector('#newDisposal');
  if (newBtn) newBtn.addEventListener('click', () => openDisposalModal(null, data.reasons, meta, () => ctx.navigate('/disposals', { replace: true })));
  container.querySelectorAll('[data-view-disposal]').forEach((b) => b.addEventListener('click', () => openDisposalDetail(Number(b.dataset.viewDisposal), ctx)));
  container.querySelectorAll('[data-edit-disposal]').forEach((b) => b.addEventListener('click', () => {
    const item = items.find((x) => String(x.id) === b.dataset.editDisposal);
    openDisposalModal(item, data.reasons, meta, () => ctx.navigate('/disposals', { replace: true }));
  }));
  container.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () => {
    const item = items.find((x) => String(x.id) === b.dataset.approve);
    openApproveModal(item, () => ctx.navigate('/disposals', { replace: true }));
  }));
  container.querySelectorAll('[data-reject]').forEach((b) => b.addEventListener('click', () => {
    const item = items.find((x) => String(x.id) === b.dataset.reject);
    openRejectModal(item, () => ctx.navigate('/disposals', { replace: true }));
  }));
}

/* ---------- Detalhe ---------- */
async function openDisposalDetail(id, ctx) {
  const data = await api.get(`/disposals/${id}`);
  const d = data.item;
  const st = STATUS_META[d.status] || STATUS_META.pending;
  openModal({
    title: `Processo de descarte #${d.id}`,
    subtitle: `${d.equipment_code} · ${d.equipment_name}`,
    size: 'lg',
    body: `<div class="flex gap-8 flex-wrap mb-16">
        <span class="badge" style="color:var(--${st.tone});background:var(--${st.tone}-soft)"><span class="dot"></span>${st.label}</span>
        ${statusBadge(d.equipment_status)} ${conditionBadge(d.condition)}
        <span class="chip">${icon('tag', 13)} ${esc(d.category_name || 'Sem categoria')}</span>
        ${d.room_name ? `<span class="chip">${icon('mapPin', 13)} ${esc(d.room_name)}</span>` : ''}
      </div>
      <div class="info-grid">
        <div class="info-item"><div class="k">Motivo</div><div class="v">${esc(d.reason)}</div></div>
        <div class="info-item"><div class="k">Avaliador</div><div class="v">${esc(d.evaluator || '—')}</div></div>
        <div class="info-item"><div class="k">Solicitado em</div><div class="v">${fmtDate(d.requested_at)}</div></div>
        <div class="info-item"><div class="k">Destino previsto</div><div class="v">${esc(d.destination || '—')}</div></div>
        <div class="info-item"><div class="k">Nº de série</div><div class="v mono">${esc(d.serial_number || '—')}</div></div>
        <div class="info-item"><div class="k">Patrimônio</div><div class="v mono">${esc(d.patrimony || '—')}</div></div>
        <div class="info-item"><div class="k">Valor de aquisição</div><div class="v">${fmtMoney(d.acquisition_value)}</div></div>
        <div class="info-item"><div class="k">Responsável atual</div><div class="v">${esc(d.collaborator_name || 'Sem responsável')}</div></div>
        <div class="info-item full"><div class="k">Laudo técnico</div><div class="v ${d.technical_report ? '' : 'muted'}">${esc(d.technical_report || 'Não informado')}</div></div>
        <div class="info-item full"><div class="k">Observações</div><div class="v ${d.notes ? '' : 'muted'}">${esc(d.notes || '—')}</div></div>
        ${d.approved_at ? `<div class="info-item"><div class="k">Aprovação / parecer</div><div class="v">${fmtDate(d.approved_at)}</div></div><div class="info-item"><div class="k">Aprovado por</div><div class="v">${esc(d.approved_by || '—')}</div></div>` : ''}
      </div>
      ${data.history.length ? `<div class="divider"></div><div class="section-head"><h3 style="font-size:13px">Histórico do equipamento</h3><a class="small" href="#/equipment/${d.equipment_id}">Abrir ficha</a></div>
      <div class="timeline">${data.history.slice(0, 10).map((h) => `<div class="tl-item"><div class="tl-dot ${h.event_type === 'disposal_approved' ? 'red' : 'blue'}">${icon('history', 10)}</div><div class="tl-title">${esc(h.title)}</div>${h.description ? `<div class="tl-desc">${esc(h.description)}</div>` : ''}<div class="tl-meta">${esc(h.user_name || 'Sistema')} · ${fmtDateTime(h.created_at)}</div></div>`).join('')}</div>` : ''}`,
    footer: `<button class="btn" data-modal-close>Fechar</button>${isAdmin(ctx) && d.status === 'pending' ? `<button class="btn btn-danger" id="detailReject">${icon('x', 15)} Rejeitar</button><button class="btn btn-success" id="detailApprove">${icon('check', 15)} Aprovar descarte</button>` : ''}`,
    onMount(el, close) {
      const ap = el.querySelector('#detailApprove');
      if (ap) ap.addEventListener('click', () => { close(); openApproveModal(d, () => ctx.navigate('/disposals', { replace: true })); });
      const rj = el.querySelector('#detailReject');
      if (rj) rj.addEventListener('click', () => { close(); openRejectModal(d, () => ctx.navigate('/disposals', { replace: true })); });
    },
  });
}

/* ---------- Solicitar / editar ---------- */
export function openDisposalModal(disposal, reasons, meta, onDone, presetEquipmentId = null) {
  const isEdit = !!disposal;
  const suggestions = (reasons && reasons.length ? reasons : [
    'Equipamento sem conserto', 'Obsolescência tecnológica', 'Dano irreparável', 'Perda total', 'Fim da vida útil',
  ]);
  openModal({
    title: isEdit ? `Editar solicitação #${disposal.id}` : 'Solicitar descarte',
    subtitle: 'A solicitação será analisada pelo administrador antes da baixa definitiva.',
    size: 'lg',
    body: `<form id="disposalForm" class="form-grid">
      ${isEdit ? '' : `<div class="field span-2"><label>Equipamento<span class="req">*</span></label><div id="disposalPicker"></div><span class="hint">Não é possível solicitar descarte de equipamentos em uso, emprestados ou com manutenção aberta.</span><span class="error"></span></div>`}
      <div class="field"><label>Motivo<span class="req">*</span></label>
        <input name="reason" list="disposalReasons" value="${esc(disposal?.reason || '')}" placeholder="Selecione ou digite o motivo" required>
        <datalist id="disposalReasons">${suggestions.map((r) => `<option value="${esc(r)}"></option>`).join('')}</datalist><span class="error"></span></div>
      ${field({ name: 'condition', label: 'Condição física', type: 'select', value: disposal?.condition || 'bad', options: meta.conditions.map((c) => ({ value: c.key, label: c.label })) })}
      ${field({ name: 'evaluator', label: 'Responsável pela avaliação', value: disposal?.evaluator || '', placeholder: 'Técnico que avaliou o equipamento' })}
      ${field({ name: 'requested_at', label: 'Data da solicitação', type: 'date', value: dateOnly(disposal?.requested_at) || new Date().toISOString().slice(0, 10) })}
      ${field({ name: 'destination', label: 'Destino previsto', value: disposal?.destination || '', placeholder: 'Ex.: Leilão, reciclagem, doação...' })}
      ${field({ name: 'technical_report', label: 'Laudo técnico', type: 'textarea', value: disposal?.technical_report || '', span: 2, placeholder: 'Descreva o defeito, testes realizados e a conclusão técnica...' })}
      ${field({ name: 'notes', label: 'Observações', type: 'textarea', value: disposal?.notes || '', span: 2 })}
      <div class="alert-box warning span-2">${icon('alertTriangle', 17)}<div>Ao registrar a solicitação, o equipamento passa para <strong>Aguardando descarte</strong> e fica indisponível. A baixa definitiva só ocorre após aprovação do administrador.</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-danger" id="saveDisposal">${icon('trash', 15)} ${isEdit ? 'Salvar solicitação' : 'Registrar solicitação'}</button>`,
    onMount(el, close) {
      const form = el.querySelector('#disposalForm');
      const picker = isEdit ? { value: { id: disposal.equipment_id } } : mountEquipmentPicker(el.querySelector('#disposalPicker'), { module: 'disposals' });
      if (!isEdit && presetEquipmentId) {
        api.get(`/equipment-choices/disposals?ids=${presetEquipmentId}`)
          .then(({ items }) => { if (items[0]) picker.set(items[0]); }).catch(() => { /* Sem seleção inicial. */ });
      }
      el.querySelector('#saveDisposal').addEventListener('click', async (e) => {
        clearFormErrors(form);
        if (!isEdit && !picker.value) { toast('Selecione o equipamento.', 'warning'); return; }
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = isEdit
            ? await api.put(`/disposals/${disposal.id}`, values)
            : await api.post('/disposals', { ...values, equipment_id: picker.value.id });
          toast(res.message, 'success', 6000); close(); if (onDone) onDone(res);
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error', 7000); btn.disabled = false; }
      });
    },
  });
}

/* ---------- Aprovar ---------- */
function openApproveModal(d, onDone) {
  openModal({
    title: `Aprovar descarte #${d.id}`,
    subtitle: `${d.equipment_code} · ${d.equipment_name}`,
    size: 'md',
    body: `<div class="alert-box danger">${icon('alertTriangle', 17)}<div><strong>Atenção:</strong> a aprovação baixa o equipamento definitivamente. O registro e o histórico são preservados, mas o item não retorna ao estoque.</div></div>
      <form id="approveForm" class="form-grid mt-16">
        ${field({ name: 'destination', label: 'Destino do equipamento', required: true, value: d.destination || '', span: 2, placeholder: 'Ex.: Leilão público, reciclagem certificada, doação...' })}
        ${field({ name: 'notes', label: 'Parecer / observações da aprovação', type: 'textarea', span: 2 })}
      </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-danger" id="confirmApprove">${icon('check', 15)} Confirmar baixa do equipamento</button>`,
    onMount(el, close) {
      const form = el.querySelector('#approveForm');
      el.querySelector('#confirmApprove').addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        if (!values.destination) { showFormErrors(form, { details: { destination: 'Informe o destino do equipamento.' } }); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put(`/disposals/${d.id}/approve`, values); toast(res.message, 'success', 7000); close(); if (onDone) onDone(res); }
        catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

/* ---------- Rejeitar ---------- */
function openRejectModal(d, onDone) {
  openModal({
    title: `Rejeitar descarte #${d.id}`,
    subtitle: `${d.equipment_code} · ${d.equipment_name}`,
    size: 'md',
    body: `<div class="alert-box info">${icon('info', 17)}<div>Se o equipamento estiver aguardando descarte, ele retornará automaticamente para <strong>Disponível</strong>.</div></div>
      <form id="rejectForm" class="form-grid mt-16">
        ${field({ name: 'notes', label: 'Justificativa da rejeição', type: 'textarea', span: 2, placeholder: 'Explique por que o descarte não foi aprovado...' })}
      </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="confirmReject">${icon('x', 15)} Rejeitar solicitação</button>`,
    onMount(el, close) {
      const form = el.querySelector('#rejectForm');
      el.querySelector('#confirmReject').addEventListener('click', async (e) => {
        const values = serializeForm(form);
        const btn = e.currentTarget; btn.disabled = true;
        try { const res = await api.put(`/disposals/${d.id}/reject`, values); toast(res.message); close(); if (onDone) onDone(res); }
        catch (err) { toast(err.message, 'error', 7000); btn.disabled = false; }
      });
    },
  });
}
