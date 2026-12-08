import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookingComponents } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let bookingId = "";
let supplierId = "";

const post = (path: string, body?: unknown) =>
  body === undefined
    ? api(path, { method: "POST", headers: { cookie: staff } })
    : json("POST", path, body, staff);
const get = (path: string) => api(path, { headers: { cookie: staff } });

async function makeSupplier(name: string): Promise<string> {
  const res = await post("/api/v1/suppliers", { name, category: "cruise_line" });
  return (await res.json()).data.id;
}

async function makeBooking(clientId: string): Promise<string> {
  const res = await post("/api/v1/bookings", {
    clientId,
    title: "Western Caribbean cruise",
    type: "cruise",
    destination: "Cozumel",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    passengerCount: 2,
    totalMinor: 684000,
    currency: "USD",
    status: "pending",
  });
  return (await res.json()).data.id;
}

beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const client = await post("/api/v1/clients", {
    name: "Tamika Rolle",
    email: "tamika@example.com",
    phone: "+1 242 555 0100",
  });
  bookingId = await makeBooking((await client.json()).data.id);
  supplierId = await makeSupplier("Coral Line Cruises");
});

const componentBody = (overrides: Record<string, unknown> = {}) => ({
  supplierId,
  type: "cruise",
  details: "Coral Serenade, 7 nights, balcony cabin 8142",
  reference: "CL-77812",
  startDate: "2027-03-14",
  endDate: "2027-03-21",
  status: "partially_paid",
  costMinor: 512400,
  ...overrides,
});
const add = (overrides: Record<string, unknown> = {}) =>
  post(`/api/v1/bookings/${bookingId}/components`, componentBody(overrides));
const addData = async (overrides: Record<string, unknown> = {}) =>
  (await (await add(overrides)).json()).data;

test("component routes are for staff only", async () => {
  expect((await api(`/api/v1/bookings/${bookingId}/components`)).status).toBe(401);
  const component = await addData();
  const res = await api(`/api/v1/components/${component.id}`, { method: "DELETE" });
  expect(res.status).toBe(401);
});

test("staff adds a component with its supplier and internal cost", async () => {
  const res = await add();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    bookingId,
    supplier: { id: supplierId, name: "Coral Line Cruises" },
    type: "cruise",
    status: "partially_paid",
    costMinor: 512400,
    version: 1,
  });
  const list = await (await get(`/api/v1/bookings/${bookingId}/components`)).json();
  expect(list.data.map((c: { id: string }) => c.id)).toEqual([data.id]);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("booking_component.added");
});

test("a one-day component needs no end date, but an end date must not come first", async () => {
  const oneDay = await add({ type: "flight", endDate: null, costMinor: null });
  expect(oneDay.status).toBe(201);
  expect((await oneDay.json()).data).toMatchObject({ endDate: null, costMinor: null });
  const backwards = await add({ endDate: "2027-03-01" });
  expect(backwards.status).toBe(422);
  expect((await backwards.json()).error.fieldErrors.endDate).toEqual([
    "End date can't be before the start date.",
  ]);
});

test("new components need an active supplier", async () => {
  const unknown = await add({ supplierId: "00000000-0000-4000-8000-000000000000" });
  expect((await unknown.json()).error.fieldErrors.supplierId).toEqual(["Choose a supplier."]);
  await post(`/api/v1/suppliers/${supplierId}/archive`);
  const archived = await add();
  expect(archived.status).toBe(422);
  expect((await archived.json()).error.fieldErrors.supplierId).toEqual([
    "This supplier is archived. Choose an active supplier.",
  ]);
});

test("a component keeps its archived supplier, but cannot switch to one", async () => {
  const component = await addData();
  const other = await makeSupplier("Azure Bay Resort");
  await post(`/api/v1/suppliers/${supplierId}/archive`);
  await post(`/api/v1/suppliers/${other}/archive`);

  const keep = await json(
    "PATCH",
    `/api/v1/components/${component.id}`,
    { version: 1, status: "paid" },
    staff,
  );
  expect(keep.status).toBe(200);
  const change = await json(
    "PATCH",
    `/api/v1/components/${component.id}`,
    { version: 2, supplierId: other },
    staff,
  );
  expect(change.status).toBe(422);
});

test("edit with a stale version is a 409", async () => {
  const component = await addData();
  const path = `/api/v1/components/${component.id}`;
  expect((await json("PATCH", path, { version: 1, reference: "A" }, staff)).status).toBe(200);
  const stale = await json("PATCH", path, { version: 1, reference: "B" }, staff);
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("removing a component hides it but keeps the row", async () => {
  const component = await addData();
  const path = `/api/v1/components/${component.id}`;
  const removed = await api(path, { method: "DELETE", headers: { cookie: staff } });
  expect(removed.status).toBe(204);

  const list = await (await get(`/api/v1/bookings/${bookingId}/components`)).json();
  expect(list.data).toEqual([]);
  expect((await json("PATCH", path, { version: 2, reference: "X" }, staff)).status).toBe(404);
  const [row] = await db
    .select()
    .from(bookingComponents)
    .where(eq(bookingComponents.id, component.id));
  expect(row?.removedAt).toBeInstanceOf(Date);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("booking_component.removed");
});

test("components of an archived booking cannot change", async () => {
  const component = await addData();
  await post(`/api/v1/bookings/${bookingId}/archive`);
  const path = `/api/v1/components/${component.id}`;
  expect((await add()).status).toBe(409);
  expect((await json("PATCH", path, { version: 1, reference: "X" }, staff)).status).toBe(409);
  const removed = await api(path, { method: "DELETE", headers: { cookie: staff } });
  expect(removed.status).toBe(409);
  expect((await removed.json()).error.code).toBe("BOOKING_ARCHIVED");
});

test("a supplier's related bookings come from its current components", async () => {
  const related = async () => (await get(`/api/v1/suppliers/${supplierId}/bookings`)).json();
  expect((await related()).meta.total).toBe(0);

  const component = await addData();
  const withComponent = await related();
  expect(withComponent.data.map((b: { id: string }) => b.id)).toEqual([bookingId]);

  await api(`/api/v1/components/${component.id}`, { method: "DELETE", headers: { cookie: staff } });
  expect((await related()).meta.total).toBe(0);

  await addData();
  await post(`/api/v1/bookings/${bookingId}/archive`);
  expect((await related()).meta.total).toBe(0);
});
