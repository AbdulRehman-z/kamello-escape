import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LuggageIcon, PlusIcon, SearchXIcon } from "lucide-react";
import { z } from "zod";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BookingsTable } from "@/features/bookings/bookings-table";
import {
  bookingStatuses,
  bookingStatusLabel,
  bookingTypeLabel,
  bookingTypes,
} from "@/features/bookings/labels";
import {
  BOOKINGS_PAGE_SIZE,
  type BookingList,
  type BookingListSearch,
  bookingListQuery,
} from "@/features/bookings/queries";
import { isGone } from "@/lib/api";

// A13 All bookings
export const Route = createFileRoute("/admin/_staff/bookings/")({
  // A hand-edited address with a bad value falls back to the default instead of failing.
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(bookingStatuses).optional().catch(undefined),
    type: z.enum(bookingTypes).optional().catch(undefined),
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    archived: z.boolean().optional().catch(undefined),
  }),
  component: BookingsPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  ...bookingStatuses.map((value) => ({ label: bookingStatusLabel(value), value })),
];
const typeItems = [
  { label: "All types", value: null },
  ...bookingTypes.map((value) => ({ label: bookingTypeLabel[value], value })),
];

function BookingsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const bookings = useQuery(bookingListQuery(search));
  const setSearch = (next: Partial<BookingListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(
    search.q || search.status || search.type || search.from || search.to || search.archived,
  );

  const total = bookings.data?.meta.total;
  return (
    <>
      <PageHeader
        title="Bookings"
        description={
          total === undefined
            ? "Trips you've booked for clients."
            : `${total.toLocaleString("en-US")} ${total === 1 ? "booking" : "bookings"}${filtered ? " match" : ""}.`
        }
        actions={
          <Link to="/admin/bookings/new" className={buttonVariants()}>
            <PlusIcon data-icon="inline-start" />
            New booking
          </Link>
        }
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-end gap-3 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search bookings by reference, trip, destination or client"
            placeholder="Search reference, trip or client"
          />
          <Select
            items={statusItems}
            value={search.status ?? null}
            onValueChange={(value) =>
              setSearch({ status: bookingStatuses.find((s) => s === value) })
            }
          >
            <SelectTrigger aria-label="Status" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {statusItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            items={typeItems}
            value={search.type ?? null}
            onValueChange={(value) => setSearch({ type: bookingTypes.find((t) => t === value) })}
          >
            <SelectTrigger aria-label="Type" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {typeItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {/* Wraps on phones, where the two date fields don't fit beside each other. */}
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="from" className="whitespace-nowrap text-muted-foreground">
              Starts from
            </Label>
            <DatePicker
              id="from"
              className="w-40"
              placeholder="Any date"
              value={search.from ?? ""}
              onChange={(value) => setSearch({ from: value || undefined })}
            />
            <Label htmlFor="to" className="text-muted-foreground">
              to
            </Label>
            <DatePicker
              id="to"
              className="w-40"
              placeholder="Any date"
              value={search.to ?? ""}
              onChange={(value) => setSearch({ to: value || undefined })}
            />
          </div>
          <div className="flex h-10 items-center gap-2">
            <Checkbox
              id="archived"
              checked={search.archived ?? false}
              onCheckedChange={(checked) => setSearch({ archived: checked || undefined })}
            />
            <Label htmlFor="archived">Show archived</Label>
          </div>
        </div>
        <BookingsTableArea
          query={bookings}
          filtered={filtered}
          onClearFilters={() =>
            setSearch({
              q: undefined,
              status: undefined,
              type: undefined,
              from: undefined,
              to: undefined,
              archived: undefined,
            })
          }
        />
        {bookings.data && bookings.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={BOOKINGS_PAGE_SIZE}
            total={bookings.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type TableAreaProps = {
  query: UseQueryResult<BookingList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function BookingsTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <BookingsTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Bookings didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.data.length > 0) return <BookingsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>No bookings match</EmptyTitle>
          <EmptyDescription>Try another search, or clear the filters.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <LuggageIcon />
        </EmptyMedia>
        <EmptyTitle>No bookings yet</EmptyTitle>
        <EmptyDescription>
          Create a booking for a client. Then add its components and passengers.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/bookings/new" className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" />
          New booking
        </Link>
      </EmptyContent>
    </Empty>
  );
}
