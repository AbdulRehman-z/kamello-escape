// The agency's time zone (Handover §4: "Use agreed timezone"). Dates people type are Nassau dates.
export const AGENCY_TIME_ZONE = "America/Nassau";

// en-CA formats dates as YYYY-MM-DD.
const nassauDate = new Intl.DateTimeFormat("en-CA", { timeZone: AGENCY_TIME_ZONE });

// The Nassau calendar date of a moment, like "2026-12-09".
export const nassauDateOf = (moment: Date) => nassauDate.format(moment);

// Today's date in Nassau, like "2026-12-09".
export const todayInNassau = (now = new Date()) => nassauDateOf(now);

// Calendar dates have no time zone; count them in UTC so no day is lost to a clock change.
const utcDay = (date: string) => new Date(`${date}T00:00:00Z`);
const DAY_MS = 86_400_000;

// The calendar date `days` after `date`: "2026-12-31" plus 1 is "2027-01-01". Negative goes back.
export function addDays(date: string, days: number) {
  const day = utcDay(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// Whole days from `from` to `to`: 0 for the same day.
export const daysBetween = (from: string, to: string) =>
  Math.round((utcDay(to).getTime() - utcDay(from).getTime()) / DAY_MS);

// The Monday of a date's week. getUTCDay() counts from Sunday, so Monday is 1.
export const weekStart = (date: string) => addDays(date, -((utcDay(date).getUTCDay() + 6) % 7));

// "Fri, Dec 18, 2026". Calendar dates have no time zone, so format them in UTC.
export const formatDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// "14:10" becomes "2:10 PM".
export const formatClock = (time: string) =>
  new Date(`1970-01-01T${time}:00Z`).toLocaleTimeString("en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });
