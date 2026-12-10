import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router";
import { CircleAlertIcon, SearchXIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export type RouterContext = { queryClient: QueryClient };

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
});

function FullPageMessage({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action: React.ReactNode;
}) {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          {icon}
          <EmptyTitle className="text-xl font-semibold">{title}</EmptyTitle>
          <EmptyDescription>{body}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{action}</EmptyContent>
      </Empty>
    </main>
  );
}

function NotFound() {
  return (
    <FullPageMessage
      icon={
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
      }
      title="Page not found"
      body="The address may be mistyped, or the page has moved."
      action={
        <Link to="/" className={buttonVariants()}>
          Go to the start page
        </Link>
      }
    />
  );
}

// Last resort for a page that failed to load or crashed while drawing.
function RouteError() {
  return (
    <FullPageMessage
      icon={
        <EmptyMedia variant="icon" className="bg-destructive/10 text-destructive">
          <CircleAlertIcon />
        </EmptyMedia>
      }
      title="This page didn't load"
      body="The connection dropped or something went wrong on our side. Nothing was changed."
      action={<Button onClick={() => window.location.reload()}>Reload the page</Button>}
    />
  );
}
