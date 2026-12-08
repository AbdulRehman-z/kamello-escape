import { CheckIcon, DotIcon } from "lucide-react";
import { useState } from "react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

export const MIN_PASSWORD_LENGTH = 12;

// The same rules the API applies, checked before sending so the person sees them at once.
export function checkNewPassword(password: string, confirmation: string): FieldErrors {
  const errors: FieldErrors = {};
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.newPassword = [`Use at least ${MIN_PASSWORD_LENGTH} characters.`];
  } else if (password !== confirmation) {
    errors.confirmPassword = ["The two passwords do not match."];
  }
  return errors;
}

type PasswordFieldsProps = {
  newLabel: string;
  confirmLabel: string;
  errors: FieldErrors;
};

// New password and confirmation, with a live checklist of the rules.
// Inputs are named newPassword and confirmPassword.
export function PasswordFields({ newLabel, confirmLabel, errors }: PasswordFieldsProps) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const newError = errors.newPassword?.[0];
  const confirmError = errors.confirmPassword?.[0];
  const rules = [
    {
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      met: password.length >= MIN_PASSWORD_LENGTH,
    },
    { label: "Both entries match", met: password.length > 0 && password === confirmation },
  ];

  return (
    <>
      <Field data-invalid={Boolean(newError)}>
        <FieldLabel htmlFor="newPassword">{newLabel}</FieldLabel>
        <Input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          aria-invalid={Boolean(newError)}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <FieldError>{newError}</FieldError>
      </Field>
      <Field data-invalid={Boolean(confirmError)}>
        <FieldLabel htmlFor="confirmPassword">{confirmLabel}</FieldLabel>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          aria-invalid={Boolean(confirmError)}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        <FieldError>{confirmError}</FieldError>
      </Field>
      <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        {rules.map((rule) => (
          <li
            key={rule.label}
            className={cn("flex items-center gap-2", rule.met && "text-success")}
          >
            {rule.met ? <CheckIcon className="size-3.5" /> : <DotIcon className="size-3.5" />}
            <span className="sr-only">{rule.met ? "Done:" : "Still needed:"}</span>
            {rule.label}
          </li>
        ))}
      </ul>
    </>
  );
}
