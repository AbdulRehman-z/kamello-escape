import { migrate } from "drizzle-orm/bun-sql/migrator";
import { db } from "./client";

await migrate(db, { migrationsFolder: `${import.meta.dir}/../../drizzle` });
console.info("Migrations applied");
process.exit(0);
