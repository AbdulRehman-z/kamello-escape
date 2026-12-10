import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookings } from "../src/db/schema";
import {
  addComponent,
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
beforeEach(async () => {
  staff = await signInStaff();
});

const recordsPath = "/api/v1/commissions";

test("a record copies the applicable rule and works out gross, host share and net", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const host = await makeSupplier(staff, "Horizon Travel Network", "host_agency");
  const rule = await addRule(staff, {
    level: "supplier",
    supplierId,
    rateBps: 1200,
    hostAgencyId: host,
  });
  const record = await addRecord(staff, {
    bookingId: booking.id,
    supplierId,
    baseMinor: 598000,
    expectedOn: "2027-04-05",
  });
  expect(record).toMatchObject({
    booking: { id: booking.id, reference: booking.reference, type: "cruise" },
    client: { name: "Tamika Rolle" },
    supplier: { id: supplierId, name: "Coral Line Cruises" },
    ruleId: rule.id,
    terms: {
      commissionType: "percentage",
      rateBps: 1200,
      hostShareType: "percentage",
      hostShareBps: 2000,
    },
    hostAgency: { id: host, name: "Horizon Travel Network" },
    baseMinor: 598000,
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
    original: { grossMinor: 71760, hostMinor: 14352, netMinor: 57408 },
    currency: "USD",
    status: "pending",
    expectedOn: "2027-04-05",
    receivedOn: null,
    adjustmentCount: 0,
    adjustments: [],
    version: 1,
  });
  expect(await dataOf(await get(staff, `${recordsPath}/${record.id}`))).toEqual(record);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("commission.created");
});

test("one record per booking and supplier; a second supplier on the booking gets its own", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff);
  await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  const again = await send(staff, "POST", recordsPath, {
    bookingId: booking.id,
    supplierId,
    baseMinor: 100000,
  });
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("COMMISSION_EXISTS");

  const hotel = await makeSupplier(staff, "Harbourline Suites", "hotel");
  await addComponent(staff, booking.id, hotel);
  const second = await addRecord(staff, {
    bookingId: booking.id,
    supplierId: hotel,
    baseMinor: 52000,
  });
  expect(second.grossMinor).toBe(5200);
});

test("the supplier must be on the booking through a component that wasn't removed", async () => {
  const { booking } = await bookingWithSupplier(staff);
  await addRule(staff);
  const other = await makeSupplier(staff, "Azure Bay Resort", "resort");
  const body = { bookingId: booking.id, supplierId: other, baseMinor: 100000 };
  const missing = await send(staff, "POST", recordsPath, body);
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.supplierId).toEqual([
    "This supplier isn't on the booking. Choose one of the booking's suppliers.",
  ]);
  const componentId = await addComponent(staff, booking.id, other);
  expect((await send(staff, "DELETE", `/api/v1/components/${componentId}`)).status).toBe(204);
  expect((await send(staff, "POST", recordsPath, body)).status).toBe(422);
});

test("a supplier with no rule and an archived booking are refused", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const body = { bookingId: booking.id, supplierId, baseMinor: 100000 };
  const noRule = await send(staff, "POST", recordsPath, body);
  expect(noRule.status).toBe(422);
  expect((await noRule.json()).error.code).toBe("NO_RULE");

  await addRule(staff);
  expect((await send(staff, "POST", `/api/v1/bookings/${booking.id}/archive`)).status).toBe(204);
  const archived = await send(staff, "POST", recordsPath, body);
  expect(archived.status).toBe(409);
  expect((await archived.json()).error.code).toBe("BOOKING_ARCHIVED");
});

test("a fixed host share above the gross is refused", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff, { rateBps: 100, hostShareType: "fixed", hostShareMinor: 10000 });
  const res = await send(staff, "POST", recordsPath, {
    bookingId: booking.id,
    supplierId,
    baseMinor: 500000,
  });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.baseMinor).toEqual([
    "The fixed host share is more than the commission.",
  ]);
});

test("editing a rule changes only the records created afterwards", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const rule = await addRule(staff, { rateBps: 1200 });
  const first = await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  await dataOf(
    await send(staff, "PATCH", `/api/v1/commission-rules/${rule.id}`, {
      commissionType: "fixed",
      fixedMinor: 60000,
      hostShareType: "percentage",
      hostShareBps: 2000,
      version: 1,
    }),
  );
  expect((await dataOf(await get(staff, `${recordsPath}/${first.id}`))).grossMinor).toBe(71760);

  const hotel = await makeSupplier(staff, "Harbourline Suites", "hotel");
  await addComponent(staff, booking.id, hotel);
  const second = await addRecord(staff, {
    bookingId: booking.id,
    supplierId: hotel,
    baseMinor: 52000,
  });
  expect(second).toMatchObject({
    terms: { commissionType: "fixed", fixedMinor: 60000 },
    grossMinor: 60000,
  });
});

test("PATCH refuses amount fields", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff);
  const record = await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  const res = await send(staff, "PATCH", `${recordsPath}/${record.id}`, {
    baseMinor: 1,
    version: 1,
  });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors._form).toEqual([
    "Only the status, received date, payment reference and expected date can change. Amounts change through adjustments.",
  ]);
});

test("the list searches, filters by status, supplier and booking date, newest booking first", async () => {
  await addRule(staff);
  const older = await bookingWithSupplier(staff, {
    clientName: "Nadia Johnson",
    supplierName: "Atlas Rail & Tours",
  });
  const newer = await bookingWithSupplier(staff, { clientName: "Kendra Knowles" });
  // 03:30 UTC on 1 July is 30 June in Nassau.
  await db
    .update(bookings)
    .set({ createdAt: new Date("2026-07-01T03:30:00Z") })
    .where(eq(bookings.id, older.booking.id));
  const a = await addRecord(staff, {
    bookingId: older.booking.id,
    supplierId: older.supplierId,
    baseMinor: 1380000,
  });
  const b = await addRecord(staff, {
    bookingId: newer.booking.id,
    supplierId: newer.supplierId,
    baseMinor: 790000,
  });
  await dataOf(
    await send(staff, "PATCH", `${recordsPath}/${a.id}`, {
      status: "received",
      receivedOn: daysFromToday(0),
      version: 1,
    }),
  );

  const ids = async (query: string): Promise<string[]> =>
    (await (await get(staff, `${recordsPath}${query}`)).json()).data.map(
      (row: { id: string }) => row.id,
    );
  expect(await ids("")).toEqual([b.id, a.id]);
  expect(await ids("?q=nadia")).toEqual([a.id]);
  expect(await ids(`?q=${older.booking.reference}`)).toEqual([a.id]);
  expect(await ids("?q=coral")).toEqual([b.id]);
  expect(await ids("?status=received")).toEqual([a.id]);
  expect(await ids(`?supplierId=${newer.supplierId}`)).toEqual([b.id]);
  expect(await ids(`?bookingId=${newer.booking.id}`)).toEqual([b.id]);
  expect(await ids("?from=2026-06-30&to=2026-06-30")).toEqual([a.id]);
  expect(await ids("?from=2026-07-01&to=2026-07-31")).toEqual([]);
});
