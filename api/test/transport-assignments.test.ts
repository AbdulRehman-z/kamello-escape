import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportLegs } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import {
  acceptedTransfer,
  addDriver,
  assign,
  giveLeg,
  legRows,
  moveLeg,
  sentQuote,
} from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const DAY = daysFromToday(9);
const legById = async (id: string) =>
  (await db.select().from(transportLegs).where(eq(transportLegs.id, id)))[0];

// A one-way transfer on DAY for this guest, picked up at this time. Returns its leg and reference.
async function rideOn(guestName: string, pickupTime: string, serviceDate = DAY) {
  const { quoteId, requestId } = await acceptedTransfer(staff, {
    transferType: "arrival",
    guestName,
  });
  const [leg] = await legRows(quoteId);
  if (!leg) throw new Error("the transfer has no leg");
  await moveLeg(leg.id, { pickupTime, serviceDate });
  const request = await dataOf(await get(staff, `/api/v1/transport/requests/${requestId}`));
  return { legId: leg.id, reference: String(request.reference) };
}

const errorOf = async (res: Response) => (await res.json()).error;

test("a day lists its rides in pickup order with the active drivers", async () => {
  const dion = await addDriver(staff);
  const off = await addDriver(staff, { name: "Vernon Pratt" });
  await send(staff, "PATCH", `/api/v1/drivers/${off.id}`, { status: "inactive", version: 1 });
  const late = await rideOn("Grace Albury", "14:10");
  const early = await rideOn("Owen Rahming", "09:20");
  const gone = await rideOn("Cancelled Guest", "10:00");
  await db
    .update(transportLegs)
    .set({ status: "cancelled" })
    .where(eq(transportLegs.id, gone.legId));
  await rideOn("Another Day", "09:20", daysFromToday(10));
  // Quoted but not accepted: not a ride yet.
  await sentQuote(staff, { transferType: "arrival" });
  await giveLeg(early.legId, dion.id);

  const day = await dataOf(await get(staff, `/api/v1/transport/legs?date=${DAY}`));
  expect(day.date).toBe(DAY);
  expect(day.legs.map((leg: { id: string }) => leg.id)).toEqual([early.legId, late.legId]);
  expect(day.legs[0]).toMatchObject({
    reference: early.reference,
    guestName: "Owen Rahming",
    passengers: 4,
    pickupTime: "09:20",
    durationMinutes: 60,
    status: "assigned",
    driver: { id: dion.id, name: "Dion Clarke" },
  });
  expect(day.drivers).toEqual([
    { id: dion.id, name: "Dion Clarke", vehicle: "Chevrolet Suburban, 7 seats" },
  ]);
  expect((await get(staff, "/api/v1/transport/legs?date=tomorrow")).status).toBe(422);
});

test("assigning, changing and clearing a driver moves the leg's status and is audited", async () => {
  const dion = await addDriver(staff);
  const keno = await addDriver(staff, { name: "Keno Smith" });
  const { legId } = await rideOn("Grace Albury", "14:10");

  const saved = await assign(staff, [
    { id: legId, driverId: dion.id, durationMinutes: 75, note: " Bring a child seat " },
  ]);
  expect(saved.status).toBe(204);
  expect(await legById(legId)).toMatchObject({
    status: "assigned",
    driverId: dion.id,
    durationMinutes: 75,
    assignmentNote: "Bring a child seat",
    version: 2,
  });
  expect((await assign(staff, [{ id: legId, driverId: keno.id }])).status).toBe(204);
  expect((await assign(staff, [{ id: legId, driverId: null }])).status).toBe(204);
  expect(await legById(legId)).toMatchObject({ status: "pending", driverId: null, version: 4 });

  const events = await db.select().from(auditEvents).where(eq(auditEvents.entityId, legId));
  expect(events.map((event) => event.action)).toEqual([
    "transport_leg.assigned",
    "transport_leg.assigned",
    "transport_leg.unassigned",
  ]);
  expect(events[1]?.metadata).toMatchObject({
    driverId: keno.id,
    previousDriverId: dion.id,
    overlapConfirmed: false,
  });
});

test("changing the driver clears the pay entered for the old one", async () => {
  const dion = await addDriver(staff);
  const keno = await addDriver(staff, { name: "Keno Smith" });
  const { legId } = await rideOn("Grace Albury", "14:10");
  await giveLeg(legId, dion.id, { driverPayableMinor: 3500 });

  // Same driver, new note: the pay stays.
  await assign(staff, [{ id: legId, driverId: dion.id, note: "Gate 2" }]);
  expect((await legById(legId))?.driverPayableMinor).toBe(3500);
  await assign(staff, [{ id: legId, driverId: keno.id }]);
  expect((await legById(legId))?.driverPayableMinor).toBeNull();
});

test("an overlap is refused until confirmed, and names the other ride", async () => {
  const ricardo = await addDriver(staff, { name: "Ricardo Fox" });
  const owen = await rideOn("Owen Rahming", "13:30");
  const grace = await rideOn("Grace Albury", "14:10");
  await giveLeg(owen.legId, ricardo.id, { durationMinutes: 50 });

  const refused = await assign(staff, [{ id: grace.legId, driverId: ricardo.id }]);
  expect(refused.status).toBe(409);
  const error = await errorOf(refused);
  expect(error.code).toBe("DRIVER_OVERLAP");
  expect(error.fieldErrors).toEqual({
    [grace.legId]: [`Ricardo Fox is busy until 2:20 PM with Owen Rahming (${owen.reference}).`],
  });
  expect((await legById(grace.legId))?.driverId).toBeNull();

  const confirmed = await assign(staff, [
    { id: grace.legId, driverId: ricardo.id, confirmOverlap: true },
  ]);
  expect(confirmed.status).toBe(204);
  const [event] = await db.select().from(auditEvents).where(eq(auditEvents.entityId, grace.legId));
  expect(event?.metadata).toMatchObject({ overlapConfirmed: true });
  // A later note on the same ride doesn't ask again.
  expect(
    (await assign(staff, [{ id: grace.legId, driverId: ricardo.id, note: "Sign" }])).status,
  ).toBe(204);
});

test("when both rides are in the save, the later one carries the message", async () => {
  const ricardo = await addDriver(staff, { name: "Ricardo Fox" });
  const owen = await rideOn("Owen Rahming", "13:30");
  const grace = await rideOn("Grace Albury", "14:10");
  const both = (confirmOverlap: boolean) =>
    assign(staff, [
      { id: owen.legId, driverId: ricardo.id },
      { id: grace.legId, driverId: ricardo.id, confirmOverlap },
    ]);
  expect(Object.keys((await errorOf(await both(false))).fieldErrors)).toEqual([grace.legId]);
  expect((await legById(owen.legId))?.driverId).toBeNull();
  expect((await both(true)).status).toBe(204);
});

test("back-to-back rides are fine; a ride past midnight is checked against the next day", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "13:30");
  const next = await rideOn("Grace Albury", "14:30");
  await giveLeg(first.legId, dion.id);
  expect((await assign(staff, [{ id: next.legId, driverId: dion.id }])).status).toBe(204);

  const early = await rideOn("Early Guest", "00:15", daysFromToday(10));
  const late = await rideOn("Late Guest", "23:45");
  await giveLeg(early.legId, dion.id);
  const refused = await assign(staff, [{ id: late.legId, driverId: dion.id }]);
  expect((await errorOf(refused)).fieldErrors[late.legId][0]).toContain(
    "is busy from 12:15 AM with Early Guest",
  );
});

test("a driver freed or finished earlier doesn't block the ride", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "13:30");
  const second = await rideOn("Grace Albury", "14:10");
  await giveLeg(first.legId, dion.id);
  // Both in one save: the first ride loses Dion as the second one gets him.
  const swap = await assign(staff, [
    { id: first.legId, driverId: null },
    { id: second.legId, driverId: dion.id },
  ]);
  expect(swap.status).toBe(204);
});

test("one stale ride leaves every ride unchanged", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "09:20");
  const second = await rideOn("Grace Albury", "14:10");
  const res = await assign(staff, [
    { id: first.legId, driverId: dion.id },
    { id: second.legId, driverId: dion.id, version: 9 },
  ]);
  expect((await errorOf(res)).code).toBe("VERSION_CONFLICT");
  expect((await legById(first.legId))?.driverId).toBeNull();
});

test("two staff giving one driver crossing rides at once: one save wins", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "13:30");
  const second = await rideOn("Grace Albury", "14:10");
  const answers = await Promise.all([
    assign(staff, [{ id: first.legId, driverId: dion.id }]),
    assign(staff, [{ id: second.legId, driverId: dion.id }]),
  ]);
  expect(answers.map((res) => res.status).sort()).toEqual([204, 409]);
});

test("inactive drivers, closed rides, unaccepted quotes and bad lengths are refused", async () => {
  const off = await addDriver(staff, { name: "Vernon Pratt" });
  await send(staff, "PATCH", `/api/v1/drivers/${off.id}`, { status: "inactive", version: 1 });
  const dion = await addDriver(staff);
  const { legId } = await rideOn("Grace Albury", "14:10");

  const inactive = await assign(staff, [{ id: legId, driverId: off.id }]);
  expect(inactive.status).toBe(422);
  expect((await errorOf(inactive)).fieldErrors[legId]).toEqual(["Choose an active driver."]);

  for (const durationMinutes of [14, 721, 30.5]) {
    const res = await assign(staff, [{ id: legId, driverId: dion.id, durationMinutes }]);
    expect(res.status).toBe(422);
  }

  for (const status of ["completed", "cancelled"] as const) {
    await giveLeg(legId, dion.id, { status });
    const closed = await assign(staff, [{ id: legId, driverId: null }]);
    expect((await errorOf(closed)).code).toBe("LEG_CLOSED");
  }

  const { quoteId } = await sentQuote(staff, { transferType: "arrival" });
  const [quoted] = await legRows(quoteId);
  expect((await assign(staff, [{ id: quoted?.id ?? "", driverId: dion.id }])).status).toBe(404);
});
