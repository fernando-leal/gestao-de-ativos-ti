'use strict';
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const { DATA_DIR, nowIso } = require('./lib');
const { db, getSetting } = require('./db');
const { decryptSecret } = require('./security');

const OUTBOX_DIR = path.join(DATA_DIR, 'mail-outbox');
fs.mkdirSync(OUTBOX_DIR, { recursive: true });

function mailConfig() {
  return {
    transport: getSetting('mail_transport', 'smtp') || 'smtp',
    host: getSetting('smtp_host', '') || process.env.SMTP_HOST || '',
    port: Number(getSetting('smtp_port', '587') || process.env.SMTP_PORT || 587),
    security: getSetting('smtp_secure', 'starttls') || 'starttls',
    user: getSetting('smtp_user', '') || process.env.SMTP_USER || '',
    pass: decryptSecret(getSetting('smtp_pass_enc', '')) || process.env.SMTP_PASS || '',
    fromEmail: getSetting('mail_from_email', '') || process.env.MAIL_FROM || '',
    fromName: getSetting('mail_from_name', 'Gestão de Ativos de TI') || 'Gestão de Ativos de TI',
    replyTo: getSetting('mail_reply_to', '') || '',
    company: getSetting('company_name', 'Gestão de Ativos de TI') || 'Gestão de Ativos de TI',
    appUrl: (getSetting('app_url', 'http://localhost:3000') || 'http://localhost:3000').replace(/\/+$/, ''),
    supportEmail: getSetting('support_email', '') || '',
    supportPhone: getSetting('support_phone', '') || '',
  };
}

function logEmail({ to, subject, template, status, error, userId }) {
  try {
    db.prepare(`INSERT INTO email_log (to_email, subject, template, status, error, user_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(to, subject || null, template || null, status, error || null, userId || null, nowIso());
  } catch { /* não interrompe o fluxo */ }
}

function layout({ title, intro, body, cta, ctaUrl, footerNote, cfg }) {
  const support = [cfg.supportEmail, cfg.supportPhone].filter(Boolean).join(' · ') || 'suporte da sua empresa';
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:28px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,.08)">
<tr><td style="background:#1d4ed8;padding:22px 28px;color:#ffffff">
<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.8">Gestão de Ativos de TI</div>
<div style="font-size:20px;font-weight:700;margin-top:4px">${escapeHtml(cfg.company)}</div>
</td></tr>
<tr><td style="padding:30px 28px 8px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a">${escapeHtml(title)}</h1>
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155">${intro}</p>
${body || ''}
${cta && ctaUrl ? `<div style="margin:26px 0"><a href="${escapeAttr(ctaUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:13px 22px;border-radius:9px">${escapeHtml(cta)}</a></div>
<p style="margin:0 0 8px;font-size:12px;color:#64748b">Se o botão não funcionar, copie e cole este endereço no navegador:</p>
<p style="margin:0 0 18px;font-size:12px;color:#1d4ed8;word-break:break-all">${escapeHtml(ctaUrl)}</p>` : ''}
${footerNote ? `<div style="margin-top:18px;padding:13px 15px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;font-size:12.5px;line-height:1.6;color:#475569">${footerNote}</div>` : ''}
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid #e2e8f0;font-size:11.5px;line-height:1.6;color:#94a3b8">
Este é um e-mail automático do Sistema de Gestão de Ativos de TI. Não responda a esta mensagem.<br>
Suporte: ${escapeHtml(support)}
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(value) { return escapeHtml(value); }

function buildTemplate(template, { user, link, expiresText, cfg }) {
  const name = user?.name || 'Usuário';
  const company = cfg.company;
  const base = { cfg, title: '', intro: '', body: '', cta: '', ctaUrl: link, footerNote: '' };

  if (template === 'invite') {
    return {
      subject: 'Convite para acesso ao Sistema de Gestão de Ativos de TI',
      ...base,
      title: `Olá, ${name}!`,
      intro: `Sua conta no sistema de Gestão de Ativos de TI da <strong>${escapeHtml(company)}</strong> foi criada. Para começar a usar, confirme seu e-mail e defina sua senha pessoal.`,
      body: `<p style="margin:0 0 6px;font-size:14px;line-height:1.65;color:#334155">O link abaixo é individual, de uso único e válido por <strong>${escapeHtml(expiresText)}</strong>.</p>`,
      cta: 'Ativar minha conta',
      footerNote: 'Se você não reconhece este convite, ignore este e-mail ou entre em contato com o suporte. Sua senha nunca é enviada por e-mail.',
    };
  }
  if (template === 'reset') {
    return {
      subject: 'Redefinição de senha — Gestão de Ativos de TI',
      ...base,
      title: 'Redefinição de senha',
      intro: `Recebemos uma solicitação para redefinir a senha da conta <strong>${escapeHtml(user?.email || '')}</strong>.`,
      body: `<p style="margin:0 0 6px;font-size:14px;line-height:1.65;color:#334155">O link é de uso único e expira em <strong>${escapeHtml(expiresText)}</strong>. Se você não solicitou, nenhuma alteração será feita.</p>`,
      cta: 'Criar nova senha',
      footerNote: 'Por segurança, não compartilhe este link. Após a redefinição, todas as sessões anteriores serão encerradas.',
    };
  }
  if (template === 'password_changed') {
    return {
      subject: 'Sua senha foi alterada — Gestão de Ativos de TI',
      ...base,
      title: 'Senha alterada com sucesso',
      intro: `Olá, ${escapeHtml(name)}. A senha da sua conta foi alterada em ${new Date().toLocaleString('pt-BR')}.`,
      body: `<p style="margin:0 0 6px;font-size:14px;line-height:1.65;color:#334155">Se não foi você quem alterou, entre em contato imediatamente com o suporte e solicite o bloqueio da conta.</p>`,
      footerNote: 'Esta é uma confirmação de segurança. Sua nova senha não é enviada por e-mail.',
    };
  }
  if (template === 'activated') {
    return {
      ...base,
      subject: 'Conta ativada — Gestão de Ativos de TI',
      title: 'Conta ativada com sucesso',
      intro: `Olá, ${escapeHtml(name)}. Sua conta está pronta para acessar o sistema.`,
    };
  }
  if (template === 'blocked') {
    return {
      subject: 'Sua conta foi bloqueada — Gestão de Ativos de TI',
      ...base,
      title: 'Conta bloqueada',
      intro: `Olá, ${escapeHtml(name)}. O acesso da sua conta ao sistema de Gestão de Ativos de TI foi bloqueado por um administrador.`,
      body: `<p style="margin:0 0 6px;font-size:14px;line-height:1.65;color:#334155">Se você acredita que isso foi um engano, entre em contato com o suporte para solicitar a reativação.</p>`,
      footerNote: 'O histórico de atividades e as movimentações de equipamentos realizadas pela conta são preservados.',
    };
  }
  return {
    subject: 'Notificação — Gestão de Ativos de TI',
    ...base,
    title: 'Notificação do sistema',
    intro: `Olá, ${escapeHtml(name)}.`,
    body: `<p style="margin:0 0 6px;font-size:14px;line-height:1.65;color:#334155">${escapeHtml(user?.message || 'Há uma nova atualização no sistema.')}</p>`,
  };
}

async function sendMail({ to, subject, html, text, template, userId }) {
  const cfg = mailConfig();
  if (!to) throw new Error('Destinatário de e-mail não informado.');
  if (cfg.transport === 'file') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(OUTBOX_DIR, `${stamp}-${Math.random().toString(36).slice(2, 8)}.html`);
    fs.writeFileSync(file, html, { encoding: 'utf8', mode: 0o600 });
    fs.writeFileSync(file.replace(/\.html$/, '.json'), JSON.stringify({ to, subject, template, createdAt: nowIso() }, null, 2), { mode: 0o600 });
    logEmail({ to, subject, template, status: 'file', userId });
    return { ok: true, mode: 'file', file };
  }

  const transportOptions = {
    host: cfg.host,
    port: cfg.port,
    secure: cfg.security === 'ssl',
    requireTLS: cfg.security === 'starttls',
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    tls: { minVersion: 'TLSv1.2' },
  };
  if (cfg.user) transportOptions.auth = { user: cfg.user, pass: cfg.pass };

  const transporter = nodemailer.createTransport(transportOptions);
  try {
    if (!cfg.host || !cfg.fromEmail) throw new Error('Configure o servidor SMTP e o e-mail remetente.');
    const message = {
      from: `"${cfg.fromName.replace(/"/g, '')}" <${cfg.fromEmail}>`,
      to,
      replyTo: cfg.replyTo || undefined,
      subject,
      html,
      text: text || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    };
    let info;
    try {
      info = await transporter.sendMail(message);
    } catch (err) {
      if (!['ECONNECTION', 'EDNS'].includes(err.code)) throw err;
      logEmail({ to, subject, template, status: 'failed', error: `Nova tentativa: ${err.code}`, userId });
      info = await transporter.sendMail(message);
    }
    logEmail({ to, subject, template, status: 'sent', userId });
    return { ok: true, mode: 'smtp', messageId: info.messageId };
  } catch (err) {
    logEmail({ to, subject, template, status: 'failed', error: err.message, userId });
    const e = new Error(`Não foi possível enviar o e-mail: ${err.message}`);
    e.status = 502;
    throw e;
  }
}

async function sendTemplate(template, { to, user, link, expiresText, userId }) {
  const cfg = mailConfig();
  const built = buildTemplate(template, { user, link, expiresText, cfg });
  const html = layout(built);
  return sendMail({ to, subject: built.subject, html, template, userId });
}

module.exports = { mailConfig, sendMail, sendTemplate };
