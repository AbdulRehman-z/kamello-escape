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

type QuoteEmailLeg = {
  direction: "arrival" | "departure";
  serviceDate: string;
  pickupTime: string;
  pickup: string;
  dropoff: string;
};

export type QuoteEmailInput = {
  to: string;
  guestName: string;
  reference: string;
  legs: QuoteEmailLeg[];
  chargeMinor: number;
  currency: string;
  validUntil: string;
  noteToGuest: string | null;
  url: string;
};

// "Fri, Dec 18, 2026". Calendar dates have no time zone, so format them in UTC.
const formatDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// "14:10" becomes "2:10 PM".
const formatClock = (time: string) =>
  new Date(`1970-01-01T${time}:00Z`).toLocaleTimeString("en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });

// 17000 becomes "$170.00". Integer steps only, never floating point.
function formatAmount(minor: number, currency: string) {
  const dollars = Math.floor(minor / 100).toLocaleString("en-US");
  const cents = String(minor % 100).padStart(2, "0");
  return currency === "USD" ? `$${dollars}.${cents}` : `${currency} ${dollars}.${cents}`;
}

// On a round trip the departure leg is the guest's return.
const legName = (leg: QuoteEmailLeg, legCount: number) =>
  leg.direction === "arrival" ? "Arrival" : legCount === 2 ? "Return" : "Departure";

export function transportQuoteEmail(input: QuoteEmailInput): Email {
  const total = `${formatAmount(input.chargeMinor, input.currency)} ${input.currency}`;
  const validUntil = formatDay(input.validUntil);
  const legLines = input.legs.map((leg) => ({
    title: `${legName(leg, input.legs.length)}: ${formatDay(leg.serviceDate)} at ${formatClock(leg.pickupTime)}`,
    route: `From ${leg.pickup} to ${leg.dropoff}`,
  }));
  const note = input.noteToGuest ? `${input.noteToGuest}\n\n` : "";
  return {
    to: input.to,
    subject: `Your Ka'Mello Escapes transfer quote, ${input.reference}`,
    text: `Hello ${input.guestName},\n\nHere is your quote for transfer ${input.reference}.\n\n${legLines.map((l) => `${l.title}\n${l.route}`).join("\n\n")}\n\nTotal: ${total}\nValid until ${validUntil} (Nassau time).\n\n${note}See your quote, or decline it, here:\n${input.url}\n\nTo accept, reply to this email.`,
    html: `<p>Hello ${escapeHtml(input.guestName)},</p><p>Here is your quote for transfer ${escapeHtml(input.reference)}.</p>${legLines.map((l) => `<p><strong>${escapeHtml(l.title)}</strong><br>${escapeHtml(l.route)}</p>`).join("")}<p><strong>Total: ${escapeHtml(total)}</strong><br>Valid until ${escapeHtml(validUntil)} (Nassau time).</p>${input.noteToGuest ? `<p>${escapeHtml(input.noteToGuest)}</p>` : ""}<p><a href="${escapeHtml(input.url)}">See your quote</a></p><p>To accept, reply to this email.</p>`,
  };
}
