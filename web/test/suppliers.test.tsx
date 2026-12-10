import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, commissionSummaryRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("the list shows each supplier with its category and contact", async () => {
  api = fakeApi({ ...session, "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])) });
  renderApp("/admin/suppliers");
  const link = await screen.findByRole("link", { name: "Coral Line Cruises" });
  expect(link.getAttribute("href")).toBe("/admin/suppliers/s1");
  expect(screen.getByText("Cruise line")).toBeDefined();
  expect(screen.getByText("Rita Vasquez")).toBeDefined();
});

test("an empty list explains what suppliers are for", async () => {
  api = fakeApi({ ...session, "GET /api/v1/suppliers": () => json(listOf([])) });
  renderApp("/admin/suppliers");
  expect(await screen.findByText("No suppliers yet")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Add supplier" }).length).toBeGreaterThan(0);
});

test("adding a supplier without a name or category lists both, without a request", async () => {
  api = fakeApi({ ...session, "GET /api/v1/suppliers": () => json(listOf([])) });
  renderApp("/admin/suppliers");
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "Add supplier" }))[0] as HTMLElement,
  );
  fireEvent.click(screen.getByRole("button", { name: "Save supplier" }));
  expect(await screen.findByText("Choose a category.")).toBeDefined();
  expect(screen.getByText("Enter the supplier's name.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("details show the contact and related bookings, and edits send the version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s1": () => json({ data: supplierRecord() }),
    "GET /api/v1/suppliers/s1/bookings": () => json(listOf([bookingRecord()])),
    "GET /api/v1/commission-rules": () => json(listOf([])),
    "GET /api/v1/commissions/summary": () => json({ data: commissionSummaryRecord() }),
    "PATCH /api/v1/suppliers/s1": () => json({ data: supplierRecord({ version: 2 }) }),
  });
  renderApp("/admin/suppliers/s1");
  expect(await screen.findByRole("heading", { name: "Coral Line Cruises" })).toBeDefined();
  expect(screen.getByText("CL-BS-20417")).toBeDefined();
  const related = screen.getByRole("region", { name: "Related bookings" });
  expect(
    (await within(related).findByRole("link", { name: "Western Caribbean cruise" })).getAttribute(
      "href",
    ),
  ).toBe("/admin/bookings/b1");

  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fill("Phone", "+1 954 555 0199");
  fireEvent.click(screen.getByRole("button", { name: "Save supplier" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({
    phone: "+1 954 555 0199",
    category: "cruise_line",
    version: 1,
  });
});

test("an edit that lost a race loads their changes and keeps what was typed", async () => {
  // The first read returns version 1; after "Load their changes", version 2 with a new phone.
  let reads = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s1": () => {
      reads += 1;
      return json({
        data:
          reads === 1 ? supplierRecord() : supplierRecord({ phone: "+1 954 555 0222", version: 2 }),
      });
    },
    "GET /api/v1/suppliers/s1/bookings": () => json(listOf([])),
    "GET /api/v1/commission-rules": () => json(listOf([])),
    "GET /api/v1/commissions/summary": () => json({ data: commissionSummaryRecord() }),
    "PATCH /api/v1/suppliers/s1": (request) =>
      (request.body as { version: number }).version === 1
        ? apiError(409, "VERSION_CONFLICT", "Someone else changed this record.")
        : json({ data: supplierRecord({ version: 3 }) }),
  });
  renderApp("/admin/suppliers/s1");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fill("Contact name", "Rita V.");
  fireEvent.click(screen.getByRole("button", { name: "Save supplier" }));
  expect(
    await screen.findByText("Someone else changed this supplier while you were editing."),
  ).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Load their changes" }));
  await waitFor(() =>
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("+1 954 555 0222"),
  );
  // Their phone is loaded; the contact name this person typed is kept, and the notice says so.
  expect((screen.getByLabelText("Contact name") as HTMLInputElement).value).toBe("Rita V.");
  expect(screen.getByRole("status").textContent).toContain("Phone is now +1 954 555 0222.");
  fireEvent.click(screen.getByRole("button", { name: "Save supplier" }));
  await waitFor(() =>
    expect(api?.requests.filter((r) => r.method === "PATCH").at(-1)?.body).toMatchObject({
      phone: "+1 954 555 0222",
      contactName: "Rita V.",
      version: 2,
    }),
  );
});

test("archiving asks first, then offers Restore", async () => {
  let archived = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s1": () =>
      json({ data: supplierRecord(archived ? { status: "archived", version: 2 } : {}) }),
    "GET /api/v1/suppliers/s1/bookings": () => json(listOf([])),
    "GET /api/v1/commission-rules": () => json(listOf([])),
    "GET /api/v1/commissions/summary": () => json({ data: commissionSummaryRecord() }),
    "POST /api/v1/suppliers/s1/archive": () => {
      archived = true;
      return noContent();
    },
  });
  renderApp("/admin/suppliers/s1");
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  expect(await screen.findByText("Archive Coral Line Cruises?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Archive supplier" }));
  expect(await screen.findByRole("button", { name: "Restore" })).toBeDefined();
  expect(screen.getByText("No bookings use this supplier yet")).toBeDefined();
});

test("a missing supplier shows not-found with a way back", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s9": () => apiError(404, "NOT_FOUND", "We could not find that record."),
    "GET /api/v1/suppliers/s9/bookings": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/suppliers/s9");
  expect(await screen.findByText("Supplier not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Back to suppliers" }).getAttribute("href")).toBe(
    "/admin/suppliers",
  );
});
