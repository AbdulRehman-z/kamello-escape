import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db/client";
import { transportRequests } from "../db/schema";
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

// Guest endpoints: no account. The rate limit runs before validation, so invalid spam counts.
export const guestTransportRoutes = new Hono<PublicEnv>().post(
  "/requests",
  submitLimit,
  validate("json", requestBody),
  async (c) => {
    const [created] = await db
      .insert(transportRequests)
      .values(c.req.valid("json"))
      .returning({ reference: transportRequests.reference });
    if (!created) throw new Error("Transport request insert returned no row");
    return c.json({ data: { reference: created.reference } }, 201);
  },
);
