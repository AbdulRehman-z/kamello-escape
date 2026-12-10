import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, commissions } from "../src/db/schema";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

async function pendingRecord() {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff);
  return addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
}

const patch = (id: string, body: Record<string, unknown>) =>
  send(staff, "PATCH", `/api/v1/commissions/${id}`, body);

test("marking received needs a date that isn't in the future", async () => {
  const record = await pendingRecord();
  const noDate = await patch(record.id, { status: "received", version: 1 });
  expect((await noDate.json()).error.fieldErrors.receivedOn).toEqual([
    "Enter the date the supplier paid.",
  ]);
  const future = await patch(record.id, {
    status: "received",
    receivedOn: daysFromToday(1),
    version: 1,
  });
  expect((await future.json()).error.fieldErrors.receivedOn).toEqual([
    "The received date can't be in the future.",
  ]);

  const today = daysFromToday(0);
  const saved = await dataOf(
    await patch(record.id, {
      status: "received",
      receivedOn: today,
      paymentReference: "CL-REM-2291",
      version: 1,
    }),
  );
  expect(saved).toMatchObject({
    status: "received",
    receivedOn: today,
    paymentReference: "CL-REM-2291",
    version: 2,
  });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.marked_received"));
  expect(event?.metadata).toEqual({ receivedOn: today, paymentReference: "CL-REM-2291" });
});

test("undo puts the record back to pending and clears the receipt", async () => {
  const record = await pendingRecord();
  await dataOf(
    await patch(record.id, {
      status: "received",
      receivedOn: daysFromToday(0),
      paymentReference: "CL-REM-2291",
      version: 1,
    }),
  );
  const undone = await dataOf(await patch(record.id, { status: "pending", version: 2 }));
  expect(undone).toMatchObject({
    status: "pending",
    receivedOn: null,
    paymentReference: null,
    version: 3,
  });
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("commission.received_undone");
});

test("a stale version is refused", async () => {
  const record = await pendingRecord();
  await dataOf(await patch(record.id, { expectedOn: "2027-04-05", version: 1 }));
  expect((await patch(record.id, { expectedOn: "2027-04-06", version: 1 })).status).toBe(409);
});

test("the expected date changes only while pending, and the change is logged", async () => {
  const record = await pendingRecord();
  const saved = await dataOf(await patch(record.id, { expectedOn: "2027-04-05", version: 1 }));
  expect(saved.expectedOn).toBe("2027-04-05");
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.expected_date_changed"));
  expect(event?.metadata).toEqual({ from: null, to: "2027-04-05" });

  await dataOf(
    await patch(record.id, { status: "received", receivedOn: daysFromToday(0), version: 2 }),
  );
  const refused = await patch(record.id, { expectedOn: null, version: 3 });
  expect((await refused.json()).error.fieldErrors.expectedOn).toEqual([
    "The expected date can only change while the commission is pending.",
  ]);
});

async function twoPendingRecords() {
  await addRule(staff);
  const first = await bookingWithSupplier(staff, { supplierName: "Coral Line Cruises" });
  const second = await bookingWithSupplier(staff, { supplierName: "Azure Bay Resort" });
  return [
    await addRecord(staff, {
      bookingId: first.booking.id,
      supplierId: first.supplierId,
      baseMinor: 598000,
    }),
    await addRecord(staff, {
      bookingId: second.booking.id,
      supplierId: second.supplierId,
      baseMinor: 745000,
    }),
  ];
}

const markReceived = (body: Record<string, unknown>) =>
  send(staff, "POST", "/api/v1/commissions/mark-received", body);

test("bulk mark received saves every record, with one audit event each", async () => {
  const [a, b] = await twoPendingRecords();
  const today = daysFromToday(0);
  const res = await markReceived({
    records: [
      { id: a.id, version: 1 },
      { id: b.id, version: 1 },
    ],
    receivedOn: today,
    paymentReference: "REM-77",
  });
  expect(await dataOf(res)).toEqual({ count: 2 });
  const rows = await db.select().from(commissions);
  expect(rows.map((r) => [r.status, r.receivedOn, r.paymentReference, r.version])).toEqual([
    ["received", today, "REM-77", 2],
    ["received", today, "REM-77", 2],
  ]);
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.marked_received"));
  expect(events.map((e) => e.entityId).sort()).toEqual([a.id, b.id].sort());
});

test("bulk mark received is all or nothing", async () => {
  const [a, b] = await twoPendingRecords();
  await dataOf(await patch(b.id, { expectedOn: "2027-04-05", version: 1 }));
  const stale = await markReceived({
    records: [
      { id: a.id, version: 1 },
      { id: b.id, version: 1 },
    ],
    receivedOn: daysFromToday(0),
  });
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.message).toBe(
    `These records were changed by someone else or are already received: ${b.booking.reference} · Azure Bay Resort. Reload, then try again.`,
  );
  expect((await db.select().from(commissions)).every((r) => r.status === "pending")).toBe(true);

  // An already received record blocks the batch too.
  await dataOf(await patch(a.id, { status: "received", receivedOn: daysFromToday(0), version: 1 }));
  const received = await markReceived({
    records: [
      { id: a.id, version: 2 },
      { id: b.id, version: 2 },
    ],
    receivedOn: daysFromToday(0),
  });
  expect(received.status).toBe(409);
  const [bRow] = await db.select().from(commissions).where(eq(commissions.id, b.id));
  expect(bRow?.status).toBe("pending");
});

test("bulk mark received takes 1 to 100 different records", async () => {
  const [a] = await twoPendingRecords();
  const errors = async (records: unknown[]) =>
    (await (await markReceived({ records, receivedOn: daysFromToday(0) })).json()).error.fieldErrors
      .records;
  expect(await errors([])).toEqual(["Choose at least one record."]);
  expect(
    await errors([
      { id: a?.id, version: 1 },
      { id: a?.id, version: 1 },
    ]),
  ).toEqual(["Each record can only be listed once."]);
  const many = Array.from({ length: 101 }, () => ({ id: crypto.randomUUID(), version: 1 }));
  expect(await errors(many)).toEqual(["Mark up to 100 records at a time."]);
});
