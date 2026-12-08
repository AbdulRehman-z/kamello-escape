// Creates the first privileged admin. Usage:
//   OWNER_EMAIL=owner@example.com OWNER_NAME="Jane Doe" OWNER_PASSWORD='...' bun run seed:owner
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createUserWithPassword } from "../auth/users";
import { db } from "../db/client";
import { users } from "../db/schema";

const input = z
  .object({
    OWNER_EMAIL: z.email(),
    OWNER_NAME: z.string().trim().min(1),
    OWNER_PASSWORD: z.string().min(12).max(128),
  })
  .safeParse(process.env);

if (!input.success) {
  console.error(z.prettifyError(input.error));
  process.exit(1);
}

const email = input.data.OWNER_EMAIL.toLowerCase();
const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
if (existing.length > 0) {
  console.error(`A user with ${email} already exists. Nothing changed.`);
  process.exit(1);
}

const owner = await createUserWithPassword(db, {
  email,
  name: input.data.OWNER_NAME,
  role: "owner",
  password: input.data.OWNER_PASSWORD,
});
console.info(`Owner created: ${owner.id}`);
process.exit(0);
