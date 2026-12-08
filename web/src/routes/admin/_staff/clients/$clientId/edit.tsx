import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { BackLink } from "@/components/back-link";
import { ConflictNotice, plainValue } from "@/components/conflict-notice";
import { FormAlert } from "@/components/form-alert";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ClientFields, readClientFields } from "@/features/clients/client-fields";
import { ClientNotFound } from "@/features/clients/client-not-found";
import { type ClientDto, clientQuery } from "@/features/clients/queries";
import { ApiError, client, isGone, readJson } from "@/lib/api";
import { type ConflictMerge, useConflictMerge } from "@/lib/conflict";
import { readText, useFocusFirstInvalid } from "@/lib/form";

// A11 Edit client
export const Route = createFileRoute("/admin/_staff/clients/$clientId/edit")({
  component: EditClientPage,
});

function EditClientPage() {
  const { clientId } = Route.useParams();
  const query = useQuery(clientQuery(clientId));
  const back = (
    <BackLink to="/admin/clients/$clientId" params={{ clientId }}>
      Back to profile
    </BackLink>
  );

  if (query.isPending) {
    return (
      <LoadingPage label="Loading client" back={back}>
        <Skeleton className="h-80 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This client didn't load"
          onRetry={() => query.refetch()}
          notFound={<ClientNotFound />}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title="Edit client"
        description={`${query.data.name}. Changes are recorded in the audit log.`}
      />
      <EditClient record={query.data} onReload={() => query.refetch()} />
    </>
  );
}

const editableStatuses = ["active", "inactive"] as const;
const statusItems = [
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
];

// Names and values for the notice after "Load their changes".
const fieldLabels: Record<string, string> = {
  name: "Full name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  status: "Status",
};
const statusLabel: Record<string, string> = {
  active: "Active",
  inactive: "Inactive",
  archived: "Archived",
};

// Holds what the person typed when a save loses the race, so loading the newer version keeps it.
function EditClient({ record, onReload }: { record: ClientDto; onReload: () => void }) {
  const merge = useConflictMerge(record);
  return (
    // A new version (after "Load their changes") remounts the form with the merged values.
    <EditForm key={record.version} record={record} merge={merge} onReload={onReload} />
  );
}

type EditFormProps = { record: ClientDto; merge: ConflictMerge<ClientDto>; onReload: () => void };

function EditForm({ record, merge, onReload }: EditFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const archived = record.status === "archived";

  const readValues = (form: FormData) => ({
    ...readClientFields(form),
    // Archived clients keep their status here; Restore on the profile brings them back.
    status: editableStatuses.find((value) => value === readText(form, "status")),
  });
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      readJson(
        client.clients[":id"].$patch({
          param: { id: record.id },
          json: { ...readValues(form), version: record.version },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      toast.add({ type: "success", title: "Changes saved." });
      navigate({ to: "/admin/clients/$clientId", params: { clientId: record.id } });
    },
    onError: (error, form) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        merge.keepMine(readValues(form));
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);

  return (
    <Card className="max-w-3xl">
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <CardContent className="flex flex-col gap-5">
          {merge.changes && (
            <ConflictNotice
              changes={merge.changes}
              theirs={record}
              labels={fieldLabels}
              format={(field, value) =>
                field === "status" && typeof value === "string"
                  ? (statusLabel[value] ?? value)
                  : plainValue(value)
              }
            />
          )}
          <FormAlert error={mutation.error} conflict={{ subject: "client", onReload }} />
          <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <ClientFields
              defaults={merge.defaults}
              error={mutation.error}
              emailHint="The client signs in with this email, so changing it changes their sign-in."
            />
            {archived ? (
              <Field className="md:col-span-2">
                <FieldLabel>Status</FieldLabel>
                <FieldDescription>
                  Archived. Restore the client from their profile to make them active again.
                </FieldDescription>
              </Field>
            ) : (
              <Field>
                <FieldLabel htmlFor="status">Status</FieldLabel>
                <Select name="status" items={statusItems} defaultValue={merge.defaults.status}>
                  <SelectTrigger id="status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {statusItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Inactive clients can still sign in. To close an account, archive it.
                </FieldDescription>
              </Field>
            )}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t">
          <Link
            to="/admin/clients/$clientId"
            params={{ clientId: record.id }}
            className={buttonVariants({ variant: "ghost" })}
          >
            Cancel
          </Link>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Saving…" : "Save changes"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
