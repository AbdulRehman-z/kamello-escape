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
