import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Building2Icon, SearchXIcon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Badge } from "@/components/ui/badge";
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
import { supplierCategories, supplierCategoryLabel } from "@/features/suppliers/labels";
import {
  SUPPLIERS_PAGE_SIZE,
  type SupplierDto,
  type SupplierList,
  type SupplierListSearch,
  supplierListQuery,
} from "@/features/suppliers/queries";
import { SupplierDialog } from "@/features/suppliers/supplier-dialog";
import { isGone } from "@/lib/api";

const statuses = ["active", "archived"] as const;

// A22 All suppliers
export const Route = createFileRoute("/admin/_staff/suppliers/")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statuses).optional().catch(undefined),
    category: z.enum(supplierCategories).optional().catch(undefined),
  }),
  component: SuppliersPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  { label: "Active", value: "active" },
  { label: "Archived", value: "archived" },
];
const categoryItems = [
  { label: "All categories", value: null },
  ...supplierCategories.map((value) => ({ label: supplierCategoryLabel[value], value })),
];

function SuppliersPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const suppliers = useQuery(supplierListQuery(search));
  const setSearch = (next: Partial<SupplierListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(search.q || search.status || search.category);

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Airlines, cruise lines, hotels, resorts, tour operators and the host agency."
        actions={<SupplierDialog />}
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search suppliers by name, contact or reference"
            placeholder="Search name, contact or reference"
          />
          <Select
            items={categoryItems}
            value={search.category ?? null}
            onValueChange={(value) =>
              setSearch({ category: supplierCategories.find((c) => c === value) })
            }
          >
            <SelectTrigger aria-label="Category" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {categoryItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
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
        <SuppliersTableArea
          query={suppliers}
          filtered={filtered}
          onClearFilters={() => setSearch({ q: undefined, status: undefined, category: undefined })}
        />
        {suppliers.data && suppliers.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={SUPPLIERS_PAGE_SIZE}
            total={suppliers.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type TableAreaProps = {
  query: UseQueryResult<SupplierList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function SuppliersTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <SuppliersTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Suppliers didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.data.length > 0) return <SuppliersTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>No suppliers match</EmptyTitle>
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
          <Building2Icon />
        </EmptyMedia>
        <EmptyTitle>No suppliers yet</EmptyTitle>
        <EmptyDescription>
          Add the companies you book with, so booking components can link to them.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <SupplierDialog />
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function SuppliersTable({ rows }: { rows: SupplierDto[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Supplier</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead className="pr-6">Reference</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={4}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-[320px] pl-6">
                  <span className="flex items-center gap-2">
                    <Link
                      to="/admin/suppliers/$supplierId"
                      params={{ supplierId: row.id }}
                      className="truncate font-medium underline-offset-4 hover:underline"
                    >
                      {row.name}
                    </Link>
                    {row.status === "archived" && <Badge variant="warning">Archived</Badge>}
                  </span>
                </TableCell>
                <TableCell>{supplierCategoryLabel[row.category]}</TableCell>
                <TableCell className="max-w-[260px]">
                  <span className="block truncate">{row.contactName ?? "Not added"}</span>
                  {row.email && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {row.email}
                    </span>
                  )}
                </TableCell>
                <TableCell className="pr-6 tabular-nums">{row.reference ?? "None"}</TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
