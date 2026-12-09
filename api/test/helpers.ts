import { expect } from "bun:test";
import { eq } from "drizzle-orm";
import { app } from "../src/app";
import { createUserWithPassword } from "../src/auth/users";
import { todayInNassau } from "../src/dates";
import { db } from "../src/db/client";
import { type Role, transportRequests } from "../src/db/schema";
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

export const json = (
  method: string,
  path: string,
  body: unknown,
  cookie?: string,
  headers: Record<string, string> = {},
) =>
  api(path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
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

// A Nassau calendar date `days` after today, like "2026-12-12".
export function daysFromToday(days: number) {
  const date = new Date(`${todayInNassau()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// A valid C22 round-trip request, in the future.
export const roundTripBody = (overrides: Record<string, unknown> = {}) => ({
  transferType: "round_trip",
  guestName: "Grace Albury",
  guestEmail: "Grace.Albury@Example.com",
  guestPhone: "+1 305 555 0187",
  arrivalFlight: "CB 214 from Miami",
  arrivalDate: daysFromToday(9),
  arrivalTime: "14:10",
  departureFlight: "CB 219 to Miami",
  departureDate: daysFromToday(14),
  departureTime: "16:40",
  pickup: "Lynden Pindling International Airport",
  dropoff: "Westwind Villas, Cable Beach",
  passengers: 4,
  bags: 6,
  notes: "One child seat, please.",
  ...overrides,
});

// Submits a guest request through the public endpoint and returns the new request's id.
export async function submitRequest(overrides: Record<string, unknown> = {}) {
  const res = await json("POST", "/api/v1/public/transport/requests", roundTripBody(overrides));
  expect(res.status).toBe(201);
  const { reference } = (await res.json()).data;
  const [row] = await db
    .select({ id: transportRequests.id })
    .from(transportRequests)
    .where(eq(transportRequests.reference, reference));
  if (!row) throw new Error(`request ${reference} was not stored`);
  return row.id;
}
