// Dates show in the agency's time zone, whatever the viewer's computer is set to.
const TIME_ZONE = "America/Nassau";

const dateFormat = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

// "Dec 8, 2026"
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

// "Dec 8, 2026, 9:12 AM"
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

// "Tamika Rolle" becomes "Tamika", for greetings.
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

// "Tamika Rolle" becomes "TR".
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

// Calendar dates ("2027-03-14") have no time zone. Format them in UTC so the day never shifts.
const calendarFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });
const toUtcDate = (date: string) => new Date(`${date}T00:00:00Z`);

// "Mar 14, 2027"
export const formatCalendarDate = (date: string) => calendarFormat.format(toUtcDate(date));

// "Mar 14 – 21, 2027", or one date when there is no end.
export function formatDateRange(start: string, end: string | null) {
  if (!end || end === start) return formatCalendarDate(start);
  return calendarFormat.formatRange(toUtcDate(start), toUtcDate(end));
}

// "128 KB", "2.4 MB". Uploads are at most 10 MB, so larger units never appear.
export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Today's date in Nassau, like "2026-12-09". en-CA formats dates as YYYY-MM-DD.
const nassauDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
export const todayInNassau = () => nassauDate.format(new Date());

// "14:10" becomes "2:10 PM". Local times have no zone, so format them in UTC.
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  hour: "numeric",
  minute: "2-digit",
});
export const formatTime = (time: string) => timeFormat.format(new Date(`1970-01-01T${time}:00Z`));

// The 1st of the month five months before `today`'s month: "2026-12-10" gives "2026-07-01".
// With `today` it spans six months, this one included. Date.UTC rolls a month below January
// back into the previous year.
export function sixMonthsStart(today: string) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return new Date(Date.UTC(year, month - 6, 1)).toISOString().slice(0, 10);
}

// The calendar date `days` after `date`. Negative goes back.
export function addDays(date: string, days: number) {
  const day = toUtcDate(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// "Friday, December 18, 2026"
const longDayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "full" });
export const formatLongDay = (date: string) => longDayFormat.format(toUtcDate(date));

// "Fri, Dec 18"
const shortDayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});
export const formatShortDay = (date: string) => shortDayFormat.format(toUtcDate(date));

// "Dec 18"
const monthDayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
export const formatMonthDay = (date: string) => monthDayFormat.format(toUtcDate(date));

// "2026-11" becomes "November".
const monthNameFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });
export const monthName = (month: string) => monthNameFormat.format(toUtcDate(`${month}-01`));
