import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ClientDto } from "@/features/clients/queries";
import { isGone } from "@/lib/api";
import { BookingsTable } from "./bookings-table";
import { BOOKINGS_PAGE_SIZE, bookingListQuery } from "./queries";

// A10: the client's bookings (not archived), newest first.
export function ClientBookingsCard({ record }: { record: ClientDto }) {
  const [page, setPage] = useState(1);
  const query = useQuery(bookingListQuery({ page, clientId: record.id }));
  return (
    <Card className="gap-0 pb-0" role="region" aria-labelledby="client-bookings-title">
      <CardHeader className="pb-4">
        <CardTitle id="client-bookings-title">Bookings</CardTitle>
        {record.status !== "archived" && (
          <CardAction>
            <Link
              to="/admin/bookings/new"
              search={{ clientId: record.id }}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <PlusIcon data-icon="inline-start" />
              New booking
            </Link>
          </CardAction>
        )}
      </CardHeader>
      {query.isPending ? (
        <BookingsTable rows={null} showClient={false} />
      ) : query.isLoadingError || (query.isRefetchError && isGone(query.error)) ? (
        <ErrorState
          error={query.error}
          title="Bookings didn't load"
          onRetry={() => query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <CardContent className="pb-6">
          <p className="text-muted-foreground">No bookings yet.</p>
        </CardContent>
      ) : (
        <>
          <BookingsTable rows={query.data.data} showClient={false} />
          {query.data.meta.total > BOOKINGS_PAGE_SIZE && (
            <Pager
              page={page}
              pageSize={BOOKINGS_PAGE_SIZE}
              total={query.data.meta.total}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </Card>
  );
}
