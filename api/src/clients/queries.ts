import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client";
import { clients } from "../db/schema";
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
