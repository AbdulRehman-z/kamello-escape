import type { SupplierCategory } from "./queries";

export const supplierCategories = [
  "airline",
  "cruise_line",
  "hotel",
  "resort",
  "tour_operator",
  "transport",
  "host_agency",
  "other",
] as const satisfies readonly SupplierCategory[];

export const supplierCategoryLabel: Record<SupplierCategory, string> = {
  airline: "Airline",
  cruise_line: "Cruise line",
  hotel: "Hotel",
  resort: "Resort",
  tour_operator: "Tour operator",
  transport: "Transport",
  host_agency: "Host agency",
  other: "Other",
};
