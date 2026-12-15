import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { listOf, transportQuoteRecord, transportRequestRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const list = (rows: object[]) => () => json(listOf(rows));
const detail =
  (overrides: Record<string, unknown> = {}) =>
  () =>
    json({ data: transportRequestRecord(overrides) });

test("the list shows open requests with route, service time and party", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
  });
  renderApp("/admin/transport/requests");
  expect(await screen.findByRole("link", { name: "Grace Albury" })).toBeDefined();
  expect(
    screen.getByText("Lynden Pindling International (LPIA) ↔ Westwind Villas, Cable Beach"),
  ).toBeDefined();
  expect(screen.getByText("Mar 14, 2027, 2:10 PM")).toBeDefined();
  expect(screen.getByText("4 pax · 6 bags")).toBeDefined();
  const listRequest = api.requests.find((r) => r.path === "/api/v1/transport/requests");
  expect(listRequest?.query.get("status")).toBe("open");
  expect(screen.getByRole("link", { name: "Transportation" }).getAttribute("href")).toBe(
    "/admin/transport",
  );
});

test("all statuses sends no status filter", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  renderApp("/admin/transport/requests?status=all");
  await screen.findByText("No requests match");
  const listRequest = api.requests.find((r) => r.path === "/api/v1/transport/requests");
  expect(listRequest?.query.has("status")).toBe(false);
});

test("an empty open list offers the public form link", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  renderApp("/admin/transport/requests");
  expect(await screen.findByText("No open requests")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Copy public form link" }).length).toBeGreaterThan(
    0,
  );
});

test("a search with no results offers to clear the filters", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  const { router } = renderApp("/admin/transport/requests?q=zzz");
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ status: "open" }));
  expect(router.state.location.searchStr).not.toContain("zzz");
});

test("clicking a guest opens the request panel and puts it in the address", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail(),
  });
  const { router } = renderApp("/admin/transport/requests");
  fireEvent.click(await screen.findByRole("link", { name: "Grace Albury" }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("grace.albury@example.com")).toBeDefined();
  expect(router.state.location.search).toMatchObject({ request: "r1" });
});

test("the panel opens from the address and shows the trip in both directions", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail(),
  });
  renderApp("/admin/transport/requests?request=r1");
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("Needs a car seat for a 3-year-old.")).toBeDefined();
  expect(within(panel).getByRole("heading", { name: "Return" })).toBeDefined();
  expect(within(panel).getByText("CB 215 to Miami")).toBeDefined();
  expect(within(panel).getByRole("link", { name: "Create quote" }).getAttribute("href")).toBe(
    "/admin/transport/r1/quote",
  );
});

test("a request with a quote shows it and offers to edit it", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail({
      status: "quoted",
      quote: transportQuoteRecord({ status: "sent", sentAt: "2026-12-09T15:02:00.000Z" }),
    }),
  });
  renderApp("/admin/transport/requests?request=r1");
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("$170.00")).toBeDefined();
  expect(within(panel).getByRole("link", { name: "Edit quote" })).toBeDefined();
});

test("declining asks first, then sends the version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail(),
    "PATCH /api/v1/transport/requests/r1": detail({ status: "declined", version: 2 }),
  });
  renderApp("/admin/transport/requests?request=r1");
  const panel = await screen.findByRole("dialog");
  fireEvent.click(await within(panel).findByRole("button", { name: "Decline" }));
  fireEvent.click(await screen.findByRole("button", { name: "Decline request" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    status: "declined",
    version: 1,
  });
  expect(await screen.findByText("Request declined.")).toBeDefined();
});

test("a declined request is read only and says who declined it", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": detail({
      status: "declined",
      declinedAt: "2026-12-10T14:00:00.000Z",
      declinedByName: null,
    }),
  });
  renderApp("/admin/transport/requests?request=r1");
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText(/by the guest\./)).toBeDefined();
  expect(within(panel).queryByRole("link", { name: "Create quote" })).toBeNull();
  expect(within(panel).queryByRole("button", { name: "Decline" })).toBeNull();
});

test("a panel that fails to load offers a retry; a missing request says so", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": () => apiError(400, "BAD_REQUEST", "That didn't work."),
    "GET /api/v1/transport/requests/r2": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/transport/requests?request=r1");
  expect(await screen.findByText("This request didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
  api.restore();

  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r2": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/transport/requests?request=r2");
  expect(await screen.findByText("We couldn't find this request")).toBeDefined();
});

test("the old address goes to the requests list", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  const { router } = renderApp("/admin/transport");
  await screen.findByText("No open requests");
  expect(router.state.location.pathname).toBe("/admin/transport/requests");
});

test("accepted, completed and cancelled requests say so in the list", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([
      transportRequestRecord({ id: "r1", status: "accepted" }),
      transportRequestRecord({ id: "r2", status: "completed" }),
      transportRequestRecord({ id: "r3", status: "cancelled" }),
    ]),
  });
  renderApp("/admin/transport/requests?status=all");
  expect(await screen.findByRole("cell", { name: "Accepted" })).toBeDefined();
  expect(screen.getByRole("cell", { name: "Completed" })).toBeDefined();
  expect(screen.getByRole("cell", { name: "Cancelled" })).toBeDefined();
});

test("an accepted request can't be declined or requoted", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": detail({
      status: "accepted",
      transportBookingId: "t1",
      quote: transportQuoteRecord({ status: "accepted", sentAt: "2026-12-09T15:02:00.000Z" }),
    }),
  });
  renderApp("/admin/transport/requests?request=r1");
  const panel = await screen.findByRole("dialog");
  expect((await within(panel).findAllByText("Accepted")).length).toBeGreaterThan(0);
  expect(within(panel).queryByRole("button", { name: "Decline" })).toBeNull();
  expect(within(panel).queryByRole("link", { name: "Edit quote" })).toBeNull();
});
