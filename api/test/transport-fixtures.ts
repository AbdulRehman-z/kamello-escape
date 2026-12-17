import { expect } from "bun:test";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "../src/db/client";
import { type TransferType, transportLegs } from "../src/db/schema";
import { dataOf, type Staff, send } from "./commission-fixtures";
import { daysFromToday, submitRequest } from "./helpers";

type TransferOptions = {
  transferType?: TransferType;
  guestName?: string;
  chargeMinor?: number;
};

// Grace's trip: the arrival in 9 days at 14:10, the return in 14 days at 13:40.
const tripLegs = () => [
  {
    direction: "arrival" as const,
    serviceDate: daysFromToday(9),
    pickupTime: "14:10",
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
  },
  {
    direction: "departure" as const,
    serviceDate: daysFromToday(14),
    pickupTime: "13:40",
    pickup: "Westwind Villas, Cable Beach",
    dropoff: "LPIA departures",
  },
];

export const quoteFields = (transferType: TransferType, chargeMinor = 14000) => ({
  chargeMinor,
  currency: "USD",
  validUntil: daysFromToday(5),
  noteToGuest: "",
  legs: tripLegs().filter((leg) => transferType === "round_trip" || leg.direction === transferType),
});

// A quote sent by link. Nothing is emailed.
export async function sentQuote(staff: Staff, options: TransferOptions = {}) {
  const transferType = options.transferType ?? "round_trip";
  const requestId = await submitRequest({
    transferType,
    ...(options.guestName ? { guestName: options.guestName } : {}),
  });
  const quote = await dataOf(
    await send(staff, "POST", "/api/v1/transport/quotes", {
      requestId,
      ...quoteFields(transferType, options.chargeMinor),
    }),
    201,
  );
  const res = await send(staff, "POST", `/api/v1/transport/quotes/${quote.id}/send`, {
    method: "link",
    version: 1,
  });
  expect(res.status).toBe(200);
  const token = String((await res.json()).link).split("#token=")[1] ?? "";
  return { requestId, quoteId: String(quote.id), version: 2, token };
}

export const accept = (staff: Staff, quoteId: string, version = 2) =>
  send(staff, "POST", "/api/v1/transport/bookings", { quoteId, version });

// A transfer whose quote the guest accepted.
export async function acceptedTransfer(staff: Staff, options: TransferOptions = {}) {
  const quote = await sentQuote(staff, options);
  const { id } = await dataOf(await accept(staff, quote.quoteId), 201);
  return { ...quote, id: String(id) };
}

// The quote's legs, arrival first.
export const legRows = (quoteId: string) =>
  db
    .select()
    .from(transportLegs)
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.direction));

// The API only takes upcoming dates, so tests that need a past ride write it directly.
export const moveLeg = (
  id: string,
  changes: { serviceDate?: string; pickupTime?: string; durationMinutes?: number },
) => db.update(transportLegs).set(changes).where(eq(transportLegs.id, id));

export async function addDriver(staff: Staff, overrides: Record<string, unknown> = {}) {
  const driver = await dataOf(
    await send(staff, "POST", "/api/v1/drivers", {
      name: "Dion Clarke",
      phone: "+1 242 555 0202",
      vehicle: "Chevrolet Suburban, 7 seats",
      plate: "NP 7710",
      ...overrides,
    }),
    201,
  );
  return { id: String(driver.id), name: String(driver.name) };
}

// Puts a driver on a leg directly, for tests that aren't about assigning.
export const giveLeg = (
  legId: string,
  driverId: string,
  changes: Partial<typeof transportLegs.$inferInsert> = {},
) =>
  db
    .update(transportLegs)
    .set({ status: "assigned", driverId, ...changes })
    .where(eq(transportLegs.id, legId));

type Assignment = {
  id: string;
  driverId: string | null;
  version?: number;
  durationMinutes?: number;
  note?: string;
  confirmOverlap?: boolean;
};

// Saves assignments through the API. Version and length default to what is stored.
export async function assign(staff: Staff, legs: Assignment[]) {
  const rows = await db
    .select()
    .from(transportLegs)
    .where(
      inArray(
        transportLegs.id,
        legs.map((leg) => leg.id),
      ),
    );
  const stored = new Map(rows.map((row) => [row.id, row]));
  return send(staff, "POST", "/api/v1/transport/assignments", {
    legs: legs.map((leg) => ({
      version: stored.get(leg.id)?.version,
      durationMinutes: stored.get(leg.id)?.durationMinutes,
      ...leg,
    })),
  });
}
