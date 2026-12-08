import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/query-states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { isGone } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { formatMoney, formatMoneyChange } from "@/lib/money";
import { adjustmentsQuery } from "./queries";

// A15: every change to the total made after the booking left Draft, newest first.
export function AdjustmentsCard({ bookingId }: { bookingId: string }) {
  const query = useQuery(adjustmentsQuery(bookingId));
  return (
    <Card className="h-fit" role="region" aria-labelledby="adjustments-title">
      <CardHeader>
        <CardTitle id="adjustments-title">Total changes</CardTitle>
        <CardDescription>
          Changes made after the booking leaves Draft, with their reason.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-16" />
        ) : query.isLoadingError || (query.isRefetchError && isGone(query.error)) ? (
          <ErrorState
            error={query.error}
            title="The history didn't load"
            onRetry={() => query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">No changes to the total yet.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {query.data.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1 border-b pb-4 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium tabular-nums">
                    {formatMoneyChange(item.deltaMinor, item.currency)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatMoney(item.previousTotalMinor, item.currency)} to{" "}
                    {formatMoney(item.newTotalMinor, item.currency)}
                  </span>
                </div>
                <p className="break-words">{item.reason}</p>
                <p className="text-xs text-muted-foreground">
                  {item.actorName}, {formatDateTime(item.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
