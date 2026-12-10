import { Badge } from "@/components/ui/badge";
import type {
  BookingStatus,
  BookingType,
  ComponentDto,
  DocumentCategory,
  PassengerDto,
} from "./queries";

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

export type ComponentType = ComponentDto["type"];
type ComponentStatus = ComponentDto["status"];

export const componentTypes = [
  "flight",
  "hotel",
  "cruise",
  "transport",
  "other",
] as const satisfies readonly ComponentType[];

export const componentTypeLabel: Record<ComponentType, string> = {
  flight: "Flight",
  hotel: "Hotel",
  cruise: "Cruise",
  transport: "Transport",
  other: "Other",
};

export const componentStatuses = [
  "pending",
  "partially_paid",
  "paid",
  "booked",
  "confirmed",
] as const satisfies readonly ComponentStatus[];

const componentStatus: Record<ComponentStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending", variant: "secondary" },
  partially_paid: { label: "Partially paid", variant: "warning" },
  paid: { label: "Paid", variant: "info" },
  booked: { label: "Booked", variant: "info" },
  confirmed: { label: "Confirmed", variant: "success" },
};

export const componentStatusLabel = (value: ComponentStatus) => componentStatus[value].label;

export function ComponentStatusBadge({ value }: { value: ComponentStatus }) {
  return <Badge variant={componentStatus[value].variant}>{componentStatus[value].label}</Badge>;
}

type PassengerType = PassengerDto["type"];

export const passengerTypes = [
  "adult",
  "child",
  "infant",
] as const satisfies readonly PassengerType[];

export const passengerTypeLabel: Record<PassengerType, string> = {
  adult: "Adult",
  child: "Child (2–11)",
  infant: "Infant (under 2)",
};

export const documentCategories = [
  "confirmation",
  "itinerary",
  "ticket",
  "voucher",
  "signed_agreement",
  "supplier_record",
  "other",
] as const satisfies readonly DocumentCategory[];

export const documentCategoryLabel: Record<DocumentCategory, string> = {
  confirmation: "Confirmation",
  itinerary: "Itinerary",
  ticket: "Ticket",
  voucher: "Voucher",
  signed_agreement: "Signed agreement",
  supplier_record: "Supplier record",
  other: "Other",
};
