import { api, qs } from '../api.js';
import {
  esc, icon, fmtDate, getMeta, emptyState, openModal, toast, serializeForm,
  statusBadge, conditionBadge, debounce, printHtml,
} from '../ui.js';

const LABEL_SIZES = [
  { key: 'small', label: 'Pequena (50 × 30 mm)', cols: 3, w: '50mm', h: '30mm', qr: 68 },
  { key: 'medium', label: 'Média (70 × 40 mm)', cols: 2, w: '70mm', h: '40mm', qr: 90 },
  { key: 'large', label: 'Grande (95 × 50 mm)', cols: 2, w: '95mm', h: '50mm', qr: 120 },
];

export async function renderLabels(container, ctx) {
  const meta = getMeta();
  const company = meta.settings?.company_name || 'Gestão de Ativos de TI';
  const companyLogo = meta.settings?.company_logo || '';
  const presetIds = String(ctx.query.ids || '').split(',').map((s) => Number(s.trim())).filter(Boolean);
  const roomId = ctx.query.room_id ? Number(ctx.query.room_id) : null;
  const search = ctx.query.q || '';
  const room = roomId ? meta.rooms.find((r) => r.id === roomId) : null;

  const params = { pageSize: 200, sort: 'name', dir: 'asc' };
  if (roomId) params.room_id = roomId;
  if (search) params.q = search;
  const data = await api.get(`/labels/equipment${qs(params)}`);
  let pool = data.items;
  const selected = new Set(presetIds.length ? presetIds : pool.filter((e) => roomId && e.room_id === roomId).slice(0, 12).map((e) => e.id));
  if (presetIds.length) {
    const missing = presetIds.filter((id) => !pool.some((e) => e.id === id));
    if (missing.length) {
      const extra = await api.get(`/labels/equipment${qs({ ids: missing.slice(0, 60).join(',') })}`);
      pool = [...extra.items, ...pool];
    }
  }
  let size = LABEL_SIZES.find((s) => s.key === ctx.query.size) || LABEL_SIZES[1];
  let showPatrimony = ctx.query.patrimony !== '0';
  let showSerial = ctx.query.serial === '1';
  let showLogo = ctx.query.logo !== '0';
  let showCategory = ctx.query.category === '1';
  const canPrint = ctx.can('labels', 'print');

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Etiquetas e QR Code</h1><p class="subtitle">Gere etiquetas patrimoniais individuais ou em lote. O QR Code abre a ficha do equipamento ao ser escaneado pelo celular.</p></div>
      <div class="page-actions">
        <button class="btn" id="labelConfig">${icon('settings', 15)}<span>Opções</span></button>
        ${canPrint ? `<button class="btn btn-primary" id="printLabels">${icon('print', 15)}<span>Imprimir etiquetas</span></button>` : ''}
      </div>
    </div>

    ${room ? `<div class="alert-box info mb-16">${icon('mapPin', 17)}<div>Gerando etiquetas para a sala <strong>${esc(room.name)}</strong>. <a href="#/labels">Ver todos os equipamentos</a></div></div>` : ''}

    <div class="flex-col gap-16">
      <div class="card">
        <div class="section-head" style="padding:18px 20px;margin:0;border-bottom:1px solid var(--border)">
          <div><h2 style="font-size:15px">Selecione os equipamentos</h2><div class="small muted mt-4">Marque os itens que receberão etiqueta. A seleção é impressa em lote.</div></div>
          <div class="flex gap-6">
            <button class="btn btn-sm" id="selectAll">Selecionar página</button>
            <button class="btn btn-sm btn-ghost" id="clearAll">Limpar</button>
          </div>
        </div>
        <div class="card-pad" style="padding-bottom:0">
          <form class="filter-row mb-12" id="labelSearch">
            <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(search)}" placeholder="Filtrar equipamentos por nome, código, patrimônio ou série..." style="padding-left:34px"></div>
            <div style="width:200px"><select name="room_id"><option value="">Todas as salas</option>${meta.rooms.map((r) => `<option value="${r.id}" ${String(roomId) === String(r.id) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
            <button class="btn" type="submit">${icon('filter', 15)} Filtrar</button>
          </form>
        </div>
        <div class="table-wrap" style="max-height:52vh;overflow:auto">
          <table class="data" style="min-width:620px">
            <thead><tr><th style="width:38px"></th><th>Equipamento</th><th>Situação</th><th>Sala</th><th>Patrimônio / série</th></tr></thead>
            <tbody>${pool.length ? pool.map((e) => `<tr class="pick-row ${selected.has(e.id) ? 'row-selected' : ''}" data-row="${e.id}">
              <td><input type="checkbox" class="checkbox" data-pick="${e.id}" ${selected.has(e.id) ? 'checked' : ''}></td>
              <td><a class="cell-main" href="#/equipment/${e.id}" style="text-decoration:none">${esc(e.name)}</a><span class="cell-sub mono">${esc(e.code)} · ${esc(e.category_name || 'Sem categoria')}</span></td>
              <td>${statusBadge(e.status)}</td>
              <td class="small">${esc(e.room_name || 'Sem localização')}</td>
              <td class="small mono">${esc(e.patrimony || '—')}${e.serial_number ? `<span class="cell-sub">SN ${esc(e.serial_number)}</span>` : ''}</td>
            </tr>`).join('') : `<tr><td colspan="5">${emptyState('package', 'Nenhum equipamento encontrado', 'Ajuste os filtros para selecionar equipamentos.')}</td></tr>`}</tbody>
          </table>
        </div>
        <div class="report-foot"><span class="small muted">${pool.length} equipamento(s) encontrado(s)</span><span class="chip">${icon('checkCircle', 12)} <b id="selCount">${selected.size}</b> selecionado(s)</span></div>
      </div>

      <div class="labels-options">
        <div class="side-card">
          <h3>Formato da etiqueta</h3>
          <div class="flex-col gap-6">
            ${LABEL_SIZES.map((s) => `<label class="checkbox-row" style="border:1px solid var(--border);border-radius:8px">
              <input type="radio" name="labelSize" value="${s.key}" ${size.key === s.key ? 'checked' : ''}>
              <span class="grow"><span class="cr-main">${s.label}</span><span class="cr-sub">${s.cols} por linha · QR ${s.qr}px</span></span>
            </label>`).join('')}
          </div>
        </div>
        <div class="side-card">
          <h3>Conteúdo</h3>
          <div class="flex-col gap-6">
            <label class="switch"><input type="checkbox" id="optLogo" ${showLogo ? 'checked' : ''}><span class="track"></span> Logotipo da empresa</label>
            <label class="switch"><input type="checkbox" id="optPatrimony" ${showPatrimony ? 'checked' : ''}><span class="track"></span> Número de patrimônio</label>
            <label class="switch"><input type="checkbox" id="optSerial" ${showSerial ? 'checked' : ''}><span class="track"></span> Número de série</label>
            <label class="switch"><input type="checkbox" id="optCategory" ${showCategory ? 'checked' : ''}><span class="track"></span> Categoria</label>
          </div>
        </div>
        <div class="side-card">
          <h3>Ações</h3>
          <div class="flex-col gap-6">
            <a class="btn btn-sm" href="#/inventory">${icon('scan', 14)} Inventário físico</a>
            <a class="btn btn-sm" href="#/reports?key=inventory">${icon('chart', 14)} Relatório de inventário</a>
          </div>
        </div>
      </div>
    </div>

    <div class="section-head mt-8"><div><h2 style="font-size:16px">Pré-visualização</h2><div class="small muted mt-4">As etiquetas são impressas no formato selecionado, prontas para recorte.</div></div><span class="chip" id="previewCount">${selected.size} etiqueta(s)</span></div>
    <div class="labels-grid" id="labelsPreview"></div>`;

  const preview = container.querySelector('#labelsPreview');
  const selectedPool = () => pool.filter((e) => selected.has(e.id));

  function renderPreview() {
    const items = selectedPool();
    container.querySelector('#selCount').textContent = String(selected.size);
    container.querySelector('#previewCount').textContent = `${items.length} etiqueta(s)`;
    if (!items.length) {
      preview.innerHTML = `<div class="card card-pad" style="grid-column:1/-1">${emptyState('qr', 'Nenhuma etiqueta selecionada', 'Marque equipamentos na lista ao lado para visualizar e imprimir as etiquetas.')}</div>`;
      return;
    }
    preview.innerHTML = items.slice(0, 48).map((e) => labelCard(e)).join('');
  }

  function labelCard(e) {
    const logo = showLogo && companyLogo
      ? `<img class="lp-logo" src="${esc(companyLogo)}" alt="">`
      : `<div class="lp-logo-ph">${esc((company || 'TI').slice(0, 2).toUpperCase())}</div>`;
    return `<div class="label-preview">
      ${logo}
      <div class="lp-body">
        <div class="lp-company">${esc(company)}</div>
        <div class="lp-name">${esc(e.name)}</div>
        <div class="lp-code">${esc(e.code)}</div>
        ${showPatrimony && e.patrimony ? `<div class="lp-pat">Patrimônio: ${esc(e.patrimony)}</div>` : ''}
        ${showSerial && e.serial_number ? `<div class="lp-pat">S/N: ${esc(e.serial_number)}</div>` : ''}
        ${showCategory ? `<div class="lp-pat">${esc(e.category_name || '')}</div>` : ''}
      </div>
      <img class="lp-qr" src="/api/labels/equipment/${e.id}/qr?size=${size.qr}" alt="QR ${esc(e.code)}">
    </div>`;
  }

  renderPreview();

  container.querySelectorAll('[data-pick]').forEach((cb) => cb.addEventListener('change', () => {
    const id = Number(cb.dataset.pick);
    if (cb.checked) selected.add(id); else selected.delete(id);
    const row = container.querySelector(`[data-row="${id}"]`);
    if (row) row.classList.toggle('row-selected', cb.checked);
    renderPreview();
  }));
  container.querySelector('#selectAll').addEventListener('click', () => {
    pool.forEach((e) => selected.add(e.id));
    container.querySelectorAll('[data-pick]').forEach((cb) => { cb.checked = true; cb.closest('tr').classList.add('row-selected'); });
    renderPreview();
  });
  container.querySelector('#clearAll').addEventListener('click', () => {
    selected.clear();
    container.querySelectorAll('[data-pick]').forEach((cb) => { cb.checked = false; cb.closest('tr').classList.remove('row-selected'); });
    renderPreview();
  });
  container.querySelector('#labelSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = {};
    if (values.q) next.q = values.q;
    if (values.room_id) next.room_id = values.room_id;
    if (selected.size) next.ids = Array.from(selected).join(',');
    ctx.navigate(`/labels${qs(next)}`);
  });
  container.querySelectorAll('input[name="labelSize"]').forEach((r) => r.addEventListener('change', () => {
    size = LABEL_SIZES.find((s) => s.key === r.value) || size;
    renderPreview();
  }));
  const bindToggle = (id, setter) => container.querySelector(id).addEventListener('change', (e) => { setter(e.target.checked); renderPreview(); });
  bindToggle('#optLogo', (v) => { showLogo = v; });
  bindToggle('#optPatrimony', (v) => { showPatrimony = v; });
  bindToggle('#optSerial', (v) => { showSerial = v; });
  bindToggle('#optCategory', (v) => { showCategory = v; });

  container.querySelector('#labelConfig').addEventListener('click', () => {
    openModal({
      title: 'Sobre as etiquetas',
      size: 'md',
      body: `<div class="info-grid">
        <div class="info-item"><div class="k">Conteúdo mínimo</div><div class="v">Código gerado automaticamente + QR Code</div></div>
        <div class="info-item"><div class="k">QR Code</div><div class="v">Aponta para a ficha do equipamento (rota /#/scan/código)</div></div>
        <div class="info-item"><div class="k">Impressão</div><div class="v">Abre uma janela com a folha no formato escolhido</div></div>
        <div class="info-item"><div class="k">Leitura</div><div class="v">Use a câmera do celular ou a tela de inventário físico</div></div>
      </div>
      <div class="alert-box info mt-16">${icon('info', 17)}<div>As imagens do QR Code exigem que o usuário esteja autenticado. Imprima a partir do sistema para carregar as imagens corretamente.</div></div>`,
      footer: `<button class="btn" data-modal-close>Entendi</button>`,
    });
  });

  container.querySelector('#printLabels')?.addEventListener('click', () => {
    const items = selectedPool();
    if (!items.length) { toast('Selecione ao menos um equipamento para imprimir.', 'warning'); return; }
    const cells = items.map((e) => `<div class="lbl">
      ${showLogo && companyLogo ? `<img class="lbl-logo" src="${esc(location.origin + companyLogo)}" alt="">` : `<div class="lbl-logo-ph">${esc((company || 'TI').slice(0, 2).toUpperCase())}</div>`}
      <div class="lbl-body">
        <div class="lbl-company">${esc(company)}</div>
        <div class="lbl-name">${esc(e.name)}</div>
        <div class="lbl-code">${esc(e.code)}</div>
        ${showPatrimony && e.patrimony ? `<div class="lbl-pat">Pat. ${esc(e.patrimony)}</div>` : ''}
        ${showSerial && e.serial_number ? `<div class="lbl-pat">S/N ${esc(e.serial_number)}</div>` : ''}
        ${showCategory ? `<div class="lbl-pat">${esc(e.category_name || '')}</div>` : ''}
      </div>
      <img class="lbl-qr" src="${location.origin}/api/labels/equipment/${e.id}/qr?size=${size.qr}" alt="">
    </div>`).join('');
    printHtml('Etiquetas patrimoniais', `
      <style>
        .lbl-sheet { display:grid; grid-template-columns:repeat(${size.cols}, ${size.w}); gap:3mm; justify-content:center; }
        .lbl { width:${size.w}; height:${size.h}; border:1px solid #cbd5e1; border-radius:2mm; padding:2mm; display:flex; gap:2mm; align-items:center; overflow:hidden; box-sizing:border-box; page-break-inside:avoid; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .lbl-logo { width:9mm; height:9mm; object-fit:contain; flex:0 0 9mm; }
        .lbl-logo-ph { width:9mm; height:9mm; border-radius:1.5mm; background:#0b1c3d; color:#fff; display:grid; place-items:center; font-weight:800; font-size:7pt; flex:0 0 9mm; }
        .lbl-body { flex:1; min-width:0; }
        .lbl-company { font-size:5.5pt; text-transform:uppercase; letter-spacing:.06em; color:#64748b; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .lbl-name { font-size:7.5pt; font-weight:700; line-height:1.15; color:#0b1220; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
        .lbl-code { font-family:ui-monospace,Consolas,monospace; font-size:7pt; color:#1d4ed8; font-weight:700; }
        .lbl-pat { font-size:5.8pt; color:#475569; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .lbl-qr { width:${size.qr / 4}mm; height:${size.qr / 4}mm; flex:0 0 ${size.qr / 4}mm; }
        @page { size:A4 portrait; margin:8mm; }
      </style>
      <div class="lbl-sheet">${cells}</div>`, 'labels');
  });
}
