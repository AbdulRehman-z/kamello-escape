import type { RuleTerms } from "./queries";

// The same arithmetic as the API (api/src/commission/math.ts), so a preview shows exactly what
// is saved. Both have tests with the spec's examples.
const BPS_PER_WHOLE = 10_000;
// $100,000.00, the API's MAX_RULE_FIXED_MINOR.
export const MAX_RULE_FIXED_MINOR = 10_000_000;

export type Amounts = { grossMinor: number; hostMinor: number; netMinor: number };

// amount × bps / 10000, to the nearest cent, halves away from zero.
export function shareOf(amountMinor: number, bps: number) {
  const rounded = Math.round(Math.abs(amountMinor * bps) / BPS_PER_WHOLE);
  // "0 - rounded" rather than "-rounded", which gives -0 for a zero share.
  return amountMinor < 0 ? 0 - rounded : rounded;
}

// What the rule takes before the host share. Null while a form is half filled in.
function grossOf(baseMinor: number, terms: RuleTerms) {
  if (terms.commissionType === "fixed") return terms.fixedMinor;
  return terms.rateBps === null ? null : shareOf(baseMinor, terms.rateBps);
}

function hostOf(grossMinor: number, terms: RuleTerms) {
  if (terms.hostShareType === "fixed") return terms.hostShareMinor;
  return terms.hostShareBps === null ? null : shareOf(grossMinor, terms.hostShareBps);
}

// Null while a form is half filled in and a value is missing.
export function commissionAmounts(baseMinor: number, terms: RuleTerms): Amounts | null {
  const grossMinor = grossOf(baseMinor, terms);
  if (grossMinor === null) return null;
  const hostMinor = hostOf(grossMinor, terms);
  if (hostMinor === null) return null;
  return { grossMinor, hostMinor, netMinor: grossMinor - hostMinor };
}

// The host share and net change that go with a gross change. A fixed host share stays fixed
// but never above the gross (plan decision 3).
export function adjustmentAmounts(
  grossDeltaMinor: number,
  terms: RuleTerms,
  current: { grossMinor: number; hostMinor: number },
): Amounts | null {
  let hostMinor: number;
  if (terms.hostShareType === "percentage") {
    if (terms.hostShareBps === null) return null;
    hostMinor = shareOf(grossDeltaMinor, terms.hostShareBps);
  } else {
    if (terms.hostShareMinor === null) return null;
    const newGross = Math.max(0, current.grossMinor + grossDeltaMinor);
    hostMinor = Math.min(terms.hostShareMinor, newGross) - current.hostMinor;
  }
  return { grossMinor: grossDeltaMinor, hostMinor, netMinor: grossDeltaMinor - hostMinor };
}

// "12", "12.5" or "12.50%" becomes 1200 or 1250 basis points. Null for anything else,
// including more than 100%.
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/\s*%$/, ""));
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bps <= BPS_PER_WHOLE ? bps : null;
}

// 1250 becomes "12.5": the value a percent field starts with.
export function percentInput(bps: number) {
  const fraction = bps % 100;
  if (fraction === 0) return String(bps / 100);
  return `${Math.floor(bps / 100)}.${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}
