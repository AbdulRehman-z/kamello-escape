import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/query-states";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { documentCategoryLabel } from "./labels";
import { type DocumentDto, documentLink, refreshBookings } from "./queries";

type DocumentProps = { document: DocumentDto };

export function VisibilityToggle({ document, disabled }: DocumentProps & { disabled: boolean }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (visibleToClient: boolean) =>
      readJson(
        client.documents[":id"].$patch({
          param: { id: document.id },
          json: { version: document.version, visibleToClient },
        }),
      ),
    onSuccess: () => refreshBookings(queryClient),
    onError: (error) => {
      toast.add({ type: "error", title: "Visibility wasn't changed", description: error.message });
      // Someone else changed the document: load their version so the next click sends it.
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        refreshBookings(queryClient);
      }
    },
  });
  // Shows the new state while saving, so the tick doesn't jump back and forth.
  const checked = mutation.isPending
    ? (mutation.variables ?? document.visibleToClient)
    : document.visibleToClient;
  return (
    <span className="flex items-center gap-3">
      <Checkbox
        checked={checked}
        disabled={disabled || mutation.isPending}
        onCheckedChange={(next) => mutation.mutate(next)}
        aria-label={`Client can see ${document.fileName}`}
      />
      <span className="text-muted-foreground">{checked ? "Client can see" : "Staff only"}</span>
    </span>
  );
}

export function DownloadButton({
  document,
  variant = "ghost",
}: DocumentProps & { variant?: "ghost" | "default" }) {
  const mutation = useMutation({
    mutationFn: () => documentLink(document.id, "attachment"),
    // The link answers with Content-Disposition: attachment, so the page stays where it is.
    onSuccess: (url) => window.location.assign(url),
    onError: (error) =>
      toast.add({ type: "error", title: "The download didn't start", description: error.message }),
  });
  return (
    <Button
      variant={variant}
      size={variant === "ghost" ? "sm" : "default"}
      disabled={mutation.isPending}
      onClick={() => mutation.mutate()}
      aria-label={`Download ${document.fileName}`}
    >
      {mutation.isPending && <Spinner data-icon="inline-start" />}
      Download
    </Button>
  );
}

export function PreviewDialog({ document }: DocumentProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Preview ${document.fileName}`} />}
      >
        Preview
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle className="break-words">{document.fileName}</DialogTitle>
          <DialogDescription>
            {documentCategoryLabel[document.category]} · {formatBytes(document.sizeBytes)}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so every opening gets a fresh 5-minute link. */}
        {open && <PreviewBody document={document} />}
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Close</DialogClose>
          <DownloadButton document={document} variant="default" />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ document }: DocumentProps) {
  const query = useQuery({
    queryKey: ["documents", document.id, "preview"],
    queryFn: () => documentLink(document.id, "inline"),
    gcTime: 0,
  });
  if (query.isPending) return <Skeleton className="h-[60dvh] w-full" />;
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        title="The preview didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (document.mimeType === "application/pdf") {
    return (
      <iframe
        title={`Preview of ${document.fileName}`}
        src={query.data}
        className="h-[60dvh] w-full rounded-md border"
      />
    );
  }
  return (
    <img
      src={query.data}
      alt={document.fileName}
      className="mx-auto max-h-[60dvh] w-auto rounded-md border object-contain"
    />
  );
}

export function ArchiveDocumentButton({ document }: DocumentProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () => expectOk(client.documents[":id"].$delete({ param: { id: document.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${document.fileName} archived.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The document wasn't archived",
        description: error.message,
      }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Archive ${document.fileName}`} />}
      >
        Archive
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">Archive {document.fileName}?</AlertDialogTitle>
          <AlertDialogDescription>
            It disappears from this booking and the client can't download it. The file is kept with
            the booking's history. To bring it back, upload it again.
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
            Archive document
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
