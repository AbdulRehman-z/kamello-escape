import { expect, test } from "bun:test";
import { marginPercent, tripFigures } from "@/features/transport/costs";
import type { LegStatus } from "@/features/transport/trip-queries";

const leg = (driverPayableMinor: number | null, status: LegStatus = "assigned") => ({
  status,
  driverPayableMinor,
});

test("profit is the charge less every driver's pay and every expense", () => {
  expect(tripFigures(14000, [leg(3500), leg(3500)], [1200, 500])).toEqual({
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
    missingPayables: 0,
  });
});

test("a missing payable is counted as missing, and 0 is not missing", () => {
  expect(tripFigures(14000, [leg(3500), leg(null)], [])).toMatchObject({
    profitMinor: 10500,
    missingPayables: 1,
  });
  expect(tripFigures(14000, [leg(3500), leg(0)], [])).toMatchObject({ missingPayables: 0 });
});

test("profit can be negative", () => {
  expect(tripFigures(5000, [leg(6000)], [1])).toMatchObject({ profitMinor: -1001 });
});

test("a cancelled leg needs no payable, but one that was entered still counts", () => {
  expect(tripFigures(14000, [leg(3500), leg(null, "cancelled")], [])).toMatchObject({
    profitMinor: 10500,
    missingPayables: 0,
  });
  expect(tripFigures(14000, [leg(3500), leg(1000, "cancelled")], [])).toMatchObject({
    profitMinor: 9500,
    missingPayables: 0,
  });
});

test("the margin is a whole percent, and 0 when nothing was charged", () => {
  expect(marginPercent(5300, 14000)).toBe(38);
  expect(marginPercent(-1001, 5000)).toBe(-20);
  expect(marginPercent(0, 0)).toBe(0);
});
