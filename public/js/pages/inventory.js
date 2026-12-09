import { api, qs } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, getMeta, emptyState, openModal, confirmDialog, toast,
  field, serializeForm, clearFormErrors, showFormErrors, statusBadge, conditionBadge,
  printHtml, avatar, timeAgo,
} from '../ui.js';

function isAdmin(ctx) { return ctx.can('inventory', 'delete'); }

export async function renderInventory(container, ctx) {
  if (ctx.query.id) return renderInventoryDetail(container, ctx, Number(ctx.query.id));
  const meta = getMeta();
  const data = await api.get('/inventory');
  const items = data.items;
  const write = ctx.can('inventory', 'create');
  const openCount = items.filter((s) => s.status === 'open').length;

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Inventário físico</h1><p class="subtitle">Confira os equipamentos de cada sala escaneando o QR Code ou digitando o código. O sistema aponta divergências automaticamente.</p></div>
      <div class="page-actions">
        ${write ? `<button class="btn btn-primary" id="newInventory">${icon('scan', 15)}<span>Iniciar inventário</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('scan', 15)}</div></div><div><div class="stat-value">${items.length}</div><div class="stat-label">Sessões de inventário</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('clock', 15)}</div></div><div><div class="stat-value">${openCount}</div><div class="stat-label">Em andamento</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('checkCircle', 15)}</div></div><div><div class="stat-value">${items.filter((s) => s.status === 'closed').length}</div><div class="stat-label">Encerradas</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('mapPin', 15)}</div></div><div><div class="stat-value">${new Set(items.map((s) => s.room_id)).size}</div><div class="stat-label">Salas inventariadas</div></div></div>
    </div>

    <div class="alert-box info mb-16">${icon('qr', 17)}<div><strong>Como funciona:</strong> escolha uma sala, escaneie o QR Code de cada equipamento encontrado e encerre a sessão. Equipamentos esperados que não foram lidos aparecem como <strong>faltantes</strong>; itens de outras salas aparecem como <strong>divergência</strong>.</div></div>

    <div class="table-card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Sessão</th><th>Sala</th><th>Iniciada</th><th>Situação</th><th class="num">Esperados</th><th class="num">Escaneados</th><th>Progresso</th><th></th></tr></thead>
        <tbody>${items.length ? items.map((s) => {
          const progress = s.expected_count ? Math.min(100, Math.round((s.scanned_count / s.expected_count) * 100)) : 0;
          return `<tr>
            <td><a class="cell-main" href="#/inventory?id=${s.id}" style="text-decoration:none">${esc(s.name)}</a><span class="cell-sub">por ${esc(s.created_by_name || '—')}</span></td>
            <td class="small">${esc(s.room_name || 'Sala removida')}</td>
            <td class="small nowrap">${fmtDateTime(s.started_at)}${s.closed_at ? `<span class="cell-sub">Encerrada ${fmtDateTime(s.closed_at)}</span>` : ''}</td>
            <td>${s.status === 'open' ? '<span class="badge" style="color:var(--amber);background:var(--amber-soft)"><span class="dot"></span>Em andamento</span>' : '<span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Encerrada</span>'}</td>
            <td class="num">${s.expected_count}</td>
            <td class="num">${s.scanned_count}</td>
            <td style="min-width:140px"><div class="progress"><div class="progress-bar" style="width:${progress}%"></div></div><span class="tiny muted">${progress}%</span></td>
            <td><div class="actions">
              <a class="btn btn-sm" href="#/inventory?id=${s.id}">${icon('eye', 13)} Abrir</a>
              ${isAdmin(ctx) ? `<button class="icon-btn plain" data-del-inv="${s.id}" title="Remover" style="width:30px;height:30px;color:var(--red)">${icon('trash', 15)}</button>` : ''}
            </div></td>
          </tr>`;
        }).join('') : `<tr><td colspan="8">${emptyState('scan', 'Nenhum inventário realizado', 'Inicie uma sessão para conferir os equipamentos de uma sala.', write ? '<button class="btn btn-primary" onclick="location.hash=\'#/inventory?new=1\'">Iniciar inventário</button>' : '')}</td></tr>`}</tbody>
      </table></div>
    </div>`;

  const newBtn = container.querySelector('#newInventory');
  if (newBtn) newBtn.addEventListener('click', () => openNewInventory(meta, ctx.query.room_id, () => ctx.navigate('/inventory', { replace: true })));
  if (write && ctx.query.new === '1') setTimeout(() => openNewInventory(meta, ctx.query.room_id, () => ctx.navigate('/inventory', { replace: true })), 60);
  container.querySelectorAll('[data-del-inv]').forEach((b) => b.addEventListener('click', async () => {
    const session = items.find((s) => String(s.id) === b.dataset.delInv);
    if (!await confirmDialog({ title: 'Remover inventário', message: `Remover a sessão <strong>${esc(session.name)}</strong>?`, danger: true, confirmLabel: 'Remover', details: 'Os registros de conferência desta sessão serão apagados. O histórico dos equipamentos permanece.' })) return;
    try { const res = await api.del(`/inventory/${session.id}`); toast(res.message); ctx.navigate('/inventory', { replace: true }); } catch (err) { toast(err.message, 'error'); }
  }));
}

function openNewInventory(meta, presetRoomId, onDone) {
  openModal({
    title: 'Iniciar inventário físico',
    subtitle: 'Selecione a sala que será conferida.',
    size: 'md',
    body: `<form id="newInvForm" class="form-grid">
      ${field({ name: 'name', label: 'Nome da sessão', required: true, value: `Inventário ${new Date().toLocaleDateString('pt-BR')}`, span: 2, placeholder: 'Ex.: Inventário TI — 2º andar' })}
      <div class="field span-2"><label>Sala<span class="req">*</span></label>
        <select name="room_id" required><option value="">Selecione a sala...</option>${meta.rooms.map((r) => `<option value="${r.id}" ${String(presetRoomId) === String(r.id) ? 'selected' : ''}>${esc(r.name)} — ${esc(r.unit_name || '')}${r.is_storage ? ' (estoque)' : ''}</option>`).join('')}</select><span class="error"></span></div>
      <div class="alert-box info span-2">${icon('info', 17)}<div>Serão considerados <strong>esperados</strong> todos os equipamentos atualmente cadastrados na sala selecionada.</div></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancelar</button><button class="btn btn-primary" id="startInv">${icon('scan', 15)} Iniciar conferência</button>`,
    onMount(el, close) {
      const form = el.querySelector('#newInvForm');
      el.querySelector('#startInv').addEventListener('click', async (e) => {
        clearFormErrors(form);
        const values = serializeForm(form);
        if (!values.room_id) { showFormErrors(form, { details: { room_id: 'Selecione a sala.' } }); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await api.post('/inventory', { name: values.name, room_id: Number(values.room_id) });
          toast(res.message);
          close();
          if (onDone) onDone();
          location.hash = `#/inventory?id=${res.item.id}`;
        } catch (err) { if (!showFormErrors(form, err)) toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

/* =========================================================
   DETALHE DA SESSÃO
   ========================================================= */
async function renderInventoryDetail(container, ctx, id) {
  const data = await api.get(`/inventory/${id}`);
  const s = data.session;
  const write = ctx.can('inventory', 'edit');
  const admin = isAdmin(ctx);
  let tab = ['missing', 'scanned', 'unexpected', 'expected'].includes(ctx.query.tab) ? ctx.query.tab : 'missing';
  const sessionMeta = getMeta();

  const stats = data.stats;
  const progress = stats.progress;

  container.innerHTML = `
    <div class="page-head">
      <div class="detail-head">
        <div class="detail-head-icon">${icon('scan', 26)}</div>
        <div class="detail-title">
          <h1>${esc(s.name)} ${s.status === 'open' ? '<span class="badge" style="color:var(--amber);background:var(--amber-soft)"><span class="dot"></span>Em andamento</span>' : '<span class="badge" style="color:var(--green);background:var(--green-soft)"><span class="dot"></span>Encerrada</span>'}</h1>
          <div class="meta"><span>${esc(s.room_name || 'Sala removida')}</span><span class="sep"></span><span>Iniciada ${fmtDateTime(s.started_at)}</span><span class="sep"></span><span>por ${esc(s.created_by_name || '—')}</span></div>
        </div>
      </div>
      <div class="page-actions">
        <a class="btn" href="#/inventory">${icon('arrowLeft', 15)} Voltar</a>
        ${ctx.can('inventory', 'print') ? `<button class="btn" id="printInventory">${icon('print', 15)}<span>Imprimir</span></button>` : ''}
        ${write && s.status === 'open' ? `<button class="btn btn-success" id="closeInventory">${icon('check', 15)}<span>Encerrar inventário</span></button>` : ''}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(5,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('package', 15)}</div></div><div><div class="stat-value">${stats.expected}</div><div class="stat-label">Esperados na sala</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('checkCircle', 15)}</div></div><div><div class="stat-value">${stats.found}</div><div class="stat-label">Conferidos</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon red">${icon('alertTriangle', 15)}</div></div><div><div class="stat-value">${stats.missing}</div><div class="stat-label">Faltantes</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('mapPin', 15)}</div></div><div><div class="stat-value">${stats.unexpected}</div><div class="stat-label">Divergências de sala</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('activity', 15)}</div></div><div><div class="stat-value">${stats.progress}%</div><div class="stat-label">Progresso</div></div></div>
    </div>

    <div class="card card-pad mb-16">
      <div class="flex items-center gap-12 mb-8"><b style="font-size:13px">Progresso da conferência</b><span class="chip" style="margin-left:auto">${stats.scanned} de ${stats.expected} escaneados</span></div>
      <div class="progress" style="height:10px"><div class="progress-bar ${stats.progress === 100 ? 'green' : ''}" style="width:${progress}%"></div></div>
    </div>

    ${s.status === 'open' && write ? `<div class="card card-pad mb-16">
      <div class="flex items-center gap-10 mb-12"><div class="form-section-icon" style="width:34px;height:34px;flex-basis:34px">${icon('qr', 16)}</div><div><b>Escanear equipamento</b><div class="small muted">Use o leitor de QR Code ou digite o código, patrimônio ou número de série e pressione Enter.</div></div></div>
      <form class="flex gap-8" id="scanForm">
        <div class="grow input-with-icon">${icon('scan', 17)}<input type="text" name="code" id="scanInput" placeholder="Código, patrimônio, série ou conteúdo do QR..." autocomplete="off" style="padding-left:36px;height:44px" autofocus></div>
        <button class="btn btn-primary" type="submit" style="height:44px">${icon('check', 15)} Conferir</button>
      </form>
      <div id="scanFeedback" class="mt-8"></div>
    </div>` : ''}

    <div class="card">
      <div class="tabs" style="margin:0;padding:0 16px">
        <button class="tab ${tab === 'missing' ? 'active' : ''}" data-tab="missing">${icon('alertTriangle', 14)} Faltantes <span class="n">${stats.missing}</span></button>
        <button class="tab ${tab === 'scanned' ? 'active' : ''}" data-tab="scanned">${icon('checkCircle', 14)} Conferidos <span class="n">${stats.scanned}</span></button>
        <button class="tab ${tab === 'unexpected' ? 'active' : ''}" data-tab="unexpected">${icon('mapPin', 14)} Divergências <span class="n">${stats.unexpected}</span></button>
        <button class="tab ${tab === 'expected' ? 'active' : ''}" data-tab="expected">${icon('package', 14)} Todos os esperados <span class="n">${stats.expected}</span></button>
      </div>
      <div id="inventoryTab"></div>
    </div>`;

  const tabArea = container.querySelector('#inventoryTab');
  const renderTab = () => {
    if (tab === 'missing') {
      tabArea.innerHTML = data.missing.length ? tableHtml(data.missing, { showFound: false }) : `<div class="card-pad">${emptyState('checkCircle', 'Nenhum item faltante', 'Todos os equipamentos esperados já foram conferidos.')}</div>`;
    } else if (tab === 'scanned') {
      tabArea.innerHTML = data.scanned.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Equipamento</th><th>Situação atual</th><th>Sala atual</th><th>Conferido em</th><th>Por</th><th></th></tr></thead><tbody>${data.scanned.map((e) => `<tr>
        <td><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)}</a><span class="cell-sub mono">${esc(e.code)} · ${esc(e.category_name || '')}</span></td>
        <td>${statusBadge(e.status)}</td>
        <td class="small">${esc(e.current_room || 'Sem localização')}${e.room_id !== s.room_id ? ' <span class="badge" style="color:var(--amber);background:var(--amber-soft)">outra sala</span>' : ''}</td>
        <td class="small nowrap">${fmtDateTime(e.scanned_at)}</td>
        <td class="small">${esc(e.scanned_by_name || '—')}</td>
        <td><a class="icon-btn plain" href="#/equipment/${e.id}" style="width:30px;height:30px" title="Abrir ficha">${icon('eye', 15)}</a></td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="card-pad">${emptyState('scan', 'Nenhum equipamento conferido', 'Escaneie o primeiro equipamento para iniciar a conferência.')}</div>`;
    } else if (tab === 'unexpected') {
      tabArea.innerHTML = data.unexpected.length ? `<div class="alert-box warning" style="margin:16px">${icon('alertTriangle', 17)}<div>Estes equipamentos foram escaneados, mas estão cadastrados em outra sala. Verifique a necessidade de transferência.</div></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>Equipamento</th><th>Situação</th><th>Sala cadastrada</th><th>Conferido em</th><th></th></tr></thead><tbody>${data.unexpected.map((e) => `<tr>
          <td><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)}</a><span class="cell-sub mono">${esc(e.code)}</span></td>
          <td>${statusBadge(e.status)}</td>
          <td class="small">${esc(e.current_room || 'Sem localização')}</td>
          <td class="small nowrap">${fmtDateTime(e.scanned_at)}</td>
          <td><a class="btn btn-sm" href="#/equipment/${e.id}">Analisar</a></td>
        </tr>`).join('')}</tbody></table></div>` : `<div class="card-pad">${emptyState('checkCircle', 'Sem divergências de sala', 'Todos os itens conferidos pertencem à sala inventariada.')}</div>`;
    } else {
      tabArea.innerHTML = data.expected.length ? tableHtml(data.expected, { showFound: true }) : `<div class="card-pad">${emptyState('package', 'Nenhum equipamento esperado', 'A sala não possui equipamentos cadastrados.')}</div>`;
    }
    tabArea.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; ctx.navigate(`/inventory?id=${id}&tab=${tab}`, { replace: true }); }));
  };

  const tableHtml = (rows, { showFound }) => `<div class="table-wrap"><table class="data"><thead><tr><th>Equipamento</th><th>Categoria</th><th>Situação</th><th>Condição</th>${showFound ? '<th>Conferido</th>' : ''}<th></th></tr></thead>
    <tbody>${rows.map((e) => `<tr>
      <td><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)}</a><span class="cell-sub mono">${esc(e.code)}</span></td>
      <td class="small">${esc(e.category_name || '—')}</td>
      <td>${statusBadge(e.status)}</td>
      <td>${conditionBadge(e.condition)}</td>
      ${showFound ? `<td>${e.found ? '<span class="badge" style="color:var(--green);background:var(--green-soft)">Conferido</span>' : '<span class="badge" style="color:var(--red);background:var(--red-soft)">Faltante</span>'}</td>` : ''}
      <td><a class="icon-btn plain" href="#/equipment/${e.id}" style="width:30px;height:30px" title="Abrir ficha">${icon('eye', 15)}</a></td>
    </tr>`).join('')}</tbody></table></div>`;

  renderTab();

  const scanForm = container.querySelector('#scanForm');
  if (scanForm) {
    const input = container.querySelector('#scanInput');
    const feedback = container.querySelector('#scanFeedback');
    input.focus();
    scanForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (!code) return;
      const btn = scanForm.querySelector('button');
      btn.disabled = true;
      try {
        const res = await api.post(`/inventory/${id}/scan`, { code });
        feedback.innerHTML = `<div class="alert-box ${res.warning ? 'warning' : 'success'}">${icon(res.warning ? 'alertTriangle' : 'checkCircle', 17)}<div><strong>${esc(res.equipment.code)} — ${esc(res.equipment.name)}</strong> conferido.${res.warning ? `<br>${esc(res.warning)}` : ''}</div></div>`;
        input.value = '';
        setTimeout(() => ctx.navigate(`/inventory?id=${id}&tab=scanned`, { replace: true }), 700);
      } catch (err) {
        feedback.innerHTML = `<div class="alert-box danger">${icon('xCircle', 17)}<div>${esc(err.message)}</div></div>`;
        input.select();
      } finally {
        btn.disabled = false;
        input.focus();
      }
    });
  }

  const closeBtn = container.querySelector('#closeInventory');
  if (closeBtn) closeBtn.addEventListener('click', async () => {
    if (!await confirmDialog({
      title: 'Encerrar inventário', message: 'Deseja encerrar esta sessão de inventário?', confirmLabel: 'Encerrar', details: stats.missing ? `Ainda há <strong>${stats.missing} equipamento(s) faltante(s)</strong>. Após encerrar, não será possível escanear novos itens nesta sessão.` : 'Todos os itens esperados foram conferidos.',
    })) return;
    try { const res = await api.post(`/inventory/${id}/close`); toast(res.message); ctx.navigate(`/inventory?id=${id}`, { replace: true }); } catch (err) { toast(err.message, 'error'); }
  });

  const printBtn = container.querySelector('#printInventory');
  if (printBtn) printBtn.addEventListener('click', () => printInventory(s, data, sessionMeta));
}

function printInventory(s, data, meta) {
  const rows = data.expected.map((e) => {
    const scanned = data.scanned.find((x) => x.id === e.id);
    return `<tr><td>${esc(e.code)}</td><td>${esc(e.name)}</td><td>${esc(e.category_name || '')}</td><td>${esc(e.status)}</td><td>${scanned ? 'Conferido' : 'FALTANTE'}</td><td>${scanned ? fmtDateTime(scanned.scanned_at) : '—'}</td></tr>`;
  }).join('');
  printHtml(`Inventário — ${s.name}`, `
    <div class="print-head"><div><h1>Inventário físico — ${esc(s.name)}</h1><div class="sub">${esc(s.room_name || '')} · Iniciado em ${fmtDateTime(s.started_at)} · Responsável: ${esc(s.created_by_name || '')}</div></div>
    <div class="print-meta">Esperados: ${data.stats.expected}<br>Conferidos: ${data.stats.found}<br>Faltantes: ${data.stats.missing}</div></div>
    <div class="print-summary"><div class="ps"><div class="n">${data.stats.expected}</div><div class="l">Esperados</div></div><div class="ps"><div class="n">${data.stats.found}</div><div class="l">Conferidos</div></div><div class="ps"><div class="n">${data.stats.missing}</div><div class="l">Faltantes</div></div><div class="ps"><div class="n">${data.stats.unexpected}</div><div class="l">Divergências</div></div><div class="ps"><div class="n">${data.stats.progress}%</div><div class="l">Progresso</div></div></div>
    <table class="print-table"><thead><tr><th>Código</th><th>Equipamento</th><th>Categoria</th><th>Situação</th><th>Conferência</th><th>Data/hora</th></tr></thead><tbody>${rows}</tbody></table>`, 'inventory');
}
