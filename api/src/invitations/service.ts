import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { writeAudit } from "../audit";
import { newToken } from "../auth/tokens";
import { findClient, parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { invitations, users } from "../db/schema";
import { invitationEmail } from "../email/messages";
import { emails } from "../email/queue";
import { env } from "../env";
import { AppError } from "../http/errors";
import { invitationStatus } from "./status";

export const INVITATION_TTL_HOURS = 72;

type InvitationTarget = { clientId: string } | { userId: string };

const forTarget = (target: InvitationTarget) =>
  "clientId" in target
    ? eq(invitations.clientId, target.clientId)
    : eq(invitations.userId, target.userId);

export async function revokeOpenInvitations(tx: Tx, target: InvitationTarget) {
  await tx
    .update(invitations)
    .set({ revokedAt: new Date(), version: sql`${invitations.version} + 1` })
    .where(and(forTarget(target), isNull(invitations.consumedAt), isNull(invitations.revokedAt)));
}

// Only the newest link should work, so open ones are revoked first. Call inside the transaction
// that audits it. The raw token is in the returned URL only; the database keeps its hash.
export async function replaceInvitation(tx: Tx, target: InvitationTarget, actorId: string) {
  await revokeOpenInvitations(tx, target);
  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
  const [created] = await tx
    .insert(invitations)
    .values({ ...target, tokenHash: hash, expiresAt, createdBy: actorId })
    .returning({ id: invitations.id });
  if (!created) throw new Error("Invitation insert returned no row");
  // Fragment, not query string: browsers never send it to a server, so it stays out of logs.
  return { id: created.id, url: `${env.WEB_ORIGIN}/activate#token=${token}`, expiresAt };
}

// Called by POST /api/v1/clients/:id/invitations (clients/routes.ts).
export async function createInvitation(clientIdRaw: string, actorId: string, requestId: string) {
  const client = await findClient(parseId(clientIdRaw));
  if (client.userId) {
    throw new AppError(409, "ALREADY_ACTIVE", "This client already has portal access.");
  }
  if (client.status === "archived") {
    throw new AppError(409, "CLIENT_ARCHIVED", "Restore this client before inviting them.");
  }

  const invitation = await db.transaction(async (tx) => {
    const created = await replaceInvitation(tx, { clientId: client.id }, actorId);
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "invitation.created",
      entityType: "client",
      entityId: client.id,
      metadata: { invitationId: created.id },
      requestId,
    });
    return created;
  });

  await emails.queue(
    invitationEmail(client.email, client.name, invitation.url, invitation.expiresAt),
  );
  // The URL is returned once so staff can copy it into WhatsApp (A12). It is never stored.
  return invitation;
}

// Called by GET /api/v1/clients/:id/invitations (A12 history). Newest first. Never returns token hashes.
export async function listInvitations(clientIdRaw: string) {
  const client = await findClient(parseId(clientIdRaw));
  const rows = await db
    .select({ invitation: invitations, createdByName: users.name })
    .from(invitations)
    .innerJoin(users, eq(users.id, invitations.createdBy))
    .where(eq(invitations.clientId, client.id))
    .orderBy(desc(invitations.createdAt));
  const now = new Date();
  return rows.map(({ invitation, createdByName }) => ({
    id: invitation.id,
    status: invitationStatus(invitation, now),
    expiresAt: invitation.expiresAt,
    consumedAt: invitation.consumedAt,
    revokedAt: invitation.revokedAt,
    createdAt: invitation.createdAt,
    createdByName,
  }));
}
