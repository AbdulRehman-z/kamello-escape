import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { invitations } from "../db/schema";
import { AppError, notFound } from "../http/errors";
import type { StaffEnv } from "../http/types";

export const invitationRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/:id/revoke", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(invitations)
        .set({ revokedAt: new Date(), version: sql`${invitations.version} + 1` })
        .where(
          and(
            eq(invitations.id, id),
            // Client invitations only: staff invitations end through A50 (admin-users).
            isNotNull(invitations.clientId),
            isNull(invitations.consumedAt),
            isNull(invitations.revokedAt),
          ),
        )
        .returning({ clientId: invitations.clientId });
      if (!row) {
        const [exists] = await tx
          .select({ id: invitations.id })
          .from(invitations)
          .where(and(eq(invitations.id, id), isNotNull(invitations.clientId)));
        if (!exists) throw notFound();
        throw new AppError(
          409,
          "INVITATION_CLOSED",
          "This invitation was already used or revoked.",
        );
      }
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "invitation.revoked",
        entityType: "client",
        entityId: row.clientId ?? undefined,
        metadata: { invitationId: id },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
