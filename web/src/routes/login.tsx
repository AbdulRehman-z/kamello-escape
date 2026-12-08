import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SignInPage } from "@/features/auth/sign-in-page";
import { skipIfSignedIn } from "@/lib/auth";

// C01 Client login
export const Route = createFileRoute("/login")({
  validateSearch: z.object({
    redirect: z.string().optional(),
    notice: z.enum(["password-reset", "session-ended"]).optional(),
  }),
  beforeLoad: skipIfSignedIn,
  component: function ClientLogin() {
    const { redirect, notice } = Route.useSearch();
    return <SignInPage audience="client" redirectTo={redirect} notice={notice} />;
  },
});
