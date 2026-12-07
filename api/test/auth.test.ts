import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, clients, sessions, users } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

test("owner signs in and the session carries the role", async () => {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  const res = await api("/api/v1/auth/get-session", { headers: { cookie } });
  expect(res.status).toBe(200);
  const session = await res.json();
  expect(session.user.role).toBe("owner");
});

test("session cookie is HttpOnly and SameSite", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  const sessionCookie = res.headers.getSetCookie().find((c) => c.includes("session_token"));
  expect(sessionCookie).toContain("HttpOnly");
  expect(sessionCookie).toContain("SameSite=Lax");
});

test("wrong password is rejected", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: "not-the-password",
  });
  expect(res.status).toBe(401);
});

test("public sign-up is disabled", async () => {
  const res = await json("POST", "/api/v1/auth/sign-up/email", {
    email: "new@example.com",
    password: "a-long-test-password",
    name: "New",
  });
  expect(res.ok).toBe(false);
  expect(await db.$count(users)).toBe(0);
});

test("sign-in is rate limited per IP after 5 attempts a minute", async () => {
  const owner = await makeUser("owner");
  const attempt = () =>
    api("/api/v1/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ email: owner.email, password: "not-the-password" }),
    });
  for (let i = 0; i < 5; i++) expect((await attempt()).status).toBe(401);
  expect((await attempt()).status).toBe(429);
});

test("password reset request answers the same for unknown emails", async () => {
  const res = await json("POST", "/api/v1/auth/request-password-reset", {
    email: "nobody@example.com",
    redirectTo: "http://localhost:5173/reset-password",
  });
  expect(res.status).toBe(200);
});

async function makeClientLogin(status: "active" | "archived") {
  const user = await makeUser("client");
  const [client] = await db
    .insert(clients)
    .values({ name: "Portal Client", email: user.email, userId: user.id, status })
    .returning({ id: clients.id });
  if (!client) throw new Error("Client insert returned no row");
  return { ...user, clientId: client.id };
}

test("an archived client cannot sign in, and the attempt is audited", async () => {
  const client = await makeClientLogin("archived");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: client.email,
    password: client.password,
  });
  expect(res.status).toBe(403);
  expect(await db.$count(sessions)).toBe(0);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "user.sign_in_failed"));
  expect(event?.metadata).toMatchObject({ email: client.email, reason: "ACCOUNT_CLOSED" });
});

test("archiving a client ends their open sessions", async () => {
  const client = await makeClientLogin("active");
  const clientCookie = await signIn(client.email, client.password);
  const admin = await makeUser("admin");
  const staff = await signIn(admin.email, admin.password);

  const archive = await api(`/api/v1/clients/${client.clientId}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(archive.status).toBe(204);
  const session = await api("/api/v1/auth/get-session", { headers: { cookie: clientCookie } });
  expect(await session.json()).toBeNull();
});

test("a successful sign-in is audited with the user and IP", async () => {
  const owner = await makeUser("owner");
  const res = await api("/api/v1/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.4" },
    body: JSON.stringify({ email: owner.email, password: owner.password }),
  });
  expect(res.status).toBe(200);
  const [event] = await db.select().from(auditEvents);
  expect(event).toMatchObject({
    action: "user.signed_in",
    actorUserId: owner.id,
    entityType: "user",
    entityId: owner.id,
    ipAddress: "198.51.100.4",
  });
});

test("a failed sign-in is audited with the attempted email and IP", async () => {
  const owner = await makeUser("owner");
  await api("/api/v1/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.5" },
    body: JSON.stringify({ email: owner.email.toUpperCase(), password: "not-the-password" }),
  });
  const [event] = await db.select().from(auditEvents);
  expect(event).toMatchObject({
    action: "user.sign_in_failed",
    actorUserId: null,
    entityType: "user",
    ipAddress: "198.51.100.5",
    metadata: { email: owner.email, reason: "INVALID_EMAIL_OR_PASSWORD" },
  });
});
