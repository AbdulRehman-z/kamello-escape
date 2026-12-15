import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { z } from "zod";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { DayBoard } from "@/features/transport/day-board";
import { TransportNav } from "@/features/transport/transport-nav";
import { dayQuery } from "@/features/transport/trip-queries";
import { isGone } from "@/lib/api";
import { addDays, formatLongDay, todayInNassau } from "@/lib/format";

// A34 Driver assignment (design p.44). Without a date in the address it shows today.
export const Route = createFileRoute("/admin/_staff/transport/assignment")({
  validateSearch: z.object({ date: z.iso.date().optional().catch(undefined) }),
  component: AssignmentPage,
});

function AssignmentPage() {
  const date = Route.useSearch().date ?? todayInNassau();
  const navigate = useNavigate({ from: Route.fullPath });
  const day = useQuery(dayQuery(date));
  const go = (next: string) => navigate({ search: { date: next } });
  const count = day.data?.legs.length;

  return (
    <>
      <PageHeader
        title="Driver assignment"
        description="Choose a driver for each leg. Overlaps are flagged before you save."
      />
      <TransportNav />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous day"
          onClick={() => go(addDays(date, -1))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next day"
          onClick={() => go(addDays(date, 1))}
        >
          <ChevronRightIcon />
        </Button>
        <h2 className="text-lg font-semibold">{formatLongDay(date)}</h2>
        {count !== undefined && (
          <span className="text-muted-foreground">
            {count} {count === 1 ? "leg" : "legs"}
          </span>
        )}
        <div className="ml-auto">
          <label htmlFor="assignment-date" className="sr-only">
            Go to a date
          </label>
          <DatePicker
            id="assignment-date"
            className="w-40"
            value={date}
            onChange={(next) => {
              if (next) go(next);
            }}
          />
        </div>
      </div>
      <DayArea key={date} date={date} />
    </>
  );
}

function DayArea({ date }: { date: string }) {
  const day = useQuery(dayQuery(date));
  if (day.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Loading the day's legs</span>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (day.isLoadingError || (day.isRefetchError && isGone(day.error))) {
    return (
      <Card>
        <ErrorState error={day.error} title="This day didn't load" onRetry={() => day.refetch()} />
      </Card>
    );
  }
  if (day.data.legs.length === 0) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarIcon />
            </EmptyMedia>
            <EmptyTitle>No legs on this day</EmptyTitle>
            <EmptyDescription>
              Pick another date, or record a quote acceptance to add legs.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {day.data.drivers.length === 0 && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            Add a driver before you assign these legs.
            <Link
              to="/admin/transport/drivers"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Go to drivers
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <DayBoard day={day.data} />
    </div>
  );
}
