import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/_staff/transport/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/transport/requests" });
  },
});
