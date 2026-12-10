import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import {
  bookingComponents,
  componentStatus,
  componentType,
  MAX_MINOR,
  suppliers,
} from "../db/schema";
import { notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { requireActiveSupplier } from "../suppliers/queries";
import {
  datesInOrder,
  datesMessage,
  endDateError,
  findBooking,
  optionalText,
  requireEditableBooking,
} from "./queries";

type ComponentRow = typeof bookingComponents.$inferSelect;
type SupplierCategory = (typeof suppliers.$inferSelect)["category"];
type ComponentWithSupplier = {
  component: ComponentRow;
  supplierName: string;
  supplierCategory: SupplierCategory;
};

const withSupplier = {
  component: bookingComponents,
  supplierName: suppliers.name,
  supplierCategory: suppliers.category,
};

const toComponentDto = ({ component, supplierName, supplierCategory }: ComponentWithSupplier) => ({
  id: component.id,
  bookingId: component.bookingId,
  supplier: { id: component.supplierId, name: supplierName, category: supplierCategory },
  type: component.type,
  details: component.details,
  reference: component.reference,
  startDate: component.startDate,
  endDate: component.endDate,
  status: component.status,
  costMinor: component.costMinor,
  createdAt: component.createdAt,
  updatedAt: component.updatedAt,
  version: component.version,
});

const componentFields = {
  supplierId: z.uuid({ error: "Choose a supplier." }),
  type: z.enum(componentType.enumValues, { error: "Choose a component type." }),
  details: z
    .string()
    .trim()
    .min(1, "Describe the service, like the flight route or the room.")
    .max(500, "Keep the details under 500 characters."),
  reference: optionalText(100, "Keep the confirmation number under 100 characters."),
  startDate: z.iso.date({ error: "Enter the start date." }),
  endDate: z.iso.date({ error: "Enter a valid end date." }).nullable().optional(),
  status: z.enum(componentStatus.enumValues, { error: "Choose a status." }),
  costMinor: z
    .number({ error: "Enter the cost." })
    .int("Enter the cost in whole cents.")
    .min(0, "The cost can't be negative.")
    .max(MAX_MINOR, "Enter a cost of $1,000,000,000.00 or less.")
    .nullable()
    .optional(),
};

export const createComponentBody = z.object(componentFields).refine(datesInOrder, datesMessage);
type CreateComponentBody = z.infer<typeof createComponentBody>;

const patchComponentBody = z
  .object(componentFields)
  .partial()
  .extend({ version: z.number().int().positive() })
  .refine(datesInOrder, datesMessage);

// Removed components answer 404: to staff they no longer exist.
async function findComponent(tx: Tx | typeof db, id: string) {
  const [row] = await tx
    .select(withSupplier)
    .from(bookingComponents)
    .innerJoin(suppliers, eq(suppliers.id, bookingComponents.supplierId))
    .where(and(eq(bookingComponents.id, id), isNull(bookingComponents.removedAt)));
  if (!row) throw notFound();
  return row;
}

export async function listComponents(bookingId: string) {
  await findBooking(bookingId);
  const rows = await db
    .select(withSupplier)
    .from(bookingComponents)
    .innerJoin(suppliers, eq(suppliers.id, bookingComponents.supplierId))
    .where(and(eq(bookingComponents.bookingId, bookingId), isNull(bookingComponents.removedAt)))
    .orderBy(
      asc(bookingComponents.startDate),
      asc(bookingComponents.createdAt),
      asc(bookingComponents.id),
    );
  return rows.map(toComponentDto);
}

export async function addComponent(
  bookingId: string,
  body: CreateComponentBody,
  actorId: string,
  requestId: string,
) {
  const id = await db.transaction(async (tx) => {
    await requireEditableBooking(tx, bookingId);
    await requireActiveSupplier(tx, body.supplierId);
    const [created] = await tx
      .insert(bookingComponents)
      .values({ ...body, bookingId })
      .returning({ id: bookingComponents.id });
    if (!created) throw new Error("Component insert returned no row");
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "booking_component.added",
      entityType: "booking_component",
      entityId: created.id,
      metadata: { bookingId },
      requestId,
    });
    return created.id;
  });
  return toComponentDto(await findComponent(db, id));
}

export const componentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .patch("/:id", validate("json", patchComponentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { component } = await findComponent(tx, id);
      await requireEditableBooking(tx, component.bookingId);
      if (component.version !== version) throw versionConflict();
      // A component may keep a supplier that was archived later, but not switch to one.
      if (changes.supplierId && changes.supplierId !== component.supplierId) {
        await requireActiveSupplier(tx, changes.supplierId);
      }
      const startDate = changes.startDate ?? component.startDate;
      const endDate = changes.endDate === undefined ? component.endDate : changes.endDate;
      if (endDate && endDate < startDate) throw endDateError();

      const [updated] = await tx
        .update(bookingComponents)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(bookingComponents.id, id), eq(bookingComponents.version, version)))
        .returning({ id: bookingComponents.id });
      if (!updated) throw versionConflict();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking_component.updated",
        entityType: "booking_component",
        entityId: id,
        metadata: { bookingId: component.bookingId, fields: Object.keys(changes) },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toComponentDto(await findComponent(db, id)) });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { component } = await findComponent(tx, id);
      await requireEditableBooking(tx, component.bookingId);
      // Hidden, not deleted: a component can carry a supplier cost, which is financial history.
      await tx
        .update(bookingComponents)
        .set({
          removedAt: new Date(),
          removedBy: actor.id,
          version: sql`${bookingComponents.version} + 1`,
        })
        .where(eq(bookingComponents.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking_component.removed",
        entityType: "booking_component",
        entityId: id,
        metadata: { bookingId: component.bookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
