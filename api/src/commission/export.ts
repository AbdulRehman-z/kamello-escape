import { nassauDateOf } from "../dates";
import { type RuleTerms, termValue } from "./math";
import type { CommissionListItem } from "./queries";

// Excel runs a cell that starts with one of these as a formula. A leading ' shows it as text.
const FORMULA_START = /^[=+\-@\t\r]/;

// Every text cell is quoted; quotes inside are doubled (RFC 4180).
export function textCell(value: string) {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

// 71760 becomes 717.60, a plain decimal Excel can add up. Written from integers, never text a
// person typed, so it skips the formula guard.
export function amountCell(minor: number) {
  const sign = minor < 0 ? "-" : "";
  const absolute = Math.abs(minor);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

// 1200 becomes "12%", 1250 "12.5%", 1205 "12.05%".
export function percentText(bps: number) {
  const fraction = bps % 100;
  if (fraction === 0) return `${bps / 100}%`;
  return `${Math.floor(bps / 100)}.${String(fraction).padStart(2, "0").replace(/0$/, "")}%`;
}

const dollars = (minor: number) =>
  `$${Math.floor(minor / 100).toLocaleString("en-US")}.${String(minor % 100).padStart(2, "0")}`;

// "12%" or "Fixed $600.00", as A27's Rule column shows it.
export const ruleText = (terms: RuleTerms) =>
  terms.commissionType === "percentage"
    ? percentText(termValue(terms.rateBps, "rateBps"))
    : `Fixed ${dollars(termValue(terms.fixedMinor, "fixedMinor"))}`;

const tripTypeLabel = { hotel: "Hotel", resort: "Resort", cruise: "Cruise", package: "Package" };
const statusLabel = { pending: "Pending", received: "Received" };

const HEADER = [
  "Booking",
  "Client",
  "Supplier",
  "Trip type",
  "Booking date",
  "Rule",
  "Base",
  "Gross",
  "Host share",
  "Net",
  "Currency",
  "Status",
  "Expected date",
  "Received date",
  "Payment reference",
  "Adjustments",
];

// One row per record, with current values (spec, "Export").
export function commissionCsv(rows: CommissionListItem[]) {
  const lines = [
    HEADER.map(textCell),
    ...rows.map((row) => [
      textCell(row.booking.reference),
      textCell(row.client.name),
      textCell(row.supplier.name),
      textCell(tripTypeLabel[row.booking.type]),
      textCell(nassauDateOf(row.booking.createdAt)),
      textCell(ruleText(row.terms)),
      amountCell(row.baseMinor),
      amountCell(row.grossMinor),
      amountCell(row.hostMinor),
      amountCell(row.netMinor),
      textCell(row.currency),
      textCell(statusLabel[row.status]),
      textCell(row.expectedOn ?? ""),
      textCell(row.receivedOn ?? ""),
      textCell(row.paymentReference ?? ""),
      String(row.adjustmentCount),
    ]),
  ];
  // The byte order mark tells Excel the file is UTF-8, so accented names show correctly.
  return `\uFEFF${lines.map((cells) => cells.join(",")).join("\r\n")}\r\n`;
}
