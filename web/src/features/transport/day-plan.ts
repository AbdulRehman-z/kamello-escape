import { legsOverlap, legWindow, type TimedLeg } from "./overlap";

// A34's rules. The API applies the same ones on save (api/src/transport/assignments.ts).

// A leg as it would be after saving.
export type PlannedLeg = TimedLeg & {
  id: string;
  driverId: string | null;
  guestName: string;
  reference: string;
  // Done, so it no longer takes the driver's time.
  finished: boolean;
  // Staff changed its driver or length and haven't saved yet.
  moved: boolean;
};

const MIN_MINUTES = 15;
const MAX_MINUTES = 720;
const DAY_MINUTES = 24 * 60;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// The length of a ride from its pickup and end times. An end before the pickup is the next day.
// Null when the end is missing or the length is out of range.
export function minutesBetween(pickup: string, end: string) {
  if (!end) return null;
  const minutes = (minutesOf(end) - minutesOf(pickup) + DAY_MINUTES) % DAY_MINUTES;
  return minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? minutes : null;
}

const busyTogether = (a: PlannedLeg, b: PlannedLeg) =>
  a.id !== b.id &&
  a.driverId !== null &&
  a.driverId === b.driverId &&
  !a.finished &&
  !b.finished &&
  legsOverlap(a, b);

const comesLater = (a: PlannedLeg, b: PlannedLeg) => {
  const difference = legWindow(a).start - legWindow(b).start;
  return difference > 0 || (difference === 0 && a.id > b.id);
};

// Which changed legs overlap another ride of their driver, and which ride that is. When both
// legs of a pair changed, only the later one is flagged.
export function overlapsOn(legs: PlannedLeg[]) {
  const overlaps = new Map<string, PlannedLeg>();
  for (const leg of legs) {
    if (!leg.moved) continue;
    const other = legs.find(
      (item) => busyTogether(leg, item) && !(item.moved && comesLater(item, leg)),
    );
    if (other) overlaps.set(leg.id, other);
  }
  return overlaps;
}

type Driver = { id: string; name: string };

// The first driver, in list order, with no ride during this one.
export const freeDriver = (leg: PlannedLeg, legs: PlannedLeg[], drivers: Driver[]) =>
  drivers.find(
    (driver) => !legs.some((other) => busyTogether({ ...leg, driverId: driver.id }, other)),
  );
