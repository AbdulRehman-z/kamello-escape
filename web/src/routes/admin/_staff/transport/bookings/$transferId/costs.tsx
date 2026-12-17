import { createFileRoute } from "@tanstack/react-router";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { CostsForm } from "@/features/transport/costs-form";
import { transferTypeLabel } from "@/features/transport/labels";
import { TransferPage } from "@/features/transport/transfer-page";

// A35 Expenses and completion (design p.45).
export const Route = createFileRoute("/admin/_staff/transport/bookings/$transferId/costs")({
  component: CostsPage,
});

function CostsPage() {
  const { transferId } = Route.useParams();
  return (
    <TransferPage transferId={transferId} title="Expenses and completion">
      {(transfer) => (
        <>
          <PageHeader
            back={
              <BackLink to="/admin/transport/bookings/$transferId" params={{ transferId }}>
                {transfer.reference}
              </BackLink>
            }
            title="Expenses and completion"
            description={`${transfer.reference} · ${transfer.guestName} · ${transferTypeLabel[transfer.transferType]}`}
          />
          <CostsForm transfer={transfer} />
        </>
      )}
    </TransferPage>
  );
}
