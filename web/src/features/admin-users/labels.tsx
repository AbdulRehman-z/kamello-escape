import { Badge } from "@/components/ui/badge";
import type { SessionUser } from "@/lib/auth";
import type { StaffStatus } from "./queries";

// The database calls them owner and admin; people see these names (Handover §1 "Roles").
export const staffRoleLabel: Record<SessionUser["role"], string> = {
  owner: "Privileged admin",
  admin: "Admin",
  client: "Client",
};

export const staffRoleOptions = [
  { value: "admin", label: "Admin" },
  { value: "owner", label: "Privileged admin" },
] as const;

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

const status: Record<StaffStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Active", variant: "success" },
  invited: { label: "Invited", variant: "info" },
  invite_expired: { label: "Invitation expired", variant: "warning" },
  not_invited: { label: "No invitation", variant: "secondary" },
  deactivated: { label: "Deactivated", variant: "outline" },
};

export function StaffStatusBadge({ value }: { value: StaffStatus }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}

// The ones who never set a password can be sent a new link.
export const canResendInvitation = (value: StaffStatus) =>
  value === "invited" || value === "invite_expired" || value === "not_invited";
