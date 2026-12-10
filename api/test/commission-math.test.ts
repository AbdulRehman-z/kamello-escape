import { expect, test } from "bun:test";
import {
  adjustmentAmounts,
  commissionAmounts,
  type RuleTerms,
  shareOf,
} from "../src/commission/math";
import { addDays, daysBetween, nassauDateOf } from "../src/dates";

const percent = (rateBps: number, hostShareBps: number): RuleTerms => ({
  commissionType: "percentage",
  rateBps,
  fixedMinor: null,
  hostShareType: "percentage",
  hostShareBps,
  hostShareMinor: null,
});

// The spec's examples table (spec, "Arithmetic").
test.each([
  ["design p.36", 598000, percent(1200, 2000), [71760, 14352, 57408]],
  ["Handover §4", 500000, percent(1000, 2000), [50000, 10000, 40000]],
  [
    "fixed $600 (data.js line 118)",
    745000,
    { ...percent(1000, 2000), commissionType: "fixed", rateBps: null, fixedMinor: 60000 },
    [60000, 12000, 48000],
  ],
  [
    "fixed host share",
    598000,
    { ...percent(1200, 0), hostShareType: "fixed", hostShareBps: null, hostShareMinor: 10000 },
    [71760, 10000, 61760],
  ],
  ["half a cent rounds up", 5, percent(1000, 2000), [1, 0, 1]],
] as const)("%s", (_, base, terms, [gross, host, net]) => {
  expect(commissionAmounts(base, terms)).toEqual({
    grossMinor: gross,
    hostMinor: host,
    netMinor: net,
  });
});

test("halves round away from zero in both directions, never to -0", () => {
  expect(shareOf(5, 1000)).toBe(1);
  expect(shareOf(-5, 1000)).toBe(-1);
  expect(shareOf(4, 1000)).toBe(0);
  expect(Object.is(shareOf(-4, 1000), 0)).toBe(true);
  expect(shareOf(-71760, 2000)).toBe(-14352);
});

test("the largest base at 100% stays exact", () => {
  expect(shareOf(100_000_000_000, 10_000)).toBe(100_000_000_000);
});

test("a full reversal ends at zero for gross, host and net", () => {
  // 5 cents at 10% is 0.5 cents, rounded up to 1; the 50% host share of 1 is 0.5, also 1.
  const original = commissionAmounts(5, percent(1000, 5000));
  expect(original).toEqual({ grossMinor: 1, hostMinor: 1, netMinor: 0 });
  const reversal = adjustmentAmounts(-original.grossMinor, percent(1000, 5000), original);
  expect(original.grossMinor + reversal.grossMinor).toBe(0);
  expect(original.hostMinor + reversal.hostMinor).toBe(0);
  expect(original.netMinor + reversal.netMinor).toBe(0);
});

test("a fixed host share stays fixed, but never above the gross", () => {
  const terms: RuleTerms = {
    ...percent(1200, 0),
    hostShareType: "fixed",
    hostShareBps: null,
    hostShareMinor: 10000,
  };
  const current = { grossMinor: 71760, hostMinor: 10000 };
  expect(adjustmentAmounts(5000, terms, current)).toEqual({
    grossMinor: 5000,
    hostMinor: 0,
    netMinor: 5000,
  });
  expect(adjustmentAmounts(-65000, terms, current)).toEqual({
    grossMinor: -65000,
    hostMinor: -3240,
    netMinor: -61760,
  });
  expect(adjustmentAmounts(-71760, terms, current)).toEqual({
    grossMinor: -71760,
    hostMinor: -10000,
    netMinor: -61760,
  });
});

test("a percentage host share follows the gross change", () => {
  expect(
    adjustmentAmounts(-5000, percent(1200, 2000), { grossMinor: 71760, hostMinor: 14352 }),
  ).toEqual({ grossMinor: -5000, hostMinor: -1000, netMinor: -4000 });
});

test("calendar helpers count whole Nassau days", () => {
  expect(addDays("2026-06-01", -61)).toBe("2026-04-01");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(daysBetween("2026-06-01", "2026-07-31")).toBe(60);
  // 03:30 UTC on 1 July is 23:30 on 30 June in Nassau (UTC-4 in summer).
  expect(nassauDateOf(new Date("2026-07-01T03:30:00Z"))).toBe("2026-06-30");
});
