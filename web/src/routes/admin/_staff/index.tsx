import { createFileRoute, redirect } from "@tanstack/react-router";

// /admin opens the client list until the dashboard (A05) arrives in Stage 4.
export const Route = createFileRoute("/admin/_staff/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/clients" });
  },
});
