import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useRef } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, validationError } from "@/lib/api";
import { resetPassword } from "@/lib/auth";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { type Audience, authPaths } from "./audience";
import { AuthHeading, AuthLayout } from "./auth-layout";
import { checkNewPassword, PasswordFields } from "./password-fields";

const lead: Record<Audience, string> = {
  staff: "This link works once. After you save, you'll be signed out everywhere else.",
  client: "This link works once. After you save, you'll be signed out on your other devices.",
};

type ResetPasswordPageProps = {
  audience: Audience;
  // From the emailed link. Better Auth adds error=INVALID_TOKEN instead when the link is bad.
  token?: string;
  linkError?: string;
};

function ExpiredLink({ audience }: { audience: Audience }) {
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>This reset link has expired or was already used.</AlertTitle>
      <AlertDescription>
        Links last 1 hour and work once.{" "}
        <Link
          to={authPaths[audience].forgotPassword}
          className="font-medium underline underline-offset-4"
        >
          Request a new one
        </Link>
        .
      </AlertDescription>
    </Alert>
  );
}

export function ResetPasswordPage({ audience, token, linkError }: ResetPasswordPageProps) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const password = readText(form, "newPassword");
      const problems = checkNewPassword(password, readText(form, "confirmPassword"));
      if (Object.keys(problems).length > 0) throw validationError(problems);
      await resetPassword(token ?? "", password);
    },
    onSuccess: () =>
      navigate({
        to: authPaths[audience].signIn,
        search: { notice: "password-reset" },
        replace: true,
      }),
  });
  useFocusFirstInvalid(formRef, mutation.error);

  const linkIsBad =
    !token ||
    Boolean(linkError) ||
    (mutation.error instanceof ApiError && mutation.error.code === "INVALID_TOKEN");
  const fieldErrors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {};

  return (
    <AuthLayout audience={audience}>
      <AuthHeading title="Choose a new password" lead={lead[audience]} />
      {linkIsBad ? (
        <ExpiredLink audience={audience} />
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
              <PasswordFields
                newLabel="New password"
                confirmLabel="Confirm new password"
                errors={fieldErrors}
              />
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Saving…" : "Save password"}
              </Button>
            </FieldGroup>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
