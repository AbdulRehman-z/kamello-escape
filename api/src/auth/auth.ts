import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db/client";
import { accounts, sessions, users, verifications } from "../db/schema";
import { passwordResetEmail } from "../email/messages";
import { emails } from "../email/queue";
import { env } from "../env";
import { hashPassword, verifyPassword } from "./password";
import { afterSignIn, blockArchivedClients, lockOutRepeatedFailures } from "./sign-in-hooks";

export const auth = betterAuth({
  appName: "Ka'Mello Escapes",
  baseURL: env.API_ORIGIN,
  basePath: "/api/v1/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(db, {
    provider: "pg",
    usePlural: true,
    schema: { users, sessions, accounts, verifications },
  }),
  advanced: { database: { generateId: "uuid" } },
  user: {
    additionalFields: {
      // input: false stops anyone setting their own role through Better Auth endpoints.
      role: { type: "string", required: true, defaultValue: "client", input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // staff create clients; clients join by invitation only
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await emails.queue(passwordResetEmail(user.email, url));
    },
  },
  databaseHooks: {
    session: { create: { before: blockArchivedClients } },
  },
  hooks: { before: lockOutRepeatedFailures, after: afterSignIn },
  rateLimit: {
    enabled: true, // Better Auth turns it off outside production unless set
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 15 * 60, max: 3 },
    },
  },
});
