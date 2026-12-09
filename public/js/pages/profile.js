import { api } from '../api.js';
import {
  esc, icon, avatar, fmtDateTime, toast, field, serializeForm, showFormErrors,
} from '../ui.js';

const STATUS_LABELS = {
  active: { label: 'Ativa', cls: 'green' },
  pending: { label: 'Aguardando ativação', cls: 'amber' },
  blocked: { label: 'Bloqueada', cls: 'red' },
  inactive: { label: 'Inativa', cls: 'muted' },
};

export async function renderProfile(container, ctx) {
  const data = await api.get('/auth/profile');
  const u = data.user;
  const status = STATUS_LABELS[u.status] || STATUS_LABELS.active;

  container.innerHTML = `
    <div class="page-grid profile-grid">
      <section class="card">
        <div class="card-head">
          <div><h2>Meu perfil</h2><p class="muted small">Dados da sua conta de acesso</p></div>
        </div>
        <div class="card-pad">
          <div class="profile-head">
            ${avatar(u.name, 'lg')}
            <div>
              <h2>${esc(u.name)}</h2>
              <div class="muted small">${esc(u.email)}</div>
              <div class="flex gap-8 mt-8" style="flex-wrap:wrap">
                <span class="badge blue">${esc(u.role_name || u.role)}</span>
                <span class="badge ${status.cls}">${esc(status.label)}</span>
              </div>
            </div>
          </div>
          <div class="info-grid mt-20">
            <div class="info-item"><div class="k">Departamento</div><div class="v">${esc(u.department_name || 'Não informado')}</div></div>
            <div class="info-item"><div class="k">Setor</div><div class="v">${esc(u.sector || 'Não informado')}</div></div>
            <div class="info-item"><div class="k">Cargo</div><div class="v">${esc(u.position || 'Não informado')}</div></div>
            <div class="info-item"><div class="k">Telefone</div><div class="v">${esc(u.phone || 'Não informado')}</div></div>
            <div class="info-item"><div class="k">Conta criada em</div><div class="v">${esc(fmtDateTime(u.created_at))}</div></div>
            <div class="info-item"><div class="k">Último acesso</div><div class="v">${esc(fmtDateTime(u.last_login))}</div></div>
            <div class="info-item"><div class="k">Última troca de senha</div><div class="v">${esc(fmtDateTime(u.password_changed_at))}</div></div>
            <div class="info-item"><div class="k">E-mail confirmado em</div><div class="v">${esc(fmtDateTime(u.email_verified_at))}</div></div>
          </div>
          <div class="alert-box info mt-20">${icon('shieldCheck', 17)}<div>Seu perfil de acesso e suas permissões são definidos pelo administrador e não podem ser alterados por você.</div></div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Dados pessoais</h2><p class="muted small">Mantenha seu contato atualizado</p></div></div>
        <div class="card-pad">
          <form id="profileForm" novalidate>
            ${field({ name: 'name', label: 'Nome completo', value: u.name, required: true, max: 150 })}
            <div class="field"><label>E-mail corporativo</label><input value="${esc(u.email)}" disabled /><span class="hint">O e-mail corporativo só pode ser alterado pelo administrador.</span></div>
            ${field({ name: 'phone', label: 'Telefone / ramal', value: u.phone || '', placeholder: '(11) 99999-0000' })}
            <div class="flex gap-8 mt-16">
              <button type="submit" class="btn btn-primary">${icon('check', 15)} Salvar alterações</button>
              <button type="button" class="btn" id="changePwBtn">${icon('key', 15)} Alterar senha</button>
            </div>
          </form>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Atividade recente</h2><p class="muted small">Últimos registros da sua conta</p></div></div>
        <div class="card-pad">
          ${data.activity.length ? `<div class="timeline">${data.activity.map((a) => `
            <div class="timeline-item">
              <div class="ti-dot"></div>
              <div class="ti-body"><div class="ti-title">${esc(a.action)}</div><div class="ti-sub">${esc(a.details || '')}</div><div class="ti-time">${esc(fmtDateTime(a.created_at))}</div></div>
            </div>`).join('')}</div>` : `<div class="empty-state small"><p>Nenhuma atividade registrada.</p></div>`}
        </div>
      </section>
    </div>`;

  const form = container.querySelector('#profileForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await api.put('/auth/profile', serializeForm(form));
      toast(res.message);
      ctx.user.name = res.user.name;
      ctx.user.phone = res.user.phone;
      await renderProfile(container, ctx);
    } catch (err) {
      if (!showFormErrors(form, err)) toast(err.message, 'error');
      btn.disabled = false;
    }
  });

  container.querySelector('#changePwBtn').addEventListener('click', ctx.changePassword);
}
