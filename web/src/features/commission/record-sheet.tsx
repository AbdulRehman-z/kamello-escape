import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import { useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { DetailList, DetailSection } from "@/components/detail-list";
import { FormAlert } from "@/components/form-alert";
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
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { client, fieldError, isGone, readJson } from "@/lib/api";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { formatMoney, formatMoneyChange } from "@/lib/money";
import { AdjustmentDialog } from "./adjustment-dialog";
import { CommissionStatusBadge, hostShareText, ruleText } from "./labels";
import { MarkReceivedDialog, toReceivable } from "./mark-received-dialog";
import { type CommissionDetail, commissionQuery, refreshCommission } from "./queries";

type RecordSheetProps = { recordId: string | undefined; onClose: () => void };

// A27's record sheet, opened by ?record=<id>: the rule copy, original and current amounts,
// received status and every adjustment (spec, review question 4).
export function RecordSheet({ recordId, onClose }: RecordSheetProps) {
  return (
    <Sheet
      open={recordId !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {recordId && <SheetBody recordId={recordId} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ recordId, onClose }: { recordId: string; onClose: () => void }) {
  const query = useQuery(commissionQuery(recordId));
  if (query.isPending) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Commission record</SheetTitle>
          <SheetDescription>Loading the record…</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Commission record</SheetTitle>
        </SheetHeader>
        <ErrorState
          error={query.error}
          title="This record didn't load"
          onRetry={() => query.refetch()}
          notFound={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchXIcon />
                </EmptyMedia>
                <EmptyTitle>We couldn't find this record</EmptyTitle>
                <EmptyDescription>Close this panel to go back to the list.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              </EmptyContent>
            </Empty>
          }
        />
      </>
    );
  }
  return <RecordDetails record={query.data} />;
}

function RecordDetails({ record }: { record: CommissionDetail }) {
  const received = record.status === "received";
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {record.booking.reference} · {record.supplier.name}
        </SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-2">
          {record.client.name}
          <CommissionStatusBadge value={record.status} />
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-6 px-4 pb-4">
        <DetailSection title="Rule">
          <DetailList
            rows={[
              ["Rule", ruleText(record.terms)],
              [
                "Host share",
                `${hostShareText(record.terms)}${record.hostAgency ? ` to ${record.hostAgency.name}` : ""}`,
              ],
              ["Eligible base", formatMoney(record.baseMinor, record.currency)],
              ["Recorded", formatDateTime(record.createdAt)],
            ]}
          />
          <Link
            to="/admin/bookings/$bookingId"
            params={{ bookingId: record.booking.id }}
            className="w-fit text-sm font-medium underline underline-offset-4"
          >
            Open booking {record.booking.reference}
          </Link>
        </DetailSection>
        <DetailSection title="Amounts">
          <AmountsTable record={record} />
        </DetailSection>
        <DetailSection title="Payment">
          {received ? (
            <DetailList
              rows={[
                ["Received", record.receivedOn ? formatCalendarDate(record.receivedOn) : ""],
                ["Payment reference", record.paymentReference ?? "None"],
              ]}
            />
          ) : (
            <ExpectedDateField record={record} />
          )}
          <div className="flex gap-2">
            {received ? (
              <UndoReceivedButton record={record} />
            ) : (
              <MarkReceivedDialog records={[toReceivable(record)]} />
            )}
          </div>
        </DetailSection>
        <DetailSection title="Adjustments">
          {record.adjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No adjustments. The record has its original amounts.
            </p>
          ) : (
            <ol className="flex flex-col gap-3 text-sm">
              {record.adjustments.map((adjustment) => (
                <li
                  key={adjustment.id}
                  className="flex flex-col gap-1 border-b pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium tabular-nums">
                      {formatMoneyChange(adjustment.grossDeltaMinor, adjustment.currency)} gross
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Net {formatMoneyChange(adjustment.netDeltaMinor, adjustment.currency)}
                    </span>
                  </div>
                  <p className="break-words">{adjustment.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    {adjustment.actorName}, {formatDateTime(adjustment.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <div>
            <AdjustmentDialog record={record} />
          </div>
        </DetailSection>
      </div>
    </>
  );
}

// What the record was created with beside what it is now, after adjustments.
function AmountsTable({ record }: { record: CommissionDetail }) {
  const rows: [string, number, number][] = [
    ["Gross", record.original.grossMinor, record.grossMinor],
    ["Host share", -record.original.hostMinor, -record.hostMinor],
    ["Net to Ka'Mello", record.original.netMinor, record.netMinor],
  ];
  return (
    <Table>
      <TableCaption className="sr-only">Amounts</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">Amount</span>
          </TableHead>
          <TableHead className="text-right">Original</TableHead>
          <TableHead className="text-right">Current</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([label, original, current]) => (
          <TableRow key={label}>
            <TableHead scope="row" className="font-normal text-muted-foreground">
              {label}
            </TableHead>
            <TableCell className="text-right tabular-nums">
              {formatMoney(original, record.currency)}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatMoney(current, record.currency)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// Saved as soon as a date is picked or cleared (plan decision 12).
function ExpectedDateField({ record }: { record: CommissionDetail }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (expectedOn: string) =>
      readJson(
        client.commissions[":id"].$patch({
          param: { id: record.id },
          json: { expectedOn: expectedOn || null, version: record.version },
        }),
      ),
    onSuccess: async () => {
      await refreshCommission(queryClient);
      toast.add({ type: "success", title: "Expected date saved." });
    },
  });
  const reload = async () => {
    await refreshCommission(queryClient);
    save.reset();
  };
  return (
    <Field data-invalid={Boolean(save.error)}>
      <FieldLabel htmlFor="expected-on">Expected payment</FieldLabel>
      <DatePicker
        id="expected-on"
        placeholder="Not set"
        // While saving, show the date just picked rather than the old one.
        value={save.isPending ? (save.variables ?? "") : (record.expectedOn ?? "")}
        onChange={(value) => save.mutate(value)}
        aria-invalid={Boolean(save.error)}
      />
      {save.error ? (
        <>
          <FieldError>{fieldError(save.error, "expectedOn")}</FieldError>
          <FormAlert error={save.error} conflict={{ subject: "record", onReload: reload }} />
        </>
      ) : (
        <FieldDescription>Saved as soon as you pick a date.</FieldDescription>
      )}
    </Field>
  );
}

function UndoReceivedButton({ record }: { record: CommissionDetail }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const undo = useMutation({
    mutationFn: () =>
      readJson(
        client.commissions[":id"].$patch({
          param: { id: record.id },
          json: { status: "pending", version: record.version },
        }),
      ),
    onSuccess: async () => {
      await refreshCommission(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Marked as pending again." });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The record wasn't changed", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>
        Undo received
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Undo received?</AlertDialogTitle>
          <AlertDialogDescription>
            {record.booking.reference} · {record.supplier.name} goes back to pending. Its received
            date and payment reference are cleared.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button disabled={undo.isPending} onClick={() => undo.mutate()}>
            {undo.isPending && <Spinner data-icon="inline-start" />}
            Undo received
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
