import type { LegStatus } from "../db/schema";

type PaidLeg = { status: LegStatus; driverPayableMinor: number | null };

const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);

// Estimated profit = client charge − driver payable − recorded expenses (Handover §4). All in
// cents. A leg whose pay isn't entered yet counts as 0 and is reported as missing. The web app
// has the same formula (web/src/features/transport/costs.ts); keep the two tests in step.
export function tripFigures(chargeMinor: number, legs: PaidLeg[], expenseAmounts: number[]) {
  const driverPayableMinor = sum(legs.map((leg) => leg.driverPayableMinor ?? 0));
  const expensesMinor = sum(expenseAmounts);
  return {
    driverPayableMinor,
    expensesMinor,
    profitMinor: chargeMinor - driverPayableMinor - expensesMinor,
    missingPayables: legs.filter(
      (leg) => leg.status !== "cancelled" && leg.driverPayableMinor === null,
    ).length,
  };
}
