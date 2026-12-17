import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { legLabel } from "./labels";
import type { LegStatus, Transfer } from "./trip-queries";

type Step = { title: string; detail: string; done: boolean };

const legWord: Record<LegStatus, string> = {
  pending: "pending",
  assigned: "assigned",
  completed: "done",
  cancelled: "cancelled",
};

// "Arrival assigned, return pending"
function legsText({ legs }: Transfer) {
  const text = legs
    .map((leg) => `${legLabel(leg.direction, legs.length).toLowerCase()} ${legWord[leg.status]}`)
    .join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function stepsOf(transfer: Transfer): Step[] {
  const charge = formatMoney(transfer.chargeMinor, transfer.currency);
  const steps: Step[] = [
    { title: "Request received", detail: formatDateTime(transfer.requestedAt), done: true },
    {
      title: `Quote sent, ${charge}`,
      detail: transfer.quoteSentAt ? formatDateTime(transfer.quoteSentAt) : "Date not recorded",
      done: true,
    },
    {
      title: "Accepted",
      detail: `${formatDateTime(transfer.acceptedAt)} · recorded by ${transfer.acceptedByName}`,
      done: true,
    },
  ];
  if (transfer.status === "cancelled") {
    const when = transfer.cancelledAt ? formatDateTime(transfer.cancelledAt) : "";
    return [
      ...steps,
      {
        title: "Cancelled",
        detail: `${when} by ${transfer.cancelledByName}: ${transfer.cancelReason}`,
        done: true,
      },
    ];
  }
  return [
    ...steps,
    {
      title: "Drivers assigned",
      detail: legsText(transfer),
      done: transfer.legs.every((leg) => leg.status !== "pending"),
    },
    {
      title: "Completed",
      detail: transfer.completedOn
        ? formatCalendarDate(transfer.completedOn)
        : "After the last leg, from Expenses and completion",
      done: transfer.status === "completed",
    },
  ];
}

// Where the transfer is, from request to completed trip (design p.42).
export function TransferTimeline({ transfer }: { transfer: Transfer }) {
  return (
    <Card role="region" aria-labelledby="timeline-title">
      <CardHeader>
        <CardTitle id="timeline-title">Status</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col">
          {stepsOf(transfer).map((step) => (
            <li
              key={step.title}
              className="relative flex gap-3 pb-6 last:pb-0 not-last:before:absolute not-last:before:top-4 not-last:before:bottom-0 not-last:before:left-[5px] not-last:before:w-px not-last:before:bg-border"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1.5 size-[11px] shrink-0 rounded-full border-2",
                  step.done ? "border-chart-1 bg-chart-1" : "border-muted-foreground/40 bg-card",
                )}
              />
              <div className="min-w-0">
                <p className="font-medium">
                  {step.title}
                  {!step.done && <span className="sr-only"> (not yet)</span>}
                </p>
                <p className="text-sm break-words text-muted-foreground">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
