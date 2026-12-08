import { Badge } from "@/components/ui/badge";
import type { BookingStatus, BookingType } from "./queries";

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

export const bookingTypes = [
  "hotel",
  "resort",
  "cruise",
  "package",
] as const satisfies readonly BookingType[];

export const bookingTypeLabel: Record<BookingType, string> = {
  hotel: "Hotel",
  resort: "Resort",
  cruise: "Cruise",
  package: "Package",
};

export const bookingStatuses = [
  "draft",
  "pending",
  "confirmed",
  "completed",
] as const satisfies readonly BookingStatus[];

const status: Record<BookingStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: "Draft", variant: "secondary" },
  pending: { label: "Pending", variant: "warning" },
  confirmed: { label: "Confirmed", variant: "success" },
  completed: { label: "Completed", variant: "outline" },
};

export const bookingStatusLabel = (value: BookingStatus) => status[value].label;

export function BookingStatusBadge({ value }: { value: BookingStatus }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}

export function ArchivedBadge() {
  return <Badge variant="warning">Archived</Badge>;
}
