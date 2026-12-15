import { and, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import {
  MAX_QUOTE_MINOR,
  transportBookings,
  transportExpenseCategory,
  transportExpenses,
  transportQuotes,
} from "../db/schema";
import { notFound } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { optionalText } from "./fields";
import { lockTransfer, requireNotCancelled } from "./transfers";

export const expenseBody = z.object({
  // The transfer's version. Adding an expense raises it, so a double submit is a 409.
  version: z.number().int().positive(),
  category: z.enum(transportExpenseCategory.enumValues, { error: "Choose a category." }),
  amountMinor: z
    .number({ error: "Enter the amount." })
    .int("Enter the amount in dollars and cents.")
    .min(1, "Enter an amount of at least $0.01.")
    .max(MAX_QUOTE_MINOR, "Keep the amount at $100,000.00 or less."),
  note: optionalText(500, "Keep the note under 500 characters."),
});

const raiseVersion = { version: sql`${transportBookings.version} + 1` };

export async function addExpense(
  transferId: string,
  { version, ...expense }: z.infer<typeof expenseBody>,
  actorId: string,
  requestId: string,
) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, transferId, version);
    requireNotCancelled(transfer);
    // Costs are in the currency the guest was charged.
    const [quote] = await tx
      .select({ currency: transportQuotes.currency })
      .from(transportQuotes)
      .where(eq(transportQuotes.id, transfer.quoteId));
    if (!quote) throw new Error(`Transfer ${transferId} has no quote`);
    const [created] = await tx
      .insert(transportExpenses)
      .values({
        ...expense,
        transportBookingId: transferId,
        currency: quote.currency,
        createdBy: actorId,
      })
      .returning({ id: transportExpenses.id });
    if (!created) throw new Error("Transport expense insert returned no row");
    await tx
      .update(transportBookings)
      .set(raiseVersion)
      .where(eq(transportBookings.id, transferId));
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "transport_expense.added",
      entityType: "transport_expense",
      entityId: created.id,
      metadata: {
        transportBookingId: transferId,
        category: expense.category,
        amountMinor: expense.amountMinor,
      },
      requestId,
    });
  });
}

export const transportExpenseRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const current = and(eq(transportExpenses.id, id), isNull(transportExpenses.removedAt));
      const [found] = await tx.select().from(transportExpenses).where(current);
      if (!found) throw notFound();
      requireNotCancelled(await lockTransfer(tx, found.transportBookingId));
      // Hidden, not deleted: an expense is a financial record.
      const [removed] = await tx
        .update(transportExpenses)
        .set({
          removedAt: new Date(),
          removedBy: actor.id,
          version: sql`${transportExpenses.version} + 1`,
        })
        .where(current)
        .returning({ id: transportExpenses.id });
      // Someone else removed it while this request waited for the lock.
      if (!removed) throw notFound();
      await tx
        .update(transportBookings)
        .set(raiseVersion)
        .where(eq(transportBookings.id, found.transportBookingId));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_expense.removed",
        entityType: "transport_expense",
        entityId: id,
        metadata: {
          transportBookingId: found.transportBookingId,
          category: found.category,
          amountMinor: found.amountMinor,
        },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
