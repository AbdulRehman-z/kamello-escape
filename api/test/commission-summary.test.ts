import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { bookings } from "../src/db/schema";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  makeSupplier,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
let horizon = "";
beforeEach(async () => {
  staff = await signInStaff();
  horizon = await makeSupplier(staff, "Horizon Travel Network", "host_agency");
  // 10% with a 20% host share to Horizon, for every supplier.
  await addRule(staff, { hostAgencyId: horizon });
});

// A record on a booking made at `createdAt` (UTC).
async function recordOn(createdAt: string, supplierName: string, type: string, baseMinor: number) {
  const { booking, supplierId } = await bookingWithSupplier(staff, { supplierName, type });
  await db
    .update(bookings)
    .set({ createdAt: new Date(createdAt) })
    .where(eq(bookings.id, booking.id));
  return addRecord(staff, { bookingId: booking.id, supplierId, baseMinor });
}

// June and July 2026 hold three records; May holds one, for the prior period.
async function scenario() {
  const cruise = await recordOn("2026-06-10T15:00:00Z", "Coral Line Cruises", "cruise", 500000);
  await dataOf(
    await send(staff, "PATCH", `/api/v1/commissions/${cruise.id}`, {
      status: "received",
      receivedOn: daysFromToday(0),
      version: 1,
    }),
  );
  // 03:30 UTC on 1 July is 30 June in Nassau, so this counts in June.
  const resort = await recordOn("2026-07-01T03:30:00Z", "Azure Bay Resort", "resort", 300000);
  const pack = await recordOn("2026-07-20T15:00:00Z", "Sunstate Vacations", "package", 200000);
  await dataOf(
    await send(staff, "POST", `/api/v1/commissions/${pack.id}/adjustments`, {
      grossDeltaMinor: -5000,
      reason: "Supplier promotion",
      version: 1,
    }),
    201,
  );
  await recordOn("2026-05-15T15:00:00Z", "Harbourline Suites", "hotel", 100000);
  return { resort };
}

const range = "?from=2026-06-01&to=2026-07-31";
const summary = async (query: string) =>
  dataOf(await get(staff, `/api/v1/commissions/summary${query}`));

test("totals, Nassau booking months, trip types, pending by supplier and the prior period", async () => {
  await scenario();
  const data = await summary(range);
  expect(data.totals).toEqual({
    grossMinor: 95000,
    hostMinor: 19000,
    netMinor: 76000,
    netReceivedMinor: 40000,
    netPendingMinor: 36000,
    pendingBookings: 2,
    recordCount: 3,
  });
  expect(data.previous).toEqual({
    from: "2026-04-01",
    to: "2026-05-31",
    totals: {
      grossMinor: 10000,
      hostMinor: 2000,
      netMinor: 8000,
      netReceivedMinor: 0,
      netPendingMinor: 8000,
      pendingBookings: 1,
      recordCount: 1,
    },
  });
  expect(data.months).toEqual([
    { month: "2026-06", grossMinor: 80000, hostMinor: 16000, netMinor: 64000 },
    { month: "2026-07", grossMinor: 15000, hostMinor: 3000, netMinor: 12000 },
  ]);
  expect(data.tripTypes).toEqual([
    { type: "cruise", netMinor: 40000 },
    { type: "resort", netMinor: 24000 },
    { type: "package", netMinor: 12000 },
  ]);
  expect(data.pendingBySupplier).toEqual([
    {
      supplier: expect.objectContaining({ name: "Azure Bay Resort" }),
      netMinor: 24000,
      bookings: 1,
    },
    {
      supplier: expect.objectContaining({ name: "Sunstate Vacations" }),
      netMinor: 12000,
      bookings: 1,
    },
  ]);
  expect(data.hostAgency).toEqual({ id: horizon, name: "Horizon Travel Network" });
  expect(data.hasAnyRecords).toBe(true);
});

test("a supplier filter narrows everything, and empty months show as zero", async () => {
  const { resort } = await scenario();
  const data = await summary(`${range}&supplierId=${resort.supplier.id}`);
  expect(data.totals).toMatchObject({ grossMinor: 30000, netMinor: 24000, recordCount: 1 });
  expect(data.months).toEqual([
    { month: "2026-06", grossMinor: 30000, hostMinor: 6000, netMinor: 24000 },
    { month: "2026-07", grossMinor: 0, hostMinor: 0, netMinor: 0 },
  ]);
  expect(data.previous.totals.recordCount).toBe(0);
});

test("without dates there is no prior period; an empty database says so", async () => {
  expect(await summary("")).toMatchObject({
    hasAnyRecords: false,
    previous: null,
    months: [],
    totals: { grossMinor: 0, recordCount: 0 },
  });
  await scenario();
  const all = await summary("");
  expect(all.totals.recordCount).toBe(4);
  expect(all.months.map((m: { month: string }) => m.month)).toEqual([
    "2026-05",
    "2026-06",
    "2026-07",
  ]);
});

test("the host agency is named only when every record in range names the same one", async () => {
  await scenario();
  const other = await bookingWithSupplier(staff, { supplierName: "Atlas Rail & Tours" });
  await addRule(staff, { level: "supplier", supplierId: other.supplierId });
  await db
    .update(bookings)
    .set({ createdAt: new Date("2026-06-15T15:00:00Z") })
    .where(eq(bookings.id, other.booking.id));
  await addRecord(staff, {
    bookingId: other.booking.id,
    supplierId: other.supplierId,
    baseMinor: 100000,
  });
  expect((await summary(range)).hostAgency).toBeNull();
});

test("the end date can't come before the start date", async () => {
  const res = await get(staff, "/api/v1/commissions/summary?from=2026-07-01&to=2026-06-01");
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.to).toEqual([
    "The end date can't be before the start date.",
  ]);
});

test("the export's net column adds up to the summary's net for the same filters", async () => {
  await scenario();
  const csv = await (await get(staff, `/api/v1/commissions/export${range}`)).text();
  const rows = csv.trim().split("\r\n").slice(1);
  // Net is the tenth column; "640.00" becomes 64000 cents.
  const netCents = rows.map((row) => Number(row.split(",")[9]?.replace(".", "")));
  expect(rows).toHaveLength(3);
  expect(netCents.reduce((sum, cents) => sum + cents, 0)).toBe(
    (await summary(range)).totals.netMinor,
  );
});
