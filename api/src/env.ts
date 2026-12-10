import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    API_ORIGIN: z.url(),
    WEB_ORIGIN: z.url(),
    EMAIL_FROM: z.email(),
    EMAIL_FROM_NAME: z.string().min(1).default("Ka'Mello Escapes"),
    // A mailbox staff read. EMAIL_FROM is a no-reply sending address, so replies go here, and
    // guests accept a transport quote by writing to it (C23).
    EMAIL_REPLY_TO: z.email(),
    BREVO_API_KEY: z.string().min(1).optional(),
    // A private Cloudflare R2 bucket and an API token limited to it (Object Read & Write).
    R2_ENDPOINT: z.url().optional(),
    R2_BUCKET: z.string().min(1).optional(),
    R2_ACCESS_KEY_ID: z.string().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  })
  .refine((e) => e.NODE_ENV !== "production" || e.BREVO_API_KEY, {
    message: "BREVO_API_KEY is required in production",
    path: ["BREVO_API_KEY"],
  })
  // Tests replace the storage calls (test/documents.test.ts), so only they may run without R2.
  .refine(
    (e) =>
      e.NODE_ENV === "test" ||
      Boolean(e.R2_ENDPOINT && e.R2_BUCKET && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY),
    {
      message: "R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required",
      path: ["R2_BUCKET"],
    },
  );

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Print which variables are wrong, never their values.
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
