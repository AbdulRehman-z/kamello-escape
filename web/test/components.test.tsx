import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, componentRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const booking = (overrides: Record<string, unknown> = {}) => ({
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(overrides) }),
});

test("the components page lists each part with its supplier, status and internal cost", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () =>
      json({
        data: [
          componentRecord(),
          componentRecord({
            id: "k2",
            type: "flight",
            details: "Nassau (NAS) to Miami (MIA), 2 adults",
            costMinor: 61800,
            endDate: null,
          }),
        ],
      }),
  });
  renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText("Coral Serenade, 7 nights, balcony cabin 8142")).toBeDefined();
  expect(screen.getAllByText("Coral Line Cruises").length).toBe(2);
  expect(screen.getAllByText("Partially paid").length).toBe(2);
  expect(screen.getByText("$5,124.00")).toBeDefined();
  expect(screen.getByText("$5,742.00")).toBeDefined(); // total supplier cost
  expect(screen.getByRole("link", { name: "Add component" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/components/new",
  );
});

test("a booking without components says what to add", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText("No components yet")).toBeDefined();
});

test("an archived booking's components can be read but not changed", async () => {
  api = fakeApi({
    ...session,
    ...booking({ archivedAt: "2026-12-08T16:00:00.000Z" }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
  });
  renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByRole("link", { name: "Add component" })).toBeNull();
  expect(screen.queryByRole("link", { name: /Edit/ })).toBeNull();
});

test("a new component lists every missing field at once, without a request", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
  });
  renderApp("/admin/bookings/b1/components/new");
  await screen.findByLabelText("Service details");
  // The start date begins as the booking's; clearing it must be flagged.
  fireEvent.click(screen.getByLabelText("Start date"));
  fireEvent.click(await screen.findByRole("button", { name: "Clear date" }));
  fireEvent.click(screen.getByRole("button", { name: "Save component" }));
  expect(await screen.findByText("Choose a supplier.")).toBeDefined();
  expect(screen.getByText("Choose a component type.")).toBeDefined();
  expect(
    screen.getByText("Describe the service, like the flight route or the room."),
  ).toBeDefined();
  expect(screen.getByText("Enter the start date.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("editing a component sends the version and returns to the list", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
    "PATCH /api/v1/components/k1": () => json({ data: componentRecord({ version: 2 }) }),
  });
  const { router } = renderApp("/admin/bookings/b1/components/k1");
  await screen.findByRole("heading", { name: "Edit component" });
  fill("Supplier reference", "CL-77813");
  fill("Supplier cost", "5,200");
  fireEvent.click(screen.getByRole("button", { name: "Save component" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/bookings/b1/components"));
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({
    supplierId: "s1",
    type: "cruise",
    reference: "CL-77813",
    costMinor: 520000,
    endDate: "2027-03-21",
    status: "partially_paid",
    version: 1,
  });
});

test("a cost that is not an amount is caught before sending", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
  });
  renderApp("/admin/bookings/b1/components/k1");
  await screen.findByRole("heading", { name: "Edit component" });
  fill("Supplier cost", "abc");
  fireEvent.click(screen.getByRole("button", { name: "Save component" }));
  expect(await screen.findByText("Enter an amount like 512.00, or leave it blank.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);
});

test("removing a component asks first", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
    "DELETE /api/v1/components/k1": () => noContent(),
  });
  const { router } = renderApp("/admin/bookings/b1/components/k1");
  fireEvent.click(await screen.findByRole("button", { name: "Remove component" }));
  expect(await screen.findByText("Remove this component?")).toBeDefined();
  expect(api.requests.some((r) => r.method === "DELETE")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/bookings/b1/components"));
  expect(api.requests.some((r) => r.method === "DELETE")).toBe(true);
});

test("a component that no longer exists shows not-found", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
  });
  renderApp("/admin/bookings/b1/components/k9");
  expect(await screen.findByText("Component not found")).toBeDefined();
});

test("booking details show the components with a link to manage them", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
  });
  renderApp("/admin/bookings/b1");
  const card = await screen.findByRole("region", { name: "Components" });
  expect(
    await within(card).findByText("Coral Serenade, 7 nights, balcony cabin 8142"),
  ).toBeDefined();
  expect(within(card).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/components",
  );
});
