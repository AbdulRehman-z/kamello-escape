import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function SupplierNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Supplier not found</EmptyTitle>
        <EmptyDescription>The link may be wrong, or the address was mistyped.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/suppliers" className={buttonVariants()}>
          Back to suppliers
        </Link>
      </EmptyContent>
    </Empty>
  );
}
