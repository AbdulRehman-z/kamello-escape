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
