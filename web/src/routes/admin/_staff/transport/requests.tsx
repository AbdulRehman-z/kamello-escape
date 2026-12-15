import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CarIcon, SearchXIcon } from "lucide-react";
import { z } from "zod";
import { CopyButton } from "@/components/copy-button";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  partyText,
  RequestStatusBadge,
  routeText,
  transferTypeLabel,
  transferTypes,
} from "@/features/transport/labels";
import {
  TRANSPORT_PAGE_SIZE,
  type TransportListSearch,
  type TransportRequestList,
  type TransportRequestListItem,
  transportRequestListQuery,
} from "@/features/transport/queries";
import { RequestPanel } from "@/features/transport/request-panel";
import { TransportNav } from "@/features/transport/transport-nav";
import { isGone } from "@/lib/api";
import { formatCalendarDate, formatDateTime, formatTime } from "@/lib/format";

const statusFilters = [
  "all",
  "open",
  "new",
  "quoted",
  "expired",
  "declined",
  "accepted",
  "completed",
  "cancelled",
] as const;

// A29 Transportation requests, with A30 opened over it by ?request=<id>.
export const Route = createFileRoute("/admin/_staff/transport/requests")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statusFilters).catch("open").default("open"),
    type: z.enum(transferTypes).optional().catch(undefined),
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    request: z.string().optional().catch(undefined),
  }),
  component: TransportRequestsPage,
});

const statusItems = [
  { label: "All statuses", value: "all" },
  { label: "Open", value: "open" },
  { label: "New", value: "new" },
  { label: "Quoted", value: "quoted" },
  { label: "Expired", value: "expired" },
  { label: "Declined", value: "declined" },
  { label: "Accepted", value: "accepted" },
  { label: "Completed", value: "completed" },
  { label: "Cancelled", value: "cancelled" },
];
const typeItems = [
  { label: "All types", value: null },
  ...transferTypes.map((value) => ({ label: transferTypeLabel[value], value })),
];

const publicFormUrl = () => `${window.location.origin}/transfer`;

function CopyFormLink({ label }: { label: string }) {
  return <CopyButton text={publicFormUrl()} label={label} copiedMessage="Form link copied." />;
}

function TransportRequestsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const listSearch: TransportListSearch = {
    page: search.page,
    q: search.q,
    status: search.status,
    type: search.type,
    from: search.from,
    to: search.to,
  };
  const requests = useQuery(transportRequestListQuery(listSearch));
  const setSearch = (next: Partial<TransportListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(
    search.q || search.status !== "open" || search.type || search.from || search.to,
  );

  return (
    <>
      <PageHeader
        title="Transport requests"
        description="From the public request form. Each one is reviewed and quoted by staff."
        actions={<CopyFormLink label="Copy public form link" />}
      />
      <TransportNav />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search requests by name, email or reference"
            placeholder="Search name, email or reference"
          />
          <Select
            items={statusItems}
            value={search.status}
            onValueChange={(value) =>
              setSearch({ status: statusFilters.find((s) => s === value) ?? "open" })
            }
          >
            <SelectTrigger aria-label="Status" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {statusItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            items={typeItems}
            value={search.type ?? null}
            onValueChange={(value) => setSearch({ type: transferTypes.find((t) => t === value) })}
          >
            <SelectTrigger aria-label="Type" className="w-40">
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
              Service from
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
        </div>
        <RequestsTableArea
          query={requests}
          filtered={filtered}
          onClearFilters={() =>
            setSearch({
              q: undefined,
              status: "open",
              type: undefined,
              from: undefined,
              to: undefined,
            })
          }
        />
        {requests.data && requests.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={TRANSPORT_PAGE_SIZE}
            total={requests.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
      <RequestPanel
        requestId={search.request}
        onClose={() =>
          navigate({ search: (previous) => ({ ...previous, request: undefined }), replace: true })
        }
      />
    </>
  );
}

type TableAreaProps = {
  query: UseQueryResult<TransportRequestList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function RequestsTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <RequestsTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Requests didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.data.length > 0) return <RequestsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>No requests match</EmptyTitle>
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
          <CarIcon />
        </EmptyMedia>
        <EmptyTitle>No open requests</EmptyTitle>
        <EmptyDescription>
          New requests from the public form show up here. Share the form link so guests can ask for
          a transfer.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <CopyFormLink label="Copy public form link" />
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function RequestsTable({ rows }: { rows: TransportRequestListItem[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Request</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Route</TableHead>
          <TableHead>Service</TableHead>
          <TableHead>Party</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">Received</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={7}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => <RequestRow key={row.id} row={row} />)}
      </TableBody>
    </Table>
  );
}

function RequestRow({ row }: { row: TransportRequestListItem }) {
  // The service date is the arrival, or the departure for a departure-only request.
  const trip = row.arrival ?? row.departure;
  return (
    <TableRow>
      <TableCell className="max-w-[240px] pl-6">
        <Link
          from={Route.fullPath}
          to="."
          search={(previous) => ({ ...previous, request: row.id })}
          className="block truncate font-medium underline-offset-4 hover:underline"
        >
          {row.guestName}
        </Link>
        <span className="block text-xs text-muted-foreground tabular-nums">{row.reference}</span>
      </TableCell>
      <TableCell className="whitespace-nowrap">{transferTypeLabel[row.transferType]}</TableCell>
      <TableCell className="max-w-[280px] min-w-48 whitespace-normal">
        <span className="line-clamp-2">{routeText(row)}</span>
      </TableCell>
      <TableCell>
        {trip && (
          <>
            <span className="block whitespace-nowrap">
              {formatCalendarDate(trip.date)}, {formatTime(trip.time)}
            </span>
            <span className="block max-w-[200px] truncate text-xs text-muted-foreground">
              {trip.flight}
            </span>
          </>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap">{partyText(row.passengers, row.bags)}</TableCell>
      <TableCell>
        <RequestStatusBadge value={row.status} />
      </TableCell>
      <TableCell className="whitespace-nowrap pr-6">{formatDateTime(row.createdAt)}</TableCell>
    </TableRow>
  );
}
