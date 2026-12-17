import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmButton } from "@/components/confirm-button";
import { DetailList } from "@/components/detail-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk } from "@/lib/api";
import { formatCalendarDate, formatTime, todayInNassau } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { LegStatusBadge, legLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { Transfer, TransferLeg } from "./trip-queries";

// One ride of a transfer, with its own status (design p.42).
export function LegCard({ transfer, leg }: { transfer: Transfer; leg: TransferLeg }) {
  const title = legLabel(leg.direction, transfer.legs.length);
  const open = transfer.status === "scheduled" || transfer.status === "in_progress";
  const titleId = `leg-${leg.id}-title`;
  return (
    <Card role="region" aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle id={titleId}>{title}</CardTitle>
        <CardDescription>
          {formatCalendarDate(leg.serviceDate)}, pickup {formatTime(leg.pickupTime)}
        </CardDescription>
        <CardAction>
          <LegStatusBadge value={leg.status} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <DetailList
          rows={[
            ["Route", `${leg.pickup} → ${leg.dropoff}`],
            [
              "Driver",
              leg.driver?.name ?? (
                <Badge key="driver" variant="destructive">
                  Unassigned
                </Badge>
              ),
            ],
            ["Vehicle", vehicleText(leg.driver)],
            [
              "Note",
              <span key="note" className="whitespace-pre-line">
                {leg.note ?? "None"}
              </span>,
            ],
          ]}
        />
      </CardContent>
      {open && leg.status !== "cancelled" && <LegActions transfer={transfer} leg={leg} />}
    </Card>
  );
}

function vehicleText(driver: TransferLeg["driver"]) {
  if (!driver) return "None";
  const parts = [driver.vehicle, driver.plate].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Not given";
}

function LegActions({ transfer, leg }: { transfer: Transfer; leg: TransferLeg }) {
  const queryClient = useQueryClient();
  const done = leg.status === "completed";
  const route = client.transport.legs[":id"];
  const request = { param: { id: leg.id }, json: { version: leg.version } };
  const toggle = useMutation({
    mutationFn: () => expectOk(done ? route.undo.$post(request) : route.done.$post(request)),
    // Also after a failure: someone else may have changed the leg, so show its current state.
    onSettled: () => refreshTransport(queryClient),
    onError: (error) =>
      toast.add({ type: "error", title: "The leg wasn't changed", description: error.message }),
  });
  const waiting = leg.serviceDate > todayInNassau();
  const hint = done
    ? null
    : leg.status === "pending"
      ? "Assign a driver first"
      : waiting
        ? `Available from ${formatCalendarDate(leg.serviceDate)}`
        : null;
  const canCancel =
    !done && transfer.legs.some((other) => other.id !== leg.id && other.status !== "cancelled");
  const title = legLabel(leg.direction, transfer.legs.length).toLowerCase();

  return (
    <CardFooter className="mt-auto flex-wrap justify-end gap-2 border-t">
      {hint && <p className="basis-full text-sm text-muted-foreground">{hint}</p>}
      {canCancel && (
        <ConfirmButton
          variant="ghost"
          size="sm"
          title={`Cancel the ${title} leg?`}
          description={`The other leg stays. The client charge stays ${formatMoney(transfer.chargeMinor, transfer.currency)}. This can't be undone.`}
          confirm="Cancel this leg"
          destructive
          action={() => expectOk(route.cancel.$post(request))}
          refresh={() => refreshTransport(queryClient)}
          failure="The leg wasn't cancelled"
        >
          Cancel leg
        </ConfirmButton>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={Boolean(hint) || toggle.isPending}
        onClick={() => toggle.mutate()}
      >
        {toggle.isPending && <Spinner data-icon="inline-start" />}
        {done ? "Undo" : "Mark done"}
      </Button>
    </CardFooter>
  );
}
