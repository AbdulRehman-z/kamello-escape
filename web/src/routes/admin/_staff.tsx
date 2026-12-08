import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin-shell";
import { requireStaff } from "@/lib/auth";

// Every signed-in admin page sits inside this layout. Staff only; clients go to their portal.
export const Route = createFileRoute("/admin/_staff")({
  beforeLoad: requireStaff,
  component: function StaffLayout() {
    const { user } = Route.useRouteContext();
    return (
      <AdminShell user={user}>
        <Outlet />
      </AdminShell>
    );
  },
});
