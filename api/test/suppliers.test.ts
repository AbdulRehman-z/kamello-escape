import { beforeEach, expect, test } from "bun:test";
import { db } from "../src/db/client";
import { auditEvents } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

const create = (body: Record<string, unknown>, cookie = staff) =>
  json("POST", "/api/v1/suppliers", { category: "cruise_line", ...body }, cookie);
const get = (path: string) => api(path, { headers: { cookie: staff } });

test("supplier routes are for staff only", async () => {
  expect((await api("/api/v1/suppliers")).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/suppliers", { headers: { cookie } })).status).toBe(403);
});

test("staff creates a supplier; blank optional fields are stored as null", async () => {
  const res = await create({
    name: "Coral Line Cruises",
    contactName: " Rita Vasquez ",
    email: "Groups@CoralLine.example",
    phone: "",
    reference: "CL-BS-20417",
    notes: "  ",
  });
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    name: "Coral Line Cruises",
    category: "cruise_line",
    contactName: "Rita Vasquez",
    email: "groups@coralline.example",
    phone: null,
    reference: "CL-BS-20417",
    notes: null,
    status: "active",
    version: 1,
  });
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("supplier.created");
});

test("validation messages are written for people", async () => {
  const res = await create({ name: " ", category: "spaceline", email: "nope" });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.name).toEqual(["Enter the supplier's name."]);
  expect(fieldErrors.category).toEqual(["Choose a category."]);
  expect(fieldErrors.email).toEqual(["Enter an email address like name@example.com."]);
});

test("list searches name, contact and reference, filters, and sorts by name", async () => {
  await create({ name: "Harbourline Suites", category: "hotel", contactName: "Maya Chen" });
  await create({ name: "Azure Bay Resort", category: "resort", reference: "AZB-77" });
  await create({ name: "Coral Line Cruises" });

  const all = await (await get("/api/v1/suppliers")).json();
  expect(all.data.map((s: { name: string }) => s.name)).toEqual([
    "Azure Bay Resort",
    "Coral Line Cruises",
    "Harbourline Suites",
  ]);
  const byContact = await (await get("/api/v1/suppliers?q=maya")).json();
  expect(byContact.data.map((s: { name: string }) => s.name)).toEqual(["Harbourline Suites"]);
  const byReference = await (await get("/api/v1/suppliers?q=azb")).json();
  expect(byReference.data.map((s: { name: string }) => s.name)).toEqual(["Azure Bay Resort"]);
  const byCategory = await (await get("/api/v1/suppliers?category=hotel")).json();
  expect(byCategory.meta.total).toBe(1);
});

test("edit with a stale version is a 409", async () => {
  const { data } = await (await create({ name: "Caribe Air", category: "airline" })).json();
  const first = await json(
    "PATCH",
    `/api/v1/suppliers/${data.id}`,
    { version: 1, phone: "+1 242 555 0188" },
    staff,
  );
  expect(first.status).toBe(200);
  expect((await first.json()).data).toMatchObject({ phone: "+1 242 555 0188", version: 2 });
  const stale = await json(
    "PATCH",
    `/api/v1/suppliers/${data.id}`,
    { version: 1, name: "X" },
    staff,
  );
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("archive hides a supplier from the active filter; restoring brings it back", async () => {
  const { data } = await (
    await create({ name: "Sunstate Vacations", category: "tour_operator" })
  ).json();
  const archived = await api(`/api/v1/suppliers/${data.id}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(archived.status).toBe(204);
  const active = await (await get("/api/v1/suppliers?status=active")).json();
  expect(active.meta.total).toBe(0);

  const restored = await json(
    "PATCH",
    `/api/v1/suppliers/${data.id}`,
    { version: 2, status: "active" },
    staff,
  );
  expect((await restored.json()).data).toMatchObject({ status: "active", version: 3 });
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toEqual(expect.arrayContaining(["supplier.archived", "supplier.restored"]));
});

test("an unknown or malformed supplier id is a 404", async () => {
  expect((await get("/api/v1/suppliers/not-a-uuid")).status).toBe(404);
  expect((await get("/api/v1/suppliers/00000000-0000-4000-8000-000000000000")).status).toBe(404);
});

test("supplier options search active suppliers by name and return only id, name and category", async () => {
  await create({
    name: "Coral Line Cruises",
    reference: "CL-BS-20417",
    email: "groups@coral.example",
  });
  await create({ name: "All Reserves", category: "hotel" });
  const old = await (await create({ name: "Coral Bay Ferries", category: "transport" })).json();
  await api(`/api/v1/suppliers/${old.data.id}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  const res = await get("/api/v1/suppliers/options?q=coral");
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data).toHaveLength(1);
  expect(Object.keys(data[0]).sort()).toEqual(["category", "id", "name"]);
  expect(data[0]).toMatchObject({ name: "Coral Line Cruises", category: "cruise_line" });
  expect((await get("/api/v1/suppliers/options")).status).toBe(422);
});

test("supplier options return at most 8 matches", async () => {
  for (let i = 1; i <= 9; i++) await create({ name: `Island Hotel ${i}`, category: "hotel" });
  const { data } = await (await get("/api/v1/suppliers/options?q=island")).json();
  expect(data).toHaveLength(8);
});
