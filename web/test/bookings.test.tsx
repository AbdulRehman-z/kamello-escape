import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  apiError,
  fakeApi,
  json,
  noContent,
  pickDate,
  renderApp,
  signedInAs,
  staffUser,
} from "./app";
import { adjustmentRecord, bookingRecord, clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
// The client picker lists nothing until staff search.
const findClient = async (text: string, name: RegExp) => {
  fireEvent.change(await screen.findByLabelText("Client"), { target: { value: text } });
  return screen.findByRole("radio", { name });
};

test("the list shows each booking with its reference, dates and total", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings": () => json(listOf([bookingRecord()])),
  });
  renderApp("/admin/bookings");
  const link = await screen.findByRole("link", { name: "Western Caribbean cruise" });
  expect(link.getAttribute("href")).toBe("/admin/bookings/b1");
  expect(screen.getByText("BK-1048")).toBeDefined();
  expect(screen.getByText("Mar 14 – 21, 2027")).toBeDefined();
  expect(screen.getByText("$6,840.00")).toBeDefined();
  expect(screen.getByText("Pending")).toBeDefined();
});

test("an empty list says what to do next; a filtered one offers to clear filters", async () => {
  api = fakeApi({ ...session, "GET /api/v1/bookings": () => json(listOf([])) });
  const { router } = renderApp("/admin/bookings");
  expect(await screen.findByText("No bookings yet")).toBeDefined();
  await router.navigate({ to: "/admin/bookings", search: { page: 1, status: "draft" } });
  expect(await screen.findByText("No bookings match")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByText("No bookings yet")).toBeDefined();
});

test("show archived asks the API for archived bookings only", async () => {
  api = fakeApi({ ...session, "GET /api/v1/bookings": () => json(listOf([])) });
  renderApp("/admin/bookings");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Show archived" }));
  await waitFor(() =>
    expect(api?.requests.some((r) => r.query.get("archived") === "true")).toBe(true),
  );
});

test("a failed list load explains and retries", async () => {
  let calls = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings": () => {
      calls += 1;
      return calls === 1
        ? apiError(400, "BAD_REQUEST", "The request could not be read.")
        : json(listOf([bookingRecord()]));
    },
  });
  renderApp("/admin/bookings");
  expect(await screen.findByText("Bookings didn't load")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("link", { name: "Western Caribbean cruise" })).toBeDefined();
});

test("create: pick a client, fill the trip, and the total is sent in cents", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
    "POST /api/v1/bookings": () => json({ data: bookingRecord() }, 201),
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  const { router } = renderApp("/admin/bookings/new");
  fireEvent.click(await findClient("marcus", /Marcus Pinder/));
  fill("Trip title", "Western Caribbean cruise");
  fill("Destination", "Cozumel & Roatán");
  fireEvent.click(screen.getByRole("radio", { name: "Cruise" }));
  await pickDate("Start date", "2027-03-14");
  await pickDate("End date", "2027-03-21");
  fill("Passengers", "2");
  fill("Booking total", "6,840");
  fireEvent.click(screen.getByRole("button", { name: "Create booking" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/bookings/b1"));
  const post = api.requests.find((r) => r.method === "POST");
  expect(post?.body).toMatchObject({
    clientId: "c1",
    title: "Western Caribbean cruise",
    type: "cruise",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    passengerCount: 2,
    totalMinor: 684000,
    currency: "USD",
    status: "pending",
  });
});

test("create: a total that is not an amount is caught before sending", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
  });
  renderApp("/admin/bookings/new");
  await findClient("marcus", /Marcus Pinder/);
  fill("Booking total", "4,98");
  fill("Passengers", "2");
  fireEvent.click(screen.getByRole("button", { name: "Save as draft" }));
  expect(await screen.findByText("Enter an amount like 4,980.00.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("create: an empty form lists every missing field at once, without a request", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
  });
  renderApp("/admin/bookings/new");
  await findClient("marcus", /Marcus Pinder/);
  fireEvent.click(screen.getByRole("button", { name: "Create booking" }));
  for (const message of [
    "Choose a client.",
    "Enter the trip title.",
    "Enter the destination.",
    "Choose a booking type.",
    "Enter the number of passengers.",
    "Enter the start date.",
    "Enter the end date.",
    "Enter the booking total.",
  ]) {
    expect(await screen.findByText(message)).toBeDefined();
  }
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
  // Each control carries its own reason for screen readers: radios, date pickers and inputs.
  const description = (element: HTMLElement) =>
    (element.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
  expect(description(screen.getByRole("radio", { name: /Marcus Pinder/ }))).toBe(
    "Choose a client.",
  );
  expect(description(screen.getByRole("radio", { name: "Hotel" }))).toBe("Choose a booking type.");
  expect(description(screen.getByLabelText("Start date"))).toContain("Enter the start date.");
  expect(description(screen.getByLabelText("Trip title"))).toContain("Enter the trip title.");
});

test("create: no clients are listed until staff search, then only matches", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
  });
  renderApp("/admin/bookings/new");
  expect(await screen.findByText("Type a name or email to find the client.")).toBeDefined();
  expect(screen.queryAllByRole("radio", { name: /Marcus/ })).toHaveLength(0);
  expect(api.requests.some((r) => r.path === "/api/v1/clients")).toBe(false);
  await findClient("pinder", /Marcus Pinder/);
  const search = api.requests.find((r) => r.path === "/api/v1/clients");
  expect(search?.query.get("q")).toBe("pinder");
});

test("create: the date calendar opens on today and the arrow keys move between days", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/bookings/new");
  await screen.findByText("Type a name or email to find the client.");
  fireEvent.click(screen.getByLabelText("Start date"));
  await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Today/));
  const today = document.activeElement;
  if (!(today instanceof HTMLElement)) throw new Error("No day has focus");
  fireEvent.keyDown(today, { key: "ArrowRight" });
  await waitFor(() => expect(document.activeElement).not.toBe(today));
  expect(document.activeElement?.closest('[role="gridcell"]')).not.toBeNull();
});

test("create: the end date calendar starts at the start date", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/bookings/new");
  await screen.findByText("Type a name or email to find the client.");
  await pickDate("Start date", "2027-03-14");
  fireEvent.click(screen.getByLabelText("End date"));
  const day = (name: RegExp) => screen.getByRole("button", { name });
  expect(day(/March 13th, 2027/).hasAttribute("disabled")).toBe(true);
  expect(day(/March 14th, 2027/).hasAttribute("disabled")).toBe(false);
});

test("create: moving the start date past the end date is flagged at once", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/bookings/new");
  await screen.findByText("Type a name or email to find the client.");
  await pickDate("End date", "2027-03-01");
  await pickDate("Start date", "2027-03-14");
  expect(await screen.findByText("End date can't be before the start date.")).toBeDefined();
});

test("create from a client profile starts with that client chosen", async () => {
  // The page only accepts a real UUID in ?clientId=.
  const id = "11111111-1111-4111-8111-111111111111";
  api = fakeApi({
    ...session,
    [`GET /api/v1/clients/${id}`]: () => json({ data: clientRecord({ id }) }),
    "GET /api/v1/clients": () => json(listOf([])),
  });
  renderApp(`/admin/bookings/new?clientId=${id}`);
  const radio = await screen.findByRole("radio", { name: /Marcus Pinder/ });
  expect((radio as HTMLInputElement).checked).toBe(true);
});

test("details show the trip and the history of total changes", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [adjustmentRecord()] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1");
  expect(await screen.findByRole("heading", { name: "Western Caribbean cruise" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Marcus Pinder" }).getAttribute("href")).toBe(
    "/admin/clients/c1",
  );
  expect(screen.getByText("Client wants a late checkout.")).toBeDefined();
  const history = screen.getByRole("region", { name: "Total changes" });
  expect(within(history).getByText("+$140.00")).toBeDefined();
  expect(within(history).getByText("Cabin upgrade")).toBeDefined();
});

test("archiving asks first, then shows the booking as archived with Restore", async () => {
  let archived = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () =>
      json({
        data: bookingRecord(archived ? { archivedAt: "2026-12-08T16:00:00.000Z", version: 2 } : {}),
      }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "POST /api/v1/bookings/b1/archive": () => {
      archived = true;
      return noContent();
    },
  });
  renderApp("/admin/bookings/b1");
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  expect(await screen.findByText("Archive BK-1048?")).toBeDefined();
  expect(api.requests.some((r) => r.path.endsWith("/archive"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Archive booking" }));
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Restore" }).length).toBeGreaterThan(0);
});

test("a refresh that fails keeps the booking on screen and says so", async () => {
  let failing = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () =>
      failing
        ? apiError(429, "RATE_LIMITED", "Too many requests. Wait a minute, then try again.")
        : json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
  });
  const { router } = renderApp("/admin/bookings/b1");
  await screen.findByRole("heading", { name: "Western Caribbean cruise" });
  failing = true;
  await router.options.context.queryClient.refetchQueries({
    queryKey: ["bookings", "detail", "b1"],
  });
  expect(await screen.findByText("The latest changes didn't load")).toBeDefined();
  expect(screen.getByRole("heading", { name: "Western Caribbean cruise" })).toBeDefined();
  expect(screen.queryByText("This booking didn't load")).toBeNull();
});

test("a booking removed since it loaded switches to not-found on refresh", async () => {
  let removed = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () =>
      removed
        ? apiError(404, "NOT_FOUND", "We could not find that record.")
        : json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
  });
  const { router } = renderApp("/admin/bookings/b1");
  await screen.findByRole("heading", { name: "Western Caribbean cruise" });
  removed = true;
  await router.options.context.queryClient.refetchQueries({
    queryKey: ["bookings", "detail", "b1"],
    exact: true,
  });
  expect(await screen.findByText("Booking not found")).toBeDefined();
  expect(screen.queryByRole("heading", { name: "Western Caribbean cruise" })).toBeNull();
});

test("a missing booking shows not-found with a way back", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b9": () => apiError(404, "NOT_FOUND", "We could not find that record."),
    "GET /api/v1/bookings/b9/adjustments": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/bookings/b9");
  expect(await screen.findByText("Booking not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Back to bookings" }).getAttribute("href")).toBe(
    "/admin/bookings",
  );
});
