import { expect, test } from "bun:test";
import {
  freeDriver,
  minutesBetween,
  overlapsOn,
  type PlannedLeg,
} from "@/features/transport/day-plan";
import { endTimeOf, legsOverlap } from "@/features/transport/overlap";

const planned = (overrides: Partial<PlannedLeg> = {}): PlannedLeg => ({
  id: "l1",
  serviceDate: "2026-12-18",
  pickupTime: "13:30",
  durationMinutes: 50,
  driverId: "ricardo",
  guestName: "Owen Rahming",
  reference: "TR-1025",
  finished: false,
  moved: false,
  ...overrides,
});
const grace = (overrides: Partial<PlannedLeg> = {}) =>
  planned({
    id: "l2",
    pickupTime: "14:10",
    durationMinutes: 60,
    guestName: "Grace Albury",
    reference: "TR-1031",
    ...overrides,
  });
const flagged = (legs: PlannedLeg[]) => [...overlapsOn(legs)].map(([id, other]) => [id, other.id]);

test("the same overlap rules as the API", () => {
  expect(legsOverlap(planned(), grace())).toBe(true);
  expect(legsOverlap(planned(), grace({ pickupTime: "14:20" }))).toBe(false);
  const late = planned({ serviceDate: "2026-12-31", pickupTime: "23:30", durationMinutes: 90 });
  expect(endTimeOf(late)).toBe("01:00");
  expect(legsOverlap(late, grace({ serviceDate: "2027-01-01", pickupTime: "00:45" }))).toBe(true);
});

test("only a leg staff just changed is flagged, and the later one when both changed", () => {
  // Saved like this before, so someone already confirmed it.
  expect(flagged([planned(), grace()])).toEqual([]);
  expect(flagged([planned(), grace({ moved: true })])).toEqual([["l2", "l1"]]);
  expect(flagged([planned({ moved: true }), grace()])).toEqual([["l1", "l2"]]);
  expect(flagged([planned({ moved: true }), grace({ moved: true })])).toEqual([["l2", "l1"]]);
});

test("another driver, no driver or a finished leg never overlaps", () => {
  expect(flagged([planned(), grace({ moved: true, driverId: "keno" })])).toEqual([]);
  expect(flagged([planned({ driverId: null }), grace({ moved: true, driverId: null })])).toEqual(
    [],
  );
  expect(flagged([planned({ finished: true }), grace({ moved: true })])).toEqual([]);
});

test("the suggested driver is the first one who is free then", () => {
  const drivers = [
    { id: "dion", name: "Dion Clarke" },
    { id: "keno", name: "Keno Smith" },
    { id: "ricardo", name: "Ricardo Fox" },
  ];
  const legs = [planned(), grace({ moved: true }), planned({ id: "l3", driverId: "dion" })];
  expect(freeDriver(grace(), legs, drivers)?.name).toBe("Keno Smith");
  expect(freeDriver(grace(), legs, drivers.slice(0, 1))).toBeUndefined();
});

test("an end time becomes a length, also past midnight", () => {
  expect(minutesBetween("14:10", "15:10")).toBe(60);
  expect(minutesBetween("23:30", "00:30")).toBe(60);
  expect(minutesBetween("14:10", "14:10")).toBeNull();
  expect(minutesBetween("14:10", "14:20")).toBeNull(); // under 15 minutes
  expect(minutesBetween("14:10", "02:11")).toBeNull(); // over 12 hours
  expect(minutesBetween("14:10", "")).toBeNull();
});
