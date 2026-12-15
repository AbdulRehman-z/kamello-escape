import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { DetailList, DetailSection } from "@/components/detail-list";
import { ErrorState } from "@/components/query-states";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, isGone, readJson } from "@/lib/api";
import { formatCalendarDate, formatDateTime, formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { legLabel, QuoteStatusBadge, RequestStatusBadge, transferTypeLabel } from "./labels";
import {
  refreshTransport,
  type TransportQuote,
  type TransportRequestDetail,
  transportRequestQuery,
} from "./queries";

type RequestPanelProps = { requestId: string | undefined; onClose: () => void };

// A30 Request details, in a side panel over A29 (design p.40).
export function RequestPanel({ requestId, onClose }: RequestPanelProps) {
  return (
    <Sheet
      open={requestId !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {requestId && <PanelBody requestId={requestId} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function PanelBody({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const query = useQuery(transportRequestQuery(requestId));
  if (query.isPending) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Request details</SheetTitle>
          <SheetDescription>Loading the request…</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Request details</SheetTitle>
        </SheetHeader>
        <ErrorState
          error={query.error}
          title="This request didn't load"
          onRetry={() => query.refetch()}
          notFound={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchXIcon />
                </EmptyMedia>
                <EmptyTitle>We couldn't find this request</EmptyTitle>
                <EmptyDescription>Close this panel to go back to the list.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              </EmptyContent>
            </Empty>
          }
        />
      </>
    );
  }
  return <RequestDetails request={query.data} />;
}

function RequestDetails({ request }: { request: TransportRequestDetail }) {
  const roundTrip = request.transferType === "round_trip";
  const { arrival, departure, quote } = request;
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {request.guestName} · {transferTypeLabel[request.transferType]}
        </SheetTitle>
        <SheetDescription className="flex items-center gap-2">
          {request.reference}
          <RequestStatusBadge value={request.status} />
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-6 px-4 pb-4">
        <DetailSection title="Guest">
          <DetailList
            rows={[
              ["Name", request.guestName],
              [
                "Email",
                <a
                  key="email"
                  href={`mailto:${request.guestEmail}`}
                  className="underline underline-offset-4"
                >
                  {request.guestEmail}
                </a>,
              ],
              ["Phone", request.guestPhone ?? "Not given"],
              ["Received", formatDateTime(request.createdAt)],
            ]}
          />
        </DetailSection>
        {arrival && (
          <DetailSection title="Arrival">
            <DetailList
              rows={[
                ["Flight", arrival.flight],
                ["Date", formatCalendarDate(arrival.date)],
                ["Landing time", formatTime(arrival.time)],
                ["Pickup", request.pickup],
                ["Drop-off", request.dropoff],
              ]}
            />
          </DetailSection>
        )}
        {departure && (
          <DetailSection title={roundTrip ? "Return" : "Departure"}>
            <DetailList
              rows={[
                ["Flight", departure.flight],
                ["Date", formatCalendarDate(departure.date)],
                ["Departure time", formatTime(departure.time)],
                // The return runs the other way.
                ["Pickup", roundTrip ? request.dropoff : request.pickup],
                ["Drop-off", roundTrip ? request.pickup : request.dropoff],
              ]}
            />
          </DetailSection>
        )}
        <DetailSection title="Party">
          <DetailList
            rows={[
              ["Passengers", String(request.passengers)],
              ["Bags", request.bags === null ? "Not given" : String(request.bags)],
              [
                "Notes",
                <span key="notes" className="whitespace-pre-line">
                  {request.notes ?? "None"}
                </span>,
              ],
            ]}
          />
        </DetailSection>
        {quote && (
          <DetailSection title="Quote">
            <DetailList
              rows={[
                ["Status", <QuoteStatusBadge key="status" value={quote.status} />],
                ["Client charge", formatMoney(quote.chargeMinor, quote.currency)],
                ["Valid until", formatCalendarDate(quote.validUntil)],
                ["Sent", quote.sentAt ? formatDateTime(quote.sentAt) : "Not sent"],
              ]}
            />
          </DetailSection>
        )}
      </div>
      <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t">
        {request.status === "declined" ? (
          <p className="text-sm text-muted-foreground">
            Declined{request.declinedAt ? ` ${formatDateTime(request.declinedAt)}` : ""} by{" "}
            {request.declinedByName ?? "the guest"}.
          </p>
        ) : request.transportBookingId ? (
          <Link
            to="/admin/transport/bookings/$transferId"
            params={{ transferId: request.transportBookingId }}
            className={buttonVariants()}
          >
            Open transfer
          </Link>
        ) : (
          <>
            <DeclineButton request={request} />
            <Link
              to="/admin/transport/$requestId/quote"
              params={{ requestId: request.id }}
              className={buttonVariants({ variant: quote?.sentAt ? "outline" : "default" })}
            >
              {quote ? "Edit quote" : "Create quote"}
            </Link>
            {quote && (quote.status === "sent" || quote.status === "expired") && (
              <RecordAcceptance request={request} quote={quote} />
            )}
          </>
        )}
      </SheetFooter>
    </>
  );
}

function DeclineButton({ request }: { request: TransportRequestDetail }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const decline = useMutation({
    mutationFn: () =>
      readJson(
        client.transport.requests[":id"].$patch({
          param: { id: request.id },
          json: { status: "declined", version: request.version },
        }),
      ),
    onSuccess: async () => {
      await refreshTransport(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Request declined." });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The request wasn't declined",
        description: error.message,
      }),
  });
  const linkLive = request.quote?.status === "sent";
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Decline</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Decline {request.guestName}'s request?</AlertDialogTitle>
          <AlertDialogDescription>
            {linkLive ? "The guest's quote link stops working. " : ""}The guest isn't emailed, so
            contact them yourself if you want to. This can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={decline.isPending}
            onClick={() => decline.mutate()}
          >
            {decline.isPending && <Spinner data-icon="inline-start" />}
            Decline request
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Until Stage 4 lets guests accept on C23, they tell Ka'Mello and staff record it here.
function RecordAcceptance({
  request,
  quote,
}: {
  request: TransportRequestDetail;
  quote: TransportQuote;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const charge = formatMoney(quote.chargeMinor, quote.currency);
  const record = async () => {
    const { data } = await readJson(
      client.transport.bookings.$post({ json: { quoteId: quote.id, version: quote.version } }),
    );
    toast.add({ type: "success", title: "Acceptance recorded. Now assign the drivers." });
    await navigate({
      to: "/admin/transport/bookings/$transferId",
      params: { transferId: data.id },
    });
  };
  return (
    <ConfirmButton
      variant="default"
      title={`Did ${request.guestName} accept ${charge}?`}
      description={
        <>
          <p>Do this once the guest has told you they accept. The quote can't be changed after.</p>
          <ul className="list-disc pl-4">
            {quote.legs.map((leg) => (
              <li key={leg.direction}>
                {legLabel(leg.direction, quote.legs.length)}: {formatCalendarDate(leg.serviceDate)},{" "}
                {formatTime(leg.pickupTime)}
              </li>
            ))}
          </ul>
          {quote.status === "expired" && (
            <p className="font-medium text-foreground">
              {`This quote was valid until ${formatCalendarDate(quote.validUntil)}. Recording acceptance keeps the ${charge} price.`}
            </p>
          )}
        </>
      }
      confirm="Yes, they accepted"
      action={record}
      refresh={() => refreshTransport(queryClient)}
      failure="The acceptance wasn't recorded"
    >
      Record acceptance
    </ConfirmButton>
  );
}
