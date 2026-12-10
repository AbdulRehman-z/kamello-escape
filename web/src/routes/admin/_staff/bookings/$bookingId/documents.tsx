import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArchiveIcon, FileTextIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import {
  Empty,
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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import {
  ArchiveDocumentButton,
  DownloadButton,
  PreviewDialog,
  VisibilityToggle,
} from "@/features/bookings/document-actions";
import { UploadDocumentCard } from "@/features/bookings/document-upload";
import { documentCategoryLabel } from "@/features/bookings/labels";
import {
  type BookingDto,
  bookingQuery,
  type DocumentDto,
  documentsQuery,
} from "@/features/bookings/queries";
import { isGone } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";

// A20 Booking documents
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/documents")({
  component: DocumentsPage,
});

function DocumentsPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (booking.isPending) {
    return (
      <LoadingPage label="Loading documents" back={back}>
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
        title="Documents"
        description={`${booking.data.reference} · ${booking.data.title} · clients download only files marked visible.`}
      />
      {archived ? (
        <Alert className="mb-6">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>
            Restore it from the booking page to upload or change documents.
          </AlertDescription>
        </Alert>
      ) : (
        <UploadDocumentCard bookingId={bookingId} />
      )}
      <Card className="gap-0 py-0">
        <DocumentsArea booking={booking.data} />
      </Card>
    </>
  );
}

function DocumentsArea({ booking }: { booking: BookingDto }) {
  const query = useQuery(documentsQuery(booking.id));
  if (query.isPending) return <Skeleton className="m-6 h-40" />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Documents didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileTextIcon />
          </EmptyMedia>
          <EmptyTitle>No documents yet</EmptyTitle>
          <EmptyDescription>
            Upload confirmations, tickets and the signed authorization. Then choose what the client
            can see.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <DocumentsTable rows={query.data} editable={!booking.archivedAt} />;
}

function DocumentsTable({ rows, editable }: { rows: DocumentDto[]; editable: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Document</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Visibility</TableHead>
          <TableHead className="pr-6">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="max-w-[360px] min-w-56 pl-6 whitespace-normal">
              <span className="flex flex-col gap-0.5">
                <span className="font-medium break-words">{row.fileName}</span>
                <span className="text-xs text-muted-foreground">
                  {`${formatBytes(row.sizeBytes)} · uploaded ${formatDate(row.createdAt)} by ${row.uploadedBy.name}`}
                </span>
              </span>
            </TableCell>
            <TableCell className="whitespace-nowrap">
              {documentCategoryLabel[row.category]}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <VisibilityToggle document={row} disabled={!editable} />
            </TableCell>
            <TableCell className="pr-6">
              <span className="flex justify-end gap-1">
                <PreviewDialog document={row} />
                <DownloadButton document={row} />
                {editable && <ArchiveDocumentButton document={row} />}
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
