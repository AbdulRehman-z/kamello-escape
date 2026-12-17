import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CarIcon } from "lucide-react";
import { FigureCard } from "@/components/figure-card";
import { InternalBadge } from "@/components/internal-badge";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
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
import { CopyFormLink } from "@/features/transport/copy-form-link";
import { marginPercent } from "@/features/transport/costs";
import {
  FunnelCard,
  NextLegsCard,
  PickupsCard,
  tripsWithoutPay,
  WeeksCard,
} from "@/features/transport/dashboard-cards";
import { TransportNav } from "@/features/transport/transport-nav";
import { type TransportSummary, transportSummaryQuery } from "@/features/transport/trip-queries";
import { isGone } from "@/lib/api";
import { formatCalendarDate, monthName } from "@/lib/format";
import { formatMoney } from "@/lib/money";

// A28 Transportation dashboard (design p.38).
export const Route = createFileRoute("/admin/_staff/transport/")({
  component: TransportDashboardPage,
});

function TransportDashboardPage() {
  const summary = useQuery(transportSummaryQuery);
  return (
    <>
      <PageHeader
        title="Transportation"
        description={
          <span className="flex flex-wrap items-center gap-2">
            Airport transfers. Quotes, drivers and costs are managed by staff.
            <InternalBadge />
          </span>
        }
        actions={
          <Link to="/admin/transport/requests" className={buttonVariants()}>
            Requests
          </Link>
        }
      />
      <TransportNav />
      <DashboardBody query={summary} />
    </>
  );
}

function DashboardBody({ query }: { query: UseQueryResult<TransportSummary> }) {
  if (query.isPending) return <DashboardSkeleton />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <Card>
        <ErrorState
          error={query.error}
          title="Transport figures didn't load"
          onRetry={() => query.refetch()}
        />
      </Card>
    );
  }
  const summary = query.data;
  if (!summary.hasAnyRequests) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CarIcon />
            </EmptyMedia>
            <EmptyTitle>No transport activity yet</EmptyTitle>
            <EmptyDescription>Guest requests from the public form appear here.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <CopyFormLink />
          </EmptyContent>
        </Empty>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Figures summary={summary} />
      <div className="grid gap-6 lg:grid-cols-2">
        <FunnelCard funnel={summary.funnel} />
        <PickupsCard pickups={summary.pickups} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <WeeksCard weeks={summary.weeks} />
        <NextLegsCard nextDay={summary.nextDay} />
      </div>
    </div>
  );
}

const textLink = "underline underline-offset-4 hover:text-foreground";

function Figures({ summary }: { summary: TransportSummary }) {
  const { requests, awaitingPayment, upcomingLegs } = summary;
  const { next } = awaitingPayment;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <FigureCard label="Open requests" value={String(requests.open)}>
        {requests.newToday} new today, {requests.quoted}{" "}
        {requests.quoted === 1 ? "quote" : "quotes"} waiting
      </FigureCard>
      <FigureCard label="Awaiting payment" value={String(awaitingPayment.count)}>
        {next ? (
          <Link
            to="/admin/transport/bookings/$transferId"
            params={{ transferId: next.transportBookingId }}
            className={textLink}
          >
            {`${next.guestName}, ${formatCalendarDate(next.date)}`}
          </Link>
        ) : (
          "No transfers ahead"
        )}
      </FigureCard>
      <FigureCard label="Legs in the next 21 days" value={String(upcomingLegs.count)}>
        {upcomingLegs.firstWithoutDriverOn ? (
          <Link
            to="/admin/transport/assignment"
            search={{ date: upcomingLegs.firstWithoutDriverOn }}
            className="font-medium text-destructive underline underline-offset-4"
          >
            {`${upcomingLegs.withoutDriver} without a driver`}
          </Link>
        ) : upcomingLegs.count > 0 ? (
          "Every leg has a driver"
        ) : (
          "Nothing scheduled"
        )}
      </FigureCard>
      <ProfitFigure summary={summary} />
    </div>
  );
}

function ProfitFigure({ summary }: { summary: TransportSummary }) {
  const { lastMonth, weeks } = summary;
  const month = monthName(lastMonth.month);
  return (
    <FigureCard
      label={`Estimated profit, ${month}`}
      value={formatMoney(lastMonth.profitMinor, summary.currency)}
      trend={weeks.map((week) => week.profitMinor)}
    >
      {lastMonth.trips === 0
        ? `No trips in ${month}`
        : `${marginPercent(lastMonth.profitMinor, lastMonth.chargeMinor)}% of client charges`}
      {lastMonth.firstMissingId && (
        <Link
          to="/admin/transport/bookings/$transferId/costs"
          params={{ transferId: lastMonth.firstMissingId }}
          className="block text-warning underline underline-offset-4"
        >
          {tripsWithoutPay(lastMonth.missingPay)}
        </Link>
      )}
    </FigureCard>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading transport figures</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {["requests", "payment", "legs", "profit"].map((card) => (
          <Skeleton key={card} className="h-32" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}
