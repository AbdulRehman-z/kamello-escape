import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { AccessDenied, ErrorState } from "@/components/query-states";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminUserActions } from "@/features/admin-users/admin-user-actions";
import { InviteAdminDialog } from "@/features/admin-users/invite-admin-dialog";
import { StaffStatusBadge, staffRoleLabel } from "@/features/admin-users/labels";
import { type AdminUserDto, adminUsersQuery } from "@/features/admin-users/queries";
import { isGone } from "@/lib/api";
import { formatDate } from "@/lib/format";

// A50 Admin access settings
export const Route = createFileRoute("/admin/_staff/settings/access")({
  component: AdminAccessPage,
});

const DESCRIPTION = "Privileged admins manage access. Admins run daily operations.";

function AdminAccessPage() {
  const { user } = Route.useRouteContext();
  // The API refuses too (owner-only routes); this skips a request that can only fail.
  if (user.role !== "owner") {
    return (
      <>
        <PageHeader title="Admin access" description={DESCRIPTION} />
        <Card>
          <AccessDenied />
        </Card>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Admin access" description={DESCRIPTION} actions={<InviteAdminDialog />} />
      <Card className="gap-0 py-0">
        <AdminsArea currentUserId={user.id} />
      </Card>
    </>
  );
}

function AdminsArea({ currentUserId }: { currentUserId: string }) {
  const query = useQuery(adminUsersQuery);
  if (query.isPending) return <Skeleton className="m-6 h-40" />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState error={query.error} title="Admins didn't load" onRetry={() => query.refetch()} />
    );
  }
  // Never empty: the signed-in privileged admin is always on the list.
  return <AdminsTable rows={query.data} currentUserId={currentUserId} />;
}

function AdminsTable({ rows, currentUserId }: { rows: AdminUserDto[]; currentUserId: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Admin</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="max-w-[320px] min-w-48 pl-6 whitespace-normal">
              <span className="flex flex-col gap-0.5">
                <span className="font-medium break-words">{row.name}</span>
                <span className="text-xs break-all text-muted-foreground">{row.email}</span>
              </span>
            </TableCell>
            <TableCell className="whitespace-nowrap">{staffRoleLabel[row.role]}</TableCell>
            <TableCell className="whitespace-nowrap">
              <span className="flex flex-col items-start gap-1">
                <StaffStatusBadge value={row.status} />
                {row.invitationExpiresAt && (
                  <span className="text-xs text-muted-foreground">
                    Link expires {formatDate(row.invitationExpiresAt)}
                  </span>
                )}
              </span>
            </TableCell>
            <TableCell className="pr-6 text-right">
              {row.id === currentUserId ? (
                <span className="text-muted-foreground">This is you</span>
              ) : (
                <AdminUserActions adminUser={row} />
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
