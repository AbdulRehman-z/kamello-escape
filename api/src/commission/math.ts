import type { CommissionValueType } from "../db/schema";

// Basis points: 10000 means 100%.
const BPS_PER_WHOLE = 10_000;

// What a rule says, and what a record copies from it. For each type only its own value is set.
export type RuleTerms = {
  commissionType: CommissionValueType;
  rateBps: number | null;
  fixedMinor: number | null;
  hostShareType: CommissionValueType;
  hostShareBps: number | null;
  hostShareMinor: number | null;
};

export type CommissionAmounts = { grossMinor: number; hostMinor: number; netMinor: number };

// amount × bps / 10000, to the nearest cent, halves away from zero. Rounding away from zero
// makes the share of a negative amount exactly the negative of the positive one, so a full
// reversal ends at zero. amount × bps stays below 10^15, inside JavaScript's exact integers.
export function shareOf(amountMinor: number, bps: number) {
  const rounded = Math.round(Math.abs(amountMinor * bps) / BPS_PER_WHOLE);
  // "0 - rounded" rather than "-rounded", which gives -0 for a zero share.
  return amountMinor < 0 ? 0 - rounded : rounded;
}

// The database checks guarantee the value column of each type is set.
export function termValue(column: number | null, name: string) {
  if (column === null) throw new Error(`Commission terms are missing ${name}`);
  return column;
}

// Handover §4: "Gross = eligible base × rate or fixed amount; host share = gross × agreed share
// rate or recorded fixed share; net = gross − host share."
export function commissionAmounts(baseMinor: number, terms: RuleTerms): CommissionAmounts {
  const grossMinor =
    terms.commissionType === "percentage"
      ? shareOf(baseMinor, termValue(terms.rateBps, "rateBps"))
      : termValue(terms.fixedMinor, "fixedMinor");
  const hostMinor =
    terms.hostShareType === "percentage"
      ? shareOf(grossMinor, termValue(terms.hostShareBps, "hostShareBps"))
      : termValue(terms.hostShareMinor, "hostShareMinor");
  return { grossMinor, hostMinor, netMinor: grossMinor - hostMinor };
}

// The host share and net change that go with a gross change, following the record's copy of
// the rule. A percentage host share moves with the gross. A fixed host share stays fixed but
// never above the gross, so a full reversal ends at zero (plan decision 3).
export function adjustmentAmounts(
  grossDeltaMinor: number,
  terms: RuleTerms,
  current: { grossMinor: number; hostMinor: number },
): CommissionAmounts {
  const hostMinor =
    terms.hostShareType === "percentage"
      ? shareOf(grossDeltaMinor, termValue(terms.hostShareBps, "hostShareBps"))
      : Math.min(
          termValue(terms.hostShareMinor, "hostShareMinor"),
          Math.max(0, current.grossMinor + grossDeltaMinor),
        ) - current.hostMinor;
  return { grossMinor: grossDeltaMinor, hostMinor, netMinor: grossDeltaMinor - hostMinor };
}
