import { api, qs, download } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, fmtMoney, fmtNumber, getMeta, emptyState,
  printHtml, toast, serializeForm,
} from '../ui.js';

const REPORT_ICONS = {
  inventory: 'package', available: 'checkCircle', in_use: 'userCheck', stored_by_room: 'warehouse',
  by_collaborator: 'users', by_category: 'tag', maintenance: 'wrench', awaiting_disposal: 'trash',
  bad_condition: 'alertTriangle', no_location: 'mapPin', movements: 'activity', maintenance_history: 'clipboard',
  created_period: 'plus', disposal_history: 'trash', by_room: 'mapPin',
};
const REPORT_TONE = {
  inventory: 'blue', available: 'green', in_use: 'blue', stored_by_room: 'purple', by_collaborator: 'purple',
  by_category: 'amber', maintenance: 'amber', awaiting_disposal: 'red', bad_condition: 'red', no_location: 'amber',
  movements: 'blue', maintenance_history: 'purple', created_period: 'green', disposal_history: 'red', by_room: 'purple',
};

export async function renderReports(container, ctx) {
  const listData = await api.get('/reports');
  const reports = listData.items;
  const meta = getMeta();
  const key = reports.some((r) => r.key === ctx.query.key) ? ctx.query.key : 'inventory';
  const filters = { ...ctx.query };
  delete filters.key;
  const report = await api.get(`/reports/${key}${qs(filters)}`);
  const canExport = ctx.can('reports', 'export');
  const canPrint = ctx.can('reports', 'print');

  let visible = report.columns.map((c) => c.key);
  const isEquipment = report.columns.some((c) => c.key === 'status_label') && report.columns.some((c) => c.key === 'code');
  const dateFiltered = ['inventory', 'available', 'in_use', 'stored_by_room', 'by_collaborator', 'by_room', 'bad_condition', 'created_period', 'no_location'].includes(key);

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Relatórios e exportações</h1><p class="subtitle">Gere relatórios gerenciais com filtros, escolha as colunas e exporte em Excel, CSV ou imprima em PDF.</p></div>
      <div class="page-actions">
        <a class="btn" href="#/labels">${icon('qr', 15)}<span>Etiquetas</span></a>
      </div>
    </div>

    <div class="report-layout">
      <aside class="report-list">
        <div class="report-list-head">${icon('chart', 15)} <span>Relatórios disponíveis</span><span class="n">${reports.length}</span></div>
        ${reports.map((r) => `<a class="report-item ${r.key === key ? 'active' : ''}" href="#/reports?key=${r.key}">
          <span class="ri-icon" style="color:var(--${REPORT_TONE[r.key] || 'blue'});background:var(--${REPORT_TONE[r.key] || 'blue'}-soft)">${icon(REPORT_ICONS[r.key] || 'chart', 15)}</span>
          <span style="flex:1;min-width:0"><span class="ri-title">${esc(r.title)}</span><span class="ri-desc">${esc(r.description)}</span></span>
        </a>`).join('')}
      </aside>

      <section class="report-preview">
        <div class="card">
          <div class="report-head">
            <div>
              <h2>${esc(report.title)}</h2>
              <p class="small muted mt-4">${esc(report.description)}</p>
            </div>
            <div class="flex gap-6 flex-wrap">
              ${canPrint ? `<button class="btn btn-sm" id="reportPrint">${icon('print', 14)} Imprimir / PDF</button>` : ''}
              ${canExport ? `<button class="btn btn-sm" id="reportCsv">${icon('download', 14)} CSV</button>
              <button class="btn btn-sm btn-primary" id="reportXlsx">${icon('download', 14)} Excel</button>` : ''}
            </div>
          </div>

          <form class="filter-bar report-filter" id="reportFilter">
            <div class="filter-row">
              <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(filters.q || '')}" placeholder="Pesquisar no relatório..." style="padding-left:34px"></div>
              ${isEquipment ? `
                <div style="width:170px"><select name="category_id"><option value="">Todas as categorias</option>${meta.categories.map((c) => `<option value="${c.id}" ${String(filters.category_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
                <div style="width:170px"><select name="room_id"><option value="">Todas as salas</option>${meta.rooms.map((r) => `<option value="${r.id}" ${String(filters.room_id) === String(r.id) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
                <div style="width:160px"><select name="status"><option value="">Todas as situações</option>${meta.statuses.map((s) => `<option value="${s.key}" ${filters.status === s.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
              ` : ''}
              ${dateFiltered || ['movements', 'maintenance_history', 'disposal_history'].includes(key) ? `
                <div style="width:145px"><input type="date" name="from" value="${esc(filters.from || '')}" title="De"></div>
                <div style="width:145px"><input type="date" name="to" value="${esc(filters.to || '')}" title="Até"></div>
              ` : ''}
              <button class="btn btn-primary" type="submit">${icon('filter', 15)} Aplicar</button>
              ${Object.keys(filters).length ? `<a class="btn btn-ghost" href="#/reports?key=${key}">${icon('filterX', 15)} Limpar</a>` : ''}
            </div>
          </form>

          <div class="report-summary">
            <div class="rs"><div class="n">${fmtNumber(report.summary.total)}</div><div class="l">Registros</div></div>
            ${report.summary.total_value !== undefined ? `<div class="rs"><div class="n">${fmtMoney(report.summary.total_value)}</div><div class="l">Valor total</div></div>` : ''}
            ${report.summary.available !== undefined ? `<div class="rs"><div class="n" style="color:var(--green)">${fmtNumber(report.summary.available)}</div><div class="l">Disponíveis</div></div>` : ''}
            ${report.summary.in_use !== undefined ? `<div class="rs"><div class="n" style="color:var(--blue)">${fmtNumber(report.summary.in_use)}</div><div class="l">Em uso</div></div>` : ''}
            ${report.summary.open !== undefined ? `<div class="rs"><div class="n" style="color:var(--amber)">${fmtNumber(report.summary.open)}</div><div class="l">Em aberto</div></div>` : ''}
            ${report.summary.total_cost !== undefined ? `<div class="rs"><div class="n">${fmtMoney(report.summary.total_cost)}</div><div class="l">Custo total</div></div>` : ''}
            ${report.summary.pending !== undefined ? `<div class="rs"><div class="n" style="color:var(--amber)">${fmtNumber(report.summary.pending)}</div><div class="l">Pendentes</div></div>` : ''}
            ${report.summary.approved !== undefined ? `<div class="rs"><div class="n" style="color:var(--green)">${fmtNumber(report.summary.approved)}</div><div class="l">Aprovados</div></div>` : ''}
            ${report.summary.categories !== undefined ? `<div class="rs"><div class="n">${fmtNumber(report.summary.categories)}</div><div class="l">Categorias</div></div>` : ''}
            <div class="rs-spacer"></div>
            <div class="rs-meta">${icon('clock', 13)} Gerado em ${fmtDateTime(report.generated_at)}</div>
          </div>

          <div class="report-columns">
            <div class="rc-head">
              <span>${icon('columns', 14)} Colunas exibidas</span>
              <div class="flex gap-6">
                <button class="btn btn-sm btn-ghost" id="colsAll">Todas</button>
                <button class="btn btn-sm btn-ghost" id="colsNone">Nenhuma</button>
              </div>
            </div>
            <div class="rc-list">
              ${report.columns.map((c) => `<label class="rc-chip"><input type="checkbox" class="checkbox" data-col="${esc(c.key)}" ${visible.includes(c.key) ? 'checked' : ''}> ${esc(c.label)}</label>`).join('')}
            </div>
          </div>

          <div class="table-wrap report-table-wrap">
            <table class="data" id="reportTable"><thead><tr>${report.columns.map((c) => `<th data-th="${esc(c.key)}" class="${visible.includes(c.key) ? '' : 'hidden-col'}">${esc(c.label)}</th>`).join('')}</tr></thead>
              <tbody>${report.rows.length ? report.rows.map((row) => `<tr>${report.columns.map((c) => `<td data-td="${esc(c.key)}" class="${visible.includes(c.key) ? '' : 'hidden-col'} ${isNumeric(row[c.key]) ? 'num' : ''}">${formatCell(row[c.key], c.key)}</td>`).join('')}</tr>`).join('')
                : `<tr><td colspan="${report.columns.length}">${emptyState('chart', 'Nenhum registro encontrado', 'Ajuste os filtros para gerar o relatório.')}</td></tr>`}</tbody>
            </table>
          </div>
          <div class="report-foot">
            <span class="small muted">${report.rows.length} linha(s) · ${report.columns.length} colunas disponíveis</span>
            <span class="chip">${icon('info', 12)} Relatórios nunca incluem equipamentos excluídos</span>
          </div>
        </div>
      </section>
    </div>`;

  const table = container.querySelector('#reportTable');
  const applyVisible = () => {
    const cols = report.columns.filter((c) => visible.includes(c.key));
    table.querySelectorAll('[data-th]').forEach((th) => th.classList.toggle('hidden-col', !visible.includes(th.dataset.th)));
    table.querySelectorAll('[data-td]').forEach((td) => td.classList.toggle('hidden-col', !visible.includes(td.dataset.td)));
    container.querySelectorAll('[data-col]').forEach((cb) => { cb.checked = visible.includes(cb.dataset.col); });
    return cols;
  };
  container.querySelectorAll('[data-col]').forEach((cb) => cb.addEventListener('change', () => {
    if (cb.checked) visible.push(cb.dataset.col); else visible = visible.filter((k) => k !== cb.dataset.col);
    applyVisible();
  }));
  container.querySelector('#colsAll').addEventListener('click', () => { visible = report.columns.map((c) => c.key); applyVisible(); });
  container.querySelector('#colsNone').addEventListener('click', () => { visible = []; applyVisible(); });

  container.querySelector('#reportFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = { key };
    for (const [k, v] of Object.entries(values)) if (v !== '') next[k] = v;
    ctx.navigate(`/reports${qs(next)}`);
  });

  const exportQs = (format) => qs({ ...filters, format, columns: visible.join(',') });
  container.querySelector('#reportXlsx')?.addEventListener('click', () => {
    if (!visible.length) { toast('Selecione ao menos uma coluna para exportar.', 'warning'); return; }
    download(`/api/reports/${key}/export${exportQs('xlsx')}`);
    toast('Exportação Excel iniciada.');
  });
  container.querySelector('#reportCsv')?.addEventListener('click', () => {
    if (!visible.length) { toast('Selecione ao menos uma coluna para exportar.', 'warning'); return; }
    download(`/api/reports/${key}/export${exportQs('csv')}`);
    toast('Exportação CSV iniciada.');
  });
  container.querySelector('#reportPrint')?.addEventListener('click', () => {
    const cols = report.columns.filter((c) => visible.includes(c.key));
    if (!cols.length) { toast('Selecione ao menos uma coluna para imprimir.', 'warning'); return; }
    const company = meta.settings?.company_name || 'Gestão de Ativos de TI';
    const logo = meta.settings?.company_logo ? `<img src="${esc(location.origin + meta.settings.company_logo)}" alt="">` : '';
    printHtml(report.title, `
      <div class="print-head">
        <div class="flex items-center gap-12">${logo}<div><h1>${esc(report.title)}</h1><div class="sub">${esc(company)} · ${esc(report.description)}</div></div></div>
        <div class="print-meta">Gerado em ${new Date().toLocaleString('pt-BR')}<br>${report.rows.length} registro(s)</div>
      </div>
      <table class="print-table"><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${report.rows.map((row) => `<tr>${cols.map((c) => `<td>${formatCell(row[c.key], c.key)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}">Nenhum registro.</td></tr>`}</tbody></table>`, 'reports');
  });
}

function isNumeric(v) {
  if (typeof v === 'number') return true;
  if (typeof v !== 'string' || !v.trim()) return false;
  return /^-?\d+(\.\d+)?$/.test(v);
}

function formatCell(value, key) {
  if (value === null || value === undefined || value === '') return '<span class="muted">—</span>';
  const raw = String(value);
  if (/(^|_)value$|cost/.test(key) && isNumeric(value)) return esc(fmtMoney(value));
  if (key === 'total' || key === 'available' || key === 'in_use' || key === 'maintenance' || key === 'awaiting_disposal' || key === 'discarded' || key === 'open') return esc(fmtNumber(value));
  return esc(raw);
}
