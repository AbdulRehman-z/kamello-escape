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

test("staff adds passengers; date of birth is optional and the list keeps the order added", async () => {
  const jason = await add({ fullName: "Jason Rolle" });
  expect(jason.status).toBe(201);
  expect((await jason.json()).data).toMatchObject({ dateOfBirth: null, version: 1 });
  await addData({ fullName: "Tamika Rolle", dateOfBirth: "1988-04-17" });
  const names = (await list()).map((p: { fullName: string }) => p.fullName);
  expect(names).toEqual(["Jason Rolle", "Tamika Rolle"]);
});

test("validation messages are written for people", async () => {
  const res = await add({ fullName: " ", type: "pet", dateOfBirth: "2999-01-01" });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.fullName).toEqual(["Enter the passenger's full name as on their passport."]);
  expect(fieldErrors.type).toEqual(["Choose adult, child or infant."]);
  expect(fieldErrors.dateOfBirth).toEqual(["Date of birth can't be in the future."]);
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

test("a full booking refuses another passenger and says how to make room", async () => {
  await addData({ fullName: "Jason Rolle" });
  await addData({ fullName: "Tamika Rolle" });
  const third = await add({ fullName: "Aaliyah Rolle" });
  expect(third.status).toBe(409);
  expect((await third.json()).error).toMatchObject({
    code: "BOOKING_FULL",
    message: "This booking is for 2 passengers. Edit the booking to add more.",
  });
  expect(await db.$count(passengers)).toBe(2);
});

test("two adds sent at once can't both take the last place", async () => {
  await addData({ fullName: "Jason Rolle" });
  const results = await Promise.all([
    add({ fullName: "Tamika Rolle" }),
    add({ fullName: "Aaliyah Rolle" }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await db.$count(passengers)).toBe(2);
});

test("the passenger count can't drop below the passengers already added", async () => {
  await addData({ fullName: "Jason Rolle" });
  await addData({ fullName: "Tamika Rolle" });
  const path = `/api/v1/bookings/${bookingId}`;
  const lower = await json("PATCH", path, { version: 1, passengerCount: 1 }, staff);
  expect(lower.status).toBe(422);
  expect((await lower.json()).error.fieldErrors.passengerCount).toEqual([
    "2 passengers are already added. Remove passengers before lowering the count below that.",
  ]);
  expect((await json("PATCH", path, { version: 1, passengerCount: 3 }, staff)).status).toBe(200);
});
