import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { isGone } from "@/lib/api";
import { type Transfer, transferQuery } from "./trip-queries";

type TransferPageProps = {
  transferId: string;
  // Shown until the transfer loads.
  title: string;
  children: (transfer: Transfer) => ReactNode;
};

// Loads one transfer for A32 and A35, and handles loading, not found and failure.
export function TransferPage({ transferId, title, children }: TransferPageProps) {
  const query = useQuery(transferQuery(transferId));
  if (query.isPending) {
    return (
      <>
        <PageHeader title={title} />
        <div role="status" className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <span className="sr-only">Loading the transfer</span>
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <PageHeader title={title} />
        <Card>
          <ErrorState
            error={query.error}
            title="This transfer didn't load"
            onRetry={() => query.refetch()}
            notFound={
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchXIcon />
                  </EmptyMedia>
                  <EmptyTitle>We couldn't find this transfer</EmptyTitle>
                  <EmptyDescription>Open it again from the requests list.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Link
                    to="/admin/transport/requests"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Go to requests
                  </Link>
                </EmptyContent>
              </Empty>
            }
          />
        </Card>
      </>
    );
  }
  return children(query.data);
}
