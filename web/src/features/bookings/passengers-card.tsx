import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { isGone } from "@/lib/api";
import { passengerTypeLabel } from "./labels";
import { type BookingDto, passengersQuery } from "./queries";

export function PassengersCard({ booking }: { booking: BookingDto }) {
  const query = useQuery(passengersQuery(booking.id));
  return (
    <Card className="h-fit" role="region" aria-labelledby="passengers-title">
      <CardHeader>
        <CardTitle id="passengers-title">Passengers</CardTitle>
        {query.isSuccess && (
          <CardDescription className="tabular-nums">
            {query.data.length} of {booking.passengerCount} added
          </CardDescription>
        )}
        <CardAction>
          <Link
            to="/admin/bookings/$bookingId/passengers"
            params={{ bookingId: booking.id }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Manage
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-16" />
        ) : query.isLoadingError || (query.isRefetchError && isGone(query.error)) ? (
          <ErrorState
            error={query.error}
            title="Passengers didn't load"
            onRetry={() => query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">No passengers yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {query.data.map((row) => (
              <li key={row.id} className="flex flex-col">
                <span className="truncate font-medium">{row.fullName}</span>
                <span className="text-xs text-muted-foreground">
                  {passengerTypeLabel[row.type]}
                  {row.isLead ? " · Lead traveller" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
