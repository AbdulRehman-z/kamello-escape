import { and, eq } from "drizzle-orm";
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

  await addPasswordLogin(tx, user.id, input.password);
  return user;
}

// The password login Better Auth reads. Activation adds it to a staff user invited in A50.
export async function addPasswordLogin(tx: Tx | typeof db, userId: string, password: string) {
  await tx.insert(accounts).values({
    userId,
    accountId: userId,
    providerId: "credential",
    password: await hashPassword(password),
  });
}

export async function hasPasswordLogin(tx: Tx | typeof db, userId: string) {
  const [row] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  return row !== undefined;
}
