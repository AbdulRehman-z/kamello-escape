import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { checkNewPassword } from "@/features/auth/password-fields";
import { fakeApi, json, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

test("new passwords need 12 characters and a matching confirmation", () => {
  expect(checkNewPassword("short", "short")).toEqual({
    newPassword: ["Use at least 12 characters."],
  });
  expect(checkNewPassword("long-enough-pass", "different-pass")).toEqual({
    confirmPassword: ["The two passwords do not match."],
  });
  expect(checkNewPassword("long-enough-pass", "long-enough-pass")).toEqual({});
});

test("forgot password confirms without saying whether the account exists", async () => {
  api = fakeApi({ "POST /api/v1/auth/request-password-reset": () => json({ status: true }) });
  renderApp("/admin/forgot-password");
  fireEvent.change(await screen.findByLabelText("Work email"), {
    target: { value: "simone@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
  expect(await screen.findByText("Check your email.")).toBeDefined();
  expect(screen.getByText(/If an account exists for simone@example.com/)).toBeDefined();
  expect(api.requests[0]?.body).toEqual({
    email: "simone@example.com",
    redirectTo: "http://localhost:5173/admin/reset-password",
  });
});

test("a reset link Better Auth rejected shows the expired message and no form", async () => {
  api = fakeApi({});
  renderApp("/reset-password?error=INVALID_TOKEN");
  expect(await screen.findByText("This reset link has expired or was already used.")).toBeDefined();
  expect(screen.queryByLabelText("New password")).toBeNull();
  expect(screen.getByRole("link", { name: "Request a new one" }).getAttribute("href")).toBe(
    "/forgot-password",
  );
});

test("saving a new password goes to sign-in with a confirmation", async () => {
  api = fakeApi({
    "POST /api/v1/auth/reset-password": () => json({ status: true }),
    "GET /api/v1/auth/session": () => json({ data: null }),
  });
  const { router } = renderApp("/admin/reset-password?token=abc123");
  fireEvent.change(await screen.findByLabelText("New password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(await screen.findByText("Password saved. Sign in with your new password.")).toBeDefined();
  expect(router.state.location.pathname).toBe("/admin/login");
  expect(api.requests[0]?.body).toEqual({ token: "abc123", newPassword: "a-brand-new-password" });
});

test("mismatched passwords are caught before sending", async () => {
  api = fakeApi({});
  renderApp("/reset-password?token=abc123");
  fireEvent.change(await screen.findByLabelText("New password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "something-else-here" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(await screen.findByText("The two passwords do not match.")).toBeDefined();
  expect(api.requests).toHaveLength(0);
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText("Confirm new password")),
  );
});
