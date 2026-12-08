import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import type { InvitationDto } from "./queries";

type Variant = "info" | "success" | "secondary" | "warning";

const status: Record<InvitationDto["status"], { label: string; variant: Variant }> = {
  open: { label: "Open", variant: "info" },
  used: { label: "Used", variant: "success" },
  revoked: { label: "Revoked", variant: "secondary" },
  expired: { label: "Expired unused", variant: "warning" },
};

function outcome(invitation: InvitationDto) {
  if (invitation.status === "used" && invitation.consumedAt)
    return `Used ${formatDateTime(invitation.consumedAt)}`;
  if (invitation.status === "revoked" && invitation.revokedAt)
    return `Revoked ${formatDateTime(invitation.revokedAt)}`;
  if (invitation.status === "expired") return `Expired ${formatDateTime(invitation.expiresAt)}`;
  return `Expires ${formatDateTime(invitation.expiresAt)}`;
}

export function InvitationStatusBadge({ value }: { value: InvitationDto["status"] }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}

export function InvitationHistory({ invitations }: { invitations: InvitationDto[] }) {
  if (invitations.length === 0) return <p className="text-muted-foreground">No invitations yet.</p>;
  return (
    <ol className="flex flex-col divide-y">
      {invitations.map((invitation) => (
        <li key={invitation.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            <InvitationStatusBadge value={invitation.status} />
            <span className="text-xs text-muted-foreground">{outcome(invitation)}</span>
          </div>
          <span className="text-xs text-muted-foreground">
            Created {formatDateTime(invitation.createdAt)} by {invitation.createdByName}
          </span>
        </li>
      ))}
    </ol>
  );
}
