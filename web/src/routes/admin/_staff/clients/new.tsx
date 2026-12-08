import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ClientFields, readClientFields } from "@/features/clients/client-fields";
import { rememberFreshLink } from "@/features/clients/queries";
import { client, readJson } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { isSessionEnd } from "@/lib/query-client";

// A09 Create client
export const Route = createFileRoute("/admin/_staff/clients/new")({ component: NewClientPage });

const nextSteps = [
  ["The profile is created", "Staff can see it straight away."],
  [
    "The invitation is emailed",
    "It works once and expires in 72 hours. You can also copy it to WhatsApp.",
  ],
  ["The client sets a password", "They see only their own bookings and documents."],
  [
    "Identity check before the first payment",
    "Didit verifies a government ID, a selfie and liveness.",
  ],
];

function NewClientPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [sendInvitation, setSendInvitation] = useState(true);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const { data: created } = await readJson(
        client.clients.$post({ json: readClientFields(form) }),
      );
      if (!sendInvitation) return { created, invitation: null, invitationFailed: false };
      try {
        const { data: invitation } = await readJson(
          client.clients[":id"].invitations.$post({ param: { id: created.id } }),
        );
        return { created, invitation, invitationFailed: false };
      } catch (error) {
        // The client exists either way. Only a lost session should stop the flow.
        if (isSessionEnd(error)) throw error;
        return { created, invitation: null, invitationFailed: true };
      }
    },
    onSuccess: ({ created, invitation, invitationFailed }) => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      if (invitation) {
        rememberFreshLink(queryClient, created.id, invitation);
        toast.add({
          type: "success",
          title: `Client created. Invitation emailed to ${created.email}.`,
        });
        navigate({ to: "/admin/clients/$clientId/invitation", params: { clientId: created.id } });
        return;
      }
      if (invitationFailed) {
        toast.add({
          type: "warning",
          title: "Client created, but the invitation wasn't sent",
          description: "Send it from the client's invitation page.",
        });
      } else {
        toast.add({ type: "success", title: "Client created." });
      }
      navigate({ to: "/admin/clients/$clientId", params: { clientId: created.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);

  return (
    <>
      <PageHeader
        back={<BackLink to="/admin/clients">Clients</BackLink>}
        title="New client"
        description="Clients can't sign up themselves. They get access only through an invitation you send."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Client details</CardTitle>
          </CardHeader>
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
              <FormAlert error={mutation.error} />
              <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
                <ClientFields
                  error={mutation.error}
                  emailHint="The client signs in with this email. It must be unique."
                />
                <Field orientation="horizontal" className="md:col-span-2">
                  <Checkbox
                    id="sendInvitation"
                    checked={sendInvitation}
                    onCheckedChange={(checked) => setSendInvitation(checked)}
                  />
                  <FieldContent>
                    <FieldLabel htmlFor="sendInvitation">
                      Email a portal invitation after saving
                    </FieldLabel>
                    <FieldDescription>
                      The link works once and expires in 72 hours.
                    </FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>
            </CardContent>
            <CardFooter className="justify-end gap-2 border-t">
              <Link to="/admin/clients" className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Creating…" : "Create client"}
              </Button>
            </CardFooter>
          </form>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>What happens next</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-4">
              {nextSteps.map(([title, detail], index) => (
                <li key={title} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
                  <span className="font-medium text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="font-medium">{title}</span>
                  <span className="col-start-2 text-xs text-muted-foreground">{detail}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
