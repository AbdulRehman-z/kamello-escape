import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import type { ClientDto } from "./queries";

const refreshClients = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["clients"] });

// Archive (with a confirmation) or restore. Archiving keeps every record and signs the client out.
export function ArchiveOrRestore({ record }: { record: ClientDto }) {
  return record.status === "archived" ? (
    <RestoreButton record={record} />
  ) : (
    <ArchiveButton record={record} />
  );
}

function ArchiveButton({ record }: { record: ClientDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () => expectOk(client.clients[":id"].archive.$post({ param: { id: record.id } })),
    onSuccess: async () => {
      await refreshClients(queryClient);
      setOpen(false);
      toast.add({
        type: "success",
        title: `${record.name} is archived and can no longer sign in.`,
      });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The client wasn't archived", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {record.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They are signed out and can't sign in. Their records stay, and you can restore them
            later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive client
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RestoreButton({ record }: { record: ClientDto }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      readJson(
        client.clients[":id"].$patch({
          param: { id: record.id },
          json: { version: record.version, status: "active" },
        }),
      ),
    onSuccess: async () => {
      await refreshClients(queryClient);
      toast.add({ type: "success", title: `${record.name} is restored.` });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        await refreshClients(queryClient);
        toast.add({
          type: "warning",
          title: "Someone else changed this client",
          description: "The latest details are shown now. Try again.",
        });
        return;
      }
      toast.add({ type: "error", title: "The client wasn't restored", description: error.message });
    },
  });
  return (
    <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner data-icon="inline-start" />}
      Restore
    </Button>
  );
}
