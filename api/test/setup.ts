import { afterAll, beforeAll, beforeEach } from "bun:test";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { db } from "../src/db/client";
import { boss } from "../src/jobs/boss";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: `${import.meta.dir}/../drizzle` });
  // Started like the API starts it, so routes that queue email work in every test. No worker
  // runs unless a test adds one; tests that check emails spy on emails.queue.
  await boss.start();
});

afterAll(async () => {
  await boss.stop({ graceful: false });
});

// TRUNCATE skips row-level triggers, so the append-only audit table can be cleared in tests.
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE transport_attachments, transport_expenses, transport_bookings, commission_adjustments, commissions, commission_rules, transport_legs, drivers, transport_quotes, transport_requests, documents, passengers, booking_components, booking_adjustments, bookings, suppliers, audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
  );
});
