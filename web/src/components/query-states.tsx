import { BanIcon, CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ApiError } from "@/lib/api";

// A04's "no permission" case: says so plainly and shows nothing from the refused record.
export function AccessDenied() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BanIcon />
        </EmptyMedia>
        <EmptyTitle>You don't have access to this</EmptyTitle>
        <EmptyDescription>Ask a privileged admin if you need it.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

type ErrorStateProps = {
  error: unknown;
  title: string;
  onRetry: () => void;
  // Shown instead of the default when the record does not exist (404).
  notFound?: ReactNode;
};

// For a failed load: says what went wrong and offers a retry.
export function ErrorState({ error, title, onRetry, notFound }: ErrorStateProps) {
  if (error instanceof ApiError && error.status === 403) return <AccessDenied />;
  if (notFound && error instanceof ApiError && error.status === 404) return notFound;
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="bg-destructive/10 text-destructive">
          <CircleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry}>Try again</Button>
      </EmptyContent>
    </Empty>
  );
}
