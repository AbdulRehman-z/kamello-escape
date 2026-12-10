import { and, count, eq, type SQL, sql } from "drizzle-orm";
import { addDays, daysBetween } from "../dates";
import { db } from "../db/client";
import { bookings, commissions, suppliers } from "../db/schema";
import {
  adjustmentTotals,
  bookingDate,
  currentGross,
  currentHost,
  currentNet,
  hostAgencies,
} from "./queries";

export type SummaryFilters = { from?: string; to?: string; supplierId?: string };

const sumOf = (amount: SQL) => sql<number>`coalesce(sum(${amount}), 0)`.mapWith(Number);
const sumWhen = (amount: SQL, status: "pending" | "received") =>
  sql<number>`coalesce(sum(${amount}) FILTER (WHERE ${commissions.status} = ${status}), 0)`.mapWith(
    Number,
  );

// The Nassau month a booking was made in, like "2026-07".
const bookingMonth = sql<string>`to_char(${bookings.createdAt} AT TIME ZONE 'America/Nassau', 'YYYY-MM')`;

// "2026-07" becomes "2026-08". Day 1 plus 32 days always lands in the next month.
const nextMonth = (month: string) => addDays(`${month}-01`, 32).slice(0, 7);

// Every month from `from` to `to`, so a month with no commission still gets a bar.
function monthsBetween(from: string, to: string) {
  const months: string[] = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    months.push(month);
  }
  return months;
}

function summaryWhere({ from, to, supplierId }: SummaryFilters) {
  const conditions: SQL[] = [];
  if (supplierId) conditions.push(eq(commissions.supplierId, supplierId));
  if (from) conditions.push(sql`${bookingDate} >= ${from}`);
  if (to) conditions.push(sql`${bookingDate} <= ${to}`);
  return and(...conditions);
}

async function totalsFor(where: SQL | undefined) {
  const [row] = await db
    .select({
      grossMinor: sumOf(currentGross),
      hostMinor: sumOf(currentHost),
      netMinor: sumOf(currentNet),
      netReceivedMinor: sumWhen(currentNet, "received"),
      netPendingMinor: sumWhen(currentNet, "pending"),
      // Bookings with at least one record still waiting on the supplier.
      pendingBookings:
        sql<number>`count(DISTINCT ${commissions.bookingId}) FILTER (WHERE ${commissions.status} = 'pending')`.mapWith(
          Number,
        ),
      recordCount: count(),
    })
    .from(commissions)
    .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
    .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
    .where(where);
  if (!row) throw new Error("A totals query returned no row");
  return row;
}

// A25 figures and charts, and A23's pending net (spec, "A25 Commission dashboard").
export async function commissionSummary(filters: SummaryFilters) {
  const where = summaryWhere(filters);
  const { from, to } = filters;
  // The period of equal length just before, for the "vs previous period" change.
  const previousRange =
    from && to
      ? { from: addDays(from, -(daysBetween(from, to) + 1)), to: addDays(from, -1) }
      : null;
  const [totals, previousTotals, monthRows, tripTypes, pending, agencies, anyRecord] =
    await Promise.all([
      totalsFor(where),
      previousRange ? totalsFor(summaryWhere({ ...filters, ...previousRange })) : null,
      db
        .select({
          month: bookingMonth,
          grossMinor: sumOf(currentGross),
          hostMinor: sumOf(currentHost),
          netMinor: sumOf(currentNet),
        })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
        .where(where)
        .groupBy(bookingMonth)
        .orderBy(bookingMonth),
      db
        .select({ type: bookings.type, netMinor: sumOf(currentNet) })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
        .where(where)
        .groupBy(bookings.type),
      db
        .select({
          supplierId: commissions.supplierId,
          supplierName: suppliers.name,
          netMinor: sumOf(currentNet),
          bookings: sql<number>`count(DISTINCT ${commissions.bookingId})`.mapWith(Number),
        })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
        .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
        .where(and(where, eq(commissions.status, "pending")))
        .groupBy(commissions.supplierId, suppliers.name),
      // Two rows are enough to know the agencies differ.
      db
        .selectDistinct({ id: commissions.hostAgencyId, name: hostAgencies.name })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .leftJoin(hostAgencies, eq(hostAgencies.id, commissions.hostAgencyId))
        .where(where)
        .limit(2),
      db.select({ id: commissions.id }).from(commissions).limit(1),
    ]);

  const byMonth = new Map(monthRows.map((row) => [row.month, row]));
  const months = (from && to ? monthsBetween(from, to) : monthRows.map((row) => row.month)).map(
    (month) => byMonth.get(month) ?? { month, grossMinor: 0, hostMinor: 0, netMinor: 0 },
  );
  const [agency] = agencies;
  return {
    currency: "USD",
    hasAnyRecords: anyRecord.length > 0,
    totals,
    previous: previousRange && previousTotals ? { ...previousRange, totals: previousTotals } : null,
    months,
    tripTypes: tripTypes.sort((a, b) => b.netMinor - a.netMinor),
    pendingBySupplier: pending
      .map((row) => ({
        supplier: { id: row.supplierId, name: row.supplierName },
        netMinor: row.netMinor,
        bookings: row.bookings,
      }))
      .sort((a, b) => b.netMinor - a.netMinor || a.supplier.name.localeCompare(b.supplier.name)),
    // "20% to Horizon Travel Network" only when every record in range names the same agency.
    hostAgency:
      agencies.length === 1 && agency?.id && agency.name
        ? { id: agency.id, name: agency.name }
        : null,
  };
}
