import { Badge } from "@/components/ui/badge";
import type { LegDirection, QuoteStatus, RequestStatus, TransferType } from "./queries";
import type { DriverStatus, LegStatus, Transfer, TransferStatus } from "./trip-queries";

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

export const transferTypes = [
  "arrival",
  "departure",
  "round_trip",
] as const satisfies readonly TransferType[];

export const transferTypeLabel: Record<TransferType, string> = {
  arrival: "Arrival",
  departure: "Departure",
  round_trip: "Round trip",
};

const requestStatus: Record<RequestStatus, { label: string; variant: BadgeVariant }> = {
  new: { label: "New", variant: "info" },
  quoted: { label: "Quoted", variant: "warning" },
  expired: { label: "Expired", variant: "secondary" },
  declined: { label: "Declined", variant: "outline" },
  accepted: { label: "Accepted", variant: "success" },
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function RequestStatusBadge({ value }: { value: RequestStatus }) {
  return <Badge variant={requestStatus[value].variant}>{requestStatus[value].label}</Badge>;
}

const quoteStatus: Record<QuoteStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: "Draft", variant: "secondary" },
  sent: { label: "Sent", variant: "info" },
  expired: { label: "Expired", variant: "secondary" },
  declined: { label: "Declined", variant: "outline" },
  accepted: { label: "Accepted", variant: "success" },
};

export function QuoteStatusBadge({ value }: { value: QuoteStatus }) {
  return <Badge variant={quoteStatus[value].variant}>{quoteStatus[value].label}</Badge>;
}

// On a round trip the departure leg is the guest's return.
export const legLabel = (direction: LegDirection, legCount: number) => {
  if (direction === "arrival") return "Arrival";
  return legCount === 2 ? "Return" : "Departure";
};

export const routeText = (request: {
  transferType: TransferType;
  pickup: string;
  dropoff: string;
}) => `${request.pickup} ${request.transferType === "round_trip" ? "↔" : "→"} ${request.dropoff}`;

export const partyText = (passengers: number, bags: number | null) =>
  bags === null ? `${passengers} pax` : `${passengers} pax · ${bags} bags`;

export const driverStatusLabel: Record<DriverStatus, string> = {
  active: "Active",
  inactive: "Inactive",
};

export function DriverStatusBadge({ value }: { value: DriverStatus }) {
  return (
    <Badge variant={value === "active" ? "success" : "secondary"}>{driverStatusLabel[value]}</Badge>
  );
}

const legStatus: Record<LegStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending", variant: "warning" },
  assigned: { label: "Assigned", variant: "info" },
  completed: { label: "Done", variant: "success" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function LegStatusBadge({ value }: { value: LegStatus }) {
  return <Badge variant={legStatus[value].variant}>{legStatus[value].label}</Badge>;
}

export const transferStatusLabel: Record<TransferStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const transferStatusVariant: Record<TransferStatus, BadgeVariant> = {
  scheduled: "info",
  in_progress: "warning",
  completed: "success",
  cancelled: "outline",
};

export function TransferStatusBadge({ value }: { value: TransferStatus }) {
  return <Badge variant={transferStatusVariant[value]}>{transferStatusLabel[value]}</Badge>;
}

export type ExpenseCategory = Transfer["expenses"][number]["category"];

export const expenseCategories = [
  "fuel",
  "tolls",
  "parking",
  "airport_fee",
  "other",
] as const satisfies readonly ExpenseCategory[];

export const expenseCategoryLabel: Record<ExpenseCategory, string> = {
  fuel: "Fuel",
  tolls: "Tolls",
  parking: "Parking",
  airport_fee: "Airport fee",
  other: "Other",
};
