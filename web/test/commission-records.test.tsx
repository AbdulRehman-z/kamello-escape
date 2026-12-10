import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { todayInNassau } from "@/lib/format";
import { apiError, type FakeRequest, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import {
  bookingRecord,
  commissionDetailRecord,
  commissionListRecord,
  commissionRuleRecord,
  componentRecord,
  listOf,
  supplierRecord,
} from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const listFakes = (rows: object[]) => ({
  ...session,
  "GET /api/v1/commissions": () => json(listOf(rows)),
  "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
});
const atlas = commissionListRecord({
  id: "cm2",
  booking: {
    id: "b2",
    reference: "BK-1036",
    type: "package",
    createdAt: "2026-12-06T14:00:00.000Z",
  },
  client: { id: "c2", name: "Nadia Johnson" },
  supplier: { id: "s3", name: "Atlas Rail & Tours" },
  netMinor: 110400,
});
const received = commissionListRecord({
  id: "cm3",
  booking: {
    id: "b3",
    reference: "BK-1044",
    type: "resort",
    createdAt: "2026-12-05T14:00:00.000Z",
  },
  terms: {
    ...commissionRuleRecord().terms,
    commissionType: "fixed",
    rateBps: null,
    fixedMinor: 60000,
  },
  baseMinor: 745000,
  grossMinor: 60000,
  hostMinor: 12000,
  netMinor: 48000,
  status: "received",
  receivedOn: "2026-11-30",
  adjustmentCount: 1,
});

test("the list shows each record's rule, amounts, status and dates", async () => {
  api = fakeApi(listFakes([commissionListRecord(), received]));
  renderApp("/admin/commission/records");
  expect(await screen.findByRole("link", { name: "BK-1048" })).toBeDefined();
  expect(screen.getByText("$5,980.00")).toBeDefined();
  expect(screen.getAllByText("−$143.52").length).toBeGreaterThan(0);
  expect(screen.getByText("Apr 5, 2027")).toBeDefined();
  expect(screen.getByText("Fixed $600.00")).toBeDefined();
  expect(screen.getByText("Adjusted")).toBeDefined();
  expect(screen.getByText("Nov 30, 2026")).toBeDefined();
});

test("filters in the address go to the API", async () => {
  api = fakeApi(listFakes([]));
  renderApp("/admin/commission/records?status=pending&supplierId=s1&from=2026-06-01&q=coral");
  await screen.findByText("No records match");
  const request = api.requests.find((r) => r.path === "/api/v1/commissions");
  expect(Object.fromEntries(request?.query ?? [])).toMatchObject({
    page: "1",
    status: "pending",
    supplierId: "s1",
    from: "2026-06-01",
    q: "coral",
  });
});

test("an empty list says how to start, and a filtered one offers to clear", async () => {
  api = fakeApi(listFakes([]));
  renderApp("/admin/commission/records");
  expect(await screen.findByText("No commission records yet")).toBeDefined();
  api.restore();
  api = fakeApi(listFakes([]));
  const { router } = renderApp("/admin/commission/records?status=received");
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.searchStr).not.toContain("received"));
});

test("received rows can't be ticked; ticked rows are marked received together", async () => {
  api = fakeApi({
    ...listFakes([commissionListRecord(), atlas, received]),
    "POST /api/v1/commissions/mark-received": () => json({ data: { count: 2 } }),
  });
  renderApp("/admin/commission/records");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Already received" }));
  expect(screen.queryByText("1 selected")).toBeNull();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Select all pending records on this page" }),
  );
  expect(await screen.findByText("2 selected")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Mark received" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("BK-1036 · Atlas Rail & Tours")).toBeDefined();
  // $574.08 + $1,104.00
  expect(within(dialog).getByText("$1,678.08")).toBeDefined();
  fireEvent.change(within(dialog).getByLabelText("Payment reference"), {
    target: { value: "REM-77" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Mark received" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    records: [
      { id: "cm1", version: 1 },
      { id: "cm2", version: 1 },
    ],
    receivedOn: todayInNassau(),
    paymentReference: "REM-77",
  });
  expect(await screen.findByText("2 commission records marked received.")).toBeDefined();
});

test("a batch someone else changed is refused with the bookings to reload", async () => {
  const message =
    "These records were changed by someone else or are already received: BK-1036 · Atlas Rail & Tours. Reload, then try again.";
  api = fakeApi({
    ...listFakes([commissionListRecord(), atlas]),
    "POST /api/v1/commissions/mark-received": () => apiError(409, "RECORDS_CHANGED", message),
  });
  renderApp("/admin/commission/records");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "Select all pending records on this page" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Mark received" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Mark received" }));
  expect(await within(dialog).findByText(message)).toBeDefined();
});

// The add dialog asks for the booking's existing records with ?bookingId=; Harbourline has one.
const recordsWithTaken = (request: FakeRequest) =>
  json(
    listOf(
      request.query.get("bookingId")
        ? [commissionListRecord({ id: "cm9", supplier: { id: "s2", name: "Harbourline Suites" } })]
        : [atlas],
    ),
  );
const addFakes = {
  ...listFakes([]),
  "GET /api/v1/commissions": recordsWithTaken,
  "GET /api/v1/bookings": () => json(listOf([bookingRecord()])),
  "GET /api/v1/bookings/b1/components": () =>
    json({
      data: [
        componentRecord(),
        componentRecord({
          id: "k2",
          supplier: { id: "s2", name: "Harbourline Suites", category: "hotel" },
        }),
      ],
    }),
};

async function pickBookingAndCoral() {
  fireEvent.click(await screen.findByRole("button", { name: "Add commission" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Booking"), { target: { value: "1048" } });
  fireEvent.click(await within(dialog).findByRole("radio", { name: /BK-1048/ }));
  fireEvent.click(await within(dialog).findByRole("radio", { name: "Coral Line Cruises" }));
  return dialog;
}

test("adding commission picks a booking and a free supplier, then previews the rule", async () => {
  api = fakeApi({
    ...addFakes,
    "GET /api/v1/commission-rules/applicable": () => json({ data: commissionRuleRecord() }),
    "POST /api/v1/commissions": () => json({ data: commissionDetailRecord() }, 201),
  });
  renderApp("/admin/commission/records");
  const dialog = await pickBookingAndCoral();
  // The booking's existing records arrive separately, so wait for the mark.
  const taken = (await within(dialog).findByRole("radio", {
    name: "Harbourline Suites (already recorded)",
  })) as HTMLInputElement;
  expect(taken.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText("Eligible base"), {
    target: { value: "5,980.00" },
  });
  expect(await within(dialog).findByText("$717.60")).toBeDefined();
  expect(within(dialog).getByText(/12%, host share 20% to Horizon Travel Network/)).toBeDefined();
  fireEvent.click(within(dialog).getByRole("button", { name: "Add commission" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    bookingId: "b1",
    supplierId: "s1",
    baseMinor: 598000,
    expectedOn: null,
  });
  expect(
    await screen.findByText("Commission recorded for BK-1048 · Coral Line Cruises."),
  ).toBeDefined();
});

test("a supplier with no rule says so and links to the rules", async () => {
  api = fakeApi({
    ...addFakes,
    "GET /api/v1/commission-rules/applicable": () =>
      apiError(
        404,
        "NO_RULE",
        "No commission rule applies to this supplier. Add one in Commission rules.",
      ),
  });
  renderApp("/admin/commission/records");
  const dialog = await pickBookingAndCoral();
  expect(
    await within(dialog).findByText("No commission rule applies to this supplier."),
  ).toBeDefined();
  expect(
    within(dialog).getByRole("link", { name: "Add one in Commission rules" }).getAttribute("href"),
  ).toBe("/admin/commission/rules");
});

test("export downloads the filtered file, and a refused export says why", async () => {
  const click = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  let refuse = false;
  api = fakeApi({
    ...listFakes([commissionListRecord()]),
    "GET /api/v1/commissions/export": () =>
      refuse
        ? apiError(422, "TOO_MANY_ROWS", "Too many rows to export. Narrow the dates.")
        : new Response('\uFEFF"Booking"\r\n', {
            headers: { "content-type": "text/csv; charset=utf-8" },
          }),
  });
  renderApp("/admin/commission/records?status=pending");
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  expect(
    api.requests.find((r) => r.path === "/api/v1/commissions/export")?.query.get("status"),
  ).toBe("pending");
  refuse = true;
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  expect(await screen.findByText("Too many rows to export. Narrow the dates.")).toBeDefined();
  click.mockRestore();
});
