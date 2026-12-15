import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { fieldProblem } from "../bookings/queries";
import { formatDay, todayInNassau } from "../dates";
import { db } from "../db/client";
import { transportBookings, transportLegs } from "../db/schema";
import { AppError, type FieldErrors } from "../http/errors";
import { optionalText } from "./fields";
import { driverPayablesBody, NO_DRIVER, savePayables } from "./payables";
import { lockLegs, lockTransfer, requireOpen } from "./transfers";

type LegRow = typeof transportLegs.$inferSelect;

export const completionNotes = optionalText(2000, "Keep the notes under 2,000 characters.");

export const completeBody = z.object({
  version: z.number().int().positive(),
  completedOn: z.iso.date({ error: "Pick the date the trip was completed." }),
  driverPayables: driverPayablesBody,
  completionNotes,
});

// From the last leg's day to today. Cancelled legs don't count.
export function checkCompletedOn(completedOn: string, legs: LegRow[]) {
  if (completedOn > todayInNassau()) {
    throw fieldProblem("completedOn", "The completed date can't be in the future.");
  }
  const lastDay = legs
    .filter((leg) => leg.status !== "cancelled")
    .map((leg) => leg.serviceDate)
    .sort()
    .at(-1);
  if (lastDay && completedOn < lastDay) {
    throw fieldProblem(
      "completedOn",
      `The last leg is on ${formatDay(lastDay)}. Pick that day or a later one.`,
    );
  }
}

// Every ride that happened needs a driver and what that driver is owed, even if it's 0.
export function checkLegsReady(legs: LegRow[]) {
  const problems: FieldErrors = {};
  for (const leg of legs) {
    if (leg.status === "cancelled") continue;
    if (!leg.driverId) problems[`payable.${leg.id}`] = [NO_DRIVER];
    else if (leg.driverPayableMinor === null) {
      problems[`payable.${leg.id}`] = ["Enter what the driver is owed, even if it's 0.00."];
    }
  }
  if (Object.keys(problems).length > 0) {
    throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", problems);
  }
}

type Audit = { actorUserId: string; requestId: string };

// "Mark completed" saves A35's form and closes the trip in one transaction.
export async function completeTransfer(
  id: string,
  body: z.infer<typeof completeBody>,
  audit: Audit,
) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id, body.version);
    requireOpen(transfer);
    const locked = await lockLegs(tx, transfer.quoteId);
    const legs = await savePayables(tx, locked, body.driverPayables, audit);
    checkLegsReady(legs);
    checkCompletedOn(body.completedOn, legs);
    for (const leg of legs) {
      if (leg.status !== "assigned") continue;
      await tx
        .update(transportLegs)
        .set({ status: "completed", version: leg.version + 1 })
        .where(eq(transportLegs.id, leg.id));
    }
    await tx
      .update(transportBookings)
      .set({
        status: "completed",
        completedOn: body.completedOn,
        completionNotes: body.completionNotes,
        version: body.version + 1,
      })
      .where(eq(transportBookings.id, id));
    await writeAudit(tx, {
      ...audit,
      action: "transport_booking.completed",
      entityType: "transport_booking",
      entityId: id,
      metadata: { completedOn: body.completedOn },
    });
  });
}

// Undoes "Mark completed". The rides happened, so their legs stay done.
export async function reopenTransfer(id: string, version: number, audit: Audit) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id, version);
    if (transfer.status !== "completed") {
      throw new AppError(409, "TRANSFER_NOT_COMPLETED", "This trip isn't completed.");
    }
    await tx
      .update(transportBookings)
      .set({ status: "in_progress", completedOn: null, version: version + 1 })
      .where(eq(transportBookings.id, id));
    await writeAudit(tx, {
      ...audit,
      action: "transport_booking.reopened",
      entityType: "transport_booking",
      entityId: id,
      metadata: { completedOn: transfer.completedOn },
    });
  });
}
