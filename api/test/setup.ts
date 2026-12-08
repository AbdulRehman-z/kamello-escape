import { beforeAll, beforeEach } from "bun:test";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { db } from "../src/db/client";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: `${import.meta.dir}/../drizzle` });
});

// TRUNCATE skips row-level triggers, so the append-only audit table can be cleared in tests.
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE passengers, booking_components, booking_adjustments, bookings, suppliers, audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
  );
});
