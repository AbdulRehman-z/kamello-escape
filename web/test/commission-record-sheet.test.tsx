import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { todayInNassau } from "@/lib/format";
import { apiError, fakeApi, json, pickDate, renderApp, signedInAs, staffUser } from "./app";
import { commissionDetailRecord, commissionListRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fakes = (detail = commissionDetailRecord()) => ({
  "GET /api/v1/auth/session": signedInAs(staffUser),
  "GET /api/v1/commissions": () => json(listOf([commissionListRecord()])),
  "GET /api/v1/suppliers": () => json(listOf([])),
  "GET /api/v1/commissions/cm1": () => json({ data: detail }),
});
const page = "/admin/commission/records?record=cm1";
const openSheet = () => screen.findByRole("dialog", { name: "BK-1048 · Coral Line Cruises" });

test("the sheet opens from the address with original and current values and the history", async () => {
  api = fakeApi(
    fakes(
      commissionDetailRecord({
        grossMinor: 66760,
        hostMinor: 13352,
        netMinor: 53408,
        adjustmentCount: 1,
        version: 2,
        adjustments: [
          {
            id: "a1",
            grossDeltaMinor: -5000,
            hostDeltaMinor: -1000,
            netDeltaMinor: -4000,
            currency: "USD",
            reason: "Supplier promotion reduced commission",
            actorName: "Simone Knowles",
            createdAt: "2026-12-09T15:00:00.000Z",
          },
        ],
      }),
    ),
  );
  renderApp(page);
  const sheet = await openSheet();
  const amounts = within(sheet).getByRole("table", { name: "Amounts" });
  expect(within(amounts).getByText("$717.60")).toBeDefined();
  expect(within(amounts).getByText("$667.60")).toBeDefined();
  expect(within(amounts).getByText("$534.08")).toBeDefined();
  expect(within(sheet).getByText("Supplier promotion reduced commission")).toBeDefined();
  expect(within(sheet).getByText(/Simone Knowles/)).toBeDefined();
  expect(within(sheet).getByText("−$50.00 gross")).toBeDefined();
  expect(
    within(sheet).getByRole("link", { name: "Open booking BK-1048" }).getAttribute("href"),
  ).toBe("/admin/bookings/b1");
});

test("marking one record received sends its id and version", async () => {
  api = fakeApi({
    ...fakes(),
    "POST /api/v1/commissions/mark-received": () => json({ data: { count: 1 } }),
  });
  renderApp(page);
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole("button", { name: "Mark received" }));
  const form = await screen.findByRole("dialog", { name: "Mark commission received" });
  fireEvent.change(within(form).getByLabelText("Payment reference"), {
    target: { value: "CL-REM-2291" },
  });
  fireEvent.click(within(form).getByRole("button", { name: "Mark received" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    records: [{ id: "cm1", version: 1 }],
    receivedOn: todayInNassau(),
    paymentReference: "CL-REM-2291",
  });
  expect(await screen.findByText("Commission marked received.")).toBeDefined();
});

test("undo received asks first, then puts the record back to pending", async () => {
  api = fakeApi({
    ...fakes(
      commissionDetailRecord({
        status: "received",
        receivedOn: "2026-12-01",
        paymentReference: "CL-REM-2291",
        version: 2,
      }),
    ),
    "PATCH /api/v1/commissions/cm1": () => json({ data: commissionDetailRecord({ version: 3 }) }),
  });
  renderApp(page);
  const sheet = await openSheet();
  expect(within(sheet).getByText("CL-REM-2291")).toBeDefined();
  fireEvent.click(within(sheet).getByRole("button", { name: "Undo received" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Undo received" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    status: "pending",
    version: 2,
  });
  expect(await screen.findByText("Marked as pending again.")).toBeDefined();
});

test("picking an expected date saves it at once", async () => {
  api = fakeApi({
    ...fakes(),
    "PATCH /api/v1/commissions/cm1": () =>
      json({ data: commissionDetailRecord({ expectedOn: "2027-04-20", version: 2 }) }),
  });
  renderApp(page);
  await openSheet();
  await pickDate("Expected payment", "2027-04-20");
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    expectedOn: "2027-04-20",
    version: 1,
  });
  expect(await screen.findByText("Expected date saved.")).toBeDefined();
});

test("the adjustment preview follows the host share, and a double click saves once", async () => {
  api = fakeApi({
    ...fakes(),
    "POST /api/v1/commissions/cm1/adjustments": () =>
      json({ data: commissionDetailRecord({ netMinor: 53408, version: 2 }) }, 201),
  });
  renderApp(page);
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole("button", { name: "Add adjustment" }));
  const form = await screen.findByRole("dialog", { name: "Add a commission adjustment" });
  fireEvent.change(within(form).getByLabelText("Gross change"), {
    target: { value: "-50.00" },
  });
  // 20% host share: the host share falls by $10.00 and the net by $40.00.
  expect(within(form).getByText("−$10.00")).toBeDefined();
  expect(within(form).getByText("−$40.00")).toBeDefined();
  expect(within(form).getByText("$534.08")).toBeDefined();
  fireEvent.change(within(form).getByLabelText("Reason"), {
    target: { value: "Supplier promotion reduced commission" },
  });
  const submit = within(form).getByRole("button", { name: "Add adjustment" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(await screen.findByText("Adjustment added. Net commission is now $534.08.")).toBeDefined();
  expect(api.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    grossDeltaMinor: -5000,
    reason: "Supplier promotion reduced commission",
    version: 1,
  });
});

test("an adjustment without a reason or a change is caught without a request", async () => {
  api = fakeApi(fakes());
  renderApp(page);
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole("button", { name: "Add adjustment" }));
  const form = await screen.findByRole("dialog", { name: "Add a commission adjustment" });
  fireEvent.click(within(form).getByRole("button", { name: "Add adjustment" }));
  expect(
    await within(form).findByText(
      "Enter the change in dollars, like -120.00 to reduce the commission.",
    ),
  ).toBeDefined();
  expect(within(form).getByText("Give a reason for the adjustment.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("a missing record says so", async () => {
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/commissions/cm1": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp(page);
  expect(await screen.findByText("We couldn't find this record")).toBeDefined();
});
