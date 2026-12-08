import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckIcon, MailIcon, RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { BackLink } from "@/components/back-link";
import { CopyButton } from "@/components/copy-button";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ClientNotFound } from "@/features/clients/client-not-found";
import { InvitationHistory, InvitationStatusBadge } from "@/features/clients/invitation-history";
import {
  type ClientDto,
  clientQuery,
  type FreshLink,
  type InvitationDto,
  invitationsQuery,
  rememberFreshLink,
  useFreshLink,
} from "@/features/clients/queries";
import { client, expectOk, readJson } from "@/lib/api";
import { firstName, formatDateTime } from "@/lib/format";

// A12 Client invitation
export const Route = createFileRoute("/admin/_staff/clients/$clientId/invitation")({
  component: InvitationPage,
});

function InvitationPage() {
  const { clientId } = Route.useParams();
  const clientResult = useQuery(clientQuery(clientId));
  const invitationsResult = useQuery(invitationsQuery(clientId));
  const back = (
    <BackLink to="/admin/clients/$clientId" params={{ clientId }}>
      Back to profile
    </BackLink>
  );

  const error = clientResult.error ?? invitationsResult.error;
  if (error) {
    return (
      <>
        {back}
        <ErrorState
          error={error}
          title="The invitation didn't load"
          onRetry={() => {
            clientResult.refetch();
            invitationsResult.refetch();
          }}
          notFound={<ClientNotFound />}
        />
      </>
    );
  }
  if (!clientResult.data || !invitationsResult.data) {
    return (
      <LoadingPage label="Loading invitation" back={back}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </LoadingPage>
    );
  }
  const record = clientResult.data;
  const invitations = invitationsResult.data;
  return (
    <>
      <PageHeader back={back} title="Portal invitation" description={record.name} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <CurrentInvitation record={record} latest={invitations[0]} />
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <InvitationHistory invitations={invitations} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Rules</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2">
                {[
                  "Works once, then the client sets a password",
                  "Expires after 72 hours",
                  "Creating a new link revokes the old one",
                ].map((rule) => (
                  <li key={rule} className="flex gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {rule}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

type CurrentInvitationProps = { record: ClientDto; latest: InvitationDto | undefined };

function CurrentInvitation({ record, latest }: CurrentInvitationProps) {
  const queryClient = useQueryClient();
  // Every client query, so the profile and list show the new status too.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["clients"] });
  const freshLink = useFreshLink(record.id);

  const create = useMutation({
    mutationFn: async () =>
      (await readJson(client.clients[":id"].invitations.$post({ param: { id: record.id } }))).data,
    onSuccess: async (link) => {
      rememberFreshLink(queryClient, record.id, link);
      await refresh();
      toast.add({ type: "success", title: `Invitation emailed to ${record.email}.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The invitation wasn't created",
        description: error.message,
      }),
  });

  if (record.portalStatus === "active") {
    return (
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Current invitation</CardTitle>
        </CardHeader>
        <CardContent>
          <Alert>
            <CheckIcon />
            <AlertTitle>{record.name} has activated their portal account.</AlertTitle>
            <AlertDescription>No invitation is needed.</AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }
  if (record.status === "archived") {
    return (
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Current invitation</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            This client is archived. Restore them from their profile before inviting them.
          </p>
        </CardContent>
      </Card>
    );
  }

  const open = latest?.status === "open" ? latest : undefined;
  const createButton = (
    <Button disabled={create.isPending} onClick={() => create.mutate()}>
      {create.isPending ? (
        <Spinner data-icon="inline-start" />
      ) : open ? (
        <RefreshCwIcon data-icon="inline-start" />
      ) : (
        <MailIcon data-icon="inline-start" />
      )}
      {open ? "Create new link" : "Create and email invitation"}
    </Button>
  );

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Current invitation</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {open ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <InvitationStatusBadge value="open" />
              <span className="text-muted-foreground">
                Expires {formatDateTime(open.expiresAt)} (Nassau time)
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Emailed to {record.email} on {formatDateTime(open.createdAt)}. Single use.
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {latest?.status === "expired"
              ? "The last invitation expired before it was used. Create a new one."
              : "No working invitation. Create one to email the client a secure link."}
          </p>
        )}
        {open && freshLink?.id === open.id && <ShareLink record={record} link={freshLink} />}
        {open && freshLink?.id !== open.id && (
          <p className="text-xs text-muted-foreground">
            The link itself is shown only right after it's created. To share it on WhatsApp, create
            a new link.
          </p>
        )}
      </CardContent>
      <CardFooter className="justify-end gap-2 border-t">
        {open && <RevokeButton record={record} invitation={open} />}
        {createButton}
      </CardFooter>
    </Card>
  );
}

function ShareLink({ record, link }: { record: ClientDto; link: FreshLink }) {
  const message = `Hi ${firstName(record.name)}, here is your secure link to the Ka'Mello Escapes client portal: ${link.url} It works once and expires on ${formatDateTime(link.expiresAt)} (Nassau time).`;
  return (
    <div className="flex flex-col gap-5 rounded-lg border bg-background p-4">
      <Field>
        <FieldLabel htmlFor="invitation-link">Invitation link</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="invitation-link"
            value={link.url}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <CopyButton text={link.url} label="Copy link" copiedMessage="Link copied." />
        </div>
        <FieldDescription>Shown only now. If you lose it, create a new link.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="whatsapp-message">Message for WhatsApp</FieldLabel>
        <Textarea id="whatsapp-message" value={message} readOnly rows={4} />
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton text={message} label="Copy message" copiedMessage="Message copied." />
          <span className="text-xs text-muted-foreground">
            Paste it into WhatsApp yourself. Nothing is sent automatically.
          </span>
        </div>
      </Field>
    </div>
  );
}

function RevokeButton({ record, invitation }: { record: ClientDto; invitation: InvitationDto }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["clients"] });
  const [dialogOpen, setDialogOpen] = useState(false);
  const revoke = useMutation({
    mutationFn: () =>
      expectOk(client.invitations[":id"].revoke.$post({ param: { id: invitation.id } })),
    onSuccess: async () => {
      rememberFreshLink(queryClient, record.id, null);
      await refresh();
      setDialogOpen(false);
      toast.add({ type: "success", title: "Invitation revoked. The link no longer works." });
    },
    onError: async (error) => {
      await refresh();
      toast.add({
        type: "error",
        title: "The invitation wasn't revoked",
        description: error.message,
      });
    },
  });
  return (
    <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Revoke</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke this invitation?</AlertDialogTitle>
          <AlertDialogDescription>
            The link stops working at once. {record.name} will need a new invitation to set up their
            account.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={revoke.isPending} onClick={() => revoke.mutate()}>
            {revoke.isPending && <Spinner data-icon="inline-start" />}
            Revoke invitation
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
