import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportQuotes, transportRequests } from "../src/db/schema";
import { api, daysFromToday, json, makeUser, signIn, submitRequest } from "./helpers";

let staff = "";
let staffId = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staffId = admin.id;
  staff = await signIn(admin.email, admin.password);
});

const get = (path: string) => api(path, { headers: { cookie: staff } });
const listOf = async (query = "") =>
  (await (await get(`/api/v1/transport/requests${query}`)).json()) as {
    data: { id: string; reference: string; status: string; guestName: string }[];
    meta: { total: number };
  };

// A sent quote, written straight to the database, so these tests don't depend on Task 5.
async function addSentQuote(requestId: string, validUntil: string) {
  await db.insert(transportQuotes).values({
    requestId,
    status: "sent",
    chargeMinor: 17000,
    currency: "USD",
    validUntil,
    tokenHash: crypto.randomUUID(),
    sentAt: new Date(),
    sentMethod: "link",
    createdBy: staffId,
  });
  await db
    .update(transportRequests)
    .set({ status: "quoted" })
    .where(eq(transportRequests.id, requestId));
}

test("transport request routes are for staff only", async () => {
  const id = await submitRequest();
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  for (const path of ["/api/v1/transport/requests", `/api/v1/transport/requests/${id}`]) {
    expect((await api(path)).status).toBe(401);
    expect((await api(path, { headers: { cookie } })).status).toBe(403);
  }
  const patch = { status: "declined", version: 1 };
  expect((await json("PATCH", `/api/v1/transport/requests/${id}`, patch)).status).toBe(401);
  expect((await json("PATCH", `/api/v1/transport/requests/${id}`, patch, cookie)).status).toBe(403);
});

test("the list is newest first and searches name, email and reference", async () => {
  await submitRequest({ guestName: "Mark Ellis", guestEmail: "mark@example.com" });
  await submitRequest({ guestName: "Sophie Laurent", guestEmail: "sophie@example.com" });

  const all = await listOf();
  expect(all.data.map((r) => r.guestName)).toEqual(["Sophie Laurent", "Mark Ellis"]);
  expect((await listOf("?q=mark%40")).data.map((r) => r.guestName)).toEqual(["Mark Ellis"]);
  const reference = all.data[1]?.reference ?? "";
  expect((await listOf(`?q=${reference}`)).data.map((r) => r.guestName)).toEqual(["Mark Ellis"]);
});

test("type and service-date filters use the arrival date, or the departure date", async () => {
  await submitRequest({
    guestName: "Arriving",
    transferType: "arrival",
    arrivalDate: daysFromToday(3),
  });
  await submitRequest({
    guestName: "Leaving",
    transferType: "departure",
    departureDate: daysFromToday(20),
  });
  expect((await listOf("?type=departure")).data.map((r) => r.guestName)).toEqual(["Leaving"]);
  const soon = await listOf(`?from=${daysFromToday(1)}&to=${daysFromToday(10)}`);
  expect(soon.data.map((r) => r.guestName)).toEqual(["Arriving"]);
  const later = await listOf(`?from=${daysFromToday(15)}`);
  expect(later.data.map((r) => r.guestName)).toEqual(["Leaving"]);
});

test("a quoted request past its quote's date shows as expired and filters that way", async () => {
  const live = await submitRequest({ guestName: "Live quote" });
  const stale = await submitRequest({ guestName: "Stale quote" });
  const fresh = await submitRequest({ guestName: "No quote yet" });
  await addSentQuote(live, daysFromToday(0));
  await addSentQuote(stale, daysFromToday(-1));

  const all = await listOf();
  const statusOf = (id: string) => all.data.find((r) => r.id === id)?.status;
  expect(statusOf(live)).toBe("quoted");
  expect(statusOf(stale)).toBe("expired");
  expect(statusOf(fresh)).toBe("new");
  expect((await listOf("?status=expired")).data.map((r) => r.id)).toEqual([stale]);
  expect((await listOf("?status=quoted")).data.map((r) => r.id)).toEqual([live]);
  expect(new Set((await listOf("?status=open")).data.map((r) => r.id))).toEqual(
    new Set([live, fresh]),
  );
  const detail = (await (await get(`/api/v1/transport/requests/${stale}`)).json()).data;
  expect(detail.status).toBe("expired");
  expect(detail.quote.status).toBe("expired");
});

test("details show the trip by direction and no quote yet", async () => {
  const id = await submitRequest();
  const res = await get(`/api/v1/transport/requests/${id}`);
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data).toMatchObject({
    status: "new",
    transferType: "round_trip",
    guestEmail: "grace.albury@example.com",
    arrival: { flight: "CB 214 from Miami", date: daysFromToday(9), time: "14:10" },
    departure: { flight: "CB 219 to Miami", date: daysFromToday(14), time: "16:40" },
    notes: "One child seat, please.",
    quote: null,
    declinedByName: null,
    version: 1,
  });
  expect((await get(`/api/v1/transport/requests/${crypto.randomUUID()}`)).status).toBe(404);
});

test("staff decline a request: its quote link stops working and the decline is audited", async () => {
  const id = await submitRequest();
  await addSentQuote(id, daysFromToday(3));
  // addSentQuote writes the status directly, so the request is still at version 1.
  const res = await json(
    "PATCH",
    `/api/v1/transport/requests/${id}`,
    { status: "declined", version: 1 },
    staff,
  );
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data.status).toBe("declined");
  expect(data.declinedByName).toBe("Test admin");
  expect(data.quote.status).toBe("declined");
  const [quote] = await db.select().from(transportQuotes);
  expect(quote?.tokenHash).toBeNull();
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("transport_request.declined");
});

test("declining with a stale version is a 409, and declining twice is refused", async () => {
  const id = await submitRequest();
  const path = `/api/v1/transport/requests/${id}`;
  expect((await json("PATCH", path, { status: "declined", version: 9 }, staff)).status).toBe(409);
  expect((await json("PATCH", path, { status: "declined", version: 1 }, staff)).status).toBe(200);
  const again = await json("PATCH", path, { status: "declined", version: 2 }, staff);
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("REQUEST_DECLINED");
});

test("only declining is allowed through PATCH", async () => {
  const id = await submitRequest();
  const res = await json(
    "PATCH",
    `/api/v1/transport/requests/${id}`,
    { status: "quoted", version: 1 },
    staff,
  );
  expect(res.status).toBe(422);
});
