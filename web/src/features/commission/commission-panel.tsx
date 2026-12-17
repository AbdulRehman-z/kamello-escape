import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { InternalBadge } from "@/components/internal-badge";
import { ErrorState } from "@/components/query-states";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { type BookingDto, componentsQuery } from "@/features/bookings/queries";
import { isGone } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { AddCommissionDialog } from "./add-commission-dialog";
import { CommissionStatusBadge, hostShareText, ruleText } from "./labels";
import { type CommissionListItem, commissionListQuery } from "./queries";

// A15's commission panel (design p.25): staff only, marked internal, never shown to the client.
// It loads on its own, so the rest of the page never waits for it.
export function CommissionPanel({ booking }: { booking: BookingDto }) {
  const records = useQuery(commissionListQuery({ page: 1, limit: 100, bookingId: booking.id }));
  const components = useQuery(componentsQuery(booking.id));
  const recorded = new Set((records.data?.data ?? []).map((record) => record.supplier.id));
  // "Add commission" stays while a supplier on the booking has no record yet.
  const canAdd =
    booking.archivedAt === null &&
    records.isSuccess &&
    (components.data ?? []).some((component) => !recorded.has(component.supplier.id));

  return (
    <Card className="h-fit" role="region" aria-labelledby="commission-title">
      <CardHeader>
        <CardTitle id="commission-title">Commission</CardTitle>
        <CardAction>
          <InternalBadge />
        </CardAction>
      </CardHeader>
      <CardContent>
        {records.isPending ? (
          <Skeleton className="h-24" />
        ) : records.isLoadingError || (records.isRefetchError && isGone(records.error)) ? (
          <ErrorState
            error={records.error}
            title="Commission didn't load"
            onRetry={() => records.refetch()}
          />
        ) : records.data.data.length === 0 ? (
          <p className="text-muted-foreground">No commission recorded for this booking.</p>
        ) : (
          <RecordList records={records.data.data} />
        )}
      </CardContent>
      {canAdd && (
        <CardFooter>
          <AddCommissionDialog
            booking={{
              id: booking.id,
              reference: booking.reference,
              title: booking.title,
              clientName: booking.client.name,
            }}
          />
        </CardFooter>
      )}
    </Card>
  );
}

// "12% of $5,980.00", or "Fixed $600.00" when the base doesn't change the amount.
const ruleWithBase = (record: CommissionListItem) =>
  record.terms.commissionType === "percentage"
    ? `${ruleText(record.terms)} of ${formatMoney(record.baseMinor, record.currency)}`
    : ruleText(record.terms);

function RecordList({ records }: { records: CommissionListItem[] }) {
  const totalNet = records.reduce((sum, record) => sum + record.netMinor, 0);
  return (
    <div className="flex flex-col gap-4">
      {records.map((record) => (
        <section
          key={record.id}
          aria-label={record.supplier.name}
          className="flex flex-col gap-2 border-b pb-4 last:border-b-0 last:pb-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 font-medium break-words">{record.supplier.name}</h3>
            <CommissionStatusBadge value={record.status} />
          </div>
          <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-1 tabular-nums">
            <dt className="text-muted-foreground">Rule</dt>
            <dd>{ruleWithBase(record)}</dd>
            <dt className="text-muted-foreground">Gross</dt>
            <dd>{formatMoney(record.grossMinor, record.currency)}</dd>
            <dt className="text-muted-foreground">Host share ({hostShareText(record.terms)})</dt>
            <dd>{formatMoney(-record.hostMinor, record.currency)}</dd>
            <dt className="font-medium">Net to Ka'Mello</dt>
            <dd className="font-semibold">{formatMoney(record.netMinor, record.currency)}</dd>
          </dl>
          <Link
            to="/admin/commission/records"
            search={{ record: record.id }}
            className="w-fit text-sm font-medium underline underline-offset-4"
          >
            Open record<span className="sr-only"> for {record.supplier.name}</span>
          </Link>
        </section>
      ))}
      {records.length > 1 && (
        <p className="flex justify-between gap-4 font-medium">
          <span>Total net to Ka'Mello</span>
          <span className="tabular-nums">{formatMoney(totalNet, "USD")}</span>
        </p>
      )}
    </div>
  );
}
