import { and, asc, count, eq, isNull, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import {
  bookings,
  commissionRuleLevel,
  commissionRules,
  commissionValueType,
  MAX_BPS,
  MAX_RULE_FIXED_MINOR,
  suppliers,
} from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { requireActiveSupplier } from "../suppliers/queries";
import {
  findApplicableRule,
  findRule,
  noRuleApplies,
  requireOpenBooking,
  requireSupplierOnBooking,
  selectRules,
  termsOf,
  toRuleDto,
} from "./queries";

const bps = (message: string) =>
  z.number({ error: message }).int(message).min(0, message).max(MAX_BPS, message);
const ruleAmount = (min: number, message: string) =>
  z.number({ error: message }).int(message).min(min, message).max(MAX_RULE_FIXED_MINOR, message);

const termsFields = z.object({
  commissionType: z.enum(commissionValueType.enumValues, {
    error: "Choose percentage or fixed amount.",
  }),
  rateBps: bps("Enter a rate from 0% to 100%.").nullish(),
  fixedMinor: ruleAmount(1, "Enter an amount from $0.01 to $100,000.00.").nullish(),
  hostShareType: z.enum(commissionValueType.enumValues, {
    error: "Choose a percentage or a fixed host share.",
  }),
  hostShareBps: bps("Enter a host share from 0% to 100%.").nullish(),
  hostShareMinor: ruleAmount(0, "Enter a host share from $0.00 to $100,000.00.").nullish(),
  hostAgencyId: z.uuid({ error: "Choose a host agency." }).nullish(),
});
type TermsInput = z.infer<typeof termsFields>;

// Each type needs its own value. Runs once every field on its own is valid.
function checkTerms(terms: TermsInput, ctx: z.RefinementCtx) {
  const problem = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  if (terms.commissionType === "percentage" && terms.rateBps == null) {
    problem("rateBps", "Enter the rate.");
  }
  if (terms.commissionType === "fixed" && terms.fixedMinor == null) {
    problem("fixedMinor", "Enter the amount.");
  }
  if (terms.hostShareType === "percentage" && terms.hostShareBps == null) {
    problem("hostShareBps", "Enter the host share.");
  }
  if (terms.hostShareType === "fixed" && terms.hostShareMinor == null) {
    problem("hostShareMinor", "Enter the host share.");
  }
  // With both fixed the gross is known now. Otherwise each record checks it (spec, "Arithmetic").
  if (
    terms.commissionType === "fixed" &&
    terms.hostShareType === "fixed" &&
    terms.fixedMinor != null &&
    terms.hostShareMinor != null &&
    terms.hostShareMinor > terms.fixedMinor
  ) {
    problem("hostShareMinor", "The fixed host share is more than the commission.");
  }
}

// The columns a rule stores. The value column of the type not chosen is always empty.
function ruleColumns(terms: TermsInput) {
  const percentage = terms.commissionType === "percentage";
  const hostPercentage = terms.hostShareType === "percentage";
  return {
    commissionType: terms.commissionType,
    rateBps: percentage ? (terms.rateBps ?? null) : null,
    fixedMinor: percentage ? null : (terms.fixedMinor ?? null),
    hostShareType: terms.hostShareType,
    hostShareBps: hostPercentage ? (terms.hostShareBps ?? null) : null,
    hostShareMinor: hostPercentage ? null : (terms.hostShareMinor ?? null),
    hostAgencyId: terms.hostAgencyId ?? null,
  };
}

const createBody = termsFields
  .extend({
    level: z.enum(commissionRuleLevel.enumValues, { error: "Choose who the rule applies to." }),
    supplierId: z.uuid({ error: "Choose a supplier." }).optional(),
    bookingId: z.uuid({ error: "Choose a booking." }).optional(),
  })
  .superRefine((body, ctx) => {
    checkTerms(body, ctx);
    if (body.level !== "default" && !body.supplierId) {
      ctx.addIssue({ code: "custom", path: ["supplierId"], message: "Choose a supplier." });
    }
    if (body.level === "booking" && !body.bookingId) {
      ctx.addIssue({ code: "custom", path: ["bookingId"], message: "Choose a booking." });
    }
  });

const editBody = termsFields
  .extend({ version: z.number().int().positive() })
  .superRefine(checkTerms);

const listParams = listQuery.omit({ q: true }).extend({
  level: z.enum(commissionRuleLevel.enumValues).optional(),
  supplierId: z.uuid().optional(),
  bookingId: z.uuid().optional(),
});

const applicableParams = z.object({
  bookingId: z.uuid({ error: "Choose a booking." }),
  supplierId: z.uuid({ error: "Choose a supplier." }),
});

const ruleExists = () =>
  new AppError(409, "RULE_EXISTS", "There is already a rule for this. Edit it instead.");

async function requireHostAgency(tx: Tx, id: string) {
  const [row] = await tx
    .select({ category: suppliers.category, status: suppliers.status })
    .from(suppliers)
    .where(eq(suppliers.id, id));
  if (row?.category !== "host_agency" || row.status !== "active") {
    throw fieldProblem("hostAgencyId", "Choose an active supplier in the Host agency category.");
  }
}

export const commissionRuleRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, level, supplierId, bookingId } = c.req.valid("query");
    const filters: SQL[] = [isNull(commissionRules.archivedAt)];
    if (level) filters.push(eq(commissionRules.level, level));
    if (supplierId) filters.push(eq(commissionRules.supplierId, supplierId));
    if (bookingId) filters.push(eq(commissionRules.bookingId, bookingId));
    const where = and(...filters);
    const [rows, [totalRow]] = await Promise.all([
      selectRules()
        .where(where)
        // Default first, then supplier rules by name, then overrides by booking reference: the
        // level enum is declared in that order.
        .orderBy(
          asc(commissionRules.level),
          asc(bookings.reference),
          asc(suppliers.name),
          asc(commissionRules.id),
        )
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(commissionRules).where(where),
    ]);
    return c.json({
      data: rows.map(toRuleDto),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  // Before "/:id", so "applicable" is never read as an id. Used by the add-commission preview.
  .get("/applicable", validate("query", applicableParams), async (c) => {
    const { bookingId, supplierId } = c.req.valid("query");
    const row = await findApplicableRule(db, bookingId, supplierId);
    if (!row) throw noRuleApplies(404);
    return c.json({ data: toRuleDto(row) });
  })
  .get("/:id", async (c) => {
    return c.json({ data: toRuleDto(await findRule(parseId(c.req.param("id")))) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    // The target columns follow the level; a target sent for another level is ignored.
    const supplierId = body.level === "default" ? null : (body.supplierId ?? null);
    const bookingId = body.level === "booking" ? (body.bookingId ?? null) : null;
    const columns = ruleColumns(body);
    const id = await db
      .transaction(async (tx) => {
        if (body.level === "supplier" && supplierId) await requireActiveSupplier(tx, supplierId);
        if (bookingId && supplierId) {
          await requireOpenBooking(tx, bookingId);
          await requireSupplierOnBooking(tx, bookingId, supplierId);
        }
        if (columns.hostAgencyId) await requireHostAgency(tx, columns.hostAgencyId);
        const [created] = await tx
          .insert(commissionRules)
          .values({
            level: body.level,
            supplierId,
            bookingId,
            ...columns,
            currency: "USD",
            createdBy: actor.id,
          })
          .returning({ id: commissionRules.id });
        if (!created) throw new Error("Commission rule insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "commission_rule.created",
          entityType: "commission_rule",
          entityId: created.id,
          metadata: { level: body.level, supplierId, bookingId, ...columns },
          requestId: c.get("requestId"),
        });
        return created.id;
      })
      .catch((err: unknown) => {
        // The partial unique indexes allow one active rule per level and target.
        if (isUniqueViolation(err)) throw ruleExists();
        throw err;
      });
    return c.json({ data: toRuleDto(await findRule(id)) }, 201);
  })
  .patch("/:id", validate("json", editBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...terms } = c.req.valid("json");
    const actor = c.get("user");
    const columns = ruleColumns(terms);
    await db.transaction(async (tx) => {
      const { rule } = await findRule(id, tx);
      if (rule.version !== version) throw versionConflict();
      if (columns.hostAgencyId) await requireHostAgency(tx, columns.hostAgencyId);
      const [updated] = await tx
        .update(commissionRules)
        .set({ ...columns, version: version + 1 })
        .where(and(eq(commissionRules.id, id), eq(commissionRules.version, version)))
        .returning({ id: commissionRules.id });
      if (!updated) throw versionConflict();
      // Existing records keep their own copy of the terms; only new records see this change.
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "commission_rule.updated",
        entityType: "commission_rule",
        entityId: id,
        metadata: { from: { ...termsOf(rule), hostAgencyId: rule.hostAgencyId }, to: columns },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toRuleDto(await findRule(id)) });
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [archived] = await tx
        .update(commissionRules)
        // Bump version so an edit opened before the archive can't go through.
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${commissionRules.version} + 1`,
        })
        .where(and(eq(commissionRules.id, id), isNull(commissionRules.archivedAt)))
        .returning({
          level: commissionRules.level,
          supplierId: commissionRules.supplierId,
          bookingId: commissionRules.bookingId,
        });
      if (!archived) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "commission_rule.archived",
        entityType: "commission_rule",
        entityId: id,
        metadata: archived,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
