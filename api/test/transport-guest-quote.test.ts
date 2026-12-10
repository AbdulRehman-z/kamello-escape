import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportQuotes, transportRequests } from "../src/db/schema";
import { api, daysFromToday, json, makeUser, signIn, submitRequest } from "./helpers";

let staff = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

// A request with a sent quote. Returns the guest's token and the ids.
async function sentQuote() {
  const requestId = await submitRequest({ transferType: "arrival" });
  const created = await json(
    "POST",
    "/api/v1/transport/quotes",
    {
      requestId,
      chargeMinor: 9500,
      currency: "USD",
      validUntil: daysFromToday(3),
      noteToGuest: "Your driver meets you at arrivals.",
      legs: [
        {
          direction: "arrival",
          serviceDate: daysFromToday(9),
          pickupTime: "14:10",
          pickup: "LPIA arrivals",
          dropoff: "Westwind Villas",
        },
      ],
    },
    staff,
  );
  const quote = (await created.json()).data;
  const sent = await json(
    "POST",
    `/api/v1/transport/quotes/${quote.id}/send`,
    { method: "link", version: 1 },
    staff,
  );
  const token = ((await sent.json()).link as string).split("#token=")[1] ?? "";
  return { requestId, quoteId: quote.id as string, token };
}

const view = (token: string, headers: Record<string, string> = {}) =>
  api(`/api/v1/public/transport/quotes/${token}`, { headers });
const decline = (token: string) =>
  json("POST", `/api/v1/public/transport/quotes/${token}/decline`, {});

test("the guest sees only client-safe fields", async () => {
  const { token } = await sentQuote();
  const res = await view(token);
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(Object.keys(data).sort()).toEqual(
    [
      "bags",
      "chargeMinor",
      "currency",
      "guestName",
      "legs",
      "noteToGuest",
      "passengers",
      "reference",
      "replyEmail",
      "status",
      "transferType",
      "validUntil",
    ].sort(),
  );
  expect(data).toMatchObject({
    status: "sent",
    replyEmail: "bookings@example.com",
    chargeMinor: 9500,
    currency: "USD",
    transferType: "arrival",
    legs: [{ direction: "arrival", pickupTime: "14:10", pickup: "LPIA arrivals" }],
  });
});

test("a quote valid until today still works; one valid until yesterday is expired", async () => {
  const { token, quoteId } = await sentQuote();
  await db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(0) })
    .where(eq(transportQuotes.id, quoteId));
  expect((await (await view(token)).json()).data.status).toBe("sent");
  await db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(-1) })
    .where(eq(transportQuotes.id, quoteId));
  expect((await (await view(token)).json()).data.status).toBe("expired");
  const refused = await decline(token);
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("QUOTE_CLOSED");
});

test("malformed, unknown and replaced links all answer the same 404", async () => {
  const { token, quoteId } = await sentQuote();
  for (const bad of ["short", "x".repeat(43)]) {
    const res = await view(bad);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatchObject({
      code: "LINK_INVALID",
      message: "This link isn't valid. It may have been replaced by a newer quote.",
    });
  }
  // Staff send again: the first link stops working.
  await json(
    "POST",
    `/api/v1/transport/quotes/${quoteId}/send`,
    { method: "link", version: 2 },
    staff,
  );
  expect((await view(token)).status).toBe(404);
});

test("staff declining the request cancels the guest's link", async () => {
  const { token, requestId } = await sentQuote();
  await json(
    "PATCH",
    `/api/v1/transport/requests/${requestId}`,
    { status: "declined", version: 2 },
    staff,
  );
  expect((await view(token)).status).toBe(404);
});

test("the guest declines: quote and request are declined and the link shows that", async () => {
  const { token, requestId } = await sentQuote();
  expect((await decline(token)).status).toBe(204);
  const [request] = await db
    .select()
    .from(transportRequests)
    .where(eq(transportRequests.id, requestId));
  expect(request).toMatchObject({ status: "declined", declinedBy: null });
  expect(request?.declinedAt).not.toBeNull();
  expect((await (await view(token)).json()).data.status).toBe("declined");
  const event = (await db.select().from(auditEvents)).find(
    (e) => e.action === "transport_quote.declined_by_guest",
  );
  expect(event).toMatchObject({ actorUserId: null, metadata: { by: "guest" } });
  expect((await decline(token)).status).toBe(409);
});

test("the 31st quote request from one address in 15 minutes is refused", async () => {
  const { token } = await sentQuote();
  const headers = { "x-forwarded-for": "198.51.100.77" };
  for (let i = 0; i < 30; i += 1) expect((await view(token, headers)).status).toBe(200);
  expect((await view(token, headers)).status).toBe(429);
});
