import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, commissionAdjustments } from "../src/db/schema";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

// $5,980.00 at 12% with the given host share: gross $717.60.
async function record(overrides: Record<string, unknown> = {}) {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff, { rateBps: 1200, ...overrides });
  return addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
}

const adjust = (id: string, body: Record<string, unknown>) =>
  send(staff, "POST", `/api/v1/commissions/${id}/adjustments`, body);

test("a percentage host share follows the change, and current values include it", async () => {
  const r = await record();
  const reason = "Supplier promotion reduced commission";
  const saved = await dataOf(
    await adjust(r.id, { grossDeltaMinor: -5000, reason, version: 1 }),
    201,
  );
  expect(saved).toMatchObject({
    grossMinor: 66760,
    hostMinor: 13352,
    netMinor: 53408,
    original: { grossMinor: 71760, hostMinor: 14352, netMinor: 57408 },
    adjustmentCount: 1,
    version: 2,
  });
  expect(saved.adjustments).toEqual([
    expect.objectContaining({
      grossDeltaMinor: -5000,
      hostDeltaMinor: -1000,
      netDeltaMinor: -4000,
      reason,
      actorName: "Test admin",
    }),
  ]);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.adjusted"));
  expect(event?.metadata).toEqual({
    grossDeltaMinor: -5000,
    hostDeltaMinor: -1000,
    netDeltaMinor: -4000,
    reason,
  });
  const list = await (await get(staff, "/api/v1/commissions")).json();
  expect(list.data[0]).toMatchObject({ grossMinor: 66760, netMinor: 53408, adjustmentCount: 1 });
});

test("a fixed host share stays the same when the gross goes up", async () => {
  const r = await record({ hostShareType: "fixed", hostShareMinor: 10000 });
  expect(r).toMatchObject({ grossMinor: 71760, hostMinor: 10000 });
  const up = await dataOf(
    await adjust(r.id, { grossDeltaMinor: 5000, reason: "Cabin upgrade", version: 1 }),
    201,
  );
  expect(up).toMatchObject({ grossMinor: 76760, hostMinor: 10000, netMinor: 66760 });
});

test("a full reversal ends at zero with a percentage host share", async () => {
  const r = await record();
  const reversed = await dataOf(
    await adjust(r.id, {
      grossDeltaMinor: -71760,
      reason: "Booking cancelled, commission reversed",
      version: 1,
    }),
    201,
  );
  expect(reversed).toMatchObject({ grossMinor: 0, hostMinor: 0, netMinor: 0 });
});

test("a full reversal ends at zero with a fixed host share", async () => {
  const r = await record({ hostShareType: "fixed", hostShareMinor: 10000 });
  const reversed = await dataOf(
    await adjust(r.id, {
      grossDeltaMinor: -71760,
      reason: "Booking cancelled, commission reversed",
      version: 1,
    }),
    201,
  );
  expect(reversed).toMatchObject({ grossMinor: 0, hostMinor: 0, netMinor: 0 });
});

test("zero, a blank reason and going below zero are refused", async () => {
  const r = await record();
  const zero = await adjust(r.id, { grossDeltaMinor: 0, reason: "Nothing", version: 1 });
  expect((await zero.json()).error.fieldErrors.grossDeltaMinor).toEqual([
    "Enter a change other than zero.",
  ]);
  const blank = await adjust(r.id, { grossDeltaMinor: -100, reason: " ", version: 1 });
  expect((await blank.json()).error.fieldErrors.reason).toEqual([
    "Give a reason for the adjustment.",
  ]);
  const below = await adjust(r.id, { grossDeltaMinor: -71761, reason: "Too much", version: 1 });
  expect(below.status).toBe(422);
  expect((await below.json()).error.fieldErrors.grossDeltaMinor).toEqual([
    "This would take the commission below zero.",
  ]);
  expect(await db.$count(commissionAdjustments)).toBe(0);
});

test("an adjustment that would leave the host share above the gross is refused", async () => {
  const r = await record();
  // Only data written outside the API can get here; the check guards it anyway.
  await db.insert(commissionAdjustments).values({
    commissionId: r.id,
    grossDeltaMinor: -60000,
    hostDeltaMinor: 0,
    netDeltaMinor: -60000,
    currency: "USD",
    reason: "Written directly",
    actorUserId: staff.id,
  });
  const res = await adjust(r.id, { grossDeltaMinor: 100, reason: "Small fix", version: 1 });
  expect((await res.json()).error.fieldErrors.grossDeltaMinor).toEqual([
    "This would leave the host share above the commission.",
  ]);
});

test("two adjustments sent at once with the same version: one is saved", async () => {
  const r = await record();
  const body = { grossDeltaMinor: -5000, reason: "Supplier promotion", version: 1 };
  const results = await Promise.all([adjust(r.id, body), adjust(r.id, body)]);
  expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(await db.$count(commissionAdjustments)).toBe(1);
});

test("received records can still be adjusted", async () => {
  const r = await record();
  await dataOf(
    await send(staff, "PATCH", `/api/v1/commissions/${r.id}`, {
      status: "received",
      receivedOn: daysFromToday(0),
      version: 1,
    }),
  );
  const res = await adjust(r.id, {
    grossDeltaMinor: -1000,
    reason: "Supplier paid less",
    version: 2,
  });
  expect(res.status).toBe(201);
});
