import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { bookings, transportBookings, transportLegs } from "../db/schema";
import { uploadLimit } from "../files";
import { AppError } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { acceptQuote } from "./acceptance";
import { addAttachment, attachmentBody } from "./attachments";
import {
  checkCompletedOn,
  checkLegsReady,
  completeBody,
  completeTransfer,
  completionNotes,
  reopenTransfer,
} from "./completion";
import { addExpense, expenseBody } from "./expenses";
import { requiredText } from "./fields";
import { driverPayablesBody, savePayables } from "./payables";
import {
  lockLegs,
  lockTransfer,
  requireNotCancelled,
  requireOpen,
  transferDetail,
} from "./transfers";

const version = z.number().int().positive();

// The quote's version: the price staff are looking at is the one that gets accepted.
const acceptBody = z.object({ quoteId: z.uuid("Choose a quote."), version });

const patchBody = z.object({
  version,
  // "Completed" and "cancelled" need more than a status, so they have their own routes.
  status: z
    .enum(["scheduled", "in_progress"], { error: "Choose Scheduled or In progress." })
    .optional(),
  // null removes the link.
  bookingId: z.uuid("Choose a booking.").nullable().optional(),
  driverPayables: driverPayablesBody.optional(),
  completionNotes,
  completedOn: z.iso.date({ error: "Pick the date the trip was completed." }).optional(),
});

const cancelBody = z.object({
  version,
  reason: requiredText(
    500,
    "Give a reason for cancelling.",
    "Keep the reason under 500 characters.",
  ),
});

async function requireLinkableBooking(tx: Tx, id: string) {
  const [row] = await tx
    .select({ archivedAt: bookings.archivedAt })
    .from(bookings)
    .where(eq(bookings.id, id));
  if (!row) throw fieldProblem("bookingId", "Choose a booking.");
  if (row.archivedAt) {
    throw fieldProblem("bookingId", "This booking is archived. Choose another one.");
  }
}

export const transportBookingRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", acceptBody), async (c) => {
    const id = await db.transaction((tx) =>
      acceptQuote(tx, {
        ...c.req.valid("json"),
        actorId: c.get("user").id,
        requestId: c.get("requestId"),
      }),
    );
    return c.json({ data: { id } }, 201);
  })
  .get("/:id", async (c) => c.json({ data: await transferDetail(parseId(c.req.param("id"))) }))
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, status, bookingId, driverPayables, ...completion } = c.req.valid("json");
    const audit = {
      actorUserId: c.get("user").id,
      entityType: "transport_booking",
      entityId: id,
      requestId: c.get("requestId"),
    };
    await db.transaction(async (tx) => {
      const transfer = await lockTransfer(tx, id, version);
      requireNotCancelled(transfer);
      if (status && status !== transfer.status) {
        requireOpen(transfer);
        await writeAudit(tx, {
          ...audit,
          action: "transport_booking.status_changed",
          metadata: { from: transfer.status, to: status },
        });
      }
      if (bookingId !== undefined && bookingId !== transfer.bookingId) {
        if (bookingId) await requireLinkableBooking(tx, bookingId);
        await writeAudit(tx, {
          ...audit,
          action: bookingId ? "transport_booking.linked" : "transport_booking.unlinked",
          metadata: { bookingId, previousBookingId: transfer.bookingId },
        });
      }
      if (driverPayables || completion.completedOn) {
        const legs = await lockLegs(tx, transfer.quoteId);
        if (completion.completedOn) {
          if (transfer.status !== "completed") {
            throw fieldProblem("completedOn", "Mark the trip completed to set this date.");
          }
          checkCompletedOn(completion.completedOn, legs);
        }
        if (driverPayables) {
          const saved = await savePayables(tx, legs, driverPayables, {
            actorUserId: audit.actorUserId,
            requestId: audit.requestId,
          });
          // A completed trip keeps what completing it required.
          if (transfer.status === "completed") checkLegsReady(saved);
        }
      }
      const changedFields = Object.entries(completion)
        .filter(([, value]) => value !== undefined)
        .map(([field]) => field);
      if (changedFields.length > 0) {
        await writeAudit(tx, {
          ...audit,
          action: "transport_booking.updated",
          metadata: { fields: changedFields },
        });
      }
      await tx
        .update(transportBookings)
        .set({ status, bookingId, ...completion, version: version + 1 })
        .where(eq(transportBookings.id, id));
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/cancel", validate("json", cancelBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, reason } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const transfer = await lockTransfer(tx, id, version);
      requireOpen(transfer);
      const legs = await lockLegs(tx, transfer.quoteId);
      if (legs.some((leg) => leg.status === "completed")) {
        throw new AppError(
          409,
          "LEG_DONE",
          "One leg is already done. Cancel the other leg, then complete the trip.",
        );
      }
      for (const leg of legs) {
        await tx
          .update(transportLegs)
          .set({ status: "cancelled", version: leg.version + 1 })
          .where(eq(transportLegs.id, leg.id));
      }
      await tx
        .update(transportBookings)
        .set({
          status: "cancelled",
          cancelledAt: new Date(),
          cancelledBy: actor.id,
          cancelReason: reason,
          version: version + 1,
        })
        .where(eq(transportBookings.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_booking.cancelled",
        entityType: "transport_booking",
        entityId: id,
        metadata: { reason },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/complete", validate("json", completeBody), async (c) => {
    const id = parseId(c.req.param("id"));
    await completeTransfer(id, c.req.valid("json"), {
      actorUserId: c.get("user").id,
      requestId: c.get("requestId"),
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/reopen", validate("json", z.object({ version })), async (c) => {
    const id = parseId(c.req.param("id"));
    await reopenTransfer(id, c.req.valid("json").version, {
      actorUserId: c.get("user").id,
      requestId: c.get("requestId"),
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/expenses", validate("json", expenseBody), async (c) => {
    const id = parseId(c.req.param("id"));
    await addExpense(id, c.req.valid("json"), c.get("user").id, c.get("requestId"));
    return c.json({ data: await transferDetail(id) }, 201);
  })
  .post("/:id/attachments", uploadLimit, validate("form", attachmentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    await addAttachment(id, c.req.valid("form").file, c.get("user").id, c.get("requestId"));
    return c.json({ data: await transferDetail(id) }, 201);
  });
