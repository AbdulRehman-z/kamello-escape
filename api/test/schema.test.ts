import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookingAdjustments, bookings, clients, documents } from "../src/db/schema";
import { makeUser } from "./helpers";

// Drizzle query builders are thenables, not Promises, so `.execute()` gives `rejects` a real
// Promise. Drizzle wraps the Postgres error; the database's own message is on `cause`.
const rejectedBy = (pattern: RegExp) => ({ cause: { message: expect.stringMatching(pattern) } });

test("audit events cannot be updated or deleted", async () => {
  const [event] = await db
    .insert(auditEvents)
    .values({ action: "test.created", entityType: "test" })
    .returning();
  if (!event) throw new Error("insert returned nothing");

  await expect(
    db.update(auditEvents).set({ action: "changed" }).where(eq(auditEvents.id, event.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db.delete(auditEvents).where(eq(auditEvents.id, event.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
});

test("client email must be stored lowercase", async () => {
  await expect(
    db.insert(clients).values({ name: "A", email: "Mixed@Example.com" }).execute(),
  ).rejects.toMatchObject(rejectedBy(/clients_email_lowercase/));
});

test("jsonb columns store a JSON object, not a JSON-encoded string", async () => {
  await db
    .insert(auditEvents)
    .values({ action: "test.created", entityType: "test", metadata: { a: 1 } });
  const result = await db.execute<{ kind: string; a: string }>(
    sql`SELECT jsonb_typeof(metadata) AS kind, metadata->>'a' AS a FROM audit_events`,
  );
  expect([...result]).toEqual([{ kind: "object", a: "1" }]);
});

// A client, a staff user and one booking, inserted directly so these tests check the
// database's own rules, not the API's.
async function seedBooking() {
  const staff = await makeUser("admin");
  const [client] = await db
    .insert(clients)
    .values({ name: "Ann Major", email: "ann@example.com" })
    .returning();
  if (!client) throw new Error("client insert returned nothing");
  const [booking] = await db
    .insert(bookings)
    .values({
      clientId: client.id,
      title: "Western Caribbean cruise",
      type: "cruise",
      destination: "Cozumel",
      startDate: "2027-03-14",
      endDate: "2027-03-21",
      passengerCount: 2,
      totalMinor: 684000,
      currency: "USD",
      createdBy: staff.id,
    })
    .returning();
  if (!booking) throw new Error("booking insert returned nothing");
  return { staff, booking };
}

test("booking references start at BK-1001 and count up", async () => {
  const result = await db.execute<{ start: number }>(
    sql`SELECT start_value::int AS start FROM pg_sequences WHERE sequencename = 'booking_reference_seq'`,
  );
  expect([...result]).toEqual([{ start: 1001 }]);
  const { booking } = await seedBooking();
  expect(booking.reference).toMatch(/^BK-\d{4,}$/);
});

test("a booking cannot end before it starts", async () => {
  const { booking } = await seedBooking();
  await expect(
    db.update(bookings).set({ endDate: "2027-03-01" }).where(eq(bookings.id, booking.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/bookings_dates_in_order/));
});

test("booking adjustments cannot be updated or deleted, and the difference must add up", async () => {
  const { staff, booking } = await seedBooking();
  const [adjustment] = await db
    .insert(bookingAdjustments)
    .values({
      bookingId: booking.id,
      previousTotalMinor: 684000,
      newTotalMinor: 698000,
      deltaMinor: 14000,
      currency: "USD",
      reason: "Cabin upgrade",
      actorUserId: staff.id,
    })
    .returning();
  if (!adjustment) throw new Error("adjustment insert returned nothing");

  await expect(
    db
      .update(bookingAdjustments)
      .set({ reason: "changed" })
      .where(eq(bookingAdjustments.id, adjustment.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db.delete(bookingAdjustments).where(eq(bookingAdjustments.id, adjustment.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db
      .insert(bookingAdjustments)
      .values({
        bookingId: booking.id,
        previousTotalMinor: 698000,
        newTotalMinor: 700000,
        deltaMinor: 1,
        currency: "USD",
        reason: "Wrong difference",
        actorUserId: staff.id,
      })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/booking_adjustments_delta_matches/));
});

test("a document's size must be between 1 byte and 10 MB", async () => {
  const { booking, staff } = await seedBooking();
  const row = (sizeBytes: number) => ({
    bookingId: booking.id,
    fileName: "voucher.pdf",
    category: "voucher" as const,
    mimeType: "application/pdf" as const,
    sizeBytes,
    checksumSha256: "0".repeat(64),
    objectKey: `bookings/${booking.id}/${crypto.randomUUID()}`,
    uploadedBy: staff.id,
  });
  await expect(db.insert(documents).values(row(0)).execute()).rejects.toMatchObject(
    rejectedBy(/documents_size_range/),
  );
  await expect(
    db
      .insert(documents)
      .values(row(10 * 1024 * 1024 + 1))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/documents_size_range/));
  await db.insert(documents).values(row(10 * 1024 * 1024));
});
