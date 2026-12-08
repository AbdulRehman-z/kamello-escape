import { afterEach, expect, test } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import { apiError, clientUser, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";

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

test("a session that ends mid-use sends staff to the session-ended page", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": signedInAs(staffUser),
    "GET /api/v1/clients": () =>
      apiError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again."),
  });
  const { router } = renderApp("/admin/clients");
  await screen.findByRole("heading", { name: "Your session has ended" });
  expect(router.state.location.pathname).toBe("/admin/session-ended");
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
