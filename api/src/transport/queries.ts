import { asc, eq, sql } from "drizzle-orm";
import { todayInNassau } from "../dates";
import { db, type Tx } from "../db/client";
import {
  type LegDirection,
  type TransferType,
  transportLegs,
  transportQuotes,
  transportRequests,
  users,
} from "../db/schema";
import { notFound } from "../http/errors";

type RequestRow = typeof transportRequests.$inferSelect;
type QuoteRow = typeof transportQuotes.$inferSelect;
type LegRow = typeof transportLegs.$inferSelect;
type Handle = Tx | typeof db;

export type RequestDisplayStatus = "new" | "quoted" | "expired" | "declined";
export type QuoteDisplayStatus = "draft" | "sent" | "expired" | "declined";

// A sent quote works until the end of its valid-until day in Nassau (spec, "Quote").
export const isPastValidity = (validUntil: string) => validUntil < todayInNassau();

// The same rule inside a query. Needs transport_quotes left-joined on the request.
export const displayStatusSql = sql<RequestDisplayStatus>`CASE WHEN ${transportRequests.status} = 'quoted' AND ${transportQuotes.validUntil} < (now() AT TIME ZONE 'America/Nassau')::date THEN 'expired' ELSE ${transportRequests.status}::text END`;

// "Expired" is never stored (spec, "Request status").
function requestDisplayStatus(request: RequestRow, quote: QuoteRow | null): RequestDisplayStatus {
  if (request.status === "quoted" && quote && isPastValidity(quote.validUntil)) return "expired";
  return request.status;
}

function quoteDisplayStatus(quote: QuoteRow): QuoteDisplayStatus {
  if (quote.status === "sent" && isPastValidity(quote.validUntil)) return "expired";
  return quote.status;
}

// The legs a request needs, in the order screens show them.
export const legsFor = (type: TransferType): LegDirection[] =>
  type === "round_trip" ? ["arrival", "departure"] : [type];

export async function findRequest(id: string, tx: Handle = db) {
  const [row] = await tx.select().from(transportRequests).where(eq(transportRequests.id, id));
  if (!row) throw notFound();
  return row;
}

export async function findQuote(id: string, tx: Handle = db) {
  const [row] = await tx.select().from(transportQuotes).where(eq(transportQuotes.id, id));
  if (!row) throw notFound();
  return row;
}

// The enum's order (arrival, departure) is the display order.
export const legsOf = (quoteId: string, tx: Handle = db) =>
  tx
    .select()
    .from(transportLegs)
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.direction));

export async function findQuoteWithLegs(requestId: string, tx: Handle = db) {
  const [quote] = await tx
    .select()
    .from(transportQuotes)
    .where(eq(transportQuotes.requestId, requestId));
  if (!quote) return null;
  return { quote, legs: await legsOf(quote.id, tx) };
}

// The trip details the guest gave for one direction, or null when they didn't ask for it.
function trip(flight: string | null, date: string | null, time: string | null) {
  return flight && date && time ? { flight, date, time } : null;
}

export function toRequestDto(row: RequestRow, status: RequestDisplayStatus) {
  return {
    id: row.id,
    reference: row.reference,
    status,
    transferType: row.transferType,
    guestName: row.guestName,
    guestEmail: row.guestEmail,
    guestPhone: row.guestPhone,
    arrival: trip(row.arrivalFlight, row.arrivalDate, row.arrivalTime),
    departure: trip(row.departureFlight, row.departureDate, row.departureTime),
    pickup: row.pickup,
    dropoff: row.dropoff,
    passengers: row.passengers,
    bags: row.bags,
    notes: row.notes,
    timeZone: row.timeZone,
    declinedAt: row.declinedAt,
    createdAt: row.createdAt,
    version: row.version,
  };
}

export const toLegDto = (leg: LegRow) => ({
  direction: leg.direction,
  serviceDate: leg.serviceDate,
  pickupTime: leg.pickupTime,
  pickup: leg.pickup,
  dropoff: leg.dropoff,
});

export function toQuoteDto({ quote, legs }: { quote: QuoteRow; legs: LegRow[] }) {
  return {
    id: quote.id,
    requestId: quote.requestId,
    status: quoteDisplayStatus(quote),
    chargeMinor: quote.chargeMinor,
    currency: quote.currency,
    validUntil: quote.validUntil,
    noteToGuest: quote.noteToGuest,
    sentAt: quote.sentAt,
    sentMethod: quote.sentMethod,
    legs: legs.map(toLegDto),
    version: quote.version,
  };
}

async function staffName(userId: string | null) {
  if (!userId) return null;
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return row?.name ?? null;
}

// A30: the request, who declined it, and its quote with legs.
export async function requestDetail(id: string) {
  const request = await findRequest(id);
  const quote = await findQuoteWithLegs(id);
  return {
    ...toRequestDto(request, requestDisplayStatus(request, quote?.quote ?? null)),
    declinedByName: await staffName(request.declinedBy),
    quote: quote ? toQuoteDto(quote) : null,
  };
}
