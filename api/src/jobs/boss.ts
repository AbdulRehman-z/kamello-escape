import { PgBoss } from "pg-boss";
import { env } from "../env";

// pg-boss keeps its tables in the "pgboss" schema of our own database, so jobs need no extra
// service. src/index.ts starts it with the API; test/setup.ts starts it for the tests.
export const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });

// pg-boss reports background failures, like a lost connection, as events instead of throwing.
boss.on("error", (error) => {
  console.error({ source: "pg-boss", error: error.stack ?? String(error) });
});
