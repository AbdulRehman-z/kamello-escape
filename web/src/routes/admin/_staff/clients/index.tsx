import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PlusIcon, SearchIcon, UsersIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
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
  CLIENTS_PAGE_SIZE,
  type ClientDto,
  type ClientList,
  type ClientListSearch,
  clientListQuery,
} from "@/features/clients/queries";
import { ClientStatusBadge, PortalBadge } from "@/features/clients/status-badges";
import { formatDate } from "@/lib/format";

const statuses = ["active", "inactive", "archived"] as const;

// A08 All clients
export const Route = createFileRoute("/admin/_staff/clients/")({
  // A hand-edited address with a bad value falls back to the default instead of failing.
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statuses).optional().catch(undefined),
  }),
  component: ClientsPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
  { label: "Archived", value: "archived" },
];

function ClientsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const clients = useQuery(clientListQuery(search));
  const setSearch = (next: Partial<ClientListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });

  const total = clients.data?.meta.total;
  return (
    <>
      <PageHeader
        title="Clients"
        description={
          total === undefined
            ? "Only staff can create client accounts."
            : `${total.toLocaleString("en-US")} ${total === 1 ? "client" : "clients"}${search.q || search.status ? " match" : ""}. Only staff can create client accounts.`
        }
        actions={
          <Link to="/admin/clients/new" className={buttonVariants()}>
            <PlusIcon data-icon="inline-start" />
            New client
          </Link>
        }
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox value={search.q ?? ""} onSearch={(q) => setSearch({ q: q || undefined })} />
          <Select
            items={statusItems}
            value={search.status ?? null}
            onValueChange={(value) => setSearch({ status: statuses.find((s) => s === value) })}
          >
            <SelectTrigger aria-label="Status" className="w-44">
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
        <ClientsTableArea
          query={clients}
          filtered={Boolean(search.q || search.status)}
          onClearFilters={() => setSearch({ q: undefined, status: undefined })}
        />
        {clients.data && clients.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={CLIENTS_PAGE_SIZE}
            total={clients.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

// Waits until typing pauses before searching, so every keystroke is not a request.
function SearchBox({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  // Follow the address when it changes from outside, such as "Clear filters".
  useEffect(() => setText(value), [value]);
  const search = useEffectEvent((q: string) => {
    if (q !== value) onSearch(q);
  });
  useEffect(() => {
    const timer = setTimeout(() => search(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <InputGroup className="w-full max-w-sm">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label="Search clients by name or email"
        placeholder="Search name or email"
        maxLength={200}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </InputGroup>
  );
}

type TableAreaProps = {
  query: UseQueryResult<ClientList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function ClientsTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <ClientsTable rows={null} />;
  if (query.isError) {
    return (
      <ErrorState error={query.error} title="Clients didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length > 0) return <ClientsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No clients match</EmptyTitle>
          <EmptyDescription>Try another name or email, or clear the filters.</EmptyDescription>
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
          <UsersIcon />
        </EmptyMedia>
        <EmptyTitle>No clients yet</EmptyTitle>
        <EmptyDescription>
          Add a client, then send them a portal invitation so they can see their bookings and pay.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/clients/new" className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" />
          New client
        </Link>
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function ClientsTable({ rows }: { rows: ClientDto[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Client</TableHead>
          <TableHead>Phone</TableHead>
          <TableHead>Portal</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">Added</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={5}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-[320px] pl-6">
                  <Link
                    to="/admin/clients/$clientId"
                    params={{ clientId: row.id }}
                    className="block truncate font-medium underline-offset-4 hover:underline"
                  >
                    {row.name}
                  </Link>
                  <span className="block truncate text-xs text-muted-foreground">{row.email}</span>
                </TableCell>
                <TableCell className="tabular-nums">{row.phone}</TableCell>
                <TableCell>
                  <PortalBadge client={row} />
                </TableCell>
                <TableCell>
                  <ClientStatusBadge value={row.status} />
                </TableCell>
                <TableCell className="pr-6 whitespace-nowrap text-muted-foreground">
                  {formatDate(row.createdAt)}
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
