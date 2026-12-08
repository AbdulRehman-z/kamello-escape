import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { hashToken } from "../auth/tokens";
import { addPasswordLogin, createUserWithPassword, hasPasswordLogin } from "../auth/users";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients, invitations, users } from "../db/schema";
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

type ClientRow = typeof clients.$inferSelect;

// Finds an open invitation and locks it so two activations cannot race. Answers who it is for.
async function openInvitation(tx: Tx, token: string) {
  const [invitation] = await tx
    .select()
    .from(invitations)
    .where(eq(invitations.tokenHash, hashToken(token)))
    .for("update");
  if (!invitation) throw invalid();
  if (invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
    throw invalid();
  }

  if (invitation.clientId) {
    const [client] = await tx.select().from(clients).where(eq(clients.id, invitation.clientId));
    if (!client || client.userId || client.status === "archived") throw invalid();
    return {
      audience: "client" as const,
      invitation,
      client,
      name: client.name,
      email: client.email,
    };
  }

  const [staff] = invitation.userId
    ? await tx.select().from(users).where(eq(users.id, invitation.userId))
    : [];
  if (
    !staff ||
    staff.deactivatedAt ||
    staff.role === "client" ||
    (await hasPasswordLogin(tx, staff.id))
  ) {
    throw invalid();
  }
  return { audience: "staff" as const, invitation, staff, name: staff.name, email: staff.email };
}

// A client gets a new user linked to their client record.
async function activateClient(tx: Tx, client: ClientRow, password: string) {
  const user = await createUserWithPassword(tx, {
    email: client.email,
    name: client.name,
    role: "client",
    password,
  });
  await tx
    .update(clients)
    .set({ userId: user.id, version: client.version + 1 })
    .where(eq(clients.id, client.id));
  return user.id;
}

export const activationRoutes = new Hono<PublicEnv>()
  .post("/preview", validate("json", tokenBody), async (c) => {
    const open = await db.transaction((tx) => openInvitation(tx, c.req.valid("json").token));
    return c.json({ data: { name: open.name, email: open.email, audience: open.audience } });
  })
  .post("/", validate("json", activateBody), async (c) => {
    const { token, password } = c.req.valid("json");
    try {
      await db.transaction(async (tx) => {
        const open = await openInvitation(tx, token);
        let userId: string;
        if (open.audience === "client") {
          userId = await activateClient(tx, open.client, password);
        } else {
          // Staff users exist from the moment they're invited; they only lack a password.
          await addPasswordLogin(tx, open.staff.id, password);
          userId = open.staff.id;
        }
        await tx
          .update(invitations)
          .set({ consumedAt: new Date(), version: open.invitation.version + 1 })
          .where(eq(invitations.id, open.invitation.id));
        await writeAudit(tx, {
          actorUserId: userId,
          action: "invitation.activated",
          entityType: open.audience === "client" ? "client" : "user",
          entityId: open.audience === "client" ? open.client.id : open.staff.id,
          metadata: { invitationId: open.invitation.id },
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
