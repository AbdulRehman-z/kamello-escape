import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export function ClientNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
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
