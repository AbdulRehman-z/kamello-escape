import { expect, test } from "bun:test";
import { ApiError } from "@/lib/api";
import { destinationAfterSignIn, homeFor, safeRedirect } from "@/lib/auth";
import { isSessionEnd, shouldRetry } from "@/lib/query-client";

const staff = { id: "1", name: "S", email: "s@example.com", role: "admin" as const };
const traveller = { id: "2", name: "T", email: "t@example.com", role: "client" as const };

test("only same-site paths are accepted as a redirect", () => {
  expect(safeRedirect("/admin/clients?page=2")).toBe("/admin/clients?page=2");
  for (const unsafe of [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "evil",
    "",
    undefined,
  ]) {
    expect(safeRedirect(unsafe)).toBeUndefined();
  }
});

test("staff and clients each start at their own home", () => {
  expect(homeFor(staff)).toBe("/admin/clients");
  expect(homeFor(traveller)).toBe("/");
});

test("after sign-in, people return to the page they asked for only if they may see it", () => {
  expect(destinationAfterSignIn(staff, "/admin/clients/abc")).toBe("/admin/clients/abc");
  expect(destinationAfterSignIn(staff, "/")).toBe("/admin/clients");
  expect(destinationAfterSignIn(traveller, "/admin/clients")).toBe("/");
  expect(destinationAfterSignIn(staff, "//evil.example/admin/")).toBe("/admin/clients");
});

test("only our UNAUTHENTICATED answer counts as a session end, not a wrong password", () => {
  expect(isSessionEnd(new ApiError(401, "UNAUTHENTICATED", "Your session has ended."))).toBe(true);
  expect(isSessionEnd(new ApiError(401, "INVALID_EMAIL_OR_PASSWORD", "Wrong"))).toBe(false);
});

test("client errors are not retried; network and server errors are, twice", () => {
  expect(shouldRetry(0, new ApiError(404, "NOT_FOUND", "x"))).toBe(false);
  expect(shouldRetry(0, new ApiError(0, "NETWORK", "x"))).toBe(true);
  expect(shouldRetry(1, new ApiError(500, "INTERNAL", "x"))).toBe(true);
  expect(shouldRetry(2, new ApiError(500, "INTERNAL", "x"))).toBe(false);
});
