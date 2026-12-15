import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Tx } from "../db/client";
import {
  bookings,
  clients,
  drivers,
  transportAttachments,
  transportBookings,
  transportExpenses,
  transportLegs,
  transportQuotes,
  transportRequests,
  users,
} from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { tripFigures } from "./costs";

export type TransferRow = typeof transportBookings.$inferSelect;

// Locks the transfer for the rest of the transaction. With a version, a stale one is a 409.
export async function lockTransfer(tx: Tx, id: string, version?: number) {
  const [row] = await tx
    .select()
    .from(transportBookings)
    .where(eq(transportBookings.id, id))
    .for("update");
  if (!row) throw notFound();
  if (version !== undefined && row.version !== version) throw versionConflict();
  return row;
}

export function requireNotCancelled(transfer: TransferRow) {
  if (transfer.status === "cancelled") {
    throw new AppError(
      409,
      "TRANSFER_CANCELLED",
      "This transfer was cancelled, so it can't be changed.",
    );
  }
}

// Open means scheduled or in progress.
export function requireOpen(transfer: TransferRow) {
  requireNotCancelled(transfer);
  if (transfer.status === "completed") {
    throw new AppError(409, "TRANSFER_COMPLETED", "This trip is completed. Reopen it first.");
  }
}

// Locked in id order, like assignments.ts locks them, so the two never wait on each other.
export const lockLegs = (tx: Tx, quoteId: string) =>
  tx
    .select()
    .from(transportLegs)
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.id))
    .for("update");

const acceptedByUser = alias(users, "accepted_by_user");
const cancelledByUser = alias(users, "cancelled_by_user");

async function findTransfer(id: string) {
  const [row] = await db
    .select({
      transfer: transportBookings,
      quote: transportQuotes,
      request: transportRequests,
      acceptedByName: acceptedByUser.name,
      cancelledByName: cancelledByUser.name,
      booking: { id: bookings.id, reference: bookings.reference, title: bookings.title },
      client: { id: clients.id, name: clients.name },
    })
    .from(transportBookings)
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportBookings.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .innerJoin(acceptedByUser, eq(acceptedByUser.id, transportBookings.acceptedBy))
    .leftJoin(cancelledByUser, eq(cancelledByUser.id, transportBookings.cancelledBy))
    .leftJoin(bookings, eq(bookings.id, transportBookings.bookingId))
    .leftJoin(clients, eq(clients.id, bookings.clientId))
    .where(eq(transportBookings.id, id));
  if (!row) throw notFound();
  return row;
}

async function legsWithDrivers(quoteId: string) {
  const rows = await db
    .select({
      leg: transportLegs,
      driver: {
        id: drivers.id,
        name: drivers.name,
        vehicle: drivers.vehicle,
        plate: drivers.plate,
      },
    })
    .from(transportLegs)
    .leftJoin(drivers, eq(drivers.id, transportLegs.driverId))
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.direction));
  return rows.map(({ leg, driver }) => ({
    id: leg.id,
    version: leg.version,
    direction: leg.direction,
    serviceDate: leg.serviceDate,
    pickupTime: leg.pickupTime,
    durationMinutes: leg.durationMinutes,
    pickup: leg.pickup,
    dropoff: leg.dropoff,
    status: leg.status,
    driver,
    note: leg.assignmentNote,
    driverPayableMinor: leg.driverPayableMinor,
  }));
}

const currentExpenses = (transferId: string) =>
  db
    .select({
      id: transportExpenses.id,
      category: transportExpenses.category,
      amountMinor: transportExpenses.amountMinor,
      note: transportExpenses.note,
    })
    .from(transportExpenses)
    .where(
      and(
        eq(transportExpenses.transportBookingId, transferId),
        isNull(transportExpenses.removedAt),
      ),
    )
    .orderBy(asc(transportExpenses.createdAt), asc(transportExpenses.id));

const currentAttachments = (transferId: string) =>
  db
    .select({
      id: transportAttachments.id,
      fileName: transportAttachments.fileName,
      mimeType: transportAttachments.mimeType,
      sizeBytes: transportAttachments.sizeBytes,
      uploadedByName: users.name,
      createdAt: transportAttachments.createdAt,
    })
    .from(transportAttachments)
    .innerJoin(users, eq(users.id, transportAttachments.uploadedBy))
    .where(
      and(
        eq(transportAttachments.transportBookingId, transferId),
        isNull(transportAttachments.archivedAt),
      ),
    )
    .orderBy(desc(transportAttachments.createdAt), desc(transportAttachments.id));

// Everything A32 and A35 show. Staff only: it carries driver pay, expenses and profit.
export async function transferDetail(id: string) {
  const { transfer, quote, request, acceptedByName, cancelledByName, booking, client } =
    await findTransfer(id);
  const [legs, expenses, attachments] = await Promise.all([
    legsWithDrivers(quote.id),
    currentExpenses(id),
    currentAttachments(id),
  ]);
  return {
    id,
    version: transfer.version,
    status: transfer.status,
    reference: request.reference,
    requestId: request.id,
    guestName: request.guestName,
    transferType: request.transferType,
    pickup: request.pickup,
    dropoff: request.dropoff,
    passengers: request.passengers,
    bags: request.bags,
    requestedAt: request.createdAt,
    quoteSentAt: quote.sentAt,
    acceptedAt: transfer.createdAt,
    acceptedByName,
    chargeMinor: quote.chargeMinor,
    currency: quote.currency,
    legs,
    tripBooking: booking && client ? { ...booking, client } : null,
    expenses,
    attachments,
    figures: tripFigures(
      quote.chargeMinor,
      legs,
      expenses.map((expense) => expense.amountMinor),
    ),
    completedOn: transfer.completedOn,
    completionNotes: transfer.completionNotes,
    cancelledAt: transfer.cancelledAt,
    cancelledByName,
    cancelReason: transfer.cancelReason,
  };
}
