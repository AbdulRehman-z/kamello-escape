import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArchiveIcon, PencilIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdjustmentsCard } from "@/features/bookings/adjustments-card";
import { ArchiveBookingButton, RestoreBookingButton } from "@/features/bookings/booking-actions";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ComponentsCard } from "@/features/bookings/components-card";
import { DocumentsCard } from "@/features/bookings/documents-card";
import { ArchivedBadge, BookingStatusBadge, bookingTypeLabel } from "@/features/bookings/labels";
import { PassengersCard } from "@/features/bookings/passengers-card";
import { type BookingDto, bookingQuery } from "@/features/bookings/queries";
import { CommissionPanel } from "@/features/commission/commission-panel";
import { isGone } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { formatMoney } from "@/lib/money";

// A15 Booking details. The payment plan (Stage 3c) and cancellation (Stage 4) join this page
// in the stages that build them.
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/")({
  component: BookingDetailsPage,
});

function BookingDetailsPage() {
  const { bookingId } = Route.useParams();
  const query = useQuery(bookingQuery(bookingId));
  const back = <BackLink to="/admin/bookings">Bookings</BackLink>;

  if (query.isPending) return <DetailsSkeleton back={back} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This booking didn't load"
          onRetry={() => query.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const booking = query.data;
  const archived = booking.archivedAt !== null;
  return (
    <>
      <PageHeader
        back={back}
        title={booking.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="tabular-nums">{booking.reference}</span>
            <span aria-hidden="true">·</span>
            <Link
              to="/admin/clients/$clientId"
              params={{ clientId: booking.client.id }}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {booking.client.name}
            </Link>
            <span aria-hidden="true">·</span>
            <span>{formatDateRange(booking.startDate, booking.endDate)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {booking.passengerCount} {booking.passengerCount === 1 ? "passenger" : "passengers"}
            </span>
            {archived ? <ArchivedBadge /> : <BookingStatusBadge value={booking.status} />}
          </span>
        }
        actions={<BookingActions booking={booking} />}
      />
      {archived && (
        <Alert className="mb-6">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it to make changes.</AlertDescription>
          <AlertAction>
            <RestoreBookingButton booking={booking} />
          </AlertAction>
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <TripCard booking={booking} />
          <ComponentsCard booking={booking} />
          <DocumentsCard booking={booking} />
        </div>
        <div className="flex flex-col gap-6">
          <PassengersCard booking={booking} />
          <CommissionPanel booking={booking} />
          <AdjustmentsCard bookingId={booking.id} />
        </div>
      </div>
    </>
  );
}

// Archived bookings show Restore in the notice instead; their other actions are hidden.
function BookingActions({ booking }: { booking: BookingDto }) {
  if (booking.archivedAt) return null;
  return (
    <>
      <ArchiveBookingButton booking={booking} />
      <Link
        to="/admin/bookings/$bookingId/edit"
        params={{ bookingId: booking.id }}
        className={buttonVariants()}
      >
        <PencilIcon data-icon="inline-start" />
        Edit
      </Link>
    </>
  );
}

function TripCard({ booking }: { booking: BookingDto }) {
  const rows: [string, string][] = [
    ["Type", bookingTypeLabel[booking.type]],
    ["Destination", booking.destination],
    ["Travel dates", formatDateRange(booking.startDate, booking.endDate)],
    ["Passengers", String(booking.passengerCount)],
    ["Total", formatMoney(booking.totalMinor, booking.currency)],
    ["Internal notes", booking.notes ?? "None"],
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Trip</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words whitespace-pre-line tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function DetailsSkeleton({ back }: { back: ReactNode }) {
  return (
    <LoadingPage label="Loading booking" back={back}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-64" />
        <Skeleton className="h-48" />
      </div>
    </LoadingPage>
  );
}
