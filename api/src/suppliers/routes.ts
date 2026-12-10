import { and, asc, count, eq, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { listBookings } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import {
  bookingComponents,
  bookings,
  supplierCategory,
  supplierStatus,
  suppliers,
} from "../db/schema";
import { notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { findSupplier } from "./queries";

type SupplierRow = typeof suppliers.$inferSelect;

const toSupplierDto = (row: SupplierRow) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  contactName: row.contactName,
  email: row.email,
  phone: row.phone,
  reference: row.reference,
  notes: row.notes,
  status: row.status,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  version: row.version,
});

// Optional text. A blank value stores null, so the edit form can clear the field.
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => value || null)
    .optional();

const emailFormat = z.email();
const phoneFormat = /^\+?[0-9 ()-]{7,20}$/;

const createBody = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the supplier's name.")
    .max(200, "Keep the name under 200 characters."),
  category: z.enum(supplierCategory.enumValues, { error: "Choose a category." }),
  contactName: optionalText(200, "Keep the contact name under 200 characters."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => value === "" || emailFormat.safeParse(value).success,
      "Enter an email address like name@example.com.",
    )
    .transform((value) => value || null)
    .optional(),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || phoneFormat.test(value),
      "Enter a phone number with country code, like +1 242 555 0142.",
    )
    .transform((value) => value || null)
    .optional(),
  reference: optionalText(100, "Keep the reference under 100 characters."),
  notes: optionalText(2000, "Keep the notes under 2,000 characters."),
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  // "archived" goes through POST /:id/archive so it is always audited as an archive.
  status: z.literal("active").optional(),
});

const listParams = listQuery.extend({
  status: z.enum(supplierStatus.enumValues).optional(),
  category: z.enum(supplierCategory.enumValues).optional(),
});

const optionsParams = z.object({ q: z.string().trim().min(1).max(200) });

export const supplierRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status, category } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(suppliers.name, pattern),
        ilike(suppliers.contactName, pattern),
        ilike(suppliers.email, pattern),
        ilike(suppliers.reference, pattern),
      );
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(suppliers.status, status));
    if (category) filters.push(eq(suppliers.category, category));
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(suppliers)
        .where(where)
        .orderBy(asc(suppliers.name), asc(suppliers.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(suppliers).where(where),
    ]);
    return c.json({
      data: rows.map(toSupplierDto),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  // A18's supplier search. Only what the picker shows, and only suppliers a new component may use.
  .get("/options", validate("query", optionsParams), async (c) => {
    const { q } = c.req.valid("query");
    const rows = await db
      .select({ id: suppliers.id, name: suppliers.name, category: suppliers.category })
      .from(suppliers)
      .where(and(eq(suppliers.status, "active"), ilike(suppliers.name, likePattern(q))))
      .orderBy(asc(suppliers.name), asc(suppliers.id))
      .limit(8);
    return c.json({ data: rows });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const row = await db.transaction(async (tx) => {
      const [created] = await tx.insert(suppliers).values(body).returning();
      if (!created) throw new Error("Supplier insert returned no row");
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "supplier.created",
        entityType: "supplier",
        entityId: created.id,
        requestId: c.get("requestId"),
      });
      return created;
    });
    return c.json({ data: toSupplierDto(row) }, 201);
  })
  .get("/:id", async (c) => {
    const row = await findSupplier(parseId(c.req.param("id")));
    return c.json({ data: toSupplierDto(row) });
  })
  // A23: non-archived bookings with at least one current component from this supplier.
  .get("/:id/bookings", validate("query", listQuery), async (c) => {
    const id = parseId(c.req.param("id"));
    await findSupplier(id);
    const { page, limit } = c.req.valid("query");
    const usesSupplier = inArray(
      bookings.id,
      db
        .select({ id: bookingComponents.bookingId })
        .from(bookingComponents)
        .where(and(eq(bookingComponents.supplierId, id), isNull(bookingComponents.removedAt))),
    );
    return c.json(await listBookings(and(usesSupplier, isNull(bookings.archivedAt)), page, limit));
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    const row = await db.transaction(async (tx) => {
      const current = await findSupplier(id, tx);
      const [updated] = await tx
        .update(suppliers)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(suppliers.id, id), eq(suppliers.version, version)))
        .returning();
      if (!updated) throw versionConflict();
      const restored = current.status === "archived" && updated.status === "active";
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: restored ? "supplier.restored" : "supplier.updated",
        entityType: "supplier",
        entityId: id,
        metadata: { fields: Object.keys(changes) },
        requestId: c.get("requestId"),
      });
      return updated;
    });
    return c.json({ data: toSupplierDto(row) });
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(suppliers)
        // Bump version so an edit opened before the archive cannot silently undo it.
        .set({ status: "archived", version: sql`${suppliers.version} + 1` })
        .where(eq(suppliers.id, id))
        .returning({ id: suppliers.id });
      if (!row) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "supplier.archived",
        entityType: "supplier",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
