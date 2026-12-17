import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, readJson, validationError } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

// The API refuses larger files too; checking here saves uploading 10 MB just to hear no.
const MAX_BYTES = 10 * 1024 * 1024;

type Attachment = Transfer["attachments"][number];

// Receipts and notes, always staff only. A file uploads as soon as it is chosen.
export function AttachmentsSection({
  transfer,
  editable,
}: {
  transfer: Transfer;
  editable: boolean;
}) {
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: (file: File) => {
      if (file.size > MAX_BYTES) {
        throw validationError({ file: ["Choose a file of 10 MB or less."] });
      }
      return readJson(
        client.transport.bookings[":id"].attachments.$post({
          param: { id: transfer.id },
          form: { file },
        }),
      );
    },
    onSuccess: () => refreshTransport(queryClient),
  });
  // A refused file's reason, or the whole error when no field is to blame (offline, conflict).
  const problem = upload.error && (fieldError(upload.error, "file") ?? upload.error.message);

  return (
    <div className="flex flex-col gap-3">
      {editable ? (
        <Field data-invalid={Boolean(problem)}>
          <FieldLabel htmlFor="transfer-attachment">Attachments</FieldLabel>
          <Input
            id="transfer-attachment"
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            disabled={upload.isPending}
            aria-invalid={Boolean(problem)}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) upload.mutate(file);
              // Empties the field, so choosing the same file again after a failure still works.
              event.currentTarget.value = "";
            }}
          />
          {problem ? (
            <FieldError>{problem}</FieldError>
          ) : (
            <FieldDescription>
              {upload.isPending
                ? "Uploading…"
                : "Optional. Receipts or notes: PDF, JPG or PNG, up to 10 MB."}
            </FieldDescription>
          )}
        </Field>
      ) : (
        <p className="font-medium">Attachments</p>
      )}
      {transfer.attachments.length === 0 ? (
        !editable && <p className="text-muted-foreground">None</p>
      ) : (
        <ul className="divide-y">
          {transfer.attachments.map((attachment) => (
            <AttachmentRow key={attachment.id} attachment={attachment} editable={editable} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AttachmentRow({ attachment, editable }: { attachment: Attachment; editable: boolean }) {
  const queryClient = useQueryClient();
  const route = client.transport.attachments[":id"];
  const param = { id: attachment.id };
  const download = useMutation({
    mutationFn: async () => (await readJson(route.download.$get({ param }))).data.url,
    onError: (error) =>
      toast.add({ type: "error", title: "The download didn't start", description: error.message }),
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="break-words">{attachment.fileName}</p>
        <p className="text-xs text-muted-foreground">
          {formatBytes(attachment.sizeBytes)} · added {formatDate(attachment.createdAt)} by{" "}
          {attachment.uploadedByName}
        </p>
      </div>
      <div className="flex gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={download.isPending}
          aria-label={`Download ${attachment.fileName}`}
          onClick={() => download.mutate()}
        >
          {download.isPending && <Spinner data-icon="inline-start" />}
          Download
        </Button>
        {/* Opening the link in this page would set off the browser's "Leave site?" question while
            there are unsaved costs. The link answers with Content-Disposition: attachment, so the
            frame downloads the file and shows nothing. */}
        {download.data && (
          <iframe src={download.data} title={`Download of ${attachment.fileName}`} hidden />
        )}
        {editable && (
          <ConfirmButton
            variant="ghost"
            size="sm"
            label={`Archive ${attachment.fileName}`}
            title={`Archive ${attachment.fileName}?`}
            description="It disappears from this trip. The file is kept with the trip's history."
            confirm="Archive file"
            destructive
            action={() => expectOk(route.$delete({ param }))}
            refresh={() => refreshTransport(queryClient)}
            failure="The file wasn't archived"
          >
            Archive
          </ConfirmButton>
        )}
      </div>
    </li>
  );
}
