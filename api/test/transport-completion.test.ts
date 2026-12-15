import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportExpenses } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import { acceptedTransfer, addDriver, giveLeg, legRows, moveLeg } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const path = (id: string) => `/api/v1/transport/bookings/${id}`;
const detail = async (id: string) => dataOf(await get(staff, path(id)));
const patch = (id: string, body: Record<string, unknown>) => send(staff, "PATCH", path(id), body);
const complete = (id: string, body: Record<string, unknown>) =>
  send(staff, "POST", `${path(id)}/complete`, body);
const addExpense = (id: string, version: number, overrides: Record<string, unknown> = {}) =>
  send(staff, "POST", `${path(id)}/expenses`, {
    version,
    category: "fuel",
    amountMinor: 1200,
    ...overrides,
  });
const errorOf = async (res: Response) => (await res.json()).error;

// Grace's trip from the spec: $140.00, Dion on the arrival, Keno on the return, both past.
async function gracesTrip() {
  const transfer = await acceptedTransfer(staff);
  const dion = await addDriver(staff);
  const keno = await addDriver(staff, { name: "Keno Smith" });
  const [arrival, back] = await legRows(transfer.quoteId);
  if (!arrival || !back) throw new Error("a round trip has two legs");
  await giveLeg(arrival.id, dion.id, { serviceDate: daysFromToday(-6) });
  await giveLeg(back.id, keno.id, { serviceDate: daysFromToday(-1) });
  return { id: transfer.id, arrivalId: arrival.id, returnId: back.id };
}

type Trip = Awaited<ReturnType<typeof gracesTrip>>;
const pay = (trip: Trip, arrival: number | null, back: number | null, version = 1) => [
  { legId: trip.arrivalId, version, amountMinor: arrival },
  { legId: trip.returnId, version, amountMinor: back },
];

test("the spec's example: $140.00 less $70.00 and $17.00 leaves $53.00", async () => {
  const trip = await gracesTrip();
  await dataOf(await patch(trip.id, { version: 1, driverPayables: pay(trip, 3500, 3500) }));
  await dataOf(await addExpense(trip.id, 2), 201);
  const res = await addExpense(trip.id, 3, {
    category: "parking",
    amountMinor: 500,
    note: "Arrival wait, 40 min",
  });
  const saved = await dataOf(res, 201);
  expect(saved.figures).toEqual({
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
    missingPayables: 0,
  });
  expect(saved.expenses).toMatchObject([
    { category: "fuel", amountMinor: 1200, note: null },
    { category: "parking", amountMinor: 500, note: "Arrival wait, 40 min" },
  ]);
});

test("payables keep the old and new amount in the audit log, and can be cleared", async () => {
  const trip = await gracesTrip();
  await patch(trip.id, { version: 1, driverPayables: pay(trip, 3500, 0) });
  await patch(trip.id, { version: 2, driverPayables: pay(trip, null, 0, 2) });
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "transport_leg.payable_changed"));
  // The unchanged return leg isn't written again.
  expect(events.map((event) => [event.entityId, event.metadata])).toEqual([
    [trip.arrivalId, { fromMinor: null, toMinor: 3500 }],
    [trip.returnId, { fromMinor: null, toMinor: 0 }],
    [trip.arrivalId, { fromMinor: 3500, toMinor: null }],
  ]);
  expect((await detail(trip.id)).figures.missingPayables).toBe(1);
});

test("a payable needs a driver, a sane amount, its own transfer and a current version", async () => {
  const { id, quoteId } = await acceptedTransfer(staff);
  const [arrival] = await legRows(quoteId);
  const legId = arrival?.id ?? "";
  const save = (driverPayables: object[]) => patch(id, { version: 1, driverPayables });

  const noDriver = await errorOf(await save([{ legId, version: 1, amountMinor: 100 }]));
  expect(noDriver.fieldErrors[`payable.${legId}`]).toEqual(["Assign a driver to this leg first."]);
  const dion = await addDriver(staff);
  await giveLeg(legId, dion.id);
  expect((await save([{ legId, version: 1, amountMinor: -1 }])).status).toBe(422);
  expect((await save([{ legId, version: 1, amountMinor: 10_000_001 }])).status).toBe(422);
  expect((await save([{ legId, version: 7, amountMinor: 100 }])).status).toBe(409);

  const other = await gracesTrip();
  const foreign = [{ legId: other.arrivalId, version: 1, amountMinor: 100 }];
  expect((await save(foreign)).status).toBe(404);
  expect((await detail(id)).version).toBe(1);
});

test("an expense needs a category and an amount, and a double submit adds one", async () => {
  const trip = await gracesTrip();
  const bad = await addExpense(trip.id, 1, { category: "snacks", amountMinor: 0 });
  expect((await errorOf(bad)).fieldErrors).toEqual({
    category: ["Choose a category."],
    amountMinor: ["Enter an amount of at least $0.01."],
  });
  const answers = await Promise.all([addExpense(trip.id, 1), addExpense(trip.id, 1)]);
  expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(await db.select().from(transportExpenses)).toHaveLength(1);
});

test("a removed expense stops counting, but its row stays with who removed it", async () => {
  const trip = await gracesTrip();
  const saved = await dataOf(await addExpense(trip.id, 1), 201);
  const expenseId = saved.expenses[0].id;
  const remove = () => send(staff, "DELETE", `/api/v1/transport/expenses/${expenseId}`);
  expect((await remove()).status).toBe(204);
  expect((await remove()).status).toBe(404);
  expect(await detail(trip.id)).toMatchObject({ expenses: [], figures: { expensesMinor: 0 } });
  const [row] = await db.select().from(transportExpenses);
  expect(row).toMatchObject({ amountMinor: 1200, removedBy: staff.id });
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_expense.added");
  expect(actions).toContain("transport_expense.removed");
});

test("completing saves the form, finishes the legs and closes the trip", async () => {
  const trip = await gracesTrip();
  const done = await dataOf(
    await complete(trip.id, {
      version: 1,
      completedOn: daysFromToday(-1),
      driverPayables: pay(trip, 3500, 3500),
      completionNotes: " Return flight landed 25 minutes late. ",
    }),
  );
  expect(done).toMatchObject({
    status: "completed",
    version: 2,
    completedOn: daysFromToday(-1),
    completionNotes: "Return flight landed 25 minutes late.",
    legs: [{ status: "completed" }, { status: "completed" }],
    figures: { profitMinor: 7000 },
  });
  const again = await complete(trip.id, {
    version: 2,
    completedOn: daysFromToday(0),
    driverPayables: [],
  });
  expect((await errorOf(again)).code).toBe("TRANSFER_COMPLETED");
});

test("completing names each thing that is missing and saves nothing", async () => {
  const trip = await gracesTrip();
  const missing = await complete(trip.id, {
    version: 1,
    completedOn: daysFromToday(-1),
    driverPayables: pay(trip, 3500, null),
  });
  expect((await errorOf(missing)).fieldErrors).toEqual({
    [`payable.${trip.returnId}`]: ["Enter what the driver is owed, even if it's 0.00."],
  });
  expect((await detail(trip.id)).legs[0].driverPayableMinor).toBeNull();

  const { id, quoteId } = await acceptedTransfer(staff, { transferType: "arrival" });
  const [leg] = await legRows(quoteId);
  await moveLeg(leg?.id ?? "", { serviceDate: daysFromToday(-1) });
  const noDriver = await complete(id, {
    version: 1,
    completedOn: daysFromToday(0),
    driverPayables: [],
  });
  expect((await errorOf(noDriver)).fieldErrors).toEqual({
    [`payable.${leg?.id}`]: ["Assign a driver to this leg first."],
  });
});

test("the completed date runs from the last leg's day to today", async () => {
  const trip = await gracesTrip();
  const on = (completedOn: string) =>
    complete(trip.id, { version: 1, completedOn, driverPayables: pay(trip, 0, 0) });
  expect((await errorOf(await on(daysFromToday(1)))).fieldErrors.completedOn).toEqual([
    "The completed date can't be in the future.",
  ]);
  expect((await errorOf(await on(daysFromToday(-2)))).fieldErrors.completedOn[0]).toStartWith(
    "The last leg is on ",
  );
  expect((await on(daysFromToday(0))).status).toBe(200);
});

test("a cancelled leg isn't needed to complete, and a done one counts its pay", async () => {
  const trip = await gracesTrip();
  await send(staff, "POST", `/api/v1/transport/legs/${trip.arrivalId}/done`, { version: 1 });
  await send(staff, "POST", `/api/v1/transport/legs/${trip.returnId}/cancel`, { version: 1 });
  const done = await dataOf(
    await complete(trip.id, {
      version: 1,
      // Before the cancelled leg's day, which no longer matters.
      completedOn: daysFromToday(-4),
      driverPayables: [{ legId: trip.arrivalId, version: 2, amountMinor: 3500 }],
    }),
  );
  expect(done.legs.map((leg: { status: string }) => leg.status)).toEqual([
    "completed",
    "cancelled",
  ]);
  expect(done.figures.profitMinor).toBe(10500);
});

test("costs, notes and the date can change after completion; a cancelled trip is read-only", async () => {
  const trip = await gracesTrip();
  const early = await patch(trip.id, { version: 1, completedOn: daysFromToday(0) });
  expect((await errorOf(early)).fieldErrors.completedOn).toEqual([
    "Mark the trip completed to set this date.",
  ]);
  await complete(trip.id, {
    version: 1,
    completedOn: daysFromToday(0),
    driverPayables: pay(trip, 3500, 3500),
  });
  // The pay that completing required can be corrected, but not emptied.
  const emptied = await patch(trip.id, { version: 2, driverPayables: pay(trip, 3500, null, 3) });
  expect((await errorOf(emptied)).fieldErrors).toEqual({
    [`payable.${trip.returnId}`]: ["Enter what the driver is owed, even if it's 0.00."],
  });
  expect((await addExpense(trip.id, 2)).status).toBe(201);
  const saved = await dataOf(
    await patch(trip.id, {
      version: 3,
      completedOn: daysFromToday(-1),
      completionNotes: "Late receipt added.",
    }),
  );
  expect(saved).toMatchObject({
    status: "completed",
    completedOn: daysFromToday(-1),
    completionNotes: "Late receipt added.",
    figures: { profitMinor: 5800 },
  });

  const cancelled = await acceptedTransfer(staff);
  await send(staff, "POST", `${path(cancelled.id)}/cancel`, { version: 1, reason: "Guest ill" });
  expect((await errorOf(await addExpense(cancelled.id, 2))).code).toBe("TRANSFER_CANCELLED");
});

test("reopening clears the completed date, keeps the legs done and is audited", async () => {
  const trip = await gracesTrip();
  const reopen = (version: number) => send(staff, "POST", `${path(trip.id)}/reopen`, { version });
  expect((await errorOf(await reopen(1))).code).toBe("TRANSFER_NOT_COMPLETED");
  await complete(trip.id, {
    version: 1,
    completedOn: daysFromToday(0),
    driverPayables: pay(trip, 0, 0),
  });
  expect(await dataOf(await reopen(2))).toMatchObject({
    status: "in_progress",
    completedOn: null,
    legs: [{ status: "completed" }, { status: "completed" }],
  });
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_booking.completed");
  expect(actions).toContain("transport_booking.reopened");
});
