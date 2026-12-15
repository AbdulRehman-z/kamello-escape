import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import {
  bookingAdjustments,
  bookingStatus,
  bookings,
  bookingType,
  clients,
  MAX_MINOR,
  passengers,
  users,
} from "../db/schema";
import { uploadLimit } from "../files";
import { AppError, versionConflict } from "../http/errors";
import { likePattern, listQuery } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { addComponent, createComponentBody, listComponents } from "./components";
import { listDocuments, uploadDocument, uploadDocumentBody } from "./documents";
import { addPassenger, createPassengerBody, listPassengers } from "./passengers";
import {
  bookingArchived,
  datesInOrder,
  datesMessage,
  endDateError,
  findBooking,
  listBookings,
  optionalText,
  requireOpenClient,
  toBookingDto,
} from "./queries";

// Currency and tax rules are still open (Handover PRD §7). Add a code here once approved.
const currencies = ["USD"] as const;

const bookingFields = {
  title: z
    .string()
    .trim()
    .min(1, "Enter the trip title.")
    .max(200, "Keep the title under 200 characters."),
  type: z.enum(bookingType.enumValues, { error: "Choose a booking type." }),
  destination: z
    .string()
    .trim()
    .min(1, "Enter the destination.")
    .max(200, "Keep the destination under 200 characters."),
  startDate: z.iso.date({ error: "Enter the start date." }),
  endDate: z.iso.date({ error: "Enter the end date." }),
  passengerCount: z
    .number({ error: "Enter the number of passengers." })
    .int("Enter a whole number of passengers.")
    .min(1, "A booking needs at least 1 passenger.")
    .max(999, "Enter 999 passengers or fewer."),
  totalMinor: z
    .number({ error: "Enter the booking total." })
    .int("Enter the total in whole cents.")
    .min(0, "The total can't be negative.")
    .max(MAX_MINOR, "Enter a total of $1,000,000,000.00 or less."),
  notes: optionalText(2000, "Keep the notes under 2,000 characters."),
};

const createBody = z
  .object({
    clientId: z.uuid({ error: "Choose a client." }),
    ...bookingFields,
    currency: z.enum(currencies, { error: "Bookings are in US dollars (USD)." }),
    status: z.enum(["draft", "pending"], { error: "A new booking starts as a draft or pending." }),
  })
  .refine(datesInOrder, datesMessage);

const patchBody = z
  .object(bookingFields)
  .partial()
  .extend({
    status: z.enum(bookingStatus.enumValues, { error: "Choose a status." }).optional(),
    // Required only when the total changes outside Draft. Checked in the handler.
    reason: z.string().trim().max(1000, "Keep the reason under 1,000 characters.").optional(),
    version: z.number().int().positive(),
  })
  .refine(datesInOrder, datesMessage);

const listParams = listQuery.extend({
  status: z.enum(bookingStatus.enumValues).optional(),
  type: z.enum(bookingType.enumValues).optional(),
  clientId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  // "true" lists archived bookings only. Without it, archived bookings are hidden.
  archived: z.enum(["true"]).optional(),
});

const reasonRequired = () =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    reason: ["Give a reason for changing the total. It is kept with the booking's history."],
  });

const passengerCountBelowList = (added: number) =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    passengerCount: [
      `${added} ${added === 1 ? "passenger is" : "passengers are"} already added. Remove passengers before lowering the count below that.`,
    ],
  });

export const bookingRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status, type, clientId, from, to, archived } = c.req.valid("query");
    const filters: SQL[] = [
      archived ? isNotNull(bookings.archivedAt) : isNull(bookings.archivedAt),
    ];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(bookings.reference, pattern),
        ilike(bookings.title, pattern),
        ilike(bookings.destination, pattern),
        ilike(clients.name, pattern),
      );
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(bookings.status, status));
    if (type) filters.push(eq(bookings.type, type));
    if (clientId) filters.push(eq(bookings.clientId, clientId));
    if (from) filters.push(gte(bookings.startDate, from));
    if (to) filters.push(lte(bookings.startDate, to));
    return c.json(await listBookings(and(...filters), page, limit));
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const id = await db.transaction(async (tx) => {
      await requireOpenClient(tx, body.clientId);
      const [created] = await tx
        .insert(bookings)
        .values({ ...body, createdBy: actor.id })
        .returning({ id: bookings.id, reference: bookings.reference });
      if (!created) throw new Error("Booking insert returned no row");
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.created",
        entityType: "booking",
        entityId: created.id,
        metadata: { reference: created.reference },
        requestId: c.get("requestId"),
      });
      return created.id;
    });
    return c.json({ data: toBookingDto(await findBooking(id)) }, 201);
  })
  .get("/:id", async (c) => {
    return c.json({ data: toBookingDto(await findBooking(parseId(c.req.param("id")))) });
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, reason, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { booking } = await findBooking(id, tx);
      if (booking.archivedAt) throw bookingArchived();
      if (booking.version !== version) throw versionConflict();
      if ((changes.endDate ?? booking.endDate) < (changes.startDate ?? booking.startDate)) {
        throw endDateError();
      }
      // While a booking is a draft, staff are still pricing it. After that, every total
      // change needs a reason and leaves a permanent adjustment (Handover PRD §4).
      const totalChanged =
        changes.totalMinor !== undefined && changes.totalMinor !== booking.totalMinor;
      const needsAdjustment = totalChanged && booking.status !== "draft";
      if (needsAdjustment && !reason) throw reasonRequired();

      const [updated] = await tx
        .update(bookings)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(bookings.id, id), eq(bookings.version, version)))
        .returning({ totalMinor: bookings.totalMinor });
      if (!updated) throw versionConflict();
      // Counted after the update: the update locks the booking row, so a passenger added at the
      // same moment is either already counted here or waits and then meets the new cap.
      if (changes.passengerCount !== undefined) {
        const [added] = await tx
          .select({ total: count() })
          .from(passengers)
          .where(eq(passengers.bookingId, id));
        const total = added?.total ?? 0;
        if (changes.passengerCount < total) throw passengerCountBelowList(total);
      }

      if (needsAdjustment && reason) {
        await tx.insert(bookingAdjustments).values({
          bookingId: id,
          previousTotalMinor: booking.totalMinor,
          newTotalMinor: updated.totalMinor,
          deltaMinor: updated.totalMinor - booking.totalMinor,
          currency: booking.currency,
          reason,
          actorUserId: actor.id,
        });
      }
      const metadata: Record<string, unknown> = { fields: Object.keys(changes) };
      if (changes.status && changes.status !== booking.status) {
        metadata.status = { from: booking.status, to: changes.status };
      }
      if (totalChanged) metadata.totalMinor = { from: booking.totalMinor, to: updated.totalMinor };
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.updated",
        entityType: "booking",
        entityId: id,
        metadata,
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toBookingDto(await findBooking(id)) });
  })
  .get("/:id/adjustments", async (c) => {
    const id = parseId(c.req.param("id"));
    await findBooking(id);
    const rows = await db
      .select({ adjustment: bookingAdjustments, actorName: users.name })
      .from(bookingAdjustments)
      .innerJoin(users, eq(users.id, bookingAdjustments.actorUserId))
      .where(eq(bookingAdjustments.bookingId, id))
      .orderBy(desc(bookingAdjustments.createdAt), desc(bookingAdjustments.id));
    return c.json({
      data: rows.map(({ adjustment, actorName }) => ({
        id: adjustment.id,
        previousTotalMinor: adjustment.previousTotalMinor,
        newTotalMinor: adjustment.newTotalMinor,
        deltaMinor: adjustment.deltaMinor,
        currency: adjustment.currency,
        reason: adjustment.reason,
        actorName,
        createdAt: adjustment.createdAt,
      })),
    });
  })
  .get("/:id/components", async (c) => {
    return c.json({ data: await listComponents(parseId(c.req.param("id"))) });
  })
  .post("/:id/components", validate("json", createComponentBody), async (c) => {
    const bookingId = parseId(c.req.param("id"));
    const data = await addComponent(
      bookingId,
      c.req.valid("json"),
      c.get("user").id,
      c.get("requestId"),
    );
    return c.json({ data }, 201);
  })
  .get("/:id/passengers", async (c) => {
    return c.json({ data: await listPassengers(parseId(c.req.param("id"))) });
  })
  .post("/:id/passengers", validate("json", createPassengerBody), async (c) => {
    const bookingId = parseId(c.req.param("id"));
    const data = await addPassenger(
      bookingId,
      c.req.valid("json"),
      c.get("user").id,
      c.get("requestId"),
    );
    return c.json({ data }, 201);
  })
  .get("/:id/documents", async (c) => {
    return c.json({ data: await listDocuments(parseId(c.req.param("id"))) });
  })
  .post("/:id/documents", uploadLimit, validate("form", uploadDocumentBody), async (c) => {
    const document = await uploadDocument(
      parseId(c.req.param("id")),
      c.req.valid("form"),
      c.get("user").id,
      c.get("requestId"),
    );
    return c.json({ data: document }, 201);
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { booking } = await findBooking(id, tx);
      if (booking.archivedAt) return; // already archived: nothing changes
      await tx
        .update(bookings)
        // Bump version so an edit opened before the archive cannot silently go through.
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${bookings.version} + 1`,
        })
        .where(eq(bookings.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.archived",
        entityType: "booking",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  .post("/:id/restore", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { booking } = await findBooking(id, tx);
      if (!booking.archivedAt) return; // not archived: nothing changes
      await tx
        .update(bookings)
        .set({ archivedAt: null, archivedBy: null, version: sql`${bookings.version} + 1` })
        .where(eq(bookings.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.restored",
        entityType: "booking",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
