import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportBookings } from "../src/db/schema";
import { dataOf, get, makeBooking, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import { acceptedTransfer, addDriver, giveLeg, legRows, moveLeg } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const path = (id: string) => `/api/v1/transport/bookings/${id}`;
const detail = async (id: string) => dataOf(await get(staff, path(id)));
const patch = (id: string, body: Record<string, unknown>) => send(staff, "PATCH", path(id), body);
const cancel = (id: string, body: Record<string, unknown>) =>
  send(staff, "POST", `${path(id)}/cancel`, body);
const legAction = (legId: string, action: "done" | "undo" | "cancel", version: number) =>
  send(staff, "POST", `/api/v1/transport/legs/${legId}/${action}`, { version });
const errorOf = async (res: Response) => (await res.json()).error;

// A round trip with Dion on both legs, both in the past.
async function pastTrip() {
  const transfer = await acceptedTransfer(staff);
  const dion = await addDriver(staff);
  const [arrival, back] = await legRows(transfer.quoteId);
  if (!arrival || !back) throw new Error("a round trip has two legs");
  await giveLeg(arrival.id, dion.id, { serviceDate: daysFromToday(-5) });
  await giveLeg(back.id, dion.id, { serviceDate: daysFromToday(-1) });
  return { id: transfer.id, arrivalId: arrival.id, returnId: back.id, dion };
}

test("the detail has the trip, its legs and an honest zero of everything else", async () => {
  const { id, requestId } = await acceptedTransfer(staff);
  expect(await detail(id)).toMatchObject({
    id,
    version: 1,
    status: "scheduled",
    requestId,
    guestName: "Grace Albury",
    transferType: "round_trip",
    chargeMinor: 14000,
    currency: "USD",
    acceptedByName: "Test admin",
    legs: [
      { direction: "arrival", status: "pending", driver: null, driverPayableMinor: null },
      { direction: "departure", status: "pending", driver: null },
    ],
    tripBooking: null,
    expenses: [],
    attachments: [],
    figures: { driverPayableMinor: 0, expensesMinor: 0, profitMinor: 14000, missingPayables: 2 },
    completedOn: null,
    cancelReason: null,
  });
  expect((await get(staff, path("00000000-0000-4000-8000-000000000000"))).status).toBe(404);
});

test("staff move a transfer between scheduled and in progress, with a version check", async () => {
  const { id } = await acceptedTransfer(staff);
  const saved = await dataOf(await patch(id, { status: "in_progress", version: 1 }));
  expect(saved).toMatchObject({ status: "in_progress", version: 2 });
  expect((await patch(id, { status: "scheduled", version: 1 })).status).toBe(409);
  expect((await patch(id, { status: "completed", version: 2 })).status).toBe(422);
  expect((await patch(id, { status: "cancelled", version: 2 })).status).toBe(422);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "transport_booking.status_changed"));
  expect(event?.metadata).toEqual({ from: "scheduled", to: "in_progress" });
});

test("a trip booking can be linked, changed and removed, but not an archived one", async () => {
  const { id } = await acceptedTransfer(staff);
  const booking = await makeBooking(staff, { clientName: "Andre Cartwright" });
  const linked = await dataOf(await patch(id, { bookingId: booking.id, version: 1 }));
  expect(linked.tripBooking).toMatchObject({
    id: booking.id,
    reference: booking.reference,
    client: { name: "Andre Cartwright" },
  });

  const archived = await makeBooking(staff);
  await send(staff, "POST", `/api/v1/bookings/${archived.id}/archive`);
  const refused = await patch(id, { bookingId: archived.id, version: 2 });
  expect((await errorOf(refused)).fieldErrors.bookingId).toEqual([
    "This booking is archived. Choose another one.",
  ]);
  expect(await dataOf(await patch(id, { bookingId: null, version: 2 }))).toMatchObject({
    tripBooking: null,
  });
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_booking.linked");
  expect(actions).toContain("transport_booking.unlinked");
});

test("a leg is marked done after its day comes, and undone", async () => {
  const trip = await pastTrip();
  expect((await legAction(trip.arrivalId, "done", 1)).status).toBe(204);
  expect((await detail(trip.id)).legs[0].status).toBe("completed");
  expect((await legAction(trip.arrivalId, "undo", 1)).status).toBe(409);
  expect((await legAction(trip.arrivalId, "undo", 2)).status).toBe(204);
  expect((await detail(trip.id)).legs[0].status).toBe("assigned");
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_leg.done");
  expect(actions).toContain("transport_leg.undone");
});

test("a leg without a driver, or with a future date, can't be marked done", async () => {
  const { id, quoteId } = await acceptedTransfer(staff);
  const [arrival] = await legRows(quoteId);
  if (!arrival) throw new Error("no leg");
  await moveLeg(arrival.id, { serviceDate: daysFromToday(-1) });
  expect((await errorOf(await legAction(arrival.id, "done", 1))).code).toBe("LEG_UNASSIGNED");
  const dion = await addDriver(staff);
  await giveLeg(arrival.id, dion.id, { serviceDate: daysFromToday(1) });
  expect((await errorOf(await legAction(arrival.id, "done", 1))).code).toBe("LEG_NOT_YET");
  expect((await detail(id)).legs[0].status).toBe("assigned");
});

test("one leg can be cancelled, but the last one can't", async () => {
  const trip = await pastTrip();
  await legAction(trip.arrivalId, "done", 1);
  expect((await legAction(trip.returnId, "cancel", 1)).status).toBe(204);
  expect((await detail(trip.id)).legs[1]).toMatchObject({
    status: "cancelled",
    driver: { id: trip.dion.id },
  });

  const single = await acceptedTransfer(staff, { transferType: "arrival" });
  const [only] = await legRows(single.quoteId);
  expect((await errorOf(await legAction(only?.id ?? "", "cancel", 1))).code).toBe("LAST_LEG");
  expect((await errorOf(await legAction(trip.arrivalId, "cancel", 2))).code).toBe("LEG_CLOSED");
});

test("cancelling a transfer needs a reason, cancels its legs and closes it for good", async () => {
  const { id, quoteId } = await acceptedTransfer(staff);
  const blank = await cancel(id, { version: 1, reason: " " });
  expect((await errorOf(blank)).fieldErrors.reason).toEqual(["Give a reason for cancelling."]);

  const done = await dataOf(await cancel(id, { version: 1, reason: "Flight cancelled" }));
  expect(done).toMatchObject({
    status: "cancelled",
    cancelReason: "Flight cancelled",
    cancelledByName: "Test admin",
    legs: [{ status: "cancelled" }, { status: "cancelled" }],
  });
  expect((await errorOf(await patch(id, { status: "scheduled", version: 2 }))).code).toBe(
    "TRANSFER_CANCELLED",
  );
  const [arrival] = await legRows(quoteId);
  expect((await errorOf(await legAction(arrival?.id ?? "", "undo", 2))).code).toBe(
    "TRANSFER_CANCELLED",
  );
});

test("a transfer with a finished leg can't be cancelled", async () => {
  const trip = await pastTrip();
  await legAction(trip.arrivalId, "done", 1);
  const res = await cancel(trip.id, { version: 1, reason: "Guest left" });
  expect((await errorOf(res)).code).toBe("LEG_DONE");
  const [row] = await db.select().from(transportBookings);
  expect(row?.status).toBe("scheduled");
});
