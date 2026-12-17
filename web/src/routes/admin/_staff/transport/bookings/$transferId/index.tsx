import { createFileRoute, Link } from "@tanstack/react-router";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { routeText, TransferStatusBadge, transferTypeLabel } from "@/features/transport/labels";
import { LegCard } from "@/features/transport/leg-card";
import { OperationalStatusCard } from "@/features/transport/operational-status-card";
import { TransferPage } from "@/features/transport/transfer-page";
import { TransferTimeline } from "@/features/transport/transfer-timeline";
import { TripBookingCard } from "@/features/transport/trip-booking-card";
import type { Transfer } from "@/features/transport/trip-queries";
import { cn } from "@/lib/utils";

// A32 Transportation booking (design p.42).
export const Route = createFileRoute("/admin/_staff/transport/bookings/$transferId/")({
  component: TransferDetailPage,
});

function TransferDetailPage() {
  const { transferId } = Route.useParams();
  return (
    <TransferPage transferId={transferId} title="Transfer">
      {(transfer) => <TransferDetail transfer={transfer} />}
    </TransferPage>
  );
}

function TransferDetail({ transfer }: { transfer: Transfer }) {
  const open = transfer.status === "scheduled" || transfer.status === "in_progress";
  // The day that needs a driver, or the first day when every leg has one.
  const day = transfer.legs.find((leg) => leg.status === "pending") ?? transfer.legs[0];
  return (
    <>
      <PageHeader
        back={
          <BackLink to="/admin/transport/requests" search={{ status: "all" }}>
            Requests
          </BackLink>
        }
        title={`${transfer.reference} · ${transfer.guestName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {transferTypeLabel[transfer.transferType]} · {routeText(transfer)}
            <TransferStatusBadge value={transfer.status} />
          </span>
        }
        actions={
          open &&
          day && (
            <Link
              to="/admin/transport/assignment"
              search={{ date: day.serviceDate }}
              className={buttonVariants()}
            >
              Assign drivers
            </Link>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6">
          {/* A single leg takes the full width, not half of it beside an empty space. */}
          <div className={cn("grid gap-6", transfer.legs.length > 1 && "md:grid-cols-2")}>
            {transfer.legs.map((leg) => (
              <LegCard key={leg.id} transfer={transfer} leg={leg} />
            ))}
          </div>
          <TransferTimeline transfer={transfer} />
        </div>
        <div className="flex flex-col gap-6">
          <TripBookingCard transfer={transfer} />
          <OperationalStatusCard transfer={transfer} />
        </div>
      </div>
    </>
  );
}
