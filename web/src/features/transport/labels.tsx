import type { TransferType } from "./queries";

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
