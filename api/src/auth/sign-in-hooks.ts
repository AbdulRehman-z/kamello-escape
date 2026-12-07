import { APIError, createAuthMiddleware, getIP, isAPIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { db } from "../db/client";
import { clients } from "../db/schema";

// Runs before Better Auth stores a new session, so it stops every sign-in path.
export async function blockArchivedClients(session: { userId: string }) {
  const [client] = await db
    .select({ status: clients.status })
    .from(clients)
    .where(eq(clients.userId, session.userId));
  if (client?.status === "archived") {
    throw new APIError("FORBIDDEN", {
      code: "ACCOUNT_CLOSED",
      message: "This account is closed. Contact Ka'Mello Escapes for help.",
    });
  }
}

const signInBody = z.object({ email: z.string() });

// Records every email sign-in attempt. Requests refused by the rate limiter never reach here.
export const auditSignIn = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-in/email") return;

  const signedIn = ctx.context.newSession;
  if (signedIn) {
    await writeAudit(db, {
      actorUserId: signedIn.user.id,
      action: "user.signed_in",
      entityType: "user",
      entityId: signedIn.user.id,
      ipAddress: signedIn.session.ipAddress ?? null,
    });
    return;
  }

  const returned = ctx.context.returned;
  const body = signInBody.safeParse(ctx.body);
  await writeAudit(db, {
    actorUserId: null,
    action: "user.sign_in_failed",
    entityType: "user",
    metadata: {
      // Cut to the longest valid email so junk input cannot bloat the audit table.
      email: body.success ? body.data.email.trim().toLowerCase().slice(0, 254) : null,
      reason: isAPIError(returned) ? (returned.body?.code ?? returned.status) : "UNKNOWN",
    },
    ipAddress: ctx.request ? getIP(ctx.request, ctx.context.options) : null,
  });
});
