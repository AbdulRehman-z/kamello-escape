import { DrizzleQueryError } from "drizzle-orm/errors";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { PublicEnv } from "./types";

export type FieldErrors = Record<string, string[]>;

export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
  }
}

export const notFound = () => new AppError(404, "NOT_FOUND", "We could not find that record.");

export const versionConflict = () =>
  new AppError(
    409,
    "VERSION_CONFLICT",
    "Someone else changed this record. Reload to see the latest version, then try again.",
  );

function body(c: Context<PublicEnv>, code: string, message: string, fieldErrors: FieldErrors = {}) {
  return { error: { code, message, fieldErrors, requestId: c.get("requestId") } };
}

export function errorResponse(err: Error, c: Context<PublicEnv>) {
  if (err instanceof AppError) {
    return c.json(body(c, err.code, err.message, err.fieldErrors), err.status);
  }
  // Hono raises these for malformed JSON (400) and failed CSRF checks (403).
  if (err instanceof HTTPException) {
    const code = err.status === 403 ? "FORBIDDEN" : "BAD_REQUEST";
    const status = err.status === 403 ? 403 : 400;
    return c.json(body(c, code, err.message || "The request could not be read."), status);
  }
  // Log with the request id; never send internal details to the caller.
  console.error({ requestId: c.get("requestId"), error: loggable(err) });
  return c.json(body(c, "INTERNAL", "Something went wrong on our side. Try again."), 500);
}

// A failed query's message lists its bound values, which can include session tokens.
// Log the SQL and the database's reason instead.
function loggable(err: Error) {
  if (err instanceof DrizzleQueryError) {
    const reason = err.cause instanceof Error ? err.cause.stack : String(err.cause);
    return { query: err.query, reason };
  }
  return err.stack ?? String(err);
}

export function routeNotFound(c: Context<PublicEnv>) {
  return c.json(body(c, "NOT_FOUND", "That address does not exist."), 404);
}
