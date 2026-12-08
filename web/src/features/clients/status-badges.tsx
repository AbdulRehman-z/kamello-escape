import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { ClientDto, ClientStatus, PortalStatus } from "./queries";

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

const portal: Record<PortalStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Portal active", variant: "success" },
  invited: { label: "Invited", variant: "info" },
  invite_expired: { label: "Invitation expired", variant: "warning" },
  not_invited: { label: "Not invited", variant: "secondary" },
};

export function PortalBadge({
  client,
}: {
  client: Pick<ClientDto, "portalStatus" | "invitationExpiresAt">;
}) {
  const { label, variant } = portal[client.portalStatus];
  const until = client.invitationExpiresAt
    ? ` until ${formatDate(client.invitationExpiresAt)}`
    : "";
  return <Badge variant={variant}>{`${label}${until}`}</Badge>;
}

const status: Record<ClientStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Active", variant: "outline" },
  inactive: { label: "Inactive", variant: "secondary" },
  archived: { label: "Archived", variant: "warning" },
};

export const clientStatusLabel = (value: ClientStatus) => status[value].label;

export function ClientStatusBadge({ value }: { value: ClientStatus }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}
