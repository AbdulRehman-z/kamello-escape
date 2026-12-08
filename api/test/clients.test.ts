import { beforeEach, expect, test } from "bun:test";
import { db } from "../src/db/client";
import { auditEvents } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

// Phone is required (Handover PRD A09); tests that are not about it use this one.
const create = (body: Record<string, unknown>, cookie = staff) =>
  json("POST", "/api/v1/clients", { phone: "+1 242 555 0100", ...body }, cookie);

test("staff creates a client with a normalized email and an audit event", async () => {
  const res = await create({ name: "Tamika Rolle", email: "  Tamika.Rolle@Example.com " });
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    email: "tamika.rolle@example.com",
    status: "active",
    version: 1,
    portalStatus: "not_invited",
    invitationExpiresAt: null,
  });
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("client.created");
});

test("duplicate email is a 409 regardless of case", async () => {
  await create({ name: "A", email: "a@example.com" });
  const res = await create({ name: "B", email: "A@EXAMPLE.COM" });
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("EMAIL_TAKEN");
});

test("invalid input is rejected without creating anything", async () => {
  const res = await create({ name: "", email: "not-an-email" });
  expect(res.status).toBe(422);
  const { error } = await res.json();
  expect(Object.keys(error.fieldErrors).sort()).toEqual(["email", "name"]);
  const list = await (await api("/api/v1/clients", { headers: { cookie: staff } })).json();
  expect(list.meta.total).toBe(0);
});

test("list searches, filters and paginates", async () => {
  for (const name of ["Ann Major", "Bob Moss", "Ann Pinder"]) {
    await create({ name, email: `${name.replace(" ", ".")}@example.com` });
  }
  const res = await api("/api/v1/clients?q=ann&limit=1&page=2", { headers: { cookie: staff } });
  const body = await res.json();
  expect(body.meta).toEqual({ page: 2, limit: 1, total: 2 });
  expect(body.data).toHaveLength(1);

  const { data } = await (await create({ name: "Cara Moss", email: "cara@example.com" })).json();
  await api(`/api/v1/clients/${data.id}/archive`, { method: "POST", headers: { cookie: staff } });
  const archived = await api("/api/v1/clients?status=archived", { headers: { cookie: staff } });
  expect((await archived.json()).data.map((c: { id: string }) => c.id)).toEqual([data.id]);
});

test("search treats % and _ as plain text", async () => {
  await create({ name: "Ann Major", email: "ann@example.com" });
  const res = await api("/api/v1/clients?q=%25", { headers: { cookie: staff } });
  expect((await res.json()).meta.total).toBe(0);
});

test("edit with a stale version is a 409", async () => {
  const { data } = await (await create({ name: "C", email: "c@example.com" })).json();
  const first = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 1, name: "C2" },
    staff,
  );
  expect(first.status).toBe(200);
  expect((await first.json()).data.version).toBe(2);
  const stale = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 1, name: "C3" },
    staff,
  );
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("an empty address clears it, but the phone cannot be cleared", async () => {
  const { data } = await (
    await create({ name: "E", email: "e@example.com", address: "Nassau" })
  ).json();
  const cleared = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 1, address: "  " },
    staff,
  );
  expect((await cleared.json()).data).toMatchObject({ address: null, phone: "+1 242 555 0100" });
  const noPhone = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 2, phone: "" },
    staff,
  );
  expect(noPhone.status).toBe(422);
});

test("phone is required and must include enough digits", async () => {
  const missing = await json(
    "POST",
    "/api/v1/clients",
    { name: "F", email: "f@example.com" },
    staff,
  );
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.phone).toHaveLength(1);
  const short = await create({ name: "F", email: "f@example.com", phone: "242" });
  expect((await short.json()).error.fieldErrors.phone).toEqual([
    "Enter a phone number with country code, like +1 242 555 0142.",
  ]);
});

test("validation messages are written for people", async () => {
  const res = await create({ name: " ", email: "nope" });
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.name).toEqual(["Enter the client's full name."]);
  expect(fieldErrors.email).toEqual(["Enter an email address like name@example.com."]);
});

test("archive keeps the record, bumps the version and returns 204", async () => {
  const { data } = await (await create({ name: "D", email: "d@example.com" })).json();
  const res = await api(`/api/v1/clients/${data.id}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(res.status).toBe(204);
  const after = await (
    await api(`/api/v1/clients/${data.id}`, { headers: { cookie: staff } })
  ).json();
  expect(after.data).toMatchObject({ status: "archived", version: 2 });
});

test("unknown or malformed id is a 404", async () => {
  const malformed = await api("/api/v1/clients/not-a-uuid", { headers: { cookie: staff } });
  expect(malformed.status).toBe(404);
  const unknown = `/api/v1/clients/${crypto.randomUUID()}`;
  expect((await api(unknown, { headers: { cookie: staff } })).status).toBe(404);
  expect((await json("PATCH", unknown, { version: 1, name: "X" }, staff)).status).toBe(404);
});

test("clients and anonymous callers cannot use admin client routes", async () => {
  const client = await makeUser("client");
  const clientCookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/clients", { headers: { cookie: clientCookie } })).status).toBe(403);
  expect((await api("/api/v1/clients")).status).toBe(401);
});
