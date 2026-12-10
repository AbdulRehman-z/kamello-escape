import { expect, test } from "bun:test";
import {
  appliesToText,
  hostShareText,
  percentText,
  rateText,
  ruleSummary,
  ruleText,
} from "@/features/commission/labels";
import {
  adjustmentAmounts,
  commissionAmounts,
  parsePercent,
  shareOf,
} from "@/features/commission/math";
import type { RuleTerms } from "@/features/commission/queries";
import { sixMonthsStart } from "@/lib/format";
import { commissionRuleRecord } from "./fixtures";

const percent = (rateBps: number, hostShareBps: number): RuleTerms => ({
  commissionType: "percentage",
  rateBps,
  fixedMinor: null,
  hostShareType: "percentage",
  hostShareBps,
  hostShareMinor: null,
});
const fixedHost = (rateBps: number, hostShareMinor: number): RuleTerms => ({
  ...percent(rateBps, 0),
  hostShareType: "fixed",
  hostShareBps: null,
  hostShareMinor,
});

// The same examples as the API's tests (spec, "Arithmetic").
test("the preview arithmetic matches the spec's examples", () => {
  expect(commissionAmounts(598000, percent(1200, 2000))).toEqual({
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
  });
  expect(commissionAmounts(500000, percent(1000, 2000))).toEqual({
    grossMinor: 50000,
    hostMinor: 10000,
    netMinor: 40000,
  });
  expect(
    commissionAmounts(745000, {
      ...percent(1000, 2000),
      commissionType: "fixed",
      rateBps: null,
      fixedMinor: 60000,
    }),
  ).toEqual({ grossMinor: 60000, hostMinor: 12000, netMinor: 48000 });
  expect(commissionAmounts(598000, fixedHost(1200, 10000))).toEqual({
    grossMinor: 71760,
    hostMinor: 10000,
    netMinor: 61760,
  });
  expect(commissionAmounts(5, percent(1000, 2000))).toEqual({
    grossMinor: 1,
    hostMinor: 0,
    netMinor: 1,
  });
});

test("halves round away from zero, and missing terms give no numbers", () => {
  expect(shareOf(5, 1000)).toBe(1);
  expect(shareOf(-5, 1000)).toBe(-1);
  expect(Object.is(shareOf(-4, 1000), 0)).toBe(true);
  expect(commissionAmounts(598000, { ...percent(1200, 2000), rateBps: null })).toBeNull();
});

test("adjustments follow the record's host share", () => {
  const current = { grossMinor: 71760, hostMinor: 14352 };
  expect(adjustmentAmounts(-5000, percent(1200, 2000), current)).toEqual({
    grossMinor: -5000,
    hostMinor: -1000,
    netMinor: -4000,
  });
  expect(
    adjustmentAmounts(-71760, fixedHost(1200, 10000), { grossMinor: 71760, hostMinor: 10000 }),
  ).toEqual({ grossMinor: -71760, hostMinor: -10000, netMinor: -61760 });
});

test("percent text is read and written in basis points", () => {
  expect(parsePercent("12")).toBe(1200);
  expect(parsePercent(" 12.5% ")).toBe(1250);
  expect(parsePercent("0")).toBe(0);
  expect(parsePercent("100")).toBe(10000);
  for (const bad of ["", "abc", "100.01", "12.345", "-1"]) expect(parsePercent(bad)).toBeNull();
  expect(percentText(1250)).toBe("12.5%");
  expect(percentText(1205)).toBe("12.05%");
});

test("rules read the way the screens show them", () => {
  const coral = commissionRuleRecord();
  expect(ruleText(coral.terms)).toBe("12%");
  expect(rateText(coral.terms)).toBe("12%");
  expect(hostShareText(coral.terms)).toBe("20%");
  expect(ruleSummary(coral)).toBe("12%, host share 20% to Horizon Travel Network");
  const fixed = {
    ...percent(1000, 2000),
    commissionType: "fixed" as const,
    rateBps: null,
    fixedMinor: 60000,
  };
  expect(ruleText(fixed)).toBe("Fixed $600.00");
  expect(rateText(fixed)).toBe("$600.00");
  expect(hostShareText(fixedHost(1200, 10000))).toBe("$100.00");
  expect(appliesToText(coral)).toBe("Coral Line Cruises");
  expect(appliesToText(commissionRuleRecord({ level: "default", supplier: null }))).toBe(
    "All suppliers (default)",
  );
  expect(
    appliesToText(
      commissionRuleRecord({
        level: "booking",
        supplier: { id: "s2", name: "Azure Bay Resort" },
        booking: { id: "b2", reference: "BK-1044" },
      }),
    ),
  ).toBe("BK-1044 · Azure Bay Resort (booking override)");
});

test("the dashboard's default range starts on the 1st, five months back", () => {
  expect(sixMonthsStart("2026-12-10")).toBe("2026-07-01");
  expect(sixMonthsStart("2027-03-05")).toBe("2026-10-01");
});
