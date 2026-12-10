import { count, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../db/client";
import { bookings, clients } from "../db/schema";
import { AppError, notFound } from "../http/errors";
import { offset, pageMeta } from "../http/list";

type BookingRow = typeof bookings.$inferSelect;
type BookingWithClient = { booking: BookingRow; clientName: string };

// Every booking list shows the client's name, so lists select the booking and that one column.
const withClientName = { booking: bookings, clientName: clients.name };

export function toBookingListItem({ booking, clientName }: BookingWithClient) {
  return {
    id: booking.id,
    reference: booking.reference,
    client: { id: booking.clientId, name: clientName },
    title: booking.title,
    type: booking.type,
    destination: booking.destination,
    startDate: booking.startDate,
    endDate: booking.endDate,
    passengerCount: booking.passengerCount,
    totalMinor: booking.totalMinor,
    currency: booking.currency,
    status: booking.status,
    archivedAt: booking.archivedAt,
    version: booking.version,
  };
}

export function toBookingDto(row: BookingWithClient) {
  return {
    ...toBookingListItem(row),
    notes: row.booking.notes,
    createdAt: row.booking.createdAt,
    updatedAt: row.booking.updatedAt,
  };
}

export async function findBooking(id: string, tx: Tx | typeof db = db) {
  const [row] = await tx
    .select(withClientName)
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(eq(bookings.id, id));
  if (!row) throw notFound();
  return row;
}

// One page of bookings, newest first. Used by the bookings list and a supplier's related bookings.
export async function listBookings(where: SQL | undefined, page: number, limit: number) {
  const [rows, [totalRow]] = await Promise.all([
    db
      .select(withClientName)
      .from(bookings)
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .where(where)
      .orderBy(desc(bookings.createdAt), desc(bookings.id))
      .limit(limit)
      .offset(offset(page, limit)),
    db
      .select({ total: count() })
      .from(bookings)
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .where(where),
  ]);
  return { data: rows.map(toBookingListItem), meta: pageMeta(page, limit, totalRow?.total ?? 0) };
}

export const bookingArchived = () =>
  new AppError(
    409,
    "BOOKING_ARCHIVED",
    "This booking is archived. Restore it before making changes.",
  );

// Components and passengers can only change while their booking is not archived.
export async function requireEditableBooking(tx: Tx, id: string) {
  const [row] = await tx
    .select({ archivedAt: bookings.archivedAt })
    .from(bookings)
    .where(eq(bookings.id, id));
  if (!row) throw notFound();
  if (row.archivedAt) throw bookingArchived();
}

// A 422 for one form field. Commission routes use it too.
export const fieldProblem = (field: string, message: string) =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", { [field]: [message] });

export const endDateError = () =>
  fieldProblem("endDate", "End date can't be before the start date.");

// The client comes from a form field, so a missing or archived one is a field problem (422).
// Inactive clients can still get bookings; only archived ones are closed.
export async function requireOpenClient(tx: Tx, id: string) {
  const [row] = await tx.select({ status: clients.status }).from(clients).where(eq(clients.id, id));
  if (!row) throw fieldProblem("clientId", "Choose a client.");
  if (row.status === "archived") {
    throw fieldProblem(
      "clientId",
      "This client is archived. Restore them before adding a booking.",
    );
  }
}

// The end date may be missing (an edit that leaves it alone, or a one-day component); only a
// known end date before the start date is wrong. On edit, handlers also check stored dates.
export const datesInOrder = (dates: { startDate?: string; endDate?: string | null }) =>
  !dates.startDate || !dates.endDate || dates.endDate >= dates.startDate;
export const datesMessage = {
  message: "End date can't be before the start date.",
  path: ["endDate"],
};

// Optional text. A blank value stores null, so edit forms can clear the field.
export const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => value || null)
    .optional();
