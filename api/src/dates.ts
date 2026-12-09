// The agency's time zone (Handover §4: "Use agreed timezone"). Dates people type are Nassau dates.
export const AGENCY_TIME_ZONE = "America/Nassau";

// en-CA formats dates as YYYY-MM-DD.
const nassauDate = new Intl.DateTimeFormat("en-CA", { timeZone: AGENCY_TIME_ZONE });

// Today's date in Nassau, like "2026-12-09".
export const todayInNassau = (now = new Date()) => nassauDate.format(now);
