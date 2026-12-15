import { and, asc, between, count, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { addDays, todayInNassau, weekStart } from "../dates";
import { db } from "../db/client";
import {
  transportBookings,
  transportExpenses,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";
import { dayLegs } from "./leg-queries";
import { displayStatusSql } from "./queries";

const LOOKBACK_DAYS = 90;
const UPCOMING_DAYS = 21;
const WEEKS = 8;

const requestDay = sql`(${transportRequests.createdAt} AT TIME ZONE 'America/Nassau')::date`;
const isOpenTransfer = inArray(transportBookings.status, ["scheduled", "in_progress"]);
const isOpenLeg = inArray(transportLegs.status, ["pending", "assigned"]);
const countWhen = (condition: ReturnType<typeof sql>) =>
  sql<number>`count(*) FILTER (WHERE ${condition})`.mapWith(Number);

// The day a transfer counts on: its first leg that isn't cancelled (spec, "Dashboard figures").
// Driver pay adds up every leg, because a cancelled ride may still be owed something.
const tripLegs = db
  .select({
    quoteId: transportLegs.quoteId,
    firstOn:
      sql<string>`(min(${transportLegs.serviceDate}) FILTER (WHERE ${transportLegs.status} <> 'cancelled'))::text`.as(
        "first_on",
      ),
    payable: sql<string>`coalesce(sum(${transportLegs.driverPayableMinor}), 0)`.as("payable"),
    missing:
      sql<string>`count(*) FILTER (WHERE ${transportLegs.status} <> 'cancelled' AND ${transportLegs.driverPayableMinor} IS NULL)`.as(
        "missing",
      ),
  })
  .from(transportLegs)
  .groupBy(transportLegs.quoteId)
  .as("trip_legs");

const tripExpenses = db
  .select({
    transportBookingId: transportExpenses.transportBookingId,
    total: sql<string>`sum(${transportExpenses.amountMinor})`.as("total"),
  })
  .from(transportExpenses)
  .where(isNull(transportExpenses.removedAt))
  .groupBy(transportExpenses.transportBookingId)
  .as("trip_expenses");

// Transfers that weren't cancelled and count on a day in this range, oldest first.
// ponytail: added up in JavaScript, about two months of trips at most. Move the sums into SQL if
// Ka'Mello ever runs thousands of trips a month.
async function tripsBetween(from: string, to: string) {
  const rows = await db
    .select({
      id: transportBookings.id,
      firstOn: tripLegs.firstOn,
      chargeMinor: transportQuotes.chargeMinor,
      driverPayableMinor: sql<number>`${tripLegs.payable}`.mapWith(Number),
      expensesMinor: sql<number>`coalesce(${tripExpenses.total}, 0)`.mapWith(Number),
      missing: sql<number>`${tripLegs.missing}`.mapWith(Number),
    })
    .from(transportBookings)
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportBookings.quoteId))
    .innerJoin(tripLegs, eq(tripLegs.quoteId, transportBookings.quoteId))
    .leftJoin(tripExpenses, eq(tripExpenses.transportBookingId, transportBookings.id))
    .where(and(ne(transportBookings.status, "cancelled"), between(tripLegs.firstOn, from, to)))
    .orderBy(asc(tripLegs.firstOn), asc(transportBookings.id));
  return rows.map((row) => ({
    ...row,
    profitMinor: row.chargeMinor - row.driverPayableMinor - row.expensesMinor,
  }));
}

type Trip = Awaited<ReturnType<typeof tripsBetween>>[number];

const total = (trips: Trip[], amount: (trip: Trip) => number) =>
  trips.reduce((sum, trip) => sum + amount(trip), 0);

function weeklyFigures(trips: Trip[], firstWeek: string) {
  return Array.from({ length: WEEKS }, (_, index) => {
    const start = addDays(firstWeek, index * 7);
    const week = trips.filter((trip) => weekStart(trip.firstOn) === start);
    return {
      weekStart: start,
      chargeMinor: total(week, (trip) => trip.chargeMinor),
      driverPayableMinor: total(week, (trip) => trip.driverPayableMinor),
      expensesMinor: total(week, (trip) => trip.expensesMinor),
      profitMinor: total(week, (trip) => trip.profitMinor),
      missingPay: week.filter((trip) => trip.missing > 0).length,
    };
  });
}

function monthFigures(trips: Trip[], month: string) {
  const inMonth = trips.filter((trip) => trip.firstOn.startsWith(month));
  const missing = inMonth.filter((trip) => trip.missing > 0);
  return {
    month,
    trips: inMonth.length,
    chargeMinor: total(inMonth, (trip) => trip.chargeMinor),
    profitMinor: total(inMonth, (trip) => trip.profitMinor),
    missingPay: missing.length,
    firstMissingId: missing[0]?.id ?? null,
  };
}

async function requestFigures(today: string) {
  const recent = sql`${requestDay} >= ${addDays(today, 1 - LOOKBACK_DAYS)}`;
  const [row] = await db
    .select({
      total: count(),
      open: countWhen(sql`${displayStatusSql} IN ('new', 'quoted')`),
      newToday: countWhen(sql`${displayStatusSql} = 'new' AND ${requestDay} = ${today}`),
      quotedOpen: countWhen(sql`${displayStatusSql} = 'quoted'`),
      requests: countWhen(recent),
      quoted: countWhen(sql`${recent} AND ${transportQuotes.sentAt} IS NOT NULL`),
      accepted: countWhen(sql`${recent} AND ${transportBookings.id} IS NOT NULL`),
      completed: countWhen(sql`${recent} AND ${transportBookings.status} = 'completed'`),
    })
    .from(transportRequests)
    .leftJoin(transportQuotes, eq(transportQuotes.requestId, transportRequests.id))
    .leftJoin(transportBookings, eq(transportBookings.quoteId, transportQuotes.id));
  if (!row) throw new Error("A totals query returned no row");
  return row;
}

// No payment can exist before Stage 4, so every open transfer is waiting for one.
async function awaitingPayment(today: string) {
  const rows = await db
    .select({
      transportBookingId: transportBookings.id,
      guestName: transportRequests.guestName,
      date: tripLegs.firstOn,
    })
    .from(transportBookings)
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportBookings.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .innerJoin(tripLegs, eq(tripLegs.quoteId, transportBookings.quoteId))
    .where(isOpenTransfer)
    .orderBy(asc(tripLegs.firstOn), asc(transportBookings.id));
  return { count: rows.length, next: rows.find((row) => row.date >= today) ?? null };
}

async function upcomingLegs(today: string) {
  const [row] = await db
    .select({
      count: count(),
      withoutDriver: countWhen(sql`${transportLegs.driverId} IS NULL`),
      firstWithoutDriverOn: sql<
        string | null
      >`(min(${transportLegs.serviceDate}) FILTER (WHERE ${transportLegs.driverId} IS NULL))::text`,
    })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(
      and(isOpenLeg, between(transportLegs.serviceDate, today, addDays(today, UPCOMING_DAYS - 1))),
    );
  if (!row) throw new Error("A totals query returned no row");
  return row;
}

// Three-hour slots from 5:00, and the night from 23:00 to 5:00 last.
const slotOf = (hour: number) => (hour >= 5 && hour < 23 ? Math.floor((hour - 5) / 3) : 6);

async function pickupGrid(today: string) {
  // ISO weekday: Monday is 1.
  const weekday = sql<number>`extract(isodow from ${transportLegs.serviceDate})`.mapWith(Number);
  const hour = sql<number>`left(${transportLegs.pickupTime}, 2)::int`.mapWith(Number);
  const rows = await db
    .select({ weekday, hour, legs: count() })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(
      and(
        ne(transportLegs.status, "cancelled"),
        between(transportLegs.serviceDate, addDays(today, 1 - LOOKBACK_DAYS), today),
      ),
    )
    .groupBy(weekday, hour);
  return Array.from({ length: 7 }, (_, day) =>
    Array.from({ length: 7 }, (_, slot) =>
      rows
        .filter((row) => row.weekday === day + 1 && slotOf(row.hour) === slot)
        .reduce((sum, row) => sum + row.legs, 0),
    ),
  );
}

async function nextDay(today: string) {
  const [next] = await db
    .select({ date: transportLegs.serviceDate })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(and(isOpenLeg, gte(transportLegs.serviceDate, today)))
    .orderBy(asc(transportLegs.serviceDate))
    .limit(1);
  if (!next) return null;
  const legs = await dayLegs(next.date);
  return { date: next.date, legs: legs.filter((leg) => leg.status !== "completed") };
}

// Everything A28 shows (spec, "Dashboard figures").
export async function transportSummary() {
  const today = todayInNassau();
  const firstWeek = addDays(weekStart(today), -7 * (WEEKS - 1));
  const lastMonth = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  const monthStart = `${lastMonth}-01`;
  // Far enough back for both the weeks and last month.
  const from = monthStart < firstWeek ? monthStart : firstWeek;
  const [requests, awaiting, upcoming, trips, pickups, next] = await Promise.all([
    requestFigures(today),
    awaitingPayment(today),
    upcomingLegs(today),
    tripsBetween(from, today),
    pickupGrid(today),
    nextDay(today),
  ]);
  return {
    currency: "USD",
    hasAnyRequests: requests.total > 0,
    requests: {
      open: requests.open,
      newToday: requests.newToday,
      quoted: requests.quotedOpen,
    },
    awaitingPayment: awaiting,
    upcomingLegs: upcoming,
    lastMonth: monthFigures(trips, lastMonth),
    funnel: {
      requests: requests.requests,
      quoted: requests.quoted,
      accepted: requests.accepted,
      completed: requests.completed,
    },
    pickups,
    weeks: weeklyFigures(trips, firstWeek),
    nextDay: next,
  };
}
