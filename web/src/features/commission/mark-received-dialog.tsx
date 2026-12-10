import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { todayInNassau } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { type CommissionListItem, refreshCommission } from "./queries";

export type ReceivableRecord = {
  id: string;
  version: number;
  reference: string;
  supplierName: string;
  netMinor: number;
};

export const toReceivable = (record: CommissionListItem): ReceivableRecord => ({
  id: record.id,
  version: record.version,
  reference: record.booking.reference,
  supplierName: record.supplier.name,
  netMinor: record.netMinor,
});

type MarkReceivedDialogProps = { records: ReceivableRecord[]; onDone?: () => void };

// One received date and payment reference for one record or several (spec, "Received status").
export function MarkReceivedDialog({ records, onDone }: MarkReceivedDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Mark received</DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        {open && (
          <MarkReceivedForm
            records={records}
            onDone={() => {
              setOpen(false);
              onDone?.();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MarkReceivedForm({
  records,
  onDone,
}: {
  records: ReceivableRecord[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const today = todayInNassau();
  const [receivedOn, setReceivedOn] = useState(today);
  const [paymentReference, setPaymentReference] = useState("");
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!receivedOn) throw validationError({ receivedOn: ["Enter the date the supplier paid."] });
      return readJson(
        client.commissions["mark-received"].$post({
          json: {
            records: records.map(({ id, version }) => ({ id, version })),
            receivedOn,
            paymentReference,
          },
        }),
      );
    },
    onSuccess: async () => {
      await refreshCommission(queryClient);
      toast.add({
        type: "success",
        title:
          records.length === 1
            ? "Commission marked received."
            : `${records.length} commission records marked received.`,
      });
      onDone();
    },
    // A refused batch means someone else changed a record: reload so the list shows it.
    onError: () => refreshCommission(queryClient),
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);
  const totalNet = records.reduce((sum, record) => sum + record.netMinor, 0);

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>
          {records.length === 1
            ? "Mark commission received"
            : `Mark ${records.length} records received`}
        </DialogTitle>
        <DialogDescription>
          Record the supplier's payment. No money moves through the system.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        <FormAlert error={mutation.error} />
        <ul
          aria-label="Records to mark received"
          className="flex flex-col divide-y rounded-md border"
        >
          {records.map((record) => (
            <li key={record.id} className="flex justify-between gap-4 px-3 py-2">
              <span className="min-w-0 break-words">
                {record.reference} · {record.supplierName}
              </span>
              <span className="tabular-nums">{formatMoney(record.netMinor, "USD")}</span>
            </li>
          ))}
          <li className="flex justify-between gap-4 px-3 py-2 font-medium">
            <span>Total net</span>
            <span className="tabular-nums">{formatMoney(totalNet, "USD")}</span>
          </li>
        </ul>
        <Field data-invalid={Boolean(error("receivedOn"))}>
          <FieldLabel htmlFor="received-on">Received date</FieldLabel>
          <DatePicker
            id="received-on"
            value={receivedOn}
            max={today}
            onChange={setReceivedOn}
            aria-invalid={Boolean(error("receivedOn"))}
          />
          <FieldError>{error("receivedOn")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("paymentReference"))}>
          <FieldLabel htmlFor="payment-reference">Payment reference</FieldLabel>
          <Input
            id="payment-reference"
            maxLength={200}
            autoComplete="off"
            value={paymentReference}
            onChange={(event) => setPaymentReference(event.target.value)}
            aria-invalid={Boolean(error("paymentReference"))}
          />
          {error("paymentReference") ? (
            <FieldError>{error("paymentReference")}</FieldError>
          ) : (
            <FieldDescription>
              Optional. The supplier's remittance number, for example.
            </FieldDescription>
          )}
        </Field>
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Mark received
        </Button>
      </DialogFooter>
    </form>
  );
}
