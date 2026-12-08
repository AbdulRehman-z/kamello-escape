import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients, type invitations, sessions, users } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { createInvitation, listInvitations } from "../invitations/service";
import { portalStatus } from "../invitations/status";
import { findClient, latestInvitations, parseId } from "./queries";

type ClientRow = typeof clients.$inferSelect;
type InvitationRow = typeof invitations.$inferSelect;

function toClientDto(row: ClientRow, latestInvitation: InvitationRow | undefined, now: Date) {
  const status = portalStatus(row.userId !== null, latestInvitation, now);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    status: row.status,
    portalStatus: status,
    // Set only while an invitation is waiting to be used, so the list can say when it runs out.
    invitationExpiresAt: status === "invited" ? (latestInvitation?.expiresAt ?? null) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

async function toClientDtos(rows: ClientRow[]) {
  const latest = await latestInvitations(rows.map((row) => row.id));
  const now = new Date();
  return rows.map((row) => toClientDto(row, latest.get(row.id), now));
}

async function toOneClientDto(row: ClientRow) {
  const [dto] = await toClientDtos([row]);
  if (!dto) throw new Error("Client DTO missing");
  return dto;
}

const createBody = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the client's full name.")
    .max(200, "Keep the name under 200 characters."),
  email: z
    .string()
    .trim()
    .pipe(z.email("Enter an email address like name@example.com."))
    .transform((e) => e.toLowerCase()),
  // WhatsApp sharing (A12) needs a full number with country code.
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a phone number with country code, like +1 242 555 0142."),
  // An empty string stores null, so the edit form can clear it.
  address: z
    .string()
    .trim()
    .max(500, "Keep the address under 500 characters.")
    .transform((v) => v || null)
    .optional(),
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  // "archived" goes through POST /:id/archive so it is always audited as an archive.
  status: z.enum(["active", "inactive"]).optional(),
});

const listParams = listQuery.extend({ status: z.enum(clients.status.enumValues).optional() });

// Covers another client's email and, for clients with portal access, a staff login's email.
const emailTaken = () =>
  new AppError(409, "EMAIL_TAKEN", "This email is already in use.", {
    email: ["This email is already in use."],
  });

export const clientRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(ilike(clients.name, pattern), ilike(clients.email, pattern));
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(clients.status, status));
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(clients)
        .where(where)
        .orderBy(desc(clients.createdAt), desc(clients.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(clients).where(where),
    ]);
    return c.json({
      data: await toClientDtos(rows),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    try {
      const row = await db.transaction(async (tx) => {
        const [created] = await tx.insert(clients).values(body).returning();
        if (!created) throw new Error("Client insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "client.created",
          entityType: "client",
          entityId: created.id,
          requestId: c.get("requestId"),
        });
        return created;
      });
      return c.json({ data: await toOneClientDto(row) }, 201);
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .get("/:id", async (c) => {
    const row = await findClient(parseId(c.req.param("id")));
    return c.json({ data: await toOneClientDto(row) });
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    try {
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(clients)
          .set({ ...changes, version: version + 1 })
          .where(and(eq(clients.id, id), eq(clients.version, version)))
          .returning();
        if (!updated) {
          await findClient(id); // throws 404 when the client does not exist
          throw versionConflict();
        }
        // The portal login uses the client's email, so keep the two in step.
        if (changes.email && updated.userId) {
          await tx
            .update(users)
            .set({ email: changes.email, version: sql`${users.version} + 1` })
            .where(eq(users.id, updated.userId));
        }
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "client.updated",
          entityType: "client",
          entityId: id,
          metadata: { fields: Object.keys(changes) },
          requestId: c.get("requestId"),
        });
        return updated;
      });
      return c.json({ data: await toOneClientDto(row) });
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(clients)
        // Bump version so an edit opened before the archive cannot silently undo it.
        .set({ status: "archived", version: sql`${clients.version} + 1` })
        .where(eq(clients.id, id))
        .returning({ userId: clients.userId });
      if (!row) throw notFound();
      // Sign the client out everywhere; Better Auth refuses new sign-ins for archived clients.
      if (row.userId) await tx.delete(sessions).where(eq(sessions.userId, row.userId));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "client.archived",
        entityType: "client",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  .get("/:id/invitations", async (c) => {
    return c.json({ data: await listInvitations(c.req.param("id")) });
  })
  .post("/:id/invitations", async (c) => {
    const data = await createInvitation(c.req.param("id"), c.get("user").id, c.get("requestId"));
    return c.json({ data }, 201);
  });
