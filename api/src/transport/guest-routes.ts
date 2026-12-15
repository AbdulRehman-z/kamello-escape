import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { hashToken } from "../auth/tokens";
import { db } from "../db/client";
import { transportQuotes, transportRequests } from "../db/schema";
import { env } from "../env";
import { AppError } from "../http/errors";
import { rateLimit } from "../http/rate-limit";
import type { PublicEnv } from "../http/types";
import { validate } from "../http/validate";
import {
  FIFTEEN_MINUTES,
  localTime,
  optionalText,
  RATE_LIMIT_MESSAGE,
  requiredText,
  upcomingDate,
} from "./fields";
import { isPastValidity, legsOf, lockRequest, toLegDto } from "./queries";

const emailFormat = z.email();
const EMAIL_MESSAGE = "Enter an email like name@example.com. We send your quote there.";
const PASSENGERS_MESSAGE = "Enter how many passengers, from 1 to 99.";
const BAGS_MESSAGE = "Enter the number of bags, from 0 to 99.";

const flight = (empty: string) => requiredText(100, empty, "Keep the flight under 100 characters.");

const arrivalFields = {
  arrivalFlight: flight("Enter the arrival flight, like CB 214 from Miami."),
  arrivalDate: upcomingDate("Pick the arrival date."),
  arrivalTime: localTime("Enter the landing time."),
};

const departureFields = {
  departureFlight: flight("Enter the departure flight, like CB 219 to Miami."),
  departureDate: upcomingDate("Pick the departure date."),
  departureTime: localTime("Enter the departure time."),
};

const sharedFields = z.object({
  guestName: requiredText(200, "Enter your full name.", "Keep your name under 200 characters."),
  guestEmail: z
    .string({ error: EMAIL_MESSAGE })
    .trim()
    .toLowerCase()
    .refine((value) => emailFormat.safeParse(value).success, EMAIL_MESSAGE),
  guestPhone: optionalText(40, "Keep the phone number under 40 characters."),
  pickup: requiredText(300, "Enter where we pick you up.", "Keep the pickup under 300 characters."),
  dropoff: requiredText(
    300,
    "Enter where we drop you off.",
    "Keep the drop-off under 300 characters.",
  ),
  passengers: z
    .number({ error: PASSENGERS_MESSAGE })
    .int(PASSENGERS_MESSAGE)
    .min(1, PASSENGERS_MESSAGE)
    .max(99, PASSENGERS_MESSAGE),
  bags: z
    .number({ error: BAGS_MESSAGE })
    .int(BAGS_MESSAGE)
    .min(0, BAGS_MESSAGE)
    .max(99, BAGS_MESSAGE)
    .nullable()
    .optional(),
  notes: optionalText(2000, "Keep the notes under 2,000 characters."),
});

// Unknown keys are dropped, so fields for a direction the guest didn't choose are never stored.
const requestBody = z.discriminatedUnion(
  "transferType",
  [
    sharedFields.extend({ transferType: z.literal("arrival"), ...arrivalFields }),
    sharedFields.extend({ transferType: z.literal("departure"), ...departureFields }),
    sharedFields
      .extend({ transferType: z.literal("round_trip"), ...arrivalFields, ...departureFields })
      .refine((body) => body.departureDate >= body.arrivalDate, {
        path: ["departureDate"],
        message: "The departure date must be on or after the arrival date.",
      }),
  ],
  { error: "Choose arrival, departure or round trip." },
);

const submitLimit = rateLimit({
  max: 5,
  windowMs: FIFTEEN_MINUTES,
  message: RATE_LIMIT_MESSAGE,
});

const quoteLimit = rateLimit({ max: 30, windowMs: FIFTEEN_MINUTES, message: RATE_LIMIT_MESSAGE });

// newToken() makes 32 random bytes in base64url: always 43 characters.
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

// Malformed, unknown and cancelled links get the same answer, so a link reveals nothing.
const linkInvalid = () =>
  new AppError(
    404,
    "LINK_INVALID",
    "This link isn't valid. It may have been replaced by a newer quote.",
  );
const quoteClosed = () =>
  new AppError(409, "QUOTE_CLOSED", "This quote can no longer be declined.");

async function findByToken(token: string) {
  if (!TOKEN_FORMAT.test(token)) throw linkInvalid();
  const [row] = await db
    .select({ quote: transportQuotes, request: transportRequests })
    .from(transportQuotes)
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .where(eq(transportQuotes.tokenHash, hashToken(token)));
  if (!row) throw linkInvalid();
  return row;
}

type QuoteRow = typeof transportQuotes.$inferSelect;

function guestStatus(quote: QuoteRow) {
  // An accepted quote stays accepted after its valid-until date.
  if (quote.status === "accepted") return "accepted" as const;
  if (quote.status === "declined") return "declined" as const;
  return isPastValidity(quote.validUntil) ? ("expired" as const) : ("sent" as const);
}

// Guest endpoints: no account. The rate limit runs before validation, so invalid spam counts.
export const guestTransportRoutes = new Hono<PublicEnv>()
  .post("/requests", submitLimit, validate("json", requestBody), async (c) => {
    const [created] = await db
      .insert(transportRequests)
      .values(c.req.valid("json"))
      .returning({ reference: transportRequests.reference });
    if (!created) throw new Error("Transport request insert returned no row");
    return c.json({ data: { reference: created.reference } }, 201);
  })
  // C23. Client-safe: no costs, staff names or notes (AGENTS.md "Clients must never see ...").
  .get("/quotes/:token", quoteLimit, async (c) => {
    const { quote, request } = await findByToken(c.req.param("token"));
    const legs = await legsOf(quote.id);
    return c.json({
      data: {
        reference: request.reference,
        guestName: request.guestName,
        transferType: request.transferType,
        passengers: request.passengers,
        bags: request.bags,
        legs: legs.map(toLegDto),
        chargeMinor: quote.chargeMinor,
        currency: quote.currency,
        validUntil: quote.validUntil,
        noteToGuest: quote.noteToGuest,
        status: guestStatus(quote),
        // The agency's reply mailbox: the guest accepts by writing to it.
        replyEmail: env.EMAIL_REPLY_TO,
      },
    });
  })
  .post("/quotes/:token/decline", quoteLimit, async (c) => {
    const { quote, request } = await findByToken(c.req.param("token"));
    if (guestStatus(quote) !== "sent") throw quoteClosed();
    await db.transaction(async (tx) => {
      await lockRequest(tx, request.id);
      const now = new Date();
      // Only a quote that is still sent can be declined; a second click finds nothing to update.
      const [updated] = await tx
        .update(transportQuotes)
        .set({ status: "declined", declinedAt: now, version: sql`${transportQuotes.version} + 1` })
        .where(and(eq(transportQuotes.id, quote.id), eq(transportQuotes.status, "sent")))
        .returning({ id: transportQuotes.id });
      if (!updated) throw quoteClosed();
      // The link keeps working so the guest sees "You declined this quote".
      await tx
        .update(transportRequests)
        .set({
          status: "declined",
          declinedAt: now,
          declinedBy: null,
          version: sql`${transportRequests.version} + 1`,
        })
        .where(eq(transportRequests.id, request.id));
      await writeAudit(tx, {
        actorUserId: null,
        action: "transport_quote.declined_by_guest",
        entityType: "transport_quote",
        entityId: quote.id,
        metadata: { by: "guest" },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
