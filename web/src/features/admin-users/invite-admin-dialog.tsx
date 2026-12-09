import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { staffRoleOptions } from "./labels";
import { refreshAdminUsers } from "./queries";

export function InviteAdminDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Invite admin
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        {/* Each opening starts with an empty form. */}
        {open && <InviteAdminForm onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function InviteAdminForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const name = readText(form, "name").trim();
      const email = readText(form, "email").trim();
      const role = staffRoleOptions.find((o) => o.value === readText(form, "role"))?.value;
      const problems: FieldErrors = {};
      if (!name) problems.name = ["Enter their full name."];
      if (!email) problems.email = ["Enter their work email."];
      if (!role) problems.role = ["Choose a role."];
      if (!role || Object.keys(problems).length > 0) throw validationError(problems);
      return (await readJson(client["admin-users"].$post({ json: { name, email, role } }))).data;
    },
    onSuccess: async (invited) => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `Invitation sent to ${invited.email}.` });
      onDone();
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const errors = {
    name: fieldError(mutation.error, "name"),
    email: fieldError(mutation.error, "email"),
    role: fieldError(mutation.error, "role"),
  };
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="pr-8">
        <DialogTitle>Invite admin</DialogTitle>
        <DialogDescription>
          They get an email with a link to set their password. It works once and expires in 72
          hours.
        </DialogDescription>
      </DialogHeader>
      <FormAlert error={mutation.error} />
      <FieldGroup className="flex flex-col gap-5">
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor="admin-name">Full name</FieldLabel>
          <Input
            id="admin-name"
            name="name"
            autoComplete="off"
            maxLength={200}
            aria-invalid={Boolean(errors.name)}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>
        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor="admin-email">Work email</FieldLabel>
          <Input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="off"
            aria-invalid={Boolean(errors.email)}
          />
          <FieldError>{errors.email}</FieldError>
        </Field>
        <div className="flex flex-col gap-2">
          <RadioChoices
            legend="Role"
            name="role"
            options={staffRoleOptions}
            defaultValue="admin"
            error={errors.role}
          />
          <FieldDescription>
            Privileged admins manage admin accounts. Admins run daily operations.
          </FieldDescription>
        </div>
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Sending…" : "Send invitation"}
        </Button>
      </DialogFooter>
    </form>
  );
}
