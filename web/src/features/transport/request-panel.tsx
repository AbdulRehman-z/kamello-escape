import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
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
import { QuoteStatusBadge, RequestStatusBadge, transferTypeLabel } from "./labels";
import { refreshTransport, type TransportRequestDetail, transportRequestQuery } from "./queries";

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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words text-pretty">{value}</dd>
        </div>
      ))}
    </dl>
  );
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
        <Section title="Guest">
          <Details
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
        </Section>
        {arrival && (
          <Section title="Arrival">
            <Details
              rows={[
                ["Flight", arrival.flight],
                ["Date", formatCalendarDate(arrival.date)],
                ["Landing time", formatTime(arrival.time)],
                ["Pickup", request.pickup],
                ["Drop-off", request.dropoff],
              ]}
            />
          </Section>
        )}
        {departure && (
          <Section title={roundTrip ? "Return" : "Departure"}>
            <Details
              rows={[
                ["Flight", departure.flight],
                ["Date", formatCalendarDate(departure.date)],
                ["Departure time", formatTime(departure.time)],
                // The return runs the other way.
                ["Pickup", roundTrip ? request.dropoff : request.pickup],
                ["Drop-off", roundTrip ? request.pickup : request.dropoff],
              ]}
            />
          </Section>
        )}
        <Section title="Party">
          <Details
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
        </Section>
        {quote && (
          <Section title="Quote">
            <Details
              rows={[
                ["Status", <QuoteStatusBadge key="status" value={quote.status} />],
                ["Client charge", formatMoney(quote.chargeMinor, quote.currency)],
                ["Valid until", formatCalendarDate(quote.validUntil)],
                ["Sent", quote.sentAt ? formatDateTime(quote.sentAt) : "Not sent"],
              ]}
            />
          </Section>
        )}
      </div>
      <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t">
        {request.status === "declined" ? (
          <p className="text-sm text-muted-foreground">
            Declined{request.declinedAt ? ` ${formatDateTime(request.declinedAt)}` : ""} by{" "}
            {request.declinedByName ?? "the guest"}.
          </p>
        ) : (
          <>
            <DeclineButton request={request} />
            <Link
              to="/admin/transport/$requestId/quote"
              params={{ requestId: request.id }}
              className={buttonVariants()}
            >
              {quote ? "Edit quote" : "Create quote"}
            </Link>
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
