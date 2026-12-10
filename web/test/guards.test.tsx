import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, clientUser, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const emptyList = () => json({ data: [], meta: { page: 1, limit: 25, total: 0 } });

test("signed-out visitors to an admin page go to sign-in, remembering where they were", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(null) });
  const { router } = renderApp("/admin/clients?page=2");
  await screen.findByRole("heading", { name: "Sign in" });
  expect(router.state.location.pathname).toBe("/admin/login");
  expect(router.state.location.search).toEqual({ redirect: "/admin/clients?page=2" });
});

test("a client who opens an admin page lands in the portal instead", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(clientUser) });
  const { router } = renderApp("/admin/clients");
  await screen.findByRole("heading", { name: "Welcome, Tamika" });
  expect(router.state.location.pathname).toBe("/");
});

test("staff who open the portal land in the admin console", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": signedInAs(staffUser),
    "GET /api/v1/clients": emptyList,
  });
  const { router } = renderApp("/");
  await screen.findByRole("heading", { name: "Clients" });
  expect(router.state.location.pathname).toBe("/admin/clients");
  // The sidebar entry is a real link, so it opens in a new tab and reads as a link.
  expect(screen.getByRole("link", { name: "Clients" }).getAttribute("href")).toBe("/admin/clients");
});

test("a session that ends mid-use sends staff to A04, and signing in again returns to the page", async () => {
  let sessionValid = true;
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: sessionValid ? { user: staffUser } : null }),
    // The bookings list stays signed in long enough to load once, then the session ends.
    "GET /api/v1/bookings": () => {
      if (!sessionValid) return emptyList();
      sessionValid = false;
      return apiError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");
    },
    "POST /api/v1/auth/sign-in/email": () => {
      sessionValid = true;
      return json({ redirect: false, user: staffUser });
    },
  });
  const { router } = renderApp("/admin/bookings?page=2");
  await screen.findByRole("heading", { name: "Your session has ended" });
  expect(router.state.location.pathname).toBe("/admin/session-ended");

  fireEvent.click(screen.getByRole("link", { name: "Sign in again" }));
  await screen.findByRole("heading", { name: "Sign in" });
  expect(router.state.location.search).toEqual({ redirect: "/admin/bookings?page=2" });
  fireEvent.change(screen.getByLabelText("Work email"), {
    target: { value: "simone@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a-long-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(router.state.location.href).toBe("/admin/bookings?page=2"));
});

test("when several requests find the session gone together, sign-in still returns to the page", async () => {
  const ended = () => apiError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");
  api = fakeApi({
    "GET /api/v1/auth/session": signedInAs(staffUser),
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    // The details page's five cards load at once, and all five fail.
    "GET /api/v1/bookings/b1/adjustments": ended,
    "GET /api/v1/commissions": ended,
    "GET /api/v1/bookings/b1/documents": ended,
    "GET /api/v1/bookings/b1/components": ended,
    "GET /api/v1/bookings/b1/passengers": ended,
  });
  const { router } = renderApp("/admin/bookings/b1");
  await screen.findByRole("heading", { name: "Your session has ended" });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(router.state.location.search).toEqual({ redirect: "/admin/bookings/b1" });
});

test("an unknown address shows a page-not-found message with a way out", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(null) });
  renderApp("/no-such-page");
  expect(await screen.findByText("Page not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Go to the start page" })).toBeDefined();
});

test("signed-in people who open a sign-in page go straight home", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(clientUser) });
  const { router } = renderApp("/login");
  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
});
