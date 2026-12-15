import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { listOf, transferRecord, transportQuoteRecord, transportRequestRecord } from "./fixtures";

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
  expect(within(panel).getByRole("link", { name: "Open transfer" }).getAttribute("href")).toBe(
    "/admin/transport/bookings/t1",
  );
});

const quotedRequest = (quote: Record<string, unknown> = {}) => ({
  "GET /api/v1/transport/requests": list([]),
  "GET /api/v1/transport/requests/r1": detail({
    status: quote.status === "expired" ? "expired" : "quoted",
    quote: transportQuoteRecord({
      status: "sent",
      version: 2,
      sentAt: "2026-12-09T15:02:00.000Z",
      ...quote,
    }),
  }),
});

test("recording acceptance asks first, then opens the new transfer", async () => {
  api = fakeApi({
    ...session,
    ...quotedRequest(),
    "POST /api/v1/transport/bookings": () => json({ data: { id: "t1" } }, 201),
    "GET /api/v1/transport/bookings/t1": () => json({ data: transferRecord() }),
  });
  const { router } = renderApp("/admin/transport/requests?request=r1");
  fireEvent.click(await screen.findByRole("button", { name: "Record acceptance" }));
  expect(await screen.findByText("Did Grace Albury accept $170.00?")).toBeDefined();
  expect(screen.queryByText(/This quote was valid until/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Yes, they accepted" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/transport/bookings/t1"));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    quoteId: "q1",
    version: 2,
  });
});

test("an expired quote can be accepted, and the dialog says it had expired", async () => {
  api = fakeApi({
    ...session,
    ...quotedRequest({ status: "expired", validUntil: "2026-12-11" }),
  });
  renderApp("/admin/transport/requests?request=r1");
  fireEvent.click(await screen.findByRole("button", { name: "Record acceptance" }));
  expect(
    await screen.findByText(
      "This quote was valid until Dec 11, 2026. Recording acceptance keeps the $170.00 price.",
    ),
  ).toBeDefined();
});

test("a draft quote can't be accepted", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": detail({ quote: transportQuoteRecord() }),
  });
  renderApp("/admin/transport/requests?request=r1");
  expect(await screen.findByRole("link", { name: "Edit quote" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Record acceptance" })).toBeNull();
});

test("a quote changed meanwhile isn't accepted, and the question shows the new price", async () => {
  const sent = { status: "sent", sentAt: "2026-12-09T15:02:00.000Z" };
  let theirs = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": () =>
      detail({
        status: "quoted",
        quote: transportQuoteRecord(
          theirs ? { ...sent, version: 3, chargeMinor: 19000 } : { ...sent, version: 2 },
        ),
      })(),
    "POST /api/v1/transport/bookings": () => {
      theirs = true;
      return apiError(409, "VERSION_CONFLICT", "Someone else changed this record.");
    },
  });
  renderApp("/admin/transport/requests?request=r1");
  fireEvent.click(await screen.findByRole("button", { name: "Record acceptance" }));
  const yes = await screen.findByRole("button", { name: "Yes, they accepted" });
  fireEvent.click(yes);
  fireEvent.click(yes);
  expect(await screen.findByText("Did Grace Albury accept $190.00?")).toBeDefined();
  expect(screen.getByText("The acceptance wasn't recorded")).toBeDefined();
  expect(api.requests.filter((r) => r.method === "POST")).toHaveLength(1);
});
