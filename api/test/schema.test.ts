import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, clients } from "../src/db/schema";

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
