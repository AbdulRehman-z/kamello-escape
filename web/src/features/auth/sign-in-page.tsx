import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { FormAlert } from "@/components/form-alert";
import { PasswordInput } from "@/components/password-input";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, fieldError } from "@/lib/api";
import { destinationAfterSignIn, sessionQuery, signIn } from "@/lib/auth";
import { readText, requireValues, useFocusFirstInvalid } from "@/lib/form";
import { type Audience, authPaths } from "./audience";
import { AuthHeading, AuthLayout } from "./auth-layout";

const copy = {
  staff: {
    title: "Sign in",
    lead: "Staff access to clients, bookings and payments.",
    emailLabel: "Work email",
    footnote: "Accounts are created by a privileged admin. There is no public sign-up.",
  },
  client: {
    title: "Sign in to your trips",
    lead: "See your bookings and documents, and pay online.",
    emailLabel: "Email",
    footnote:
      "New to Ka'Mello? Your agent sends an invitation email to set up your account. Lost it? Ask your agent for a new one.",
  },
};

export type SignInNotice = "password-reset" | "session-ended";

const noticeText: Record<SignInNotice, string> = {
  "password-reset": "Password saved. Sign in with your new password.",
  "session-ended": "Your session ended. Sign in again to continue.",
};

type SignInPageProps = { audience: Audience; redirectTo?: string; notice?: SignInNotice };

export function SignInPage({ audience, redirectTo, notice }: SignInPageProps) {
  const text = copy[audience];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const values = { email: readText(form, "email"), password: readText(form, "password") };
      requireValues(values, { email: "Enter your email.", password: "Enter your password." });
      await signIn(values.email, values.password);
      const user = await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
      if (!user) {
        // The API accepted the password but the browser did not keep the cookie.
        throw new ApiError(
          0,
          "NO_SESSION",
          "Your browser blocked the sign-in. Allow cookies for this site, then try again.",
        );
      }
      return user;
    },
    onSuccess: (user) =>
      navigate({ href: destinationAfterSignIn(user, redirectTo), replace: true }),
  });
  useFocusFirstInvalid(formRef, mutation.error);

  const emailError = fieldError(mutation.error, "email");
  const passwordError = fieldError(mutation.error, "password");

  return (
    <AuthLayout audience={audience}>
      <AuthHeading title={text.title} lead={text.lead} />
      {notice && !mutation.error && (
        <Alert variant={notice === "password-reset" ? "highlight" : "default"}>
          <AlertTitle>{noticeText[notice]}</AlertTitle>
        </Alert>
      )}
      <FormAlert error={mutation.error} />
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <FieldGroup className="gap-5">
          <Field data-invalid={Boolean(emailError)}>
            <FieldLabel htmlFor="email">{text.emailLabel}</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              aria-invalid={Boolean(emailError)}
            />
            <FieldError>{emailError}</FieldError>
          </Field>
          <Field data-invalid={Boolean(passwordError)}>
            <div className="flex items-center justify-between gap-4">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Link
                to={authPaths[audience].forgotPassword}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              aria-invalid={Boolean(passwordError)}
            />
            <FieldError>{passwordError}</FieldError>
          </Field>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Signing in…" : "Sign in"}
          </Button>
        </FieldGroup>
      </form>
      <p className="text-xs text-muted-foreground">{text.footnote}</p>
    </AuthLayout>
  );
}
