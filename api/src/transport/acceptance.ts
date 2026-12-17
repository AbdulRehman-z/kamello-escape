import { eq, sql } from "drizzle-orm";
import { writeAudit } from "../audit";
import type { Tx } from "../db/client";
import { transportBookings, transportQuotes, transportRequests } from "../db/schema";
import { AppError, versionConflict } from "../http/errors";
import { isPastValidity, lockRequestOfQuote, quoteAccepted } from "./queries";

const notSent = () =>
  new AppError(409, "QUOTE_NOT_SENT", "This quote isn't with the guest. Send it first.");
const quoteDeclined = () =>
  new AppError(409, "QUOTE_DECLINED", "This quote was declined, so it can't be accepted.");

type Acceptance = { quoteId: string; version: number; actorId: string; requestId: string };

// Records that the guest accepted and creates the transport booking, once per quote (Handover §5:
// "acceptance creates linked booking once"). An expired quote is fine: the guest may have said
// yes on the last day (spec, "Recording acceptance"). Returns the transport booking's id.
export async function acceptQuote(tx: Tx, { quoteId, version, actorId, requestId }: Acceptance) {
  const { request, quote } = await lockRequestOfQuote(tx, quoteId);
  if (quote.status === "accepted") throw quoteAccepted();
  if (quote.status === "declined") throw quoteDeclined();
  if (quote.status === "draft") throw notSent();
  if (quote.version !== version) throw versionConflict();

  await tx
    .update(transportQuotes)
    .set({ status: "accepted", version: version + 1 })
    .where(eq(transportQuotes.id, quoteId));
  await tx
    .update(transportRequests)
    .set({ status: "accepted", version: sql`${transportRequests.version} + 1` })
    .where(eq(transportRequests.id, request.id));
  const [created] = await tx
    .insert(transportBookings)
    .values({ quoteId, acceptedBy: actorId })
    .returning({ id: transportBookings.id });
  if (!created) throw new Error("Transport booking insert returned no row");
  await writeAudit(tx, {
    actorUserId: actorId,
    action: "transport_quote.accepted",
    entityType: "transport_quote",
    entityId: quoteId,
    metadata: {
      transportBookingId: created.id,
      quoteExpired: isPastValidity(quote.validUntil),
    },
    requestId,
  });
  return created.id;
}
