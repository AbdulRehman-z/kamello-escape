import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, componentRecord, listOf } from "./fixtures";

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
    "PATCH /api/v1/components/k1": () => json({ data: componentRecord({ version: 2 }) }),
  });
  const { router } = renderApp("/admin/bookings/b1/components/k1");
  await screen.findByRole("heading", { name: "Edit component" });
  fill("Confirmation number", "CL-77813");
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
  });
  renderApp("/admin/bookings/b1/components/k9");
  expect(await screen.findByText("Component not found")).toBeDefined();
});

test("booking details show the components with a link to manage them", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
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

test("suppliers are found by search, and picking one preselects the type", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/suppliers/options": () =>
      json({ data: [{ id: "s2", name: "All Reserves", category: "hotel" }] }),
  });
  renderApp("/admin/bookings/b1/components/new");
  expect(await screen.findByText("Type a supplier's name to find it.")).toBeDefined();
  expect(api.requests.some((r) => r.path === "/api/v1/suppliers/options")).toBe(false);
  fill("Supplier", "all");
  const option = await screen.findByRole("radio", { name: /All Reserves/ });
  expect(screen.getByText("Hotel", { selector: "span" })).toBeDefined();
  expect(api.requests.find((r) => r.path === "/api/v1/suppliers/options")?.query.get("q")).toBe(
    "all",
  );
  fireEvent.click(option);
  expect((screen.getByRole("radio", { name: "Hotel" }) as HTMLInputElement).checked).toBe(true);
});

test("the form warns as soon as costs would pass the booking total, and stops when they don't", async () => {
  api = fakeApi({
    ...session,
    ...booking({ totalMinor: 684000 }),
    "GET /api/v1/bookings/b1/components": () =>
      json({ data: [componentRecord(), componentRecord({ id: "k2", costMinor: 100000 })] }),
  });
  renderApp("/admin/bookings/b1/components/k1");
  await screen.findByRole("heading", { name: "Edit component" });
  const warning = "Supplier costs are more than the client pays";
  // 5,124 + 1,000 is under 6,840.
  expect(screen.queryByText(warning)).toBeNull();
  fill("Supplier cost", "6,000");
  expect(await screen.findByText(warning)).toBeDefined();
  expect(
    screen.getByText(/\(\$7,000\.00\) are \$160\.00 more than the booking total/),
  ).toBeDefined();
  fill("Supplier cost", "5,000");
  await waitFor(() => expect(screen.queryByText(warning)).toBeNull());
});

test("the components list and the booking page warn when costs pass the total", async () => {
  const over = [componentRecord({ costMinor: 700000 })];
  api = fakeApi({
    ...session,
    ...booking({ totalMinor: 684000 }),
    "GET /api/v1/bookings/b1/components": () => json({ data: over }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
  });
  const warning = "Supplier costs are more than the client pays";
  const { router } = renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText(warning)).toBeDefined();
  await router.navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: "b1" } });
  const card = await screen.findByRole("region", { name: "Components" });
  expect(await within(card).findByText(warning)).toBeDefined();
});
