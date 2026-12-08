import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArchiveIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ComponentForm } from "@/features/bookings/component-form";
import { bookingQuery } from "@/features/bookings/queries";
import { isGone } from "@/lib/api";

// A18 Add component
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/components/new")({
  component: NewComponentPage,
});

function NewComponentPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId/components" params={{ bookingId }}>
      Components
    </BackLink>
  );
  if (booking.isPending) {
    return (
      <LoadingPage label="Loading booking" back={back}>
        <Skeleton className="h-96 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (booking.isLoadingError || (booking.isRefetchError && isGone(booking.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error}
          title="This booking didn't load"
          onRetry={() => booking.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title="Add component"
        description={`${booking.data.reference} · ${booking.data.title}`}
      />
      {booking.data.archivedAt ? (
        <Alert className="max-w-3xl">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it from the booking page to add components.</AlertDescription>
        </Alert>
      ) : (
        <ComponentForm booking={booking.data} />
      )}
    </>
  );
}
