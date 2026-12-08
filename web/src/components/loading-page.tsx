import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

// Skeleton for a page whose record is loading. Screen readers hear `label`.
export function LoadingPage({
  label,
  back,
  children,
}: {
  label: string;
  back: ReactNode;
  children: ReactNode;
}) {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{label}</span>
      {back}
      <Skeleton className="h-9 w-72 max-w-full" />
      {children}
    </div>
  );
}
