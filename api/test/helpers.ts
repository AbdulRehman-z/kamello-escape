import { expect } from "bun:test";
import { app } from "../src/app";
import { createUserWithPassword } from "../src/auth/users";
import { db } from "../src/db/client";
import type { Role } from "../src/db/schema";
import { env } from "../src/env";

// Better Auth checks Origin on state-changing requests, like a browser would send.
// Rate limits are keyed by IP, so each request gets its own address unless a test pins one.
export const api = (path: string, init: RequestInit = {}) =>
  app.request(path, {
    ...init,
    headers: { origin: env.WEB_ORIGIN, "x-forwarded-for": randomIp(), ...init.headers },
  });

const octet = () => Math.floor(Math.random() * 256);
const randomIp = () => `10.${octet()}.${octet()}.${octet()}`;

export const json = (method: string, path: string, body: unknown, cookie?: string) =>
  api(path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

let counter = 0;
export async function makeUser(role: Role, overrides: { email?: string } = {}) {
  counter += 1;
  const email = overrides.email ?? `${role}${counter}@example.com`;
  const password = "a-long-test-password";
  const { id } = await createUserWithPassword(db, { email, name: `Test ${role}`, role, password });
  return { id, email, password };
}

export async function signIn(email: string, password: string) {
  const res = await json("POST", "/api/v1/auth/sign-in/email", { email, password });
  expect(res.status).toBe(200);
  // Turn Set-Cookie headers into one Cookie header.
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}
