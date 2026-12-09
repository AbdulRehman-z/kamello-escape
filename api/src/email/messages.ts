import type { Email } from "./mailer";

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);

const formatDate = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: "America/Nassau", dateStyle: "long", timeStyle: "short" });

export function invitationEmail(to: string, name: string, url: string, expiresAt: Date): Email {
  const expires = formatDate(expiresAt);
  return {
    to,
    subject: "Your Ka'Mello Escapes client portal invitation",
    text: `Hello ${name},\n\nSet your password to open your Ka'Mello Escapes client portal:\n${url}\n\nThis link works once and expires ${expires} (Nassau time).\n\nIf you did not expect this email, you can ignore it.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>Set your password to open your Ka'Mello Escapes client portal:</p><p><a href="${escapeHtml(url)}">Activate my account</a></p><p>This link works once and expires ${escapeHtml(expires)} (Nassau time).</p><p>If you did not expect this email, you can ignore it.</p>`,
  };
}

export function passwordResetEmail(to: string, url: string): Email {
  return {
    to,
    subject: "Reset your Ka'Mello Escapes password",
    text: `Use this link to choose a new password:\n${url}\n\nIt expires in 1 hour. If you did not ask for this, ignore this email and your password stays the same.`,
    html: `<p>Use this link to choose a new password:</p><p><a href="${escapeHtml(url)}">Reset my password</a></p><p>It expires in 1 hour. If you did not ask for this, ignore this email and your password stays the same.</p>`,
  };
}

export function staffInvitationEmail(
  to: string,
  name: string,
  url: string,
  expiresAt: Date,
): Email {
  const expires = formatDate(expiresAt);
  return {
    to,
    subject: "You're invited to the Ka'Mello Escapes admin",
    text: `Hello ${name},\n\nYou now have access to the Ka'Mello Escapes admin. Set your password to start:\n${url}\n\nThis link works once and expires ${expires} (Nassau time).\n\nIf you did not expect this email, you can ignore it.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>You now have access to the Ka'Mello Escapes admin. Set your password to start:</p><p><a href="${escapeHtml(url)}">Set my password</a></p><p>This link works once and expires ${escapeHtml(expires)} (Nassau time).</p><p>If you did not expect this email, you can ignore it.</p>`,
  };
}
