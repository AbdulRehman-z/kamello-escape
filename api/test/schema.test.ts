import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../src/db/client";
import {
  auditEvents,
  bookingAdjustments,
  bookings,
  clients,
  commissionAdjustments,
  commissionRules,
  commissions,
  documents,
  suppliers,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../src/db/schema";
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

const roundTripRow = {
  transferType: "round_trip" as const,
  guestName: "Grace Albury",
  guestEmail: "grace@example.com",
  arrivalFlight: "CB 214 from Miami",
  arrivalDate: "2027-03-14",
  arrivalTime: "14:10",
  departureFlight: "CB 215 to Miami",
  departureDate: "2027-03-19",
  departureTime: "13:40",
  pickup: "LPIA",
  dropoff: "Westwind Villas, Cable Beach",
  passengers: 4,
};

test("transport requests get TR references and default to new in Nassau time", async () => {
  const [row] = await db.insert(transportRequests).values(roundTripRow).returning();
  expect(row?.reference).toMatch(/^TR-\d{4,}$/);
  expect(row?.status).toBe("new");
  expect(row?.timeZone).toBe("America/Nassau");
});

test("a round trip needs all arrival and departure fields", async () => {
  await expect(
    db
      .insert(transportRequests)
      .values({ ...roundTripRow, departureTime: null })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_departure_fields/));
});

test("an arrival cannot carry departure fields", async () => {
  await expect(
    db
      .insert(transportRequests)
      .values({ ...roundTripRow, transferType: "arrival" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_departure_fields/));
});

test("transport times must be HH:MM and the return cannot come first", async () => {
  await expect(
    db
      .insert(transportRequests)
      .values({ ...roundTripRow, arrivalTime: "2pm" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_arrival_time_format/));
  await expect(
    db
      .insert(transportRequests)
      .values({ ...roundTripRow, departureDate: "2027-03-13" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_dates_in_order/));
});

test("a request has one quote, and a quote has one leg per direction", async () => {
  const staff = await makeUser("admin");
  const [request] = await db.insert(transportRequests).values(roundTripRow).returning();
  if (!request) throw new Error("insert returned nothing");
  const quote = {
    requestId: request.id,
    chargeMinor: 17000,
    currency: "USD",
    validUntil: "2027-03-01",
    createdBy: staff.id,
  };
  const [created] = await db.insert(transportQuotes).values(quote).returning();
  if (!created) throw new Error("insert returned nothing");
  await expect(db.insert(transportQuotes).values(quote).execute()).rejects.toMatchObject(
    rejectedBy(/transport_quotes_requestId_unique/),
  );
  const leg = {
    quoteId: created.id,
    direction: "arrival" as const,
    serviceDate: "2027-03-14",
    pickupTime: "14:10",
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas",
  };
  await db.insert(transportLegs).values(leg);
  await expect(db.insert(transportLegs).values(leg).execute()).rejects.toMatchObject(
    rejectedBy(/transport_legs_quote_direction/),
  );
});

test("a quote charge must be at least one cent", async () => {
  const staff = await makeUser("admin");
  const [request] = await db.insert(transportRequests).values(roundTripRow).returning();
  if (!request) throw new Error("insert returned nothing");
  await expect(
    db
      .insert(transportQuotes)
      .values({
        requestId: request.id,
        chargeMinor: 0,
        currency: "USD",
        validUntil: "2027-03-01",
        createdBy: staff.id,
      })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_quotes_charge_range/));
});

async function seedCommission() {
  const { staff, booking } = await seedBooking();
  const [supplier] = await db
    .insert(suppliers)
    .values({ name: "Coral Line Cruises", category: "cruise_line" })
    .returning();
  if (!supplier) throw new Error("supplier insert returned nothing");
  const [rule] = await db
    .insert(commissionRules)
    .values({
      level: "default",
      commissionType: "percentage",
      rateBps: 1200,
      hostShareType: "percentage",
      hostShareBps: 2000,
      currency: "USD",
      createdBy: staff.id,
    })
    .returning();
  if (!rule) throw new Error("rule insert returned nothing");
  const record = {
    bookingId: booking.id,
    supplierId: supplier.id,
    ruleId: rule.id,
    commissionType: "percentage" as const,
    rateBps: 1200,
    hostShareType: "percentage" as const,
    hostShareBps: 2000,
    baseMinor: 598000,
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
    currency: "USD",
    createdBy: staff.id,
  };
  return { staff, booking, supplier, rule, record };
}

test("only one default commission rule is active at a time", async () => {
  const { staff, rule } = await seedCommission();
  const second = {
    level: "default" as const,
    commissionType: "percentage" as const,
    rateBps: 1000,
    hostShareType: "percentage" as const,
    hostShareBps: 0,
    currency: "USD",
    createdBy: staff.id,
  };
  await expect(db.insert(commissionRules).values(second).execute()).rejects.toMatchObject(
    rejectedBy(/commission_rules_one_default/),
  );
  await db
    .update(commissionRules)
    .set({ archivedAt: new Date() })
    .where(eq(commissionRules.id, rule.id));
  await db.insert(commissionRules).values(second);
});

test("a rule's level matches its target, and each type has only its own value", async () => {
  const { staff } = await seedCommission();
  const base = {
    commissionType: "percentage" as const,
    rateBps: 1000,
    hostShareType: "percentage" as const,
    hostShareBps: 0,
    currency: "USD",
    createdBy: staff.id,
  };
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "supplier" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_level_target/));
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "default", rateBps: null })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_commission_value/));
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "default", fixedMinor: 60000 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_commission_value/));
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "default", hostShareBps: 10001 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_host_share_value/));
});

test("one commission record per booking and supplier, and net is gross minus host", async () => {
  const { record } = await seedCommission();
  await db.insert(commissions).values(record);
  await expect(db.insert(commissions).values(record).execute()).rejects.toMatchObject(
    rejectedBy(/commissions_booking_supplier/),
  );
  await db.delete(commissions);
  await expect(
    db
      .insert(commissions)
      .values({ ...record, netMinor: 57000 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commissions_net_matches/));
});

test("a received record has a received date, and a pending one has none", async () => {
  const { record } = await seedCommission();
  await expect(
    db
      .insert(commissions)
      .values({ ...record, status: "received" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commissions_received_on/));
  await expect(
    db
      .insert(commissions)
      .values({ ...record, receivedOn: "2026-12-01" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commissions_received_on/));
});

test("a record's rule copy and amounts can't change, but its status can", async () => {
  const { record } = await seedCommission();
  const [row] = await db.insert(commissions).values(record).returning();
  if (!row) throw new Error("insert returned nothing");
  await expect(
    db
      .update(commissions)
      .set({ grossMinor: 80000, netMinor: 65648 })
      .where(eq(commissions.id, row.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/add an adjustment/));
  await expect(
    db.update(commissions).set({ rateBps: 1300 }).where(eq(commissions.id, row.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/add an adjustment/));
  await db
    .update(commissions)
    .set({ status: "received", receivedOn: "2026-12-01", version: 2 })
    .where(eq(commissions.id, row.id));
});

test("commission adjustments are append-only and must add up", async () => {
  const { record, staff } = await seedCommission();
  const [row] = await db.insert(commissions).values(record).returning();
  if (!row) throw new Error("insert returned nothing");
  const adjustment = {
    commissionId: row.id,
    grossDeltaMinor: -5000,
    hostDeltaMinor: -1000,
    netDeltaMinor: -4000,
    currency: "USD",
    reason: "Supplier promotion reduced commission",
    actorUserId: staff.id,
  };
  const [saved] = await db.insert(commissionAdjustments).values(adjustment).returning();
  if (!saved) throw new Error("insert returned nothing");
  await expect(
    db
      .update(commissionAdjustments)
      .set({ reason: "changed" })
      .where(eq(commissionAdjustments.id, saved.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db.delete(commissionAdjustments).where(eq(commissionAdjustments.id, saved.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db
      .insert(commissionAdjustments)
      .values({ ...adjustment, netDeltaMinor: -3000 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_adjustments_net_matches/));
  await expect(
    db
      .insert(commissionAdjustments)
      .values({ ...adjustment, grossDeltaMinor: 0, hostDeltaMinor: 0, netDeltaMinor: 0 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_adjustments_gross_not_zero/));
});
