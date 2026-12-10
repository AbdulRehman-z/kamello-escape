import { TriangleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatMoney } from "@/lib/money";

type CostWarningProps = { costMinor: number; totalMinor: number; currency: string };

// Staff only. Warns, never blocks: a draft may hold costs before its price is set.
export function CostWarning({ costMinor, totalMinor, currency }: CostWarningProps) {
  if (costMinor <= totalMinor) return null;
  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertTitle>Supplier costs are more than the client pays</AlertTitle>
      <AlertDescription>
        Supplier costs ({formatMoney(costMinor, currency)}) are{" "}
        {formatMoney(costMinor - totalMinor, currency)} more than the booking total (
        {formatMoney(totalMinor, currency)}). Check the costs, or edit the booking total.
      </AlertDescription>
    </Alert>
  );
}

// Removed components never reach the web app, so every listed cost counts.
export const sumCosts = (rows: readonly { costMinor: number | null }[]) =>
  rows.reduce((sum, row) => sum + (row.costMinor ?? 0), 0);
