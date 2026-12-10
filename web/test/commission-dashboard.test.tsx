import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { sixMonthsStart, todayInNassau } from "@/lib/format";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { commissionSummaryRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fakes = (summary: object = commissionSummaryRecord()) => ({
  "GET /api/v1/auth/session": signedInAs(staffUser),
  "GET /api/v1/commissions/summary": () => json({ data: summary }),
  "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
});
const zeros = {
  grossMinor: 0,
  hostMinor: 0,
  netMinor: 0,
  netReceivedMinor: 0,
  netPendingMinor: 0,
  pendingBookings: 0,
  recordCount: 0,
};

test("the dashboard shows the four figures, the months, trip types and pending suppliers", async () => {
  api = fakeApi(fakes());
  renderApp("/admin/commission");
  expect(await screen.findByText("+22% vs previous period")).toBeDefined();
  // Figures show rounded; the exact amount is there for screen readers.
  expect(screen.getByText("$950.00")).toBeDefined();
  expect(screen.getByText("20% to Horizon Travel Network")).toBeDefined();
  expect(screen.getByText("$400.00 received")).toBeDefined();
  expect(screen.getByText("$360.00")).toBeDefined();
  expect(screen.getByText("2 bookings awaiting supplier payment")).toBeDefined();

  const months = screen.getByRole("table", { name: "Commission by month" });
  expect(within(months).getByText("June 2026")).toBeDefined();
  expect(within(months).getByText("$640.00")).toBeDefined();
  expect(screen.getByText("Net commission peaked in Jun at $640.")).toBeDefined();

  const types = screen.getByRole("region", { name: "Net commission by trip type" });
  expect(within(types).getByText("Cruise bookings earn the most net commission.")).toBeDefined();
  expect(within(types).getByText("53%")).toBeDefined();

  const pending = screen.getByRole("region", { name: "Pending net commission by supplier" });
  expect(within(pending).getByText("Azure Bay Resort")).toBeDefined();
  expect(
    within(pending).getByRole("link", { name: "All commission" }).getAttribute("href"),
  ).toContain("status=pending");

  const request = api.requests.find((r) => r.path === "/api/v1/commissions/summary");
  expect(request?.query.get("from")).toBe(sixMonthsStart(todayInNassau()));
  expect(request?.query.get("to")).toBe(todayInNassau());
});

test("an empty prior period and mixed host agencies read plainly", async () => {
  api = fakeApi(
    fakes(
      commissionSummaryRecord({
        previous: { from: "2026-04-01", to: "2026-05-31", totals: zeros },
        hostAgency: null,
      }),
    ),
  );
  renderApp("/admin/commission");
  expect(await screen.findByText("No earlier commission")).toBeDefined();
  expect(screen.getByText("20% of gross")).toBeDefined();
});

test("nothing recorded yet points to the records; empty dates offer to clear", async () => {
  const empty = {
    totals: zeros,
    months: [],
    tripTypes: [],
    pendingBySupplier: [],
    hostAgency: null,
    previous: null,
  };
  api = fakeApi(fakes(commissionSummaryRecord({ ...empty, hasAnyRecords: false })));
  renderApp("/admin/commission");
  expect(await screen.findByText("No commission recorded yet")).toBeDefined();
  expect(screen.getByRole("link", { name: "Go to commission records" }).getAttribute("href")).toBe(
    "/admin/commission/records",
  );
  api.restore();

  api = fakeApi(fakes(commissionSummaryRecord(empty)));
  const { router } = renderApp("/admin/commission?from=2025-01-01&to=2025-03-31");
  expect(await screen.findByText("No commission in these dates")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.searchStr).toBe(""));
});

test("a failed load offers a retry", async () => {
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/commissions/summary": () => apiError(400, "BAD_REQUEST", "That didn't work."),
  });
  renderApp("/admin/commission");
  expect(await screen.findByText("Commission figures didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});

test("export downloads with the dashboard's dates and supplier", async () => {
  const click = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/commissions/export": () =>
      new Response("\uFEFF", { headers: { "content-type": "text/csv; charset=utf-8" } }),
  });
  renderApp("/admin/commission?from=2026-06-01&to=2026-07-31&supplierId=s1");
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  const request = api.requests.find((r) => r.path === "/api/v1/commissions/export");
  expect(Object.fromEntries(request?.query ?? [])).toEqual({
    from: "2026-06-01",
    to: "2026-07-31",
    supplierId: "s1",
  });
  click.mockRestore();
});

test("the sidebar and the page links move between the commission pages", async () => {
  api = fakeApi(fakes());
  renderApp("/admin/commission");
  expect((await screen.findByRole("link", { name: "Commission" })).getAttribute("href")).toBe(
    "/admin/commission",
  );
  const nav = screen.getByRole("navigation", { name: "Commission pages" });
  expect(within(nav).getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe(
    "page",
  );
  expect(within(nav).getByRole("link", { name: "Records" }).getAttribute("href")).toBe(
    "/admin/commission/records",
  );
  expect(within(nav).getByRole("link", { name: "Rules" }).getAttribute("href")).toBe(
    "/admin/commission/rules",
  );
});
