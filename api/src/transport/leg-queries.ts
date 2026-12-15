import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "../db/client";
import {
  drivers,
  transportBookings,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";

// One day's rides of accepted transfers, in pickup order. Cancelled rides are left out. A quote
// nobody accepted has no transport booking, so the join leaves its legs out too.
export async function dayLegs(date: string) {
  const rows = await db
    .select({
      leg: transportLegs,
      transportBookingId: transportBookings.id,
      reference: transportRequests.reference,
      guestName: transportRequests.guestName,
      passengers: transportRequests.passengers,
      driverName: drivers.name,
    })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportLegs.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .leftJoin(drivers, eq(drivers.id, transportLegs.driverId))
    .where(and(eq(transportLegs.serviceDate, date), ne(transportLegs.status, "cancelled")))
    .orderBy(asc(transportLegs.pickupTime), asc(transportRequests.reference));
  return rows.map(({ leg, driverName, ...trip }) => ({
    ...trip,
    id: leg.id,
    version: leg.version,
    direction: leg.direction,
    serviceDate: leg.serviceDate,
    pickupTime: leg.pickupTime,
    durationMinutes: leg.durationMinutes,
    pickup: leg.pickup,
    dropoff: leg.dropoff,
    status: leg.status,
    driver: leg.driverId && driverName ? { id: leg.driverId, name: driverName } : null,
    note: leg.assignmentNote,
    driverPayableMinor: leg.driverPayableMinor,
  }));
}

export const activeDrivers = () =>
  db
    .select({ id: drivers.id, name: drivers.name, vehicle: drivers.vehicle })
    .from(drivers)
    .where(eq(drivers.status, "active"))
    .orderBy(asc(drivers.name), asc(drivers.id));
