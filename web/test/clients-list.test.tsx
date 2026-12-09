import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };

test("with no clients yet, the list says what is missing", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/clients");
  expect(await screen.findByText("No clients yet")).toBeDefined();
  expect(screen.getByText(/Add a client, then send them a portal invitation/)).toBeDefined();
});

test("rows show contact details and portal status", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () =>
      json(
        listOf([
          clientRecord({
            portalStatus: "invited",
            invitationExpiresAt: "2026-12-10T14:00:00.000Z",
          }),
        ]),
      ),
  });
  renderApp("/admin/clients");
  expect(await screen.findByText("Marcus Pinder")).toBeDefined();
  expect(screen.getByText("m.pinder@example.com")).toBeDefined();
  expect(screen.getByText("Invited until Dec 10, 2026")).toBeDefined();
  expect(screen.getByText("Showing 1–1 of 1")).toBeDefined();
});

test("search waits for typing to pause, then asks for page 1 of the matches", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  const { router } = renderApp("/admin/clients?page=3");
  fireEvent.change(await screen.findByLabelText("Search clients by name or email"), {
    target: { value: "  marcus " },
  });
  await waitFor(() => expect(router.state.location.search).toEqual({ page: 1, q: "marcus" }));
  const last = api.requests.filter((r) => r.path === "/api/v1/clients").at(-1);
  expect(last?.query.get("q")).toBe("marcus");
  expect(last?.query.get("page")).toBe("1");
  expect(await screen.findByText("No clients match")).toBeDefined();
});

test("a failed load says so and retries on request", async () => {
  let calls = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => {
      calls += 1;
      return calls === 1
        ? apiError(400, "BAD_REQUEST", "The request could not be read.")
        : json(listOf([clientRecord()]));
    },
  });
  renderApp("/admin/clients");
  expect(await screen.findByText("Clients didn't load")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Marcus Pinder")).toBeDefined();
});

test("a refused load shows the no-access message and no data", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => apiError(403, "FORBIDDEN", "You do not have access to this."),
  });
  renderApp("/admin/clients");
  expect(await screen.findByText("You don't have access to this")).toBeDefined();
  expect(screen.queryByRole("table")).toBeNull();
});

test("the admin page has exactly one main landmark", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/clients");
  await screen.findByText("No clients yet");
  // Screen readers jump to "main"; two nested ones make that jump ambiguous.
  expect(screen.getAllByRole("main")).toHaveLength(1);
});
