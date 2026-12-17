import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CarIcon, SearchXIcon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { DriverDialog } from "@/features/transport/driver-dialog";
import { DriverStatusBadge, driverStatusLabel } from "@/features/transport/labels";
import { TransportNav } from "@/features/transport/transport-nav";
import {
  DRIVERS_PAGE_SIZE,
  type DriverDto,
  type DriverListSearch,
  driverListQuery,
} from "@/features/transport/trip-queries";
import { isGone } from "@/lib/api";
import { initials } from "@/lib/format";

const statuses = ["active", "inactive"] as const;

// A33 Driver management (design p.43).
export const Route = createFileRoute("/admin/_staff/transport/drivers")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statuses).optional().catch(undefined),
  }),
  component: DriversPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  ...statuses.map((value) => ({ label: driverStatusLabel[value], value })),
];

function DriversPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const drivers = useQuery(driverListQuery(search));
  const setSearch = (next: Partial<DriverListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });

  return (
    <>
      <PageHeader
        title="Drivers"
        description="Internal records for assigning legs. Drivers don't log in."
        actions={<DriverDialog />}
      />
      <TransportNav />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search drivers by name, phone or plate"
            placeholder="Search drivers"
          />
          <Select
            items={statusItems}
            value={search.status ?? null}
            onValueChange={(value) => setSearch({ status: statuses.find((s) => s === value) })}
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
        </div>
        <DriversArea
          query={drivers}
          filtered={Boolean(search.q || search.status)}
          onClearFilters={() => setSearch({ q: undefined, status: undefined })}
        />
        {drivers.data && drivers.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={DRIVERS_PAGE_SIZE}
            total={drivers.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type DriversAreaProps = {
  query: UseQueryResult<{ data: DriverDto[] }>;
  filtered: boolean;
  onClearFilters: () => void;
};

function DriversArea({ query, filtered, onClearFilters }: DriversAreaProps) {
  if (query.isPending) return <DriversTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState error={query.error} title="Drivers didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length > 0) return <DriversTable rows={query.data.data} />;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">{filtered ? <SearchXIcon /> : <CarIcon />}</EmptyMedia>
        <EmptyTitle>{filtered ? "No drivers match" : "No drivers yet"}</EmptyTitle>
        <EmptyDescription>
          {filtered
            ? "Try another search, or clear the filters."
            : "Add a driver with their phone and vehicle so you can assign legs."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
        ) : (
          <DriverDialog />
        )}
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function DriversTable({ rows }: { rows: DriverDto[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Driver</TableHead>
          <TableHead>Phone</TableHead>
          <TableHead>Vehicle</TableHead>
          <TableHead className="text-right">Legs this month</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 4 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="px-6" colSpan={6}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((driver) => (
              <TableRow key={driver.id}>
                <TableCell className="min-w-48 pl-6 whitespace-normal">
                  <span className="flex items-center gap-3">
                    <Avatar aria-hidden="true">
                      <AvatarFallback>{initials(driver.name)}</AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{driver.name}</span>
                  </span>
                </TableCell>
                <TableCell>{driver.phone}</TableCell>
                <TableCell className="min-w-48 whitespace-normal">
                  <span className="block">{driver.vehicle ?? "Not given"}</span>
                  {driver.plate && (
                    <span className="block text-xs text-muted-foreground">{driver.plate}</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{driver.legsThisMonth}</TableCell>
                <TableCell>
                  <DriverStatusBadge value={driver.status} />
                </TableCell>
                <TableCell className="pr-6 text-right">
                  <DriverDialog driver={driver} />
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
