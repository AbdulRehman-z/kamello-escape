import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, clientUser, fakeApi, json, noContent, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const TOKEN = "t".repeat(43);

test("a link without a token, or one the API refuses, explains what to do next", async () => {
  api = fakeApi({
    "POST /api/v1/auth/activate/preview": () =>
      apiError(410, "INVITATION_INVALID", "This invitation link is no longer valid."),
  });
  renderApp(`/activate#token=${TOKEN}`);
  expect(
    await screen.findByRole("heading", { name: "This invitation can't be used" }),
  ).toBeDefined();
  expect(screen.getByRole("link", { name: "sign in" }).getAttribute("href")).toBe("/login");
});

test("a token cut short is treated as unusable, not as a retryable error", async () => {
  api = fakeApi({
    "POST /api/v1/auth/activate/preview": () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        token: ["Too short."],
      }),
  });
  renderApp("/activate#token=abc");
  expect(
    await screen.findByRole("heading", { name: "This invitation can't be used" }),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

test("a valid invitation creates the account, signs in and opens the portal", async () => {
  let signedIn = false;
  api = fakeApi({
    "POST /api/v1/auth/activate/preview": () =>
      json({ data: { name: "Tamika Rolle", email: "tamika@example.com" } }),
    "POST /api/v1/auth/activate": () => noContent(),
    "POST /api/v1/auth/sign-in/email": () => {
      signedIn = true;
      return json({ redirect: false, user: clientUser });
    },
    "GET /api/v1/auth/session": () => json({ data: signedIn ? { user: clientUser } : null }),
  });
  const { router } = renderApp(`/activate#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "Welcome, Tamika Rolle" })).toBeDefined();
  expect(screen.getByLabelText("Email")).toHaveProperty("value", "tamika@example.com");
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  const activate = api.requests.find((r) => r.path === "/api/v1/auth/activate");
  expect(activate?.body).toEqual({ token: TOKEN, password: "a-brand-new-password" });
});
