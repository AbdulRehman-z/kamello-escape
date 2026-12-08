import { afterEach, expect, spyOn, test } from "bun:test";
import { ApiError, expectOk, fieldError, toApiError } from "@/lib/api";
import { apiError, json } from "./app";

test("reads our API's error shape, field errors included", async () => {
  const error = await toApiError(
    apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
      email: ["Enter an email."],
    }),
  );
  expect(error).toMatchObject({
    status: 422,
    code: "VALIDATION_FAILED",
    fieldErrors: { email: ["Enter an email."] },
  });
  expect(fieldError(error, "email")).toBe("Enter an email.");
  expect(fieldError(error, "name")).toBeUndefined();
});

test("reads Better Auth's error shape", async () => {
  const error = await toApiError(json({ code: "INVALID_TOKEN", message: "Invalid token" }, 400));
  expect(error).toMatchObject({ status: 400, code: "INVALID_TOKEN", message: "Invalid token" });
});

test("gives a plain message when the body is not an error we know", async () => {
  const rateLimited = await toApiError(json({ message: "Too many requests." }, 429));
  expect(rateLimited.message).toBe("Too many attempts. Wait a minute, then try again.");
  const crashed = await toApiError(new Response("<html>Bad gateway</html>", { status: 502 }));
  expect(crashed).toMatchObject({
    code: "UNKNOWN",
    message: "Something went wrong on our side. Try again.",
  });
});

let fetchSpy: ReturnType<typeof spyOn> | undefined;
afterEach(() => fetchSpy?.mockRestore());

test("a dropped connection becomes a NETWORK error with advice", async () => {
  fetchSpy = spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
  const failure = expectOk(fetch("/api/v1/anything"));
  expect(failure).rejects.toBeInstanceOf(ApiError);
  expect(failure).rejects.toMatchObject({ code: "NETWORK", status: 0 });
});
