import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { invitations } from "../src/db/schema";
import { mailer } from "../src/email/mailer";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let clientId = "";
const sendSpy = spyOn(mailer, "send");

beforeEach(async () => {
  sendSpy.mockReset();
  sendSpy.mockResolvedValue(undefined);
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const res = await json(
    "POST",
    "/api/v1/clients",
    { name: "Marcus Pinder", email: "m.pinder@example.com" },
    staff,
  );
  clientId = (await res.json()).data.id;
});
afterEach(() => sendSpy.mockReset());

const invite = () => json("POST", `/api/v1/clients/${clientId}/invitations`, {}, staff);
const tokenFrom = (url: string) => new URL(url).hash.replace("#token=", "");
const activate = (token: string, password = "a-brand-new-password") =>
  json("POST", "/api/v1/auth/activate", { token, password });

test("invitation emails a single-use link and activation lets the client sign in", async () => {
  const res = await invite();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data.url).toContain("/activate#token=");
  expect(sendSpy).toHaveBeenCalledTimes(1);

  const token = tokenFrom(data.url);
  const preview = await json("POST", "/api/v1/auth/activate/preview", { token });
  expect((await preview.json()).data).toEqual({
    name: "Marcus Pinder",
    email: "m.pinder@example.com",
  });

  expect((await activate(token)).status).toBe(204);
  const cookie = await signIn("m.pinder@example.com", "a-brand-new-password");
  const session = await (await api("/api/v1/auth/session", { headers: { cookie } })).json();
  expect(session.data.user.role).toBe("client");

  const reuse = await activate(token);
  expect(reuse.status).toBe(410);
  expect((await reuse.json()).error.code).toBe("INVITATION_INVALID");

  const again = await invite();
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("ALREADY_ACTIVE");
});

test("expired invitation is refused", async () => {
  const { data } = await (await invite()).json();
  await db
    .update(invitations)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(invitations.id, data.id));
  expect((await activate(tokenFrom(data.url))).status).toBe(410);
});

test("a new invitation revokes the previous one", async () => {
  const first = (await (await invite()).json()).data;
  await invite();
  expect((await activate(tokenFrom(first.url))).status).toBe(410);
});

test("revoked invitation is refused and cannot be revoked twice", async () => {
  const { data } = await (await invite()).json();
  const revoke = () =>
    api(`/api/v1/invitations/${data.id}/revoke`, { method: "POST", headers: { cookie: staff } });
  expect((await revoke()).status).toBe(204);
  const twice = await revoke();
  expect(twice.status).toBe(409);
  expect((await twice.json()).error.code).toBe("INVITATION_CLOSED");
  expect((await activate(tokenFrom(data.url))).status).toBe(410);
});

test("revoking an unknown invitation is a 404", async () => {
  const res = await api(`/api/v1/invitations/${crypto.randomUUID()}/revoke`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(res.status).toBe(404);
});

test("archived client cannot be invited", async () => {
  await api(`/api/v1/clients/${clientId}/archive`, { method: "POST", headers: { cookie: staff } });
  const res = await invite();
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("CLIENT_ARCHIVED");
  expect(sendSpy).not.toHaveBeenCalled();
});

test("short password is a 422 and does not use up the invitation", async () => {
  const { data } = await (await invite()).json();
  const token = tokenFrom(data.url);
  expect((await activate(token, "short")).status).toBe(422);
  expect((await activate(token)).status).toBe(204);
});

test("garbage token is a 410, not a crash", async () => {
  expect((await activate("x".repeat(43))).status).toBe(410);
});

test("activation is refused when the email already has a login", async () => {
  const { data } = await (await invite()).json();
  await makeUser("admin", { email: "m.pinder@example.com" });
  const res = await activate(tokenFrom(data.url));
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("EMAIL_IN_USE");
});

test("changing an active client's email changes their sign-in email", async () => {
  const { data } = await (await invite()).json();
  await activate(tokenFrom(data.url));
  const client = await (
    await api(`/api/v1/clients/${clientId}`, { headers: { cookie: staff } })
  ).json();
  const res = await json(
    "PATCH",
    `/api/v1/clients/${clientId}`,
    { version: client.data.version, email: "marcus@example.com" },
    staff,
  );
  expect(res.status).toBe(200);
  await signIn("marcus@example.com", "a-brand-new-password");
});

test("clients and anonymous callers cannot invite or revoke", async () => {
  const other = await makeUser("client");
  const clientCookie = await signIn(other.email, other.password);
  const asClient = await json("POST", `/api/v1/clients/${clientId}/invitations`, {}, clientCookie);
  expect(asClient.status).toBe(403);
  const anonymous = await api(`/api/v1/invitations/${crypto.randomUUID()}/revoke`, {
    method: "POST",
  });
  expect(anonymous.status).toBe(401);
});
