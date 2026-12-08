import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client";
import { clients, invitations } from "../db/schema";
import { notFound } from "../http/errors";

const uuid = z.uuid();

// A malformed id is "absent" to the caller, so it maps to 404 rather than 422.
export function parseId(raw: string) {
  const parsed = uuid.safeParse(raw);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

export async function findClient(id: string) {
  const [row] = await db.select().from(clients).where(eq(clients.id, id));
  if (!row) throw notFound();
  return row;
}

// The newest invitation of each client, in one query, keyed by client id.
export async function latestInvitations(clientIds: string[]) {
  if (clientIds.length === 0) return new Map<string, typeof invitations.$inferSelect>();
  const rows = await db
    .selectDistinctOn([invitations.clientId])
    .from(invitations)
    .where(inArray(invitations.clientId, clientIds))
    .orderBy(invitations.clientId, desc(invitations.createdAt));
  return new Map(rows.map((row) => [row.clientId, row]));
}
