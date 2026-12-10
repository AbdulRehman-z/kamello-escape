import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  apiError,
  type FakeRequest,
  fakeApi,
  json,
  noContent,
  renderApp,
  signedInAs,
  staffUser,
} from "./app";
import { commissionRuleRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const defaultRule = commissionRuleRecord({
  id: "rule0",
  level: "default",
  supplier: null,
  terms: { ...commissionRuleRecord().terms, rateBps: 1000 },
  hostAgency: null,
});
const coral = commissionRuleRecord();
const override = commissionRuleRecord({
  id: "rule2",
  level: "booking",
  supplier: { id: "s2", name: "Azure Bay Resort" },
  booking: { id: "b2", reference: "BK-1044" },
  terms: {
    ...commissionRuleRecord().terms,
    commissionType: "fixed",
    rateBps: null,
    fixedMinor: 60000,
  },
});
const horizon = supplierRecord({
  id: "h1",
  name: "Horizon Travel Network",
  category: "host_agency",
});

// The list answers filtered lookups (level and supplier) with just Coral's rule.
const rulesList = (request: FakeRequest) =>
  json(
    listOf(request.query.get("level") === "supplier" ? [coral] : [defaultRule, coral, override]),
  );
const fakes = {
  ...session,
  "GET /api/v1/commission-rules": rulesList,
  "GET /api/v1/suppliers": () => json(listOf([horizon])),
  "GET /api/v1/commission-rules/rule1": () => json({ data: coral }),
  "GET /api/v1/commission-rules/rule2": () => json({ data: override }),
};

test("the table lists the default, supplier rules and booking overrides", async () => {
  api = fakeApi(fakes);
  renderApp("/admin/commission/rules");
  const table = await screen.findByRole("region", { name: "Rules" });
  expect(await within(table).findByRole("link", { name: "All suppliers (default)" })).toBeDefined();
  expect(
    within(table).getByRole("link", { name: "BK-1044 · Azure Bay Resort (booking override)" }),
  ).toBeDefined();
  expect(within(table).getByText("Fixed amount")).toBeDefined();
  expect(within(table).getByText("$600.00")).toBeDefined();
  expect(within(table).getByText("10%")).toBeDefined();
});

test("choosing a rule opens its editor, and the preview follows typing", async () => {
  api = fakeApi(fakes);
  const { router } = renderApp("/admin/commission/rules");
  fireEvent.click(await screen.findByRole("link", { name: "Coral Line Cruises" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ rule: "rule1" }));
  const editor = await screen.findByRole("region", { name: "Coral Line Cruises" });
  expect(
    within(editor).getByText(
      "Changes apply to new commission records only. Existing ones keep their rule.",
    ),
  ).toBeDefined();
  fireEvent.change(within(editor).getByLabelText("Preview with a base amount"), {
    target: { value: "5,980.00" },
  });
  expect(within(editor).getByText("$717.60")).toBeDefined();
  expect(within(editor).getByText("−$143.52")).toBeDefined();
  expect(within(editor).getByText("$574.08")).toBeDefined();
  fireEvent.change(within(editor).getByLabelText("Rate (%)"), { target: { value: "10" } });
  expect(within(editor).getByText("$598.00")).toBeDefined();
});

test("saving sends the terms in basis points with the version", async () => {
  api = fakeApi({
    ...fakes,
    "PATCH /api/v1/commission-rules/rule1": () => json({ data: { ...coral, version: 2 } }),
  });
  renderApp("/admin/commission/rules?rule=rule1");
  const editor = await screen.findByRole("region", { name: "Coral Line Cruises" });
  fireEvent.change(within(editor).getByLabelText("Rate (%)"), { target: { value: "12.5" } });
  fireEvent.click(within(editor).getByRole("button", { name: "Save rule" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    commissionType: "percentage",
    rateBps: 1250,
    fixedMinor: null,
    hostShareType: "percentage",
    hostShareBps: 2000,
    hostShareMinor: null,
    hostAgencyId: "h1",
    version: 1,
  });
  expect(
    await screen.findByText("Rule saved. It applies to new commission records."),
  ).toBeDefined();
});

test("a rate over 100% is caught without a request", async () => {
  api = fakeApi(fakes);
  renderApp("/admin/commission/rules?rule=rule1");
  const editor = await screen.findByRole("region", { name: "Coral Line Cruises" });
  fireEvent.change(within(editor).getByLabelText("Rate (%)"), { target: { value: "120" } });
  fireEvent.click(within(editor).getByRole("button", { name: "Save rule" }));
  expect(
    await within(editor).findByText("Enter a rate from 0% to 100%, like 12 or 12.5."),
  ).toBeDefined();
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);
});

test("archiving asks first and says what the booking falls back to", async () => {
  api = fakeApi({ ...fakes, "POST /api/v1/commission-rules/rule2/archive": () => noContent() });
  const { router } = renderApp("/admin/commission/rules?rule=rule2");
  const editor = await screen.findByRole("region", {
    name: "BK-1044 · Azure Bay Resort (booking override)",
  });
  fireEvent.click(within(editor).getByRole("button", { name: "Archive rule" }));
  const confirm = await screen.findByRole("alertdialog");
  expect(
    within(confirm).getByText(/This booking goes back to its supplier's rule\./),
  ).toBeDefined();
  fireEvent.click(within(confirm).getByRole("button", { name: "Archive rule" }));
  expect(await screen.findByText("Rule archived.")).toBeDefined();
  expect(api.requests.some((r) => r.path === "/api/v1/commission-rules/rule2/archive")).toBe(true);
  await waitFor(() => expect(router.state.location.searchStr).not.toContain("rule="));
});

test("adding a rule that already exists offers to edit it instead", async () => {
  api = fakeApi({
    ...fakes,
    "GET /api/v1/suppliers/options": () =>
      json({ data: [{ id: "s1", name: "Coral Line Cruises", category: "cruise_line" }] }),
    "POST /api/v1/commission-rules": () =>
      apiError(409, "RULE_EXISTS", "There is already a rule for this. Edit it instead."),
  });
  const { router } = renderApp("/admin/commission/rules");
  fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Supplier"), { target: { value: "coral" } });
  fireEvent.click(await within(dialog).findByRole("radio", { name: /Coral Line Cruises/ }));
  fireEvent.change(within(dialog).getByLabelText("Rate (%)"), { target: { value: "12" } });
  fireEvent.change(within(dialog).getByLabelText("Host share (%)"), { target: { value: "20" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Add rule" }));
  expect(
    await within(dialog).findByText("Coral Line Cruises already has a rule. Edit it instead."),
  ).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    commissionType: "percentage",
    rateBps: 1200,
    fixedMinor: null,
    hostShareType: "percentage",
    hostShareBps: 2000,
    hostShareMinor: null,
    hostAgencyId: null,
    level: "supplier",
    supplierId: "s1",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Edit it instead" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ rule: "rule1" }));
});

test("no rules explains what to add first; a failed load offers a retry", async () => {
  api = fakeApi({ ...session, "GET /api/v1/commission-rules": () => json(listOf([])) });
  renderApp("/admin/commission/rules");
  expect(await screen.findByText("No commission rules yet")).toBeDefined();
  api.restore();
  api = fakeApi({
    ...session,
    "GET /api/v1/commission-rules": () => apiError(400, "BAD_REQUEST", "That didn't work."),
  });
  renderApp("/admin/commission/rules");
  expect(await screen.findByText("Rules didn't load")).toBeDefined();
});
