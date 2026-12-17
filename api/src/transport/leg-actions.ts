import { eq } from "drizzle-orm";
import { writeAudit } from "../audit";
import { todayInNassau } from "../dates";
import { db, type Tx } from "../db/client";
import { type LegStatus, transportBookings, transportLegs } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { lockLegs, lockTransfer, requireOpen } from "./transfers";

type LegRow = typeof transportLegs.$inferSelect;
export type LegAction = "done" | "undo" | "cancel";

const refuse = (code: string, message: string) => new AppError(409, code, message);

// The status each action leads to, after checking the leg is in a state that allows it.
function nextStatus(action: LegAction, leg: LegRow, others: LegRow[]): LegStatus {
  if (action === "undo") {
    if (leg.status !== "completed") throw refuse("LEG_NOT_DONE", "This leg isn't marked done.");
    return "assigned";
  }
  if (leg.status === "completed" || leg.status === "cancelled") {
    throw refuse("LEG_CLOSED", "This leg is already done or cancelled.");
  }
  if (action === "cancel") {
    if (others.every((other) => other.status === "cancelled")) {
      throw refuse("LAST_LEG", "This is the transfer's only leg. Cancel the transfer instead.");
    }
    return "cancelled";
  }
  if (leg.status === "pending") {
    throw refuse("LEG_UNASSIGNED", "Assign a driver before marking this leg done.");
  }
  if (leg.serviceDate > todayInNassau()) {
    throw refuse("LEG_NOT_YET", "This leg can't be marked done before its day.");
  }
  return "completed";
}

const auditAction: Record<LegAction, string> = {
  done: "transport_leg.done",
  undo: "transport_leg.undone",
  cancel: "transport_leg.cancelled",
};

async function transferOfLeg(tx: Tx, legId: string) {
  const [row] = await tx
    .select({ id: transportBookings.id })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(eq(transportLegs.id, legId));
  if (!row) throw notFound();
  return row.id;
}

// Marks a leg done, undoes that, or cancels it. The transfer is locked first, so it can't be
// completed or cancelled at the same moment.
export async function changeLeg(
  legId: string,
  action: LegAction,
  version: number,
  actorId: string,
  requestId: string,
) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, await transferOfLeg(tx, legId));
    requireOpen(transfer);
    const legs = await lockLegs(tx, transfer.quoteId);
    const leg = legs.find((item) => item.id === legId);
    if (!leg) throw notFound();
    if (leg.version !== version) throw versionConflict();
    const status = nextStatus(
      action,
      leg,
      legs.filter((item) => item.id !== legId),
    );
    await tx
      .update(transportLegs)
      .set({ status, version: version + 1 })
      .where(eq(transportLegs.id, legId));
    await writeAudit(tx, {
      actorUserId: actorId,
      action: auditAction[action],
      entityType: "transport_leg",
      entityId: legId,
      metadata: { transportBookingId: transfer.id },
      requestId,
    });
  });
}
