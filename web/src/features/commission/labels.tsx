import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { percentInput } from "./math";
import type { CommissionRule, CommissionStatus, RuleTerms, ValueType } from "./queries";

export const percentText = (bps: number) => `${percentInput(bps)}%`;

// The API's database checks guarantee each type's value; "?? 0" only satisfies the nullable type.

// "12%" or "$600.00": A26's Rate column.
export const rateText = (terms: RuleTerms) =>
  terms.commissionType === "percentage"
    ? percentText(terms.rateBps ?? 0)
    : formatMoney(terms.fixedMinor ?? 0, "USD");

// "12%" or "Fixed $600.00": A27's Rule column.
export const ruleText = (terms: RuleTerms) =>
  terms.commissionType === "percentage" ? rateText(terms) : `Fixed ${rateText(terms)}`;

// "20%" or "$100.00".
export const hostShareText = (terms: RuleTerms) =>
  terms.hostShareType === "percentage"
    ? percentText(terms.hostShareBps ?? 0)
    : formatMoney(terms.hostShareMinor ?? 0, "USD");

// "12%, host share 20% to Horizon Travel Network"
export const ruleSummary = (rule: { terms: RuleTerms; hostAgency: { name: string } | null }) =>
  `${ruleText(rule.terms)}, host share ${hostShareText(rule.terms)}${rule.hostAgency ? ` to ${rule.hostAgency.name}` : ""}`;

export const valueTypeLabel: Record<ValueType, string> = {
  percentage: "Percentage",
  fixed: "Fixed amount",
};

// A26's "Applies to" column.
export function appliesToText(rule: Pick<CommissionRule, "level" | "supplier" | "booking">) {
  if (rule.level === "default") return "All suppliers (default)";
  if (rule.level === "supplier") return rule.supplier?.name ?? "";
  return `${rule.booking?.reference ?? ""} · ${rule.supplier?.name ?? ""} (booking override)`;
}

const statusBadge: Record<CommissionStatus, { label: string; variant: "warning" | "success" }> = {
  pending: { label: "Pending", variant: "warning" },
  received: { label: "Received", variant: "success" },
};

export function CommissionStatusBadge({ value }: { value: CommissionStatus }) {
  return <Badge variant={statusBadge[value].variant}>{statusBadge[value].label}</Badge>;
}

// Commission is money the client never sees; panels on client-related pages say so.
export function InternalBadge() {
  return <Badge variant="highlight">Internal</Badge>;
}
