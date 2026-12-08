import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { refreshSuppliers, type SupplierDto } from "./queries";

export function ArchiveOrRestoreSupplier({ supplier }: { supplier: SupplierDto }) {
  return supplier.status === "archived" ? (
    <RestoreButton supplier={supplier} />
  ) : (
    <ArchiveButton supplier={supplier} />
  );
}

function ArchiveButton({ supplier }: { supplier: SupplierDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () =>
      expectOk(client.suppliers[":id"].archive.$post({ param: { id: supplier.id } })),
    onSuccess: async () => {
      await refreshSuppliers(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${supplier.name} is archived.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The supplier wasn't archived",
        description: error.message,
      }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {supplier.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It can't be chosen for new components. Components that already use it keep it, and you
            can restore it later.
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
            Archive supplier
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RestoreButton({ supplier }: { supplier: SupplierDto }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      readJson(
        client.suppliers[":id"].$patch({
          param: { id: supplier.id },
          json: { version: supplier.version, status: "active" },
        }),
      ),
    onSuccess: async () => {
      await refreshSuppliers(queryClient);
      toast.add({ type: "success", title: `${supplier.name} is restored.` });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        await refreshSuppliers(queryClient);
        toast.add({
          type: "warning",
          title: "Someone else changed this supplier",
          description: "The latest details are shown now. Try again.",
        });
        return;
      }
      toast.add({
        type: "error",
        title: "The supplier wasn't restored",
        description: error.message,
      });
    },
  });
  return (
    <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner data-icon="inline-start" />}
      Restore
    </Button>
  );
}
