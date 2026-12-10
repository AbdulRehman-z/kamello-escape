import { and, desc, eq, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { bookingArchived, fieldProblem } from "../bookings/queries";
import { db, type Tx } from "../db/client";
import { bookingComponents, bookings, commissionRules, suppliers } from "../db/schema";
import { AppError, notFound } from "../http/errors";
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
