import { and, asc, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { bookings, passengers, passengerType } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { bookingArchived, findBooking, requireEditableBooking } from "./queries";

type PassengerRow = typeof passengers.$inferSelect;

const toPassengerDto = (row: PassengerRow) => ({
  id: row.id,
  bookingId: row.bookingId,
  fullName: row.fullName,
  type: row.type,
  dateOfBirth: row.dateOfBirth,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  version: row.version,
});

// Today in UTC. Near midnight this can be a day ahead of Nassau, which only matters for a
// baby born that evening.
const todayUtc = () => new Date().toISOString().slice(0, 10);

const passengerFields = {
  fullName: z
    .string()
    .trim()
    .min(1, "Enter the passenger's full name as on their passport.")
    .max(200, "Keep the name under 200 characters."),
  type: z.enum(passengerType.enumValues, { error: "Choose adult, child or infant." }),
  // Optional: suppliers usually ask for it only for children and infants.
  dateOfBirth: z.iso
    .date({ error: "Enter a valid date of birth." })
    .refine((value) => value <= todayUtc(), "Date of birth can't be in the future.")
    .nullable()
    .optional(),
};

export const createPassengerBody = z.object(passengerFields);
type CreatePassengerBody = z.infer<typeof createPassengerBody>;

const patchPassengerBody = z
  .object(passengerFields)
  .partial()
  .extend({ version: z.number().int().positive() });

const bookingFull = (passengerCount: number) =>
  new AppError(
    409,
    "BOOKING_FULL",
    `This booking is for ${passengerCount} ${passengerCount === 1 ? "passenger" : "passengers"}. Edit the booking to add more.`,
  );

// The booking row stays locked until the transaction ends, so two adds sent at once
// (a double click) are counted one after the other and can't both pass the cap.
async function requireRoomForPassenger(tx: Tx, bookingId: string) {
  const [booking] = await tx
    .select({ archivedAt: bookings.archivedAt, passengerCount: bookings.passengerCount })
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .for("update");
  if (!booking) throw notFound();
  if (booking.archivedAt) throw bookingArchived();
  const [added] = await tx
    .select({ total: count() })
    .from(passengers)
    .where(eq(passengers.bookingId, bookingId));
  if ((added?.total ?? 0) >= booking.passengerCount) throw bookingFull(booking.passengerCount);
}

async function findPassenger(tx: Tx | typeof db, id: string) {
  const [row] = await tx.select().from(passengers).where(eq(passengers.id, id));
  if (!row) throw notFound();
  return row;
}

export async function listPassengers(bookingId: string) {
  await findBooking(bookingId);
  const rows = await db
    .select()
    .from(passengers)
    .where(eq(passengers.bookingId, bookingId))
    .orderBy(asc(passengers.createdAt), asc(passengers.id));
  return rows.map(toPassengerDto);
}

export async function addPassenger(
  bookingId: string,
  body: CreatePassengerBody,
  actorId: string,
  requestId: string,
) {
  const row = await db.transaction(async (tx) => {
    await requireRoomForPassenger(tx, bookingId);
    const [created] = await tx
      .insert(passengers)
      .values({ ...body, bookingId })
      .returning();
    if (!created) throw new Error("Passenger insert returned no row");
    // Audit events never hold the passenger's name or date of birth.
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "passenger.added",
      entityType: "passenger",
      entityId: created.id,
      metadata: { bookingId },
      requestId,
    });
    return created;
  });
  return toPassengerDto(row);
}

export const passengerRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .patch("/:id", validate("json", patchPassengerBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    const row = await db.transaction(async (tx) => {
      const current = await findPassenger(tx, id);
      await requireEditableBooking(tx, current.bookingId);
      if (current.version !== version) throw versionConflict();
      const [updated] = await tx
        .update(passengers)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(passengers.id, id), eq(passengers.version, version)))
        .returning();
      if (!updated) throw versionConflict();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "passenger.updated",
        entityType: "passenger",
        entityId: id,
        metadata: { bookingId: current.bookingId, fields: Object.keys(changes) },
        requestId: c.get("requestId"),
      });
      return updated;
    });
    return c.json({ data: toPassengerDto(row) });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const current = await findPassenger(tx, id);
      await requireEditableBooking(tx, current.bookingId);
      // Erased, not hidden: a passenger is personal data, not a money record (Handover PRD A19).
      await tx.delete(passengers).where(eq(passengers.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "passenger.removed",
        entityType: "passenger",
        entityId: id,
        metadata: { bookingId: current.bookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
