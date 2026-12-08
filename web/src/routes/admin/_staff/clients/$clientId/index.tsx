import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PencilIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ClientBookingsCard } from "@/features/bookings/client-bookings-card";
import { ArchiveOrRestore } from "@/features/clients/client-actions";
import { ClientNotFound } from "@/features/clients/client-not-found";
import { type ClientDto, clientQuery } from "@/features/clients/queries";
import { ClientStatusBadge, PortalBadge } from "@/features/clients/status-badges";
import { isGone } from "@/lib/api";
import { formatDate } from "@/lib/format";

// A10 Client profile. Payments, documents and identity checks join this page in the stages that
// build them.
export const Route = createFileRoute("/admin/_staff/clients/$clientId/")({
  component: ClientProfilePage,
});

function ClientProfilePage() {
  const { clientId } = Route.useParams();
  const query = useQuery(clientQuery(clientId));
  const back = <BackLink to="/admin/clients">Clients</BackLink>;

  if (query.isPending) return <ProfileSkeleton back={back} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This profile didn't load"
          onRetry={() => query.refetch()}
          notFound={<ClientNotFound />}
        />
      </>
    );
  }
  const record = query.data;
  return (
    <>
      <PageHeader
        back={back}
        title={record.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {record.status !== "active" && <ClientStatusBadge value={record.status} />}
            <PortalBadge client={record} />
            <span>Client since {formatDate(record.createdAt)}</span>
          </span>
        }
        actions={
          <>
            <ArchiveOrRestore record={record} />
            <Link
              to="/admin/clients/$clientId/edit"
              params={{ clientId: record.id }}
              className={buttonVariants()}
            >
              <PencilIcon data-icon="inline-start" />
              Edit
            </Link>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ContactCard record={record} />
        <PortalCard record={record} />
      </div>
      <div className="mt-6">
        <ClientBookingsCard record={record} />
      </div>
    </>
  );
}

function ContactCard({ record }: { record: ClientDto }) {
  const rows = [
    ["Email", record.email],
    ["Phone", record.phone ?? "Not added"],
    ["Address", record.address ?? "Not added"],
    ["Client since", formatDate(record.createdAt)],
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Contact</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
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

const portalText: Record<ClientDto["portalStatus"], string> = {
  active: "Signs in to the client portal with their email.",
  invited: "An invitation is waiting to be used.",
  invite_expired: "The last invitation expired before it was used.",
  not_invited: "No working invitation. Send one so they can see their bookings and pay.",
};

function PortalCard({ record }: { record: ClientDto }) {
  const archived = record.status === "archived";
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Portal access</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <PortalBadge client={record} />
        <p className="text-muted-foreground">
          {archived ? "Restore this client before inviting them." : portalText[record.portalStatus]}
        </p>
      </CardContent>
      {!archived && record.portalStatus !== "active" && (
        <CardFooter>
          <Link
            to="/admin/clients/$clientId/invitation"
            params={{ clientId: record.id }}
            className={buttonVariants({ variant: "outline" })}
          >
            {record.portalStatus === "invited" ? "Manage invitation" : "Send invitation"}
          </Link>
        </CardFooter>
      )}
    </Card>
  );
}

function ProfileSkeleton({ back }: { back: ReactNode }) {
  return (
    <LoadingPage label="Loading client" back={back}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </LoadingPage>
  );
}
