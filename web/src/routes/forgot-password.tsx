import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/features/auth/forgot-password-page";

// C03 Forgot password
export const Route = createFileRoute("/forgot-password")({
  component: () => <ForgotPasswordPage audience="client" />,
});
