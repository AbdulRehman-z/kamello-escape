import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem, optionalText } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { todayInNassau } from "../dates";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import {
  bookings,
  commissionAdjustments,
  commissionStatus,
  commissions,
  MAX_MINOR,
  suppliers,
} from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { commissionCsv } from "./export";
import { adjustmentAmounts, commissionAmounts } from "./math";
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
import { commissionSummary } from "./summary";

const listParams = listQuery.extend({
  status: z.enum(commissionStatus.enumValues).optional(),
  supplierId: z.uuid().optional(),
  bookingId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

const exportParams = listParams.omit({ page: true, limit: true });

const summaryParams = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    supplierId: z.uuid().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: "The end date can't be before the start date.",
    path: ["to"],
  });

// One row per booking and supplier stays small, so the file is built on the request.
const EXPORT_MAX_ROWS = 10_000;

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

const adjustmentBody = z.object({
  grossDeltaMinor: z
    .number({ error: "Enter the change to the gross commission." })
    .int("Enter the change in whole cents.")
    .min(-MAX_MINOR, "Enter a change of $1,000,000,000.00 or less.")
    .max(MAX_MINOR, "Enter a change of $1,000,000,000.00 or less.")
    .refine((value) => value !== 0, "Enter a change other than zero."),
  reason: z
    .string({ error: "Give a reason for the adjustment." })
    .trim()
    .min(1, "Give a reason for the adjustment.")
    .max(500, "Keep the reason under 500 characters."),
  version: z.number().int().positive(),
});

const markReceivedBody = z.object({
  records: z
    .array(z.object({ id: z.uuid(), version: z.number().int().positive() }), {
      error: "Choose the records to mark received.",
    })
    .min(1, "Choose at least one record.")
    .max(100, "Mark up to 100 records at a time.")
    .refine(
      (records) => new Set(records.map((record) => record.id)).size === records.length,
      "Each record can only be listed once.",
    ),
  receivedOn,
  paymentReference,
});

const recordsChanged = (names: string[]) =>
  new AppError(
    409,
    "RECORDS_CHANGED",
    `These records were changed by someone else or are already received: ${names.join(", ")}. Reload, then try again.`,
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
  // One supplier remittance often pays several records (spec, "Received status").
  .get("/summary", validate("query", summaryParams), async (c) => {
    return c.json({ data: await commissionSummary(c.req.valid("query")) });
  })
  .get("/export", validate("query", exportParams), async (c) => {
    const where = recordWhere(c.req.valid("query"));
    if ((await countRecords(where)) > EXPORT_MAX_ROWS) {
      throw new AppError(422, "TOO_MANY_ROWS", "Too many rows to export. Narrow the dates.");
    }
    const rows = await selectRecords()
      .where(where)
      .orderBy(...recordOrder);
    return c.body(commissionCsv(rows.map(toRecordListItem)), 200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="commission-${todayInNassau()}.csv"`,
    });
  })
  .post("/mark-received", validate("json", markReceivedBody), async (c) => {
    const { records, receivedOn: day, paymentReference: reference } = c.req.valid("json");
    const actor = c.get("user");
    const ids = records.map((record) => record.id);
    await db.transaction(async (tx) => {
      // Locked in id order, so two bulk actions over the same records wait for each other
      // instead of deadlocking. Only the commission rows are locked.
      const rows = await tx
        .select({
          id: commissions.id,
          version: commissions.version,
          status: commissions.status,
          bookingReference: bookings.reference,
          supplierName: suppliers.name,
        })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
        .where(inArray(commissions.id, ids))
        .orderBy(asc(commissions.id))
        .for("update", { of: commissions });
      if (rows.length !== ids.length) throw notFound();
      const sent = new Map(records.map((record) => [record.id, record.version]));
      const blocked = rows.filter(
        (row) => row.status === "received" || row.version !== sent.get(row.id),
      );
      if (blocked.length > 0) {
        throw recordsChanged(blocked.map((row) => `${row.bookingReference} · ${row.supplierName}`));
      }
      await tx
        .update(commissions)
        .set({
          status: "received",
          receivedOn: day,
          paymentReference: reference ?? null,
          version: sql`${commissions.version} + 1`,
        })
        .where(inArray(commissions.id, ids));
      for (const row of rows) {
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "commission.marked_received",
          entityType: "commission",
          entityId: row.id,
          metadata: { receivedOn: day, paymentReference: reference ?? null },
          requestId: c.get("requestId"),
        });
      }
    });
    return c.json({ data: { count: records.length } });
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
  })
  .post("/:id/adjustments", validate("json", adjustmentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { grossDeltaMinor, reason, version } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      // The record row stays locked until the transaction ends, so two adjustments sent at once
      // are checked one after the other and the second meets the new version.
      const [record] = await tx
        .select()
        .from(commissions)
        .where(eq(commissions.id, id))
        .for("update");
      if (!record) throw notFound();
      if (record.version !== version) throw versionConflict();
      const [sums] = await tx
        .select({
          gross: sql<number>`coalesce(sum(${commissionAdjustments.grossDeltaMinor}), 0)`.mapWith(
            Number,
          ),
          host: sql<number>`coalesce(sum(${commissionAdjustments.hostDeltaMinor}), 0)`.mapWith(
            Number,
          ),
        })
        .from(commissionAdjustments)
        .where(eq(commissionAdjustments.commissionId, id));
      const current = {
        grossMinor: record.grossMinor + (sums?.gross ?? 0),
        hostMinor: record.hostMinor + (sums?.host ?? 0),
      };
      const change = adjustmentAmounts(grossDeltaMinor, termsOf(record), current);
      const gross = current.grossMinor + change.grossMinor;
      const host = current.hostMinor + change.hostMinor;
      if (gross < 0) {
        throw fieldProblem("grossDeltaMinor", "This would take the commission below zero.");
      }
      if (host > gross) {
        throw fieldProblem(
          "grossDeltaMinor",
          "This would leave the host share above the commission.",
        );
      }
      await tx.insert(commissionAdjustments).values({
        commissionId: id,
        grossDeltaMinor: change.grossMinor,
        hostDeltaMinor: change.hostMinor,
        netDeltaMinor: change.netMinor,
        currency: record.currency,
        reason,
        actorUserId: actor.id,
      });
      // A new version, so a second submit of the same form answers 409.
      await tx
        .update(commissions)
        .set({ version: version + 1 })
        .where(eq(commissions.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "commission.adjusted",
        entityType: "commission",
        entityId: id,
        metadata: {
          grossDeltaMinor: change.grossMinor,
          hostDeltaMinor: change.hostMinor,
          netDeltaMinor: change.netMinor,
          reason,
        },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await recordDetail(id) }, 201);
  });
