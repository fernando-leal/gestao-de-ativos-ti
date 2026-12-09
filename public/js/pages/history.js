import { api, qs } from '../api.js';
import {
  esc, icon, fmtDate, fmtDateTime, getMeta, emptyState, openModal, toast, field, serializeForm,
  paginationHtml, bindPagination, avatar, timeAgo, movementMeta,
} from '../ui.js';
import { movementLabel } from './movements.js';

function canWrite(ctx) { return ctx.can('audit', 'view'); }

const EVENT_META = {
  created: { label: 'Cadastro', tone: 'green', icon: 'plus' },
  edit: { label: 'Edição', tone: 'blue', icon: 'edit' },
  condition: { label: 'Condição', tone: 'amber', icon: 'activity' },
  attachment: { label: 'Anexo', tone: 'purple', icon: 'paperclip' },
  deleted: { label: 'Exclusão lógica', tone: 'red', icon: 'trash' },
  restored: { label: 'Restauração', tone: 'green', icon: 'refresh' },
  maintenance_open: { label: 'Manutenção aberta', tone: 'amber', icon: 'wrench' },
  maintenance_status: { label: 'Situação da manutenção', tone: 'amber', icon: 'wrench' },
  maintenance_close: { label: 'Manutenção concluída', tone: 'green', icon: 'checkCircle' },
  maintenance_unrepairable: { label: 'Sem reparo', tone: 'red', icon: 'ban' },
  disposal_request: { label: 'Descarte solicitado', tone: 'amber', icon: 'trash' },
  disposal_approved: { label: 'Descarte aprovado', tone: 'red', icon: 'checkCircle' },
  disposal_rejected: { label: 'Descarte rejeitado', tone: 'blue', icon: 'xCircle' },
};
const MOVEMENT_TONE = {
  entry: 'green', delivery: 'blue', return: 'amber', transfer: 'purple', transfer_department: 'purple',
  maintenance_send: 'amber', maintenance_return: 'green', loan: 'blue', loan_return: 'amber', disposal_send: 'red',
};

function eventMeta(type) {
  if (String(type).startsWith('movement:')) {
    const key = String(type).slice(9);
    return { label: movementLabel(key), tone: MOVEMENT_TONE[key] || 'blue', icon: 'activity', movement: true };
  }
  return EVENT_META[type] || { label: type, tone: 'gray', icon: 'history' };
}

/* =========================================================
   HISTÓRICO DO PATRIMÔNIO
   ========================================================= */
export async function renderHistory(container, ctx) {
  const query = { ...ctx.query };
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Number(query.pageSize) || 40);
  const data = await api.get(`/history${qs({ ...query, page, pageSize })}`);
  const meta = getMeta();
  const groups = {};
  for (const item of data.items) {
    const day = String(item.created_at || '').slice(0, 10);
    if (!groups[day]) groups[day] = [];
    groups[day].push(item);
  }
  const typeOptions = data.eventTypes.map((t) => ({ value: t.event_type, label: eventMeta(t.event_type).label, n: t.n }));

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Histórico e rastreabilidade</h1><p class="subtitle">Linha do tempo completa de cada equipamento: cadastro, movimentações, manutenções, descartes e alterações. Registro imutável com usuário e data.</p></div>
      <div class="page-actions">
        <a class="btn" href="#/audit">${icon('shield', 15)}<span>Log de auditoria</span></a>
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('history', 15)}</div></div><div><div class="stat-value">${data.total}</div><div class="stat-label">Eventos registrados</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('activity', 15)}</div></div><div><div class="stat-value">${typeOptions.filter((t) => String(t.value).startsWith('movement:')).reduce((s, t) => s + t.n, 0)}</div><div class="stat-label">Movimentações</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('wrench', 15)}</div></div><div><div class="stat-value">${typeOptions.filter((t) => String(t.value).startsWith('maintenance')).reduce((s, t) => s + t.n, 0)}</div><div class="stat-label">Eventos de manutenção</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon red">${icon('trash', 15)}</div></div><div><div class="stat-value">${typeOptions.filter((t) => String(t.value).startsWith('disposal')).reduce((s, t) => s + t.n, 0)}</div><div class="stat-label">Eventos de descarte</div></div></div>
    </div>

    <form class="filter-bar" id="historyFilter">
      <div class="filter-row">
        <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(query.q || '')}" placeholder="Pesquisar equipamento, código, título ou descrição..." style="padding-left:34px"></div>
        <div style="width:230px"><select name="event_type"><option value="">Todos os tipos de evento</option>${typeOptions.map((t) => `<option value="${esc(t.value)}" ${query.event_type === t.value ? 'selected' : ''}>${esc(t.label)} (${t.n})</option>`).join('')}</select></div>
        <div style="width:150px"><input type="date" name="from" value="${esc(query.from || '')}" title="A partir de"></div>
        <div style="width:150px"><input type="date" name="to" value="${esc(query.to || '')}" title="Até"></div>
        <button class="btn btn-primary" type="submit">${icon('filter', 15)} Filtrar</button>
        ${Object.keys(query).length ? `<a class="btn btn-ghost" href="#/history">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
    </form>

    <div class="table-card">
      <div class="card-pad" style="padding-bottom:0">
        <div class="flex items-center justify-between mb-8">
          <span class="small muted">${data.total} evento(s) · página ${data.page} de ${data.pages}</span>
          <span class="chip">${icon('lock', 12)} Registros não podem ser alterados</span>
        </div>
        ${data.items.length ? Object.entries(groups).map(([day, items]) => `<div class="history-day">
          <div class="history-day-label"><span>${esc(fmtDate(day))}</span><i></i></div>
          <div class="timeline">
            ${items.map((h) => {
              const ev = eventMeta(h.event_type);
              return `<div class="tl-item">
                <div class="tl-dot ${ev.tone}">${icon(ev.icon, 10)}</div>
                <div class="tl-title">${esc(h.title)} <span class="badge" style="margin-left:6px;color:var(--${ev.tone});background:var(--${ev.tone}-soft)">${esc(ev.label)}</span></div>
                <div class="tl-desc"><a href="#/equipment/${h.equipment_id}" style="font-weight:600">${esc(h.equipment_name)}</a> <span class="mono small muted">${esc(h.equipment_code)}</span>${h.description ? ` · ${esc(h.description)}` : ''}</div>
                <div class="tl-meta"><span class="u">${icon('user', 11)} ${esc(h.user_name || 'Sistema')}</span><span>·</span><span>${fmtDateTime(h.created_at)}</span><span>·</span><span>${timeAgo(h.created_at)}</span></div>
              </div>`;
            }).join('')}
          </div>
        </div>`).join('') : emptyState('history', 'Nenhum evento encontrado', 'Ajuste os filtros para consultar o histórico do patrimônio.')}
      </div>
      ${data.items.length ? paginationHtml(data.page, data.pages, data.total, pageSize) : ''}
    </div>`;

  container.querySelector('#historyFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = {};
    for (const [k, v] of Object.entries(values)) if (v !== '') next[k] = v;
    next.page = 1;
    ctx.navigate(`/history${qs(next)}`);
  });
  bindPagination(container, (p) => ctx.navigate(`/history${qs({ ...query, page: p })}`));
}

/* =========================================================
   AUDITORIA
   ========================================================= */
const ACTION_LABELS = {
  login: 'Login realizado', logout: 'Logout', login_falhou: 'Falha de login',
  cadastro: 'Cadastro criado', edicao: 'Edição', exclusao: 'Exclusão', exclusao_logica: 'Exclusão lógica',
  restauracao: 'Restauração', movimentacao: 'Movimentação', anexo: 'Anexo adicionado', remocao_anexo: 'Anexo removido',
  manutencao_aberta: 'Manutenção aberta', manutencao_edicao: 'Manutenção editada', manutencao_concluida: 'Manutenção concluída',
  descarte_solicitado: 'Descarte solicitado', descarte_aprovado: 'Descarte aprovado', descarte_rejeitado: 'Descarte rejeitado', descarte_edicao: 'Descarte editado',
  usuario_criado: 'Usuário criado', usuario_editado: 'Usuário editado', usuario_desativado: 'Usuário desativado',
  senha_alterada: 'Senha alterada', configuracao_alterada: 'Configuração alterada', logo_alterado: 'Logotipo alterado',
  categoria_criada: 'Categoria criada', categoria_editada: 'Categoria editada', categoria_removida: 'Categoria removida',
  inventario_iniciado: 'Inventário iniciado', inventario_encerrado: 'Inventário encerrado', inventario_removido: 'Inventário removido',
  dados_demo_removidos: 'Dados demo removidos', backup: 'Backup gerado',
};
const ACTION_TONE = {
  login_falhou: 'red', exclusao: 'red', exclusao_logica: 'red', descarte_aprovado: 'red', descarte_rejeitado: 'amber',
  login: 'green', logout: 'gray', cadastro: 'green', restauracao: 'green', usuario_criado: 'green',
  manutencao_concluida: 'green', backup: 'purple', dados_demo_removidos: 'red', configuracao_alterada: 'purple',
};

export async function renderAudit(container, ctx) {
  const query = { ...ctx.query };
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(200, Number(query.pageSize) || 40);
  const data = await api.get(`/audit${qs({ ...query, page, pageSize })}`);

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Log de auditoria</h1><p class="subtitle">Registro técnico de todas as ações realizadas no sistema, com usuário, entidade afetada, endereço IP e data/hora.</p></div>
      <div class="page-actions"><a class="btn" href="#/history">${icon('history', 15)}<span>Histórico do patrimônio</span></a></div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon blue">${icon('shield', 15)}</div></div><div><div class="stat-value">${data.total}</div><div class="stat-label">Ações registradas</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon purple">${icon('list', 15)}</div></div><div><div class="stat-value">${data.actions.length}</div><div class="stat-label">Tipos de ação distintos</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon green">${icon('userCheck', 15)}</div></div><div><div class="stat-value">${new Set(data.items.map((i) => i.user_id).filter(Boolean)).size}</div><div class="stat-label">Usuários nesta página</div></div></div>
      <div class="stat-card compact"><div class="stat-top"><div class="stat-icon amber">${icon('clock', 15)}</div></div><div><div class="stat-value">${data.items[0] ? timeAgo(data.items[0].created_at) : '—'}</div><div class="stat-label">Última ação</div></div></div>
    </div>

    <form class="filter-bar" id="auditFilter">
      <div class="filter-row">
        <div class="grow input-with-icon">${icon('search', 16)}<input type="search" name="q" value="${esc(query.q || '')}" placeholder="Pesquisar usuário, ação, detalhe ou entidade..." style="padding-left:34px"></div>
        <div style="width:230px"><select name="action"><option value="">Todas as ações</option>${data.actions.map((a) => `<option value="${esc(a)}" ${query.action === a ? 'selected' : ''}>${esc(ACTION_LABELS[a] || a)}</option>`).join('')}</select></div>
        <div style="width:190px"><select name="entity_type"><option value="">Todas as entidades</option>${['equipment', 'movement', 'maintenance', 'disposal', 'user', 'settings', 'category', 'inventory', 'system'].map((e) => `<option value="${e}" ${query.entity_type === e ? 'selected' : ''}>${e}</option>`).join('')}</select></div>
        <div style="width:140px"><input type="date" name="from" value="${esc(query.from || '')}"></div>
        <div style="width:140px"><input type="date" name="to" value="${esc(query.to || '')}"></div>
        <button class="btn btn-primary" type="submit">${icon('filter', 15)} Filtrar</button>
        ${Object.keys(query).length ? `<a class="btn btn-ghost" href="#/audit">${icon('filterX', 15)} Limpar</a>` : ''}
      </div>
    </form>

    <div class="table-card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Data / hora</th><th>Usuário</th><th>Ação</th><th>Resultado</th><th>Entidade</th><th>Detalhes</th><th>IP</th></tr></thead>
        <tbody>${data.items.length ? data.items.map((a) => {
          const tone = ACTION_TONE[a.action] || 'blue';
          return `<tr>
            <td class="small nowrap">${fmtDateTime(a.created_at)}<span class="cell-sub">${timeAgo(a.created_at)}</span></td>
            <td class="small"><div class="flex items-center gap-6">${avatar(a.user_name || 'Sistema', 'sm')}<div><div style="font-weight:600">${esc(a.user_name || 'Sistema')}</div>${a.user_role ? `<span class="cell-sub">${esc(a.user_role)}</span>` : ''}</div></div></td>
            <td><span class="badge" style="color:var(--${tone});background:var(--${tone}-soft)"><span class="dot"></span>${esc(ACTION_LABELS[a.action] || a.action)}</span></td>
            <td>${a.result === 'success' ? 'Sucesso' : a.result === 'failure' ? 'Falha' : '—'}</td>
            <td class="small">${a.entity_type ? `<span class="chip">${esc(a.entity_type)}${a.entity_id ? ` #${a.entity_id}` : ''}</span>` : '<span class="muted">—</span>'}</td>
            <td class="small" style="max-width:380px">${esc(a.details || '—')}</td>
            <td class="small mono muted">${esc(a.ip || '—')}</td>
          </tr>`;
        }).join('') : `<tr><td colspan="7">${emptyState('shield', 'Nenhuma ação registrada', 'Ajuste os filtros para consultar o log de auditoria.')}</td></tr>`}</tbody>
      </table></div>
      ${data.items.length ? paginationHtml(data.page, data.pages, data.total, pageSize) : ''}
    </div>`;

  container.querySelector('#auditFilter').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = serializeForm(e.target);
    const next = {};
    for (const [k, v] of Object.entries(values)) if (v !== '') next[k] = v;
    next.page = 1;
    ctx.navigate(`/audit${qs(next)}`);
  });
  bindPagination(container, (p) => ctx.navigate(`/audit${qs({ ...query, page: p })}`));
}
