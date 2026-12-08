import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookingAdjustments, MAX_MINOR } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let clientId = "";

async function makeClient(name: string, email: string): Promise<string> {
  const res = await json(
    "POST",
    "/api/v1/clients",
    { name, email, phone: "+1 242 555 0100" },
    staff,
  );
  return (await res.json()).data.id;
}

beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  clientId = await makeClient("Tamika Rolle", "tamika@example.com");
});

const bookingBody = (overrides: Record<string, unknown> = {}) => ({
  clientId,
  title: "Western Caribbean cruise",
  type: "cruise",
  destination: "Cozumel & Roatán",
  startDate: "2027-03-14",
  endDate: "2027-03-21",
  passengerCount: 2,
  totalMinor: 684000,
  currency: "USD",
  status: "draft",
  ...overrides,
});
const create = (overrides: Record<string, unknown> = {}) =>
  json("POST", "/api/v1/bookings", bookingBody(overrides), staff);
const createData = async (overrides: Record<string, unknown> = {}) =>
  (await (await create(overrides)).json()).data;
const patch = (id: string, body: Record<string, unknown>) =>
  json("PATCH", `/api/v1/bookings/${id}`, body, staff);
const get = (path: string) => api(path, { headers: { cookie: staff } });
const post = (path: string) => api(path, { method: "POST", headers: { cookie: staff } });

test("booking routes are for staff only", async () => {
  expect((await api("/api/v1/bookings")).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/bookings", { headers: { cookie } })).status).toBe(403);
});

test("staff creates a booking with the next BK reference and an audit event", async () => {
  const res = await create();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    client: { id: clientId, name: "Tamika Rolle" },
    title: "Western Caribbean cruise",
    totalMinor: 684000,
    currency: "USD",
    status: "draft",
    archivedAt: null,
    notes: null,
    version: 1,
  });
  expect(data.reference).toMatch(/^BK-\d{4,}$/);

  const second = await createData({ title: "Exuma long weekend", status: "pending" });
  const number = (reference: string) => Number(reference.slice(3));
  expect(number(second.reference)).toBe(number(data.reference) + 1);
  expect(second.status).toBe("pending");

  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions.filter((a) => a === "booking.created")).toHaveLength(2);
});

test("validation messages are written for people", async () => {
  const res = await create({
    title: " ",
    passengerCount: 0,
    totalMinor: 12.5,
    currency: "BSD",
    status: "confirmed",
  });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.title).toEqual(["Enter the trip title."]);
  expect(fieldErrors.passengerCount).toEqual(["A booking needs at least 1 passenger."]);
  expect(fieldErrors.totalMinor).toEqual(["Enter the total in whole cents."]);
  expect(fieldErrors.currency).toEqual(["Bookings are in US dollars (USD)."]);
  expect(fieldErrors.status).toEqual(["A new booking starts as a draft or pending."]);
  expect((await (await get("/api/v1/bookings")).json()).meta.total).toBe(0);
});

// Zod checks the date order only once every field is valid, so this runs on its own.
test("a new booking cannot end before it starts", async () => {
  const res = await create({ endDate: "2027-03-01" });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.endDate).toEqual([
    "End date can't be before the start date.",
  ]);
});

test("an archived client cannot get a new booking", async () => {
  await post(`/api/v1/clients/${clientId}/archive`);
  const res = await create();
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.clientId).toEqual([
    "This client is archived. Restore them before adding a booking.",
  ]);
});

test("a large total is stored exactly", async () => {
  const data = await createData({ totalMinor: MAX_MINOR });
  const fetched = await (await get(`/api/v1/bookings/${data.id}`)).json();
  expect(fetched.data.totalMinor).toBe(MAX_MINOR);
  expect((await create({ totalMinor: MAX_MINOR + 1 })).status).toBe(422);
});

test("changing the total of a draft needs no reason and writes no adjustment", async () => {
  const data = await createData();
  const res = await patch(data.id, { version: 1, totalMinor: 700000 });
  expect(res.status).toBe(200);
  expect((await res.json()).data.totalMinor).toBe(700000);
  expect(await db.$count(bookingAdjustments)).toBe(0);
});

test("moving out of draft and changing the total in one save needs no reason", async () => {
  const data = await createData();
  const res = await patch(data.id, { version: 1, status: "pending", totalMinor: 700000 });
  expect(res.status).toBe(200);
  expect(await db.$count(bookingAdjustments)).toBe(0);
});

test("outside draft, a total change needs a reason and records one adjustment", async () => {
  const data = await createData({ status: "pending" });
  const missing = await patch(data.id, { version: 1, totalMinor: 698000 });
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.reason).toEqual([
    "Give a reason for changing the total. It is kept with the booking's history.",
  ]);

  const res = await patch(data.id, { version: 1, totalMinor: 698000, reason: "Cabin upgrade" });
  expect(res.status).toBe(200);
  const rows = await db
    .select()
    .from(bookingAdjustments)
    .where(eq(bookingAdjustments.bookingId, data.id));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    previousTotalMinor: 684000,
    newTotalMinor: 698000,
    deltaMinor: 14000,
    currency: "USD",
    reason: "Cabin upgrade",
  });

  const history = await (await get(`/api/v1/bookings/${data.id}/adjustments`)).json();
  expect(history.data).toHaveLength(1);
  expect(history.data[0]).toMatchObject({ deltaMinor: 14000, actorName: "Test admin" });
});

test("a status change is audited with the old and new status", async () => {
  const data = await createData({ status: "pending" });
  await patch(data.id, { version: 1, status: "draft" });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "booking.updated"));
  expect(event?.metadata).toMatchObject({ status: { from: "pending", to: "draft" } });
});

test("an end date before the stored start date is refused", async () => {
  const data = await createData();
  const res = await patch(data.id, { version: 1, endDate: "2027-03-10" });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.endDate).toEqual([
    "End date can't be before the start date.",
  ]);
});

test("edit with a stale version is a 409", async () => {
  const data = await createData();
  expect((await patch(data.id, { version: 1, title: "A" })).status).toBe(200);
  const stale = await patch(data.id, { version: 1, title: "B" });
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("an archived booking is hidden, refuses edits, and can be restored", async () => {
  const data = await createData();
  expect((await post(`/api/v1/bookings/${data.id}/archive`)).status).toBe(204);

  expect((await (await get("/api/v1/bookings")).json()).meta.total).toBe(0);
  const archived = await (await get("/api/v1/bookings?archived=true")).json();
  expect(archived.data.map((b: { id: string }) => b.id)).toEqual([data.id]);

  const refused = await patch(data.id, { version: 2, title: "Changed" });
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("BOOKING_ARCHIVED");

  expect((await post(`/api/v1/bookings/${data.id}/restore`)).status).toBe(204);
  const restored = await patch(data.id, { version: 3, title: "Changed" });
  expect(restored.status).toBe(200);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toEqual(expect.arrayContaining(["booking.archived", "booking.restored"]));
});

test("list searches reference, title, destination and client name, and filters", async () => {
  const otherClient = await makeClient("Kirk Hanna", "kirk@example.com");
  const cruise = await createData();
  await createData({
    clientId: otherClient,
    title: "Harbour Island retreat",
    type: "resort",
    destination: "Harbour Island",
    startDate: "2027-01-29",
    endDate: "2027-02-01",
    status: "pending",
  });

  const total = async (query: string) =>
    (await (await get(`/api/v1/bookings?${query}`)).json()).meta.total;
  expect(await total("q=kirk")).toBe(1);
  expect(await total(`q=${cruise.reference}`)).toBe(1);
  expect(await total("q=roat")).toBe(1);
  expect(await total("type=resort")).toBe(1);
  expect(await total("status=draft")).toBe(1);
  expect(await total(`clientId=${clientId}`)).toBe(1);
  expect(await total("from=2027-02-01&to=2027-12-31")).toBe(1);
  expect(await total("from=2027-01-01&to=2027-01-31")).toBe(1);
});
