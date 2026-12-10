import { formatMoney } from "@/lib/money";
import type { Amounts } from "./math";

// Gross, host share and net, as the previews and the A15 panel show them.
export function AmountFigures({ amounts }: { amounts: Amounts }) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
        <dt className="text-muted-foreground">Gross commission</dt>
        <dd className="text-right">{formatMoney(amounts.grossMinor, "USD")}</dd>
        <dt className="text-muted-foreground">Host share</dt>
        <dd className="text-right">{formatMoney(-amounts.hostMinor, "USD")}</dd>
        <dt className="border-t pt-2 font-medium">Net to Ka'Mello</dt>
        <dd className="border-t pt-2 text-right font-semibold">
          {formatMoney(amounts.netMinor, "USD")}
        </dd>
      </dl>
      {amounts.hostMinor > amounts.grossMinor && (
        <p className="text-destructive">The fixed host share is more than the commission.</p>
      )}
    </div>
  );
}
