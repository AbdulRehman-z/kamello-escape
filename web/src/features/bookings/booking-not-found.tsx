import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function BookingNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Booking not found</EmptyTitle>
        <EmptyDescription>The link may be wrong, or the address was mistyped.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/bookings" className={buttonVariants()}>
          Back to bookings
        </Link>
      </EmptyContent>
    </Empty>
  );
}
