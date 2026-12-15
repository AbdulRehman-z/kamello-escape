import type { LegStatus } from "./trip-queries";

type PaidLeg = { status: LegStatus; driverPayableMinor: number | null };

const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);

// Estimated profit = client charge − driver payable − recorded expenses, in cents. The same
// formula as the API (api/src/transport/costs.ts), so A35 can update while staff type. Keep the
// two and their tests in step.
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

// Profit as a whole percent of the charge, for display.
export const marginPercent = (profitMinor: number, chargeMinor: number) =>
  chargeMinor === 0 ? 0 : Math.round((profitMinor / chargeMinor) * 100);
