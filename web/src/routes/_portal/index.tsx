import { createFileRoute } from "@tanstack/react-router";
import { firstName } from "@/lib/format";

// Portal home. C05 Client dashboard replaces this in Stage 3, once bookings exist.
export const Route = createFileRoute("/_portal/")({
  component: function PortalHome() {
    const { user } = Route.useRouteContext();
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Welcome, {firstName(user.name)}
        </h1>
        <p className="text-base text-muted-foreground">
          Your trips, documents and payments will appear here.
        </p>
      </div>
    );
  },
});
