import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function ClientNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Client not found</EmptyTitle>
        <EmptyDescription>The link may be wrong, or the address was mistyped.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/clients" className={buttonVariants()}>
          Back to clients
        </Link>
      </EmptyContent>
    </Empty>
  );
}
