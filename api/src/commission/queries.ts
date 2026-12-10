import { and, asc, count, desc, eq, ilike, isNull, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { bookingArchived, fieldProblem } from "../bookings/queries";
import { db, type Tx } from "../db/client";
import {
  bookingComponents,
  bookings,
  clients,
  commissionAdjustments,
  commissionRules,
  commissions,
  suppliers,
  users,
} from "../db/schema";
import { AppError, notFound } from "../http/errors";
import { likePattern } from "../http/list";
import type { RuleTerms } from "./math";

type Handle = Tx | typeof db;

// The host agency a rule or record names: a second join on suppliers.
export const hostAgencies = alias(suppliers, "host_agencies");

// The terms of a rule row or a record row. Records copy them into columns of the same names.
export const termsOf = (row: RuleTerms): RuleTerms => ({
  commissionType: row.commissionType,
  rateBps: row.rateBps,
  fixedMinor: row.fixedMinor,
  hostShareType: row.hostShareType,
  hostShareBps: row.hostShareBps,
  hostShareMinor: row.hostShareMinor,
});

// { id, name } for an optional link to another record, or null when there is none.
export const named = (id: string | null, name: string | null) => (id && name ? { id, name } : null);

const ruleSelection = {
  rule: commissionRules,
  supplierName: suppliers.name,
  bookingReference: bookings.reference,
  hostAgencyName: hostAgencies.name,
};

type RuleRow = {
  rule: typeof commissionRules.$inferSelect;
  supplierName: string | null;
  bookingReference: string | null;
  hostAgencyName: string | null;
};

export const selectRules = (handle: Handle = db) =>
  handle
    .select(ruleSelection)
    .from(commissionRules)
    .leftJoin(suppliers, eq(suppliers.id, commissionRules.supplierId))
    .leftJoin(bookings, eq(bookings.id, commissionRules.bookingId))
    .leftJoin(hostAgencies, eq(hostAgencies.id, commissionRules.hostAgencyId))
    .$dynamic();

export function toRuleDto({ rule, supplierName, bookingReference, hostAgencyName }: RuleRow) {
  return {
    id: rule.id,
    level: rule.level,
    supplier: named(rule.supplierId, supplierName),
    booking:
      rule.bookingId && bookingReference
        ? { id: rule.bookingId, reference: bookingReference }
        : null,
    terms: termsOf(rule),
    hostAgency: named(rule.hostAgencyId, hostAgencyName),
    currency: rule.currency,
    updatedAt: rule.updatedAt,
    version: rule.version,
  };
}

// Active rules only: to staff, an archived rule no longer exists.
export async function findRule(id: string, handle: Handle = db) {
  const [row] = await selectRules(handle).where(
    and(eq(commissionRules.id, id), isNull(commissionRules.archivedAt)),
  );
  if (!row) throw notFound();
  return row;
}

// The rule a new record uses: the booking override, else the supplier's rule, else the default.
// The level enum is declared default, supplier, booking, so descending order puts the most
// specific first.
export async function findApplicableRule(handle: Handle, bookingId: string, supplierId: string) {
  const [row] = await selectRules(handle)
    .where(
      and(
        isNull(commissionRules.archivedAt),
        or(
          eq(commissionRules.level, "default"),
          and(eq(commissionRules.level, "supplier"), eq(commissionRules.supplierId, supplierId)),
          and(
            eq(commissionRules.level, "booking"),
            eq(commissionRules.bookingId, bookingId),
            eq(commissionRules.supplierId, supplierId),
          ),
        ),
      ),
    )
    .orderBy(desc(commissionRules.level))
    .limit(1);
  return row;
}

export const noRuleApplies = (status: 404 | 422) =>
  new AppError(
    status,
    "NO_RULE",
    "No commission rule applies to this supplier. Add one in Commission rules.",
  );

// The booking comes from a form field, so a missing one is a field problem. An archived one is
// closed to changes, as it is for components and passengers.
export async function requireOpenBooking(tx: Tx, bookingId: string) {
  const [row] = await tx
    .select({ archivedAt: bookings.archivedAt })
    .from(bookings)
    .where(eq(bookings.id, bookingId));
  if (!row) throw fieldProblem("bookingId", "Choose a booking.");
  if (row.archivedAt) throw bookingArchived();
}

// Commission comes from a supplier the booking uses: one of its current components names it.
export async function requireSupplierOnBooking(tx: Tx, bookingId: string, supplierId: string) {
  const [row] = await tx
    .select({ id: bookingComponents.id })
    .from(bookingComponents)
    .where(
      and(
        eq(bookingComponents.bookingId, bookingId),
        eq(bookingComponents.supplierId, supplierId),
        isNull(bookingComponents.removedAt),
      ),
    )
    .limit(1);
  if (!row) {
    throw fieldProblem(
      "supplierId",
      "This supplier isn't on the booking. Choose one of the booking's suppliers.",
    );
  }
}

// Each record's adjustments added up. Joined onto records to give their current values.
export const adjustmentTotals = db
  .select({
    commissionId: commissionAdjustments.commissionId,
    gross: sql<string>`sum(${commissionAdjustments.grossDeltaMinor})`.as("gross_delta"),
    host: sql<string>`sum(${commissionAdjustments.hostDeltaMinor})`.as("host_delta"),
    net: sql<string>`sum(${commissionAdjustments.netDeltaMinor})`.as("net_delta"),
    count: sql<string>`count(*)`.as("adjustment_count"),
  })
  .from(commissionAdjustments)
  .groupBy(commissionAdjustments.commissionId)
  .as("adjustment_totals");

// A record's current values: what it was created with plus all its adjustments. They are worked
// out here, never stored twice (spec, "Data model"). Postgres adds bigints up as numeric, which
// the driver returns as text, hence mapWith(Number); every total stays an exact integer.
export const currentGross =
  sql<number>`(${commissions.grossMinor} + coalesce(${adjustmentTotals.gross}, 0))`.mapWith(Number);
export const currentHost =
  sql<number>`(${commissions.hostMinor} + coalesce(${adjustmentTotals.host}, 0))`.mapWith(Number);
export const currentNet =
  sql<number>`(${commissions.netMinor} + coalesce(${adjustmentTotals.net}, 0))`.mapWith(Number);

// A booking's created date in Nassau. A25 months and the A25 and A27 date filters use it.
export const bookingDate = sql`(${bookings.createdAt} AT TIME ZONE 'America/Nassau')::date`;

const recordSelection = {
  commission: commissions,
  bookingReference: bookings.reference,
  bookingType: bookings.type,
  bookingCreatedAt: bookings.createdAt,
  clientId: clients.id,
  clientName: clients.name,
  supplierName: suppliers.name,
  hostAgencyName: hostAgencies.name,
  grossMinor: currentGross,
  hostMinor: currentHost,
  netMinor: currentNet,
  adjustmentCount: sql<number>`coalesce(${adjustmentTotals.count}, 0)`.mapWith(Number),
};

type RecordRow = {
  commission: typeof commissions.$inferSelect;
  bookingReference: string;
  bookingType: (typeof bookings.$inferSelect)["type"];
  bookingCreatedAt: Date;
  clientId: string;
  clientName: string;
  supplierName: string;
  hostAgencyName: string | null;
  grossMinor: number;
  hostMinor: number;
  netMinor: number;
  adjustmentCount: number;
};

export const selectRecords = (handle: Handle = db) =>
  handle
    .select(recordSelection)
    .from(commissions)
    .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
    .leftJoin(hostAgencies, eq(hostAgencies.id, commissions.hostAgencyId))
    .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
    .$dynamic();

// Newest booking first; a booking's records by supplier name.
export const recordOrder = [desc(bookings.createdAt), asc(suppliers.name), asc(commissions.id)];

export function toRecordListItem(row: RecordRow) {
  const { commission } = row;
  return {
    id: commission.id,
    booking: {
      id: commission.bookingId,
      reference: row.bookingReference,
      type: row.bookingType,
      createdAt: row.bookingCreatedAt,
    },
    client: { id: row.clientId, name: row.clientName },
    supplier: { id: commission.supplierId, name: row.supplierName },
    terms: termsOf(commission),
    hostAgency: named(commission.hostAgencyId, row.hostAgencyName),
    baseMinor: commission.baseMinor,
    grossMinor: row.grossMinor,
    hostMinor: row.hostMinor,
    netMinor: row.netMinor,
    currency: commission.currency,
    status: commission.status,
    expectedOn: commission.expectedOn,
    receivedOn: commission.receivedOn,
    paymentReference: commission.paymentReference,
    adjustmentCount: row.adjustmentCount,
    version: commission.version,
  };
}

export type CommissionListItem = ReturnType<typeof toRecordListItem>;

// A27 record sheet: current values, the values it was created with, and every adjustment.
export async function recordDetail(id: string) {
  const [row] = await selectRecords().where(eq(commissions.id, id));
  if (!row) throw notFound();
  const adjustments = await db
    .select({ adjustment: commissionAdjustments, actorName: users.name })
    .from(commissionAdjustments)
    .innerJoin(users, eq(users.id, commissionAdjustments.actorUserId))
    .where(eq(commissionAdjustments.commissionId, id))
    .orderBy(asc(commissionAdjustments.createdAt), asc(commissionAdjustments.id));
  return {
    ...toRecordListItem(row),
    ruleId: row.commission.ruleId,
    original: {
      grossMinor: row.commission.grossMinor,
      hostMinor: row.commission.hostMinor,
      netMinor: row.commission.netMinor,
    },
    adjustments: adjustments.map(({ adjustment, actorName }) => ({
      id: adjustment.id,
      grossDeltaMinor: adjustment.grossDeltaMinor,
      hostDeltaMinor: adjustment.hostDeltaMinor,
      netDeltaMinor: adjustment.netDeltaMinor,
      currency: adjustment.currency,
      reason: adjustment.reason,
      actorName,
      createdAt: adjustment.createdAt,
    })),
    createdAt: row.commission.createdAt,
  };
}

export type RecordFilters = {
  q?: string;
  status?: "pending" | "received";
  supplierId?: string;
  bookingId?: string;
  from?: string;
  to?: string;
};

// The A27 filters, shared by the list and the export so both show the same records.
export function recordWhere(filters: RecordFilters) {
  const conditions: SQL[] = [];
  if (filters.q) {
    const pattern = likePattern(filters.q);
    const match = or(
      ilike(bookings.reference, pattern),
      ilike(clients.name, pattern),
      ilike(suppliers.name, pattern),
    );
    if (match) conditions.push(match);
  }
  if (filters.status) conditions.push(eq(commissions.status, filters.status));
  if (filters.supplierId) conditions.push(eq(commissions.supplierId, filters.supplierId));
  if (filters.bookingId) conditions.push(eq(commissions.bookingId, filters.bookingId));
  if (filters.from) conditions.push(sql`${bookingDate} >= ${filters.from}`);
  if (filters.to) conditions.push(sql`${bookingDate} <= ${filters.to}`);
  return and(...conditions);
}

export async function countRecords(where: SQL | undefined) {
  const [row] = await db
    .select({ total: count() })
    .from(commissions)
    .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
    .where(where);
  return row?.total ?? 0;
}
