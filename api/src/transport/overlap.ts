// The web app has the same file (web/src/features/transport/overlap.ts), so A34 can warn while
// staff choose. Keep the two and their tests in step.

export type TimedLeg = { serviceDate: string; pickupTime: string; durationMinutes: number };

const MINUTE_MS = 60_000;

// When a ride starts and ends, in minutes. Nassau wall-clock times, read as UTC so a clock change
// never moves them. An end past midnight falls on the next day by itself.
export function legWindow(leg: TimedLeg) {
  const start = Date.parse(`${leg.serviceDate}T${leg.pickupTime}:00Z`) / MINUTE_MS;
  return { start, end: start + leg.durationMinutes };
}

// One ride ending exactly when the next starts is fine.
export function legsOverlap(a: TimedLeg, b: TimedLeg) {
  const first = legWindow(a);
  const second = legWindow(b);
  return first.start < second.end && second.start < first.end;
}

// The expected end as a wall-clock time: "15:10".
export const endTimeOf = (leg: TimedLeg) =>
  new Date(legWindow(leg).end * MINUTE_MS).toISOString().slice(11, 16);
