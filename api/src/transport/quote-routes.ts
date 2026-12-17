import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { newToken } from "../auth/tokens";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import {
  legDirection,
  MAX_QUOTE_MINOR,
  quoteSendMethod,
  type TransferType,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";
import { transportQuoteEmail } from "../email/messages";
import { emails } from "../email/queue";
import { env } from "../env";
import { AppError, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { localTime, optionalText, requiredText, upcomingDate } from "./fields";
import {
  findQuoteWithLegs,
  isPastValidity,
  legsFor,
  lockRequest,
  lockRequestOfQuote,
  quoteAccepted,
  toQuoteDto,
} from "./queries";

const legBody = z.object({
  direction: z.enum(legDirection.enumValues),
  serviceDate: upcomingDate("Pick the date."),
  pickupTime: localTime("Enter the pickup time."),
  pickup: requiredText(300, "Enter the pickup place.", "Keep the pickup under 300 characters."),
  dropoff: requiredText(
    300,
    "Enter the drop-off place.",
    "Keep the drop-off under 300 characters.",
  ),
});

const quoteFields = z.object({
  chargeMinor: z
    .number({ error: "Enter the client charge." })
    .int("Enter the charge in dollars and cents.")
    .min(1, "Enter a charge of at least $0.01.")
    .max(MAX_QUOTE_MINOR, "Keep the charge at $100,000.00 or less."),
  currency: z.literal("USD", { error: "Quotes are in USD." }),
  validUntil: upcomingDate("Pick the date the quote is valid until."),
  noteToGuest: optionalText(2000, "Keep the note under 2,000 characters."),
  legs: z.array(legBody).min(1).max(2),
});

const createBody = quoteFields.extend({ requestId: z.uuid("Choose a request.") });
const patchBody = quoteFields.extend({ version: z.number().int().positive() });
const sendBody = z.object({
  method: z.enum(quoteSendMethod.enumValues, { error: "Choose email or copy link." }),
  version: z.number().int().positive(),
});

type LegInput = z.infer<typeof legBody>;

const legsMismatch = () =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    legs: ["The legs don't match this request. Reload the page and try again."],
  });
const quoteExists = () =>
  new AppError(409, "QUOTE_EXISTS", "This request already has a quote. Reload to edit it.");
const requestDeclined = () =>
  new AppError(409, "REQUEST_DECLINED", "This request was declined, so it can't be quoted.");
const quoteDeclined = () =>
  new AppError(409, "QUOTE_DECLINED", "This quote was declined, so it can't be changed or sent.");
const validityPassed = () =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    validUntil: ["This date has passed. Pick today or a later date, save, then send."],
  });

// The legs must be exactly the ones the request asked for, in display order.
function requireMatchingLegs(type: TransferType, legs: LegInput[]) {
  const given = legs.map((leg) => leg.direction).join(",");
  if (given !== legsFor(type).join(",")) throw legsMismatch();
}

// A request's directions never change, so each save updates the same one or two rows.
async function saveLegs(tx: Tx, quoteId: string, legs: LegInput[]) {
  await tx
    .insert(transportLegs)
    .values(legs.map((leg) => ({ ...leg, quoteId })))
    .onConflictDoUpdate({
      target: [transportLegs.quoteId, transportLegs.direction],
      set: {
        serviceDate: sql.raw("excluded.service_date"),
        pickupTime: sql.raw("excluded.pickup_time"),
        pickup: sql.raw("excluded.pickup"),
        dropoff: sql.raw("excluded.dropoff"),
        updatedAt: new Date(),
        version: sql`${transportLegs.version} + 1`,
      },
    });
}

async function quoteDto(requestId: string) {
  const quote = await findQuoteWithLegs(requestId);
  if (!quote) throw new Error(`Quote for request ${requestId} disappeared`);
  return toQuoteDto(quote);
}

export const transportQuoteRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", createBody), async (c) => {
    const { requestId, legs, ...fields } = c.req.valid("json");
    const actor = c.get("user");
    try {
      await db.transaction(async (tx) => {
        const request = await lockRequest(tx, requestId);
        if (request.status === "declined") throw requestDeclined();
        if (await findQuoteWithLegs(requestId, tx)) throw quoteExists();
        requireMatchingLegs(request.transferType, legs);
        const [created] = await tx
          .insert(transportQuotes)
          .values({ ...fields, requestId, createdBy: actor.id })
          .returning({ id: transportQuotes.id });
        if (!created) throw new Error("Transport quote insert returned no row");
        await saveLegs(tx, created.id, legs);
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "transport_quote.created",
          entityType: "transport_quote",
          entityId: created.id,
          requestId: c.get("requestId"),
        });
      });
    } catch (err) {
      // Two staff saving the first quote at the same moment: the unique key lets one win.
      if (isUniqueViolation(err)) throw quoteExists();
      throw err;
    }
    return c.json({ data: await quoteDto(requestId) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, legs, ...fields } = c.req.valid("json");
    const actor = c.get("user");
    const requestId = await db.transaction(async (tx) => {
      const { request, quote } = await lockRequestOfQuote(tx, id);
      if (quote.status === "declined") throw quoteDeclined();
      if (quote.status === "accepted") throw quoteAccepted();
      requireMatchingLegs(request.transferType, legs);
      const wasSent = quote.status === "sent";
      // Any edit returns the quote to draft and cancels the guest's link, so the guest never
      // sees a price that differs from the one staff now have (spec, "Quote").
      const [updated] = await tx
        .update(transportQuotes)
        .set({
          ...fields,
          status: "draft",
          tokenHash: null,
          sentAt: null,
          sentMethod: null,
          version: version + 1,
        })
        .where(and(eq(transportQuotes.id, id), eq(transportQuotes.version, version)))
        .returning({ id: transportQuotes.id });
      if (!updated) throw versionConflict();
      await saveLegs(tx, id, legs);
      if (wasSent) {
        // The guest has no working link now, so the request is waiting on a quote again.
        await tx
          .update(transportRequests)
          .set({ status: "new", version: sql`${transportRequests.version} + 1` })
          .where(eq(transportRequests.id, request.id));
      }
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: wasSent ? "transport_quote.reopened" : "transport_quote.updated",
        entityType: "transport_quote",
        entityId: id,
        requestId: c.get("requestId"),
      });
      return request.id;
    });
    return c.json({ data: await quoteDto(requestId) });
  })
  .post("/:id/send", validate("json", sendBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { method, version } = c.req.valid("json");
    const actor = c.get("user");
    const { request, token } = await db.transaction(async (tx) => {
      const { request: found, quote } = await lockRequestOfQuote(tx, id);
      if (quote.status === "declined") throw quoteDeclined();
      if (quote.status === "accepted") throw quoteAccepted();
      if (isPastValidity(quote.validUntil)) throw validityPassed();
      // Every send makes a new link, which cancels any earlier one.
      const link = newToken();
      const [updated] = await tx
        .update(transportQuotes)
        .set({
          status: "sent",
          tokenHash: link.hash,
          sentAt: new Date(),
          sentMethod: method,
          version: version + 1,
        })
        .where(and(eq(transportQuotes.id, id), eq(transportQuotes.version, version)))
        .returning({ id: transportQuotes.id });
      if (!updated) throw versionConflict();
      await tx
        .update(transportRequests)
        .set({ status: "quoted", version: sql`${transportRequests.version} + 1` })
        .where(eq(transportRequests.id, found.id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_quote.sent",
        entityType: "transport_quote",
        entityId: id,
        metadata: { method },
        requestId: c.get("requestId"),
      });
      return { request: found, token: link.token };
    });

    const url = `${env.WEB_ORIGIN}/transfer/quote#token=${token}`;
    const data = await quoteDto(request.id);
    if (method === "email") {
      await emails.queue(
        transportQuoteEmail({
          to: request.guestEmail,
          guestName: request.guestName,
          reference: request.reference,
          legs: data.legs,
          chargeMinor: data.chargeMinor,
          currency: data.currency,
          validUntil: data.validUntil,
          noteToGuest: data.noteToGuest,
          url,
        }),
      );
    }
    // The link is shown once so staff can paste it into WhatsApp. It is never stored.
    return c.json({ data, link: method === "link" ? url : null });
  });
