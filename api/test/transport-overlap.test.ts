import { expect, test } from "bun:test";
import { endTimeOf, legsOverlap } from "../src/transport/overlap";

const leg = (serviceDate: string, pickupTime: string, durationMinutes = 60) => ({
  serviceDate,
  pickupTime,
  durationMinutes,
});

test("rides overlap when their times cross, in either order", () => {
  // Design p.44: Owen 13:30 to 14:20, Grace at 14:10.
  const owen = leg("2026-12-18", "13:30", 50);
  const grace = leg("2026-12-18", "14:10");
  expect(legsOverlap(owen, grace)).toBe(true);
  expect(legsOverlap(grace, owen)).toBe(true);
});

test("a ride that starts as another ends doesn't overlap; another day never does", () => {
  const owen = leg("2026-12-18", "13:30", 50);
  expect(legsOverlap(owen, leg("2026-12-18", "14:20"))).toBe(false);
  expect(legsOverlap(owen, leg("2026-12-19", "13:30"))).toBe(false);
});

test("a ride past midnight overlaps one early the next day", () => {
  const late = leg("2026-12-31", "23:30", 90);
  expect(endTimeOf(late)).toBe("01:00");
  expect(legsOverlap(late, leg("2027-01-01", "00:45"))).toBe(true);
  expect(legsOverlap(late, leg("2027-01-01", "01:00"))).toBe(false);
});
