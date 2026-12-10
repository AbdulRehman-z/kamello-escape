import { expect, test } from "bun:test";
import { count } from "drizzle-orm";
import { db } from "../src/db/client";
import { transportRequests } from "../src/db/schema";
import { daysFromToday, json, roundTripBody } from "./helpers";

const submit = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  json("POST", "/api/v1/public/transport/requests", body, undefined, headers);

const storedCount = async () =>
  (await db.select({ n: count() }).from(transportRequests))[0]?.n ?? 0;

test("a guest submits a round trip and gets only a reference back", async () => {
  const res = await submit(roundTripBody());
  expect(res.status).toBe(201);
  const body = await res.json();
  expect(Object.keys(body.data)).toEqual(["reference"]);
  expect(body.data.reference).toMatch(/^TR-\d{4,}$/);
  const [row] = await db.select().from(transportRequests);
  expect(row).toMatchObject({
    status: "new",
    transferType: "round_trip",
    guestEmail: "grace.albury@example.com",
    arrivalTime: "14:10",
    departureTime: "16:40",
    timeZone: "America/Nassau",
    passengers: 4,
    bags: 6,
  });
});

test("fields for the other direction are ignored, and blank optional fields are null", async () => {
  const res = await submit(
    roundTripBody({ transferType: "arrival", guestPhone: " ", notes: "", bags: null }),
  );
  expect(res.status).toBe(201);
  const [row] = await db.select().from(transportRequests);
  expect(row).toMatchObject({
    transferType: "arrival",
    departureFlight: null,
    departureDate: null,
    departureTime: null,
    guestPhone: null,
    notes: null,
    bags: null,
  });
});

test("a round trip missing its arrival details lists each field and stores nothing", async () => {
  const res = await submit(
    roundTripBody({ arrivalFlight: "", arrivalDate: undefined, arrivalTime: "2pm" }),
  );
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.arrivalFlight).toEqual(["Enter the arrival flight, like CB 214 from Miami."]);
  expect(fieldErrors.arrivalDate).toEqual(["Pick the arrival date."]);
  expect(fieldErrors.arrivalTime).toEqual(["Enter the landing time."]);
  expect(await storedCount()).toBe(0);
});

test("dates must be today or later, and the departure on or after the arrival", async () => {
  const past = await submit(roundTripBody({ arrivalDate: daysFromToday(-1) }));
  expect((await past.json()).error.fieldErrors.arrivalDate).toEqual([
    "Pick today or a later date.",
  ]);
  const backwards = await submit(
    roundTripBody({ arrivalDate: daysFromToday(5), departureDate: daysFromToday(4) }),
  );
  expect((await backwards.json()).error.fieldErrors.departureDate).toEqual([
    "The departure date must be on or after the arrival date.",
  ]);
  const sameDay = await submit(
    roundTripBody({ arrivalDate: daysFromToday(5), departureDate: daysFromToday(5) }),
  );
  expect(sameDay.status).toBe(201);
});

test("party size and contact details are checked", async () => {
  const res = await submit(
    roundTripBody({ passengers: 0, bags: 100, guestName: " ", guestEmail: "grace@" }),
  );
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.passengers).toEqual(["Enter how many passengers, from 1 to 99."]);
  expect(fieldErrors.bags).toEqual(["Enter the number of bags, from 0 to 99."]);
  expect(fieldErrors.guestName).toEqual(["Enter your full name."]);
  expect(fieldErrors.guestEmail).toEqual([
    "Enter an email like name@example.com. We send your quote there.",
  ]);
});

test("an unknown transfer type is a field error", async () => {
  const res = await submit(roundTripBody({ transferType: "helicopter" }));
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.transferType).toEqual([
    "Choose arrival, departure or round trip.",
  ]);
});

test("the sixth request from one address in 15 minutes is refused", async () => {
  const headers = { "x-forwarded-for": "198.51.100.25" };
  for (let i = 0; i < 5; i += 1) {
    expect((await submit(roundTripBody(), headers)).status).toBe(201);
  }
  const refused = await submit(roundTripBody(), headers);
  expect(refused.status).toBe(429);
  expect((await refused.json()).error.message).toBe(
    "Too many requests from this connection. Try again in 15 minutes.",
  );
});
