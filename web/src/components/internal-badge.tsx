import { Badge } from "@/components/ui/badge";

// Marks figures clients must never see: costs, commission, driver pay and profit.
export function InternalBadge() {
  return <Badge variant="highlight">Internal</Badge>;
}
