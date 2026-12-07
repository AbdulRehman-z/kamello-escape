import type { db, Tx } from "../db/client";
import { accounts, type Role, users } from "../db/schema";
import { hashPassword } from "./password";

type NewUser = { email: string; name: string; role: Role; password: string };

// Creates a user with an email/password login in the shape Better Auth reads.
// Used by the owner seed and by invitation activation, since public sign-up is off.
export async function createUserWithPassword(tx: Tx | typeof db, input: NewUser) {
  const [user] = await tx
    .insert(users)
    .values({ email: input.email.trim().toLowerCase(), name: input.name, role: input.role })
    .returning({ id: users.id });
  if (!user) throw new Error("User insert returned no row");

  await tx.insert(accounts).values({
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: await hashPassword(input.password),
  });
  return user;
}
