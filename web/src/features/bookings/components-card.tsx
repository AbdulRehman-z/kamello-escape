import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { isGone } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { CostWarning, sumCosts } from "./cost-warning";
import { ComponentStatusBadge, componentTypeLabel } from "./labels";
import { type BookingDto, componentsQuery } from "./queries";

// A15: the parts of the trip at a glance. Costs stay on the components page; only a
// warning shows here when they add up to more than the booking total.
export function ComponentsCard({ booking }: { booking: BookingDto }) {
  const query = useQuery(componentsQuery(booking.id));
  return (
    <Card className="h-fit" role="region" aria-labelledby="components-title">
      <CardHeader>
        <CardTitle id="components-title">Components</CardTitle>
        <CardAction>
          <Link
            to="/admin/bookings/$bookingId/components"
            params={{ bookingId: booking.id }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Manage
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-24" />
        ) : query.isLoadingError || (query.isRefetchError && isGone(query.error)) ? (
          <ErrorState
            error={query.error}
            title="Components didn't load"
            onRetry={() => query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">
            No components yet. Add the flight, hotel, cruise or transport for this trip.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <CostWarning
              costMinor={sumCosts(query.data)}
              totalMinor={booking.totalMinor}
              currency={booking.currency}
            />
            <ul className="flex flex-col gap-4">
              {query.data.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-4">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-medium break-words">{row.details}</span>
                    <span className="text-xs text-muted-foreground">
                      {componentTypeLabel[row.type]} · {row.supplier.name}
                      {row.reference ? ` · ${row.reference}` : ""} ·{" "}
                      {formatDateRange(row.startDate, row.endDate)}
                    </span>
                  </span>
                  <ComponentStatusBadge value={row.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
