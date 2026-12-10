// Amounts travel as integer minor units (cents). These helpers turn cents into text and back
// with string and integer steps only, so no floating point rounding can creep in.

// "4980", "4,980" or "4,980.5", with an optional "$". At most 15 digits of dollars, so the
// result is always an exact JavaScript integer.
const AMOUNT = /^(\d{1,3}(,\d{3}){0,4}|\d{1,15})(\.\d{1,2})?$/;

// "6,840.5" becomes 684050. Anything that is not a plain amount gives null.
export function parseMoney(text: string): number | null {
  const amount = text.trim().replace(/^\$/, "");
  if (!AMOUNT.test(amount)) return null;
  const [dollars = "", cents = ""] = amount.replaceAll(",", "").split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

// 684050 becomes "$6,840.50". Other currencies show their code: "BSD 12.05".
export function formatMoney(minor: number, currency: string) {
  const sign = minor < 0 ? "−" : "";
  const absolute = Math.abs(minor);
  const dollars = Math.floor(absolute / 100).toLocaleString("en-US");
  const cents = String(absolute % 100).padStart(2, "0");
  const symbol = currency === "USD" ? "$" : `${currency} `;
  return `${sign}${symbol}${dollars}.${cents}`;
}

// A difference, always signed: "+$140.00" or "−$140.00".
export function formatMoneyChange(minor: number, currency: string) {
  return `${minor < 0 ? "−" : "+"}${formatMoney(Math.abs(minor), currency)}`;
}

// The value an edit form starts with: 684050 becomes "6840.50".
export function toMoneyInput(minor: number) {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

// A typed change, like "-120.00", "−50" or "+45.5". Keeps the sign; null when the rest is not
// an amount.
export function parseMoneyChange(text: string): number | null {
  const trimmed = text.trim();
  const amount = parseMoney(trimmed.replace(/^[-−+]/, ""));
  if (amount === null) return null;
  return /^[-−]/.test(trimmed) ? 0 - amount : amount;
}

const compactDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

// 3260000 becomes "$32.6K", for chart labels and figure cards. Display only: the division is
// never stored, and every chart has the exact amounts beside it. Under $1,000 nothing needs
// shortening, so cents show in full ("$757.60", not "$757.6"); whole dollars stay "$450".
export function formatMoneyCompact(minor: number) {
  if (Math.abs(minor) < 100000 && minor % 100 !== 0) return formatMoney(minor, "USD");
  return compactDollars.format(minor / 100);
}
