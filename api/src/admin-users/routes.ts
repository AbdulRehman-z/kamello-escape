import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireRole } from "../auth/require-role";
import { hasPasswordLogin } from "../auth/users";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { invitations, sessions, users } from "../db/schema";
import { staffInvitationEmail } from "../email/messages";
import { emails } from "../email/queue";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { replaceInvitation, revokeOpenInvitations } from "../invitations/service";
import { portalStatus } from "../invitations/status";

type UserRow = typeof users.$inferSelect;
type InvitationRow = typeof invitations.$inferSelect;
type StaffListRow = { user: UserRow; hasLogin: boolean };

// "owner" shows as Privileged admin, "admin" as Admin (decided 7 Dec: roles are a column).
const STAFF_ROLES = ["owner", "admin"] as const;
const isStaff = inArray(users.role, [...STAFF_ROLES]);

// Better Auth keeps the password on a "credential" account. Without one, the invitation is unused.
// The columns are written out with their tables: Drizzle drops table names in a single-table
// select, which would make "user_id" = "id" compare two columns of accounts.
const hasLogin =
  sql<boolean>`exists (select 1 from "accounts" where "accounts"."user_id" = "users"."id" and "accounts"."provider_id" = 'credential')`.mapWith(
    Boolean,
  );

const staffColumns = { user: users, hasLogin };

function toAdminUserDto(row: StaffListRow, latest: InvitationRow | undefined, now: Date) {
  const status = row.user.deactivatedAt
    ? ("deactivated" as const)
    : portalStatus(row.hasLogin, latest, now);
  return {
    id: row.user.id,
    name: row.user.name,
    email: row.user.email,
    role: row.user.role,
    status,
    // Set only while an invitation waits to be used, so A50 can say when it runs out.
    invitationExpiresAt: status === "invited" ? (latest?.expiresAt ?? null) : null,
    version: row.user.version,
  };
}

async function latestStaffInvitations(userIds: string[]) {
  if (userIds.length === 0) return new Map<string, InvitationRow>();
  const rows = await db
    .selectDistinctOn([invitations.userId])
    .from(invitations)
    .where(inArray(invitations.userId, userIds))
    .orderBy(invitations.userId, desc(invitations.createdAt));
  return new Map(rows.flatMap((row) => (row.userId ? [[row.userId, row] as const] : [])));
}

async function loadAdminUser(id: string) {
  const [row] = await db
    .select(staffColumns)
    .from(users)
    .where(and(eq(users.id, id), isStaff));
  if (!row) throw notFound();
  const latest = await latestStaffInvitations([id]);
  return toAdminUserDto(row, latest.get(id), new Date());
}

// Locks the staff user for the rest of the transaction. Clients answer 404 here.
async function lockStaffUser(tx: Tx, id: string) {
  const [user] = await tx
    .select()
    .from(users)
    .where(and(eq(users.id, id), isStaff))
    .for("update");
  if (!user) throw notFound();
  return user;
}

// Only another privileged admin can change someone's access, so one always stays active.
const ownAccess = () =>
  new AppError(
    409,
    "OWN_ACCESS",
    "You can't change your own access. Ask another privileged admin.",
  );

const emailInUse = () =>
  new AppError(409, "EMAIL_IN_USE", "This email already has an account.", {
    email: ["This email already has an account."],
  });

const roleField = z.enum(STAFF_ROLES, { error: "Choose a role." });

const inviteBody = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter their full name.")
    .max(200, "Keep the name under 200 characters."),
  email: z
    .string()
    .trim()
    .pipe(z.email("Enter an email address like name@example.com."))
    .transform((e) => e.toLowerCase()),
  role: roleField,
});

const patchBody = z.object({
  version: z.number().int().positive(),
  role: roleField.optional(),
  active: z.boolean().optional(),
  // Required when deactivating (design PDF page 65). Checked in the handler, which knows
  // whether this request deactivates anyone.
  reason: z.string().trim().max(500, "Keep the reason under 500 characters.").optional(),
});

export const adminUserRoutes = new Hono<StaffEnv>()
  .use(requireRole("owner"))
  .get("/", validate("query", listQuery), async (c) => {
    const { page, limit, q } = c.req.valid("query");
    const search = q
      ? or(ilike(users.name, likePattern(q)), ilike(users.email, likePattern(q)))
      : undefined;
    const where = and(isStaff, search);
    const [rows, [totalRow]] = await Promise.all([
      db
        .select(staffColumns)
        .from(users)
        .where(where)
        .orderBy(asc(users.name), asc(users.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(users).where(where),
    ]);
    const latest = await latestStaffInvitations(rows.map((row) => row.user.id));
    const now = new Date();
    return c.json({
      data: rows.map((row) => toAdminUserDto(row, latest.get(row.user.id), now)),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .post("/", validate("json", inviteBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const invited = await db
      .transaction(async (tx) => {
        // No password yet: activation adds it (invitations/activation.ts).
        const [user] = await tx
          .insert(users)
          .values({ name: body.name, email: body.email, role: body.role })
          .returning({ id: users.id });
        if (!user) throw new Error("User insert returned no row");
        const invitation = await replaceInvitation(tx, { userId: user.id }, actor.id);
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "admin_user.invited",
          entityType: "user",
          entityId: user.id,
          metadata: { role: body.role, invitationId: invitation.id },
          requestId: c.get("requestId"),
        });
        return { userId: user.id, ...invitation };
      })
      .catch((err: unknown) => {
        if (isUniqueViolation(err)) throw emailInUse();
        throw err;
      });
    await emails.queue(staffInvitationEmail(body.email, body.name, invited.url, invited.expiresAt));
    return c.json({ data: await loadAdminUser(invited.userId) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, role, active, reason } = c.req.valid("json");
    const actor = c.get("user");
    if (id === actor.id) throw ownAccess();
    await db.transaction(async (tx) => {
      const user = await lockStaffUser(tx, id);
      if (user.version !== version) throw versionConflict();
      const deactivating = active === false && user.deactivatedAt === null;
      const reactivating = active === true && user.deactivatedAt !== null;
      if (deactivating && !reason) {
        throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
          reason: ["Say why you're deactivating them."],
        });
      }
      let deactivatedAt = user.deactivatedAt;
      if (deactivating) deactivatedAt = new Date();
      if (reactivating) deactivatedAt = null;
      await tx
        .update(users)
        .set({ role: role ?? user.role, deactivatedAt, version: version + 1 })
        .where(eq(users.id, id));

      const audit = (action: string, metadata: Record<string, unknown> = {}) =>
        writeAudit(tx, {
          actorUserId: actor.id,
          action,
          entityType: "user",
          entityId: id,
          metadata,
          requestId: c.get("requestId"),
        });
      if (role !== undefined && role !== user.role) {
        await audit("admin_user.role_changed", { from: user.role, to: role });
      }
      if (deactivating) {
        // Takes effect at once: open sessions end and an unused invitation link stops working.
        await tx.delete(sessions).where(eq(sessions.userId, id));
        await revokeOpenInvitations(tx, { userId: id });
        await audit("admin_user.deactivated", { reason });
      }
      if (reactivating) await audit("admin_user.reactivated");
    });
    return c.json({ data: await loadAdminUser(id) });
  })
  .post("/:id/sign-out-everywhere", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      await lockStaffUser(tx, id);
      const ended = await tx
        .delete(sessions)
        .where(eq(sessions.userId, id))
        .returning({ id: sessions.id });
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "admin_user.signed_out_everywhere",
        entityType: "user",
        entityId: id,
        metadata: { sessions: ended.length },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  .post("/:id/invitations", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    if (id === actor.id) throw ownAccess();
    const invitation = await db.transaction(async (tx) => {
      const user = await lockStaffUser(tx, id);
      if (user.deactivatedAt) {
        throw new AppError(
          409,
          "ACCOUNT_DEACTIVATED",
          "Reactivate this account before sending a new invitation.",
        );
      }
      if (await hasPasswordLogin(tx, id)) {
        throw new AppError(409, "ALREADY_ACTIVE", "This admin has already set a password.");
      }
      const created = await replaceInvitation(tx, { userId: id }, actor.id);
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "invitation.created",
        entityType: "user",
        entityId: id,
        metadata: { invitationId: created.id },
        requestId: c.get("requestId"),
      });
      return { ...created, name: user.name, email: user.email };
    });
    await emails.queue(
      staffInvitationEmail(invitation.email, invitation.name, invitation.url, invitation.expiresAt),
    );
    return c.json({ data: { expiresAt: invitation.expiresAt } }, 201);
  });
