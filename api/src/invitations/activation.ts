import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { hashToken } from "../auth/tokens";
import { createUserWithPassword } from "../auth/users";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients, invitations } from "../db/schema";
import { AppError } from "../http/errors";
import type { PublicEnv } from "../http/types";
import { validate } from "../http/validate";

const tokenBody = z.object({ token: z.string().min(20).max(200) });
const activateBody = tokenBody.extend({
  password: z
    .string()
    .min(12, "Use at least 12 characters.")
    .max(128, "Use 128 characters or fewer."),
});

// One message for unknown, used, revoked and expired, so the endpoint does not reveal which.
const invalid = () =>
  new AppError(
    410,
    "INVITATION_INVALID",
    "This invitation link is no longer valid. Ask Ka'Mello Escapes for a new one.",
  );

// Finds an open invitation and locks it so two activations cannot race.
async function openInvitation(tx: Tx, token: string) {
  const [row] = await tx
    .select({ invitation: invitations, client: clients })
    .from(invitations)
    .innerJoin(clients, eq(clients.id, invitations.clientId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .for("update");
  if (!row) throw invalid();
  const { invitation, client } = row;
  const closed =
    invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date();
  if (closed || client.userId || client.status === "archived") throw invalid();
  return row;
}

export const activationRoutes = new Hono<PublicEnv>()
  .post("/preview", validate("json", tokenBody), async (c) => {
    const { client } = await db.transaction((tx) => openInvitation(tx, c.req.valid("json").token));
    return c.json({ data: { name: client.name, email: client.email } });
  })
  .post("/", validate("json", activateBody), async (c) => {
    const { token, password } = c.req.valid("json");
    try {
      await db.transaction(async (tx) => {
        const { invitation, client } = await openInvitation(tx, token);
        const user = await createUserWithPassword(tx, {
          email: client.email,
          name: client.name,
          role: "client",
          password,
        });
        await tx
          .update(invitations)
          .set({ consumedAt: new Date(), version: invitation.version + 1 })
          .where(eq(invitations.id, invitation.id));
        await tx
          .update(clients)
          .set({ userId: user.id, version: client.version + 1 })
          .where(eq(clients.id, client.id));
        await writeAudit(tx, {
          actorUserId: user.id,
          action: "invitation.activated",
          entityType: "client",
          entityId: client.id,
          metadata: { invitationId: invitation.id },
          requestId: c.get("requestId"),
        });
      });
    } catch (err) {
      // A staff account already uses this email. Staff must change one of them first.
      if (isUniqueViolation(err)) {
        throw new AppError(
          409,
          "EMAIL_IN_USE",
          "This email already has an account. Contact Ka'Mello Escapes for help.",
        );
      }
      throw err;
    }
    return c.body(null, 204);
  });
