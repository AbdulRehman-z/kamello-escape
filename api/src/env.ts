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
    BREVO_API_KEY: z.string().min(1).optional(),
  })
  .refine((e) => e.NODE_ENV !== "production" || e.BREVO_API_KEY, {
    message: "BREVO_API_KEY is required in production",
    path: ["BREVO_API_KEY"],
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Print which variables are wrong, never their values.
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
