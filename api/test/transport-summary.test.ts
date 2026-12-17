import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { addDays, todayInNassau, weekStart } from "../src/dates";
import { db } from "../src/db/client";
import { transportExpenses, transportLegs, transportRequests } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday, submitRequest } from "./helpers";
import {
  acceptedTransfer,
  addDriver,
  giveLeg,
  legRows,
  moveLeg,
  sentQuote,
} from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const summary = async () => dataOf(await get(staff, "/api/v1/transport/summary"));
const today = todayInNassau();

// A one-way transfer whose ride is on this day.
async function rideOn(
  serviceDate: string,
  options: { chargeMinor?: number; pickupTime?: string; guestName?: string } = {},
) {
  const transfer = await acceptedTransfer(staff, {
    transferType: "arrival",
    chargeMinor: options.chargeMinor,
    guestName: options.guestName,
  });
  const [leg] = await legRows(transfer.quoteId);
  if (!leg) throw new Error("the transfer has no leg");
  await moveLeg(leg.id, { serviceDate, pickupTime: options.pickupTime ?? "14:10" });
  return { ...transfer, legId: leg.id };
}

const addCost = (transportBookingId: string, amountMinor: number, removedAt: Date | null = null) =>
  db.insert(transportExpenses).values({
    transportBookingId,
    category: "fuel",
    amountMinor,
    currency: "USD",
    createdBy: staff.id,
    removedAt,
  });

const cancelTransfer = (id: string) =>
  send(staff, "POST", `/api/v1/transport/bookings/${id}/cancel`, { version: 1, reason: "Ill" });

test("weeks start on Monday", () => {
  expect(weekStart("2026-12-14")).toBe("2026-12-14"); // a Monday
  expect(weekStart("2026-12-20")).toBe("2026-12-14"); // the Sunday after
  expect(weekStart("2027-01-01")).toBe("2026-12-28"); // a Friday, across the year
});

test("with nothing recorded every figure is zero and the screen can say so", async () => {
  expect(await summary()).toMatchObject({
    hasAnyRequests: false,
    requests: { open: 0, newToday: 0, quoted: 0 },
    awaitingPayment: { count: 0, next: null },
    upcomingLegs: { count: 0, withoutDriver: 0, firstWithoutDriverOn: null },
    lastMonth: { trips: 0, chargeMinor: 0, profitMinor: 0, missingPay: 0, firstMissingId: null },
    funnel: { requests: 0, quoted: 0, accepted: 0, completed: 0 },
    nextDay: null,
  });
});

test("open requests count new and quoted ones that haven't expired", async () => {
  await submitRequest();
  const old = await submitRequest();
  await db
    .update(transportRequests)
    .set({ createdAt: new Date(Date.now() - 3 * 86_400_000) })
    .where(eq(transportRequests.id, old));
  await sentQuote(staff);
  await acceptedTransfer(staff);
  expect((await summary()).requests).toEqual({ open: 3, newToday: 1, quoted: 1 });
});

test("awaiting payment counts open transfers and names the next one", async () => {
  await rideOn(daysFromToday(8), { guestName: "Later Guest" });
  const next = await rideOn(daysFromToday(3), { guestName: "Sophie Laurent" });
  // Past and still open: counted, but not the next one.
  await rideOn(daysFromToday(-2), { guestName: "Past Guest" });
  const cancelled = await rideOn(daysFromToday(1), { guestName: "Cancelled Guest" });
  await cancelTransfer(cancelled.id);
  expect((await summary()).awaitingPayment).toEqual({
    count: 3,
    next: {
      transportBookingId: next.id,
      guestName: "Sophie Laurent",
      date: daysFromToday(3),
    },
  });
});

test("upcoming legs run from today through 20 days ahead", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn(today);
  await giveLeg(first.legId, dion.id);
  await rideOn(daysFromToday(20));
  await rideOn(daysFromToday(21));
  await rideOn(daysFromToday(-1));
  const done = await rideOn(today);
  await giveLeg(done.legId, dion.id, { status: "completed" });
  expect((await summary()).upcomingLegs).toEqual({
    count: 2,
    withoutDriver: 1,
    firstWithoutDriverOn: daysFromToday(20),
  });
});

test("the funnel counts the last 90 days' requests by how far they got", async () => {
  await submitRequest();
  await sentQuote(staff);
  await acceptedTransfer(staff);
  const done = await rideOn(daysFromToday(-1));
  const dion = await addDriver(staff);
  await giveLeg(done.legId, dion.id, { driverPayableMinor: 0 });
  const completed = await send(staff, "POST", `/api/v1/transport/bookings/${done.id}/complete`, {
    version: 1,
    completedOn: today,
    driverPayables: [],
  });
  expect(completed.status).toBe(200);
  // A cancelled transfer was still accepted.
  await cancelTransfer((await acceptedTransfer(staff)).id);
  const old = await submitRequest();
  await db
    .update(transportRequests)
    .set({ createdAt: new Date(Date.now() - 91 * 86_400_000) })
    .where(eq(transportRequests.id, old));
  expect((await summary()).funnel).toEqual({
    requests: 5,
    quoted: 4,
    accepted: 3,
    completed: 1,
  });
});

test("pickups fall in their weekday and slot, and a late-night one isn't lost", async () => {
  // The Monday of last week is always in the past and inside 90 days.
  const monday = addDays(weekStart(today), -7);
  await rideOn(monday, { pickupTime: "05:00" });
  await rideOn(monday, { pickupTime: "07:59" });
  await rideOn(monday, { pickupTime: "08:00" });
  await rideOn(addDays(monday, 5), { pickupTime: "13:59" });
  await rideOn(addDays(monday, 6), { pickupTime: "23:00" });
  await rideOn(addDays(monday, 6), { pickupTime: "04:30" });
  const cancelled = await rideOn(monday, { pickupTime: "05:30" });
  await cancelTransfer(cancelled.id);
  const { pickups } = await summary();
  expect(pickups).toHaveLength(7);
  expect(pickups[0]).toEqual([2, 1, 0, 0, 0, 0, 0]);
  expect(pickups[5]).toEqual([0, 0, 1, 0, 0, 0, 0]);
  expect(pickups[6]).toEqual([0, 0, 0, 0, 0, 0, 2]);
});

test("weekly revenue splits each charge into driver pay, expenses and profit", async () => {
  const thisWeek = weekStart(today);
  const dion = await addDriver(staff);
  const lastWeek = addDays(thisWeek, -7);
  const paid = await rideOn(lastWeek, { chargeMinor: 14000 });
  await giveLeg(paid.legId, dion.id, { driverPayableMinor: 7000 });
  await addCost(paid.id, 1700);
  await addCost(paid.id, 9900, new Date()); // removed
  // A loss: the costs are more than the charge.
  const loss = await rideOn(addDays(lastWeek, -1), { chargeMinor: 5000 });
  await giveLeg(loss.legId, dion.id, { driverPayableMinor: 6000 });
  // No driver pay yet, so this week's profit is too high.
  await rideOn(addDays(thisWeek, -21), { chargeMinor: 8000 });
  // Outside the eight weeks, in the future, and cancelled.
  await rideOn(addDays(thisWeek, -50));
  await rideOn(addDays(today, 1));
  await cancelTransfer((await rideOn(lastWeek)).id);

  const { weeks } = await summary();
  expect(weeks).toHaveLength(8);
  expect(weeks[0].weekStart).toBe(addDays(thisWeek, -49));
  expect(weeks[7]).toMatchObject({ weekStart: thisWeek, chargeMinor: 0 });
  expect(weeks[6]).toEqual({
    weekStart: lastWeek,
    chargeMinor: 14000,
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
    missingPay: 0,
  });
  expect(weeks[5]).toMatchObject({ chargeMinor: 5000, profitMinor: -1000 });
  expect(weeks[4]).toMatchObject({ chargeMinor: 8000, profitMinor: 8000, missingPay: 1 });
  for (const week of weeks) {
    expect(week.driverPayableMinor + week.expensesMinor + week.profitMinor).toBe(week.chargeMinor);
  }
});

test("a round trip counts once, on its first leg that isn't cancelled", async () => {
  const monday = addDays(weekStart(today), -14);
  const { quoteId } = await acceptedTransfer(staff, { chargeMinor: 14000 });
  const [arrival, back] = await legRows(quoteId);
  await moveLeg(arrival?.id ?? "", { serviceDate: monday });
  await moveLeg(back?.id ?? "", { serviceDate: addDays(monday, 7) });
  expect((await summary()).weeks.map((week: { chargeMinor: number }) => week.chargeMinor)).toEqual([
    0, 0, 0, 0, 0, 14000, 0, 0,
  ]);
  await db
    .update(transportLegs)
    .set({ status: "cancelled" })
    .where(eq(transportLegs.id, arrival?.id ?? ""));
  expect((await summary()).weeks.map((week: { chargeMinor: number }) => week.chargeMinor)).toEqual([
    0, 0, 0, 0, 0, 0, 14000, 0,
  ]);
});

test("last month's profit covers that month only and reports missing driver pay", async () => {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const lastDay = addDays(thisMonth, -1);
  const firstDay = `${lastDay.slice(0, 7)}-01`;
  const dion = await addDriver(staff);
  const paid = await rideOn(firstDay, { chargeMinor: 14000 });
  await giveLeg(paid.legId, dion.id, { driverPayableMinor: 8700 });
  const unpaid = await rideOn(lastDay, { chargeMinor: 6000 });
  await rideOn(addDays(firstDay, -1), { chargeMinor: 99900 });
  await rideOn(thisMonth, { chargeMinor: 99900 });
  expect((await summary()).lastMonth).toEqual({
    month: lastDay.slice(0, 7),
    trips: 2,
    chargeMinor: 20000,
    profitMinor: 11300,
    missingPay: 1,
    firstMissingId: unpaid.id,
  });
});

test("the next day with rides lists only its unfinished ones", async () => {
  const dion = await addDriver(staff);
  const done = await rideOn(today);
  await giveLeg(done.legId, dion.id, { status: "completed" });
  const second = await rideOn(daysFromToday(2), { pickupTime: "14:10" });
  const first = await rideOn(daysFromToday(2), { pickupTime: "07:15" });
  await rideOn(daysFromToday(3));
  const { nextDay } = await summary();
  expect(nextDay.date).toBe(daysFromToday(2));
  expect(nextDay.legs.map((leg: { id: string }) => leg.id)).toEqual([first.legId, second.legId]);
});
