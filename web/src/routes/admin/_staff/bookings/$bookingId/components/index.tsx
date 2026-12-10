import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArchiveIcon, InfoIcon, LayersIcon, PlusIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { CostWarning, sumCosts } from "@/features/bookings/cost-warning";
import { ComponentStatusBadge, componentTypeLabel } from "@/features/bookings/labels";
import {
  type BookingDto,
  bookingQuery,
  type ComponentDto,
  componentsQuery,
} from "@/features/bookings/queries";
import { isGone } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { formatMoney } from "@/lib/money";

// A17 Booking components
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/components/")({
  component: ComponentsPage,
});

function ComponentsPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (booking.isPending) {
    return (
      <LoadingPage label="Loading components" back={back}>
        <Skeleton className="h-64" />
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
  const archived = booking.data.archivedAt !== null;
  return (
    <>
      <PageHeader
        back={back}
        title="Components"
        description={`${booking.data.reference} · ${booking.data.title}`}
        actions={
          !archived && (
            <Link
              to="/admin/bookings/$bookingId/components/new"
              params={{ bookingId }}
              className={buttonVariants()}
            >
              <PlusIcon data-icon="inline-start" />
              Add component
            </Link>
          )
        }
      />
      {archived ? (
        <Alert className="mb-6">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>
            Restore it from the booking page to change its components.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert className="mb-6">
          <InfoIcon />
          <AlertDescription>
            Statuses are set by staff. They record what you did with the supplier and don't confirm
            anything automatically.
          </AlertDescription>
        </Alert>
      )}
      <Card className="gap-0 py-0">
        <ComponentsArea booking={booking.data} />
      </Card>
    </>
  );
}

function ComponentsArea({ booking }: { booking: BookingDto }) {
  const query = useQuery(componentsQuery(booking.id));
  if (query.isPending) return <Skeleton className="m-6 h-40" />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Components didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LayersIcon />
          </EmptyMedia>
          <EmptyTitle>No components yet</EmptyTitle>
          <EmptyDescription>
            Add the flight, hotel, cruise or transport that make up this trip.
          </EmptyDescription>
        </EmptyHeader>
        {!booking.archivedAt && (
          <EmptyContent>
            <Link
              to="/admin/bookings/$bookingId/components/new"
              params={{ bookingId: booking.id }}
              className={buttonVariants()}
            >
              Add component
            </Link>
          </EmptyContent>
        )}
      </Empty>
    );
  }
  return <ComponentsTable booking={booking} rows={query.data} />;
}

function ComponentsTable({ booking, rows }: { booking: BookingDto; rows: ComponentDto[] }) {
  const totalCost = sumCosts(rows);
  const editable = !booking.archivedAt;
  return (
    <>
      {totalCost > booking.totalMinor && (
        <div className="px-6 pt-5">
          <CostWarning
            costMinor={totalCost}
            totalMinor={booking.totalMinor}
            currency={booking.currency}
          />
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">Type</TableHead>
            <TableHead>Details</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead>Confirmation</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">
              Cost <Badge variant="outline">Internal</Badge>
            </TableHead>
            {editable && (
              <TableHead className="pr-6">
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="pl-6">{componentTypeLabel[row.type]}</TableCell>
              <TableCell className="max-w-[320px] min-w-56 break-words whitespace-normal">
                {row.details}
              </TableCell>
              <TableCell className="max-w-[200px] truncate">{row.supplier.name}</TableCell>
              <TableCell className="tabular-nums">{row.reference ?? "None"}</TableCell>
              <TableCell className="whitespace-nowrap">
                {formatDateRange(row.startDate, row.endDate)}
              </TableCell>
              <TableCell>
                <ComponentStatusBadge value={row.status} />
              </TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">
                {row.costMinor === null
                  ? "Not added"
                  : formatMoney(row.costMinor, booking.currency)}
              </TableCell>
              {editable && (
                <TableCell className="pr-6">
                  <Link
                    to="/admin/bookings/$bookingId/components/$componentId"
                    params={{ bookingId: booking.id, componentId: row.id }}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                    aria-label={`Edit ${componentTypeLabel[row.type]}: ${row.details}`}
                  >
                    Edit
                  </Link>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="pl-6 font-medium" colSpan={6}>
              Total supplier cost
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatMoney(totalCost, booking.currency)}
            </TableCell>
            {editable && <TableCell />}
          </TableRow>
        </TableFooter>
      </Table>
    </>
  );
}
