import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PercentIcon, SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingTypeLabel } from "@/features/bookings/labels";
import { CommissionNav } from "@/features/commission/commission-nav";
import {
  MonthBars,
  Sparkline,
  TripTypeDonut,
  tripTypeSwatch,
} from "@/features/commission/dashboard-charts";
import { ExportButton } from "@/features/commission/export-button";
import { BookingDateRange, SupplierFilter } from "@/features/commission/filters";
import { type CommissionSummary, commissionSummaryQuery } from "@/features/commission/queries";
import { isGone } from "@/lib/api";
import { sixMonthsStart, todayInNassau } from "@/lib/format";
import { formatMoney, formatMoneyCompact } from "@/lib/money";
import { cn } from "@/lib/utils";

// A25 Commission dashboard (design p.35). Without dates in the address it shows the last six
// months, this one included.
export const Route = createFileRoute("/admin/_staff/commission/")({
  validateSearch: z.object({
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    supplierId: z.string().optional().catch(undefined),
  }),
  component: CommissionDashboardPage,
});

type Month = CommissionSummary["months"][number];

const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const monthAndYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

// A whole-number percent for display; 0 when there is nothing to divide by.
const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

function CommissionDashboardPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const today = todayInNassau();
  const filters = {
    from: search.from ?? sixMonthsStart(today),
    to: search.to ?? today,
    supplierId: search.supplierId,
  };
  const summary = useQuery(commissionSummaryQuery(filters));
  const filtered = Boolean(search.from || search.to || search.supplierId);
  const setSearch = (next: { from?: string; to?: string; supplierId?: string }) =>
    navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });

  return (
    <>
      <PageHeader
        title="Commission"
        description="Gross, host share and net, from recorded commission. Staff record received commission by hand; no money moves through the system."
        actions={<ExportButton filters={filters} />}
      />
      <CommissionNav />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <BookingDateRange from={filters.from} to={filters.to} onChange={setSearch} />
        <SupplierFilter
          value={search.supplierId}
          onChange={(supplierId) => setSearch({ supplierId })}
        />
      </div>
      <DashboardBody
        query={summary}
        filtered={filtered}
        today={today}
        onClearFilters={() => navigate({ search: {}, replace: true })}
      />
    </>
  );
}

type DashboardBodyProps = {
  query: UseQueryResult<CommissionSummary>;
  filtered: boolean;
  today: string;
  onClearFilters: () => void;
};

function DashboardBody({ query, filtered, today, onClearFilters }: DashboardBodyProps) {
  if (query.isPending) return <DashboardSkeleton />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <Card>
        <ErrorState
          error={query.error}
          title="Commission figures didn't load"
          onRetry={() => query.refetch()}
        />
      </Card>
    );
  }
  const summary = query.data;
  if (!summary.hasAnyRecords) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PercentIcon />
            </EmptyMedia>
            <EmptyTitle>No commission recorded yet</EmptyTitle>
            <EmptyDescription>
              Commission appears here once you add a record for a booking.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link to="/admin/commission/records" className={buttonVariants()}>
              Go to commission records
            </Link>
          </EmptyContent>
        </Empty>
      </Card>
    );
  }
  if (summary.totals.recordCount === 0) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>No commission in these dates</EmptyTitle>
            <EmptyDescription>Choose other dates, or another supplier.</EmptyDescription>
          </EmptyHeader>
          {filtered && (
            <EmptyContent>
              <Button variant="outline" onClick={onClearFilters}>
                Clear filters
              </Button>
            </EmptyContent>
          )}
        </Empty>
      </Card>
    );
  }
  return <Dashboard summary={summary} today={today} />;
}

// "+22% vs previous period"; "No earlier commission" when the period before had none.
function grossChange(summary: CommissionSummary) {
  if (!summary.previous) return null;
  const before = summary.previous.totals.grossMinor;
  if (before === 0) return "No earlier commission";
  const change = Math.round(((summary.totals.grossMinor - before) / before) * 100);
  return `${change >= 0 ? "+" : "−"}${Math.abs(change)}% vs previous period`;
}

function Dashboard({ summary, today }: { summary: CommissionSummary; today: string }) {
  const { totals, months, hostAgency } = summary;
  const hostPercent = percentOf(totals.hostMinor, totals.grossMinor);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <FigureCard
          label="Gross commission"
          value={formatMoneyCompact(totals.grossMinor)}
          exact={formatMoney(totals.grossMinor, "USD")}
          trend={months.map((month) => month.grossMinor)}
        >
          {grossChange(summary)}
        </FigureCard>
        <FigureCard
          label="Host agency share"
          value={formatMoneyCompact(totals.hostMinor)}
          exact={formatMoney(totals.hostMinor, "USD")}
        >
          {hostAgency ? `${hostPercent}% to ${hostAgency.name}` : `${hostPercent}% of gross`}
        </FigureCard>
        <FigureCard
          label="Net to Ka'Mello"
          value={formatMoneyCompact(totals.netMinor)}
          exact={formatMoney(totals.netMinor, "USD")}
          trend={months.map((month) => month.netMinor)}
        >
          <span className="block">After host share</span>
          <span className="block">{formatMoney(totals.netReceivedMinor, "USD")} received</span>
        </FigureCard>
        <FigureCard label="Pending net" value={formatMoney(totals.netPendingMinor, "USD")}>
          {totals.pendingBookings} {totals.pendingBookings === 1 ? "booking" : "bookings"} awaiting
          supplier payment
        </FigureCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <MonthCard months={months} today={today} />
        <TripTypeCard tripTypes={summary.tripTypes} netMinor={totals.netMinor} />
      </div>
      <PendingCard rows={summary.pendingBySupplier} />
    </div>
  );
}

type FigureCardProps = {
  label: string;
  // As shown. When it is rounded, `exact` is what screen readers hear.
  value: string;
  exact?: string;
  trend?: number[];
  children: ReactNode;
};

function FigureCard({ label, value, exact, trend, children }: FigureCardProps) {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className="flex items-end justify-between gap-3">
          <p className="text-3xl font-semibold tracking-tight tabular-nums">
            {exact ? (
              <>
                <span aria-hidden="true">{value}</span>
                <span className="sr-only">{exact}</span>
              </>
            ) : (
              value
            )}
          </p>
          {trend && trend.length > 1 && <Sparkline values={trend} />}
        </div>
        <p className="text-sm text-muted-foreground">{children}</p>
      </CardContent>
    </Card>
  );
}

function MonthCard({ months, today }: { months: Month[]; today: string }) {
  const peak = months.reduce<Month | null>(
    (best, month) => (best === null || month.netMinor > best.netMinor ? month : best),
    null,
  );
  const currentMonth = today.slice(0, 7);
  const notes = [
    peak && peak.netMinor > 0
      ? `Net commission peaked in ${shortMonth.format(monthDate(peak.month))} at ${formatMoneyCompact(peak.netMinor)}.`
      : null,
    months.some((month) => month.month === currentMonth)
      ? `${longMonth.format(monthDate(currentMonth))} is month to date.`
      : null,
  ].filter((note) => note !== null);
  const data = months.map((month) => ({
    ...month,
    label: shortMonth.format(monthDate(month.month)),
  }));

  return (
    <Card role="region" aria-labelledby="by-month-title">
      <CardHeader>
        <CardTitle id="by-month-title">Commission by month</CardTitle>
        {notes.length > 0 && <CardDescription>{notes.join(" ")}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <MonthBars data={data} />
        <ul className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-chart-1" />
            Net to Ka'Mello
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-chart-4" />
            Host share
          </li>
        </ul>
        {/* The chart's numbers, for screen readers. */}
        <table className="sr-only">
          <caption>Commission by month</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Gross</th>
              <th scope="col">Host share</th>
              <th scope="col">Net to Ka'Mello</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.month}>
                <th scope="row">{monthAndYear.format(monthDate(month.month))}</th>
                <td>{formatMoney(month.grossMinor, "USD")}</td>
                <td>{formatMoney(month.hostMinor, "USD")}</td>
                <td>{formatMoney(month.netMinor, "USD")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

type TripTypeCardProps = { tripTypes: CommissionSummary["tripTypes"]; netMinor: number };

function TripTypeCard({ tripTypes, netMinor }: TripTypeCardProps) {
  // The API lists the largest first.
  const top = tripTypes[0];
  return (
    <Card role="region" aria-labelledby="by-type-title">
      <CardHeader>
        <CardTitle id="by-type-title">Net commission by trip type</CardTitle>
        {top && top.netMinor > 0 && (
          <CardDescription>
            {bookingTypeLabel[top.type]} bookings earn the most net commission.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <TripTypeDonut data={tripTypes} centerValue={formatMoneyCompact(netMinor)} />
        <ul className="flex flex-col gap-2">
          {tripTypes.map((row) => (
            <li key={row.type} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={cn("size-2.5 rounded-sm", tripTypeSwatch[row.type])}
              />
              <span className="flex-1">{bookingTypeLabel[row.type]}</span>
              <span className="font-medium tabular-nums">{formatMoney(row.netMinor, "USD")}</span>
              <span className="w-10 text-right text-muted-foreground tabular-nums">
                {percentOf(row.netMinor, netMinor)}%
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function PendingCard({ rows }: { rows: CommissionSummary["pendingBySupplier"] }) {
  const largest = rows[0]?.netMinor ?? 0;
  return (
    <Card role="region" aria-labelledby="pending-title">
      <CardHeader>
        <CardTitle id="pending-title">Pending net commission by supplier</CardTitle>
        <CardDescription>
          What suppliers still owe after the host share. Largest first.
        </CardDescription>
        <CardAction>
          <Link
            to="/admin/commission/records"
            search={{ status: "pending" }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            All commission
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">
            Nothing pending: every supplier in these dates has paid.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {rows.map((row) => (
              <li key={row.supplier.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-medium">{row.supplier.name}</span>
                  <span className="tabular-nums">
                    <span className="font-medium">{formatMoney(row.netMinor, "USD")}</span>{" "}
                    <span className="text-muted-foreground">
                      {row.bookings} {row.bookings === 1 ? "booking" : "bookings"}
                    </span>
                  </span>
                </div>
                {/* Width only: the amount is the text above. */}
                <div aria-hidden="true" className="h-1.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-chart-1"
                    style={{ width: `${largest > 0 ? (row.netMinor / largest) * 100 : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading commission figures</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {["gross", "host", "net", "pending"].map((card) => (
          <Skeleton key={card} className="h-32" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}
