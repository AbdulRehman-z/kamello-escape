import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem, optionalText } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { todayInNassau } from "../dates";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { commissionStatus, commissions, MAX_MINOR } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { commissionAmounts } from "./math";
import {
  countRecords,
  findApplicableRule,
  noRuleApplies,
  recordDetail,
  recordOrder,
  recordWhere,
  requireOpenBooking,
  requireSupplierOnBooking,
  selectRecords,
  termsOf,
  toRecordListItem,
} from "./queries";

const listParams = listQuery.extend({
  status: z.enum(commissionStatus.enumValues).optional(),
  supplierId: z.uuid().optional(),
  bookingId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

const createBody = z.object({
  bookingId: z.uuid({ error: "Choose a booking." }),
  supplierId: z.uuid({ error: "Choose a supplier." }),
  baseMinor: z
    .number({ error: "Enter the eligible base." })
    .int("Enter the base in whole cents.")
    .min(1, "Enter an eligible base of at least $0.01.")
    .max(MAX_MINOR, "Enter an eligible base of $1,000,000,000.00 or less."),
  expectedOn: z.iso.date({ error: "Enter a valid date." }).nullish(),
});

// The day the supplier paid: today or earlier in Nassau.
const receivedOn = z.iso
  .date({ error: "Enter the date the supplier paid." })
  .refine((value) => value <= todayInNassau(), "The received date can't be in the future.");
const paymentReference = optionalText(200, "Keep the payment reference under 200 characters.");

// Strict: the rule copy and the amounts change only through adjustments (spec, "Records").
const patchBody = z.strictObject(
  {
    status: z
      .enum(commissionStatus.enumValues, { error: "Choose pending or received." })
      .optional(),
    receivedOn: receivedOn.optional(),
    paymentReference,
    expectedOn: z.iso.date({ error: "Enter a valid date." }).nullish(),
    version: z.number().int().positive(),
  },
  {
    error:
      "Only the status, received date, payment reference and expected date can change. Amounts change through adjustments.",
  },
);

const recordExists = () =>
  new AppError(
    409,
    "COMMISSION_EXISTS",
    "This booking already has a commission record for this supplier.",
  );

export const commissionRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, ...filters } = c.req.valid("query");
    const where = recordWhere(filters);
    const [rows, total] = await Promise.all([
      selectRecords()
        .where(where)
        .orderBy(...recordOrder)
        .limit(limit)
        .offset(offset(page, limit)),
      countRecords(where),
    ]);
    return c.json({ data: rows.map(toRecordListItem), meta: pageMeta(page, limit, total) });
  })
  .get("/:id", async (c) => {
    return c.json({ data: await recordDetail(parseId(c.req.param("id"))) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const id = await db
      .transaction(async (tx) => {
        await requireOpenBooking(tx, body.bookingId);
        await requireSupplierOnBooking(tx, body.bookingId, body.supplierId);
        const applicable = await findApplicableRule(tx, body.bookingId, body.supplierId);
        if (!applicable) throw noRuleApplies(422);
        const { rule } = applicable;
        // The snapshot: the rule's terms, copied, so later rule edits never change this record.
        const terms = termsOf(rule);
        const amounts = commissionAmounts(body.baseMinor, terms);
        if (amounts.hostMinor > amounts.grossMinor) {
          throw fieldProblem("baseMinor", "The fixed host share is more than the commission.");
        }
        const [created] = await tx
          .insert(commissions)
          .values({
            bookingId: body.bookingId,
            supplierId: body.supplierId,
            ruleId: rule.id,
            ...terms,
            hostAgencyId: rule.hostAgencyId,
            baseMinor: body.baseMinor,
            ...amounts,
            currency: rule.currency,
            expectedOn: body.expectedOn ?? null,
            createdBy: actor.id,
          })
          .returning({ id: commissions.id });
        if (!created) throw new Error("Commission insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "commission.created",
          entityType: "commission",
          entityId: created.id,
          metadata: {
            bookingId: body.bookingId,
            supplierId: body.supplierId,
            ruleId: rule.id,
            baseMinor: body.baseMinor,
            ...amounts,
          },
          requestId: c.get("requestId"),
        });
        return created.id;
      })
      .catch((err: unknown) => {
        // One record per booking and supplier: the unique key lets one of two saves win.
        if (isUniqueViolation(err)) throw recordExists();
        throw err;
      });
    return c.json({ data: await recordDetail(id) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [current] = await tx.select().from(commissions).where(eq(commissions.id, id));
      if (!current) throw notFound();
      if (current.version !== version) throw versionConflict();
      const received = (changes.status ?? current.status) === "received";
      if (received && changes.expectedOn !== undefined) {
        throw fieldProblem(
          "expectedOn",
          "The expected date can only change while the commission is pending.",
        );
      }
      // Going back to pending clears the receipt (spec, "Undo received").
      const receipt = received
        ? {
            receivedOn: changes.receivedOn ?? current.receivedOn,
            paymentReference:
              changes.paymentReference === undefined
                ? current.paymentReference
                : changes.paymentReference,
          }
        : { receivedOn: null, paymentReference: null };
      if (received && !receipt.receivedOn) {
        throw fieldProblem("receivedOn", "Enter the date the supplier paid.");
      }
      const expectedOn = changes.expectedOn === undefined ? current.expectedOn : changes.expectedOn;
      const [updated] = await tx
        .update(commissions)
        .set({
          status: received ? "received" : "pending",
          ...receipt,
          expectedOn,
          version: version + 1,
        })
        .where(and(eq(commissions.id, id), eq(commissions.version, version)))
        .returning({ id: commissions.id });
      if (!updated) throw versionConflict();

      const audit = (action: string, metadata: Record<string, unknown>) =>
        writeAudit(tx, {
          actorUserId: actor.id,
          action,
          entityType: "commission",
          entityId: id,
          metadata,
          requestId: c.get("requestId"),
        });
      const receiptChanged =
        receipt.receivedOn !== current.receivedOn ||
        receipt.paymentReference !== current.paymentReference;
      if (received && receiptChanged) await audit("commission.marked_received", receipt);
      if (!received && current.status === "received") {
        await audit("commission.received_undone", {
          receivedOn: current.receivedOn,
          paymentReference: current.paymentReference,
        });
      }
      if (expectedOn !== current.expectedOn) {
        await audit("commission.expected_date_changed", {
          from: current.expectedOn,
          to: expectedOn,
        });
      }
    });
    return c.json({ data: await recordDetail(id) });
  });
