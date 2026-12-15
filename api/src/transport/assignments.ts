import { and, asc, between, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { addDays, formatClock } from "../dates";
import { db, type Tx } from "../db/client";
import {
  drivers,
  MAX_LEG_MINUTES,
  MIN_LEG_MINUTES,
  transportBookings,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";
import { AppError, type FieldErrors, notFound, versionConflict } from "../http/errors";
import { optionalText } from "./fields";
import { endTimeOf, legsOverlap, legWindow } from "./overlap";

const LENGTH_MESSAGE = "Set an end time 15 minutes to 12 hours after the pickup.";

export const assignmentsBody = z.object({
  legs: z
    .array(
      z.object({
        id: z.uuid(),
        version: z.number().int().positive(),
        driverId: z.uuid("Choose a driver.").nullable(),
        durationMinutes: z
          .number({ error: LENGTH_MESSAGE })
          .int(LENGTH_MESSAGE)
          .min(MIN_LEG_MINUTES, LENGTH_MESSAGE)
          .max(MAX_LEG_MINUTES, LENGTH_MESSAGE),
        note: optionalText(500, "Keep the note under 500 characters."),
        confirmOverlap: z.boolean().default(false),
      }),
    )
    .min(1, "Choose at least one leg.")
    .max(100, "Save at most 100 legs at once.")
    .refine((legs) => new Set(legs.map((leg) => leg.id)).size === legs.length, {
      message: "Each leg can appear once.",
    }),
});

type Assignment = z.infer<typeof assignmentsBody>["legs"][number];
type LegRow = typeof transportLegs.$inferSelect;

const legClosed = () =>
  new AppError(409, "LEG_CLOSED", "One of these legs is done or cancelled. Reload the day.");

// Locking the drivers first makes two staff who give one driver work at the same moment take
// turns, so the second one's overlap check sees the first one's save.
async function lockDrivers(tx: Tx, assignments: Assignment[]) {
  const ids = [...new Set(assignments.flatMap((leg) => leg.driverId ?? []))];
  if (ids.length === 0) return new Map<string, typeof drivers.$inferSelect>();
  const rows = await tx
    .select()
    .from(drivers)
    .where(inArray(drivers.id, ids))
    .orderBy(asc(drivers.id))
    .for("update");
  return new Map(rows.map((row) => [row.id, row]));
}

// Only legs of accepted transfers: the join leaves the others out, so they answer 404.
async function lockLegs(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({ leg: transportLegs })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(inArray(transportLegs.id, ids))
    .orderBy(asc(transportLegs.id))
    .for("update", { of: transportLegs });
  return new Map(rows.map(({ leg }) => [leg.id, leg]));
}

// Every unfinished ride of these drivers on these days and the days either side.
async function driverRides(tx: Tx, driverIds: string[], dates: string[]) {
  const sorted = [...dates].sort();
  const first = sorted.at(0) ?? "";
  const last = sorted.at(-1) ?? "";
  return tx
    .select({
      leg: transportLegs,
      driverName: drivers.name,
      guestName: transportRequests.guestName,
      reference: transportRequests.reference,
    })
    .from(transportLegs)
    .innerJoin(drivers, eq(drivers.id, transportLegs.driverId))
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportLegs.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .where(
      and(
        inArray(transportLegs.driverId, driverIds),
        eq(transportLegs.status, "assigned"),
        between(transportLegs.serviceDate, addDays(first, -1), addDays(last, 1)),
      ),
    );
}

type Ride = Awaited<ReturnType<typeof driverRides>>[number];

function overlapMessage(mine: LegRow, other: Ride) {
  const startedFirst = legWindow(other.leg).start <= legWindow(mine).start;
  const when = startedFirst
    ? `until ${formatClock(endTimeOf(other.leg))}`
    : `from ${formatClock(other.leg.pickupTime)}`;
  return `${other.driverName} is busy ${when} with ${other.guestName} (${other.reference}).`;
}

// The later of two rides; the id settles two that start together.
const comesLater = (a: LegRow, b: LegRow) => {
  const difference = legWindow(a).start - legWindow(b).start;
  return difference > 0 || (difference === 0 && a.id > b.id);
};

// Overlaps nobody confirmed, keyed by leg. `checked` holds the rides whose driver or length
// changed in this save. When both rides of a pair changed, the later one carries the message,
// and confirming either one is enough.
async function findOverlaps(tx: Tx, checked: { leg: LegRow; confirmed: boolean }[]) {
  const problems: FieldErrors = {};
  if (checked.length === 0) return problems;
  const rides = await driverRides(
    tx,
    [...new Set(checked.flatMap(({ leg }) => leg.driverId ?? []))],
    checked.map(({ leg }) => leg.serviceDate),
  );
  const changed = new Map(checked.map((item) => [item.leg.id, item]));
  for (const { leg, confirmed } of checked) {
    for (const other of rides) {
      if (other.leg.id === leg.id || other.leg.driverId !== leg.driverId) continue;
      if (!legsOverlap(leg, other.leg)) continue;
      const otherChange = changed.get(other.leg.id);
      if (confirmed || otherChange?.confirmed) continue;
      if (otherChange && comesLater(other.leg, leg)) continue;
      problems[leg.id] = [overlapMessage(leg, other)];
      break;
    }
  }
  return problems;
}

// Saves a day's assignments, all or nothing (spec, "Assignment and overlaps").
export async function saveAssignments(
  assignments: Assignment[],
  actorId: string,
  requestId: string,
) {
  await db.transaction(async (tx) => {
    const driverById = await lockDrivers(tx, assignments);
    const legById = await lockLegs(
      tx,
      assignments.map((leg) => leg.id),
    );

    const changes = assignments.map((next) => {
      const before = legById.get(next.id);
      if (!before) throw notFound();
      if (before.version !== next.version) throw versionConflict();
      if (before.status === "completed" || before.status === "cancelled") throw legClosed();
      return { next, before, driverChanged: next.driverId !== before.driverId };
    });
    const refused: FieldErrors = {};
    for (const { next, driverChanged } of changes) {
      // A leg may keep a driver who was made inactive after the ride's day passed.
      if (!next.driverId || !driverChanged) continue;
      if (driverById.get(next.driverId)?.status !== "active") {
        refused[next.id] = ["Choose an active driver."];
      }
    }
    if (Object.keys(refused).length > 0) {
      throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", refused);
    }

    const checked: { leg: LegRow; confirmed: boolean }[] = [];
    for (const { next, before, driverChanged } of changes) {
      const [saved] = await tx
        .update(transportLegs)
        .set({
          status: next.driverId ? "assigned" : "pending",
          driverId: next.driverId,
          durationMinutes: next.durationMinutes,
          assignmentNote: next.note,
          // One driver's pay must never show against another's name.
          ...(driverChanged ? { driverPayableMinor: null } : {}),
          version: before.version + 1,
        })
        .where(eq(transportLegs.id, next.id))
        .returning();
      if (!saved) throw new Error(`Leg ${next.id} disappeared while locked`);
      const lengthChanged = next.durationMinutes !== before.durationMinutes;
      if (saved.driverId && (driverChanged || lengthChanged)) {
        checked.push({ leg: saved, confirmed: next.confirmOverlap });
      }
      await writeAudit(tx, {
        actorUserId: actorId,
        action: !driverChanged
          ? "transport_leg.assignment_updated"
          : next.driverId
            ? "transport_leg.assigned"
            : "transport_leg.unassigned",
        entityType: "transport_leg",
        entityId: next.id,
        metadata: {
          driverId: next.driverId,
          previousDriverId: before.driverId,
          durationMinutes: next.durationMinutes,
          overlapConfirmed: next.confirmOverlap,
          ...(driverChanged && before.driverPayableMinor !== null
            ? { clearedPayableMinor: before.driverPayableMinor }
            : {}),
        },
        requestId,
      });
    }

    // Checked after the updates, so rides moved in this same save count as moved. Throwing
    // rolls everything back.
    const overlaps = await findOverlaps(tx, checked);
    if (Object.keys(overlaps).length > 0) {
      throw new AppError(
        409,
        "DRIVER_OVERLAP",
        "A driver has two rides at the same time. Nothing was saved.",
        overlaps,
      );
    }
  });
}
