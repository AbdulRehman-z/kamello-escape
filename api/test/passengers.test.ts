import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, passengers } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let bookingId = "";

beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const client = await json(
    "POST",
    "/api/v1/clients",
    { name: "Tamika Rolle", email: "tamika@example.com", phone: "+1 242 555 0100" },
    staff,
  );
  const booking = await json(
    "POST",
    "/api/v1/bookings",
    {
      clientId: (await client.json()).data.id,
      title: "Western Caribbean cruise",
      type: "cruise",
      destination: "Cozumel",
      startDate: "2027-03-14",
      endDate: "2027-03-21",
      passengerCount: 2,
      totalMinor: 684000,
      currency: "USD",
      status: "pending",
    },
    staff,
  );
  bookingId = (await booking.json()).data.id;
});

const add = (body: Record<string, unknown>) =>
  json("POST", `/api/v1/bookings/${bookingId}/passengers`, { type: "adult", ...body }, staff);
const addData = async (body: Record<string, unknown>) => (await (await add(body)).json()).data;
const list = async () =>
  (
    await (
      await api(`/api/v1/bookings/${bookingId}/passengers`, { headers: { cookie: staff } })
    ).json()
  ).data;

test("passenger routes are for staff only", async () => {
  expect((await api(`/api/v1/bookings/${bookingId}/passengers`)).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  const res = await api(`/api/v1/bookings/${bookingId}/passengers`, { headers: { cookie } });
  expect(res.status).toBe(403);
});

test("staff adds passengers; date of birth is optional and the lead is listed first", async () => {
  const jason = await add({ fullName: "Jason Rolle" });
  expect(jason.status).toBe(201);
  expect((await jason.json()).data).toMatchObject({ dateOfBirth: null, isLead: false, version: 1 });
  await addData({ fullName: "Tamika Rolle", dateOfBirth: "1988-04-17", isLead: true });
  const names = (await list()).map((p: { fullName: string }) => p.fullName);
  expect(names).toEqual(["Tamika Rolle", "Jason Rolle"]);
});

test("validation messages are written for people", async () => {
  const res = await add({ fullName: " ", type: "pet", dateOfBirth: "2999-01-01" });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.fullName).toEqual(["Enter the passenger's full name as on their passport."]);
  expect(fieldErrors.type).toEqual(["Choose adult, child or infant."]);
  expect(fieldErrors.dateOfBirth).toEqual(["Date of birth can't be in the future."]);
});

test("marking a new lead clears the old one", async () => {
  const tamika = await addData({ fullName: "Tamika Rolle", isLead: true });
  const jason = await addData({ fullName: "Jason Rolle" });

  const res = await json(
    "PATCH",
    `/api/v1/passengers/${jason.id}`,
    { version: 1, isLead: true },
    staff,
  );
  expect(res.status).toBe(200);
  const leads = (await list()).filter((p: { isLead: boolean }) => p.isLead);
  expect(leads.map((p: { id: string }) => p.id)).toEqual([jason.id]);
  const [old] = await db.select().from(passengers).where(eq(passengers.id, tamika.id));
  expect(old).toMatchObject({ isLead: false, version: 2 });

  // Saving the current lead again does not trip over its own lead flag.
  const again = await json(
    "PATCH",
    `/api/v1/passengers/${jason.id}`,
    { version: 2, isLead: true },
    staff,
  );
  expect(again.status).toBe(200);
});

test("edit with a stale version is a 409", async () => {
  const jason = await addData({ fullName: "Jason Rolle" });
  const path = `/api/v1/passengers/${jason.id}`;
  expect((await json("PATCH", path, { version: 1, type: "child" }, staff)).status).toBe(200);
  const stale = await json("PATCH", path, { version: 1, type: "infant" }, staff);
  expect(stale.status).toBe(409);
});

test("removing a passenger erases them, and the audit event names no one", async () => {
  const tamika = await addData({ fullName: "Tamika Rolle", dateOfBirth: "1988-04-17" });
  const res = await api(`/api/v1/passengers/${tamika.id}`, {
    method: "DELETE",
    headers: { cookie: staff },
  });
  expect(res.status).toBe(204);
  expect(await db.$count(passengers)).toBe(0);
  const events = await db.select().from(auditEvents).where(eq(auditEvents.entityType, "passenger"));
  expect(events.map((e) => e.action)).toEqual(["passenger.added", "passenger.removed"]);
  const recorded = JSON.stringify(events.map((e) => e.metadata));
  expect(recorded).not.toContain("Tamika");
  expect(recorded).not.toContain("1988");
});

test("passengers of an archived booking cannot change", async () => {
  const jason = await addData({ fullName: "Jason Rolle" });
  await api(`/api/v1/bookings/${bookingId}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  const path = `/api/v1/passengers/${jason.id}`;
  expect((await add({ fullName: "Tamika Rolle" })).status).toBe(409);
  expect((await json("PATCH", path, { version: 1, type: "child" }, staff)).status).toBe(409);
  const removed = await api(path, { method: "DELETE", headers: { cookie: staff } });
  expect(removed.status).toBe(409);
});
