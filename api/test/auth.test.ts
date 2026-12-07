import { expect, test } from "bun:test";
import { db } from "../src/db/client";
import { users } from "../src/db/schema";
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
