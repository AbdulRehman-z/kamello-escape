import { env } from "../env";

export type Email = { to: string; subject: string; text: string; html: string };

// Exported for test/mailer.test.ts, which checks the request Brevo receives.
export async function sendWithBrevo(apiKey: string, email: Email) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
      replyTo: { email: env.EMAIL_REPLY_TO, name: env.EMAIL_FROM_NAME },
      to: [{ email: email.to }],
      subject: email.subject,
      textContent: email.text,
      htmlContent: email.html,
    }),
  });
  if (!res.ok) {
    // Status only: the response body can echo the recipient.
    throw new Error(`Brevo rejected the email with status ${res.status}`);
  }
}

// An object rather than a bare function so tests can spyOn(mailer, "send").
export const mailer = {
  async send(email: Email) {
    if (env.BREVO_API_KEY) return sendWithBrevo(env.BREVO_API_KEY, email);
    // env.ts guarantees a key in production, so this branch is development and test only.
    console.info(`[email to ${email.to}] ${email.subject}\n${email.text}`);
  },
};
