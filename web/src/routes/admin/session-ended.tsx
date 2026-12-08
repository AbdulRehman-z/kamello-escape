import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { cn } from "@/lib/utils";

// A04 Access/session error: the session ended while working. Shows no protected data.
// (The "no permission" case is drawn inside the page that was refused; see AccessDenied.)
export const Route = createFileRoute("/admin/session-ended")({
  // The page the session ended on. Sign-in checks it is a safe, same-site path before using it.
  validateSearch: z.object({ redirect: z.string().optional() }),
  component: function SessionEndedPage() {
    const { redirect } = Route.useSearch();
    return (
      <AuthLayout audience="staff">
        <AuthHeading
          title="Your session has ended"
          lead="You were signed out after 7 days without activity, or because your password changed or your access was removed. Changes you had not saved were not kept."
        />
        <Link to="/admin/login" search={{ redirect }} className={cn(buttonVariants(), "w-fit")}>
          Sign in again
        </Link>
      </AuthLayout>
    );
  },
});
