import { api } from '../api.js';
import {
  esc, icon, fmtMoney, fmtDateTime, timeAgo, renderChart, emptyState, getMeta,
  statusMeta, conditionMeta, iconForCategory, avatar, fmtNumber, statusBadge, conditionBadge,
} from '../ui.js';

const PALETTE = ['#2563eb', '#0ea5e9', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#8b5cf6', '#ec4899', '#64748b'];

function statCard({ label, value, iconName, tone = '', foot = '', href = null, accent = '' }) {
  const inner = `
    <div class="stat-top"><div class="stat-icon ${tone}">${icon(iconName, 19)}</div></div>
    <div><div class="stat-value">${fmtNumber(value)}</div><div class="stat-label">${esc(label)}</div></div>
    ${foot ? `<div class="stat-foot">${foot}</div>` : ''}`;
  if (href) return `<a class="stat-card ${accent}" href="${href}" style="text-decoration:none">${inner}</a>`;
  return `<div class="stat-card ${accent}">${inner}</div>`;
}

function compactCard({ label, value, iconName, tone = '', accent = '', href = null }) {
  const inner = `<div class="stat-top"><div class="stat-icon ${tone}">${icon(iconName, 15)}</div></div>
    <div><div class="stat-value">${fmtNumber(value)}</div><div class="stat-label">${esc(label)}</div></div>`;
  return href ? `<a class="stat-card compact ${accent}" href="${href}" style="text-decoration:none">${inner}</a>` : `<div class="stat-card compact ${accent}">${inner}</div>`;
}

function alertPanel(data) {
  const a = data.alerts;
  const tabs = [
    {
      key: 'maintenance', label: 'Manutenção', count: a.maintenanceCount, icon: 'wrench', color: 'amber',
      items: a.maintenance.map((m) => ({
        href: `#/maintenance?q=${encodeURIComponent(m.code)}`,
        title: `${m.code} · ${m.name}`,
        sub: `${m.defect.slice(0, 70)}${m.defect.length > 70 ? '…' : ''}`,
        right: `${m.days_open}d em aberto`,
      })),
    },
    {
      key: 'noLocation', label: 'Sem local', count: a.noLocationCount, icon: 'mapPin', color: 'amber',
      items: a.noLocation.map((e) => ({ href: `#/equipment/${e.id}`, title: `${e.code} · ${e.name}`, sub: 'Defina uma sala para este equipamento', right: 'Sem localização' })),
    },
    {
      key: 'noResponsible', label: 'Sem responsável', count: a.noResponsibleCount, icon: 'user', color: 'blue',
      items: a.noResponsible.map((e) => ({ href: `#/equipment/${e.id}`, title: `${e.code} · ${e.name}`, sub: statusMeta(e.status).label, right: 'Sem responsável' })),
    },
    {
      key: 'awaitingDisposal', label: 'Descarte', count: a.awaitingDisposalCount, icon: 'trash', color: 'red',
      items: a.awaitingDisposal.map((e) => ({ href: `#/disposals`, title: `${e.code} · ${e.name}`, sub: e.reason || 'Solicitação de descarte pendente', right: 'Aguardando aprovação' })),
    },
    {
      key: 'stale', label: 'Parados', count: a.staleCount, icon: 'clock', color: 'blue',
      items: a.stale.map((e) => ({ href: `#/equipment/${e.id}`, title: `${e.code} · ${e.name}`, sub: `${e.room_name || 'Sem localização'} · ${e.category_name || ''}`, right: `${e.days_idle} dias parado` })),
    },
  ];
  const renderItems = (tab) => {
    if (!tab.items.length) return `<div class="alert-empty">${icon('checkCircle', 26)}<div>Nenhuma pendência nesta categoria.</div></div>`;
    return tab.items.map((it) => `<a class="alert-item" href="${it.href}">
      <div class="ai-icon ${tab.color}">${icon(tab.icon, 16)}</div>
      <div class="ai-body"><div class="ai-title">${esc(it.title)}</div><div class="ai-sub">${esc(it.sub)}</div></div>
      <div class="ai-right">${esc(it.right)}</div></a>`).join('');
  };
  return `<div class="alert-card">
    <div class="alert-head"><h3>Alertas e pendências</h3><a class="small" href="#/dashboard">Atualizar</a></div>
    <div class="alert-tabs">${tabs.map((t, i) => `<button class="alert-tab ${i === 0 ? 'active' : ''}" data-alert-tab="${t.key}">${esc(t.label)}<span class="n">${t.count}</span></button>`).join('')}</div>
    <div class="alert-list" id="alertList">${renderItems(tabs[0])}</div>
    <div class="alert-footer"><a class="small" href="#/reports">Gerar relatório de pendências ${icon('arrowRight', 12)}</a></div>
  </div>`;
}

export async function renderDashboard(container, ctx) {
  const data = await api.get('/dashboard');
  const c = data.cards;
  const a = data.alerts;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = (ctx.user?.name || '').split(' ')[0];
  const meta = getMeta();

  container.innerHTML = `
    <div class="hero">
      <div>
        <div class="hero-kicker">Painel de controle · ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <h1>${greeting}, ${esc(firstName)}.</h1>
        <p>${c.total} equipamentos sob gestão · ${c.available} disponíveis · ${c.maintenance} em manutenção · ${fmtMoney(c.total_value)} em patrimônio.${a.staleCount ? ` ${a.staleCount} equipamento(s) parados há mais de ${a.staleDays} dias.` : ''}</p>
      </div>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#/equipment/new">${icon('plus', 16)} Cadastrar equipamento</a>
        <a class="btn" href="#/movements?new=1">${icon('activity', 16)} Movimentar</a>
        <a class="btn" href="#/stock?status=available">${icon('search', 16)} Consultar estoque</a>
      </div>
    </div>

    <div class="stat-grid">
      ${statCard({ label: 'Total de equipamentos', value: c.total, iconName: 'package', foot: `<span>${c.discarded} descartado(s) · ${c.borrowed} emprestado(s)</span>`, href: '#/equipment' })}
      ${statCard({ label: 'Disponíveis para uso', value: c.available, iconName: 'checkCircle', tone: 'green', accent: 'accent-green', foot: `<span style="color:var(--green)">${c.storage} armazenados em estoque</span>`, href: '#/stock?status=available' })}
      ${statCard({ label: 'Em uso', value: c.in_use, iconName: 'userCheck', tone: 'blue', accent: 'accent-blue', foot: `<span>${c.collaborators} colaboradores cadastrados</span>`, href: '#/stock?status=in_use' })}
      ${statCard({ label: 'Armazenados em estoque', value: c.storage, iconName: 'warehouse', tone: 'purple', accent: 'accent-purple', foot: `<span>${c.rooms} salas cadastradas</span>`, href: '#/stock?storage=1' })}
    </div>
    <div class="stat-grid compact">
      ${compactCard({ label: 'Emprestados', value: c.borrowed, iconName: 'share', tone: 'purple', href: '#/stock?status=borrowed' })}
      ${compactCard({ label: 'Em manutenção', value: c.maintenance, iconName: 'wrench', tone: 'amber', accent: 'accent-amber', href: '#/stock?status=maintenance' })}
      ${compactCard({ label: 'Aguardando descarte', value: c.awaiting_disposal, iconName: 'trash', tone: 'red', accent: 'accent-red', href: '#/stock?awaiting_disposal=1' })}
      ${compactCard({ label: 'Descartados', value: c.discarded, iconName: 'archive', tone: 'gray', href: '#/stock?status=discarded' })}
      ${compactCard({ label: 'Equipamentos novos', value: c.new_count, iconName: 'sparkles', tone: 'green', accent: 'accent-green' })}
      ${compactCard({ label: 'Boas condições', value: c.good_count, iconName: 'shieldCheck', tone: 'green', accent: 'accent-green' })}
      ${compactCard({ label: 'Condições ruins', value: c.bad_count, iconName: 'alertTriangle', tone: 'red', accent: 'accent-red' })}
    </div>

    <div class="chart-grid">
      <div class="chart-card">
        <div class="chart-head"><div><div class="chart-title">Equipamentos por categoria</div><div class="chart-sub">Distribuição de todo o patrimônio de TI</div></div><span class="chip">${icon('package', 13)} ${c.total} itens</span></div>
        <div class="chart-wrap"><canvas id="chartCategory"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><div class="chart-title">Equipamentos por condição</div><div class="chart-sub">Estado de conservação física</div></div><span class="chip">${icon('shieldCheck', 13)} ${c.good_count} em boas condições</span></div>
        <div class="chart-wrap"><canvas id="chartCondition"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><div class="chart-title">Situação dos equipamentos</div><div class="chart-sub">Condição operacional atual</div></div><span class="chip">${icon('activity', 13)} ${c.maintenance + c.awaiting_disposal} em atenção</span></div>
        <div class="chart-wrap"><canvas id="chartStatus"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><div class="chart-title">Equipamentos por localização</div><div class="chart-sub">Quantidade por sala ou setor</div></div><a class="small" href="#/map">Mapa visual ${icon('arrowRight', 12)}</a></div>
        <div class="chart-wrap"><canvas id="chartRoom"></canvas></div>
      </div>
      <div class="chart-card span-2">
        <div class="chart-head"><div><div class="chart-title">Categoria × disponibilidade</div><div class="chart-sub">Identifique as categorias com mais equipamentos parados</div></div><a class="small" href="#/stock?status=available">Ver disponíveis ${icon('arrowRight', 12)}</a></div>
        <div class="chart-wrap tall"><canvas id="chartAvailability"></canvas></div>
      </div>
    </div>

    <div class="dash-columns">
      <div>
        ${alertPanel(data)}
      </div>
      <div class="flex-col gap-16">
        <div class="alert-card">
          <div class="alert-head"><h3>Últimos equipamentos cadastrados</h3><a class="small" href="#/equipment?sort=created_at&dir=desc">Ver todos</a></div>
          <div class="alert-list">
            ${a.recent.length ? a.recent.map((e) => `<a class="alert-item" href="#/equipment/${e.id}">
              <div class="ai-icon blue">${icon(iconForCategory(e.category_name), 16)}</div>
              <div class="ai-body"><div class="ai-title">${esc(e.name)} ${e.is_demo ? '<span class="demo-tag">Demo</span>' : ''}</div><div class="ai-sub">${esc(e.code)} · ${esc(e.room_name || 'Sem localização')}</div></div>
              <div class="ai-right">${statusBadge(e.status)}</div></a>`).join('') : `<div class="alert-empty">Nenhum equipamento cadastrado.</div>`}
          </div>
        </div>
        <div class="alert-card">
          <div class="alert-head"><h3>Últimas movimentações</h3><a class="small" href="#/movements">Ver todas</a></div>
          <div class="alert-list">
            ${a.recentMovements.length ? a.recentMovements.map((m) => `<a class="alert-item" href="#/equipment/${m.equipment_id}">
              <div class="ai-icon">${icon('activity', 16)}</div>
              <div class="ai-body"><div class="ai-title">${esc(eqLabel(m.type))} · ${esc(m.equipment_code)}</div><div class="ai-sub">${esc(m.equipment_name)}${m.to_collaborator_name ? ` → ${esc(m.to_collaborator_name)}` : ''}${m.to_room_name ? ` → ${esc(m.to_room_name)}` : ''}</div></div>
              <div class="ai-right">${esc(timeAgo(m.occurred_at))}<br><span class="tiny">${esc(m.user_name || '')}</span></div></a>`).join('') : `<div class="alert-empty">Nenhuma movimentação registrada.</div>`}
          </div>
        </div>
      </div>
    </div>`;

  // Gráfico de categorias
  const catLabels = data.byCategory.map((c2) => c2.name);
  const catValues = data.byCategory.map((c2) => c2.count);
  const catColors = catLabels.map((_, i) => PALETTE[i % PALETTE.length]);
  renderChart('chartCategory', {
    type: 'bar',
    data: { labels: catLabels, datasets: [{ data: catValues, backgroundColor: catColors, borderRadius: 6, maxBarThickness: 34 }] },
    options: {
      plugins: { legend: { display: false } },
      onClick: (evt, elements) => {
        if (elements.length) {
          const idx = elements[0].index;
          ctx.navigate(`/equipment?category_id=${data.byCategory[idx].id}`);
        }
      },
    },
  });

  // Condição
  const condOrder = (meta.conditions || []).map((x) => x.key);
  const condData = condOrder.map((key) => data.byCondition.find((x) => x.key === key)?.count || 0);
  renderChart('chartCondition', {
    type: 'doughnut',
    data: {
      labels: condOrder.map((k) => conditionMeta(k).label),
      datasets: [{ data: condData, backgroundColor: condOrder.map((k) => conditionMeta(k).color), borderWidth: 2, borderColor: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff', hoverOffset: 6 }],
    },
    options: { cutout: '62%', plugins: { legend: { position: 'right' } } },
  });

  // Situação
  const statusOrder = (meta.statuses || []).map((x) => x.key);
  const statusData = statusOrder.map((key) => data.byStatus.find((x) => x.key === key)?.count || 0);
  renderChart('chartStatus', {
    type: 'doughnut',
    data: {
      labels: statusOrder.map((k) => statusMeta(k).label),
      datasets: [{ data: statusData, backgroundColor: statusOrder.map((k) => statusMeta(k).color), borderWidth: 2, borderColor: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff', hoverOffset: 6 }],
    },
    options: { cutout: '62%', plugins: { legend: { position: 'right' } } },
  });

  // Localização
  const rooms = [...data.byRoom].filter((r) => r.name !== 'Sem localização');
  const noLoc = data.byRoom.find((r) => r.name === 'Sem localização');
  const roomRows = rooms.slice(0, 9);
  if (rooms.length > 9) {
    const rest = rooms.slice(9).reduce((s, r) => s + r.count, 0);
    roomRows.push({ name: 'Outras salas', count: rest });
  }
  if (noLoc) roomRows.push(noLoc);
  renderChart('chartRoom', {
    type: 'bar',
    data: {
      labels: roomRows.map((r) => r.name),
      datasets: [{ data: roomRows.map((r) => r.count), backgroundColor: roomRows.map((r) => r.name === 'Sem localização' ? '#dc2626' : '#2563eb'), borderRadius: 5, maxBarThickness: 18 }],
    },
    options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false } } } },
  });

  // Categoria x disponibilidade
  renderChart('chartAvailability', {
    type: 'bar',
    data: {
      labels: data.categoryAvailability.map((x) => x.name),
      datasets: [
        { label: 'Disponíveis', data: data.categoryAvailability.map((x) => x.available), backgroundColor: '#22c55e', borderRadius: 5, maxBarThickness: 38 },
        { label: 'Não disponíveis', data: data.categoryAvailability.map((x) => x.unavailable), backgroundColor: '#94a3b8', borderRadius: 5, maxBarThickness: 38 },
      ],
    },
    options: {
      plugins: { legend: { position: 'bottom' } },
      scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } },
    },
  });

  // Abas de alertas
  const tabs = container.querySelectorAll('[data-alert-tab]');
  const list = document.getElementById('alertList');
  const tabMap = buildAlertTabs(data);
  tabs.forEach((btn) => btn.addEventListener('click', () => {
    tabs.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = tabMap.find((t) => t.key === btn.dataset.alertTab);
    list.innerHTML = tab && tab.items.length
      ? tab.items.map((it) => `<a class="alert-item" href="${it.href}"><div class="ai-icon ${tab.color}">${icon(tab.icon, 16)}</div><div class="ai-body"><div class="ai-title">${esc(it.title)}</div><div class="ai-sub">${esc(it.sub)}</div></div><div class="ai-right">${esc(it.right)}</div></a>`).join('')
      : `<div class="alert-empty">${icon('checkCircle', 26)}<div>Nenhuma pendência nesta categoria.</div></div>`;
  }));
}

function eqLabel(type) {
  const map = {
    entry: 'Entrada', delivery: 'Entrega', return: 'Devolução', transfer: 'Transferência', transfer_department: 'Transferência',
    maintenance_send: 'Envio p/ manutenção', maintenance_return: 'Retorno de manutenção', loan: 'Empréstimo',
    loan_return: 'Devolução', disposal_send: 'Encaminhado p/ descarte',
  };
  return map[type] || type;
}

function buildAlertTabs(data) {
  const a = data.alerts;
  return [
    { key: 'maintenance', label: 'Manutenção', count: a.maintenanceCount, icon: 'wrench', color: 'amber', items: a.maintenance.map((m) => ({ href: `#/equipment/${m.equipment_id}`, title: `${m.code} · ${m.name}`, sub: m.defect, right: `${m.days_open}d em aberto` })) },
    { key: 'noLocation', label: 'Sem local', count: a.noLocationCount, icon: 'mapPin', color: 'amber', items: a.noLocation.map((e) => ({ href: `#/equipment/${e.id}`, title: `${e.code} · ${e.name}`, sub: 'Defina uma sala para este equipamento', right: statusMeta(e.status).label })) },
    { key: 'noResponsible', label: 'Sem responsável', count: a.noResponsibleCount, icon: 'user', color: 'blue', items: a.noResponsible.map((e) => ({ href: `#/equipment/${e.id}`, title: `${e.code} · ${e.name}`, sub: statusMeta(e.status).label, right: 'Sem responsável' })) },
    { key: 'awaitingDisposal', label: 'Descarte', count: a.awaitingDisposalCount, icon: 'trash', color: 'red', items: a.awaitingDisposal.map((e) => ({ href: '#/disposals', title: `${e.code} · ${e.name}`, sub: e.reason || 'Solicitação de descarte pendente', right: 'Aguardando aprovação' })) },
    { key: 'stale', label: 'Parados', count: a.staleCount, icon: 'clock', color: 'blue', items: a.stale.map((e) => ({ href: `#/equipment/${e.id}`, title: `${e.code} · ${e.name}`, sub: `${e.room_name || 'Sem localização'} · ${e.category_name || ''}`, right: `${e.days_idle} dias parado` })) },
  ];
}
