import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ResetPasswordPage } from "@/features/auth/reset-password-page";

// C04 Reset password
export const Route = createFileRoute("/reset-password")({
  validateSearch: z.object({ token: z.string().optional(), error: z.string().optional() }),
  component: function ClientResetPassword() {
    const { token, error } = Route.useSearch();
    return <ResetPasswordPage audience="client" token={token} linkError={error} />;
  },
});
