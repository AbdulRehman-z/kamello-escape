import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SignInPage } from "@/features/auth/sign-in-page";
import { skipIfSignedIn } from "@/lib/auth";

// A01 Admin login
export const Route = createFileRoute("/admin/login")({
  validateSearch: z.object({
    redirect: z.string().optional(),
    notice: z.enum(["password-reset"]).optional(),
  }),
  beforeLoad: skipIfSignedIn,
  component: function AdminLogin() {
    const { redirect, notice } = Route.useSearch();
    return <SignInPage audience="staff" redirectTo={redirect} notice={notice} />;
  },
});
