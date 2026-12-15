import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { fieldProblem } from "../bookings/queries";
import type { Tx } from "../db/client";
import { MAX_QUOTE_MINOR, transportLegs } from "../db/schema";
import { notFound, versionConflict } from "../http/errors";

type LegRow = typeof transportLegs.$inferSelect;

const AMOUNT_MESSAGE = "Enter the driver's pay, from $0.00 to $100,000.00.";

export const driverPayablesBody = z
  .array(
    z.object({
      legId: z.uuid(),
      version: z.number().int().positive(),
      // null clears it: not entered, which is not the same as 0.
      amountMinor: z
        .number({ error: AMOUNT_MESSAGE })
        .int(AMOUNT_MESSAGE)
        .min(0, AMOUNT_MESSAGE)
        .max(MAX_QUOTE_MINOR, AMOUNT_MESSAGE)
        .nullable(),
    }),
  )
  .max(2);

export const NO_DRIVER = "Assign a driver to this leg first.";

// Saves what each driver is owed. `legs` are the transfer's own legs, already locked, so a leg
// of another transfer answers 404. Returns the legs as they are afterwards.
export async function savePayables(
  tx: Tx,
  legs: LegRow[],
  payables: z.infer<typeof driverPayablesBody>,
  audit: { actorUserId: string; requestId: string },
): Promise<LegRow[]> {
  const current = new Map(legs.map((leg) => [leg.id, leg]));
  for (const { legId, version, amountMinor } of payables) {
    const leg = current.get(legId);
    if (!leg) throw notFound();
    if (leg.version !== version) throw versionConflict();
    if (leg.driverPayableMinor === amountMinor) continue;
    if (!leg.driverId) throw fieldProblem(`payable.${legId}`, NO_DRIVER);
    const [saved] = await tx
      .update(transportLegs)
      .set({ driverPayableMinor: amountMinor, version: version + 1 })
      .where(eq(transportLegs.id, legId))
      .returning();
    if (!saved) throw new Error(`Leg ${legId} disappeared while locked`);
    current.set(legId, saved);
    await writeAudit(tx, {
      ...audit,
      action: "transport_leg.payable_changed",
      entityType: "transport_leg",
      entityId: legId,
      metadata: { fromMinor: leg.driverPayableMinor, toMinor: amountMinor },
    });
  }
  return [...current.values()];
}
