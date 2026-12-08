import { APIError, createAuthMiddleware, getIP, isAPIError } from "better-auth/api";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { db } from "../db/client";
import { auditEvents, clients, users } from "../db/schema";

// Per-account lockout: stops password guessing spread across many IP addresses,
// which the per-IP rate limit in auth.ts cannot see.
const LOCK_AFTER_FAILURES = 10;
const LOCK_WINDOW_MINUTES = 15;

// Runs before Better Auth stores a new session, so it stops every sign-in path.
export async function blockClosedAccounts(session: { userId: string }) {
  const [user] = await db
    .select({ deactivatedAt: users.deactivatedAt })
    .from(users)
    .where(eq(users.id, session.userId));
  if (user?.deactivatedAt) {
    throw new APIError("FORBIDDEN", {
      code: "ACCOUNT_CLOSED",
      message: "This account is deactivated. Ask a privileged admin to reactivate it.",
    });
  }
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

// Same form the failure audit stores, so the lockout count matches it.
// Cut to the longest valid email so junk input cannot bloat the audit table.
function attemptedEmail(body: unknown) {
  const parsed = signInBody.safeParse(body);
  return parsed.success ? parsed.data.email.trim().toLowerCase().slice(0, 254) : null;
}

type SignInContext = { request?: Request; context: { options: Parameters<typeof getIP>[1] } };

const requestIp = (ctx: SignInContext) =>
  ctx.request ? getIP(ctx.request, ctx.context.options) : null;

const recordFailure = (ctx: SignInContext, email: string | null, reason: unknown) =>
  writeAudit(db, {
    actorUserId: null,
    action: "user.sign_in_failed",
    entityType: "user",
    metadata: { email, reason },
    ipAddress: requestIp(ctx),
  });

// Counts only wrong-password failures. Attempts refused by the lock itself are not
// counted, so an attacker who keeps trying cannot keep the account locked past the window.
async function recentWrongPasswords(email: string) {
  const [row] = await db
    .select({ failures: count() })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.action, "user.sign_in_failed"),
        sql`${auditEvents.metadata}->>'email' = ${email}`,
        sql`${auditEvents.metadata}->>'reason' = 'INVALID_EMAIL_OR_PASSWORD'`,
        gt(auditEvents.createdAt, sql`now() - make_interval(mins => ${LOCK_WINDOW_MINUTES})`),
      ),
    );
  return row?.failures ?? 0;
}

// Runs before Better Auth checks the password, so a locked account gets no more guesses.
export const lockOutRepeatedFailures = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-in/email") return;
  const email = attemptedEmail(ctx.body);
  if (!email || (await recentWrongPasswords(email)) < LOCK_AFTER_FAILURES) return;

  await recordFailure(ctx, email, "ACCOUNT_LOCKED");
  throw new APIError("TOO_MANY_REQUESTS", {
    code: "ACCOUNT_LOCKED",
    message: `Too many failed sign-in attempts. Try again in ${LOCK_WINDOW_MINUTES} minutes.`,
  });
});

// Better Auth puts the raw session token in the sign-in response body. The browser already
// holds it in an HttpOnly cookie; page scripts must never be able to read it.
function withoutSessionToken(body: unknown) {
  if (typeof body !== "object" || body === null || !("token" in body)) return null;
  const { token: _token, ...rest } = body;
  return rest;
}

// Records every email sign-in attempt that reaches the password check, and strips the
// session token from a successful response. Requests refused by the rate limiter or the
// lockout hook never reach here.
export const afterSignIn = createAuthMiddleware(async (ctx) => {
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
    const safeBody = withoutSessionToken(ctx.context.returned);
    if (safeBody) return ctx.json(safeBody);
    return;
  }

  const returned = ctx.context.returned;
  const reason = isAPIError(returned) ? (returned.body?.code ?? returned.status) : "UNKNOWN";
  await recordFailure(ctx, attemptedEmail(ctx.body), reason);
});
