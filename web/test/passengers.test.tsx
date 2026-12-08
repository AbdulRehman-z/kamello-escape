import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, passengerRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const jason = passengerRecord({
  id: "p2",
  fullName: "Jason Rolle",
  dateOfBirth: null,
  isLead: false,
});
const fakes = (
  overrides: Record<string, unknown> = {},
  passengers = [passengerRecord(), jason],
) => ({
  ...session,
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(overrides) }),
  "GET /api/v1/bookings/b1/passengers": () => json({ data: passengers }),
});

test("passengers are listed with the lead traveller and the count", async () => {
  api = fakeApi(fakes());
  renderApp("/admin/bookings/b1/passengers");
  expect(await screen.findByText("2 of 2 added")).toBeDefined();
  const table = screen.getByRole("table");
  expect(within(table).getByText("Lead traveller")).toBeDefined();
  expect(within(table).getByText("Apr 17, 1988")).toBeDefined();
  expect(within(table).getByText("Not added")).toBeDefined();
  expect(screen.getByText(/Passport numbers are not kept here/)).toBeDefined();
});

test("adding a passenger sends only the name, type, date of birth and lead flag", async () => {
  api = fakeApi({
    ...fakes({}, [passengerRecord()]),
    "POST /api/v1/bookings/b1/passengers": () => json({ data: jason }, 201),
  });
  renderApp("/admin/bookings/b1/passengers");
  fireEvent.change(await screen.findByLabelText("Full name as on passport"), {
    target: { value: "Jason Rolle" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add passenger" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  const post = api.requests.find((r) => r.method === "POST");
  expect(post?.body).toEqual({
    fullName: "Jason Rolle",
    type: "adult",
    dateOfBirth: null,
    isLead: false,
  });
});

test("editing a passenger happens in a side panel and sends the version", async () => {
  api = fakeApi({
    ...fakes(),
    "PATCH /api/v1/passengers/p2": () => json({ data: { ...jason, type: "child", version: 2 } }),
  });
  renderApp("/admin/bookings/b1/passengers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Jason Rolle" }));
  const panel = await screen.findByRole("dialog");
  fireEvent.click(within(panel).getByRole("radio", { name: "Child (2–11)" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save passenger" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toMatchObject({
    fullName: "Jason Rolle",
    type: "child",
    isLead: false,
    version: 1,
  });
});

test("removing a passenger asks first", async () => {
  api = fakeApi({ ...fakes(), "DELETE /api/v1/passengers/p2": () => noContent() });
  renderApp("/admin/bookings/b1/passengers");
  fireEvent.click(await screen.findByRole("button", { name: "Remove Jason Rolle" }));
  expect(await screen.findByText("Remove Jason Rolle?")).toBeDefined();
  expect(api.requests.some((r) => r.method === "DELETE")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Remove passenger" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "DELETE")).toBe(true));
});

test("more passengers than the booking's count is pointed out", async () => {
  api = fakeApi(fakes({ passengerCount: 1 }));
  renderApp("/admin/bookings/b1/passengers");
  expect(await screen.findByText("2 of 1 added")).toBeDefined();
  expect(screen.getByText("More passengers than the booking's count")).toBeDefined();
  expect(screen.getByRole("link", { name: "Edit booking" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/edit",
  );
});

test("an archived booking's passengers can be read but not changed", async () => {
  api = fakeApi(fakes({ archivedAt: "2026-12-08T16:00:00.000Z" }));
  renderApp("/admin/bookings/b1/passengers");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Add passenger" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit Jason Rolle" })).toBeNull();
});

test("booking details show the passengers with a link to manage them", async () => {
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1");
  const card = await screen.findByRole("region", { name: "Passengers" });
  expect(await within(card).findByText("Jason Rolle")).toBeDefined();
  expect(within(card).getByText("2 of 2 added")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/passengers",
  );
});
