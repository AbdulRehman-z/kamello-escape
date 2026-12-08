import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/features/auth/forgot-password-page";

// A02 Forgot password
export const Route = createFileRoute("/admin/forgot-password")({
  component: () => <ForgotPasswordPage audience="staff" />,
});
