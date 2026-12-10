import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PercentIcon, SearchXIcon } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Button } from "@/components/ui/button";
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
import { AddCommissionDialog } from "@/features/commission/add-commission-dialog";
import { CommissionNav } from "@/features/commission/commission-nav";
import { ExportButton } from "@/features/commission/export-button";
import { BookingDateRange, SupplierFilter } from "@/features/commission/filters";
import { CommissionStatusBadge, ruleText } from "@/features/commission/labels";
import { MarkReceivedDialog, toReceivable } from "@/features/commission/mark-received-dialog";
import {
  COMMISSION_PAGE_SIZE,
  type CommissionFilters,
  type CommissionList,
  type CommissionListItem,
  commissionListQuery,
} from "@/features/commission/queries";
import { RecordSheet } from "@/features/commission/record-sheet";
import { isGone } from "@/lib/api";
import { formatCalendarDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";

const statusFilters = ["all", "pending", "received"] as const;

// A27 Commission transactions (design p.37). ?record=<id> opens a record's sheet.
export const Route = createFileRoute("/admin/_staff/commission/records")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statusFilters).catch("all").default("all"),
    supplierId: z.string().optional().catch(undefined),
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    record: z.string().optional().catch(undefined),
  }),
  component: CommissionRecordsPage,
});

const statusItems = [
  { label: "All statuses", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Received", value: "received" },
];

type ListSearch = {
  q?: string;
  status: (typeof statusFilters)[number];
  supplierId?: string;
  from?: string;
  to?: string;
};

function CommissionRecordsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const filters: CommissionFilters = {
    q: search.q,
    status: search.status === "all" ? undefined : search.status,
    supplierId: search.supplierId,
    from: search.from,
    to: search.to,
  };
  const records = useQuery(commissionListQuery({ ...filters, page: search.page }));
  const setSearch = (next: Partial<ListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(
    search.q || search.status !== "all" || search.supplierId || search.from || search.to,
  );

  return (
    <>
      <PageHeader
        title="Commission records"
        description="One record per booking and supplier. The rule, base and currency are fixed when the record is created; changes go through adjustments."
        actions={
          <>
            <ExportButton filters={filters} />
            <AddCommissionDialog />
          </>
        }
      />
      <CommissionNav />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search commission by booking, client or supplier"
            placeholder="Search booking, client or supplier"
          />
          <Select
            items={statusItems}
            value={search.status}
            onValueChange={(value) =>
              setSearch({ status: statusFilters.find((status) => status === value) ?? "all" })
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
          <SupplierFilter
            value={search.supplierId}
            onChange={(supplierId) => setSearch({ supplierId })}
          />
          <BookingDateRange
            from={search.from ?? ""}
            to={search.to ?? ""}
            onChange={(range) => setSearch(range)}
          />
        </div>
        {/* Keyed on the page and filters, so a selection never carries over to other rows. */}
        <RecordsArea
          key={JSON.stringify({ ...filters, page: search.page })}
          query={records}
          filtered={filtered}
          onClearFilters={() =>
            setSearch({
              q: undefined,
              status: "all",
              supplierId: undefined,
              from: undefined,
              to: undefined,
            })
          }
        />
        {records.data && records.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={COMMISSION_PAGE_SIZE}
            total={records.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
      <RecordSheet
        recordId={search.record}
        onClose={() =>
          navigate({ search: (previous) => ({ ...previous, record: undefined }), replace: true })
        }
      />
    </>
  );
}

type RecordsAreaProps = {
  query: UseQueryResult<CommissionList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function RecordsArea({ query, filtered, onClearFilters }: RecordsAreaProps) {
  if (query.isPending) return <RecordsTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Commission records didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.data.length > 0) return <RecordsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>No records match</EmptyTitle>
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
          <PercentIcon />
        </EmptyMedia>
        <EmptyTitle>No commission records yet</EmptyTitle>
        <EmptyDescription>Add one for a booking whose supplier pays commission.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <AddCommissionDialog />
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function RecordsTable({ rows }: { rows: CommissionListItem[] | null }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const pending = (rows ?? []).filter((row) => row.status === "pending");
  // Rows that were received since they were ticked drop out of the selection by themselves.
  const chosen = pending.filter((row) => selected.has(row.id));
  const allChosen = pending.length > 0 && chosen.length === pending.length;
  const toggle = (id: string, on: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      {chosen.length > 0 && (
        <section
          aria-label="Selected records"
          className="flex flex-wrap items-center gap-3 border-y bg-muted/50 px-6 py-3"
        >
          <span className="font-medium">{chosen.length} selected</span>
          <MarkReceivedDialog
            records={chosen.map(toReceivable)}
            onDone={() => setSelected(new Set())}
          />
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </section>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 pl-6">
              <Checkbox
                aria-label="Select all pending records on this page"
                checked={allChosen}
                indeterminate={chosen.length > 0 && !allChosen}
                disabled={pending.length === 0}
                onCheckedChange={(on) =>
                  setSelected(on ? new Set(pending.map((row) => row.id)) : new Set())
                }
              />
            </TableHead>
            <TableHead>Booking</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead>Rule</TableHead>
            <TableHead className="text-right">Base</TableHead>
            <TableHead className="text-right">Gross</TableHead>
            <TableHead className="text-right">Host share</TableHead>
            <TableHead className="text-right">Net</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="pr-6">Expected / received</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows === null
            ? Array.from({ length: 6 }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
                <TableRow key={index}>
                  <TableCell className="pl-6" colSpan={10}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : rows.map((row) => (
                <RecordRow
                  key={row.id}
                  row={row}
                  checked={selected.has(row.id)}
                  onCheck={(on) => toggle(row.id, on)}
                />
              ))}
        </TableBody>
      </Table>
    </>
  );
}

// Received records show when the supplier paid; pending ones when payment is expected.
function paymentDate(row: CommissionListItem) {
  if (row.status === "received") return row.receivedOn ? formatCalendarDate(row.receivedOn) : "";
  return row.expectedOn ? formatCalendarDate(row.expectedOn) : "Not set";
}

type RecordRowProps = {
  row: CommissionListItem;
  checked: boolean;
  onCheck: (on: boolean) => void;
};

function RecordRow({ row, checked, onCheck }: RecordRowProps) {
  const received = row.status === "received";
  return (
    <TableRow data-state={checked ? "selected" : undefined}>
      <TableCell className="pl-6">
        <Checkbox
          checked={checked && !received}
          disabled={received}
          onCheckedChange={onCheck}
          aria-label={
            received ? "Already received" : `Select ${row.booking.reference} · ${row.supplier.name}`
          }
        />
      </TableCell>
      <TableCell className="max-w-[220px]">
        <Link
          from={Route.fullPath}
          to="."
          search={(previous) => ({ ...previous, record: row.id })}
          className="block font-medium tabular-nums underline-offset-4 hover:underline"
        >
          {row.booking.reference}
        </Link>
        <span className="block truncate text-xs text-muted-foreground">{row.client.name}</span>
      </TableCell>
      <TableCell className="max-w-[200px] truncate">{row.supplier.name}</TableCell>
      <TableCell className="whitespace-nowrap">{ruleText(row.terms)}</TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(row.baseMinor, row.currency)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(row.grossMinor, row.currency)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(-row.hostMinor, row.currency)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        <span className="font-semibold">{formatMoney(row.netMinor, row.currency)}</span>
        {row.adjustmentCount > 0 && (
          <span className="block text-xs text-muted-foreground">Adjusted</span>
        )}
      </TableCell>
      <TableCell>
        <CommissionStatusBadge value={row.status} />
      </TableCell>
      <TableCell className="whitespace-nowrap pr-6">{paymentDate(row)}</TableCell>
    </TableRow>
  );
}
