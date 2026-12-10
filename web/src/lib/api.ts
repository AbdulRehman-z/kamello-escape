import { type ClientResponse, hc } from "hono/client";
import { z } from "zod";
import type { AppType } from "../../../api/src/app";

// Typed client for our API. Paths, inputs and response bodies are checked against the
// API's own route definitions at compile time. Example: client.clients.$get({ query }).
export const client = hc<AppType>("/").api.v1;

export type FieldErrors = Record<string, string[]>;

// Every failed request becomes an ApiError, so screens handle one shape.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
  }
}

// Our API: { error: { code, message, fieldErrors } }. Better Auth: { code, message }.
const ourErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())),
  }),
});
const betterAuthErrorBody = z.object({ code: z.string(), message: z.string().optional() });

function fallbackMessage(status: number) {
  if (status === 429) return "Too many attempts. Wait a minute, then try again.";
  if (status === 403) return "You do not have access to this.";
  if (status === 404) return "We could not find that.";
  return "Something went wrong on our side. Try again.";
}

export async function toApiError(res: { status: number; json(): Promise<unknown> }) {
  const body: unknown = await res.json().catch(() => null);
  const ours = ourErrorBody.safeParse(body);
  if (ours.success) {
    const { code, message, fieldErrors } = ours.data.error;
    return new ApiError(res.status, code, message, fieldErrors);
  }
  const betterAuth = betterAuthErrorBody.safeParse(body);
  if (betterAuth.success) {
    const { code, message } = betterAuth.data;
    return new ApiError(res.status, code, message ?? fallbackMessage(res.status));
  }
  return new ApiError(res.status, "UNKNOWN", fallbackMessage(res.status));
}

const networkError = () =>
  new ApiError(0, "NETWORK", "We could not reach the server. Check your connection and try again.");

// Sends the request and returns the typed JSON body, or throws ApiError.
export async function readJson<T>(request: Promise<ClientResponse<T, number, "json">>): Promise<T> {
  const res = await request.catch(() => {
    throw networkError();
  });
  if (!res.ok) throw await toApiError(res);
  return res.json();
}

// For endpoints that answer 204 No Content.
export async function expectOk(
  request: Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>,
): Promise<void> {
  const res = await request.catch(() => {
    throw networkError();
  });
  if (!res.ok) throw await toApiError(res);
}

// For endpoints that answer with a file, like the commission CSV.
export async function readFile(
  request: Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    blob(): Promise<Blob>;
  }>,
): Promise<Blob> {
  const res = await request.catch(() => {
    throw networkError();
  });
  if (!res.ok) throw await toApiError(res);
  return res.blob();
}

// Better Auth's endpoints are not part of the typed client. They take JSON and answer JSON.
export function postJson(path: string, body: unknown) {
  return expectOk(
    fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

// Field problems found in the browser, shown the same way as the API's 422 answers.
export const validationError = (fieldErrors: FieldErrors) =>
  new ApiError(422, "VALIDATION_FAILED", "Some fields need attention.", fieldErrors);

// The first message for a field, from a 422 response. Undefined for any other error.
export function fieldError(error: unknown, field: string) {
  return error instanceof ApiError ? error.fieldErrors[field]?.[0] : undefined;
}

// A record that was refused (403) or removed (404) must stop showing, even if it loaded before.
// Any other failed refresh keeps the last loaded data on screen.
export const isGone = (error: unknown) =>
  error instanceof ApiError && (error.status === 403 || error.status === 404);
