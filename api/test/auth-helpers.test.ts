import { expect, test } from "bun:test";
import { hashPassword, verifyPassword } from "../src/auth/password";
import { hashToken, newToken } from "../src/auth/tokens";
import { invitationEmail } from "../src/email/messages";

test("passwords hash with Argon2id and verify", async () => {
  const hash = await hashPassword("correct horse battery");
  expect(hash.startsWith("$argon2id$")).toBe(true);
  expect(await verifyPassword({ hash, password: "correct horse battery" })).toBe(true);
  expect(await verifyPassword({ hash, password: "wrong password!!" })).toBe(false);
});

test("tokens are random and stored only as a hash", () => {
  const a = newToken();
  const b = newToken();
  expect(a.token).not.toBe(b.token);
  expect(a.token.length).toBeGreaterThanOrEqual(43);
  expect(a.hash).toBe(hashToken(a.token));
  expect(a.hash).not.toContain(a.token);
});

test("invitation email escapes the client name in HTML", () => {
  const email = invitationEmail(
    "a@example.com",
    "<b>Ann</b>",
    "https://x/activate#token=t",
    new Date(),
  );
  expect(email.html).not.toContain("<b>Ann</b>");
  expect(email.html).toContain("&lt;b&gt;Ann&lt;/b&gt;");
  expect(email.text).toContain("https://x/activate#token=t");
});
