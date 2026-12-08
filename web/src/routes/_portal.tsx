import { createFileRoute, Outlet } from "@tanstack/react-router";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSignOut } from "@/features/auth/use-sign-out";
import { requireClient } from "@/lib/auth";

// The client portal frame. Clients only; staff are sent to the admin console.
export const Route = createFileRoute("/_portal")({
  beforeLoad: requireClient,
  component: PortalFrame,
});

function PortalFrame() {
  const { user } = Route.useRouteContext();
  const signOut = useSignOut("client");
  return (
    <div className="min-h-svh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-3">
            <BrandMark />
            <span className="font-semibold">Ka'Mello Escapes</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden truncate text-muted-foreground sm:block">{user.name}</span>
            <Button variant="outline" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
              {signOut.isPending && <Spinner data-icon="inline-start" />}
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
        <Outlet />
      </main>
    </div>
  );
}
