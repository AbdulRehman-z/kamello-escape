import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { InfoIcon, SearchXIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { transferTypeLabel } from "@/features/transport/labels";
import { transportRequestQuery } from "@/features/transport/queries";
import { QuoteForm } from "@/features/transport/quote-form";
import { isGone } from "@/lib/api";

// A31 Create/edit quote for one request.
export const Route = createFileRoute("/admin/_staff/transport/$requestId/quote")({
  component: QuotePage,
});

function QuotePage() {
  const { requestId } = Route.useParams();
  const query = useQuery(transportRequestQuery(requestId));
  const back = (
    <BackLink to="/admin/transport/requests" search={{ request: requestId }}>
      Back to the request
    </BackLink>
  );

  if (query.isPending) {
    return (
      <>
        <PageHeader back={back} title="Quote" />
        <Card className="p-6">
          <Skeleton className="h-96 w-full" />
        </Card>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <PageHeader back={back} title="Quote" />
        <Card>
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
                  <EmptyDescription>Go back to the list and pick another one.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Link
                    to="/admin/transport/requests"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Go to requests
                  </Link>
                </EmptyContent>
              </Empty>
            }
          />
        </Card>
      </>
    );
  }

  const request = query.data;
  const description = `${request.reference} · ${request.guestName} · ${transferTypeLabel[request.transferType].toLowerCase()}`;
  const closed =
    request.status === "declined"
      ? "This request was declined, so its quote can't be changed."
      : request.transportBookingId
        ? "The guest accepted this quote, so it can't be changed."
        : null;
  if (closed) {
    return (
      <>
        <PageHeader back={back} title="Quote" description={description} />
        <Alert>
          <InfoIcon />
          <AlertDescription>{closed}</AlertDescription>
        </Alert>
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title={request.quote ? "Edit quote" : "New quote"}
        description={description}
      />
      <QuoteForm request={request} />
    </>
  );
}
