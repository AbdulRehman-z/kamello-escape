import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { Badge } from "@/components/ui/badge";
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
import { documentCategoryLabel } from "./labels";
import { type BookingDto, documentsQuery } from "./queries";

const SHOWN = 5;

// A15: the newest documents and what the client can see. Actions live on A20.
export function DocumentsCard({ booking }: { booking: BookingDto }) {
  const query = useQuery(documentsQuery(booking.id));
  const visibleCount = query.data?.filter((row) => row.visibleToClient).length ?? 0;
  return (
    <Card className="h-fit" role="region" aria-labelledby="documents-title">
      <CardHeader>
        <CardTitle id="documents-title">Documents</CardTitle>
        {query.data && query.data.length > 0 && (
          <CardDescription>
            {visibleCount} of {query.data.length} visible to the client
          </CardDescription>
        )}
        <CardAction>
          <Link
            to="/admin/bookings/$bookingId/documents"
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
            title="Documents didn't load"
            onRetry={() => query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">
            No documents yet. Upload confirmations, tickets and the signed authorization.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {query.data.slice(0, SHOWN).map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-4">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium break-words">{row.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    {documentCategoryLabel[row.category]}
                  </span>
                </span>
                {!row.visibleToClient && <Badge variant="outline">Internal</Badge>}
              </li>
            ))}
            {query.data.length > SHOWN && (
              <li className="text-muted-foreground">
                {query.data.length - SHOWN} more on the documents page
              </li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
