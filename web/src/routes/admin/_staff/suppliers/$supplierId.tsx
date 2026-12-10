import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingsTable } from "@/features/bookings/bookings-table";
import { SupplierCommissionCard } from "@/features/commission/supplier-commission-card";
import { supplierCategoryLabel } from "@/features/suppliers/labels";
import {
  SUPPLIERS_PAGE_SIZE,
  type SupplierDto,
  supplierBookingsQuery,
  supplierQuery,
} from "@/features/suppliers/queries";
import { ArchiveOrRestoreSupplier } from "@/features/suppliers/supplier-actions";
import { SupplierDialog } from "@/features/suppliers/supplier-dialog";
import { SupplierNotFound } from "@/features/suppliers/supplier-not-found";
import { isGone } from "@/lib/api";

// A23 Supplier details, with its commission rules. A payment summary only if A24 is confirmed.
export const Route = createFileRoute("/admin/_staff/suppliers/$supplierId")({
  component: SupplierDetailsPage,
});

function SupplierDetailsPage() {
  const { supplierId } = Route.useParams();
  const query = useQuery(supplierQuery(supplierId));
  const back = <BackLink to="/admin/suppliers">Suppliers</BackLink>;

  if (query.isPending) {
    return (
      <LoadingPage label="Loading supplier" back={back}>
        <div className="grid gap-6 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="h-64" />
          <Skeleton className="h-48" />
        </div>
      </LoadingPage>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This supplier didn't load"
          onRetry={() => query.refetch()}
          notFound={<SupplierNotFound />}
        />
      </>
    );
  }
  const supplier = query.data;
  return (
    <>
      <PageHeader
        back={back}
        title={supplier.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{supplierCategoryLabel[supplier.category]}</span>
            {supplier.status === "archived" && <Badge variant="warning">Archived</Badge>}
          </span>
        }
        actions={
          <>
            <ArchiveOrRestoreSupplier supplier={supplier} />
            <SupplierDialog supplier={supplier} />
          </>
        }
      />
      {/* The six-column bookings table needs the full width until it fits beside Contact. */}
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <RelatedBookings supplierId={supplier.id} />
          <SupplierCommissionCard supplierId={supplier.id} />
        </div>
        <div className="flex flex-col gap-6">
          <ContactCard supplier={supplier} />
          {supplier.notes && (
            <Card className="h-fit">
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="break-words whitespace-pre-line">{supplier.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function ContactCard({ supplier }: { supplier: SupplierDto }) {
  const rows: [string, string][] = [
    ["Contact", supplier.contactName ?? "Not added"],
    ["Email", supplier.email ?? "Not added"],
    ["Phone", supplier.phone ?? "Not added"],
    ["Reference", supplier.reference ?? "None"],
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Contact</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function RelatedBookings({ supplierId }: { supplierId: string }) {
  const [page, setPage] = useState(1);
  const query = useQuery(supplierBookingsQuery(supplierId, page));
  return (
    <Card className="h-fit gap-0 pb-0" role="region" aria-labelledby="related-title">
      <CardHeader className="pb-4">
        <CardTitle id="related-title">Related bookings</CardTitle>
        <CardDescription>Bookings with at least one component from this supplier.</CardDescription>
      </CardHeader>
      {query.isPending ? (
        <BookingsTable rows={null} />
      ) : query.isLoadingError || (query.isRefetchError && isGone(query.error)) ? (
        <ErrorState
          error={query.error}
          title="Related bookings didn't load"
          onRetry={() => query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <CardContent className="pb-6">
          <p className="font-medium">No bookings use this supplier yet</p>
          <p className="text-muted-foreground">
            A booking appears here once one of its components is booked with this supplier.
          </p>
        </CardContent>
      ) : (
        <>
          <BookingsTable rows={query.data.data} />
          <Pager
            page={page}
            pageSize={SUPPLIERS_PAGE_SIZE}
            total={query.data.meta.total}
            onPageChange={setPage}
          />
        </>
      )}
    </Card>
  );
}
