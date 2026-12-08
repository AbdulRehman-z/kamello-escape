import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, clients, sessions, users } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

test("owner signs in and the session carries the role", async () => {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  const res = await api("/api/v1/auth/session", { headers: { cookie } });
  expect(res.status).toBe(200);
  const session = await res.json();
  expect(session.data.user).toEqual({
    id: owner.id,
    email: owner.email,
    name: "Test owner",
    role: "owner",
  });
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
  const session = await api("/api/v1/auth/session", { headers: { cookie: clientCookie } });
  expect(await session.json()).toEqual({ data: null });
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

// Each attempt comes from a new IP, so only the per-account lockout can stop them.
const signInFromNewIp = (email: string, password: string) =>
  json("POST", "/api/v1/auth/sign-in/email", { email, password });

test("10 wrong passwords lock the account for 15 minutes, even with the right password", async () => {
  const owner = await makeUser("owner");
  for (let i = 0; i < 10; i++) {
    expect((await signInFromNewIp(owner.email, "not-the-password")).status).toBe(401);
  }
  const locked = await signInFromNewIp(owner.email.toUpperCase(), owner.password);
  expect(locked.status).toBe(429);
  expect((await locked.json()).code).toBe("ACCOUNT_LOCKED");
  expect(await db.$count(sessions)).toBe(0);
  const lockedEvents = await db.select().from(auditEvents);
  expect(lockedEvents.at(-1)?.metadata).toMatchObject({ reason: "ACCOUNT_LOCKED" });
});

// Audit rows cannot be updated, so the window is tested with backdated inserts.
async function insertFailures(email: string, minutesAgo: number) {
  const createdAt = new Date(Date.now() - minutesAgo * 60 * 1000);
  const rows = Array.from({ length: 10 }, () => ({
    action: "user.sign_in_failed",
    entityType: "user",
    metadata: { email, reason: "INVALID_EMAIL_OR_PASSWORD" },
    createdAt,
  }));
  await db.insert(auditEvents).values(rows);
}

test("the lock lifts once the failures are older than 15 minutes", async () => {
  const recent = await makeUser("owner");
  await insertFailures(recent.email, 14);
  expect((await signInFromNewIp(recent.email, recent.password)).status).toBe(429);

  const old = await makeUser("owner");
  await insertFailures(old.email, 16);
  expect((await signInFromNewIp(old.email, old.password)).status).toBe(200);
});

test("the lockout counts failures for one email only", async () => {
  const target = await makeUser("owner");
  const other = await makeUser("owner");
  for (let i = 0; i < 10; i++) await signInFromNewIp(target.email, "not-the-password");
  expect((await signInFromNewIp(other.email, other.password)).status).toBe(200);
});

test("9 wrong passwords do not lock the account", async () => {
  const owner = await makeUser("owner");
  for (let i = 0; i < 9; i++) await signInFromNewIp(owner.email, "not-the-password");
  expect((await signInFromNewIp(owner.email, owner.password)).status).toBe(200);
});

test("the sign-in response never contains the session token", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  const body = await res.json();
  expect(body.user.id).toBe(owner.id);
  expect(body).not.toHaveProperty("token");
  const [stored] = await db.select({ token: sessions.token }).from(sessions);
  expect(JSON.stringify(body)).not.toContain(stored?.token ?? "missing");
});

test("Better Auth endpoints the app does not use are not reachable", async () => {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  for (const path of ["get-session", "list-sessions", "update-user", "change-email"]) {
    expect((await api(`/api/v1/auth/${path}`, { headers: { cookie } })).status).toBe(404);
    expect((await json("POST", `/api/v1/auth/${path}`, {}, cookie)).status).toBe(404);
  }
});

test("the session endpoint answers with null when nobody is signed in", async () => {
  const res = await api("/api/v1/auth/session");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ data: null });
});

const DAY_MS = 24 * 60 * 60 * 1000;

// Better Auth renews a 7-day session once it is more than a day old. Backdate the expiry
// to 5 days from now, which is what a session signed in 2 days ago looks like.
async function signInWithAgedSession() {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  await db.update(sessions).set({ expiresAt: new Date(Date.now() + 5 * DAY_MS) });
  return cookie;
}

const storedExpiry = async () => {
  const [row] = await db.select({ expiresAt: sessions.expiresAt }).from(sessions);
  return row?.expiresAt.getTime() ?? 0;
};

test("the session endpoint renews an aged session and sends the renewed cookie", async () => {
  const cookie = await signInWithAgedSession();
  const res = await api("/api/v1/auth/session", { headers: { cookie } });
  expect((await res.json()).data.user.role).toBe("owner");
  expect(await storedExpiry()).toBeGreaterThan(Date.now() + 6.9 * DAY_MS);
  const renewed = res.headers.getSetCookie().find((c) => c.includes("session_token"));
  expect(renewed).toContain("Max-Age=604800");
});

test("staff routes do not renew the session, since they cannot pass the cookie back", async () => {
  const cookie = await signInWithAgedSession();
  const before = await storedExpiry();
  expect((await api("/api/v1/clients", { headers: { cookie } })).status).toBe(200);
  expect(await storedExpiry()).toBe(before);
});
