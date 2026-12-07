import { drizzle } from "drizzle-orm/bun-sql";
import { env } from "../env";
import * as schema from "./schema";

export const db = drizzle(env.DATABASE_URL, { schema, casing: "snake_case" });

// The handle passed to db.transaction() callbacks.
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
