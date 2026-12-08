import { useMutation } from "@tanstack/react-query";
import { MailIcon } from "lucide-react";
import { useRef } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { fieldError } from "@/lib/api";
import { requestPasswordReset } from "@/lib/auth";
import { readText, requireValues, useFocusFirstInvalid } from "@/lib/form";
import { type Audience, authPaths } from "./audience";
import { AuthHeading, AuthLayout } from "./auth-layout";

const copy = {
  staff: {
    lead: "Enter your work email. If it belongs to an account, we'll send a reset link that works for 1 hour.",
    emailLabel: "Work email",
    footnote:
      "We show the same message whether or not the email has an account, so no one can check who does.",
  },
  client: {
    lead: "Enter the email you sign in with. We'll send a reset link that works for 1 hour.",
    emailLabel: "Email",
    footnote: "No email after 10 minutes? Check your spam folder, or ask your agent for help.",
  },
};

export function ForgotPasswordPage({ audience }: { audience: Audience }) {
  const text = copy[audience];
  const paths = authPaths[audience];
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const email = readText(form, "email").trim();
      requireValues({ email }, { email: "Enter your email." });
      await requestPasswordReset(email, paths.resetPassword);
      return email;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const emailError = fieldError(mutation.error, "email");

  return (
    <AuthLayout audience={audience}>
      <BackLink to={paths.signIn}>Back to sign in</BackLink>
      <AuthHeading title="Reset your password" lead={text.lead} />
      {mutation.isSuccess ? (
        <Alert variant="highlight" role="status">
          <MailIcon />
          <AlertTitle>Check your email.</AlertTitle>
          <AlertDescription>
            If an account exists for {mutation.data}, a reset link is on its way. It can take a few
            minutes.
          </AlertDescription>
        </Alert>
      ) : (
        <>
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
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Sending…" : "Send reset link"}
              </Button>
            </FieldGroup>
          </form>
        </>
      )}
      <p className="text-xs text-muted-foreground">{text.footnote}</p>
    </AuthLayout>
  );
}
