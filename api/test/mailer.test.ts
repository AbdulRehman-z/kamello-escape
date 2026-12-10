import { afterAll, expect, spyOn, test } from "bun:test";
import { sendWithBrevo } from "../src/email/mailer";

const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 201 }));
afterAll(() => fetchSpy.mockRestore());

test("Brevo sends replies to the reply mailbox, not the no-reply sender", async () => {
  await sendWithBrevo("test-key", {
    to: "mark.ellis@example.com",
    subject: "Your Ka'Mello Escapes transfer quote, TR-1001",
    text: "Hello",
    html: "<p>Hello</p>",
  });
  const [, init] = fetchSpy.mock.calls[0] ?? [];
  expect(JSON.parse(String(init?.body))).toMatchObject({
    sender: { email: "no-reply@example.com" },
    replyTo: { email: "bookings@example.com" },
  });
});
