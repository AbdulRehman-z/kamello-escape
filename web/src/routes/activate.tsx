import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon, InfoIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { type Audience, authPaths } from "@/features/auth/audience";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { checkNewPassword, PasswordFields } from "@/features/auth/password-fields";
import { ApiError, client, expectOk, readJson, validationError } from "@/lib/api";
import { homeFor, sessionQuery, signIn } from "@/lib/auth";
import { readText, useFocusFirstInvalid } from "@/lib/form";

// C02 Invitation activation. The emailed link is /activate#token=...; the token sits after
// the # so it never reaches a server log.
export const Route = createFileRoute("/activate")({ component: ActivatePage });

const tokenFromHash = (hash: string) => new URLSearchParams(hash.replace(/^#/, "")).get("token");

function ActivatePage() {
  const hash = useLocation({ select: (location) => location.hash });
  // Read once. After activation the router moves to the admin or the portal, and the URL loses
  // its #token a moment before this page unmounts; re-reading it then would flash "can't be used".
  const [token] = useState(() => tokenFromHash(hash) ?? "");
  const preview = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => readJson(client.auth.activate.preview.$post({ json: { token } })),
    enabled: token.length > 0,
    retry: false,
  });

  // A token cut short (say, by a chat app wrapping the link) fails validation. It is just as
  // unusable as an expired one, and "Try again" would never fix it.
  const refused =
    preview.error instanceof ApiError &&
    (preview.error.code === "INVITATION_INVALID" || preview.error.code === "VALIDATION_FAILED");
  if (!token || refused) {
    return <InvitationUnusable audience="client" />;
  }
  if (preview.isPending) {
    return (
      <AuthLayout audience="client">
        <p role="status" className="flex items-center gap-3 text-base">
          <Spinner />
          Checking your invitation…
        </p>
      </AuthLayout>
    );
  }
  if (preview.isError) {
    return (
      <AuthLayout audience="client">
        <AuthHeading title="We couldn't check your invitation" lead={preview.error.message} />
        <Button onClick={() => preview.refetch()}>Try again</Button>
      </AuthLayout>
    );
  }
  const { name, email, audience } = preview.data.data;
  return <CreateAccount token={token} name={name} email={email} audience={audience} />;
}

function InvitationUnusable({ audience }: { audience: Audience }) {
  const askFor =
    audience === "staff"
      ? "Ask a privileged admin for a new invitation."
      : "Ask your agent for a new invitation.";
  return (
    <AuthLayout audience={audience}>
      <AuthHeading
        title="This invitation can't be used"
        lead="Invitation links expire after 72 hours and work only once. This one has expired, was replaced by a newer link, or was already used."
      />
      <Alert>
        <InfoIcon />
        <AlertDescription>
          {askFor} If you already set a password,{" "}
          <Link
            to={authPaths[audience].signIn}
            className="font-medium text-foreground underline underline-offset-4"
          >
            sign in
          </Link>{" "}
          instead.
        </AlertDescription>
      </Alert>
    </AuthLayout>
  );
}

type CreateAccountProps = { token: string; name: string; email: string; audience: Audience };

function CreateAccount({ token, name, email, audience }: CreateAccountProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const password = readText(form, "newPassword");
      const problems = checkNewPassword(password, readText(form, "confirmPassword"));
      if (Object.keys(problems).length > 0) throw validationError(problems);
      await expectOk(client.auth.activate.$post({ json: { token, password } }));
      // The account exists now. Sign in with the new password so they land where they work.
      await signIn(email, password).catch(() => undefined);
      return queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    },
    onSuccess: (user) => {
      // Staff land in the admin, clients in the portal. If signing in failed, the sign-in page.
      navigate({ to: user ? homeFor(user) : authPaths[audience].signIn, replace: true });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);

  const errorCode = mutation.error instanceof ApiError ? mutation.error.code : undefined;
  if (errorCode === "INVITATION_INVALID") return <InvitationUnusable audience={audience} />;
  const fieldErrors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {};
  // The API names the field "password"; this form calls it newPassword.
  const passwordErrors = {
    ...fieldErrors,
    newPassword: fieldErrors.newPassword ?? fieldErrors.password ?? [],
  };

  return (
    <AuthLayout audience={audience}>
      <AuthHeading
        title={`Welcome, ${name}`}
        lead="Choose a password to finish setting up your Ka'Mello Escapes account."
      />
      {errorCode === "EMAIL_IN_USE" ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>{mutation.error?.message}</AlertTitle>
        </Alert>
      ) : (
        <FormAlert error={mutation.error} />
      )}
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" value={email} readOnly autoComplete="username" />
            <FieldDescription>You'll sign in with this email.</FieldDescription>
          </Field>
          <PasswordFields
            newLabel="Password"
            confirmLabel="Confirm password"
            errors={passwordErrors}
          />
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Creating account…" : "Create account"}
          </Button>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}
