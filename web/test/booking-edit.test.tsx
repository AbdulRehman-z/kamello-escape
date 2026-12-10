import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, listOf } from "./fixtures";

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
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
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
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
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

test("after a lost race, loading their version keeps what was typed and lists their changes", async () => {
  // Version 2 has a new destination and a new total; this person edited the title and the total.
  let reads = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => {
      reads += 1;
      return json({
        data:
          reads === 1
            ? bookingRecord()
            : bookingRecord({ destination: "Roatán", totalMinor: 700000, version: 2 }),
      });
    },
    "PATCH /api/v1/bookings/b1": (request) =>
      (request.body as { version: number }).version === 1
        ? apiError(409, "VERSION_CONFLICT", "Someone else changed this record.")
        : json({ data: bookingRecord({ version: 3 }) }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  fill("Trip title", "Caribbean cruise");
  fill("Booking total", "6,900.00");
  await screen.findByLabelText("Reason for changing the total");
  fill("Reason for changing the total", "Cabin upgrade");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(
    await screen.findByText("Someone else changed this booking while you were editing."),
  ).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Load their changes" }));
  const notice = await screen.findByRole("status");
  expect(
    within(notice).getByText("Their changes are loaded. What you typed is kept."),
  ).toBeDefined();
  expect(notice.textContent).toContain("Destination is now Roatán.");
  expect(notice.textContent).toContain(
    "Booking total is now $7,000.00. You changed it too, so the form keeps yours.",
  );
  expect(notice.textContent).not.toContain("Trip title");
  const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
  expect(value("Trip title")).toBe("Caribbean cruise");
  expect(value("Destination")).toBe("Roatán");
  expect(value("Booking total")).toBe("6900.00");
  expect(value("Reason for changing the total")).toBe("Cabin upgrade");

  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(api?.requests.filter((r) => r.method === "PATCH").at(-1)?.body).toMatchObject({
      title: "Caribbean cruise",
      destination: "Roatán",
      totalMinor: 690000,
      reason: "Cabin upgrade",
      version: 2,
    }),
  );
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
