import { afterEach, expect, setSystemTime, test } from "bun:test";
import { Hono } from "hono";
import { requestId } from "hono/request-id";
import { todayInNassau } from "../src/dates";
import { errorResponse } from "../src/http/errors";
import { rateLimit } from "../src/http/rate-limit";
import type { PublicEnv } from "../src/http/types";

afterEach(() => setSystemTime());

test("today is the Nassau date, not the UTC date", () => {
  // 03:00 UTC on 10 Dec is 22:00 on 9 Dec in Nassau (UTC-5).
  expect(todayInNassau(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-09");
  expect(todayInNassau(new Date("2026-12-10T06:00:00Z"))).toBe("2026-12-10");
});

function limitedApp() {
  const app = new Hono<PublicEnv>()
    .use(requestId())
    .use(rateLimit({ max: 2, windowMs: 60_000, message: "Slow down." }))
    .get("/", (c) => c.text("ok"));
  app.onError(errorResponse);
  return app;
}

const from = (app: ReturnType<typeof limitedApp>, ip: string) =>
  app.request("/", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });

test("allows max requests per address, then answers 429 with the error shape", async () => {
  const app = limitedApp();
  expect((await from(app, "203.0.113.1")).status).toBe(200);
  expect((await from(app, "203.0.113.1")).status).toBe(200);
  const refused = await from(app, "203.0.113.1");
  expect(refused.status).toBe(429);
  expect((await refused.json()).error).toMatchObject({
    code: "RATE_LIMITED",
    message: "Slow down.",
  });
  // Another address has its own count.
  expect((await from(app, "203.0.113.2")).status).toBe(200);
});

test("the count starts again when the window ends", async () => {
  const app = limitedApp();
  setSystemTime(new Date("2026-12-09T12:00:00Z"));
  await from(app, "203.0.113.3");
  await from(app, "203.0.113.3");
  expect((await from(app, "203.0.113.3")).status).toBe(429);
  setSystemTime(new Date("2026-12-09T12:01:00Z"));
  expect((await from(app, "203.0.113.3")).status).toBe(200);
});
