import type { invitations } from "../db/schema";

type InvitationDates = Pick<
  typeof invitations.$inferSelect,
  "expiresAt" | "consumedAt" | "revokedAt"
>;

export type InvitationStatus = "open" | "used" | "revoked" | "expired";

export function invitationStatus(invitation: InvitationDates, now: Date): InvitationStatus {
  if (invitation.consumedAt) return "used";
  if (invitation.revokedAt) return "revoked";
  if (invitation.expiresAt <= now) return "expired";
  return "open";
}

// What staff see in the client list and profile (A08, A10).
export type PortalStatus = "active" | "invited" | "invite_expired" | "not_invited";

export function portalStatus(
  hasLogin: boolean,
  latest: InvitationDates | undefined,
  now: Date,
): PortalStatus {
  if (hasLogin) return "active";
  if (!latest) return "not_invited";
  const status = invitationStatus(latest, now);
  if (status === "open") return "invited";
  if (status === "expired") return "invite_expired";
  // Revoked. ("used" always comes with a login, handled above.)
  return "not_invited";
}
