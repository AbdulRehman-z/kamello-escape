import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { hashToken } from "../src/auth/tokens";
import { db } from "../src/db/client";
import { auditEvents, transportQuotes, transportRequests } from "../src/db/schema";
import { emails } from "../src/email/queue";
import { daysFromToday, json, makeUser, signIn, submitRequest } from "./helpers";

// No email leaves during these tests. Spies outlive their test file, so it is put back
// at the end (decision log, 8 Dec).
const queueSpy = spyOn(emails, "queue");
afterAll(() => queueSpy.mockRestore());

let staff = "";
beforeEach(async () => {
  queueSpy.mockClear();
  queueSpy.mockResolvedValue(undefined);
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

const roundTripLegs = () => [
  {
    direction: "arrival",
    serviceDate: daysFromToday(9),
    pickupTime: "14:10",
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
  },
  {
    direction: "departure",
    serviceDate: daysFromToday(14),
    pickupTime: "13:40",
    pickup: "Westwind Villas, Cable Beach",
    dropoff: "LPIA departures",
  },
];

const quoteBody = (overrides: Record<string, unknown> = {}) => ({
  chargeMinor: 17000,
  currency: "USD",
  validUntil: daysFromToday(5),
  noteToGuest: "A child car seat is included.",
  legs: roundTripLegs(),
  ...overrides,
});

async function createQuote(requestId: string, overrides: Record<string, unknown> = {}) {
  const res = await json(
    "POST",
    "/api/v1/transport/quotes",
    { requestId, ...quoteBody(overrides) },
    staff,
  );
  expect(res.status).toBe(201);
  return (await res.json()).data as { id: string; version: number; status: string };
}

const send = (id: string, method: "email" | "link", version: number) =>
  json("POST", `/api/v1/transport/quotes/${id}/send`, { method, version }, staff);

const requestRow = async (id: string) =>
  (await db.select().from(transportRequests).where(eq(transportRequests.id, id)))[0];
const quoteRow = async (id: string) =>
  (await db.select().from(transportQuotes).where(eq(transportQuotes.id, id)))[0];

test("quote routes are for staff only", async () => {
  const requestId = await submitRequest();
  expect(
    (await json("POST", "/api/v1/transport/quotes", { requestId, ...quoteBody() })).status,
  ).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  const res = await json("POST", "/api/v1/transport/quotes", { requestId, ...quoteBody() }, cookie);
  expect(res.status).toBe(403);
});

test("staff save a draft quote; the request stays new and the guest has no link", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  expect(quote).toMatchObject({
    status: "draft",
    chargeMinor: 17000,
    currency: "USD",
    noteToGuest: "A child car seat is included.",
    sentAt: null,
    legs: [{ direction: "arrival", pickupTime: "14:10" }, { direction: "departure" }],
    version: 1,
  });
  expect((await requestRow(requestId))?.status).toBe("new");
  expect((await quoteRow(quote.id))?.tokenHash).toBeNull();
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("transport_quote.created");
});

test("quote fields are checked and nothing is stored when they are wrong", async () => {
  const requestId = await submitRequest();
  const res = await json(
    "POST",
    "/api/v1/transport/quotes",
    {
      requestId,
      ...quoteBody({
        chargeMinor: 0,
        validUntil: daysFromToday(-1),
        legs: [{ ...roundTripLegs()[0], pickupTime: "" }, roundTripLegs()[1]],
      }),
    },
    staff,
  );
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.chargeMinor).toEqual(["Enter a charge of at least $0.01."]);
  expect(fieldErrors.validUntil).toEqual(["Pick today or a later date."]);
  expect(fieldErrors["legs.0.pickupTime"]).toEqual(["Enter the pickup time."]);
  expect(await db.select().from(transportQuotes)).toEqual([]);
});

test("the legs must match the request's transfer type", async () => {
  const requestId = await submitRequest();
  const res = await json(
    "POST",
    "/api/v1/transport/quotes",
    { requestId, ...quoteBody({ legs: [roundTripLegs()[0]] }) },
    staff,
  );
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.legs).toEqual([
    "The legs don't match this request. Reload the page and try again.",
  ]);
});

test("a request gets one quote, and a declined request gets none", async () => {
  const requestId = await submitRequest();
  await createQuote(requestId);
  const second = await json(
    "POST",
    "/api/v1/transport/quotes",
    { requestId, ...quoteBody() },
    staff,
  );
  expect(second.status).toBe(409);
  expect((await second.json()).error.code).toBe("QUOTE_EXISTS");

  const declinedId = await submitRequest();
  await json(
    "PATCH",
    `/api/v1/transport/requests/${declinedId}`,
    { status: "declined", version: 1 },
    staff,
  );
  const refused = await json(
    "POST",
    "/api/v1/transport/quotes",
    { requestId: declinedId, ...quoteBody() },
    staff,
  );
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("REQUEST_DECLINED");
});

test("sending by link returns the link once and stores only its hash", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  const res = await send(quote.id, "link", 1);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.data).toMatchObject({ status: "sent", sentMethod: "link", version: 2 });
  const match = /\/transfer\/quote#token=([A-Za-z0-9_-]{43})$/.exec(body.link);
  expect(match).not.toBeNull();
  const token = match?.[1] ?? "";
  expect((await quoteRow(quote.id))?.tokenHash).toBe(hashToken(token));
  expect((await requestRow(requestId))?.status).toBe("quoted");
  const sent = (await db.select().from(auditEvents)).find(
    (e) => e.action === "transport_quote.sent",
  );
  expect(sent?.metadata).toEqual({ method: "link" });
});

test("sending by email queues one quote email to the guest and returns no link", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  const res = await send(quote.id, "email", 1);
  expect(res.status).toBe(200);
  expect((await res.json()).link).toBeNull();
  expect(queueSpy).toHaveBeenCalledTimes(1);
  const email = queueSpy.mock.calls[0]?.[0];
  const reference = (await requestRow(requestId))?.reference ?? "";
  expect(email?.to).toBe("grace.albury@example.com");
  expect(email?.subject).toBe(`Your Ka'Mello Escapes transfer quote, ${reference}`);
  expect(email?.text).toContain("Total: $170.00 USD");
  expect(email?.text).toContain("To accept, reply to this email.");
  expect(email?.text).toMatch(/\/transfer\/quote#token=[A-Za-z0-9_-]{43}/);
});

test("sending again replaces the link", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  const first = (await (await send(quote.id, "link", 1)).json()).link;
  const second = (await (await send(quote.id, "link", 2)).json()).link;
  expect(second).not.toBe(first);
  const token = second.split("#token=")[1];
  expect((await quoteRow(quote.id))?.tokenHash).toBe(hashToken(token));
});

test("editing a sent quote returns it to draft, cancels the link and reopens the request", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  await send(quote.id, "link", 1);
  const res = await json(
    "PATCH",
    `/api/v1/transport/quotes/${quote.id}`,
    { ...quoteBody({ chargeMinor: 19000 }), version: 2 },
    staff,
  );
  expect(res.status).toBe(200);
  expect((await res.json()).data).toMatchObject({
    status: "draft",
    chargeMinor: 19000,
    sentAt: null,
    version: 3,
  });
  expect((await quoteRow(quote.id))?.tokenHash).toBeNull();
  expect((await requestRow(requestId))?.status).toBe("new");
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("transport_quote.reopened");
});

test("a past valid-until date can't be sent; stale versions are 409", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  expect((await send(quote.id, "link", 7)).status).toBe(409);
  const stalePatch = await json(
    "PATCH",
    `/api/v1/transport/quotes/${quote.id}`,
    { ...quoteBody(), version: 7 },
    staff,
  );
  expect(stalePatch.status).toBe(409);

  await db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(-1) })
    .where(eq(transportQuotes.id, quote.id));
  const res = await send(quote.id, "link", 1);
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.validUntil).toEqual([
    "This date has passed. Pick today or a later date, save, then send.",
  ]);
});

test("a declined quote can't be edited or sent", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  await json(
    "PATCH",
    `/api/v1/transport/requests/${requestId}`,
    { status: "declined", version: 1 },
    staff,
  );
  const edit = await json(
    "PATCH",
    `/api/v1/transport/quotes/${quote.id}`,
    { ...quoteBody(), version: 2 },
    staff,
  );
  expect((await edit.json()).error.code).toBe("QUOTE_DECLINED");
  expect((await (await send(quote.id, "link", 2)).json()).error.code).toBe("QUOTE_DECLINED");
});
