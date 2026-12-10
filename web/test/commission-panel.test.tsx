import { afterEach, expect, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import { type FakeRequest, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import {
  bookingRecord,
  commissionListRecord,
  commissionRuleRecord,
  commissionSummaryRecord,
  componentRecord,
  listOf,
  supplierRecord,
} from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };

const bookingFakes = (records: object[], booking: Record<string, unknown> = {}) => ({
  ...session,
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(booking) }),
  "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
  "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
  "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
  "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
  "GET /api/v1/commissions": () => json(listOf(records)),
});
const openPanel = () => screen.findByRole("region", { name: "Commission" });

test("a booking without commission says so, marked internal, and offers to add it", async () => {
  api = fakeApi(bookingFakes([]));
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("No commission recorded for this booking.")).toBeDefined();
  expect(within(panel).getByText("Internal")).toBeDefined();
  expect(await within(panel).findByRole("button", { name: "Add commission" })).toBeDefined();
  expect(api.requests.find((r) => r.path === "/api/v1/commissions")?.query.get("bookingId")).toBe(
    "b1",
  );
});

test("one record shows its rule, amounts and status, with a link to the record", async () => {
  api = fakeApi(bookingFakes([commissionListRecord()]));
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("12% of $5,980.00")).toBeDefined();
  expect(within(panel).getByText("−$143.52")).toBeDefined();
  expect(within(panel).getByText("$574.08")).toBeDefined();
  expect(within(panel).getByText("Pending")).toBeDefined();
  expect(
    within(panel)
      .getByRole("link", { name: "Open record for Coral Line Cruises" })
      .getAttribute("href"),
  ).toMatch(/^\/admin\/commission\/records\?.*record=cm1/);
  // The booking's only supplier has a record, so there is nothing left to add.
  expect(within(panel).queryByRole("button", { name: "Add commission" })).toBeNull();
  expect(within(panel).queryByText("Total net to Ka'Mello")).toBeNull();
});

test("two suppliers' records add up to a total net line", async () => {
  api = fakeApi(
    bookingFakes([
      commissionListRecord(),
      commissionListRecord({
        id: "cm2",
        supplier: { id: "s2", name: "Harbourline Suites" },
        baseMinor: 124000,
        grossMinor: 9000,
        hostMinor: 1800,
        netMinor: 7200,
      }),
    ]),
  );
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("Total net to Ka'Mello")).toBeDefined();
  // $574.08 + $72.00
  expect(within(panel).getByText("$646.08")).toBeDefined();
});

test("an archived booking shows its commission but no Add button", async () => {
  api = fakeApi(bookingFakes([], { archivedAt: "2026-12-08T16:00:00.000Z" }));
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("No commission recorded for this booking.")).toBeDefined();
  expect(within(panel).queryByRole("button", { name: "Add commission" })).toBeNull();
});

const supplierFakes = (own: object[], defaults: object[]) => ({
  ...session,
  "GET /api/v1/suppliers/s1": () => json({ data: supplierRecord() }),
  "GET /api/v1/suppliers/s1/bookings": () => json(listOf([])),
  "GET /api/v1/commission-rules": (request: FakeRequest) =>
    json(listOf(request.query.get("level") === "default" ? defaults : own)),
  "GET /api/v1/commissions/summary": () => json({ data: commissionSummaryRecord() }),
});
const openCard = () => screen.findByRole("region", { name: "Commission rules" });

test("the supplier card shows its own rule, its booking overrides and pending net", async () => {
  api = fakeApi(
    supplierFakes(
      [
        commissionRuleRecord(),
        commissionRuleRecord({
          id: "rule2",
          level: "booking",
          booking: { id: "b2", reference: "BK-1044" },
          terms: {
            ...commissionRuleRecord().terms,
            commissionType: "fixed",
            rateBps: null,
            fixedMinor: 60000,
          },
        }),
      ],
      [],
    ),
  );
  renderApp("/admin/suppliers/s1");
  const card = await openCard();
  expect(
    await within(card).findByText("12%, host share 20% to Horizon Travel Network"),
  ).toBeDefined();
  expect(
    within(card).getByRole("link", { name: "BK-1044: Fixed $600.00" }).getAttribute("href"),
  ).toMatch(/rule=rule2/);
  expect(within(card).getByText("$360.00")).toBeDefined();
  expect(
    within(card).getByRole("link", { name: "Edit in Commission rules" }).getAttribute("href"),
  ).toMatch(/rule=rule1/);
  expect(
    api.requests.find((r) => r.path === "/api/v1/commissions/summary")?.query.get("supplierId"),
  ).toBe("s1");
});

test("a supplier without a rule of its own says which rule applies, or that none does", async () => {
  const defaultRule = commissionRuleRecord({
    id: "rule0",
    level: "default",
    supplier: null,
    terms: { ...commissionRuleRecord().terms, rateBps: 1000 },
    hostAgency: null,
  });
  api = fakeApi(supplierFakes([], [defaultRule]));
  renderApp("/admin/suppliers/s1");
  const card = await openCard();
  expect(await within(card).findByText("Uses the default rule: 10%, host share 20%")).toBeDefined();
  expect(within(card).getByText("None")).toBeDefined();
  api.restore();

  api = fakeApi(supplierFakes([], []));
  renderApp("/admin/suppliers/s1");
  expect(await screen.findByText("No rule applies")).toBeDefined();
});
