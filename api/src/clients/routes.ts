import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients, sessions, users } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { createInvitation } from "../invitations/service";
import { findClient, parseId } from "./queries";

type ClientRow = typeof clients.$inferSelect;

export const toClientDto = (row: ClientRow) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  address: row.address,
  status: row.status,
  portalActive: row.userId !== null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  version: row.version,
});

const email = z.email().transform((e) => e.toLowerCase());
// An empty string stores null, so an edit form can clear the field.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .optional();

const createBody = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().pipe(email),
  phone: optionalText(50),
  address: optionalText(500),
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
      data: rows.map(toClientDto),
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
      return c.json({ data: toClientDto(row) }, 201);
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .get("/:id", async (c) => {
    const row = await findClient(parseId(c.req.param("id")));
    return c.json({ data: toClientDto(row) });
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
      return c.json({ data: toClientDto(row) });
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
  .post("/:id/invitations", async (c) => {
    const data = await createInvitation(c.req.param("id"), c.get("user").id, c.get("requestId"));
    return c.json({ data }, 201);
  });
