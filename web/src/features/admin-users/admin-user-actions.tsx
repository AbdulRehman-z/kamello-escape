import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, readJson, validationError } from "@/lib/api";
import { readText } from "@/lib/form";
import { canResendInvitation, staffRoleLabel, staffRoleOptions } from "./labels";
import { type AdminUserDto, refreshAdminUsers } from "./queries";

type Props = { adminUser: AdminUserDto };
type OpenDialog = "role" | "signOut" | "deactivate" | null;

// The menu keeps each row to one button. Destructive choices ask before they act.
export function AdminUserActions({ adminUser }: Props) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const close = () => setDialog(null);
  const failed = (title: string) => (error: Error) =>
    toast.add({ type: "error", title, description: error.message });

  const reactivate = useMutation({
    mutationFn: () =>
      readJson(
        client["admin-users"][":id"].$patch({
          param: { id: adminUser.id },
          json: { version: adminUser.version, active: true },
        }),
      ),
    onSuccess: async () => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `${adminUser.name} is reactivated.` });
    },
    onError: failed("Their access wasn't changed"),
  });
  const signOut = useMutation({
    mutationFn: () =>
      expectOk(
        client["admin-users"][":id"]["sign-out-everywhere"].$post({
          param: { id: adminUser.id },
        }),
      ),
    onSuccess: () => {
      close();
      toast.add({ type: "success", title: `${adminUser.name} is signed out everywhere.` });
    },
    onError: failed("They weren't signed out"),
  });
  const resend = useMutation({
    mutationFn: () =>
      readJson(client["admin-users"][":id"].invitations.$post({ param: { id: adminUser.id } })),
    onSuccess: async () => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `New invitation sent to ${adminUser.email}.` });
    },
    onError: failed("The invitation wasn't sent"),
  });

  const deactivated = adminUser.status === "deactivated";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="sm" aria-label={`Actions for ${adminUser.name}`} />}
        >
          Actions
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setDialog("role")}>Change role</DropdownMenuItem>
            {canResendInvitation(adminUser.status) && !deactivated && (
              <DropdownMenuItem disabled={resend.isPending} onClick={() => resend.mutate()}>
                Send a new invitation
              </DropdownMenuItem>
            )}
            {adminUser.status === "active" && (
              <DropdownMenuItem onClick={() => setDialog("signOut")}>
                Sign out everywhere
              </DropdownMenuItem>
            )}
            {deactivated ? (
              <DropdownMenuItem disabled={reactivate.isPending} onClick={() => reactivate.mutate()}>
                Reactivate
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("deactivate")}>
                Deactivate
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={dialog === "deactivate"} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent>
          {/* Mounted only while open, so each opening starts with an empty reason. */}
          {dialog === "deactivate" && <DeactivateForm adminUser={adminUser} onDone={close} />}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dialog === "signOut"} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign {adminUser.name} out everywhere?</AlertDialogTitle>
            <AlertDialogDescription>
              Every browser they're signed in on is signed out. They can sign in again with their
              password. Use this if a device is lost or a password may be known to someone else.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              {signOut.isPending && <Spinner data-icon="inline-start" />}
              Sign out everywhere
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={dialog === "role"} onOpenChange={(open) => !open && close()}>
        <DialogContent className="sm:max-w-md">
          {dialog === "role" && <RoleForm adminUser={adminUser} onDone={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

// The design asks for a reason (design PDF page 65). It is kept in the audit event.
function DeactivateForm({ adminUser, onDone }: Props & { onDone: () => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const reason = readText(form, "reason").trim();
      if (!reason) throw validationError({ reason: ["Say why you're deactivating them."] });
      return readJson(
        client["admin-users"][":id"].$patch({
          param: { id: adminUser.id },
          json: { version: adminUser.version, active: false, reason },
        }),
      );
    },
    onSuccess: async () => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `${adminUser.name} is deactivated.` });
      onDone();
    },
  });
  const reasonError = fieldError(mutation.error, "reason");
  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>Deactivate {adminUser.name}?</AlertDialogTitle>
        <AlertDialogDescription>
          They're signed out at once and can't sign in again until a privileged admin reactivates
          them. Their past work stays as it is.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <FormAlert
        error={mutation.error}
        conflict={{ subject: "admin", onReload: () => refreshAdminUsers(queryClient) }}
      />
      <Field data-invalid={Boolean(reasonError)}>
        <FieldLabel htmlFor="deactivate-reason">Reason</FieldLabel>
        <Textarea
          id="deactivate-reason"
          name="reason"
          maxLength={500}
          aria-invalid={Boolean(reasonError)}
        />
        {reasonError ? (
          <FieldError>{reasonError}</FieldError>
        ) : (
          <FieldDescription>
            Kept in the audit log. For example, "Left the agency".
          </FieldDescription>
        )}
      </Field>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Deactivate {adminUser.name}
        </Button>
      </AlertDialogFooter>
    </form>
  );
}

function RoleForm({ adminUser, onDone }: Props & { onDone: () => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const role = staffRoleOptions.find((o) => o.value === form.get("role"))?.value;
      if (!role) throw new Error("Choose a role.");
      return readJson(
        client["admin-users"][":id"].$patch({
          param: { id: adminUser.id },
          json: { version: adminUser.version, role },
        }),
      );
    },
    onSuccess: async ({ data }) => {
      await refreshAdminUsers(queryClient);
      toast.add({
        type: "success",
        title: `${data.name} is now ${staffRoleLabel[data.role].toLowerCase()}.`,
      });
      onDone();
    },
  });
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="pr-8">
        <DialogTitle>Change {adminUser.name}'s role</DialogTitle>
        <DialogDescription>
          Privileged admins manage admin accounts. Admins run daily operations.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={mutation.error}
        conflict={{ subject: "admin", onReload: () => refreshAdminUsers(queryClient) }}
      />
      <RadioChoices
        legend="Role"
        name="role"
        options={staffRoleOptions}
        defaultValue={adminUser.role === "owner" ? "owner" : "admin"}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Save role
        </Button>
      </DialogFooter>
    </form>
  );
}
