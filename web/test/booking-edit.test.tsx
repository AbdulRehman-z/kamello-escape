import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("booking details link to the edit page", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1");
  const link = await screen.findByRole("link", { name: "Edit" });
  expect(link.getAttribute("href")).toBe("/admin/bookings/b1/edit");
});

test("outside draft, a new total asks for a reason and shows the difference", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord({ status: "pending" }) }),
    "PATCH /api/v1/bookings/b1": () =>
      json({ data: bookingRecord({ totalMinor: 698000, version: 2 }) }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  const { router } = renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  expect(screen.queryByLabelText("Reason for changing the total")).toBeNull();

  fill("Booking total", "6,980.00");
  expect(await screen.findByLabelText("Reason for changing the total")).toBeDefined();
  expect(screen.getByText("+$140.00")).toBeDefined();
  fill("Reason for changing the total", "Cabin upgrade");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/bookings/b1"));
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({
    totalMinor: 698000,
    reason: "Cabin upgrade",
    status: "pending",
    version: 1,
  });
});

test("a draft's total changes without a reason", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord({ status: "draft" }) }),
  });
  renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  fill("Booking total", "6,980.00");
  await waitFor(() => expect(screen.queryByLabelText("Reason for changing the total")).toBeNull());
});

test("an edit that lost a race says so and offers the other version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "PATCH /api/v1/bookings/b1": () =>
      apiError(409, "VERSION_CONFLICT", "Someone else changed this record."),
  });
  renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  fill("Trip title", "Caribbean cruise");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(
    await screen.findByText("Someone else changed this booking while you were editing."),
  ).toBeDefined();
  expect(screen.getByRole("button", { name: "Load their changes" })).toBeDefined();
});

test("an archived booking can't be edited", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () =>
      json({ data: bookingRecord({ archivedAt: "2026-12-08T16:00:00.000Z" }) }),
  });
  renderApp("/admin/bookings/b1/edit");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
});
