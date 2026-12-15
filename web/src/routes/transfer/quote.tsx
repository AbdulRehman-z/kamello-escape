import { type UseQueryResult, useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { CalendarXIcon, CircleXIcon, Link2OffIcon } from "lucide-react";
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
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { GuestLayout } from "@/features/transport/guest-layout";
import { legLabel, transferTypeLabel } from "@/features/transport/labels";
import type { GuestQuote } from "@/features/transport/queries";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import { formatCalendarDate, formatTime } from "@/lib/format";
import { tokenFromHash } from "@/lib/link-token";
import { formatMoney } from "@/lib/money";

// C23 Transport quote, read only until Stage 4 adds accept and pay. The emailed or copied link
// is /transfer/quote#token=...
export const Route = createFileRoute("/transfer/quote")({ component: GuestQuotePage });

function GuestQuotePage() {
  const hash = useLocation({ select: (location) => location.hash });
  // Read once, like the activation page: the token is the only key to this quote.
  const [token] = useState(() => tokenFromHash(hash) ?? "");
  const quote = useQuery({
    queryKey: ["guest-quote", token],
    queryFn: async () =>
      (await readJson(client.public.transport.quotes[":token"].$get({ param: { token } }))).data,
    enabled: token.length > 0,
  });
  return (
    <GuestLayout label="Transfer quote">
      <QuoteContent token={token} query={quote} />
    </GuestLayout>
  );
}

function QuoteContent({ token, query }: { token: string; query: UseQueryResult<GuestQuote> }) {
  const refused = query.error instanceof ApiError && query.error.code === "LINK_INVALID";
  if (!token || refused) return <InvalidLink />;
  if (query.isPending) return <QuoteSkeleton />;
  if (query.isLoadingError) {
    return (
      <ErrorState
        error={query.error}
        title="Your quote didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  const quote = query.data;
  if (quote.status === "expired") return <Expired validUntil={quote.validUntil} />;
  if (quote.status === "declined") return <Declined />;
  return <QuoteDetails quote={quote} token={token} onChange={() => query.refetch()} />;
}

function QuoteSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-10 w-2/3" />
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  );
}

type GuestMessageProps = { icon: ReactNode; title: string; body: string; action: string };

function GuestMessage({ icon, title, body, action }: GuestMessageProps) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        {/* The page's only heading, so screen reader users land on it. */}
        <EmptyTitle>
          <h1>{title}</h1>
        </EmptyTitle>
        <EmptyDescription>{body}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/transfer" className={buttonVariants()}>
          {action}
        </Link>
      </EmptyContent>
    </Empty>
  );
}

function InvalidLink() {
  return (
    <GuestMessage
      icon={<Link2OffIcon />}
      title="This link isn't valid"
      body="It may have been replaced by a newer quote. Check your email for the latest link, or send a new request."
      action="Request a transfer"
    />
  );
}

function Expired({ validUntil }: { validUntil: string }) {
  return (
    <GuestMessage
      icon={<CalendarXIcon />}
      title="This quote has expired"
      body={`It was valid until ${formatCalendarDate(validUntil)}. Send a new request and we'll quote again.`}
      action="Request a new quote"
    />
  );
}

function Declined() {
  return (
    <GuestMessage
      icon={<CircleXIcon />}
      title="You declined this quote"
      body="We've let Ka'Mello Escapes know. To travel with us later, send a new request."
      action="Request a transfer"
    />
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type QuoteDetailsProps = { quote: GuestQuote; token: string; onChange: () => void };

function QuoteDetails({ quote, token, onChange }: QuoteDetailsProps) {
  const party =
    quote.bags === null
      ? count(quote.passengers, "passenger", "passengers")
      : `${count(quote.passengers, "passenger", "passengers")} · ${count(quote.bags, "bag", "bags")}`;
  const accepted = quote.status === "accepted";
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
          {accepted ? "You accepted this quote" : `Your transfer quote, ${quote.reference}`}
        </h1>
        <p className="text-base text-muted-foreground">
          {accepted
            ? `Transfer ${quote.reference} for ${quote.guestName}`
            : `For ${quote.guestName} · sent by Ka'Mello Escapes`}
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px] md:items-start">
        <Card>
          <CardHeader>
            <CardTitle>Your transfer</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Type</dt>
              <dd>{transferTypeLabel[quote.transferType]}</dd>
              {quote.legs.map((leg) => (
                <div key={leg.direction} className="contents">
                  <dt className="text-muted-foreground">
                    {legLabel(leg.direction, quote.legs.length)}
                  </dt>
                  <dd className="break-words">
                    <span className="block">
                      {formatCalendarDate(leg.serviceDate)}, pickup {formatTime(leg.pickupTime)}
                    </span>
                    <span className="block text-muted-foreground">
                      {leg.pickup} → {leg.dropoff}
                    </span>
                  </dd>
                </div>
              ))}
              <dt className="text-muted-foreground">Party</dt>
              <dd>{party}</dd>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Price</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-2xl font-semibold tabular-nums">
              {formatMoney(quote.chargeMinor, quote.currency)} {quote.currency}
            </p>
            {!accepted && (
              <p className="text-sm text-muted-foreground">
                Valid until {formatCalendarDate(quote.validUntil)}
              </p>
            )}
            {quote.noteToGuest && (
              <p className="text-sm whitespace-pre-line break-words">{quote.noteToGuest}</p>
            )}
            <p className="text-sm break-words">
              {accepted ? "Questions? Email" : "To accept, email"}{" "}
              <a
                href={`mailto:${quote.replyEmail}?subject=${encodeURIComponent(
                  accepted
                    ? `Transfer ${quote.reference}`
                    : `Accept transfer quote ${quote.reference}`,
                )}`}
                className="font-medium underline underline-offset-4"
              >
                {quote.replyEmail}
              </a>{" "}
              with your reference, {quote.reference}.
            </p>
          </CardContent>
          {!accepted && (
            <CardFooter>
              <DeclineQuote token={token} onChange={onChange} />
            </CardFooter>
          )}
        </Card>
      </div>
    </>
  );
}

function DeclineQuote({ token, onChange }: { token: string; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const decline = useMutation({
    mutationFn: () =>
      expectOk(client.public.transport.quotes[":token"].decline.$post({ param: { token } })),
    onSuccess: () => {
      setOpen(false);
      onChange();
    },
    onError: (error) => {
      toast.add({ type: "error", title: "The quote wasn't declined", description: error.message });
      // The quote may have expired meanwhile; show its current state.
      onChange();
    },
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Decline</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Decline this quote?</AlertDialogTitle>
          <AlertDialogDescription>
            We'll let Ka'Mello Escapes know. This can't be undone.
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
            Decline quote
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
