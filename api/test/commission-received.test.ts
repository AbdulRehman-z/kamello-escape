import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents } from "../src/db/schema";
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
