import { afterEach, expect, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { dayLegRecord, transportSummaryRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const SUMMARY = "GET /api/v1/transport/summary";
const show = (overrides: Record<string, unknown> = {}) => {
  api = fakeApi({
    ...session,
    [SUMMARY]: () => json({ data: transportSummaryRecord(overrides) }),
  });
  return renderApp("/admin/transport");
};
const region = (name: string) => screen.findByRole("region", { name });

test("the four figures each say what is behind them", async () => {
  show();
  expect(await screen.findByRole("heading", { name: "Transportation" })).toBeDefined();
  expect(screen.getByText("1 new today, 1 quote waiting")).toBeDefined();
  expect(
    screen.getByRole("link", { name: "Sophie Laurent, Dec 9, 2026" }).getAttribute("href"),
  ).toBe("/admin/transport/bookings/t9");
  expect(screen.getByRole("link", { name: "1 without a driver" }).getAttribute("href")).toBe(
    "/admin/transport/assignment?date=2026-12-18",
  );
  expect(screen.getByText("Estimated profit, November")).toBeDefined();
  expect(screen.getByText("$1,660.00")).toBeDefined();
  expect(screen.getByText("36% of client charges")).toBeDefined();
});

test("profit that still misses driver pay says so and links to the trip", async () => {
  const { lastMonth } = transportSummaryRecord();
  show({ lastMonth: { ...lastMonth, missingPay: 2, firstMissingId: "t7" } });
  const link = await screen.findByRole("link", { name: "2 trips have no driver pay yet" });
  expect(link.getAttribute("href")).toBe("/admin/transport/bookings/t7/costs");
});

test("the funnel names the biggest drop and doesn't claim that nobody paid", async () => {
  show();
  const funnel = await region("From request to completed trip");
  expect(
    within(funnel).getByText(
      "45% of requests end as completed trips. The biggest drop is quoted to accepted (14 lost). Last 90 days.",
    ),
  ).toBeDefined();
  const steps = within(funnel)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
  expect(steps).toEqual([
    "Requests64",
    "Quoted5180% of requests",
    "Accepted3773% of quoted",
    "Paid—Counts start with online payments",
    "Completed2978% of accepted",
  ]);
});

test("the pickup grid has every slot and names the busiest", async () => {
  show();
  const card = await region("When pickups happen");
  expect(
    within(card).getByText("Saturday 11:00 to 14:00 is the busiest window. Last 90 days."),
  ).toBeDefined();
  const saturday = within(card).getByRole("row", { name: /^Sat/ });
  expect(
    within(saturday)
      .getAllByRole("cell")
      .map((cell) => cell.textContent),
  ).toEqual(["2", "5", "9", "7", "2", "1", "0"]);
  expect(within(card).getByRole("columnheader", { name: "23–5" })).toBeDefined();
});

test("the weekly numbers are in a table too, a loss included", async () => {
  show();
  const card = await region("Weekly transport revenue");
  // All eight weeks: $2,030.00 of profit on $6,430.00 of charges.
  expect(
    within(card).getByText(
      "Estimated profit is 32% of client charges over these weeks. The week of Nov 30 is to date.",
    ),
  ).toBeDefined();
  const loss = within(card).getByRole("row", { name: /^Nov 23/ });
  expect(
    within(loss)
      .getAllByRole("cell")
      .map((cell) => cell.textContent),
  ).toEqual(["$500.00", "$600.00", "$10.00", "−$110.00"]);
});

test("weeks with trips that miss driver pay say their profit will drop", async () => {
  const { weeks } = transportSummaryRecord();
  show({ weeks: weeks.map((week, index) => ({ ...week, missingPay: index > 5 ? 1 : 0 })) });
  const card = await region("Weekly transport revenue");
  expect(
    within(card).getByText("2 trips have no driver pay yet, so this profit will drop."),
  ).toBeDefined();
});

test("the next legs show who has a driver, and link to that day", async () => {
  show();
  const card = await region("Next legs, Fri, Dec 18");
  expect(within(card).getByText("Dion Clarke")).toBeDefined();
  expect(within(card).getByText("Unassigned")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Assign" }).getAttribute("href")).toBe(
    "/admin/transport/assignment?date=2026-12-18",
  );
});

test("more than four legs are counted, not listed", async () => {
  const legs = Array.from({ length: 6 }, (_, i) =>
    dayLegRecord({ id: `l${i}`, guestName: `Guest ${i}` }),
  );
  show({ nextDay: { date: "2026-12-18", legs } });
  const card = await region("Next legs, Fri, Dec 18");
  expect(within(card).getByText("2 more")).toBeDefined();
  expect(within(card).queryByText("Guest 4")).toBeNull();
});

test("cards with nothing to show say so", async () => {
  const empty = [0, 0, 0, 0, 0, 0, 0];
  const { weeks } = transportSummaryRecord();
  show({
    awaitingPayment: { count: 0, next: null },
    upcomingLegs: { count: 0, withoutDriver: 0, firstWithoutDriverOn: null },
    lastMonth: {
      month: "2026-11",
      trips: 0,
      chargeMinor: 0,
      profitMinor: 0,
      missingPay: 0,
      firstMissingId: null,
    },
    funnel: { requests: 0, quoted: 0, accepted: 0, completed: 0 },
    pickups: Array.from({ length: 7 }, () => empty),
    weeks: weeks.map((week) => ({
      weekStart: week.weekStart,
      chargeMinor: 0,
      driverPayableMinor: 0,
      expensesMinor: 0,
      profitMinor: 0,
      missingPay: 0,
    })),
    nextDay: null,
  });
  expect(await screen.findByText("No requests in the last 90 days.")).toBeDefined();
  expect(screen.getByText("No pickups in the last 90 days.")).toBeDefined();
  expect(screen.getByText("No trips in these eight weeks.")).toBeDefined();
  expect(screen.getByText("No legs ahead. Accepted quotes add them.")).toBeDefined();
  expect(screen.getByText("No trips in November")).toBeDefined();
});

test("a new agency sees where requests come from", async () => {
  show({ hasAnyRequests: false });
  expect(await screen.findByText("No transport activity yet")).toBeDefined();
  expect(screen.getByRole("button", { name: "Copy public form link" })).toBeDefined();
});

test("a failed load offers a retry", async () => {
  api = fakeApi({
    ...session,
    [SUMMARY]: () => apiError(400, "BAD_REQUEST", "That didn't work."),
  });
  renderApp("/admin/transport");
  expect(await screen.findByText("Transport figures didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});
