import { createMiddleware } from "hono/factory";
import { AppError } from "./errors";
import type { PublicEnv } from "./types";

type Bucket = { count: number; resetAt: number };

// The caller's address: the first X-Forwarded-For entry, which a proxy in front of the API
// sets. Better Auth keys its sign-in limits the same way. Without a proxy the header is
// missing and every caller shares one count, which only happens on a developer's machine.
const callerIp = (headers: Headers) =>
  headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

// Above this many addresses, finished windows are cleared out so the map stays small.
const SWEEP_ABOVE = 1000;

// Allows `max` requests per address in each window, then answers 429 until the window ends.
// ponytail: counts live in this process's memory, like Better Auth's. A restart clears them,
// and two API processes would each allow `max`. Move them to a Postgres table if production
// runs more than one process (spec, decision 3).
export function rateLimit({
  max,
  windowMs,
  message,
}: {
  max: number;
  windowMs: number;
  message: string;
}) {
  const buckets = new Map<string, Bucket>();
  return createMiddleware<PublicEnv>(async (c, next) => {
    const now = Date.now();
    const ip = callerIp(c.req.raw.headers);
    const bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size > SWEEP_ABOVE) sweep(buckets, now);
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
    } else if (bucket.count >= max) {
      throw new AppError(429, "RATE_LIMITED", message);
    } else {
      bucket.count += 1;
    }
    await next();
  });
}

function sweep(buckets: Map<string, Bucket>, now: number) {
  for (const [ip, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(ip);
  }
}
