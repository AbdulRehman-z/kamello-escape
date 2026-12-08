import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ResetPasswordPage } from "@/features/auth/reset-password-page";

// A03 Reset password
export const Route = createFileRoute("/admin/reset-password")({
  validateSearch: z.object({ token: z.string().optional(), error: z.string().optional() }),
  component: function AdminResetPassword() {
    const { token, error } = Route.useSearch();
    return <ResetPasswordPage audience="staff" token={token} linkError={error} />;
  },
});
