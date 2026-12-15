import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, fieldError, readJson } from "@/lib/api";
import { requireValues, useFocusFirstInvalid } from "@/lib/form";
import { TransferStatusBadge, transferStatusLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

const statusItems = (["scheduled", "in_progress", "completed", "cancelled"] as const).map(
  (value) => ({ value, label: transferStatusLabel[value] }),
);

// Staff set Scheduled, In progress and Cancelled here. Completed comes from A35, which needs
// costs and a date (spec, "Statuses").
export function OperationalStatusCard({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const open = transfer.status === "scheduled" || transfer.status === "in_progress";
  const save = useMutation({
    mutationFn: (status: "scheduled" | "in_progress") =>
      readJson(
        client.transport.bookings[":id"].$patch({
          param: { id: transfer.id },
          json: { status, version: transfer.version },
        }),
      ),
    onSettled: () => refreshTransport(queryClient),
    onError: (error) =>
      toast.add({ type: "error", title: "The status wasn't changed", description: error.message }),
  });

  return (
    <Card role="region" aria-labelledby="operational-title">
      <CardHeader>
        <CardTitle id="operational-title">Operational status</CardTitle>
      </CardHeader>
      <CardContent>
        {open ? (
          <Field>
            <FieldLabel htmlFor="operational-status">Status</FieldLabel>
            <Select
              items={statusItems}
              // Shows the new choice while it saves, so it doesn't jump back and forth.
              value={save.isPending ? save.variables : transfer.status}
              onValueChange={(value) => {
                if (value === "cancelled") setCancelling(true);
                else if (value === "scheduled" || value === "in_progress") save.mutate(value);
              }}
            >
              <SelectTrigger
                id="operational-status"
                aria-label="Status"
                className="w-full"
                disabled={save.isPending}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {statusItems.map((item) => (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      disabled={item.value === "completed"}
                    >
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>Completed is set from Expenses and completion.</FieldDescription>
          </Field>
        ) : (
          <TransferStatusBadge value={transfer.status} />
        )}
      </CardContent>
      <CardFooter className="justify-end border-t">
        <Link
          to="/admin/transport/bookings/$transferId/costs"
          params={{ transferId: transfer.id }}
          className={buttonVariants({ variant: "outline" })}
        >
          Expenses and completion
        </Link>
      </CardFooter>
      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent>
          {cancelling && (
            <CancelTransferForm transfer={transfer} onDone={() => setCancelling(false)} />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function CancelTransferForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const cancel = useMutation({
    mutationFn: async () => {
      requireValues({ reason }, { reason: "Give a reason for cancelling." });
      return readJson(
        client.transport.bookings[":id"].cancel.$post({
          param: { id: transfer.id },
          json: { reason, version: transfer.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      toast.add({ type: "success", title: "Transfer cancelled." });
      onDone();
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, cancel.error);
  const reasonError = fieldError(cancel.error, "reason");
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        cancel.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Cancel {transfer.reference}?</DialogTitle>
        <DialogDescription>
          Its legs are cancelled and it leaves the profit figures. The guest isn't told, so contact
          them and the drivers yourself. This can't be undone.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={cancel.error}
        conflict={{ subject: "transfer", onReload: () => refreshTransport(queryClient) }}
      />
      <Field data-invalid={Boolean(reasonError)}>
        <FieldLabel htmlFor="cancel-reason">Reason</FieldLabel>
        <Textarea
          id="cancel-reason"
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={Boolean(reasonError)}
        />
        <FieldError>{reasonError}</FieldError>
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Go back</DialogClose>
        <Button type="submit" variant="destructive" disabled={cancel.isPending}>
          {cancel.isPending && <Spinner data-icon="inline-start" />}
          Cancel transfer
        </Button>
      </DialogFooter>
    </form>
  );
}
