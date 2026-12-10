import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatMoney, formatMoneyChange, parseMoneyChange } from "@/lib/money";
import { adjustmentAmounts } from "./math";
import { type CommissionDetail, refreshCommission } from "./queries";

// Records are never edited; a correction is an adjustment with a reason (Handover §4).
export function AdjustmentDialog({ record }: { record: CommissionDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <PlusIcon data-icon="inline-start" />
        Add adjustment
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        {open && <AdjustmentForm record={record} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AdjustmentForm({ record, onDone }: { record: CommissionDetail; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [change, setChange] = useState("");
  const [reason, setReason] = useState("");
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const grossDeltaMinor = parseMoneyChange(change);
  const amounts =
    grossDeltaMinor === null || grossDeltaMinor === 0
      ? null
      : adjustmentAmounts(grossDeltaMinor, record.terms, {
          grossMinor: record.grossMinor,
          hostMinor: record.hostMinor,
        });

  const mutation = useMutation({
    mutationFn: async () => {
      const problems: FieldErrors = {};
      if (grossDeltaMinor === null || grossDeltaMinor === 0) {
        problems.grossDeltaMinor = [
          "Enter the change in dollars, like -120.00 to reduce the commission.",
        ];
      }
      if (!reason.trim()) problems.reason = ["Give a reason for the adjustment."];
      if (grossDeltaMinor === null || Object.keys(problems).length > 0) {
        throw validationError(problems);
      }
      return (
        await readJson(
          client.commissions[":id"].adjustments.$post({
            param: { id: record.id },
            json: { grossDeltaMinor, reason, version: record.version },
          }),
        )
      ).data;
    },
    onSuccess: async (saved) => {
      await refreshCommission(queryClient);
      toast.add({
        type: "success",
        title: `Adjustment added. Net commission is now ${formatMoney(saved.netMinor, saved.currency)}.`,
      });
      onDone();
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);
  const newGross = amounts ? record.grossMinor + amounts.grossMinor : null;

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
        <DialogTitle>Add a commission adjustment</DialogTitle>
        <DialogDescription>
          {record.booking.reference} · {record.supplier.name}. The record itself is never edited;
          the adjustment is kept beside it with your name and the date.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        <FormAlert
          error={mutation.error}
          conflict={{ subject: "record", onReload: () => refreshCommission(queryClient) }}
        />
        <Field data-invalid={Boolean(error("grossDeltaMinor"))}>
          <FieldLabel htmlFor="adjustment-change">Gross change</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>USD</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="adjustment-change"
              autoComplete="off"
              placeholder="-120.00"
              value={change}
              onChange={(event) => setChange(event.target.value)}
              aria-invalid={Boolean(error("grossDeltaMinor"))}
            />
          </InputGroup>
          {error("grossDeltaMinor") ? (
            <FieldError>{error("grossDeltaMinor")}</FieldError>
          ) : (
            <FieldDescription>
              Use a minus sign to reduce commission. To reverse it all, enter{" "}
              {formatMoney(-record.grossMinor, record.currency)}.
            </FieldDescription>
          )}
        </Field>
        <Field data-invalid={Boolean(error("reason"))}>
          <FieldLabel htmlFor="adjustment-reason">Reason</FieldLabel>
          <Textarea
            id="adjustment-reason"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={Boolean(error("reason"))}
          />
          <FieldError>{error("reason")}</FieldError>
        </Field>
        {amounts && newGross !== null && (
          <section aria-label="Preview" className="flex flex-col gap-2 border-t pt-5">
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
              <dt className="text-muted-foreground">Gross change</dt>
              <dd className="text-right">
                {formatMoneyChange(amounts.grossMinor, record.currency)}
              </dd>
              <dt className="text-muted-foreground">Host share change</dt>
              <dd className="text-right">
                {formatMoneyChange(amounts.hostMinor, record.currency)}
              </dd>
              <dt className="text-muted-foreground">Net change</dt>
              <dd className="text-right">{formatMoneyChange(amounts.netMinor, record.currency)}</dd>
              <dt className="border-t pt-2 font-medium">Net to Ka'Mello after</dt>
              <dd className="border-t pt-2 text-right font-semibold">
                {formatMoney(record.netMinor + amounts.netMinor, record.currency)}
              </dd>
            </dl>
            {newGross < 0 && (
              <p className="text-destructive">This would take the commission below zero.</p>
            )}
          </section>
        )}
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add adjustment
        </Button>
      </DialogFooter>
    </form>
  );
}
